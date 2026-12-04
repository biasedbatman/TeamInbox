CREATE TABLE public.teaminbox_twilio_senders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL UNIQUE REFERENCES public.accounts(id) ON DELETE RESTRICT,
  requested_number text CHECK (requested_number ~ '^\+[1-9][0-9]{7,14}$'),
  sender_number text CHECK (sender_number ~ '^\+[1-9][0-9]{7,14}$'),
  account_sid text CHECK (account_sid ~ '^AC[0-9a-fA-F]{32}$'),
  vault_secret uuid,
  mode text CHECK (mode IN ('trial','client')),
  trial_recipient text CHECK (trial_recipient ~ '^\+[1-9][0-9]{7,14}$'),
  trial_template text CHECK (trial_template ~ '^HX[0-9a-fA-F]{32}$'),
  inbound_enabled boolean NOT NULL DEFAULT false,
  daily_send_limit integer NOT NULL DEFAULT 0 CHECK (daily_send_limit BETWEEN 0 AND 1000),
  total_send_limit integer NOT NULL DEFAULT 0 CHECK (total_send_limit >= 0),
  inbound_verified_at timestamptz,
  outbound_verified_at timestamptz,
  UNIQUE (account_sid,sender_number),
  CHECK (NOT inbound_enabled OR (sender_number IS NOT NULL AND account_sid IS NOT NULL AND vault_secret IS NOT NULL AND mode IS NOT NULL)),
  CHECK (mode IS DISTINCT FROM 'trial' OR (trial_recipient IS NOT NULL AND trial_template IS NOT NULL AND total_send_limit <= 100))
);
ALTER TABLE public.teaminbox_twilio_senders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teaminbox_twilio_senders FROM PUBLIC, anon, authenticated;

ALTER TABLE public.conversations ADD COLUMN teaminbox_twilio_sender uuid REFERENCES public.teaminbox_twilio_senders(id),
  ADD COLUMN teaminbox_twilio_peer text CHECK (teaminbox_twilio_peer ~ '^\+[1-9][0-9]{7,14}$');
CREATE FUNCTION public.protect_teaminbox_conversation_channel() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon','authenticated') AND (CASE WHEN TG_OP='INSERT' THEN NEW.teaminbox_twilio_sender IS NOT NULL OR NEW.teaminbox_twilio_peer IS NOT NULL
      ELSE OLD.teaminbox_twilio_sender IS DISTINCT FROM NEW.teaminbox_twilio_sender
        OR OLD.teaminbox_twilio_peer IS DISTINCT FROM NEW.teaminbox_twilio_peer END) THEN
    RAISE EXCEPTION 'Messaging channel is managed by TeamInbox' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_teaminbox_conversation_channel() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER protect_teaminbox_conversation_channel BEFORE INSERT OR UPDATE ON public.conversations
FOR EACH ROW EXECUTE FUNCTION public.protect_teaminbox_conversation_channel();

CREATE FUNCTION public.prevent_simulation_on_twilio() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.message_id LIKE 'simulation:%' AND EXISTS (
    SELECT 1 FROM public.conversations WHERE id=NEW.conversation_id AND teaminbox_twilio_sender IS NOT NULL
  ) THEN RAISE EXCEPTION 'A connected conversation cannot be simulated' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.prevent_simulation_on_twilio() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER prevent_simulation_on_twilio BEFORE INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.prevent_simulation_on_twilio();

CREATE TABLE public.teaminbox_twilio_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.teaminbox_twilio_senders(id),
  message_row uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  provider_sid text CHECK (provider_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$'),
  request_id uuid,
  direction text NOT NULL CHECK (direction IN ('inbound','outbound')),
  provider_status text NOT NULL,
  error_code text CHECK (error_code ~ '^[0-9]{3,8}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sender_id,provider_sid),
  UNIQUE (sender_id,request_id)
);
CREATE INDEX teaminbox_twilio_usage_idx ON public.teaminbox_twilio_events(sender_id,direction,created_at);
ALTER TABLE public.teaminbox_twilio_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teaminbox_twilio_events FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.teaminbox_twilio_settings(company_number text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE workspace uuid; result jsonb;
BEGIN
  SELECT p.account_id INTO workspace FROM public.profiles p JOIN public.accounts a ON a.id=p.account_id
  WHERE p.user_id=auth.uid() AND p.account_role IN ('owner','admin') AND a.enterprise_onboarded FOR SHARE OF p;
  IF workspace IS NULL THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
  IF company_number IS NOT NULL THEN
    INSERT INTO public.teaminbox_twilio_senders(account_id,requested_number) VALUES (workspace,company_number)
    ON CONFLICT(account_id) DO UPDATE SET requested_number=excluded.requested_number;
  END IF;
  SELECT jsonb_build_object('requested_number',s.requested_number,'sender_number',s.sender_number,'mode',s.mode,
    'receive_enabled',s.inbound_enabled,'inbound_verified',s.inbound_verified_at IS NOT NULL,
    'outbound_verified',s.outbound_verified_at IS NOT NULL,
    'daily_limit',s.daily_send_limit,'total_limit',s.total_send_limit,
    'outbound_attempts',(SELECT count(*) FROM public.teaminbox_twilio_events e WHERE e.sender_id=s.id AND e.direction='outbound'),
    'inbound_received',(SELECT count(*) FROM public.teaminbox_twilio_events e WHERE e.sender_id=s.id AND e.direction='inbound'))
  INTO result FROM public.teaminbox_twilio_senders s WHERE s.account_id=workspace;
  RETURN coalesce(result,'{}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.teaminbox_twilio_settings(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_twilio_settings(text) TO authenticated;

CREATE FUNCTION public.teaminbox_twilio_credentials(connection_id uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object('id',s.id,'number',s.sender_number,'account_sid',s.account_sid,'token',v.decrypted_secret)
  FROM public.teaminbox_twilio_senders s JOIN vault.decrypted_secrets v ON v.id=s.vault_secret
  WHERE s.id=connection_id AND s.inbound_enabled;
$$;

CREATE FUNCTION public.teaminbox_twilio_receive(connection_id uuid, sid text, customer text, customer_name text, body text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE conn public.teaminbox_twilio_senders; owner uuid; contact uuid; thread uuid; event_id uuid; message uuid;
BEGIN
  SELECT * INTO STRICT conn FROM public.teaminbox_twilio_senders WHERE id=connection_id AND inbound_enabled FOR UPDATE;
  IF customer !~ '^\+[1-9][0-9]{7,14}$' OR customer IS NULL OR
     (conn.mode='trial' AND customer IS DISTINCT FROM conn.trial_recipient) THEN
    RAISE EXCEPTION 'Unsupported inbound address' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.teaminbox_twilio_events(sender_id,provider_sid,direction,provider_status)
  VALUES (conn.id,sid,'inbound','received') ON CONFLICT(sender_id,provider_sid) DO NOTHING RETURNING id INTO event_id;
  IF event_id IS NULL THEN RETURN; END IF;
  SELECT owner_user_id INTO STRICT owner FROM public.accounts WHERE id=conn.account_id;
  INSERT INTO public.contacts(account_id,user_id,phone,name) VALUES (conn.account_id,owner,customer,left(customer_name,120))
  ON CONFLICT(account_id,phone_normalized) WHERE phone_normalized<>'' DO UPDATE SET phone=public.contacts.phone
  RETURNING id INTO contact;
  INSERT INTO public.conversations(account_id,user_id,contact_id,teaminbox_twilio_sender,teaminbox_twilio_peer,status,last_message_text,last_message_at,unread_count)
  VALUES (conn.account_id,owner,contact,conn.id,customer,'open',body,now(),1)
  ON CONFLICT(account_id,contact_id) DO UPDATE SET teaminbox_twilio_sender=conn.id,teaminbox_twilio_peer=customer,status='open',
    last_message_text=body,last_message_at=now(),unread_count=coalesce(public.conversations.unread_count,0)+1
  WHERE public.conversations.teaminbox_twilio_sender IS NULL OR (public.conversations.teaminbox_twilio_sender=conn.id AND public.conversations.teaminbox_twilio_peer=customer)
  RETURNING id INTO STRICT thread;
  INSERT INTO public.messages(conversation_id,sender_type,content_text,message_id,status)
  VALUES(thread,'customer',body,'twilio:'||conn.id||':'||sid,'sent') RETURNING id INTO message;
  UPDATE public.teaminbox_twilio_events SET message_row=message WHERE id=event_id;
  UPDATE public.teaminbox_twilio_senders SET inbound_verified_at=now() WHERE id=conn.id;
END;
$$;

CREATE FUNCTION public.teaminbox_twilio_reserve(actor uuid, thread_id uuid, request_key uuid, body text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE staff public.profiles; conn public.teaminbox_twilio_senders; peer text; existing uuid; message uuid; event_id uuid; token text;
BEGIN
  SELECT * INTO staff FROM public.profiles WHERE user_id=actor AND account_role IN ('owner','admin','agent') FOR SHARE;
  IF NOT FOUND OR request_key IS NULL THEN RAISE EXCEPTION 'Staff required' USING ERRCODE='42501'; END IF;
  SELECT s.* INTO conn FROM public.conversations c JOIN public.teaminbox_twilio_senders s ON s.id=c.teaminbox_twilio_sender
  WHERE c.id=thread_id AND c.status='open' AND c.account_id=staff.account_id AND s.account_id=staff.account_id
    AND (staff.account_role IN ('owner','admin') OR c.assigned_agent_id=actor) FOR UPDATE OF s, c;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
  SELECT id INTO existing FROM public.teaminbox_twilio_events WHERE sender_id=conn.id AND request_id=request_key;
  IF FOUND THEN RETURN jsonb_build_object('duplicate',true); END IF;
  IF NOT conn.inbound_enabled OR conn.daily_send_limit=0 OR conn.total_send_limit=0
    OR (SELECT count(*) FROM public.teaminbox_twilio_events WHERE sender_id=conn.id AND direction='outbound') >= conn.total_send_limit
    OR (SELECT count(*) FROM public.teaminbox_twilio_events WHERE sender_id=conn.id AND direction='outbound' AND created_at >= now()-interval '24 hours') >= conn.daily_send_limit
  THEN RAISE EXCEPTION 'Approved send budget unavailable' USING ERRCODE='PT429'; END IF;
  SELECT c.teaminbox_twilio_peer INTO STRICT peer FROM public.conversations c WHERE c.id=thread_id;
  IF peer !~ '^\+[1-9][0-9]{7,14}$' OR (conn.mode='trial' AND peer IS DISTINCT FROM conn.trial_recipient) THEN
    RAISE EXCEPTION 'Recipient is not enabled' USING ERRCODE='42501';
  END IF;
  IF conn.mode='trial' THEN body := 'Approved Twilio trial template';
  ELSIF char_length(coalesce(btrim(body),'')) NOT BETWEEN 1 AND 1600 OR NOT EXISTS (
    SELECT 1 FROM public.teaminbox_twilio_events e JOIN public.messages m ON m.id=e.message_row
    WHERE e.sender_id=conn.id AND e.direction='inbound' AND m.conversation_id=thread_id
      AND e.created_at > now()-interval '24 hours'
  ) THEN RAISE EXCEPTION 'A recent inbound message is required for a text reply' USING ERRCODE='PT409'; END IF;
  SELECT decrypted_secret INTO STRICT token FROM vault.decrypted_secrets WHERE id=conn.vault_secret;
  INSERT INTO public.messages(conversation_id,sender_type,sender_id,content_text,message_id,status)
  VALUES (thread_id,'agent',actor,body,'twilio-request:'||conn.id||':'||request_key,'sending') RETURNING id INTO message;
  INSERT INTO public.teaminbox_twilio_events(sender_id,message_row,direction,provider_status,request_id)
  VALUES(conn.id,message,'outbound','submitting',request_key) RETURNING id INTO event_id;
  UPDATE public.conversations SET last_message_text=body,last_message_at=now() WHERE id=thread_id;
  RETURN jsonb_build_object('event',event_id,'connection',conn.id,'message',message,'to',peer,'from',conn.sender_number,
    'account_sid',conn.account_sid,'token',token,'template',conn.trial_template,'body',body,'mode',conn.mode);
END;
$$;

CREATE FUNCTION public.teaminbox_twilio_status(connection_id uuid, event_key uuid, sid text, state text, code text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE e public.teaminbox_twilio_events; old_rank integer; next_rank integer; message_state text;
BEGIN
  SELECT * INTO e FROM public.teaminbox_twilio_events
  WHERE id=event_key AND sender_id=connection_id AND direction='outbound' FOR UPDATE;
  IF NOT FOUND OR (e.provider_sid IS NOT NULL AND sid IS DISTINCT FROM e.provider_sid) THEN RETURN; END IF;
  old_rank := array_position(ARRAY['submitting','uncertain','accepted','queued','sending','sent','delivered','read'],e.provider_status);
  next_rank := array_position(ARRAY['submitting','uncertain','accepted','queued','sending','sent','delivered','read'],state);
  IF state IN ('failed','undelivered','canceled') AND old_rank < 7 THEN message_state := 'failed';
  ELSIF next_rank > old_rank THEN
    message_state := CASE WHEN state IN ('sent','delivered','read') THEN state ELSE 'sending' END;
  ELSE RETURN;
  END IF;
  UPDATE public.teaminbox_twilio_events SET provider_sid=coalesce(e.provider_sid,sid),provider_status=state,
    error_code=CASE WHEN code ~ '^[0-9]{3,8}$' THEN code ELSE NULL END WHERE id=e.id;
  UPDATE public.messages SET status=message_state WHERE id=e.message_row;
  IF state IN ('delivered','read') THEN UPDATE public.teaminbox_twilio_senders SET outbound_verified_at=now() WHERE id=connection_id; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.teaminbox_twilio_credentials(uuid),public.teaminbox_twilio_receive(uuid,text,text,text,text),
public.teaminbox_twilio_reserve(uuid,uuid,uuid,text),public.teaminbox_twilio_status(uuid,uuid,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_twilio_credentials(uuid),public.teaminbox_twilio_receive(uuid,text,text,text,text),
public.teaminbox_twilio_reserve(uuid,uuid,uuid,text),public.teaminbox_twilio_status(uuid,uuid,text,text,text) TO service_role;

CREATE FUNCTION public.teaminbox_twilio_thread_mode(thread_id uuid) RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT s.mode FROM public.conversations c JOIN public.teaminbox_twilio_senders s ON s.id=c.teaminbox_twilio_sender
  WHERE c.id=thread_id AND c.account_id=s.account_id
    AND (public.is_account_member(c.account_id,'admin') OR
      (c.assigned_agent_id=auth.uid() AND public.is_account_member(c.account_id,'agent')));
$$;
REVOKE ALL ON FUNCTION public.teaminbox_twilio_thread_mode(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teaminbox_twilio_thread_mode(uuid) TO authenticated;
