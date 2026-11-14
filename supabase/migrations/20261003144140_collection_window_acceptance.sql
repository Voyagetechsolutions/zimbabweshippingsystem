alter table public.collection_slots add column if not exists customer_accepted_at timestamptz;

-- Acceptance is tied to the dispatch version the customer actually saw.
create or replace function public.accept_collection_window(p_shipment_id uuid, p_dispatch_set_at timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ship public.shipments%rowtype; v_slot public.collection_slots%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to accept a window' using errcode = '42501'; end if;
  select * into v_ship from public.shipments
    where id = p_shipment_id and user_id = auth.uid() and deleted_at is null for update;
  if not found then raise exception 'Booking not found' using errcode = '42501'; end if;
  if lower(coalesce(v_ship.collection_status, '')) = 'collected'
     or lower(coalesce(v_ship.status, '')) in ('collected', 'at warehouse', 'enroute to zimbabwe', 'in transit', 'zim warehouse', 'out for delivery', 'delivered', 'cancelled') then
    raise exception 'This collection is closed';
  end if;
  select * into v_slot from public.collection_slots where shipment_id = p_shipment_id for update;
  if not found or v_slot.dispatch_set_at is null or v_slot.dispatch_start is null or v_slot.dispatch_end is null then
    raise exception 'There is no assigned window to accept';
  end if;
  if p_dispatch_set_at is distinct from v_slot.dispatch_set_at then
    raise exception 'The collection window changed. Refresh and check the new time before accepting.' using errcode = '40001';
  end if;
  update public.collection_slots set customer_accepted_at = now()
    where shipment_id = p_shipment_id returning * into v_slot;
  insert into public.shipment_events(shipment_id, event_type, actor_id, details)
    values (p_shipment_id, 'collection_window_accepted', auth.uid(), jsonb_build_object(
      'start', v_slot.dispatch_start, 'end', v_slot.dispatch_end, 'dispatchSetAt', v_slot.dispatch_set_at));
  return to_jsonb(v_slot);
end $$;
revoke all on function public.accept_collection_window(uuid, timestamptz) from public, anon;
grant execute on function public.accept_collection_window(uuid, timestamptz) to authenticated;
