revoke all on function public.pos_attendance_employee_directory(uuid) from public, anon;
grant execute on function public.pos_attendance_employee_directory(uuid) to authenticated;
create index if not exists attendance_records_branch_fk_idx on public.attendance_records(branch_id);
create index if not exists attendance_records_user_fk_idx on public.attendance_records(user_id);