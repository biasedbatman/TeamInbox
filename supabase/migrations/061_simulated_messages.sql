-- Store simulated messages and conversation previews in one transaction.
CREATE FUNCTION public.record_simulated_message(
  workspace_id uuid,
  thread_id uuid,
  body text,
  incoming boolean
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  recorded public.messages;
BEGIN
  IF auth.uid() IS NULL OR incoming IS NULL OR NOT public.is_account_member(
    workspace_id,
    CASE WHEN incoming THEN 'admin' ELSE 'agent' END::public.account_role_enum
  ) THEN
    RAISE EXCEPTION 'Workspace permission required' USING ERRCODE = '42501';
  END IF;

  IF body IS NULL OR char_length(btrim(body)) NOT BETWEEN 1 AND 4096 THEN
    RAISE EXCEPTION 'Invalid message body' USING ERRCODE = '22023';
  END IF;

  UPDATE public.conversations
  SET last_message_text = body,
      last_message_at = clock_timestamp(),
      unread_count = coalesce(unread_count, 0) + CASE WHEN incoming THEN 1 ELSE 0 END
  WHERE id = thread_id AND account_id = workspace_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.messages (
    conversation_id, sender_type, sender_id, content_type, content_text,
    message_id, status, created_at
  ) VALUES (
    thread_id, CASE WHEN incoming THEN 'customer' ELSE 'agent' END,
    CASE WHEN incoming THEN NULL ELSE auth.uid() END, 'text', body,
    'simulation:' || gen_random_uuid()::text, 'sent', clock_timestamp()
  ) RETURNING * INTO recorded;

  RETURN to_jsonb(recorded);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_simulated_message(uuid, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_simulated_message(uuid, uuid, text, boolean) TO authenticated;
