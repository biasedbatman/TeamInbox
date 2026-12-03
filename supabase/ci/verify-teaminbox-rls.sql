-- Exercise the migrated schema under real authenticated database roles.
-- Fixtures and audit records are rolled back when the assertions pass.
BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('10000000-0000-4000-8000-000000000001', 'owner-one@teaminbox.example', '{"full_name":"Synthetic owner one"}'),
  ('10000000-0000-4000-8000-000000000002', 'staff-one@teaminbox.example', '{"full_name":"Synthetic employee"}'),
  ('10000000-0000-4000-8000-000000000003', 'owner-two@teaminbox.example', '{"full_name":"Synthetic owner two"}');

CREATE TEMP TABLE demo_policy_fixture AS
SELECT
  (SELECT account_id FROM public.profiles WHERE user_id = '10000000-0000-4000-8000-000000000001') AS first_account,
  (SELECT account_id FROM public.profiles WHERE user_id = '10000000-0000-4000-8000-000000000003') AS second_account;
GRANT SELECT ON demo_policy_fixture TO authenticated;

-- Use the normal invitation RPC so fixture membership has no spare personal
-- account that could interfere with the real removal function.
INSERT INTO public.account_invitations (account_id, token_hash, role, expires_at)
SELECT first_account, repeat('f', 64), 'agent', now() + interval '1 hour' FROM demo_policy_fixture;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
SELECT public.redeem_invitation(repeat('f', 64));
RESET ROLE;

INSERT INTO public.contacts (id, account_id, user_id, phone)
SELECT '20000000-0000-4000-8000-000000000001'::uuid, first_account, '10000000-0000-4000-8000-000000000001'::uuid, '+12025550191'
FROM demo_policy_fixture
UNION ALL SELECT '20000000-0000-4000-8000-000000000002', first_account, '10000000-0000-4000-8000-000000000001', '+12025550192'
FROM demo_policy_fixture
UNION ALL SELECT '20000000-0000-4000-8000-000000000003', second_account, '10000000-0000-4000-8000-000000000003', '+12025550193'
FROM demo_policy_fixture;

INSERT INTO public.conversations (id, account_id, user_id, contact_id, assigned_agent_id)
SELECT '30000000-0000-4000-8000-000000000001'::uuid, first_account, '10000000-0000-4000-8000-000000000001'::uuid,
       '20000000-0000-4000-8000-000000000001'::uuid, '10000000-0000-4000-8000-000000000002'::uuid
FROM demo_policy_fixture
UNION ALL SELECT '30000000-0000-4000-8000-000000000002', first_account, '10000000-0000-4000-8000-000000000001',
       '20000000-0000-4000-8000-000000000002', null
FROM demo_policy_fixture
UNION ALL SELECT '30000000-0000-4000-8000-000000000003', second_account, '10000000-0000-4000-8000-000000000003',
       '20000000-0000-4000-8000-000000000003', null
FROM demo_policy_fixture;

INSERT INTO storage.objects (bucket_id, name)
SELECT 'chat-media', 'account-' || first_account || '/synthetic.txt' FROM demo_policy_fixture;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  first_account uuid := (SELECT f.first_account FROM demo_policy_fixture f);
  second_account uuid := (SELECT f.second_account FROM demo_policy_fixture f);
  staff uuid := '10000000-0000-4000-8000-000000000002';
  assigned uuid := '30000000-0000-4000-8000-000000000001';
  recorded jsonb;
BEGIN
  IF (SELECT array_agg(id) FROM public.conversations) IS DISTINCT FROM ARRAY[assigned] THEN
    RAISE EXCEPTION 'Assigned employee can read unexpected conversations';
  END IF;
  recorded := public.record_simulated_message(first_account, assigned, 'Synthetic reply', false);
  IF (recorded->>'sender_id')::uuid IS DISTINCT FROM staff THEN
    RAISE EXCEPTION 'Simulation sender attribution mismatch';
  END IF;
  BEGIN
    PERFORM public.record_simulated_message(first_account, '30000000-0000-4000-8000-000000000002', 'Synthetic', false);
    RAISE EXCEPTION 'Unassigned send was allowed';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    PERFORM public.record_simulated_message(second_account, '30000000-0000-4000-8000-000000000003', 'Synthetic', false);
    RAISE EXCEPTION 'Cross-enterprise send was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF EXISTS (SELECT FROM storage.objects WHERE bucket_id = 'chat-media')
     OR EXISTS (SELECT FROM public.workspace_audit_log)
     OR has_table_privilege('public.messages', 'INSERT') THEN
    RAISE EXCEPTION 'Employee has unexpected Storage, audit or message write access';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
  PERFORM public.remove_account_member(staff);
  IF NOT EXISTS (SELECT FROM public.workspace_audit_log WHERE action = 'member_departed' AND target_id = staff)
     OR NOT EXISTS (SELECT FROM public.messages WHERE conversation_id = assigned AND sender_id = staff) THEN
    RAISE EXCEPTION 'Audit event or historic reply missing after removal';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', staff::text, true);
  IF EXISTS (SELECT FROM public.conversations WHERE id = assigned)
     OR EXISTS (SELECT FROM public.messages WHERE conversation_id = assigned) THEN
    RAISE EXCEPTION 'Former employee retains workspace access';
  END IF;
END;
$$;
RESET ROLE;

ROLLBACK;
