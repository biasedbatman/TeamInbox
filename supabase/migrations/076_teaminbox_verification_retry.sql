CREATE FUNCTION public.teaminbox_verification_retry_after(address_hash text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  checked_at timestamptz;
  available_at timestamptz;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(693840513);
  checked_at := clock_timestamp();
  DELETE FROM public.teaminbox_verification_attempts WHERE attempted_at <= checked_at-interval '1 day';
  SELECT greatest(
    (SELECT max(a.attempted_at)+interval '2 minutes' FROM public.teaminbox_verification_attempts a WHERE a.address_hash=$1),
    (SELECT attempted_at+interval '1 hour' FROM public.teaminbox_verification_attempts WHERE attempted_at>checked_at-interval '1 hour' ORDER BY attempted_at DESC OFFSET 19 LIMIT 1),
    (SELECT attempted_at+interval '1 day' FROM public.teaminbox_verification_attempts ORDER BY attempted_at DESC OFFSET 79 LIMIT 1)
  ) INTO available_at;
  IF available_at>checked_at THEN
    RETURN ceil(extract(epoch FROM available_at-checked_at))::integer;
  END IF;
  INSERT INTO public.teaminbox_verification_attempts(attempted_at,address_hash) VALUES(checked_at,$1);
  RETURN 0;
END;
$$;
REVOKE ALL ON FUNCTION public.teaminbox_verification_retry_after(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_verification_retry_after(text) TO service_role;

CREATE FUNCTION public.teaminbox_remove_pending_starter() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE starter uuid;
BEGIN
  SELECT p.account_id INTO starter FROM public.profiles p
  JOIN public.accounts a ON a.id=p.account_id
  WHERE p.user_id=NEW.id AND p.account_role='owner' AND a.owner_user_id=NEW.id AND NOT a.enterprise_onboarded
  FOR UPDATE OF a;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF OLD.email_confirmed_at IS NOT NULL OR OLD.last_sign_in_at IS NOT NULL
    OR (SELECT count(*) FROM public.profiles WHERE account_id=starter)<>1
    OR EXISTS(SELECT 1 FROM public.contacts WHERE account_id=starter)
    OR EXISTS(SELECT 1 FROM public.conversations WHERE account_id=starter)
  THEN RAISE EXCEPTION 'Pending registration already has a workspace'; END IF;
  DELETE FROM public.profiles WHERE user_id=NEW.id AND account_id=starter;
  DELETE FROM public.accounts WHERE id=starter;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.teaminbox_remove_pending_starter() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER teaminbox_remove_pending_starter BEFORE UPDATE OF raw_app_meta_data ON auth.users
FOR EACH ROW WHEN (NEW.raw_app_meta_data->>'teaminbox_identity'='pending_enterprise'
  AND OLD.raw_app_meta_data->>'teaminbox_identity' IS DISTINCT FROM 'pending_enterprise')
EXECUTE FUNCTION public.teaminbox_remove_pending_starter();
