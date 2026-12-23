BEGIN;
CREATE TABLE public.google_accounts (
    user_id integer PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    subject varchar(255) NOT NULL UNIQUE
);
ALTER TABLE public.google_accounts ENABLE ROW LEVEL SECURITY;
COMMIT;
