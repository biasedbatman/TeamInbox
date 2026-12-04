CREATE TABLE public.enterprise_registration_invites (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  used_by uuid,
  used_at timestamptz
);
ALTER TABLE public.enterprise_registration_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.enterprise_registration_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.enterprise_registration_invites TO service_role;

ALTER TABLE public.profiles ADD COLUMN login_mobile text;

CREATE FUNCTION public.protect_teaminbox_login_mobile() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon','authenticated') AND NEW.login_mobile IS DISTINCT FROM OLD.login_mobile THEN
    RAISE EXCEPTION 'Login mobile is managed by TeamInbox' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_teaminbox_login_mobile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER protect_teaminbox_login_mobile BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_teaminbox_login_mobile();

-- Auth Admin sets app metadata after creating an Auth user, in the same
-- transaction. A failed invite or membership check rolls back Auth and CRM.
CREATE FUNCTION public.finish_teaminbox_onboarding() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  request jsonb := NEW.raw_app_meta_data->'teaminbox_onboarding';
  personal_account uuid;
  target_account uuid;
  actor uuid;
  mobile text := '+' || split_part(NEW.email, '@', 1);
BEGIN
  IF request IS NULL OR request IS NOT DISTINCT FROM OLD.raw_app_meta_data->'teaminbox_onboarding' THEN
    RETURN NEW;
  END IF;
  IF NEW.email <> substring(mobile from 2) || '@login.teaminbox.example'
     OR mobile !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'Invalid TeamInbox login identity';
  END IF;
  SELECT p.account_id INTO STRICT personal_account
  FROM public.profiles p JOIN public.accounts a ON a.id = p.account_id
  WHERE p.user_id = NEW.id AND p.account_role = 'owner' AND a.owner_user_id = NEW.id;

  IF request->>'kind' = 'enterprise' THEN
    UPDATE public.enterprise_registration_invites
    SET used_by = NEW.id, used_at = now()
    WHERE token_hash = request->>'invite_hash' AND used_by IS NULL AND expires_at > now();
    IF NOT FOUND THEN RAISE EXCEPTION 'Registration invitation is invalid or used'; END IF;
    UPDATE public.accounts SET name = request->>'enterprise_name', default_currency = 'INR'
    WHERE id = personal_account;
    UPDATE public.profiles SET login_mobile = mobile, email = request->>'contact_email'
    WHERE user_id = NEW.id;
    INSERT INTO public.workspace_audit_log(account_id, actor_id, action, target_id)
    VALUES (personal_account, NEW.id, 'enterprise_registered', NEW.id);
  ELSIF request->>'kind' = 'employee' THEN
    target_account := (request->>'account_id')::uuid;
    actor := (request->>'actor_id')::uuid;
    PERFORM 1 FROM public.profiles
    WHERE user_id = actor AND account_id = target_account AND account_role IN ('owner', 'admin')
    FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Administrator permission required'; END IF;
    UPDATE public.profiles SET account_id = target_account, account_role = 'agent', login_mobile = mobile
    WHERE user_id = NEW.id;
    DELETE FROM public.accounts WHERE id = personal_account;
    INSERT INTO public.workspace_audit_log(account_id, actor_id, action, target_id)
    VALUES (target_account, actor, 'employee_provisioned', NEW.id);
  ELSE
    RAISE EXCEPTION 'Unsupported TeamInbox onboarding request';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_teaminbox_onboarding() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER finish_teaminbox_onboarding
  AFTER UPDATE OF raw_app_meta_data ON auth.users FOR EACH ROW
  EXECUTE FUNCTION public.finish_teaminbox_onboarding();

-- Reuse removal for immediate revocation. Keep a private roster entry
-- so an administrator can restore the account through normal redemption.
CREATE TABLE public.suspended_workspace_employees (
  account_id uuid NOT NULL,
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  login_mobile text,
  personal_account_id uuid NOT NULL,
  previous_role text NOT NULL CHECK (previous_role IN ('agent','viewer')),
  FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT
);
ALTER TABLE public.suspended_workspace_employees ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.suspended_workspace_employees FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.suspended_workspace_employees TO authenticated;
CREATE POLICY suspended_workspace_employees_admin_read ON public.suspended_workspace_employees
FOR SELECT TO authenticated USING (public.is_account_member(account_id, 'admin'));

CREATE FUNCTION public.set_workspace_employee_suspended(target uuid, suspended boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  actor uuid := auth.uid();
  workspace uuid;
  staff public.profiles;
  saved public.suspended_workspace_employees;
  new_personal uuid;
  token text;
  original_sub text := current_setting('request.jwt.claim.sub', true);
BEGIN
  PERFORM 1 FROM public.profiles WHERE user_id IN (actor, target) ORDER BY user_id FOR UPDATE;
  SELECT account_id INTO workspace FROM public.profiles
  WHERE user_id = actor AND account_role IN ('owner','admin');
  IF workspace IS NULL OR target IS NULL OR target = actor OR suspended IS NULL THEN
    RAISE EXCEPTION 'Administrator permission required' USING ERRCODE = '42501';
  END IF;
  IF suspended THEN
    SELECT * INTO staff FROM public.profiles
    WHERE user_id = target AND account_id = workspace AND account_role IN ('agent','viewer');
    IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found' USING ERRCODE = '42501'; END IF;
    new_personal := public.remove_account_member(target);
    INSERT INTO public.suspended_workspace_employees
    VALUES (workspace, target, staff.full_name, staff.login_mobile, new_personal, staff.account_role::text);
  ELSE
    SELECT * INTO saved FROM public.suspended_workspace_employees
    WHERE user_id = target AND account_id = workspace FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Suspended employee not found' USING ERRCODE = '42501'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE user_id = target AND account_id = saved.personal_account_id
    ) THEN RAISE EXCEPTION 'Former employee has joined another workspace' USING ERRCODE = '42501'; END IF;
    token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    INSERT INTO public.account_invitations(account_id,token_hash,role,created_by_user_id,expires_at)
    VALUES (workspace,token,saved.previous_role::public.account_role_enum,actor,now() + interval '1 minute');
    PERFORM set_config('request.jwt.claim.sub', target::text, true);
    PERFORM public.redeem_invitation(token);
    PERFORM set_config('request.jwt.claim.sub', coalesce(original_sub,''), true);
    DELETE FROM public.suspended_workspace_employees WHERE user_id = target;
  END IF;
  INSERT INTO public.workspace_audit_log(account_id,actor_id,action,target_id)
  VALUES (workspace,actor,CASE WHEN suspended THEN 'employee_suspended' ELSE 'employee_restored' END,target);
END;
$$;
REVOKE ALL ON FUNCTION public.set_workspace_employee_suspended(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_workspace_employee_suspended(uuid, boolean) TO authenticated;
