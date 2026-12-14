-- Opaque login sessions (httpOnly cookie). Raw unlock codes stay off the client.
create table if not exists auth_sessions (
  id text primary key,
  restaurant_id integer not null references restaurants(id) on delete cascade,
  role text not null check (role in ('admin', 'staff')),
  person_id integer references people(id) on delete cascade,
  person_name text,
  token_hash text not null unique,
  expires_at_ms bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists auth_sessions_restaurant_idx
  on auth_sessions (restaurant_id);

create index if not exists auth_sessions_expires_idx
  on auth_sessions (expires_at_ms);
