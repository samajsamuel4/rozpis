-- Salted scrypt hashes are unique per salt; same code must not be blocked by
-- a unique index. Uniqueness of the plaintext code is enforced in app code.
drop index if exists people_login_code_hash_uidx;
