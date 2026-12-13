-- Validate stock ledger writes at the database boundary.
-- The BEFORE trigger locks the inventory row so concurrent outgoing
-- movements cannot make the available quantity negative.
create or replace function public.pos_guard_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current numeric(14, 3);
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  if new.movement_type <> 'sale'
    and not (
      public.pos_has_permission(new.business_id, 'manage_inventory')
      or public.pos_has_permission(new.business_id, 'manage_purchases')
      or public.pos_has_permission(new.business_id, 'process_returns')
    ) then
    raise exception 'You are not allowed to change inventory for this business';
  end if;

  if new.quantity_delta is null or new.quantity_delta = 0 then
    raise exception 'Stock movement quantity must be non-zero';
  end if;

  if not exists (
    select 1 from public.branches
    where id = new.branch_id and business_id = new.business_id
  ) then
    raise exception 'Stock movement branch does not belong to this business';
  end if;

  if not exists (
    select 1 from public.products
    where id = new.product_id and business_id = new.business_id
  ) then
    raise exception 'Stock movement product does not belong to this business';
  end if;

  insert into public.product_inventory (
    business_id, branch_id, product_id, quantity
  )
  values (new.business_id, new.branch_id, new.product_id, 0)
  on conflict (business_id, branch_id, product_id) do nothing;

  select quantity into v_current
  from public.product_inventory
  where business_id = new.business_id
    and branch_id = new.branch_id
    and product_id = new.product_id
  for update;

  if v_current + new.quantity_delta < 0 then
    raise exception 'Stock cannot be reduced below zero. Available: %, requested: %',
      v_current, abs(new.quantity_delta);
  end if;

  return new;
end;
$$;
