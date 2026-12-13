-- Migration 002: Foreign key covering indexes
create index idx_audit_logs_actor on public.audit_logs (actor_id);
create index idx_halaqoh_created_by on public.halaqoh (created_by);
create index idx_halaqoh_sessions_opened_by on public.halaqoh_sessions (opened_by);
create index idx_halaqoh_sessions_closed_by on public.halaqoh_sessions (closed_by);
create index idx_member_enrollments_created_by on public.member_enrollments (created_by);
create index idx_members_created_by on public.members (created_by);
create index idx_muhaffidz_assignments_assigned_by on public.muhaffidz_assignments (assigned_by);
create index idx_setoran_created_by on public.setoran (created_by);
create index idx_setoran_muhaffidz_id on public.setoran (muhaffidz_id);
