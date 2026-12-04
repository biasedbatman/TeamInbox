CREATE FUNCTION public.teaminbox_twilio_usage() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT EXISTS (
    SELECT 1 FROM public.teaminbox_capacity_operators WHERE user_id=auth.uid()
  ) THEN RAISE EXCEPTION 'Operator access required' USING ERRCODE='42501'; END IF;
  RETURN (SELECT jsonb_build_object(
    'inbound',count(*) FILTER (WHERE e.direction='inbound'),
    'outbound_attempts',count(*) FILTER (WHERE e.direction='outbound'),
    'provider_accepted',count(*) FILTER (WHERE e.direction='outbound' AND e.provider_sid IS NOT NULL),
    'delivered',count(*) FILTER (WHERE e.direction='outbound' AND e.provider_status IN ('delivered','read')),
    'uncertain',count(*) FILTER (WHERE e.direction='outbound' AND e.provider_status IN ('submitting','uncertain'))
  ) FROM public.teaminbox_twilio_events e);
END;
$$;
REVOKE ALL ON FUNCTION public.teaminbox_twilio_usage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_twilio_usage() TO authenticated, service_role;
