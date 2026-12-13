-- Internal trigger/event-trigger functions are invoked by PostgreSQL,
-- not by application clients. Keep their execution privileges server-side.
revoke all on function public.pos_apply_sale_discount_to_profit() from public, anon, authenticated;
revoke all on function public.pos_assign_sale_shift() from public, anon, authenticated;
revoke all on function public.pos_guard_stock_movement() from public, anon, authenticated;
revoke all on function public.pos_log_activity() from public, anon, authenticated;
revoke all on function public.rk_sync_inventory_ledger() from public, anon, authenticated;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
