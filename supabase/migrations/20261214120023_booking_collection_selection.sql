create function private.valid_booking_pickup_postcode(p_country text, p_postcode text)
returns boolean language sql immutable set search_path = '' as $$
  select case when p_country ilike '%ireland%' then
    code ~ '^(D6W|[AC-FHKNPRTV-Y][0-9]{2})[0-9AC-FHKNPRTV-Y]{4}$'
      or code ~ '^BT[0-9][A-Z0-9]?[0-9][A-Z]{2}$'
  else code ~ '^(GIR0AA|[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2})$' end
  from (select upper(regexp_replace(coalesce(p_postcode,''),'\s','','g')) as code) normalized;
$$;

-- Share the dispatch matcher's eligibility rules across all booking clients.
create function public.booking_collection_options(p_country text, p_postcode text, p_city text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.route, 'dates',
    (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'date', d.pickup_on,
      'label', public.schedule_date_text(d.pickup_on), 'periodId', p.id, 'period', p.name)
      order by d.pickup_on, d.id), '[]'::jsonb)
     from public.route_collection_dates d
     join public.collection_periods p on p.id = d.collection_period_id and p.deleted_at is null
     where d.schedule_id = s.id and d.published and d.deleted_at is null
       and d.pickup_on >= (now() at time zone 'Europe/London')::date)) order by s.route, s.id), '[]'::jsonb)
  from public.collection_schedules s
  where private.valid_booking_pickup_postcode(p_country, p_postcode)
    and s.approved and s.deleted_at is null
    and private.collection_business_region(s.country) = private.collection_business_region(p_country)
    and public.canonical_route_name(s.route) = public.canonical_route_name(
      public.collection_route_for_address(p_postcode, p_city, p_country));
$$;

revoke all on function public.booking_collection_options(text,text,text) from public;
grant execute on function public.booking_collection_options(text,text,text) to anon, authenticated;

-- The existing postcode trigger validates all writers. A selected published
-- occurrence is authoritative, including when the route runs more than once.
create function private.validate_new_booking_collection()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  sender jsonb := coalesce(new.metadata->'sender', new.metadata->'senderDetails', '{}'::jsonb);
  collection jsonb := coalesce(new.metadata->'collection', '{}'::jsonb);
  country text := sender->>'country';
  postcode text := coalesce(sender->>'postalCode', sender->>'postcode');
  postcode_area text;
  route jsonb;
  occurrence jsonb;
begin
  if coalesce(new.metadata->>'source','') not in ('website_booking','customer_app','staff_manual_booking') then
    return new;
  end if;

  if private.collection_business_region(country) is null or
     not private.valid_booking_pickup_postcode(country, postcode) then
    raise exception 'Enter a complete pickup postcode or Eircode for the collection country.';
  end if;

  postcode_area := substring(upper(regexp_replace(postcode,'[^A-Za-z0-9]','','g')) from '^[A-Z]{1,2}');
  if country not ilike '%ireland%' and exists (
    select 1 from public.app_configuration c
    cross join lateral jsonb_array_elements_text(coalesce(c.value->'restrictedPrefixes','[]')) p(prefix)
    where c.key = 'uk_route_coverage' and c.active and upper(p.prefix) = postcode_area
  ) then raise exception 'Pickup postcode: this address is outside our collection routes. Contact the team to arrange collection.'; end if;

  if new.collection_schedule_id is null and public.parse_schedule_date(collection->>'date') is null then
    new.metadata := jsonb_set(new.metadata, '{collection}',
      (collection - 'date' - 'dateId' - 'periodId' - 'scheduleId' - 'route') ||
      jsonb_build_object('requiresConfirmation',true,'routeConfirmationRequired',true), true);
    return new;
  end if;

  select option into route
  from jsonb_array_elements(public.booking_collection_options(country, postcode, sender->>'city')) option
  where option->>'id' = new.collection_schedule_id::text;
  if route is null or public.canonical_route_name(collection->>'route') is distinct from
    public.canonical_route_name(route->>'name') then
    raise exception 'Choose a collection route that serves this pickup address.';
  end if;

  select option into occurrence from jsonb_array_elements(route->'dates') option
  where (option->>'date')::date = public.parse_schedule_date(collection->>'date')
    and (nullif(collection->>'dateId','') is null or option->>'id' = collection->>'dateId');
  if occurrence is null then raise exception 'Choose a published date for this collection route.'; end if;

  new.metadata := jsonb_set(new.metadata, '{collection}', collection || jsonb_build_object(
    'route',route->>'name','date',occurrence->>'date','dateId',occurrence->>'id',
    'periodId',occurrence->>'periodId','scheduleId',route->>'id','routeConfirmationRequired',false), true);
  return new;
end;
$$;

-- Run before the existing postcode matcher and group/period triggers.
create trigger a_booking_collection_selection before insert on public.shipments
for each row execute function private.validate_new_booking_collection();

-- Preserve the legacy matcher for older writers and for all address edits.
-- The new INSERT path already validates the exact published occurrence.
drop trigger aa_booking_postcode_route on public.shipments;
create trigger aa_booking_postcode_route before insert on public.shipments
for each row when (coalesce(new.metadata->>'source','') not in ('website_booking','customer_app','staff_manual_booking'))
execute function public.enforce_booking_postcode_route();
create trigger aa_booking_postcode_route_update before update of metadata,collection_schedule_id on public.shipments
for each row execute function public.enforce_booking_postcode_route();

create or replace function public.attach_new_shipment_to_run()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- The BEFORE triggers have already assigned these bookings or queued them
  -- for review. The manual refile RPC has separate operator permissions.
  if coalesce(new.metadata->>'source','') not in ('website_booking','customer_app','staff_manual_booking') then
    perform public.attach_shipment_to_run(new.id);
  end if;
  return null;
end;
$$;

create function public.create_staff_booking(p_booking jsonb, p_payment jsonb, p_receipt jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  workspace text := private.admin_workspace_region();
  booking public.shipments := jsonb_populate_record(null::public.shipments,p_booking);
  payment public.payments := jsonb_populate_record(null::public.payments,p_payment);
  receipt public.receipts := jsonb_populate_record(null::public.receipts,p_receipt);
  business_region text := private.collection_business_region(booking.metadata->'sender'->>'country');
  currency text := case when business_region = 'Ireland' then 'EUR' else 'GBP' end;
  saved public.shipments;
  payment_id uuid;
begin
  if actor is null or not exists(select 1 from public.profiles where id = actor and staff_active is distinct from false)
    or not coalesce(case when workspace in ('UK','Ireland') then workspace = business_region
    else public.is_operations_admin() or public.is_finance_staff() end,false) then
    raise exception 'You cannot create a booking in this region.' using errcode = '42501';
  end if;
  if business_region is null or booking.status is null or booking.status not in ('Pending','Booking Confirmed','Awaiting Quote')
     or nullif(btrim(booking.tracking_number),'') is null or payment.amount is null or payment.amount < 0
     or payment.currency is distinct from currency or nullif(btrim(payment.payment_method),'') is null then
    raise exception 'Check the booking and payment details.';
  end if;
  if booking.customer_id is not null and not exists (
    select 1 from public.shipments s where s.customer_id = booking.customer_id
      and s.deleted_at is null and private.shipment_workspace_region(s) = business_region) then
    raise exception 'Customer unavailable in this booking region.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext(booking.tracking_number));
  select * into saved from public.shipments s where s.tracking_number = booking.tracking_number;
  if found then
    if saved.deleted_at is not null or saved.metadata->'staffBooking'->>'createdBy' is distinct from actor::text then
      raise exception 'This booking reference is already in use.';
    end if;
  else
    insert into public.shipments(tracking_number,customer_id,origin,destination,status,goods_description,
      metadata,collection_schedule_id,can_modify,can_cancel)
    values(booking.tracking_number,booking.customer_id,booking.origin,booking.destination,booking.status,
      booking.goods_description,booking.metadata || jsonb_build_object('source','staff_manual_booking',
        'staffBooking',jsonb_build_object('createdBy',actor)),booking.collection_schedule_id,true,true)
    returning * into saved;

    insert into public.payments(shipment_id,amount,currency,payment_method,payment_status,transaction_id)
    values(saved.id,payment.amount,currency,payment.payment_method,'pending',payment.transaction_id)
    returning id into payment_id;

    insert into public.receipts(shipment_id,payment_id,receipt_number,amount,currency,payment_method,status,
      sender_details,recipient_details,shipment_details,payment_info,collection_info)
    values(saved.id,payment_id,receipt.receipt_number,payment.amount,currency,payment.payment_method,'pending',
      receipt.sender_details,receipt.recipient_details,receipt.shipment_details,receipt.payment_info,
      coalesce(receipt.collection_info,'{}') || coalesce(saved.metadata->'collection','{}'));
  end if;

  return jsonb_build_object('shipmentId',saved.id,'trackingNumber',saved.tracking_number,
    'collectionRunId',saved.collection_run_id);
end;
$$;

revoke all on function private.valid_booking_pickup_postcode(text,text), private.validate_new_booking_collection() from public, anon, authenticated;
revoke all on function public.create_staff_booking(jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.create_staff_booking(jsonb,jsonb,jsonb) to authenticated;

create function private.create_website_booking_quote()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  sender jsonb := new.metadata->'sender';
  items jsonb := new.metadata->'items'->'otherItems';
  lines jsonb;
  description text;
begin
  if new.metadata->>'source' is distinct from 'website_booking'
     or new.metadata->>'bookingSelectionVersion' is distinct from '1'
     or jsonb_typeof(items) is distinct from 'array' then return null; end if;
  select jsonb_agg(jsonb_build_object('item',n,'description',label,'amount',null) order by n),
    string_agg(format('Item %s: %s',n,label), chr(10) order by n)
  into lines, description
  from (
    select n, format('%s × %s',item->>'quantity',btrim(item->>'description')) as label
    from jsonb_array_elements(items) with ordinality as rows(item,n)
    where char_length(btrim(item->>'description')) >= 3 and item->>'quantity' ~ '^[1-9][0-9]*$'
  ) valid_items;
  if lines is null then return null; end if;

  insert into public.custom_quotes(user_id,shipment_id,name,email,phone_number,sender_details,
    description,quote_items,category,request_type,status,currency,image_urls)
  values(new.user_id,new.id,concat_ws(' ',sender->>'firstName',sender->>'lastName'),sender->>'email',
    sender->>'phone',jsonb_build_object('country',sender->>'country'),description,lines,
    'Website booking','custom','pending',case when sender->>'country' ilike '%ireland%' then 'EUR' else 'GBP' end,'{}');
  return null;
end;
$$;
create trigger create_website_booking_quote after insert on public.shipments
for each row execute function private.create_website_booking_quote();
revoke all on function private.create_website_booking_quote() from public,anon,authenticated;

create function public.collection_calendar(p_start date, p_end date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  workspace text := nullif(private.admin_workspace_region(), 'Company');
  groups jsonb;
  needs_review integer;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or workspace in ('UK','Ireland'),false) then
    raise exception 'Dispatch access required' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end - p_start not between 0 and 31 then
    raise exception 'Choose a calendar range of up to 32 days.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'date',g.collection_date,'route',g.route,
    'count',bookings.total,'status',coalesce(r.status,g.status),'driverRunId',r.id,
    'driverName',coalesce(nullif(btrim(p.full_name),''),p.email)) order by g.collection_date,g.route,g.id), '[]')
  into groups
  from public.collection_runs g
  left join public.driver_runs r on r.id = g.driver_run_id and r.status <> 'cancelled'
  left join public.profiles p on p.id = r.driver_id
  cross join lateral (
    select count(*)::integer as total from public.shipments s
    where s.collection_run_id = g.id and s.deleted_at is null
      and lower(coalesce(s.status,'')) not in ('cancelled','canceled')
      and (workspace is null or private.shipment_workspace_region(s) = workspace)
  ) bookings
  where g.deleted_at is null and g.status <> 'cancelled' and g.collection_date between p_start and p_end
    and (workspace is null or private.regional_group_visible(g.id))
    and (bookings.total > 0 or r.id is not null);

  select count(*)::integer into needs_review from public.shipments s
  where s.deleted_at is null and s.collection_run_id is null and s.created_at >= now() - interval '60 days'
    and lower(coalesce(s.status,'')) in ('pending','confirmed','booking confirmed','awaiting quote')
    and lower(coalesce(s.collection_status,'')) <> 'collected'
    and (workspace is null or private.shipment_workspace_region(s) = workspace);

  return jsonb_build_object('groups',groups,'needsReview',needs_review);
end;
$$;
revoke all on function public.collection_calendar(date,date) from public,anon;
grant execute on function public.collection_calendar(date,date) to authenticated;

notify pgrst, 'reload schema';
