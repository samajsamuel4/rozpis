-- Read-only demo sessions (public Fitz showcase).
alter table auth_sessions drop constraint if exists auth_sessions_role_check;
alter table auth_sessions
  add constraint auth_sessions_role_check
  check (role in ('admin', 'staff', 'viewer'));
