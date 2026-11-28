-- Personal login codes (hashed). Admin still uses env EDIT_CODE.
alter table people
  add column if not exists login_code_hash text;

create unique index if not exists people_login_code_hash_uidx
  on people (login_code_hash)
  where login_code_hash is not null;
