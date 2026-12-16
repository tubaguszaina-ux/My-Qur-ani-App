-- Migration 003: Tingkatan Santri (Lanjutan, Menengah, Dasar) & Presensi Sesi Halaqoh

-- 1. Tambah kolom tingkatan pada tabel members
alter table public.members
  add column if not exists level text not null default 'Dasar'
  check (level in ('Lanjutan', 'Menengah', 'Dasar'));

-- Perbarui RPC register_member_in_halaqoh agar mendukung p_level
create or replace function public.register_member_in_halaqoh(
  p_halaqoh_id uuid,
  p_full_name text,
  p_gender text,
  p_phone text default null,
  p_member_code text default null,
  p_level text default 'Dasar'
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text;
  v_level text;
  v_member_id uuid;
  v_enrollment_id uuid;
begin
  if v_uid is null or not (select private.has_halaqoh_access(p_halaqoh_id)) then
    raise exception 'Akses ke halaqoh tidak diizinkan';
  end if;

  v_level := coalesce(nullif(trim(p_level), ''), 'Dasar');
  if v_level not in ('Lanjutan', 'Menengah', 'Dasar') then
    raise exception 'Tingkatan santri tidak valid';
  end if;

  v_code := coalesce(nullif(upper(trim(p_member_code)), ''), 'SNT-' || to_char(clock_timestamp(), 'YYMMDDHH24MISSMS'));

  insert into public.members (member_code, full_name, gender, phone, level, created_by)
  values (v_code, trim(p_full_name), p_gender, nullif(trim(p_phone), ''), v_level, v_uid)
  returning id into v_member_id;

  insert into public.member_enrollments (member_id, halaqoh_id, created_by)
  values (v_member_id, p_halaqoh_id, v_uid)
  returning id into v_enrollment_id;

  insert into public.audit_logs (actor_id, action_type, entity_type, entity_id, new_data, reason)
  values (v_uid, 'CREATE_MEMBER', 'MEMBER', v_member_id, jsonb_build_object('member_code', v_code, 'full_name', trim(p_full_name), 'level', v_level, 'halaqoh_id', p_halaqoh_id), 'Member enrolled');

  return jsonb_build_object('member_id', v_member_id, 'enrollment_id', v_enrollment_id, 'member_code', v_code, 'level', v_level);
end;
$$;

grant execute on function public.register_member_in_halaqoh(uuid, text, text, text, text, text) to authenticated;

-- 2. Tabel Presensi Santri per Sesi Halaqoh (Pagi, Siang, Malam)
create table if not exists public.session_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.halaqoh_sessions(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  halaqoh_id uuid not null references public.halaqoh(id) on delete cascade,
  status text not null check (status in ('HADIR', 'IZIN', 'SAKIT', 'ALPHA')),
  note text,
  recorded_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, member_id)
);

create index if not exists idx_session_attendance_session on public.session_attendance (session_id);
create index if not exists idx_session_attendance_member on public.session_attendance (member_id);
create index if not exists idx_session_attendance_halaqoh on public.session_attendance (halaqoh_id, created_at desc);
create index if not exists idx_session_attendance_recorded_by on public.session_attendance (recorded_by);

grant select, insert, update on public.session_attendance to authenticated;
alter table public.session_attendance enable row level security;

create policy attendance_select on public.session_attendance
  for select to authenticated
  using ((select private.has_halaqoh_access(halaqoh_id)));

create policy attendance_insert on public.session_attendance
  for insert to authenticated
  with check ((select private.has_halaqoh_access(halaqoh_id)));

create policy attendance_update on public.session_attendance
  for update to authenticated
  using ((select private.has_halaqoh_access(halaqoh_id)))
  with check ((select private.has_halaqoh_access(halaqoh_id)));
