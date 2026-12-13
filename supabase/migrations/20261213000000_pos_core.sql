begin;

do $$
begin
  if to_regclass('public.businesses') is null
    or to_regclass('public.branches') is null
    or to_regclass('public.business_members') is null then
    raise exception 'Ruang Kasir base tables are missing; POS migration was not applied';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'businesses'
      and column_name = 'id'
      and udt_name = 'uuid'
  ) or not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'branches'
      and column_name in ('id', 'business_id')
      and udt_name = 'uuid'
    group by table_name
    having count(*) = 2
  ) or not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'business_members'
      and column_name in ('business_id', 'user_id')
      and udt_name = 'uuid'
    group by table_name
    having count(*) = 2
  ) then
    raise exception 'Ruang Kasir base table columns do not match the POS prerequisites';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'business_members'
      and column_name in ('role', 'status')
    group by table_name
    having count(*) = 2
  ) then
    raise exception 'business_members must provide role and status columns';
  end if;

  if exists (
    select 1
    from storage.buckets
    where id = 'ruang-kasir-products' and public
  ) then
    raise exception 'The existing product image bucket must be private';
  end if;
end
$$;

create sequence if not exists public.ruang_kasir_sale_number_seq;

create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id)
);

create unique index if not exists product_categories_business_name_idx
  on public.product_categories (business_id, lower(name));

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  sku text not null check (char_length(btrim(sku)) between 1 and 80),
  barcode text,
  cost_price numeric(14, 2) not null default 0 check (cost_price >= 0),
  selling_price numeric(14, 2) not null check (selling_price >= 0),
  minimum_stock numeric(14, 3) not null default 0 check (minimum_stock >= 0),
  image_path text,
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, sku),
  foreign key (category_id, business_id)
    references public.product_categories(id, business_id)
    on delete restrict
);

create unique index if not exists products_business_barcode_idx
  on public.products (business_id, barcode)
  where barcode is not null and btrim(barcode) <> '';

create index if not exists products_business_name_idx
  on public.products (business_id, name);

create table if not exists public.product_inventory (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  product_id uuid not null,
  quantity numeric(14, 3) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  unique (business_id, branch_id, product_id),
  foreign key (product_id, business_id)
    references public.products(id, business_id)
    on delete restrict
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  product_id uuid not null,
  changed_by uuid not null,
  movement_type text not null
    check (movement_type in ('in', 'out', 'adjustment', 'sale')),
  quantity_delta numeric(14, 3) not null check (quantity_delta <> 0),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  reference_id uuid,
  created_at timestamptz not null default now(),
  foreign key (product_id, business_id)
    references public.products(id, business_id)
    on delete restrict
);

create index if not exists stock_movements_business_branch_created_idx
  on public.stock_movements (business_id, branch_id, created_at desc);

create index if not exists stock_movements_product_created_idx
  on public.stock_movements (product_id, created_at desc);

create table if not exists public.pos_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  tax_rate numeric(6, 3) not null default 0 check (tax_rate between 0 and 100),
  updated_at timestamptz not null default now()
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  cashier_id uuid not null,
  cashier_email text not null default '',
  request_id uuid not null,
  sale_number text not null,
  payment_method text not null
    check (payment_method in ('cash', 'transfer', 'qris', 'other')),
  subtotal numeric(14, 2) not null check (subtotal >= 0),
  discount_amount numeric(14, 2) not null default 0 check (discount_amount >= 0),
  tax_rate numeric(6, 3) not null default 0 check (tax_rate between 0 and 100),
  tax_amount numeric(14, 2) not null default 0 check (tax_amount >= 0),
  total numeric(14, 2) not null check (total >= 0),
  amount_paid numeric(14, 2) not null check (amount_paid >= total),
  change_amount numeric(14, 2) not null default 0 check (change_amount >= 0),
  total_cost numeric(14, 2) not null check (total_cost >= 0),
  profit numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  unique (business_id, request_id),
  unique (business_id, sale_number)
);

create index if not exists sales_business_branch_created_idx
  on public.sales (business_id, branch_id, created_at desc);

create index if not exists sales_business_payment_created_idx
  on public.sales (business_id, payment_method, created_at desc);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  sku text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  unit_cost numeric(14, 2) not null check (unit_cost >= 0),
  line_total numeric(14, 2) not null check (line_total >= 0),
  line_cost numeric(14, 2) not null check (line_cost >= 0),
  line_profit numeric(14, 2) not null,
  created_at timestamptz not null default now()
);

create or replace function public.pos_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function public.pos_touch_updated_at() from public;

create trigger ruang_kasir_categories_touch_updated_at
  before update on public.product_categories
  for each row execute function public.pos_touch_updated_at();
create trigger ruang_kasir_products_touch_updated_at
  before update on public.products
  for each row execute function public.pos_touch_updated_at();
create trigger ruang_kasir_inventory_touch_updated_at
  before update on public.product_inventory
  for each row execute function public.pos_touch_updated_at();
create trigger ruang_kasir_settings_touch_updated_at
  before update on public.pos_settings
  for each row execute function public.pos_touch_updated_at();

create index if not exists sale_items_sale_idx
  on public.sale_items (business_id, sale_id);

create index if not exists sale_items_product_idx
  on public.sale_items (business_id, product_id, created_at desc);

create or replace function public.pos_can_access_business(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.business_members as membership
    where membership.business_id = p_business_id
      and membership.user_id = (select auth.uid())
      and membership.status = 'active'
  );
$function$;

create or replace function public.pos_can_manage_business(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.business_members as membership
    where membership.business_id = p_business_id
      and membership.user_id = (select auth.uid())
      and membership.status = 'active'
      and lower(membership.role) in ('owner', 'manager', 'warehouse')
  );
$function$;

create or replace function public.pos_can_access_business_folder(p_business_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.business_members as membership
    where membership.business_id::text = p_business_id
      and membership.user_id = (select auth.uid())
      and membership.status = 'active'
  );
$function$;

create or replace function public.pos_can_manage_business_folder(p_business_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.business_members as membership
    where membership.business_id::text = p_business_id
      and membership.user_id = (select auth.uid())
      and membership.status = 'active'
      and lower(membership.role) in ('owner', 'manager', 'warehouse')
  );
$function$;

revoke all on function public.pos_can_access_business(uuid) from public;
revoke all on function public.pos_can_manage_business(uuid) from public;
revoke all on function public.pos_can_access_business_folder(text) from public;
revoke all on function public.pos_can_manage_business_folder(text) from public;
grant execute on function public.pos_can_access_business(uuid) to authenticated;
grant execute on function public.pos_can_manage_business(uuid) to authenticated;
grant execute on function public.pos_can_access_business_folder(text) to authenticated;
grant execute on function public.pos_can_manage_business_folder(text) to authenticated;

alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.product_inventory enable row level security;
alter table public.stock_movements enable row level security;
alter table public.pos_settings enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

create policy "ruang_kasir_categories_read"
  on public.product_categories for select to authenticated
  using (public.pos_can_access_business(business_id));
create policy "ruang_kasir_categories_create"
  on public.product_categories for insert to authenticated
  with check (public.pos_can_manage_business(business_id));
create policy "ruang_kasir_categories_update"
  on public.product_categories for update to authenticated
  using (public.pos_can_manage_business(business_id))
  with check (public.pos_can_manage_business(business_id));
create policy "ruang_kasir_categories_delete"
  on public.product_categories for delete to authenticated
  using (public.pos_can_manage_business(business_id));

create policy "ruang_kasir_products_read"
  on public.products for select to authenticated
  using (public.pos_can_access_business(business_id));
create policy "ruang_kasir_products_create"
  on public.products for insert to authenticated
  with check (public.pos_can_manage_business(business_id));
create policy "ruang_kasir_products_update"
  on public.products for update to authenticated
  using (public.pos_can_manage_business(business_id))
  with check (public.pos_can_manage_business(business_id));
create policy "ruang_kasir_products_delete"
  on public.products for delete to authenticated
  using (public.pos_can_manage_business(business_id));

create policy "ruang_kasir_inventory_read"
  on public.product_inventory for select to authenticated
  using (public.pos_can_access_business(business_id));

create policy "ruang_kasir_stock_movements_read"
  on public.stock_movements for select to authenticated
  using (public.pos_can_access_business(business_id));

create policy "ruang_kasir_settings_read"
  on public.pos_settings for select to authenticated
  using (public.pos_can_access_business(business_id));
create policy "ruang_kasir_settings_create"
  on public.pos_settings for insert to authenticated
  with check (public.pos_can_manage_business(business_id));
create policy "ruang_kasir_settings_update"
  on public.pos_settings for update to authenticated
  using (public.pos_can_manage_business(business_id))
  with check (public.pos_can_manage_business(business_id));

create policy "ruang_kasir_sales_read"
  on public.sales for select to authenticated
  using (public.pos_can_access_business(business_id));
create policy "ruang_kasir_sale_items_read"
  on public.sale_items for select to authenticated
  using (public.pos_can_access_business(business_id));

revoke all on public.product_categories, public.products,
  public.product_inventory, public.stock_movements, public.pos_settings,
  public.sales, public.sale_items from anon, authenticated;
grant select, insert, update, delete on public.product_categories to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select on public.product_inventory to authenticated;
grant select on public.stock_movements to authenticated;
grant select, insert, update on public.pos_settings to authenticated;
grant select on public.sales, public.sale_items to authenticated;

insert into storage.buckets (id, name, public)
values ('ruang-kasir-products', 'ruang-kasir-products', false)
on conflict (id) do nothing;

create policy "ruang_kasir_product_images_read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'ruang-kasir-products'
    and public.pos_can_access_business_folder((storage.foldername(name))[1])
  );
create policy "ruang_kasir_product_images_create"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ruang-kasir-products'
    and public.pos_can_manage_business(
      case
        when (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
          then ((storage.foldername(name))[1])::uuid
        else null
      end
    )
  );
create policy "ruang_kasir_product_images_update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'ruang-kasir-products'
    and public.pos_can_access_business_folder((storage.foldername(name))[1])
  )
  with check (
    bucket_id = 'ruang-kasir-products'
    and public.pos_can_manage_business_folder((storage.foldername(name))[1])
  );
create policy "ruang_kasir_product_images_delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'ruang-kasir-products'
    and public.pos_can_manage_business_folder((storage.foldername(name))[1])
  );

create or replace function public.pos_adjust_stock(
  p_business_id uuid,
  p_branch_id uuid,
  p_product_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_current numeric(14, 3);
  v_delta numeric(14, 3);
  v_updated numeric(14, 3);
  v_product_id uuid;
begin
  if not public.pos_can_manage_business(p_business_id) then
    raise exception 'You are not allowed to manage stock for this business';
  end if;

  if p_quantity is null or p_quantity < 0
    or p_movement_type not in ('in', 'out', 'adjustment')
    or char_length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Invalid stock movement details';
  end if;

  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id and is_active
  ) then
    raise exception 'The selected branch is unavailable';
  end if;

  select id into v_product_id
  from public.products
  where id = p_product_id
    and business_id = p_business_id
    and is_active
  for update;
  if not found then
    raise exception 'The selected product is unavailable';
  end if;

  insert into public.product_inventory (business_id, branch_id, product_id)
  values (p_business_id, p_branch_id, p_product_id)
  on conflict (business_id, branch_id, product_id) do nothing;

  select quantity into v_current
  from public.product_inventory
  where business_id = p_business_id
    and branch_id = p_branch_id
    and product_id = p_product_id
  for update;

  v_delta := case
    when p_movement_type = 'in' then p_quantity
    when p_movement_type = 'out' then -p_quantity
    else p_quantity - v_current
  end;
  v_updated := v_current + v_delta;

  if v_delta = 0 then
    raise exception 'Stock quantity is unchanged';
  end if;
  if v_updated < 0 then
    raise exception 'Stock cannot be reduced below zero';
  end if;

  update public.product_inventory
  set quantity = v_updated, updated_at = now()
  where business_id = p_business_id
    and branch_id = p_branch_id
    and product_id = p_product_id;

  insert into public.stock_movements (
    business_id, branch_id, product_id, changed_by,
    movement_type, quantity_delta, reason
  )
  values (
    p_business_id, p_branch_id, p_product_id, (select auth.uid()),
    p_movement_type, v_delta, btrim(p_reason)
  );

  return jsonb_build_object('quantity', v_updated, 'delta', v_delta);
end;
$function$;

create or replace function public.pos_create_sale(
  p_business_id uuid,
  p_branch_id uuid,
  p_request_id uuid,
  p_items jsonb,
  p_discount_amount numeric,
  p_amount_paid numeric,
  p_payment_method text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_item record;
  v_product record;
  v_stock numeric(14, 3);
  v_subtotal numeric(14, 2) := 0;
  v_total_cost numeric(14, 2) := 0;
  v_discount numeric(14, 2) := coalesce(p_discount_amount, 0);
  v_tax_rate numeric(6, 3) := 0;
  v_tax_amount numeric(14, 2);
  v_total numeric(14, 2);
  v_change numeric(14, 2);
  v_items jsonb := '[]'::jsonb;
  v_sale_id uuid;
  v_sale_number text;
  v_cashier_email text;
  v_existing public.sales%rowtype;
  v_line_total numeric(14, 2);
  v_line_cost numeric(14, 2);
begin
  if not public.pos_can_access_business(p_business_id) then
    raise exception 'You are not allowed to sell for this business';
  end if;
  if p_request_id is null or p_items is null
    or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) = 0 then
    raise exception 'A valid sale request and at least one item are required';
  end if;
  if p_payment_method not in ('cash', 'transfer', 'qris', 'other') then
    raise exception 'Unsupported payment method';
  end if;
  select coalesce(auth_user.email, '') into v_cashier_email
  from auth.users as auth_user
  where auth_user.id = (select auth.uid());
  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id and is_active
  ) then
    raise exception 'The selected branch is unavailable';
  end if;

  select * into v_existing
  from public.sales
  where business_id = p_business_id and request_id = p_request_id;
  if found then
    return jsonb_build_object(
      'id', v_existing.id,
      'sale_number', v_existing.sale_number,
      'total', v_existing.total,
      'change_amount', v_existing.change_amount
    );
  end if;

  select coalesce(settings.tax_rate, 0) into v_tax_rate
  from (select 1) as singleton
  left join public.pos_settings as settings
    on settings.business_id = p_business_id;

  for v_item in
    select parsed.product_id, sum(parsed.quantity)::numeric(14, 3) as quantity
    from jsonb_to_recordset(p_items) as parsed(product_id uuid, quantity numeric)
    group by parsed.product_id
    order by parsed.product_id
  loop
    if v_item.product_id is null or v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'Sale quantities must be greater than zero';
    end if;

    select product.id, product.name, product.sku,
      product.selling_price, product.cost_price
    into v_product
    from public.products as product
    where product.id = v_item.product_id
      and product.business_id = p_business_id
      and product.is_active
    for share;
    if not found then
      raise exception 'A product in the cart is unavailable';
    end if;

    select inventory.quantity into v_stock
    from public.product_inventory as inventory
    where inventory.business_id = p_business_id
      and inventory.branch_id = p_branch_id
      and inventory.product_id = v_item.product_id
    for update;
    if not found or v_stock < v_item.quantity then
      raise exception 'Insufficient stock for product %', v_product.name;
    end if;

    v_line_total := round(v_product.selling_price * v_item.quantity, 2);
    v_line_cost := round(v_product.cost_price * v_item.quantity, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_total_cost := v_total_cost + v_line_cost;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'sku', v_product.sku,
      'quantity', v_item.quantity,
      'unit_price', v_product.selling_price,
      'unit_cost', v_product.cost_price,
      'line_total', v_line_total,
      'line_cost', v_line_cost
    ));
  end loop;

  if v_discount < 0 or v_discount > v_subtotal then
    raise exception 'Discount must be between zero and the subtotal';
  end if;
  v_tax_amount := round((v_subtotal - v_discount) * v_tax_rate / 100, 2);
  v_total := round(v_subtotal - v_discount + v_tax_amount, 2);
  if p_amount_paid is null or p_amount_paid < v_total then
    raise exception 'The amount paid is less than the sale total';
  end if;
  if p_payment_method <> 'cash' and p_amount_paid <> v_total then
    raise exception 'Non-cash payment must equal the sale total';
  end if;
  v_change := case when p_payment_method = 'cash' then p_amount_paid - v_total else 0 end;

  v_sale_number := 'RK-' || to_char(now(), 'YYYYMMDD') || '-'
    || lpad(nextval('public.ruang_kasir_sale_number_seq')::text, 8, '0');

  insert into public.sales (
    business_id, branch_id, cashier_id, cashier_email, request_id, sale_number,
    payment_method, subtotal, discount_amount, tax_rate, tax_amount,
    total, amount_paid, change_amount, total_cost, profit
  )
  values (
    p_business_id, p_branch_id, (select auth.uid()), v_cashier_email,
    p_request_id, v_sale_number,
    p_payment_method, v_subtotal, v_discount, v_tax_rate, v_tax_amount,
    v_total, p_amount_paid, v_change, v_total_cost,
    v_subtotal - v_discount - v_total_cost
  )
  on conflict (business_id, request_id) do nothing
  returning id into v_sale_id;

  if v_sale_id is null then
    select * into v_existing
    from public.sales
    where business_id = p_business_id and request_id = p_request_id;
    return jsonb_build_object(
      'id', v_existing.id,
      'sale_number', v_existing.sale_number,
      'total', v_existing.total,
      'change_amount', v_existing.change_amount
    );
  end if;

  for v_item in select value from jsonb_array_elements(v_items)
  loop
    update public.product_inventory
    set quantity = quantity - (v_item.value->>'quantity')::numeric,
        updated_at = now()
    where business_id = p_business_id
      and branch_id = p_branch_id
      and product_id = (v_item.value->>'product_id')::uuid;

    insert into public.sale_items (
      business_id, sale_id, product_id, product_name, sku, quantity,
      unit_price, unit_cost, line_total, line_cost, line_profit
    )
    values (
      p_business_id, v_sale_id, (v_item.value->>'product_id')::uuid,
      v_item.value->>'product_name', v_item.value->>'sku',
      (v_item.value->>'quantity')::numeric,
      (v_item.value->>'unit_price')::numeric,
      (v_item.value->>'unit_cost')::numeric,
      (v_item.value->>'line_total')::numeric,
      (v_item.value->>'line_cost')::numeric,
      (v_item.value->>'line_total')::numeric - (v_item.value->>'line_cost')::numeric
    );

    insert into public.stock_movements (
      business_id, branch_id, product_id, changed_by,
      movement_type, quantity_delta, reason, reference_id
    )
    values (
      p_business_id, p_branch_id, (v_item.value->>'product_id')::uuid,
      (select auth.uid()), 'sale',
      -((v_item.value->>'quantity')::numeric),
      'Sale ' || v_sale_number, v_sale_id
    );
  end loop;

  return jsonb_build_object(
    'id', v_sale_id,
    'sale_number', v_sale_number,
    'total', v_total,
    'change_amount', v_change
  );
end;
$function$;

create or replace function public.pos_dashboard(
  p_business_id uuid,
  p_branch_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if not public.pos_can_access_business(p_business_id) then
    raise exception 'You are not allowed to view this business';
  end if;
  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id
  ) then
    raise exception 'The selected branch is unavailable';
  end if;

  select jsonb_build_object(
    'summary', (
      select jsonb_build_object(
        'today_sales', coalesce(sum(sale.total) filter (
          where sale.created_at >= date_trunc('day', now())
        ), 0),
        'today_transactions', count(*) filter (
          where sale.created_at >= date_trunc('day', now())
        ),
        'total_revenue', coalesce(sum(sale.total), 0),
        'product_count', (
          select count(*) from public.products as product
          where product.business_id = p_business_id and product.is_active
        ),
        'low_stock_count', (
          select count(*)
          from public.products as product
          left join public.product_inventory as inventory
            on inventory.product_id = product.id
            and inventory.business_id = product.business_id
            and inventory.branch_id = p_branch_id
          where product.business_id = p_business_id
            and product.is_active
            and coalesce(inventory.quantity, 0) <= product.minimum_stock
        )
      )
      from public.sales as sale
      where sale.business_id = p_business_id and sale.branch_id = p_branch_id
    ),
    'daily_sales', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', to_char(day, 'Dy'),
        'date', to_char(day, 'YYYY-MM-DD'),
        'total', coalesce(daily.total, 0)
      ) order by day), '[]'::jsonb)
      from generate_series(
        current_date - 6, current_date, interval '1 day'
      ) as days(day)
      left join lateral (
        select sum(sale.total) as total
        from public.sales as sale
        where sale.business_id = p_business_id
          and sale.branch_id = p_branch_id
          and sale.created_at >= days.day
          and sale.created_at < days.day + interval '1 day'
      ) as daily on true
    ),
    'monthly_sales', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', to_char(month, 'Mon'),
        'month', to_char(month, 'YYYY-MM'),
        'total', coalesce(monthly.total, 0)
      ) order by month), '[]'::jsonb)
      from generate_series(
        date_trunc('month', current_date) - interval '11 months',
        date_trunc('month', current_date),
        interval '1 month'
      ) as months(month)
      left join lateral (
        select sum(sale.total) as total
        from public.sales as sale
        where sale.business_id = p_business_id
          and sale.branch_id = p_branch_id
          and sale.created_at >= months.month
          and sale.created_at < months.month + interval '1 month'
      ) as monthly on true
    ),
    'recent_transactions', (
      select coalesce(jsonb_agg(to_jsonb(recent)), '[]'::jsonb)
      from (
        select sale.id, sale.sale_number, sale.total, sale.payment_method,
          sale.created_at, sale.cashier_id, sale.cashier_email, sale.profit
        from public.sales as sale
        where sale.business_id = p_business_id and sale.branch_id = p_branch_id
        order by sale.created_at desc
        limit 8
      ) as recent
    ),
    'top_products', (
      select coalesce(jsonb_agg(to_jsonb(top_product)), '[]'::jsonb)
      from (
        select item.product_name, sum(item.quantity) as quantity_sold,
          sum(item.line_total) as revenue
        from public.sale_items as item
        join public.sales as sale
          on sale.id = item.sale_id and sale.business_id = item.business_id
        where sale.business_id = p_business_id and sale.branch_id = p_branch_id
        group by item.product_name
        order by quantity_sold desc, revenue desc
        limit 5
      ) as top_product
    )
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.pos_adjust_stock(uuid, uuid, uuid, text, numeric, text) from public;
revoke all on function public.pos_create_sale(uuid, uuid, uuid, jsonb, numeric, numeric, text) from public;
revoke all on function public.pos_dashboard(uuid, uuid) from public;
grant execute on function public.pos_adjust_stock(uuid, uuid, uuid, text, numeric, text) to authenticated;
grant execute on function public.pos_create_sale(uuid, uuid, uuid, jsonb, numeric, numeric, text) to authenticated;
grant execute on function public.pos_dashboard(uuid, uuid) to authenticated;

commit;
