-- Keep payment recording, legacy paid status and the driver invoice in one transaction.
create or replace function public.record_invoice_payment(
  p_shipment_id uuid,
  p jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ship public.shipments%rowtype;
  v_invoice jsonb;
  v_payments jsonb;
  v_entry jsonb;
  v_id text := nullif(trim(coalesce(p->>'id', '')), '');
  v_amount numeric := coalesce((p->>'amount')::numeric, 0);
  v_found boolean := false;
  v_next jsonb := '[]'::jsonb;
  v_row jsonb;
  v_sync text;
begin
  if not (public.is_operations_admin() or public.is_finance_staff()) then
    raise exception 'Admin or finance access required' using errcode = '42501';
  end if;
  if v_amount <= 0 or v_amount::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'A payment must be more than zero' using errcode = '22023';
  end if;

  select * into v_ship from public.shipments
   where id = p_shipment_id and deleted_at is null for update;
  if not found then
    raise exception 'Shipment not found' using errcode = 'P0002';
  end if;

  v_invoice := coalesce(v_ship.metadata->'invoice', '{}'::jsonb);
  if nullif(trim(coalesce(v_invoice->>'invoiceNumber', '')), '') is null then
    raise exception 'Raise the invoice before recording a payment against it'
      using errcode = '22023';
  end if;

  if v_invoice->>'deletedAt' is not null then
    raise exception 'Restore this invoice before recording payment' using errcode = '22023';
  end if;
  if nullif(trim(p->>'method'), '') is null then
    raise exception 'Payment method is required' using errcode = '22023';
  end if;
  -- Validate dates server-side too; statements cast this value later.
  perform coalesce(nullif(trim(p->>'date'), ''), to_char(now(), 'YYYY-MM-DD'))::date;

  v_payments := case when jsonb_typeof(v_invoice->'payments') = 'array'
                     then v_invoice->'payments' else '[]'::jsonb end;

  v_entry := jsonb_strip_nulls(jsonb_build_object(
    'id', coalesce(v_id, gen_random_uuid()::text),
    'amount', v_amount,
    'method', nullif(trim(coalesce(p->>'method', '')), ''),
    'date', coalesce(nullif(trim(coalesce(p->>'date', '')), ''), to_char(now(), 'YYYY-MM-DD')),
    'reference', nullif(trim(coalesce(p->>'reference', '')), ''),
    'note', nullif(trim(coalesce(p->>'note', '')), ''),
    'recordedBy', auth.uid()::text,
    'recordedAt', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SSOF')));

  -- Replace in place when the id matches, so a correction keeps its position in
  -- the ledger rather than jumping to the end of the statement.
  if v_id is not null then
    select coalesce(jsonb_agg(
             case when existing->>'id' = v_id then v_entry else existing end
             order by ord), '[]'::jsonb),
           bool_or(existing->>'id' = v_id)
      into v_next, v_found
      from jsonb_array_elements(v_payments) with ordinality t(existing, ord);
  end if;

  if not coalesce(v_found, false) then
    v_next := v_payments || jsonb_build_array(v_entry);
  end if;

  v_invoice := jsonb_set(v_invoice, '{payments}', v_next, true);

  v_invoice := v_invoice || jsonb_build_object('paid',
    public.invoice_total(v_invoice) > 0
    and public.invoice_paid_amount(v_invoice) >= public.invoice_total(v_invoice) - 0.005);

  update public.shipments
     set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{invoice}', v_invoice, true),
         updated_at = now()
   where id = p_shipment_id;

  v_sync := public.sync_driver_invoice_from_shipment(p_shipment_id, v_invoice);
  if v_sync is not null then
    raise exception 'Could not synchronize driver invoice: %', v_sync;
  end if;

  insert into public.shipment_events(shipment_id, event_type, actor_id, details)
  values (p_shipment_id,
          case when coalesce(v_found, false) then 'payment_corrected' else 'payment_recorded' end,
          auth.uid(), v_entry);

  select jsonb_build_object('payments', v_next, 'entry', v_entry) into v_row;
  return v_row;
end $$;

revoke all on function public.record_invoice_payment(uuid, jsonb) from public, anon;
grant execute on function public.record_invoice_payment(uuid, jsonb) to authenticated;
