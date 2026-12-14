-- Remove any publicly known Fitz admin hash. Admin for demo Fitz is
-- bootstrapped at runtime from the EDIT_CODE app secret when set.
update restaurants
set admin_code_hash = null
where lower(slug) = 'fitz';
