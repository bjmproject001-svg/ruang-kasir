-- =====================================================
-- RUANG KASIR
-- Runtime fixes: inventory, checkout, dashboard
-- =====================================================

begin;

-- 1. Compatibility columns
alter table public.stock_movements
  add column if not exists reference_id uuid;

alter table public.sales
  add column if not exists amount_paid bigint
  generated always as (paid_amount) stored;

alter table public.sale_items
  add column if not exists created_at timestamptz
  default now();

-- 2. Payment methods
alter table public.sales
  drop constraint if exists sales_payment_method_check;

alter table public.sales
  add constraint sales_payment_method_check
  check (
    payment_method in (
      'cash',
      'transfer',
      'debit',
      'credit',
      'qris',
      'other'
    )
  );

-- 3. Inventory ledger synchronization
create or replace function public.rk_sync_inventory_ledger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() = 1 then

    if tg_table_name = 'stock_movements' then
      insert into public.inventory_movements (
        id, business_id, branch_id, product_id,
        movement_type, quantity_delta, note,
        created_by, created_at
      )
      values (
        new.id, new.business_id, new.branch_id,
        new.product_id, new.movement_type,
        new.quantity_delta, new.reason,
        coalesce(new.changed_by, (select auth.uid())),
        new.created_at
      )
      on conflict (id) do nothing;

    else
      insert into public.stock_movements (
        id, business_id, branch_id, product_id,
        movement_type, quantity_delta, reason,
        changed_by, created_at
      )
      values (
        new.id, new.business_id, new.branch_id,
        new.product_id, new.movement_type,
        new.quantity_delta, coalesce(new.note, ''),
        new.created_by, new.created_at
      )
      on conflict (id) do nothing;
    end if;

    insert into public.product_inventory (
      business_id, branch_id, product_id,
      quantity, updated_at
    )
    values (
      new.business_id, new.branch_id,
      new.product_id, new.quantity_delta, now()
    )
    on conflict (business_id, branch_id, product_id)
    do update set
      quantity = public.product_inventory.quantity
                 + excluded.quantity,
      updated_at = now();

  end if;

  return new;
end;
$$;

-- 4. Checkout idempotency table
create table if not exists public.pos_checkout_requests (
  business_id uuid not null,
  request_id uuid not null,
  sale_id uuid,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (business_id, request_id)
);

alter table public.pos_checkout_requests enable row level security;

drop policy if exists pos_checkout_requests_read
on public.pos_checkout_requests;

create policy pos_checkout_requests_read
on public.pos_checkout_requests
for select to authenticated
using (public.pos_can_access_business(business_id));

grant select on public.pos_checkout_requests to authenticated;

-- 5. Ensure product inventory table exists
create table if not exists public.product_inventory (
  business_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  quantity numeric(14,3) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (business_id, branch_id, product_id)
);

-- 6. Ensure stock movement reference index
create index if not exists stock_movements_reference_idx
on public.stock_movements(reference_id);

commit;
