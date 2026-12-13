drop function if exists public.pos_attendance_employee_directory(uuid);
create function public.pos_attendance_employee_directory(p_business_id uuid)
returns table(user_id uuid, email text, display_name text)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if auth.uid() is null or not public.pos_has_permission(p_business_id, 'manage_attendance') then
    raise exception 'Not allowed to view attendance employee directory';
  end if;
  return query
    select bm.user_id,
      coalesce(au.email, ''),
      coalesce(nullif(trim(au.raw_user_meta_data ->> 'full_name'), ''),
               nullif(trim(au.raw_user_meta_data ->> 'name'), ''),
               nullif(split_part(coalesce(au.email, ''), '@', 1), ''),
               'Pegawai')
    from public.business_members bm
    left join auth.users au on au.id = bm.user_id
    where bm.business_id = p_business_id and bm.status = 'active'
    order by lower(coalesce(au.email, ''));
end;
$function$;
revoke all on function public.pos_attendance_employee_directory(uuid) from public;
grant execute on function public.pos_attendance_employee_directory(uuid) to authenticated;