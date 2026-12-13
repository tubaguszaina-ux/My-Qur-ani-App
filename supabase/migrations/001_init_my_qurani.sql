-- Migration 001: MY QUR'ANI PostgreSQL Schema + RLS Policies (applied to Supabase)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
  full_name text not null check (length(trim(full_name)) >= 1),
  role text not null check (role in ('KETUA_QURANI', 'MUHAFFIDZ')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE')),
  must_change_password boolean not null default false,
  theme_preference text not null default 'LIGHT',
  last_login timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function private.protect_profile_sensitive_cols()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') then
    if new.role is distinct from old.role or new.status is distinct from old.status or new.username is distinct from old.username then
      raise exception 'Forbidden: cannot modify protected profile fields';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_profiles_protect
before update on public.profiles
for each row execute function private.protect_profile_sensitive_cols();

create table public.halaqoh (
  id uuid primary key default gen_random_uuid(),
  halaqoh_code text not null unique,
  halaqoh_name text not null check (length(trim(halaqoh_name)) >= 1),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.muhaffidz_assignments (
  id uuid primary key default gen_random_uuid(),
  halaqoh_id uuid not null references public.halaqoh(id) on delete cascade,
  muhaffidz_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null default current_date,
  end_date date,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'ENDED')),
  assigned_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create unique index uq_muhaffidz_active_assignment
  on public.muhaffidz_assignments (halaqoh_id, muhaffidz_id)
  where status = 'ACTIVE' and end_date is null;

create index idx_muhaffidz_assignments_muhaffidz
  on public.muhaffidz_assignments (muhaffidz_id, status);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  member_code text not null unique,
  full_name text not null check (length(trim(full_name)) >= 1),
  gender text not null check (gender in ('L', 'P')),
  phone text,
  join_date date not null default current_date,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'ARCHIVED')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.member_enrollments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  halaqoh_id uuid not null references public.halaqoh(id) on delete cascade,
  start_date date not null default current_date,
  end_date date,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'ENDED')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create unique index uq_member_active_enrollment
  on public.member_enrollments (member_id)
  where status = 'ACTIVE' and end_date is null;

create index idx_member_enrollments_halaqoh
  on public.member_enrollments (halaqoh_id, status);

create table public.halaqoh_sessions (
  id uuid primary key default gen_random_uuid(),
  halaqoh_id uuid not null references public.halaqoh(id) on delete cascade,
  session_date date not null default current_date,
  session_type text not null check (session_type in ('PAGI', 'SIANG', 'MALAM')),
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED', 'CANCELLED')),
  opened_by uuid references public.profiles(id),
  opened_at timestamptz not null default now(),
  closed_by uuid references public.profiles(id),
  closed_at timestamptz,
  is_late_entry boolean not null default false,
  entry_reason text,
  created_at timestamptz not null default now()
);

create unique index uq_open_session_slot
  on public.halaqoh_sessions (halaqoh_id, session_date, session_type)
  where status = 'OPEN';

create index idx_halaqoh_sessions_halaqoh_created
  on public.halaqoh_sessions (halaqoh_id, created_at desc);

create table public.setoran (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.halaqoh_sessions(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  halaqoh_id uuid not null references public.halaqoh(id) on delete restrict,
  muhaffidz_id uuid not null references public.profiles(id) on delete restrict,
  submission_type text not null check (submission_type in ('ZIYADAH', 'MURAJAAH', 'TASMI')),
  juz smallint not null check (juz between 1 and 30),
  surah_names text not null check (length(trim(surah_names)) >= 1),
  page_start smallint not null check (page_start between 1 and 604),
  page_end smallint not null check (page_end between page_start and 604),
  fluency text not null check (fluency in ('LANCAR', 'AGAK_LANCAR', 'TIDAK_LANCAR')),
  score smallint not null check (score in (0, 50, 100)),
  evaluation_note text,
  status text not null default 'VALID' check (status in ('VALID', 'VOID')),
  void_reason text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_setoran_halaqoh_created on public.setoran (halaqoh_id, created_at desc);
create index idx_setoran_member_created on public.setoran (member_id, created_at desc);
create index idx_setoran_session on public.setoran (session_id);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action_type text not null,
  entity_type text not null,
  entity_id uuid,
  old_data jsonb,
  new_data jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create index idx_audit_logs_created on public.audit_logs (created_at desc);
