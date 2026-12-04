ALTER TABLE public.accounts ADD COLUMN enterprise_onboarded boolean NOT NULL DEFAULT false;
UPDATE public.accounts SET enterprise_onboarded = true
WHERE id IN ('1ec756f8-7515-4ecb-87ee-725f2061bb62','8646f346-45a7-415d-8b80-9a81e0db6c3a');

CREATE FUNCTION public.approve_registered_teaminbox_enterprise() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.accounts SET enterprise_onboarded = true WHERE id = NEW.account_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_registered_teaminbox_enterprise() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER approve_registered_teaminbox_enterprise
AFTER INSERT ON public.workspace_audit_log FOR EACH ROW
WHEN (NEW.action = 'enterprise_registered')
EXECUTE FUNCTION public.approve_registered_teaminbox_enterprise();
