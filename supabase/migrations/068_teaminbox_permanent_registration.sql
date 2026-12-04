CREATE TABLE public.enterprise_registration_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enterprise text NOT NULL,
  administrator text NOT NULL,
  mobile text NOT NULL,
  email text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  decision text CHECK (decision IN ('approved','declined'))
);
CREATE INDEX enterprise_registration_requests_submitted_idx ON public.enterprise_registration_requests(submitted_at);
ALTER TABLE public.enterprise_registration_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.enterprise_registration_requests FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.request_teaminbox_registration(enterprise text, administrator text, mobile text, email text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  e text := trim(enterprise);
  a text := trim(administrator);
  m text := trim(mobile);
  c text := lower(trim(email));
BEGIN
  IF e IS NULL OR a IS NULL OR m IS NULL OR c IS NULL OR length(e) NOT BETWEEN 2 AND 120
     OR length(a) NOT BETWEEN 2 AND 100 OR m !~ '^\+[1-9][0-9]{7,14}$'
     OR length(c) > 254 OR c !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RETURN false;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(693840511);
  IF EXISTS (SELECT 1 FROM public.enterprise_registration_requests r
             WHERE r.submitted_at > now() - interval '7 days' AND (r.email = c OR r.mobile = m))
     OR (SELECT count(*) FROM public.enterprise_registration_requests
         WHERE submitted_at > now() - interval '1 hour') >= 20
     OR (SELECT count(*) FROM public.enterprise_registration_requests
         WHERE submitted_at > now() - interval '1 day') >= 80 THEN
    RETURN true;
  END IF;
  INSERT INTO public.enterprise_registration_requests(enterprise,administrator,mobile,email) VALUES (e,a,m,c);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.request_teaminbox_registration(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_teaminbox_registration(text,text,text,text) TO anon, authenticated;

ALTER TABLE public.enterprise_registration_invites ADD COLUMN request_id uuid REFERENCES public.enterprise_registration_requests(id);
CREATE UNIQUE INDEX one_invite_per_registration_request ON public.enterprise_registration_invites(request_id) WHERE request_id IS NOT NULL;

CREATE FUNCTION public.check_teaminbox_invitation_contact() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.enterprise_registration_requests r JOIN auth.users u ON u.id = NEW.used_by
    WHERE r.id = NEW.request_id AND r.decision = 'approved'
      AND u.email = substring(r.mobile FROM 2) || '@login.teaminbox.example'
      AND lower(u.raw_app_meta_data->'teaminbox_onboarding'->>'contact_email') = r.email
  ) THEN RAISE EXCEPTION 'Approved invitation does not match registration contact'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_teaminbox_invitation_contact() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER check_teaminbox_invitation_contact BEFORE UPDATE OF used_by ON public.enterprise_registration_invites
FOR EACH ROW WHEN (NEW.request_id IS NOT NULL AND NEW.used_by IS NOT NULL)
EXECUTE FUNCTION public.check_teaminbox_invitation_contact();

CREATE TABLE public.teaminbox_capacity (
  singleton boolean PRIMARY KEY CHECK (singleton),
  max_enterprises integer NOT NULL DEFAULT 40 CHECK (max_enterprises > 0),
  max_users integer NOT NULL DEFAULT 400 CHECK (max_users > 0),
  max_database_bytes bigint NOT NULL DEFAULT 425000000 CHECK (max_database_bytes > 0),
  warn_percent integer NOT NULL DEFAULT 75 CHECK (warn_percent BETWEEN 1 AND 99),
  provider_paused boolean NOT NULL DEFAULT false,
  provider_metrics jsonb NOT NULL DEFAULT '{}'::jsonb
);
INSERT INTO public.teaminbox_capacity(singleton) VALUES (true);
ALTER TABLE public.teaminbox_capacity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teaminbox_capacity FROM PUBLIC, anon, authenticated;
CREATE TABLE public.teaminbox_capacity_operators (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.teaminbox_capacity_operators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teaminbox_capacity_operators FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.check_teaminbox_provisioning_capacity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  limits public.teaminbox_capacity;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(693840512);
  SELECT * INTO STRICT limits FROM public.teaminbox_capacity;
  IF limits.provider_paused OR (SELECT count(*) FROM auth.users) > limits.max_users
    OR pg_catalog.pg_database_size(pg_catalog.current_database()) >= limits.max_database_bytes
    OR (NEW.raw_app_meta_data->'teaminbox_onboarding'->>'kind' = 'enterprise'
      AND (SELECT count(*) FROM public.accounts WHERE enterprise_onboarded) >= limits.max_enterprises)
  THEN RAISE EXCEPTION 'TeamInbox onboarding is temporarily at capacity'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_teaminbox_provisioning_capacity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER check_teaminbox_provisioning_capacity BEFORE UPDATE OF raw_app_meta_data ON auth.users
FOR EACH ROW WHEN (NEW.raw_app_meta_data ? 'teaminbox_onboarding'
  AND NEW.raw_app_meta_data->'teaminbox_onboarding' IS DISTINCT FROM OLD.raw_app_meta_data->'teaminbox_onboarding')
EXECUTE FUNCTION public.check_teaminbox_provisioning_capacity();

CREATE FUNCTION public.teaminbox_capacity_snapshot() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE result jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT EXISTS (
    SELECT 1 FROM public.teaminbox_capacity_operators WHERE user_id = auth.uid()
  ) THEN RAISE EXCEPTION 'Operator access required' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'enterprise_count', (SELECT count(*) FROM public.accounts WHERE enterprise_onboarded),
    'registered_users', (SELECT count(*) FROM auth.users),
    'active_users_30d', (SELECT count(*) FROM auth.users WHERE last_sign_in_at >= now() - interval '30 days'),
    'database_bytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
    'storage_bytes', (SELECT coalesce(sum((metadata->>'size')::bigint),0) FROM storage.objects WHERE metadata->>'size' ~ '^[0-9]{1,18}$'),
    'sampled_at', now(), 'limits', to_jsonb(c) - 'singleton' - 'provider_metrics',
    'provider_metrics', c.provider_metrics
  ) INTO result FROM public.teaminbox_capacity c;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.teaminbox_capacity_snapshot() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_capacity_snapshot() TO authenticated, service_role;
