CREATE OR REPLACE FUNCTION public.request_teaminbox_registration(enterprise text, administrator text, mobile text, email text)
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
             WHERE r.submitted_at > now() - interval '7 days' AND (r.email = c OR r.mobile = m)) THEN
    RETURN true;
  END IF;
  IF (SELECT count(*) FROM public.enterprise_registration_requests
         WHERE submitted_at > now() - interval '1 hour') >= 20
     OR (SELECT count(*) FROM public.enterprise_registration_requests
         WHERE submitted_at > now() - interval '1 day') >= 80 THEN
    RAISE EXCEPTION 'Registration intake is temporarily busy' USING ERRCODE = 'PT429';
  END IF;
  INSERT INTO public.enterprise_registration_requests(enterprise,administrator,mobile,email) VALUES (e,a,m,c);
  RETURN true;
END;
$$;
