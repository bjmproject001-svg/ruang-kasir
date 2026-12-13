create or replace function public.pos_my_permissions(p_business_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $function$
  select coalesce(jsonb_object_agg(permission.name,
    case when permission.name = 'attendance_self' then true
         else public.pos_has_permission(p_business_id, permission.name) end), '{}'::jsonb)
  from unnest(array[
    'manage_products','manage_inventory','checkout','view_transactions',
    'manage_shifts','view_all_shifts','manage_expenses','manage_purchases',
    'process_returns','view_reports','manage_settings','view_audit_logs',
    'manage_employees','attendance_self','manage_attendance'
  ]) as permission(name)
  where public.pos_can_access_business(p_business_id);
$function$;

create or replace function public.pos_attendance_employee_directory(p_business_id uuid)
returns table(user_id uuid, email text)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if auth.uid() is null or not public.pos_has_permission(p_business_id, 'manage_attendance') then
    raise exception 'Not allowed to view attendance employee directory';
  end if;
  return query
    select bm.user_id, coalesce(au.email, '')
    from public.business_members bm
    left join auth.users au on au.id = bm.user_id
    where bm.business_id = p_business_id and bm.status = 'active'
    order by lower(coalesce(au.email, ''));
end;
$function$;
revoke all on function public.pos_attendance_employee_directory(uuid) from public;
grant execute on function public.pos_attendance_employee_directory(uuid) to authenticated;

create or replace function public.pos_guard_attendance_update()
returns trigger language plpgsql set search_path = ''
as $function$
begin
  if public.pos_has_permission(old.business_id, 'manage_attendance') then
    new.updated_at := now();
    return new;
  end if;
  if old.user_id <> auth.uid()
     or old.check_out_at is not null
     or new.id is distinct from old.id
     or new.business_id is distinct from old.business_id
     or new.branch_id is distinct from old.branch_id
     or new.user_id is distinct from old.user_id
     or new.attendance_date is distinct from old.attendance_date
     or new.check_in_at is distinct from old.check_in_at
     or new.note is distinct from old.note
     or new.photo_path is distinct from old.photo_path
     or new.latitude is distinct from old.latitude
     or new.longitude is distinct from old.longitude
     or new.created_at is distinct from old.created_at
     or new.check_out_at is null then
    raise exception 'Employees may only check out their own open attendance record';
  end if;
  new.check_out_at := now();
  new.updated_at := now();
  return new;
end;
$function$;
drop trigger if exists attendance_records_guard_update on public.attendance_records;
create trigger attendance_records_guard_update before update on public.attendance_records
for each row execute function public.pos_guard_attendance_update();

create or replace function public.pos_guard_leave_update()
returns trigger language plpgsql set search_path = ''
as $function$
begin
  if public.pos_has_permission(old.business_id, 'manage_attendance') then
    if old.status <> 'pending' or new.status not in ('approved','rejected')
       or new.id is distinct from old.id
       or new.business_id is distinct from old.business_id
       or new.user_id is distinct from old.user_id
       or new.start_date is distinct from old.start_date
       or new.end_date is distinct from old.end_date
       or new.reason is distinct from old.reason
       or new.created_at is distinct from old.created_at
       or new.reviewed_by is distinct from auth.uid()
       or new.reviewed_at is null then
      raise exception 'Managers may only review pending leave requests';
    end if;
    new.updated_at := now();
    return new;
  end if;
  if old.user_id <> auth.uid()
     or old.status <> 'pending'
     or new.status <> 'cancelled'
     or new.id is distinct from old.id
     or new.business_id is distinct from old.business_id
     or new.user_id is distinct from old.user_id
     or new.start_date is distinct from old.start_date
     or new.end_date is distinct from old.end_date
     or new.reason is distinct from old.reason
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.review_note is distinct from old.review_note
     or new.created_at is distinct from old.created_at then
    raise exception 'Employees may only cancel their own pending leave requests';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
drop trigger if exists leave_requests_guard_update on public.leave_requests;
create trigger leave_requests_guard_update before update on public.leave_requests
for each row execute function public.pos_guard_leave_update();

drop policy if exists attendance_photos_delete on storage.objects;
create policy attendance_photos_delete on storage.objects for delete to authenticated using (
  bucket_id = 'ruang-kasir-attendance'
  and (storage.foldername(name))[2] = (select auth.uid())::text
);