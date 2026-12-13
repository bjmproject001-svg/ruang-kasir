create table if not exists public.attendance_records (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 branch_id uuid not null references public.branches(id) on delete restrict, user_id uuid not null references auth.users(id) on delete cascade,
 attendance_date date not null default (now() at time zone 'Asia/Jakarta')::date, check_in_at timestamptz not null default now(),
 check_out_at timestamptz, note text not null default '', photo_path text, latitude numeric(10,7), longitude numeric(10,7),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint attendance_records_one_per_day unique (business_id,user_id,attendance_date),
 constraint attendance_records_note_length check (char_length(note)<=500),
 constraint attendance_records_latitude check (latitude is null or latitude between -90 and 90),
 constraint attendance_records_longitude check (longitude is null or longitude between -180 and 180),
 constraint attendance_records_checkout_after_checkin check (check_out_at is null or check_out_at>=check_in_at)
);
create index if not exists attendance_records_business_date_idx on public.attendance_records(business_id,attendance_date desc);
create index if not exists attendance_records_branch_date_idx on public.attendance_records(business_id,branch_id,attendance_date desc);
alter table public.attendance_records enable row level security;
drop policy if exists attendance_records_select on public.attendance_records;
create policy attendance_records_select on public.attendance_records for select to authenticated using(user_id=(select auth.uid()) or public.pos_has_permission(business_id,'manage_attendance'));
drop policy if exists attendance_records_insert on public.attendance_records;
create policy attendance_records_insert on public.attendance_records for insert to authenticated with check(
 user_id=(select auth.uid()) and public.pos_can_access_business(business_id)
 and exists(select 1 from public.branches b where b.id=branch_id and b.business_id=attendance_records.business_id and b.is_active=true)
);
drop policy if exists attendance_records_update on public.attendance_records;
create policy attendance_records_update on public.attendance_records for update to authenticated using(
 user_id=(select auth.uid()) or public.pos_has_permission(business_id,'manage_attendance')
) with check(user_id=(select auth.uid()) or public.pos_has_permission(business_id,'manage_attendance'));

create table if not exists public.leave_requests (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade, start_date date not null, end_date date not null,
 reason text not null, status text not null default 'pending' check(status in ('pending','approved','rejected','cancelled')),
 reviewed_by uuid references auth.users(id) on delete set null, reviewed_at timestamptz, review_note text not null default '',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint leave_requests_valid_dates check(end_date>=start_date),
 constraint leave_requests_reason_length check(char_length(trim(reason)) between 3 and 1000),
 constraint leave_requests_review_note_length check(char_length(review_note)<=500)
);
create index if not exists leave_requests_business_dates_idx on public.leave_requests(business_id,start_date desc);
create index if not exists leave_requests_user_dates_idx on public.leave_requests(user_id,start_date desc);
alter table public.leave_requests enable row level security;
drop policy if exists leave_requests_select on public.leave_requests;
create policy leave_requests_select on public.leave_requests for select to authenticated using(user_id=(select auth.uid()) or public.pos_has_permission(business_id,'manage_attendance'));
drop policy if exists leave_requests_insert on public.leave_requests;
create policy leave_requests_insert on public.leave_requests for insert to authenticated with check(user_id=(select auth.uid()) and public.pos_can_access_business(business_id) and status='pending' and reviewed_by is null);
drop policy if exists leave_requests_update on public.leave_requests;
create policy leave_requests_update on public.leave_requests for update to authenticated using((user_id=(select auth.uid()) and status='pending') or public.pos_has_permission(business_id,'manage_attendance'))
with check((user_id=(select auth.uid()) and status in ('pending','cancelled') and reviewed_by is null) or (public.pos_has_permission(business_id,'manage_attendance') and status in ('approved','rejected')));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ruang-kasir-attendance','ruang-kasir-attendance',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists attendance_photos_insert on storage.objects;
create policy attendance_photos_insert on storage.objects for insert to authenticated with check(
 bucket_id='ruang-kasir-attendance'
 and (storage.foldername(name))[1] in(select bm.business_id::text from public.business_members bm where bm.user_id=(select auth.uid()) and bm.status='active')
 and (storage.foldername(name))[2]=(select auth.uid())::text
);
drop policy if exists attendance_photos_select on storage.objects;
create policy attendance_photos_select on storage.objects for select to authenticated using(
 bucket_id='ruang-kasir-attendance' and (
 (storage.foldername(name))[2]=(select auth.uid())::text
 or exists(select 1 from public.business_members bm where bm.business_id::text=(storage.foldername(name))[1] and bm.user_id=(select auth.uid()) and bm.status='active' and public.pos_has_permission(bm.business_id,'manage_attendance'))
 )
);
