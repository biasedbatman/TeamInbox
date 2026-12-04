-- Existing triggers run when their table events fire. They require no
-- direct EXECUTE grant for Data API roles.
REVOKE EXECUTE ON FUNCTION public.broadcast_recipient_aggregate_trigger(),
  public.handle_new_user(), public.notify_conversation_assigned()
  FROM PUBLIC, anon, authenticated;

-- Hosted Supabase may install this database event trigger. Keep its
-- database trigger behavior while removing direct Data API access.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc
    WHERE oid = to_regprocedure('public.rls_auto_enable()')
      AND prorettype = 'event_trigger'::regtype
  ) THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable()
      FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.touch_presence(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_presence(text) TO authenticated;

-- The TeamInbox demo disables live broadcasts and flow editing. Keep the
-- corresponding database operations off the authenticated Data API too.
REVOKE EXECUTE ON FUNCTION public.acquire_broadcast_delivery_lease(uuid),
  public.renew_broadcast_delivery_lease(uuid, timestamptz),
  public.replace_flow_graph(uuid, jsonb, jsonb),
  public.replace_flow_nodes(uuid, jsonb)
  FROM PUBLIC, anon, authenticated;

-- Keep extension objects out of the exposed schema. The inherited
-- semantic search routine still needs the vector type and operator.
CREATE SCHEMA IF NOT EXISTS extensions;
ALTER EXTENSION vector SET SCHEMA extensions;
ALTER FUNCTION public.match_ai_knowledge_semantic(uuid, text, integer)
  SET search_path = public, extensions;
