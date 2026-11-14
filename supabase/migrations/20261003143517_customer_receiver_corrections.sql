-- A narrow correction endpoint: confirmation locks operational details, not
-- the receiver's contact information. Ownership and cutoff are checked here.
create or replace function public.update_customer_receiver(p_shipment_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ship public.shipments%rowtype;
  v_recipient jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in to edit your booking' using errcode = '42501'; end if;
  select * into v_ship from public.shipments
    where id = p_shipment_id and user_id = auth.uid() and deleted_at is null for update;
  if not found then raise exception 'Booking not found' using errcode = '42501'; end if;
  if lower(coalesce(v_ship.status, '')) in ('out for delivery', 'delivered', 'cancelled')
     or exists (select 1 from public.driver_run_stops s
                where s.shipment_id = p_shipment_id and s.stop_type = 'delivery'
                  and s.status in ('en_route', 'arrived', 'completed')) then
    raise exception 'Delivery has started or this booking is closed. Contact the team to correct receiver details.';
  end if;
  if jsonb_typeof(p) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('name', 'phone')) then
    raise exception 'Only receiver name and phone can be changed here' using errcode = '22023';
  end if;
  if nullif(trim(p->>'name'), '') is null or nullif(trim(p->>'phone'), '') is null then
    raise exception 'Receiver name and phone are required' using errcode = '22023';
  end if;
  v_recipient := coalesce(v_ship.metadata->'recipient', v_ship.metadata->'recipientDetails', '{}'::jsonb)
    || jsonb_build_object('name', trim(p->>'name'), 'phone', trim(p->>'phone'));
  update public.shipments set
    metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{recipient}', v_recipient, true), updated_at = now()
    where id = p_shipment_id;
  insert into public.shipment_events(shipment_id, event_type, actor_id, details)
    values (p_shipment_id, 'customer_receiver_corrected', auth.uid(), jsonb_build_object(
      'before', coalesce(v_ship.metadata->'recipient', v_ship.metadata->'recipientDetails'), 'after', v_recipient));
  return jsonb_build_object('id', p_shipment_id, 'recipient', v_recipient);
end $$;
revoke all on function public.update_customer_receiver(uuid, jsonb) from public, anon;
grant execute on function public.update_customer_receiver(uuid, jsonb) to authenticated;
