-- Filter by record ID before computing regional ownership for row-level security.
create function private.customer_work_queue(p_kind text,p_id uuid)
returns table(kind text,id uuid,region text,label text,status text,created_at timestamptz,body text,source_response timestamptz,source_actor uuid)
language sql stable set search_path='' as $$
  select 'booking',s.id,private.shipment_workspace_region(s),
    coalesce(s.customer_reference,s.tracking_number,'Booking'),s.status,s.created_at,
    concat_ws(' · ',s.origin,s.goods_description),null::timestamptz,null::uuid
  from public.shipments s where s.deleted_at is null and (p_kind is null or p_kind='booking') and (p_id is null or s.id=p_id)
  union all
  select 'quote',q.id,coalesce(a.region,private.shipment_workspace_region(s),
    coalesce(private.collection_business_region(q.sender_details->>'country'),
      private.collection_business_region(q.sender_details->>'pickupCountry'),
      private.collection_business_region(q.sender_details->>'origin'),
      private.collection_business_region(substring(q.description from '^\[([^]]+)\]')))),
    coalesce(q.name,'Quote request'),q.status,q.created_at,q.description,
    case when q.quoted_by is not null then q.quoted_at end,q.quoted_by
  from public.custom_quotes q left join public.shipments s on s.id=coalesce(q.booked_shipment_id,q.shipment_id)
  left join private.regional_record_assignments a on a.kind='quote' and a.record_id=q.id
  where q.deleted_at is null and (p_kind is null or p_kind='quote') and (p_id is null or q.id=p_id)
  union all
  select 'enquiry',q.id,coalesce(a.region,private.shipment_workspace_region(s),private.collection_business_region(q.collection_country)),
    coalesce(q.customer_name,q.request_type,'Enquiry'),q.status,q.created_at,q.message,q.handled_at,q.handled_by
  from public.customer_requests q left join public.shipments s on s.id=q.shipment_id
  left join private.regional_record_assignments a on a.kind='enquiry' and a.record_id=q.id
  where (p_kind is null or p_kind='enquiry') and (p_id is null or q.id=p_id) and not (q.shipment_id is not null and lower(coalesce(q.request_type,''))='ai booking')
  union all
  select 'support',q.id,coalesce(a.region,private.collection_business_region(q.collection_country)),q.subject,q.status,q.created_at,q.message,null::timestamptz,null::uuid
  from public.support_tickets q
  left join private.regional_record_assignments a on a.kind='support' and a.record_id=q.id
  where (p_kind is null or p_kind='support') and (p_id is null or q.id=p_id);
$$;
revoke all on function private.customer_work_queue(text,uuid) from public,anon,authenticated;

create or replace function private.customer_work_queue()
returns table(kind text,id uuid,region text,label text,status text,created_at timestamptz,body text,source_response timestamptz,source_actor uuid)
language sql stable set search_path='' as $$
  select * from private.customer_work_queue(null,null);
$$;

create or replace function private.regional_request_visible(p_kind text,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and exists (
    select from private.customer_work_queue(p_kind,p_id) q
    where q.region=private.admin_workspace_region()
  );
$$;

notify pgrst, 'reload schema';
