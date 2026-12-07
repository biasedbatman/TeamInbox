CREATE TABLE public.teaminbox_platform_owner (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  registration_request_id uuid NOT NULL UNIQUE REFERENCES public.enterprise_registration_requests(id)
);
ALTER TABLE public.teaminbox_platform_owner ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teaminbox_platform_owner FROM PUBLIC, anon, authenticated;

CREATE TABLE public.teaminbox_platform_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor uuid NOT NULL,
  action text NOT NULL,
  subject uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.teaminbox_platform_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teaminbox_platform_audit FROM PUBLIC, anon, authenticated;

CREATE TABLE public.teaminbox_platform_staff_pauses (
  account_id uuid PRIMARY KEY REFERENCES public.accounts(id) ON DELETE RESTRICT
);
ALTER TABLE public.teaminbox_platform_staff_pauses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teaminbox_platform_staff_pauses FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.teaminbox_assert_platform_owner() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.teaminbox_platform_owner o
    JOIN public.enterprise_registration_invites i ON i.request_id=o.registration_request_id
    JOIN public.enterprise_registration_requests r ON r.id=o.registration_request_id
    WHERE i.used_by=auth.uid() AND i.used_at IS NOT NULL AND r.decision='approved'
  ) THEN RAISE EXCEPTION 'Platform owner required' USING ERRCODE='42501'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.teaminbox_assert_platform_owner() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.teaminbox_platform_overview() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public.teaminbox_assert_platform_owner();
  RETURN jsonb_build_object(
    'requests',(SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) FROM (
      SELECT r.id,r.enterprise,r.administrator,r.email,r.mobile,r.submitted_at,r.decision,i.expires_at
      FROM public.enterprise_registration_requests r LEFT JOIN public.enterprise_registration_invites i ON i.request_id=r.id
      WHERE i.used_at IS NULL ORDER BY (r.decision IS NULL) DESC,r.submitted_at DESC LIMIT 100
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

CREATE FUNCTION public.teaminbox_platform_review(target uuid, decision text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE request_row public.enterprise_registration_requests; invite_row public.enterprise_registration_invites;
  secret text; expiry timestamptz := now()+interval '7 days'; hash text;
BEGIN
  PERFORM public.teaminbox_assert_platform_owner();
  SELECT * INTO request_row FROM public.enterprise_registration_requests WHERE id=target FOR UPDATE;
  IF NOT FOUND OR decision IS NULL OR decision NOT IN ('approve','decline') THEN RAISE EXCEPTION 'Invalid registration decision' USING ERRCODE='22023'; END IF;
  SELECT * INTO invite_row FROM public.enterprise_registration_invites WHERE request_id=target FOR UPDATE;
  IF invite_row.used_by IS NOT NULL OR request_row.decision='declined'
    OR EXISTS(SELECT 1 FROM auth.users WHERE email=substring(request_row.mobile FROM 2)||'@login.teaminbox.example')
  THEN RAISE EXCEPTION 'Registration already resolved or mobile already registered' USING ERRCODE='PT409'; END IF;
  IF decision='decline' THEN
    UPDATE public.enterprise_registration_requests SET decision='declined' WHERE id=target;
    UPDATE public.enterprise_registration_invites SET expires_at=now() WHERE request_id=target;
    INSERT INTO public.teaminbox_platform_audit(actor,action,subject) VALUES(auth.uid(),'registration_declined',target);
    RETURN jsonb_build_object('decision','declined');
  END IF;
  IF invite_row.expires_at > now() THEN RAISE EXCEPTION 'An unused invitation is already valid' USING ERRCODE='PT409'; END IF;
  secret := encode(extensions.gen_random_bytes(32),'hex');
  hash := encode(pg_catalog.sha256(convert_to(secret,'UTF8')),'hex');
  UPDATE public.enterprise_registration_requests SET decision='approved' WHERE id=target;
  INSERT INTO public.enterprise_registration_invites(token_hash,expires_at,request_id) VALUES(hash,expiry,target)
  ON CONFLICT(request_id) WHERE request_id IS NOT NULL DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at;
  INSERT INTO public.teaminbox_platform_audit(actor,action,subject) VALUES(auth.uid(),'administrator_invitation_issued',target);
  RETURN jsonb_build_object('decision','approved','invitation',secret,'expires_at',expiry);
END;
$$;

CREATE FUNCTION public.teaminbox_platform_pause_staff(target uuid, paused boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public.teaminbox_assert_platform_owner();
  IF paused IS NULL THEN RAISE EXCEPTION 'Pause state required' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM public.accounts WHERE id=target AND enterprise_onboarded FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Enterprise unavailable' USING ERRCODE='22023'; END IF;
  IF paused THEN
    INSERT INTO public.teaminbox_platform_staff_pauses(account_id) VALUES(target) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.teaminbox_platform_staff_pauses WHERE account_id=target;
  END IF;
  IF FOUND THEN
    INSERT INTO public.teaminbox_platform_audit(actor,action,subject)
    VALUES(auth.uid(),CASE WHEN paused THEN 'staff_provisioning_paused' ELSE 'staff_provisioning_resumed' END,target);
  END IF;
END;
$$;

CREATE FUNCTION public.teaminbox_check_platform_staff_pause() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE workspace uuid := (NEW.raw_app_meta_data->'teaminbox_onboarding'->>'account_id')::uuid;
BEGIN
  PERFORM 1 FROM public.accounts WHERE id=workspace FOR SHARE;
  IF EXISTS(SELECT 1 FROM public.teaminbox_platform_staff_pauses WHERE account_id=workspace) THEN
    RAISE EXCEPTION 'Employee provisioning is paused for this enterprise';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER teaminbox_check_platform_staff_pause BEFORE UPDATE OF raw_app_meta_data ON auth.users
FOR EACH ROW WHEN (NEW.raw_app_meta_data->'teaminbox_onboarding'->>'kind'='employee'
  AND NEW.raw_app_meta_data->'teaminbox_onboarding' IS DISTINCT FROM OLD.raw_app_meta_data->'teaminbox_onboarding')
EXECUTE FUNCTION public.teaminbox_check_platform_staff_pause();

REVOKE ALL ON FUNCTION public.teaminbox_check_platform_staff_pause(),public.teaminbox_platform_overview(),
  public.teaminbox_platform_review(uuid,text),public.teaminbox_platform_pause_staff(uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_platform_overview(),public.teaminbox_platform_review(uuid,text),
  public.teaminbox_platform_pause_staff(uuid,boolean) TO authenticated;

CREATE FUNCTION public.teaminbox_audit_administrator_activation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.teaminbox_platform_audit(actor,action,subject)
  VALUES(NEW.used_by,'administrator_activated',NEW.request_id);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.teaminbox_audit_administrator_activation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER teaminbox_audit_administrator_activation
AFTER UPDATE OF used_at ON public.enterprise_registration_invites
FOR EACH ROW WHEN (OLD.used_at IS NULL AND NEW.used_at IS NOT NULL
  AND NEW.used_by IS NOT NULL AND NEW.request_id IS NOT NULL)
EXECUTE FUNCTION public.teaminbox_audit_administrator_activation();
