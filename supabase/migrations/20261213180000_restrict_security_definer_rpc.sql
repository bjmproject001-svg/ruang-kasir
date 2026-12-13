-- Restrict SECURITY DEFINER RPCs to authenticated users.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef = true
      and p.prokind = 'f'
  loop
    execute format(
      'revoke all on function %s from public, anon',
      f.signature
    );
    execute format(
      'grant execute on function %s to authenticated',
      f.signature
    );
  end loop;
end
$$;
