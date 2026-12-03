-- Recent Supabase projects no longer give the Data API implicit table DML.
-- Grant the demo's RLS-backed surfaces explicitly. Integration tables keep
-- their current ACLs and are unavailable through the demo's HTTP routes.
GRANT SELECT ON public.accounts, public.profiles, public.messages TO authenticated;
GRANT UPDATE (name, default_currency, simulated_phone) ON public.accounts TO authenticated;
GRANT UPDATE ON public.profiles TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.account_invitations,
  public.contacts, public.contact_tags, public.contact_notes, public.contact_custom_values,
  public.tags, public.custom_fields, public.conversations,
  public.deals, public.pipelines, public.pipeline_stages,
  public.quick_replies, public.member_presence
TO authenticated;

GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT SELECT ON public.message_reactions TO authenticated;

-- Fixture provisioning runs from an operator terminal, outside Render.
GRANT SELECT ON public.profiles TO service_role;
GRANT SELECT, UPDATE ON public.accounts TO service_role;
GRANT INSERT ON public.account_invitations TO service_role;
GRANT SELECT, INSERT ON public.contacts, public.conversations TO service_role;
