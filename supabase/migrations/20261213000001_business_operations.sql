begin;

do $$
begin
  if to_regclass('public.businesses') is null
    or to_regclass('public.branches') is null
    or to_regclass('public.business_members') is null
    or to_regclass('public.pos_settings') is null
    or to_regclass('public.sales') is null
    or to_regclass('public.sale_items') is null
    or to_regclass('public.products') is null
    or to_regclass('public.product_inventory') is null
    or to_regclass('public.stock_movements') is null then
    raise exception 'Ruang Kasir base/POS migration must be applied first';
  end if;

  if exists (
    select 1
    from public.business_members
    group by business_id, user_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate business_members rows must be resolved before operations migration';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'business_members'
      and column_name in ('role', 'status')
      and data_type not in ('text', 'character varying')
  ) then
    raise exception 'business_members role and status must be text columns for staff management';
  end if;

  if exists (
    select 1 from storage.buckets
    where id = 'ruang-kasir-documents' and public
  ) then
    raise exception 'The operations document bucket must be private';
  end if;
end
$$;

create unique index if not exists pos_business_members_business_user_idx
  on public.business_members (business_id, user_id);

alter table public.pos_settings
  add column if not exists store_name text not null default '',
  add column if not exists logo_path text,
  add column if not exists address text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists currency text not null default 'IDR',
  add column if not exists discount_enabled boolean not null default true,
  add column if not exists receipt_width integer not null default 58
    check (receipt_width in (58, 80)),
  add column if not exists receipt_footer text not null default '';

alter table public.sales
  add column if not exists shift_id uuid,
  add column if not exists currency text not null default 'IDR';

create table if not exists public.pos_member_permissions (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null,
  permissions jsonb not null default '{}'::jsonb
    check (jsonb_typeof(permissions) = 'object'),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table if not exists public.cashier_shifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  cashier_id uuid not null,
  opened_by uuid not null,
  opening_cash numeric(14, 2) not null check (opening_cash >= 0),
  counted_cash numeric(14, 2),
  expected_cash numeric(14, 2),
  cash_difference numeric(14, 2),
  opening_note text not null default '',
  closing_note text not null default '',
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (status = 'open' and closed_at is null and counted_cash is null)
    or (status = 'closed' and closed_at is not null and counted_cash is not null)
  )
);

create unique index if not exists cashier_shifts_one_open_per_cashier_idx
  on public.cashier_shifts (business_id, branch_id, cashier_id)
  where status = 'open';
create index if not exists cashier_shifts_business_branch_opened_idx
  on public.cashier_shifts (business_id, branch_id, opened_at desc);

create table if not exists public.shift_cash_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  shift_id uuid not null references public.cashier_shifts(id) on delete restrict,
  actor_id uuid not null,
  movement_type text not null check (movement_type in ('cash_in', 'cash_out')),
  amount numeric(14, 2) not null check (amount > 0),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists shift_cash_movements_shift_created_idx
  on public.shift_cash_movements (business_id, shift_id, created_at desc);

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create unique index if not exists expense_categories_business_name_idx
  on public.expense_categories (business_id, lower(name));

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  request_id uuid not null,
  branch_id uuid not null references public.branches(id) on delete restrict,
  category_id uuid,
  shift_id uuid references public.cashier_shifts(id) on delete set null,
  created_by uuid not null,
  amount numeric(14, 2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'transfer', 'qris', 'other')),
  expense_date date not null default current_date,
  description text not null check (char_length(btrim(description)) between 1 and 500),
  receipt_path text,
  created_at timestamptz not null default now(),
  unique (business_id, request_id),
  foreign key (category_id, business_id)
    references public.expense_categories(id, business_id)
    on delete restrict
);

create index if not exists expenses_business_branch_date_idx
  on public.expenses (business_id, branch_id, expense_date desc);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  notes text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id)
);

create index if not exists suppliers_business_name_idx
  on public.suppliers (business_id, name);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  request_id uuid not null,
  branch_id uuid not null references public.branches(id) on delete restrict,
  supplier_id uuid not null,
  created_by uuid not null,
  purchase_number text not null,
  status text not null default 'received'
    check (status in ('received', 'returned', 'partially_returned')),
  payment_status text not null
    check (payment_status in ('unpaid', 'partial', 'paid')),
  subtotal numeric(14, 2) not null check (subtotal >= 0),
  paid_amount numeric(14, 2) not null check (paid_amount between 0 and subtotal),
  note text not null default '',
  purchased_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, purchase_number),
  unique (business_id, request_id),
  foreign key (supplier_id, business_id)
    references public.suppliers(id, business_id)
    on delete restrict
);

create index if not exists purchases_business_branch_date_idx
  on public.purchases (business_id, branch_id, purchased_at desc);

create table if not exists public.purchase_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  request_id uuid not null,
  purchase_id uuid not null references public.purchases(id) on delete restrict,
  received_by uuid not null,
  amount numeric(14, 2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'transfer', 'qris', 'other')),
  note text not null default '',
  paid_at timestamptz not null default now(),
  unique (business_id, request_id)
);

create index if not exists purchase_payments_purchase_idx
  on public.purchase_payments (business_id, purchase_id, paid_at desc);

create table if not exists public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name text not null,
  sku text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  returned_quantity numeric(14, 3) not null default 0
    check (returned_quantity >= 0 and returned_quantity <= quantity),
  unit_cost numeric(14, 2) not null check (unit_cost >= 0),
  line_total numeric(14, 2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create index if not exists purchase_items_purchase_idx
  on public.purchase_items (business_id, purchase_id);

create table if not exists public.sales_returns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  sale_id uuid not null references public.sales(id) on delete restrict,
  shift_id uuid references public.cashier_shifts(id) on delete set null,
  processed_by uuid not null,
  return_number text not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  refund_amount numeric(14, 2) not null check (refund_amount >= 0),
  refund_method text not null check (refund_method in ('cash', 'transfer', 'qris', 'other')),
  created_at timestamptz not null default now(),
  unique (business_id, return_number)
);

create table if not exists public.sales_return_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  return_id uuid not null references public.sales_returns(id) on delete cascade,
  sale_item_id uuid not null references public.sale_items(id) on delete restrict,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  unit_cost numeric(14, 2) not null check (unit_cost >= 0),
  tax_refund_amount numeric(14, 2) not null default 0 check (tax_refund_amount >= 0),
  restocked boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.sales_return_items
  add column if not exists tax_refund_amount numeric(14, 2) not null default 0
    check (tax_refund_amount >= 0);

create table if not exists public.purchase_returns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  purchase_id uuid not null references public.purchases(id) on delete restrict,
  processed_by uuid not null,
  return_number text not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  refund_amount numeric(14, 2) not null check (refund_amount >= 0),
  refund_method text not null default 'other'
    check (refund_method in ('cash', 'transfer', 'qris', 'other')),
  created_at timestamptz not null default now(),
  unique (business_id, return_number)
);

create table if not exists public.purchase_return_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  return_id uuid not null references public.purchase_returns(id) on delete cascade,
  purchase_item_id uuid not null references public.purchase_items(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_cost numeric(14, 2) not null check (unit_cost >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.business_audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists business_audit_logs_business_created_idx
  on public.business_audit_logs (business_id, created_at desc);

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
      and membership.status::text = 'active'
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
      and membership.status::text = 'active'
      and lower(membership.role::text) in ('owner', 'admin', 'manager', 'warehouse')
  );
$function$;

create or replace function public.pos_has_permission(
  p_business_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((
    select case
      when lower(membership.role::text) = 'owner' then true
      when permissions.permissions ? p_permission
        then (permissions.permissions->>p_permission)::boolean
      when lower(membership.role::text) in ('admin', 'manager', 'warehouse') then true
      else p_permission in (
        'checkout', 'view_transactions', 'manage_shifts'
      )
    end
    from public.business_members as membership
    left join public.pos_member_permissions as permissions
      on permissions.business_id = membership.business_id
      and permissions.user_id = membership.user_id
    where membership.business_id = p_business_id
      and membership.user_id = (select auth.uid())
      and membership.status::text = 'active'
  ), false);
$function$;

create or replace function public.pos_my_permissions(p_business_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(jsonb_object_agg(permission.name,
    public.pos_has_permission(p_business_id, permission.name)), '{}'::jsonb)
  from unnest(array[
    'manage_products', 'manage_inventory', 'checkout', 'view_transactions',
    'manage_shifts', 'view_all_shifts', 'manage_expenses', 'manage_purchases',
    'process_returns', 'view_reports', 'manage_settings', 'view_audit_logs',
    'manage_employees'
  ]) as permission(name)
  where public.pos_can_access_business(p_business_id);
$function$;

create or replace function public.pos_can_access_business_folder(p_business_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.pos_can_access_business(
    case
      when p_business_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then p_business_id::uuid
      else null
    end
  );
$function$;

create or replace function public.pos_can_manage_business_folder(p_business_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.pos_can_manage_business(
    case
      when p_business_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then p_business_id::uuid
      else null
    end
  );
$function$;

revoke all on function public.pos_can_access_business(uuid) from public;
revoke all on function public.pos_can_manage_business(uuid) from public;
revoke all on function public.pos_has_permission(uuid, text) from public;
revoke all on function public.pos_my_permissions(uuid) from public;
revoke all on function public.pos_can_access_business_folder(text) from public;
revoke all on function public.pos_can_manage_business_folder(text) from public;
grant execute on function public.pos_can_access_business(uuid) to authenticated;
grant execute on function public.pos_can_manage_business(uuid) to authenticated;
grant execute on function public.pos_has_permission(uuid, text) to authenticated;
grant execute on function public.pos_my_permissions(uuid) to authenticated;
grant execute on function public.pos_can_access_business_folder(text) to authenticated;
grant execute on function public.pos_can_manage_business_folder(text) to authenticated;

drop policy if exists "ruang_kasir_product_images_create" on storage.objects;
create policy "ruang_kasir_product_images_create"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'ruang-kasir-products'
  and public.pos_has_permission(
    case
      when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then ((storage.foldername(name))[1])::uuid
      else null
    end,
    'manage_products'
  )
);

alter table public.pos_member_permissions enable row level security;
alter table public.cashier_shifts enable row level security;
alter table public.shift_cash_movements enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expenses enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.purchase_payments enable row level security;
alter table public.sales_returns enable row level security;
alter table public.sales_return_items enable row level security;
alter table public.purchase_returns enable row level security;
alter table public.purchase_return_items enable row level security;
alter table public.business_audit_logs enable row level security;

create policy "rk_member_permissions_read"
  on public.pos_member_permissions for select to authenticated
  using (public.pos_can_manage_business(business_id));
create policy "rk_shifts_read"
  on public.cashier_shifts for select to authenticated
  using (
    public.pos_has_permission(business_id, 'view_all_shifts')
    or cashier_id = (select auth.uid())
  );
create policy "rk_shift_movements_read"
  on public.shift_cash_movements for select to authenticated
  using (
    public.pos_has_permission(business_id, 'view_all_shifts')
    or actor_id = (select auth.uid())
  );
create policy "rk_expense_categories_read"
  on public.expense_categories for select to authenticated
  using (public.pos_can_access_business(business_id));
create policy "rk_expense_categories_manage"
  on public.expense_categories for all to authenticated
  using (public.pos_has_permission(business_id, 'manage_expenses'))
  with check (public.pos_has_permission(business_id, 'manage_expenses'));
create policy "rk_expenses_read"
  on public.expenses for select to authenticated
  using (public.pos_has_permission(business_id, 'view_reports'));
create policy "rk_suppliers_read"
  on public.suppliers for select to authenticated
  using (public.pos_has_permission(business_id, 'manage_purchases'));
create policy "rk_suppliers_manage"
  on public.suppliers for all to authenticated
  using (public.pos_has_permission(business_id, 'manage_purchases'))
  with check (public.pos_has_permission(business_id, 'manage_purchases'));
create policy "rk_purchases_read"
  on public.purchases for select to authenticated
  using (public.pos_has_permission(business_id, 'manage_purchases'));
create policy "rk_purchase_items_read"
  on public.purchase_items for select to authenticated
  using (public.pos_has_permission(business_id, 'manage_purchases'));
create policy "rk_purchase_payments_read"
  on public.purchase_payments for select to authenticated
  using (public.pos_has_permission(business_id, 'manage_purchases'));
create policy "rk_sales_returns_read"
  on public.sales_returns for select to authenticated
  using (public.pos_has_permission(business_id, 'process_returns'));
create policy "rk_sales_return_items_read"
  on public.sales_return_items for select to authenticated
  using (public.pos_has_permission(business_id, 'process_returns'));
create policy "rk_purchase_returns_read"
  on public.purchase_returns for select to authenticated
  using (public.pos_has_permission(business_id, 'manage_purchases'));
create policy "rk_purchase_return_items_read"
  on public.purchase_return_items for select to authenticated
  using (public.pos_has_permission(business_id, 'manage_purchases'));
create policy "rk_audit_read"
  on public.business_audit_logs for select to authenticated
  using (public.pos_has_permission(business_id, 'view_audit_logs'));

revoke all on public.pos_member_permissions, public.cashier_shifts,
  public.shift_cash_movements, public.expense_categories, public.expenses,
  public.suppliers, public.purchases, public.purchase_items,
  public.purchase_payments,
  public.sales_returns, public.sales_return_items, public.purchase_returns,
  public.purchase_return_items, public.business_audit_logs
  from anon, authenticated;

grant select on public.pos_member_permissions, public.cashier_shifts,
  public.shift_cash_movements, public.expense_categories, public.expenses,
  public.suppliers, public.purchases, public.purchase_items,
  public.purchase_payments,
  public.sales_returns, public.sales_return_items, public.purchase_returns,
  public.purchase_return_items, public.business_audit_logs to authenticated;
grant insert, update, delete on public.expense_categories, public.suppliers to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('ruang-kasir-documents', 'ruang-kasir-documents', false, 10485760)
on conflict (id) do nothing;

drop policy if exists "rk_documents_read" on storage.objects;
create policy "rk_documents_read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'ruang-kasir-documents'
    and (
      public.pos_has_permission(
        case
          when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            then ((storage.foldername(name))[1])::uuid
          else null
        end,
        'manage_settings'
      )
      or (
        (storage.foldername(name))[2] = 'expenses'
        and (
          public.pos_has_permission(
            case
              when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                then ((storage.foldername(name))[1])::uuid
              else null
            end,
            'manage_expenses'
          )
          or public.pos_has_permission(
            case
              when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                then ((storage.foldername(name))[1])::uuid
              else null
            end,
            'view_reports'
          )
        )
      )
    )
  );
create policy "rk_documents_create"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ruang-kasir-documents'
    and public.pos_can_manage_business_folder((storage.foldername(name))[1])
  );
create policy "rk_documents_delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'ruang-kasir-documents'
    and (
      public.pos_has_permission(
        case
          when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            then ((storage.foldername(name))[1])::uuid
          else null
        end,
        'manage_settings'
      )
      or public.pos_has_permission(
        case
          when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            then ((storage.foldername(name))[1])::uuid
          else null
        end,
        'manage_expenses'
      )
    )
  );

drop policy if exists "rk_documents_create" on storage.objects;
create policy "rk_documents_create"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ruang-kasir-documents'
    and (
      public.pos_has_permission(
        case
          when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            then ((storage.foldername(name))[1])::uuid
          else null
        end,
        'manage_expenses'
      )
      or public.pos_has_permission(
        case
          when (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            then ((storage.foldername(name))[1])::uuid
          else null
        end,
        'manage_settings'
      )
    )
  );

drop policy if exists "ruang_kasir_categories_create" on public.product_categories;
drop policy if exists "ruang_kasir_categories_update" on public.product_categories;
drop policy if exists "ruang_kasir_categories_delete" on public.product_categories;
drop policy if exists "ruang_kasir_products_create" on public.products;
drop policy if exists "ruang_kasir_products_update" on public.products;
drop policy if exists "ruang_kasir_products_delete" on public.products;
create policy "rk_categories_create" on public.product_categories
  for insert to authenticated
  with check (public.pos_has_permission(business_id, 'manage_products'));
create policy "rk_categories_update" on public.product_categories
  for update to authenticated
  using (public.pos_has_permission(business_id, 'manage_products'))
  with check (public.pos_has_permission(business_id, 'manage_products'));
create policy "rk_categories_delete" on public.product_categories
  for delete to authenticated
  using (public.pos_has_permission(business_id, 'manage_products'));
create policy "rk_products_create" on public.products
  for insert to authenticated
  with check (public.pos_has_permission(business_id, 'manage_products'));
create policy "rk_products_update" on public.products
  for update to authenticated
  using (public.pos_has_permission(business_id, 'manage_products'))
  with check (public.pos_has_permission(business_id, 'manage_products'));
create policy "rk_products_delete" on public.products
  for delete to authenticated
  using (public.pos_has_permission(business_id, 'manage_products'));

drop policy if exists "ruang_kasir_settings_create" on public.pos_settings;
drop policy if exists "ruang_kasir_settings_update" on public.pos_settings;
create policy "rk_settings_create" on public.pos_settings
  for insert to authenticated
  with check (public.pos_has_permission(business_id, 'manage_settings'));

drop policy if exists "ruang_kasir_sales_read" on public.sales;
drop policy if exists "ruang_kasir_sale_items_read" on public.sale_items;
create policy "rk_sales_read" on public.sales
  for select to authenticated
  using (
    public.pos_has_permission(business_id, 'view_transactions')
    or public.pos_has_permission(business_id, 'view_reports')
    or public.pos_has_permission(business_id, 'process_returns')
  );
create policy "rk_sale_items_read" on public.sale_items
  for select to authenticated
  using (
    public.pos_has_permission(business_id, 'view_transactions')
    or public.pos_has_permission(business_id, 'view_reports')
    or public.pos_has_permission(business_id, 'process_returns')
  );

drop policy if exists "rk_expenses_read" on public.expenses;
create policy "rk_expenses_read" on public.expenses
  for select to authenticated
  using (
    public.pos_has_permission(business_id, 'view_reports')
    or public.pos_has_permission(business_id, 'manage_expenses')
  );
create policy "rk_settings_update" on public.pos_settings
  for update to authenticated
  using (public.pos_has_permission(business_id, 'manage_settings'))
  with check (public.pos_has_permission(business_id, 'manage_settings'));

create or replace function public.pos_log_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row jsonb;
  v_business_id uuid;
  v_entity_id text;
  v_details jsonb;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_business_id := (v_row->>'business_id')::uuid;
  v_entity_id := v_row->>'id';
  v_details := case
    when tg_op = 'UPDATE' then jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
    when tg_op = 'DELETE' then jsonb_build_object('before', to_jsonb(old))
    else jsonb_build_object('after', to_jsonb(new))
  end;
  insert into public.business_audit_logs (
    business_id, actor_id, action, entity, entity_id, details
  )
  values (
    v_business_id, (select auth.uid()), lower(tg_op), tg_table_name, v_entity_id, v_details
  );
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;
revoke all on function public.pos_log_activity() from public;

create trigger rk_products_audit after insert or update or delete on public.products
  for each row execute function public.pos_log_activity();
create trigger rk_categories_audit after insert or update or delete on public.product_categories
  for each row execute function public.pos_log_activity();
create trigger rk_expense_categories_audit after insert or update or delete on public.expense_categories
  for each row execute function public.pos_log_activity();
create trigger rk_settings_audit after insert or update or delete on public.pos_settings
  for each row execute function public.pos_log_activity();
create trigger rk_stock_audit after insert or update or delete on public.stock_movements
  for each row execute function public.pos_log_activity();
create trigger rk_sales_audit after insert or update or delete on public.sales
  for each row execute function public.pos_log_activity();
create trigger rk_expenses_audit after insert or update or delete on public.expenses
  for each row execute function public.pos_log_activity();
create trigger rk_suppliers_audit after insert or update or delete on public.suppliers
  for each row execute function public.pos_log_activity();
create trigger rk_purchases_audit after insert or update or delete on public.purchases
  for each row execute function public.pos_log_activity();
create trigger rk_sales_returns_audit after insert or update or delete on public.sales_returns
  for each row execute function public.pos_log_activity();
create trigger rk_purchase_returns_audit after insert or update or delete on public.purchase_returns
  for each row execute function public.pos_log_activity();
create trigger rk_shifts_audit after insert or update or delete on public.cashier_shifts
  for each row execute function public.pos_log_activity();
create trigger rk_shift_cash_audit after insert or update or delete on public.shift_cash_movements
  for each row execute function public.pos_log_activity();
create trigger rk_purchase_items_audit after insert or update or delete on public.purchase_items
  for each row execute function public.pos_log_activity();
create trigger rk_purchase_payments_audit after insert or update or delete on public.purchase_payments
  for each row execute function public.pos_log_activity();
create trigger rk_sales_return_items_audit after insert or update or delete on public.sales_return_items
  for each row execute function public.pos_log_activity();
create trigger rk_purchase_return_items_audit after insert or update or delete on public.purchase_return_items
  for each row execute function public.pos_log_activity();

create or replace function public.pos_assign_sale_shift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_shift_id uuid;
begin
  if not public.pos_has_permission(new.business_id, 'checkout') then
    raise exception 'You are not allowed to check out for this business';
  end if;
  select shift.id into v_shift_id
  from public.cashier_shifts as shift
  where shift.business_id = new.business_id
    and shift.branch_id = new.branch_id
    and shift.cashier_id = new.cashier_id
    and shift.status = 'open'
  for update;
  if v_shift_id is null then
    raise exception 'Open a cashier shift before completing a sale';
  end if;
  new.shift_id := v_shift_id;
  select coalesce(settings.currency, 'IDR') into new.currency
  from (select 1) as singleton
  left join public.pos_settings as settings
    on settings.business_id = new.business_id;
  return new;
end;
$function$;
revoke all on function public.pos_assign_sale_shift() from public;
create trigger rk_sales_assign_shift before insert on public.sales
  for each row execute function public.pos_assign_sale_shift();

create or replace function public.pos_guard_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.movement_type <> 'sale'
    and not (
      public.pos_has_permission(new.business_id, 'manage_inventory')
      or public.pos_has_permission(new.business_id, 'manage_purchases')
      or public.pos_has_permission(new.business_id, 'process_returns')
    ) then
    raise exception 'You are not allowed to change inventory for this business';
  end if;
  return new;
end;
$function$;
revoke all on function public.pos_guard_stock_movement() from public;
create trigger rk_stock_guard before insert on public.stock_movements
  for each row execute function public.pos_guard_stock_movement();

create or replace function public.pos_record_expense(
  p_business_id uuid,
  p_request_id uuid,
  p_branch_id uuid,
  p_category_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_expense_date date,
  p_description text,
  p_receipt_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_shift_id uuid;
  v_expense_id uuid;
  v_existing_id uuid;
begin
  if not public.pos_has_permission(p_business_id, 'manage_expenses') then
    raise exception 'You are not allowed to record business expenses';
  end if;
  if p_request_id is null or p_amount is null or p_amount <= 0
    or p_payment_method not in ('cash', 'transfer', 'qris', 'other')
    or p_expense_date is null
    or char_length(btrim(coalesce(p_description, ''))) not between 1 and 500 then
    raise exception 'Invalid expense details';
  end if;
  select id into v_existing_id from public.expenses
  where business_id = p_business_id and request_id = p_request_id;
  if found then
    return jsonb_build_object('id', v_existing_id);
  end if;
  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id
  ) then
    raise exception 'The selected branch is unavailable';
  end if;
  if p_category_id is not null and not exists (
    select 1 from public.expense_categories
    where id = p_category_id and business_id = p_business_id
  ) then
    raise exception 'The selected expense category is unavailable';
  end if;
  if p_receipt_path is not null
    and p_receipt_path not like p_business_id::text || '/expenses/%' then
    raise exception 'The receipt path does not belong to this business';
  end if;
  if p_payment_method = 'cash' then
    select shift.id into v_shift_id
    from public.cashier_shifts as shift
    where shift.business_id = p_business_id
      and shift.branch_id = p_branch_id
      and shift.cashier_id = (select auth.uid())
      and shift.status = 'open'
    for update;
    if v_shift_id is null then
      raise exception 'Open a cashier shift before recording a cash expense';
    end if;
  end if;

  insert into public.expenses (
    business_id, request_id, branch_id, category_id, shift_id, created_by,
    amount, payment_method, expense_date, description, receipt_path
  )
  values (
    p_business_id, p_request_id, p_branch_id, p_category_id, v_shift_id, (select auth.uid()),
    p_amount, p_payment_method, p_expense_date, btrim(p_description), p_receipt_path
  )
  returning id into v_expense_id;
  if v_shift_id is not null then
    insert into public.shift_cash_movements (
      business_id, shift_id, actor_id, movement_type, amount, reason
    )
    values (
      p_business_id, v_shift_id, (select auth.uid()), 'cash_out',
      p_amount, 'Pengeluaran: ' || btrim(p_description)
    );
  end if;
  return jsonb_build_object('id', v_expense_id);
end;
$function$;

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

create or replace function public.pos_return_sale(
  p_business_id uuid,
  p_sale_id uuid,
  p_items jsonb,
  p_reason text,
  p_refund_method text default 'cash',
  p_restock boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sale public.sales%rowtype;
  v_item record;
  v_original public.sale_items%rowtype;
  v_already_returned numeric(14, 3);
  v_refund numeric(14, 2) := 0;
  v_unit_refund numeric(14, 2);
  v_discount_share numeric(14, 2);
  v_tax_share numeric(14, 2);
  v_return_id uuid;
  v_return_number text;
  v_shift_id uuid;
begin
  if not public.pos_has_permission(p_business_id, 'process_returns') then
    raise exception 'You are not allowed to process sales returns';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) = 0
    or char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500
    or p_refund_method not in ('cash', 'transfer', 'qris', 'other') then
    raise exception 'Invalid sales return details';
  end if;
  select * into v_sale
  from public.sales
  where id = p_sale_id and business_id = p_business_id
  for update;
  if not found then
    raise exception 'The selected sale is unavailable';
  end if;

  for v_item in
    select parsed.sale_item_id, sum(parsed.quantity)::numeric(14, 3) as quantity
    from jsonb_to_recordset(p_items) as parsed(sale_item_id uuid, quantity numeric)
    group by parsed.sale_item_id
    order by parsed.sale_item_id
  loop
    if v_item.sale_item_id is null or v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'Return quantities must be greater than zero';
    end if;
    select * into v_original
    from public.sale_items
    where id = v_item.sale_item_id
      and sale_id = v_sale.id
      and business_id = p_business_id
    for update;
    if not found then
      raise exception 'A returned item does not belong to this sale';
    end if;
    select coalesce(sum(return_item.quantity), 0) into v_already_returned
    from public.sales_return_items as return_item
    where return_item.sale_item_id = v_original.id;
    if v_item.quantity > v_original.quantity - v_already_returned then
      raise exception 'Return quantity exceeds the unreturned quantity for %', v_original.product_name;
    end if;

    v_discount_share := case when v_sale.subtotal = 0 then 0
      else round(v_sale.discount_amount * v_original.line_total
        * (v_item.quantity / v_original.quantity) / v_sale.subtotal, 2)
    end;
    v_tax_share := case when v_sale.subtotal = v_sale.discount_amount then 0
      else round(v_sale.tax_amount
        * (v_original.line_total * (v_item.quantity / v_original.quantity) - v_discount_share)
        / (v_sale.subtotal - v_sale.discount_amount), 2)
    end;
    v_unit_refund := round((
      v_original.unit_price * v_item.quantity - v_discount_share + v_tax_share
    ), 2);
    v_refund := v_refund + v_unit_refund;
  end loop;

  if p_refund_method = 'cash' then
    select shift.id into v_shift_id
    from public.cashier_shifts as shift
    where shift.business_id = p_business_id
      and shift.branch_id = v_sale.branch_id
      and shift.cashier_id = (select auth.uid())
      and shift.status = 'open'
    for update;
    if v_shift_id is null then
      raise exception 'Open a cashier shift before refunding cash';
    end if;
  end if;

  v_return_number := 'SR-' || to_char(now(), 'YYYYMMDD') || '-'
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.sales_returns (
    business_id, branch_id, sale_id, shift_id, processed_by,
    return_number, reason, refund_amount, refund_method
  )
  values (
    p_business_id, v_sale.branch_id, v_sale.id, v_shift_id, (select auth.uid()),
    v_return_number, btrim(p_reason), v_refund, p_refund_method
  )
  returning id into v_return_id;

  for v_item in
    select parsed.sale_item_id, sum(parsed.quantity)::numeric(14, 3) as quantity
    from jsonb_to_recordset(p_items) as parsed(sale_item_id uuid, quantity numeric)
    group by parsed.sale_item_id
    order by parsed.sale_item_id
  loop
    select * into v_original from public.sale_items
    where id = v_item.sale_item_id and sale_id = v_sale.id
    for update;
    v_discount_share := case when v_sale.subtotal = 0 then 0
      else round(v_sale.discount_amount * v_original.line_total
        * (v_item.quantity / v_original.quantity) / v_sale.subtotal, 2)
    end;
    v_tax_share := case when v_sale.subtotal = v_sale.discount_amount then 0
      else round(v_sale.tax_amount
        * (v_original.line_total * (v_item.quantity / v_original.quantity) - v_discount_share)
        / (v_sale.subtotal - v_sale.discount_amount), 2)
    end;
    v_unit_refund := round((
      v_original.unit_price * v_item.quantity - v_discount_share + v_tax_share
    ), 2);
    insert into public.sales_return_items (
      business_id, return_id, sale_item_id, product_id, product_name,
      quantity, unit_price, unit_cost, tax_refund_amount, restocked
    )
    values (
      p_business_id, v_return_id, v_original.id, v_original.product_id,
      v_original.product_name, v_item.quantity,
      round(v_unit_refund / v_item.quantity, 2), v_original.unit_cost,
      v_tax_share, p_restock
    );
    if p_restock and v_original.product_id is not null then
      update public.product_inventory
      set quantity = quantity + v_item.quantity, updated_at = now()
      where business_id = p_business_id
        and branch_id = v_sale.branch_id
        and product_id = v_original.product_id;
      if not found then
        raise exception 'Inventory is unavailable for returned product %', v_original.product_name;
      end if;
      insert into public.stock_movements (
        business_id, branch_id, product_id, changed_by,
        movement_type, quantity_delta, reason, reference_id
      )
      values (
        p_business_id, v_sale.branch_id, v_original.product_id,
        (select auth.uid()), 'in', v_item.quantity,
        'Retur penjualan ' || v_return_number, v_return_id
      );
    end if;
  end loop;
  if v_shift_id is not null then
    insert into public.shift_cash_movements (
      business_id, shift_id, actor_id, movement_type, amount, reason
    )
    values (
      p_business_id, v_shift_id, (select auth.uid()), 'cash_out',
      v_refund, 'Retur penjualan ' || v_return_number
    );
  end if;
  return jsonb_build_object(
    'id', v_return_id, 'return_number', v_return_number, 'refund_amount', v_refund
  );
end;
$function$;

create or replace function public.pos_return_purchase(
  p_business_id uuid,
  p_purchase_id uuid,
  p_items jsonb,
  p_reason text,
  p_refund_method text default 'other'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_purchase public.purchases%rowtype;
  v_item record;
  v_original public.purchase_items%rowtype;
  v_inventory numeric(14, 3);
  v_refund numeric(14, 2) := 0;
  v_return_id uuid;
  v_return_number text;
  v_shift_id uuid;
begin
  if not public.pos_has_permission(p_business_id, 'manage_purchases') then
    raise exception 'You are not allowed to return purchases';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) = 0
    or char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500
    or p_refund_method not in ('cash', 'transfer', 'qris', 'other') then
    raise exception 'Invalid purchase return details';
  end if;
  select * into v_purchase
  from public.purchases
  where id = p_purchase_id and business_id = p_business_id
  for update;
  if not found then
    raise exception 'The selected purchase is unavailable';
  end if;

  for v_item in
    select parsed.purchase_item_id, sum(parsed.quantity)::numeric(14, 3) as quantity
    from jsonb_to_recordset(p_items) as parsed(purchase_item_id uuid, quantity numeric)
    group by parsed.purchase_item_id
    order by parsed.purchase_item_id
  loop
    select * into v_original
    from public.purchase_items as item
    where item.id = v_item.purchase_item_id
      and item.purchase_id = v_purchase.id
      and item.business_id = p_business_id
    for update;
    if not found or v_item.quantity is null or v_item.quantity <= 0
      or v_item.quantity > v_original.quantity - v_original.returned_quantity then
      raise exception 'Purchase return quantity exceeds the unreturned amount';
    end if;
    select inventory.quantity into v_inventory
    from public.product_inventory as inventory
    where inventory.business_id = p_business_id
      and inventory.branch_id = v_purchase.branch_id
      and inventory.product_id = v_original.product_id
    for update;
    if not found or v_inventory < v_item.quantity then
      raise exception 'Not enough stock to return % to the supplier', v_original.product_name;
    end if;
    v_refund := v_refund + round(v_item.quantity * v_original.unit_cost, 2);
  end loop;

  if p_refund_method = 'cash' then
    select shift.id into v_shift_id
    from public.cashier_shifts as shift
    where shift.business_id = p_business_id
      and shift.branch_id = v_purchase.branch_id
      and shift.cashier_id = (select auth.uid())
      and shift.status = 'open'
    for update;
    if v_shift_id is null then
      raise exception 'Open a cashier shift before receiving a cash supplier refund';
    end if;
  end if;
  v_return_number := 'PR-' || to_char(now(), 'YYYYMMDD') || '-'
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.purchase_returns (
    business_id, branch_id, purchase_id, processed_by, return_number,
    reason, refund_amount, refund_method
  )
  values (
    p_business_id, v_purchase.branch_id, v_purchase.id, (select auth.uid()),
    v_return_number, btrim(p_reason), v_refund, p_refund_method
  )
  returning id into v_return_id;

  for v_item in
    select parsed.purchase_item_id, sum(parsed.quantity)::numeric(14, 3) as quantity
    from jsonb_to_recordset(p_items) as parsed(purchase_item_id uuid, quantity numeric)
    group by parsed.purchase_item_id
    order by parsed.purchase_item_id
  loop
    select * into v_original
    from public.purchase_items
    where id = v_item.purchase_item_id and purchase_id = v_purchase.id
    for update;
    update public.purchase_items
    set returned_quantity = returned_quantity + v_item.quantity
    where id = v_original.id;
    update public.product_inventory
    set quantity = quantity - v_item.quantity, updated_at = now()
    where business_id = p_business_id
      and branch_id = v_purchase.branch_id
      and product_id = v_original.product_id;
    insert into public.purchase_return_items (
      business_id, return_id, purchase_item_id, product_id,
      product_name, quantity, unit_cost
    )
    values (
      p_business_id, v_return_id, v_original.id, v_original.product_id,
      v_original.product_name, v_item.quantity, v_original.unit_cost
    );
    insert into public.stock_movements (
      business_id, branch_id, product_id, changed_by,
      movement_type, quantity_delta, reason, reference_id
    )
    values (
      p_business_id, v_purchase.branch_id, v_original.product_id,
      (select auth.uid()), 'out', -v_item.quantity,
      'Retur pembelian ' || v_return_number, v_return_id
    );
  end loop;
  update public.purchases
  set status = case
    when not exists (
      select 1 from public.purchase_items as item
      where item.purchase_id = v_purchase.id
        and item.returned_quantity < item.quantity
    ) then 'returned'
    else 'partially_returned'
  end
  where id = v_purchase.id;
  if v_shift_id is not null then
    insert into public.shift_cash_movements (
      business_id, shift_id, actor_id, movement_type, amount, reason
    )
    values (
      p_business_id, v_shift_id, (select auth.uid()), 'cash_in',
      v_refund, 'Retur pembelian ' || v_return_number
    );
  end if;
  return jsonb_build_object(
    'id', v_return_id, 'return_number', v_return_number, 'refund_amount', v_refund
  );
end;
$function$;

create or replace function public.pos_shift_snapshot(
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
  v_current jsonb;
  v_history jsonb;
  v_actor uuid := (select auth.uid());
begin
  if not public.pos_has_permission(p_business_id, 'manage_shifts') then
    raise exception 'You are not allowed to view cashier shifts';
  end if;
  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id
  ) then
    raise exception 'The selected branch is unavailable';
  end if;
  select to_jsonb(shift) || jsonb_build_object(
    'cash_sales', coalesce((
      select sum(sale.total) from public.sales as sale
      where sale.shift_id = shift.id and sale.payment_method = 'cash'
    ), 0),
    'cash_in', coalesce((
      select sum(movement.amount) from public.shift_cash_movements as movement
      where movement.shift_id = shift.id and movement.movement_type = 'cash_in'
    ), 0),
    'cash_out', coalesce((
      select sum(movement.amount) from public.shift_cash_movements as movement
      where movement.shift_id = shift.id and movement.movement_type = 'cash_out'
    ), 0),
    'calculated_cash', shift.opening_cash
      + coalesce((
        select sum(sale.total) from public.sales as sale
        where sale.shift_id = shift.id and sale.payment_method = 'cash'
      ), 0)
      + coalesce((
        select coalesce(sum(movement.amount) filter (
          where movement.movement_type = 'cash_in'
        ), 0) - coalesce(sum(movement.amount) filter (
          where movement.movement_type = 'cash_out'
        ), 0) from public.shift_cash_movements as movement
        where movement.shift_id = shift.id
      ), 0)
  )
  into v_current
  from public.cashier_shifts as shift
  where shift.business_id = p_business_id
    and shift.branch_id = p_branch_id
    and shift.status = 'open'
    and (
      shift.cashier_id = v_actor
      or public.pos_has_permission(p_business_id, 'view_all_shifts')
    )
  order by shift.opened_at desc
  limit 1;

  select coalesce(jsonb_agg(to_jsonb(recent) order by recent.opened_at desc), '[]'::jsonb)
  into v_history
  from (
    select shift.id, shift.cashier_id, shift.opened_by,
      shift.opening_cash, shift.counted_cash, shift.expected_cash,
      shift.cash_difference, shift.status, shift.opened_at, shift.closed_at,
      coalesce(auth_user.email, '') as cashier_email
    from public.cashier_shifts as shift
    left join auth.users as auth_user on auth_user.id = shift.cashier_id
    where shift.business_id = p_business_id and shift.branch_id = p_branch_id
      and (shift.cashier_id = v_actor
        or public.pos_has_permission(p_business_id, 'view_all_shifts'))
    order by shift.opened_at desc
    limit 20
  ) as recent;
  return jsonb_build_object('current', v_current, 'history', v_history);
end;
$function$;

create or replace function public.pos_financial_report(
  p_business_id uuid,
  p_branch_id uuid,
  p_start_date date,
  p_end_date date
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
  if not public.pos_has_permission(p_business_id, 'view_reports') then
    raise exception 'You are not allowed to view financial reports';
  end if;
  if p_start_date is null or p_end_date is null or p_end_date <= p_start_date
    or p_end_date - p_start_date > 366 then
    raise exception 'Choose a valid report period of up to 366 days';
  end if;
  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id
  ) then
    raise exception 'The selected branch is unavailable';
  end if;

  select jsonb_build_object(
    'period', jsonb_build_object('start', p_start_date, 'end', p_end_date),
    'summary', (
      select jsonb_build_object(
        'sales_total', coalesce((
          select sum(sale.total) from public.sales as sale
          where sale.business_id = p_business_id and sale.branch_id = p_branch_id
            and sale.created_at >= p_start_date
            and sale.created_at < p_end_date
        ), 0),
        'refund_total', coalesce((
          select sum(ret.refund_amount) from public.sales_returns as ret
          where ret.business_id = p_business_id and ret.branch_id = p_branch_id
            and ret.created_at >= p_start_date
            and ret.created_at < p_end_date
        ), 0),
        'gross_profit', coalesce((
          select sum(sale.profit) from public.sales as sale
          where sale.business_id = p_business_id and sale.branch_id = p_branch_id
            and sale.created_at >= p_start_date and sale.created_at < p_end_date
        ), 0) - coalesce((
          select sum(ret.refund_amount - coalesce(returned.tax_refund_total, 0)
            - coalesce(returned.restocked_cost, 0))
          from public.sales_returns as ret
          left join lateral (
            select sum(item.unit_cost * item.quantity) filter (where item.restocked) as restocked_cost,
              sum(item.tax_refund_amount) as tax_refund_total
            from public.sales_return_items as item
            where item.return_id = ret.id
          ) as returned on true
          where ret.business_id = p_business_id and ret.branch_id = p_branch_id
            and ret.created_at >= p_start_date and ret.created_at < p_end_date
        ), 0),
        'expenses_total', coalesce((
          select sum(expense.amount) from public.expenses as expense
          where expense.business_id = p_business_id and expense.branch_id = p_branch_id
            and expense.expense_date >= p_start_date
            and expense.expense_date < p_end_date
        ), 0)
      )
    ),
    'daily_sales', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'date', days.day::date,
        'sales', coalesce(daily.sales_total, 0),
        'expenses', coalesce(daily.expenses_total, 0),
        'profit', coalesce(daily.profit_total, 0)
      ) order by days.day), '[]'::jsonb)
      from generate_series(p_start_date, p_end_date - 1, interval '1 day') as days(day)
      left join lateral (
        select
          (select sum(sale.total) from public.sales as sale
            where sale.business_id = p_business_id and sale.branch_id = p_branch_id
              and sale.created_at >= days.day and sale.created_at < days.day + interval '1 day')
            - coalesce((select sum(ret.refund_amount) from public.sales_returns as ret
              where ret.business_id = p_business_id and ret.branch_id = p_branch_id
                and ret.created_at >= days.day and ret.created_at < days.day + interval '1 day'), 0)
            as sales_total,
          (select sum(expense.amount) from public.expenses as expense
            where expense.business_id = p_business_id and expense.branch_id = p_branch_id
              and expense.expense_date = days.day::date) as expenses_total,
          coalesce((select sum(sale.profit) from public.sales as sale
            where sale.business_id = p_business_id and sale.branch_id = p_branch_id
              and sale.created_at >= days.day and sale.created_at < days.day + interval '1 day')
            , 0) - coalesce((
              select sum(ret.refund_amount - coalesce(returned.tax_refund_total, 0)
                - coalesce(returned.restocked_cost, 0))
              from public.sales_returns as ret
              left join lateral (
                select sum(item.unit_cost * item.quantity) filter (where item.restocked) as restocked_cost,
                  sum(item.tax_refund_amount) as tax_refund_total
                from public.sales_return_items as item
                where item.return_id = ret.id
              ) as returned on true
              where ret.business_id = p_business_id and ret.branch_id = p_branch_id
                and ret.created_at >= days.day
                and ret.created_at < days.day + interval '1 day'
            ), 0) as profit_total
      ) as daily on true
    ),
    'cashier_performance', (
      select coalesce(jsonb_agg(to_jsonb(performance)), '[]'::jsonb)
      from (
        select sale.cashier_id, sale.cashier_email,
          count(*) as transaction_count, sum(sale.total) as sales_total,
          sum(sale.profit) as gross_profit
        from public.sales as sale
        where sale.business_id = p_business_id and sale.branch_id = p_branch_id
          and sale.created_at >= p_start_date and sale.created_at < p_end_date
        group by sale.cashier_id, sale.cashier_email
        order by sales_total desc
      ) as performance
    ),
    'top_products', (
      select coalesce(jsonb_agg(to_jsonb(top_product)), '[]'::jsonb)
      from (
        select item.product_name,
          sum(item.quantity - coalesce(returned.quantity, 0)) as quantity_sold,
          sum(item.line_total) as gross_sales
        from public.sale_items as item
        join public.sales as sale on sale.id = item.sale_id
          and sale.business_id = item.business_id
        left join lateral (
          select sum(return_item.quantity) as quantity
          from public.sales_return_items as return_item
          where return_item.sale_item_id = item.id
        ) as returned on true
        where sale.business_id = p_business_id and sale.branch_id = p_branch_id
          and sale.created_at >= p_start_date and sale.created_at < p_end_date
        group by item.product_name
        order by quantity_sold desc
        limit 10
      ) as top_product
    ),
    'expense_categories', (
      select coalesce(jsonb_agg(to_jsonb(category_total)), '[]'::jsonb)
      from (
        select coalesce(category.name, 'Tanpa kategori') as category,
          sum(expense.amount) as total
        from public.expenses as expense
        left join public.expense_categories as category
          on category.id = expense.category_id and category.business_id = expense.business_id
        where expense.business_id = p_business_id and expense.branch_id = p_branch_id
          and expense.expense_date >= p_start_date and expense.expense_date < p_end_date
        group by category.name
        order by total desc
      ) as category_total
    )
  ) into v_result;
  return v_result;
end;
$function$;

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
begin
  if not public.pos_has_permission(p_business_id, 'manage_inventory') then
    raise exception 'You are not allowed to manage stock for this business';
  end if;
  if p_quantity is null or p_quantity < 0
    or p_movement_type not in ('in', 'out', 'adjustment')
    or char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'Invalid stock movement details';
  end if;
  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id and is_active
  ) then
    raise exception 'The selected branch is unavailable';
  end if;
  perform 1 from public.products
  where id = p_product_id and business_id = p_business_id and is_active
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
    and branch_id = p_branch_id and product_id = p_product_id;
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

create or replace function public.pos_update_store_settings(
  p_business_id uuid,
  p_store_name text,
  p_address text,
  p_phone text,
  p_currency text,
  p_tax_rate numeric,
  p_discount_enabled boolean,
  p_receipt_width integer,
  p_receipt_footer text,
  p_logo_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not public.pos_has_permission(p_business_id, 'manage_settings') then
    raise exception 'You are not allowed to update store settings';
  end if;
  if char_length(btrim(coalesce(p_store_name, ''))) not between 2 and 120
    or char_length(coalesce(p_address, '')) > 300
    or char_length(coalesce(p_phone, '')) > 40
    or p_currency not in ('IDR', 'USD', 'SGD', 'MYR', 'EUR')
    or p_tax_rate is null or p_tax_rate < 0 or p_tax_rate > 100
    or p_discount_enabled is null
    or p_receipt_width not in (58, 80)
    or char_length(coalesce(p_receipt_footer, '')) > 300 then
    raise exception 'Invalid store settings';
  end if;
  if p_logo_path is not null
    and p_logo_path not like p_business_id::text || '/settings/%' then
    raise exception 'The logo path does not belong to this business';
  end if;
  update public.businesses
  set name = btrim(p_store_name)
  where id = p_business_id;
  if not found then
    raise exception 'The selected business is unavailable';
  end if;
  insert into public.pos_settings (
    business_id, store_name, logo_path, address, phone, currency,
    tax_rate, discount_enabled, receipt_width, receipt_footer
  )
  values (
    p_business_id, btrim(p_store_name), p_logo_path, btrim(coalesce(p_address, '')),
    btrim(coalesce(p_phone, '')), p_currency, p_tax_rate, p_discount_enabled,
    p_receipt_width, btrim(coalesce(p_receipt_footer, ''))
  )
  on conflict (business_id) do update set
    store_name = excluded.store_name,
    logo_path = coalesce(excluded.logo_path, public.pos_settings.logo_path),
    address = excluded.address,
    phone = excluded.phone,
    currency = excluded.currency,
    tax_rate = excluded.tax_rate,
    discount_enabled = excluded.discount_enabled,
    receipt_width = excluded.receipt_width,
    receipt_footer = excluded.receipt_footer,
    updated_at = now();
  insert into public.business_audit_logs (
    business_id, actor_id, action, entity, entity_id, details
  )
  values (
    p_business_id, (select auth.uid()), 'update', 'business_profile',
    p_business_id::text, jsonb_build_object('name', btrim(p_store_name))
  );
  return jsonb_build_object('saved', true);
end;
$function$;

revoke all on function public.pos_list_employees(uuid) from public;
revoke all on function public.pos_manage_employee(uuid, text, text, boolean, jsonb) from public;
revoke all on function public.pos_open_shift(uuid, uuid, numeric, text) from public;
revoke all on function public.pos_shift_cash(uuid, uuid, text, numeric, text) from public;
revoke all on function public.pos_close_shift(uuid, uuid, numeric, text) from public;
revoke all on function public.pos_record_expense(uuid, uuid, uuid, uuid, numeric, text, date, text, text) from public;
revoke all on function public.pos_record_purchase(uuid, uuid, uuid, uuid, jsonb, numeric, text, text) from public;
revoke all on function public.pos_record_purchase_payment(uuid, uuid, uuid, numeric, text, text) from public;
revoke all on function public.pos_return_sale(uuid, uuid, jsonb, text, text, boolean) from public;
revoke all on function public.pos_return_purchase(uuid, uuid, jsonb, text, text) from public;
revoke all on function public.pos_shift_snapshot(uuid, uuid) from public;
revoke all on function public.pos_financial_report(uuid, uuid, date, date) from public;
revoke all on function public.pos_update_store_settings(uuid, text, text, text, text, numeric, boolean, integer, text, text) from public;
revoke all on function public.pos_assign_sale_shift() from public;
revoke all on function public.pos_guard_stock_movement() from public;
grant execute on function public.pos_list_employees(uuid) to authenticated;
grant execute on function public.pos_manage_employee(uuid, text, text, boolean, jsonb) to authenticated;
grant execute on function public.pos_open_shift(uuid, uuid, numeric, text) to authenticated;
grant execute on function public.pos_shift_cash(uuid, uuid, text, numeric, text) to authenticated;
grant execute on function public.pos_close_shift(uuid, uuid, numeric, text) to authenticated;
grant execute on function public.pos_record_expense(uuid, uuid, uuid, uuid, numeric, text, date, text, text) to authenticated;
grant execute on function public.pos_record_purchase(uuid, uuid, uuid, uuid, jsonb, numeric, text, text) to authenticated;
grant execute on function public.pos_record_purchase_payment(uuid, uuid, uuid, numeric, text, text) to authenticated;
grant execute on function public.pos_return_sale(uuid, uuid, jsonb, text, text, boolean) to authenticated;
grant execute on function public.pos_return_purchase(uuid, uuid, jsonb, text, text) to authenticated;
grant execute on function public.pos_shift_snapshot(uuid, uuid) to authenticated;
grant execute on function public.pos_financial_report(uuid, uuid, date, date) to authenticated;
grant execute on function public.pos_update_store_settings(uuid, text, text, text, text, numeric, boolean, integer, text, text) to authenticated;

commit;
