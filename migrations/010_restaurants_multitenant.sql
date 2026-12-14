-- Multi-tenant: each gastro Betrieb is a restaurant row.
create table if not exists restaurants (
  id serial primary key,
  slug text not null,
  name text not null,
  timezone text not null default 'Europe/Vienna',
  opening_hours jsonb not null default '{
    "0": null,
    "1": {"start":"16:00","end":"22:00"},
    "2": {"start":"16:00","end":"22:00"},
    "3": {"start":"16:00","end":"22:00"},
    "4": {"start":"11:00","end":"22:00"},
    "5": {"start":"11:00","end":"22:00"},
    "6": {"start":"11:00","end":"22:00"}
  }'::jsonb,
  admin_code_hash text,
  plan text not null default 'trial',
  created_at timestamptz not null default now(),
  check (char_length(trim(slug)) >= 2),
  check (char_length(trim(name)) >= 2),
  check (plan in ('trial', 'starter', 'pro'))
);

create unique index if not exists restaurants_slug_uidx
  on restaurants (lower(slug));

-- Seed legacy Fitz tenant (id will be used to backfill).
insert into restaurants (slug, name, timezone, plan)
select 'fitz', 'Restaurant Fitz', 'Europe/Vienna', 'pro'
where not exists (select 1 from restaurants where lower(slug) = 'fitz');

-- Attach tenant to existing tables
alter table people
  add column if not exists restaurant_id integer references restaurants(id) on delete cascade;

alter table shifts
  add column if not exists restaurant_id integer references restaurants(id) on delete cascade;

alter table leave_requests
  add column if not exists restaurant_id integer references restaurants(id) on delete cascade;

alter table reservations
  add column if not exists restaurant_id integer references restaurants(id) on delete cascade;

alter table shopping_items
  add column if not exists restaurant_id integer references restaurants(id) on delete cascade;

-- Backfill to Fitz
update people p
set restaurant_id = r.id
from restaurants r
where r.slug = 'fitz' and p.restaurant_id is null;

update shifts s
set restaurant_id = p.restaurant_id
from people p
where s.person_id = p.id and s.restaurant_id is null;

update leave_requests l
set restaurant_id = p.restaurant_id
from people p
where l.person_id = p.id and l.restaurant_id is null;

update reservations x
set restaurant_id = r.id
from restaurants r
where r.slug = 'fitz' and x.restaurant_id is null;

update shopping_items x
set restaurant_id = r.id
from restaurants r
where r.slug = 'fitz' and x.restaurant_id is null;

-- Prefer NOT NULL after backfill; ignore if legacy nulls remain.
alter table people alter column restaurant_id set not null;
alter table shifts alter column restaurant_id set not null;
alter table leave_requests alter column restaurant_id set not null;
alter table reservations alter column restaurant_id set not null;
alter table shopping_items alter column restaurant_id set not null;

create index if not exists people_restaurant_idx on people (restaurant_id);
create index if not exists shifts_restaurant_date_idx on shifts (restaurant_id, work_date);
create index if not exists leave_restaurant_idx on leave_requests (restaurant_id, start_date, end_date);
create index if not exists reservations_restaurant_date_idx on reservations (restaurant_id, reservation_date);
create index if not exists shopping_restaurant_idx on shopping_items (restaurant_id, category, sort_order);

-- Gastro pack tables
create table if not exists menu_costs (
  id serial primary key,
  restaurant_id integer not null references restaurants(id) on delete cascade,
  dish_name text not null,
  portion_cost numeric(10,2) not null default 0,
  sell_price numeric(10,2) not null default 0,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  check (char_length(trim(dish_name)) > 0),
  check (portion_cost >= 0),
  check (sell_price >= 0)
);

create index if not exists menu_costs_restaurant_idx on menu_costs (restaurant_id, dish_name);

create table if not exists prep_tasks (
  id serial primary key,
  restaurant_id integer not null references restaurants(id) on delete cascade,
  title text not null,
  station text not null default 'küche',
  done boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (char_length(trim(title)) > 0)
);

create index if not exists prep_tasks_restaurant_idx on prep_tasks (restaurant_id, sort_order, id);

create table if not exists inventory_items (
  id serial primary key,
  restaurant_id integer not null references restaurants(id) on delete cascade,
  label text not null,
  unit text not null default 'kg',
  quantity numeric(10,2) not null default 0,
  min_quantity numeric(10,2) not null default 0,
  updated_at timestamptz not null default now(),
  check (char_length(trim(label)) > 0),
  check (quantity >= 0),
  check (min_quantity >= 0)
);

create index if not exists inventory_items_restaurant_idx on inventory_items (restaurant_id, label);
