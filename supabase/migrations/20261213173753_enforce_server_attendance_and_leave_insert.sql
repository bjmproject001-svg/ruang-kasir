create or replace function public.pos_guard_attendance_insert()
returns trigger language plpgsql set search_path = ''
as $function$
begin
  if new.user_id <> auth.uid()
     or new.photo_path is null
     or new.photo_path not like new.business_id::text || '/' || auth.uid()::text || '/%'
     or new.latitude is null or new.longitude is null then
    raise exception 'Attendance requires your own selfie and GPS coordinates';
  end if;
  new.attendance_date := (now() at time zone 'Asia/Jakarta')::date;
  new.check_in_at := now();
  new.check_out_at := null;
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$function$;
drop trigger if exists attendance_records_guard_insert on public.attendance_records;
create trigger attendance_records_guard_insert before insert on public.attendance_records
for each row execute function public.pos_guard_attendance_insert();

drop policy if exists leave_requests_insert on public.leave_requests;
create policy leave_requests_insert on public.leave_requests for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.pos_can_access_business(business_id)
  and status = 'pending'
  and reviewed_by is null
  and reviewed_at is null
  and review_note = ''
);