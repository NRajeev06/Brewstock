-- Roll back application code first. Export the new records before dropping these tables.
BEGIN;
DROP TABLE public.refresh_sessions, public.email_tokens, public.order_charges, public.charges;
ALTER TABLE public.orders DROP COLUMN subtotal, DROP COLUMN order_type, DROP COLUMN amount_tendered,
    DROP COLUMN change_returned, DROP COLUMN bill_business_name, DROP COLUMN bill_gstin;
ALTER TABLE public.users DROP COLUMN email_verified_at, DROP COLUMN is_active,
    DROP COLUMN failed_login_count, DROP COLUMN locked_until, DROP COLUMN token_version;
DROP INDEX public.brewstock_users_email_lower_unique;
ALTER TABLE public.cafes DROP COLUMN business_name, DROP COLUMN gstin;
-- email and password_hash may predate this migration and are deliberately retained.
COMMIT;
