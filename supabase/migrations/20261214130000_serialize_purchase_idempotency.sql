-- Serialize idempotency checks for purchase creation and supplier payments.
-- Concurrent retries with the same request ID must return the original result,
-- not create duplicate stock movements or supplier payments.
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
      max(parsed.unit_cost)::numeric(14, 2) as unit_cost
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
      max(parsed.unit_cost)::numeric(14, 2) as unit_cost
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
    insert into public.product_inventory (business_id, branch_id, product_id, quantity)
    values (p_business_id, p_branch_id, v_item.product_id, v_item.quantity)
    on conflict (business_id, branch_id, product_id) do update
      set quantity = public.product_inventory.quantity + excluded.quantity,
          updated_at = now();
    update public.products
    set cost_price = v_item.unit_cost, updated_at = now()
    where id = v_item.product_id and business_id = p_business_id;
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

create or replace function public.pos_list_employees(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if not public.pos_has_permission(p_business_id, 'manage_employees') then
    raise exception 'You are not allowed to view employees for this business';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', member.id,
    'user_id', member.user_id,
    'email', coalesce(auth_user.email, ''),
    'role', member.role::text,
    'status', member.status::text,
    'permissions', coalesce(permissions.permissions, '{}'::jsonb)
  ) order by lower(coalesce(auth_user.email, ''))), '[]'::jsonb)
  into v_result
  from public.business_members as member
  left join auth.users as auth_user on auth_user.id = member.user_id
  left join public.pos_member_permissions as permissions
    on permissions.business_id = member.business_id
    and permissions.user_id = member.user_id
  where member.business_id = p_business_id;
  return v_result;
end;
$function$;

create or replace function public.pos_manage_employee(
  p_business_id uuid,
  p_email text,
  p_role text,
  p_active boolean,
  p_permissions jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_member_id uuid;
begin
  if not public.pos_has_permission(p_business_id, 'manage_employees') then
    raise exception 'You are not allowed to manage employees for this business';
  end if;
  if lower(coalesce(p_role, '')) not in ('admin', 'cashier')
    or p_active is null
    or jsonb_typeof(coalesce(p_permissions, '{}'::jsonb)) <> 'object' then
    raise exception 'Invalid employee details';
  end if;
  if exists (
    select 1
    from jsonb_each(coalesce(p_permissions, '{}'::jsonb)) as permission
    where permission.key not in (
      'manage_products', 'manage_inventory', 'checkout', 'view_transactions',
      'manage_shifts', 'view_all_shifts', 'manage_expenses', 'manage_purchases',
      'process_returns', 'view_reports', 'manage_settings', 'view_audit_logs',
      'manage_employees'
    ) or jsonb_typeof(permission.value) <> 'boolean'
  ) then
    raise exception 'Employee permissions contain unsupported values';
  end if;
  select auth_user.id into v_user_id
  from auth.users as auth_user
  where lower(auth_user.email) = lower(btrim(p_email))
    and auth_user.email_confirmed_at is not null
  limit 1;
  if v_user_id is null then
    raise exception 'The employee must register and confirm their Supabase email first';
  end if;
  if v_user_id = (select auth.uid()) and not p_active then
    raise exception 'You cannot deactivate your own account';
  end if;

  select member.id into v_member_id
  from public.business_members as member
  where member.business_id = p_business_id and member.user_id = v_user_id
  for update;

  if found then
    if exists (
      select 1 from public.business_members as member
      where member.business_id = p_business_id
        and member.user_id = v_user_id
        and lower(member.role::text) = 'owner'
    ) then
      raise exception 'The business owner role cannot be changed here';
    end if;
    update public.business_members
    set role = lower(p_role), status = case when p_active then 'active' else 'inactive' end
    where id = v_member_id;
  else
    insert into public.business_members (business_id, user_id, role, status)
    values (
      p_business_id, v_user_id, lower(p_role),
      case when p_active then 'active' else 'inactive' end
    )
    returning id into v_member_id;
  end if;

  insert into public.pos_member_permissions (
    business_id, user_id, permissions, updated_by
  )
  values (
    p_business_id, v_user_id, coalesce(p_permissions, '{}'::jsonb), (select auth.uid())
  )
  on conflict (business_id, user_id) do update
  set permissions = excluded.permissions,
      updated_by = excluded.updated_by,
      updated_at = now();

  insert into public.business_audit_logs (
    business_id, actor_id, action, entity, entity_id, details
  )
  values (
    p_business_id, (select auth.uid()), 'manage_employee', 'business_members',
    v_member_id::text,
    jsonb_build_object(
      'role', lower(p_role),
      'active', p_active,
      'permissions', coalesce(p_permissions, '{}'::jsonb)
    )
  );
  return jsonb_build_object('id', v_member_id, 'user_id', v_user_id);
end;
$function$;

create or replace function public.pos_open_shift(
  p_business_id uuid,
  p_branch_id uuid,
  p_opening_cash numeric,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_shift public.cashier_shifts%rowtype;
begin
  if not public.pos_has_permission(p_business_id, 'manage_shifts') then
    raise exception 'You are not allowed to open a cashier shift';
  end if;
  if p_opening_cash is null or p_opening_cash < 0
    or char_length(coalesce(p_note, '')) > 500 then
    raise exception 'Invalid opening cash or note';
  end if;
  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id and is_active
  ) then
    raise exception 'The selected branch is unavailable';
  end if;
  insert into public.cashier_shifts (
    business_id, branch_id, cashier_id, opened_by, opening_cash, opening_note
  )
  values (
    p_business_id, p_branch_id, (select auth.uid()), (select auth.uid()),
    p_opening_cash, btrim(coalesce(p_note, ''))
  )
  returning * into v_shift;
  return jsonb_build_object(
    'id', v_shift.id, 'opening_cash', v_shift.opening_cash,
    'opened_at', v_shift.opened_at, 'status', v_shift.status
  );
exception
  when unique_violation then
    raise exception 'You already have an open shift for this branch';
end;
$function$;

create or replace function public.pos_shift_cash(
  p_business_id uuid,
  p_shift_id uuid,
  p_movement_type text,
  p_amount numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_shift public.cashier_shifts%rowtype;
  v_id uuid;
begin
  if not public.pos_has_permission(p_business_id, 'manage_shifts') then
    raise exception 'You are not allowed to record shift cash movements';
  end if;
  if p_movement_type not in ('cash_in', 'cash_out')
    or p_amount is null or p_amount <= 0
    or char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'Invalid cash movement details';
  end if;
  select * into v_shift
  from public.cashier_shifts
  where id = p_shift_id and business_id = p_business_id
  for update;
  if not found or v_shift.status <> 'open'
    or (v_shift.cashier_id <> (select auth.uid())
      and not public.pos_has_permission(p_business_id, 'view_all_shifts')) then
    raise exception 'The selected shift is not available';
  end if;
  insert into public.shift_cash_movements (
    business_id, shift_id, actor_id, movement_type, amount, reason
  )
  values (
    p_business_id, p_shift_id, (select auth.uid()),
    p_movement_type, p_amount, btrim(p_reason)
  )
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$function$;

create or replace function public.pos_close_shift(
  p_business_id uuid,
  p_shift_id uuid,
  p_counted_cash numeric,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_shift public.cashier_shifts%rowtype;
  v_expected numeric(14, 2);
begin
  if not public.pos_has_permission(p_business_id, 'manage_shifts') then
    raise exception 'You are not allowed to close this shift';
  end if;
  if p_counted_cash is null or p_counted_cash < 0
    or char_length(coalesce(p_note, '')) > 500 then
    raise exception 'Invalid counted cash or note';
  end if;
  select * into v_shift
  from public.cashier_shifts
  where id = p_shift_id and business_id = p_business_id
  for update;
  if not found or v_shift.status <> 'open'
    or (v_shift.cashier_id <> (select auth.uid())
      and not public.pos_has_permission(p_business_id, 'view_all_shifts')) then
    raise exception 'The selected shift is not available';
  end if;
  select v_shift.opening_cash
    + coalesce((select sum(sale.total) from public.sales as sale
      where sale.shift_id = v_shift.id and sale.payment_method = 'cash'), 0)
    + coalesce((select coalesce(sum(movement.amount) filter (
      where movement.movement_type = 'cash_in'
    ), 0) - coalesce(sum(movement.amount) filter (
      where movement.movement_type = 'cash_out'
    ), 0) from public.shift_cash_movements as movement
      where movement.shift_id = v_shift.id), 0)
  into v_expected;
  update public.cashier_shifts
  set status = 'closed',
      closed_at = now(),
      counted_cash = p_counted_cash,
      expected_cash = v_expected,
      cash_difference = p_counted_cash - v_expected,
      closing_note = btrim(coalesce(p_note, ''))
  where id = v_shift.id;
  return jsonb_build_object(
    'expected_cash', v_expected,
    'counted_cash', p_counted_cash,
    'difference', p_counted_cash - v_expected
  );
end;
$function$;

create or replace function public.pos_record_purchase_payment(
  p_business_id uuid,
  p_request_id uuid,
  p_purchase_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_purchase public.purchases%rowtype;
  v_shift_id uuid;
  v_paid numeric(14, 2);
  v_existing_id uuid;
begin
  if not public.pos_has_permission(p_business_id, 'manage_purchases') then
    raise exception 'You are not allowed to record supplier payments';
  end if;
  if p_request_id is null or p_amount is null or p_amount <= 0
    or p_payment_method not in ('cash', 'transfer', 'qris', 'other')
    or char_length(coalesce(p_note, '')) > 500 then
    raise exception 'Invalid supplier payment details';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_business_id::text || ':' || p_request_id::text, 0));
  select id into v_existing_id from public.purchase_payments
  where business_id = p_business_id and request_id = p_request_id;
  if found then
    return jsonb_build_object('id', v_existing_id);
  end if;
  select * into v_purchase
  from public.purchases
  where id = p_purchase_id and business_id = p_business_id
  for update;
  if not found or p_amount > v_purchase.subtotal - v_purchase.paid_amount then
    raise exception 'Payment exceeds the outstanding purchase balance';
  end if;
  if p_payment_method = 'cash' then
    select shift.id into v_shift_id
    from public.cashier_shifts as shift
    where shift.business_id = p_business_id
      and shift.branch_id = v_purchase.branch_id
      and shift.cashier_id = (select auth.uid())
      and shift.status = 'open'
    for update;
    if v_shift_id is null then
      raise exception 'Open a cashier shift before paying a supplier in cash';
    end if;
  end if;
  v_paid := v_purchase.paid_amount + p_amount;
  insert into public.purchase_payments (
    business_id, request_id, purchase_id, received_by, amount, payment_method, note
  )
  values (
    p_business_id, p_request_id, p_purchase_id, (select auth.uid()),
    p_amount, p_payment_method, btrim(coalesce(p_note, ''))
  );
  update public.purchases
  set paid_amount = v_paid,
      payment_status = case
        when v_paid = subtotal then 'paid' else 'partial'
      end
  where id = p_purchase_id;
  if v_shift_id is not null then
    insert into public.shift_cash_movements (
      business_id, shift_id, actor_id, movement_type, amount, reason
    )
    values (
      p_business_id, v_shift_id, (select auth.uid()), 'cash_out',
      p_amount, 'Pembayaran pembelian ' || v_purchase.purchase_number
    );
  end if;
  return jsonb_build_object('paid_amount', v_paid, 'balance', v_purchase.subtotal - v_paid);
end;
$function$;
