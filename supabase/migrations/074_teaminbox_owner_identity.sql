ALTER TABLE public.teaminbox_platform_owner ADD COLUMN user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT;
UPDATE public.teaminbox_platform_owner p SET user_id=i.used_by
FROM public.enterprise_registration_invites i
JOIN public.enterprise_registration_requests r ON r.id=i.request_id
WHERE p.registration_request_id=r.id AND r.decision='approved' AND i.used_at IS NOT NULL;
DELETE FROM public.teaminbox_platform_owner WHERE user_id IS NULL;
ALTER TABLE public.teaminbox_platform_owner DROP COLUMN registration_request_id, ALTER COLUMN user_id SET NOT NULL;

CREATE FUNCTION public.teaminbox_has_platform_access() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.teaminbox_platform_owner WHERE user_id=auth.uid())
$$;
REVOKE ALL ON FUNCTION public.teaminbox_has_platform_access() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_has_platform_access() TO authenticated;

CREATE OR REPLACE FUNCTION public.teaminbox_assert_platform_owner() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.teaminbox_has_platform_access() THEN
    RAISE EXCEPTION 'Platform owner required' USING ERRCODE='42501';
  END IF;
END;
$$;

-- Auth Admin creates this identity with trusted app metadata. Public user metadata is ignored.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  full_name text := coalesce(NEW.raw_user_meta_data->>'full_name','');
  workspace uuid;
BEGIN
  IF NEW.raw_app_meta_data->>'teaminbox_identity' IN ('platform_owner','pending_enterprise') THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.accounts(name,owner_user_id)
  VALUES(coalesce(nullif(full_name,''),NEW.email,'My account'),NEW.id)
  RETURNING id INTO workspace;
  INSERT INTO public.profiles(user_id,full_name,email,account_id,account_role)
  VALUES(NEW.id,full_name,NEW.email,workspace,'owner');
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Failed to bootstrap account/profile for user %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;
