-- Correct purchase stock ledger and weighted-average HPP calculation.
-- The stock_movements trigger is the single writer for product_inventory;
-- the purchase RPC must not update the same quantity a second time.
create or replace function public.pos_record_purchase(
  p_business_id uuid,
  p_request_id uuid,
  p_branch_id uuid,
  p_supplier_id uuid,
  p_items jsonb,
  p_paid_amount numeric,
  p_payment_method text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_item record;
  v_product record;
  v_subtotal numeric(14, 2) := 0;
  v_paid numeric(14, 2) := coalesce(p_paid_amount, 0);
  v_purchase_id uuid;
  v_purchase_number text;
  v_shift_id uuid;
  v_payment_status text;
  v_existing public.purchases%rowtype;
  v_stock_before numeric(14, 3);
begin
  if not public.pos_has_permission(p_business_id, 'manage_purchases') then
    raise exception 'You are not allowed to create purchases';
  end if;
  if p_request_id is null or p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) = 0
    or char_length(coalesce(p_note, '')) > 500 then
    raise exception 'A purchase needs at least one valid item';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_business_id::text || ':' || p_request_id::text, 0));
  select * into v_existing from public.purchases
  where business_id = p_business_id and request_id = p_request_id;
  if found then
    return jsonb_build_object(
      'id', v_existing.id, 'purchase_number', v_existing.purchase_number,
      'subtotal', v_existing.subtotal, 'payment_status', v_existing.payment_status
    );
  end if;
  if p_payment_method not in ('cash', 'transfer', 'qris', 'other') then
    raise exception 'Unsupported payment method';
  end if;
  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id and is_active
  ) or not exists (
    select 1 from public.suppliers
    where id = p_supplier_id and business_id = p_business_id and is_active
  ) then
    raise exception 'The selected branch or supplier is unavailable';
  end if;

  for v_item in
    select parsed.product_id, sum(parsed.quantity)::numeric(14, 3) as quantity,
      (sum(parsed.quantity * parsed.unit_cost) / nullif(sum(parsed.quantity), 0))::numeric(14, 2) as unit_cost
    from jsonb_to_recordset(p_items) as parsed(
      product_id uuid, quantity numeric, unit_cost numeric
    )
    group by parsed.product_id
    order by parsed.product_id
  loop
    if v_item.product_id is null or v_item.quantity is null or v_item.quantity <= 0
      or v_item.unit_cost is null or v_item.unit_cost < 0 then
      raise exception 'Purchase quantities and costs must be valid';
    end if;
    perform 1 from public.products
    where id = v_item.product_id and business_id = p_business_id and is_active
    for update;
    if not found then
      raise exception 'A purchase product is unavailable';
    end if;
    v_subtotal := v_subtotal + round(v_item.quantity * v_item.unit_cost, 2);
  end loop;
  if v_paid < 0 or v_paid > v_subtotal then
    raise exception 'Payment must be between zero and the purchase total';
  end if;
  if v_paid > 0 and p_payment_method = 'cash' then
    select shift.id into v_shift_id
    from public.cashier_shifts as shift
    where shift.business_id = p_business_id
      and shift.branch_id = p_branch_id
      and shift.cashier_id = (select auth.uid())
      and shift.status = 'open'
    for update;
    if v_shift_id is null then
      raise exception 'Open a cashier shift before paying a supplier in cash';
    end if;
  end if;

  v_payment_status := case
    when v_paid = 0 then 'unpaid'
    when v_paid = v_subtotal then 'paid'
    else 'partial'
  end;
  v_purchase_number := 'PB-' || to_char(now(), 'YYYYMMDD') || '-'
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.purchases (
    business_id, request_id, branch_id, supplier_id, created_by, purchase_number,
    payment_status, subtotal, paid_amount, note
  )
  values (
    p_business_id, p_request_id, p_branch_id, p_supplier_id, (select auth.uid()),
    v_purchase_number, v_payment_status, v_subtotal, v_paid, btrim(coalesce(p_note, ''))
  )
  returning id into v_purchase_id;

  for v_item in
    select parsed.product_id, sum(parsed.quantity)::numeric(14, 3) as quantity,
      (sum(parsed.quantity * parsed.unit_cost) / nullif(sum(parsed.quantity), 0))::numeric(14, 2) as unit_cost
    from jsonb_to_recordset(p_items) as parsed(
      product_id uuid, quantity numeric, unit_cost numeric
    )
    group by parsed.product_id
    order by parsed.product_id
  loop
    select product.name, product.sku
    into v_product
    from public.products as product
    where product.id = v_item.product_id
      and product.business_id = p_business_id
    for update;
    insert into public.purchase_items (
      business_id, purchase_id, product_id, product_name, sku,
      quantity, unit_cost, line_total
    )
    values (
      p_business_id, v_purchase_id, v_item.product_id, v_product.name, v_product.sku,
      v_item.quantity, v_item.unit_cost, round(v_item.quantity * v_item.unit_cost, 2)
    );
    select coalesce(sum(inventory.quantity), 0)
    into v_stock_before
    from public.product_inventory as inventory
    where inventory.business_id = p_business_id
      and inventory.product_id = v_item.product_id;

    update public.products as product
    set cost_price = case
      when v_stock_before <= 0 then v_item.unit_cost
      else round((
        product.cost_price * v_stock_before + v_item.unit_cost * v_item.quantity
      ) / (v_stock_before + v_item.quantity), 2)
    end,
    updated_at = now()
    where product.id = v_item.product_id and product.business_id = p_business_id;
    insert into public.stock_movements (
      business_id, branch_id, product_id, changed_by,
      movement_type, quantity_delta, reason, reference_id
    )
    values (
      p_business_id, p_branch_id, v_item.product_id, (select auth.uid()),
      'in', v_item.quantity, 'Pembelian ' || v_purchase_number, v_purchase_id
    );
  end loop;
  if v_paid > 0 then
    insert into public.purchase_payments (
      business_id, request_id, purchase_id, received_by, amount, payment_method, note
    )
    values (
      p_business_id, p_request_id, v_purchase_id, (select auth.uid()),
      v_paid, p_payment_method, 'Pembayaran awal'
    );
    if v_shift_id is not null then
      insert into public.shift_cash_movements (
        business_id, shift_id, actor_id, movement_type, amount, reason
      )
      values (
        p_business_id, v_shift_id, (select auth.uid()), 'cash_out',
        v_paid, 'Pembayaran pembelian ' || v_purchase_number
      );
    end if;
  end if;
  return jsonb_build_object(
    'id', v_purchase_id, 'purchase_number', v_purchase_number,
    'subtotal', v_subtotal, 'payment_status', v_payment_status
  );
end;
$function$;


