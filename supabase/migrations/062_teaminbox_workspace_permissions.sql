-- Employees work on assigned conversations. Administrators can triage and
-- transfer any conversation in their own workspace.
ALTER TABLE public.accounts ADD COLUMN simulated_phone text
  CHECK (simulated_phone ~ '^\+[1-9][0-9]{7,14}$');

-- The upstream aggregate RPC reads all workspace conversations with owner
-- privileges. The demo dashboard uses direct queries under RLS instead.
REVOKE EXECUTE ON FUNCTION public.dashboard_overview(integer, text) FROM PUBLIC, anon, authenticated;

DROP POLICY conversations_select ON public.conversations;
CREATE POLICY conversations_select ON public.conversations FOR SELECT TO authenticated
  USING (
    public.is_account_member(account_id, 'admin')
    OR (assigned_agent_id = (SELECT auth.uid()) AND public.is_account_member(account_id, 'agent'))
  );

DROP POLICY conversations_insert ON public.conversations;
CREATE POLICY conversations_insert ON public.conversations FOR INSERT TO authenticated
  WITH CHECK (public.is_account_member(account_id, 'admin'));

DROP POLICY conversations_update ON public.conversations;
CREATE POLICY conversations_update ON public.conversations FOR UPDATE TO authenticated
  USING (
    public.is_account_member(account_id, 'admin')
    OR (assigned_agent_id = (SELECT auth.uid()) AND public.is_account_member(account_id, 'agent'))
  )
  WITH CHECK (
    public.is_account_member(account_id, 'admin')
    OR (assigned_agent_id = (SELECT auth.uid()) AND public.is_account_member(account_id, 'agent'))
  );

DROP POLICY conversations_delete ON public.conversations;
CREATE POLICY conversations_delete ON public.conversations FOR DELETE TO authenticated
  USING (public.is_account_member(account_id, 'admin'));

CREATE FUNCTION public.guard_teaminbox_conversation() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.account_id IS DISTINCT FROM NEW.account_id
      OR OLD.contact_id IS DISTINCT FROM NEW.contact_id
      OR OLD.user_id IS DISTINCT FROM NEW.user_id) THEN
    RAISE EXCEPTION 'Conversation identity cannot change' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' AND NOT EXISTS (
    SELECT 1 FROM public.contacts c WHERE c.id = NEW.contact_id AND c.account_id = NEW.account_id
  ) THEN
    RAISE EXCEPTION 'Invalid workspace contact' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_teaminbox_conversation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER teaminbox_guard_conversation BEFORE INSERT OR UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.guard_teaminbox_conversation();

-- The validated simulator is the only authenticated message writer.
REVOKE INSERT, UPDATE, DELETE ON public.messages FROM anon, authenticated;
DROP POLICY messages_modify ON public.messages;
CREATE OR REPLACE FUNCTION public.record_simulated_message(
  workspace_id uuid, thread_id uuid, body text, incoming boolean
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  administrator boolean;
  recorded public.messages;
BEGIN
  -- Serialize membership changes with message creation.
  SELECT account_role IN ('owner', 'admin') INTO administrator
  FROM public.profiles
  WHERE user_id = actor AND account_id = workspace_id
    AND account_role IN ('owner', 'admin', 'agent')
  FOR SHARE;
  IF NOT FOUND OR incoming IS NULL OR (incoming AND NOT administrator) THEN
    RAISE EXCEPTION 'Workspace permission required' USING ERRCODE = '42501';
  END IF;
  IF body IS NULL OR char_length(btrim(body)) NOT BETWEEN 1 AND 4096 THEN
    RAISE EXCEPTION 'Invalid message body' USING ERRCODE = '22023';
  END IF;
  UPDATE public.conversations
  SET last_message_text = body, last_message_at = clock_timestamp(),
      unread_count = coalesce(unread_count, 0) + CASE WHEN incoming THEN 1 ELSE 0 END
  WHERE id = thread_id AND account_id = workspace_id
    AND (administrator OR assigned_agent_id = actor);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.messages (
    conversation_id, sender_type, sender_id, content_type, content_text,
    message_id, status, created_at
  ) VALUES (
    thread_id, CASE WHEN incoming THEN 'customer' ELSE 'agent' END,
    CASE WHEN incoming THEN NULL ELSE actor END, 'text', body,
    'simulation:' || gen_random_uuid()::text, 'sent', clock_timestamp()
  ) RETURNING * INTO recorded;
  RETURN to_jsonb(recorded);
END;
$$;

-- Existing objects are account-scoped, so employees cannot safely read
-- them based on assignment. The text-only demo disables this bucket.
CREATE POLICY teaminbox_no_chat_media ON storage.objects AS RESTRICTIVE
  FOR ALL TO authenticated, anon
  USING (bucket_id <> 'chat-media') WITH CHECK (bucket_id <> 'chat-media');
UPDATE storage.buckets SET public = false WHERE id = 'chat-media';

CREATE TABLE public.workspace_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Preserve the event even when an empty personal workspace is removed.
  -- The admin policy requires live membership to read it.
  account_id uuid NOT NULL,
  actor_id uuid,
  action text NOT NULL,
  target_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.workspace_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.workspace_audit_log TO authenticated;
CREATE POLICY workspace_audit_admin_read ON public.workspace_audit_log FOR SELECT TO authenticated
  USING (public.is_account_member(account_id, 'admin'));
CREATE INDEX workspace_audit_by_account ON public.workspace_audit_log(account_id, recorded_at DESC);

CREATE FUNCTION public.audit_workspace_change() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'profiles' THEN
    IF OLD.account_id IS DISTINCT FROM NEW.account_id THEN
      INSERT INTO public.workspace_audit_log (account_id, actor_id, action, target_id)
      VALUES (OLD.account_id, auth.uid(), 'member_departed', OLD.user_id),
             (NEW.account_id, auth.uid(), 'member_joined', NEW.user_id);
    ELSIF OLD.account_role IS DISTINCT FROM NEW.account_role THEN
      INSERT INTO public.workspace_audit_log (account_id, actor_id, action, target_id)
      VALUES (NEW.account_id, auth.uid(), 'member_role_changed', NEW.user_id);
    END IF;
  ELSIF OLD.assigned_agent_id IS DISTINCT FROM NEW.assigned_agent_id THEN
    INSERT INTO public.workspace_audit_log (account_id, actor_id, action, target_id)
    VALUES (NEW.account_id, auth.uid(), 'conversation_assignment_changed', NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.audit_workspace_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER teaminbox_audit_membership AFTER UPDATE OF account_id, account_role ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.audit_workspace_change();
CREATE TRIGGER teaminbox_audit_assignment AFTER UPDATE OF assigned_agent_id ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.audit_workspace_change();
