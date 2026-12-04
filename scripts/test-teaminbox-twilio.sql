DO $$
DECLARE
  owner uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  workspace uuid;
  connection uuid;
  thread uuid;
  message_key uuid := gen_random_uuid();
  r jsonb;
  sid text := 'SM'||repeat('b',32);
BEGIN
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
  (owner,'test-twilio-owner@example.invalid','{"full_name":"Owner"}'),
  (outsider,'test-twilio-other@example.invalid','{"full_name":"Other"}');
  SELECT account_id INTO STRICT workspace FROM public.profiles WHERE user_id=owner;
  INSERT INTO public.teaminbox_twilio_senders(account_id,sender_number,account_sid,vault_secret,mode,trial_recipient,trial_template,inbound_enabled,daily_send_limit,total_send_limit)
  VALUES (workspace,'+12025550166','AC'||repeat('a',32),vault.create_secret('synthetic-only'),'trial','+12025550165','HX'||repeat('a',32),true,1,1) RETURNING id INTO connection;
  PERFORM public.teaminbox_twilio_receive(connection,sid,'+12025550165','Synthetic Customer','Inbound');
  PERFORM public.teaminbox_twilio_receive(connection,sid,'+12025550165','Synthetic Customer','Inbound duplicate');
  SELECT id INTO STRICT thread FROM public.conversations WHERE teaminbox_twilio_sender=connection;
  IF (SELECT count(*) FROM public.messages WHERE conversation_id=thread) <> 1 THEN RAISE EXCEPTION 'Duplicate inbound'; END IF;
  BEGIN
    PERFORM public.teaminbox_twilio_reserve(outsider,thread,gen_random_uuid(),'Cross-tenant');
    RAISE EXCEPTION 'Isolation failed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  r:=public.teaminbox_twilio_reserve(owner,thread,message_key,NULL);
  IF (SELECT sender_id FROM public.messages WHERE id=(r->>'message')::uuid) IS DISTINCT FROM owner THEN RAISE EXCEPTION 'No author'; END IF;
  IF public.teaminbox_twilio_reserve(owner,thread,message_key,NULL)->>'duplicate' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Outbox replay'; END IF;
  BEGIN
    PERFORM public.teaminbox_twilio_reserve(owner,thread,gen_random_uuid(),NULL);
    RAISE EXCEPTION 'Budget failed';
  EXCEPTION WHEN SQLSTATE 'PT429' THEN NULL; END;
  PERFORM public.teaminbox_twilio_status(connection,(r->>'event')::uuid,'SM'||repeat('c',32),'delivered',NULL);
  PERFORM public.teaminbox_twilio_status(connection,(r->>'event')::uuid,'SM'||repeat('c',32),'sent',NULL);
  IF (SELECT status FROM public.messages WHERE id=(r->>'message')::uuid) IS DISTINCT FROM 'delivered' THEN RAISE EXCEPTION 'Delivery regressed'; END IF;
  RAISE NOTICE 'Inbound deduplication, tenant isolation, attribution, outbound idempotency, send limit and status ordering passed';
END;
$$;
