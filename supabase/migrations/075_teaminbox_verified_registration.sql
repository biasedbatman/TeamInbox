ALTER TABLE public.enterprise_registration_requests ADD COLUMN applicant_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT;

CREATE TABLE public.teaminbox_verification_attempts (
  attempted_at timestamptz NOT NULL DEFAULT now(),
  address_hash text NOT NULL
);
ALTER TABLE public.teaminbox_verification_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teaminbox_verification_attempts FROM PUBLIC, anon, authenticated;
CREATE INDEX teaminbox_verification_attempts_time ON public.teaminbox_verification_attempts(attempted_at);

CREATE FUNCTION public.teaminbox_reserve_verification(address_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(693840513);
  DELETE FROM public.teaminbox_verification_attempts WHERE attempted_at < now()-interval '1 day';
  IF (SELECT count(*) FROM public.teaminbox_verification_attempts) >= 80
    OR (SELECT count(*) FROM public.teaminbox_verification_attempts WHERE attempted_at > now()-interval '1 hour') >= 20
    OR EXISTS (SELECT 1 FROM public.teaminbox_verification_attempts a WHERE a.address_hash=$1 AND a.attempted_at > now()-interval '2 minutes')
  THEN RETURN false; END IF;
  INSERT INTO public.teaminbox_verification_attempts(address_hash) VALUES($1);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.teaminbox_reserve_verification(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_reserve_verification(text) TO service_role;

CREATE FUNCTION public.teaminbox_submit_verified_registration(enterprise text, administrator text, mobile text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE applicant auth.users;
BEGIN
  SELECT * INTO applicant FROM auth.users WHERE id=auth.uid()
    AND raw_app_meta_data->>'teaminbox_identity'='pending_enterprise'
    AND email_confirmed_at IS NOT NULL AND nullif(encrypted_password,'') IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Verified email and password required' USING ERRCODE='42501'; END IF;
  IF enterprise IS NULL OR length(trim(enterprise)) NOT BETWEEN 2 AND 120
    OR administrator IS NULL OR length(trim(administrator)) NOT BETWEEN 2 AND 100
    OR mobile IS NULL OR mobile !~ '^\+[1-9][0-9]{7,14}$'
  THEN RAISE EXCEPTION 'Invalid company details' USING ERRCODE='22023'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(693840511);
  IF EXISTS (SELECT 1 FROM public.enterprise_registration_requests WHERE applicant_user_id=applicant.id) THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.enterprise_registration_requests WHERE submitted_at > now()-interval '1 day') >= 80
    OR (SELECT count(*) FROM public.enterprise_registration_requests WHERE submitted_at > now()-interval '1 hour') >= 20
  THEN RAISE EXCEPTION 'Registration temporarily limited' USING ERRCODE='PT429'; END IF;
  INSERT INTO public.enterprise_registration_requests(enterprise,administrator,mobile,email,applicant_user_id)
  VALUES(trim(enterprise),trim(administrator),mobile,lower(applicant.email),applicant.id);
END;
$$;

CREATE FUNCTION public.teaminbox_registration_status() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce((SELECT coalesce(r.decision,'pending') FROM public.enterprise_registration_requests r
                   WHERE r.applicant_user_id=auth.uid()),
                  CASE WHEN EXISTS (SELECT 1 FROM auth.users WHERE id=auth.uid()
                     AND raw_app_meta_data->>'teaminbox_identity'='pending_enterprise') THEN 'incomplete' END)
$$;

CREATE OR REPLACE FUNCTION public.teaminbox_platform_review(target uuid, decision text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE request_row public.enterprise_registration_requests; workspace uuid; limits public.teaminbox_capacity;
BEGIN
  PERFORM public.teaminbox_assert_platform_owner();
  SELECT * INTO request_row FROM public.enterprise_registration_requests WHERE id=target FOR UPDATE;
  IF NOT FOUND OR decision IS NULL OR decision NOT IN ('approve','decline')
  THEN RAISE EXCEPTION 'Invalid registration decision' USING ERRCODE='22023'; END IF;
  IF request_row.decision='declined' OR (request_row.decision='approved' AND request_row.applicant_user_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.enterprise_registration_invites WHERE request_id=target AND used_at IS NOT NULL)
  THEN RAISE EXCEPTION 'Registration already resolved' USING ERRCODE='PT409'; END IF;

  IF decision='decline' THEN
    UPDATE public.enterprise_registration_requests SET decision='declined' WHERE id=target;
    UPDATE public.enterprise_registration_invites SET expires_at=least(expires_at,now()) WHERE request_id=target AND used_by IS NULL;
    INSERT INTO public.teaminbox_platform_audit(actor,action,subject) VALUES(auth.uid(),'registration_declined',target);
    RETURN jsonb_build_object('decision','declined');
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(693840512);
  SELECT * INTO STRICT limits FROM public.teaminbox_capacity;
  IF limits.provider_paused OR (SELECT count(*) FROM auth.users) > limits.max_users
    OR pg_catalog.pg_database_size(pg_catalog.current_database()) >= limits.max_database_bytes
    OR (SELECT count(*) FROM public.accounts WHERE enterprise_onboarded) >= limits.max_enterprises
  THEN RAISE EXCEPTION 'TeamInbox onboarding is temporarily at capacity' USING ERRCODE='PT429'; END IF;
  PERFORM 1 FROM auth.users u WHERE u.id=request_row.applicant_user_id AND u.email_confirmed_at IS NOT NULL
    AND lower(u.email)=request_row.email AND u.raw_app_meta_data->>'teaminbox_identity'='pending_enterprise' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Registration requires a verified email' USING ERRCODE='PT409'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE user_id=request_row.applicant_user_id OR login_mobile=request_row.mobile)
    OR EXISTS (SELECT 1 FROM auth.users WHERE email=substring(request_row.mobile FROM 2)||'@login.teaminbox.example')
  THEN RAISE EXCEPTION 'An account already uses these details' USING ERRCODE='PT409'; END IF;
  INSERT INTO public.accounts(name,owner_user_id,default_currency,enterprise_onboarded)
  VALUES(request_row.enterprise,request_row.applicant_user_id,'INR',true) RETURNING id INTO workspace;
  INSERT INTO public.profiles(user_id,full_name,email,login_mobile,account_id,account_role)
  VALUES(request_row.applicant_user_id,request_row.administrator,request_row.email,request_row.mobile,workspace,'owner');
  UPDATE public.enterprise_registration_requests SET decision='approved' WHERE id=target;
  INSERT INTO public.workspace_audit_log(account_id,actor_id,action,target_id)
  VALUES(workspace,request_row.applicant_user_id,'enterprise_registered',request_row.applicant_user_id);
  INSERT INTO public.teaminbox_platform_audit(actor,action,subject) VALUES(auth.uid(),'registration_approved',target);
  RETURN jsonb_build_object('decision','approved');
END;
$$;

CREATE OR REPLACE FUNCTION public.teaminbox_platform_overview() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public.teaminbox_assert_platform_owner();
  RETURN jsonb_build_object(
    'requests',(SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) FROM (
      SELECT r.id,r.enterprise,r.administrator,r.email,r.mobile,r.submitted_at,r.decision,
        (r.applicant_user_id IS NOT NULL AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=r.email) AS verified
      FROM public.enterprise_registration_requests r
      LEFT JOIN auth.users u ON u.id=r.applicant_user_id
      WHERE NOT EXISTS (SELECT 1 FROM public.enterprise_registration_invites i WHERE i.request_id=r.id AND i.used_at IS NOT NULL)
      ORDER BY (r.decision IS NULL) DESC,r.submitted_at DESC LIMIT 100
    ) q),
    'enterprises',(SELECT coalesce(jsonb_agg(to_jsonb(e)),'[]'::jsonb) FROM (
      SELECT a.id,a.name,(SELECT count(*) FROM public.profiles p WHERE p.account_id=a.id) members,
      EXISTS(SELECT 1 FROM public.teaminbox_platform_staff_pauses s WHERE s.account_id=a.id) staff_paused
      FROM public.accounts a WHERE a.enterprise_onboarded ORDER BY a.name
    ) e),
    'audit',(SELECT coalesce(jsonb_agg(to_jsonb(h)),'[]'::jsonb) FROM (
      SELECT id,action,subject,recorded_at FROM public.teaminbox_platform_audit ORDER BY id DESC LIMIT 100
    ) h)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.teaminbox_submit_verified_registration(text,text,text),public.teaminbox_registration_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_submit_verified_registration(text,text,text),public.teaminbox_registration_status() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.request_teaminbox_registration(text,text,text,text) FROM anon, authenticated;
