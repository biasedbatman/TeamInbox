-- Native Cloud API test access is approved independently of workspace signup.
CREATE TABLE public.teaminbox_meta_test_approvals (
  account_id uuid PRIMARY KEY REFERENCES public.accounts(id) ON DELETE RESTRICT,
  phone_number_id text NOT NULL UNIQUE CHECK (phone_number_id ~ '^[0-9]{1,30}$'),
  waba_id text NOT NULL CHECK (waba_id ~ '^[0-9]{1,30}$'),
  recipient text NOT NULL CHECK (recipient ~ '^[1-9][0-9]{7,14}$')
);
ALTER TABLE public.teaminbox_meta_test_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teaminbox_meta_test_approvals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.teaminbox_meta_test_approvals TO service_role;

CREATE FUNCTION public.teaminbox_can_configure_meta() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.accounts a ON a.id=p.account_id AND a.enterprise_onboarded
    JOIN public.teaminbox_meta_test_approvals m ON m.account_id=a.id
    WHERE p.user_id=auth.uid() AND p.account_role IN ('owner','admin')
  );
$$;
REVOKE ALL ON FUNCTION public.teaminbox_can_configure_meta() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_can_configure_meta() TO authenticated;

REVOKE ALL ON public.whatsapp_config FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_config TO service_role;
GRANT SELECT, UPDATE ON public.messages TO service_role;
GRANT INSERT ON public.messages TO service_role;
GRANT UPDATE ON public.conversations, public.contacts TO service_role;
