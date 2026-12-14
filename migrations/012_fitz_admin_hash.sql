-- Give the public demo tenant its own admin hash (no platform EDIT_CODE bypass).
-- Demo admin code (intentionally public for /t/fitz): fitz-demo-admin
update restaurants
set admin_code_hash = 'scrypt$16384$8$1$375b1f006aeb4dccf759c0882e3b3ff4$b2507afee63357bbed2477e861427167d1f7f992a2d5f43415b04559861e2ecf'
where lower(slug) = 'fitz'
  and (admin_code_hash is null or admin_code_hash = '');
