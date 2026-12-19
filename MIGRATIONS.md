# BrewStock billing and accounts rollout

This branch updates the Render backend in `backend/` and the Vercel frontend in `frontend/`. The currently deployed Python Worker needs a separate port before this frontend can use it. Keep the frontend and backend from the same release when switching traffic.

## 1. Prepare the database and account

1. Export and verify a backup, including the existing `users`, `cafes`, and `orders` tables. Preserve access to the previous releases and record their API URLs. Check the café ID that the owner must retain. The bootstrap script requires that explicit ID and never creates a second café.
2. Review duplicate case-insensitive email addresses with the query below. The migration aborts atomically if the unique index cannot be created. Resolve duplicates yourself before running it. Existing usernames that lack a real email must be migrated through an owner-managed account or a verified owner bootstrap.
3. Run [001_billing_auth.sql](backend/migrations/001_billing_auth.sql) with the intended Postgres role. The app needs a dedicated server-side connection with permission to operate on these RLS-protected tables. There are no policies for `anon` or `authenticated`. Use a suitably privileged server role, never the Supabase public client. The SQL adds columns and tables and enables RLS on each new table. Existing records are left as they are.
4. Configure the backend environment below and configure a verified sending domain with Resend. Set `FRONTEND_URL` to the real HTTPS Vercel origin.
5. Bootstrap or recover an owner, using the migrated database in the operator shell. Enter a strong password when prompted. Open the email verification link after the new frontend pages are available. During a coordinated cutover, use the break-glass flag only after independently verifying ownership of the address.

```sql
SELECT lower(email), count(*) FROM public.users
WHERE email IS NOT NULL GROUP BY lower(email) HAVING count(*) > 1;
```

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/001_billing_auth.sql
cd backend
python -m scripts.create_owner --cafe-id YOUR_EXISTING_CAFE_ID --email OWNER_EMAIL --name "Owner Name"
```

For break-glass recovery, append `--mark-verified`. It explicitly marks the address verified without emailing it. The script requires an interactive password and confirmation. It can replace an existing owner password in that café and invalidate their current sessions. An existing owner with a verified address keeps verification during recovery.

Existing registered accounts have no verification timestamp after migration. An account with a valid email can use **Resend verification**, confirm the link, then use **Forgot password** to set an Argon2id password. Invite or reactivate staff from **Team**. Historical orders retain the old total and have a null subtotal and no fabricated charge breakdown.

## 2. Backend and frontend deployment

Install `backend/requirements.txt`, then configure the Render start command with the actual proxy peer preserved:

```sh
uvicorn main:app --host 0.0.0.0 --port "$PORT" --no-proxy-headers
```

Use one Render process while the in-memory limiter is configured. Confirm the platform's trusted proxy CIDRs before enabling forwarded-header mode. With no verified proxy range, keep the header unset and accept peer-based limits until you can configure it accurately. Never configure a universal trusted CIDR. When using `x-forwarded-for`, the backend scans the chain from the trusted peer side. For `cf-connecting-ip`, use it only if the trusted ingress validates or supplies it.

Build and deploy the corresponding frontend with `VITE_API_URL` pointing at that Render release. Redeploy the Vite build after changing the public API URL. The frontend origin must match `CORS_ORIGINS` and `FRONTEND_URL`. Coordinate the release because the old UI uses shared-password-era endpoints and the new UI needs quote and session endpoints. Start with no active charges. Set GST to your own applicable rate and add other charges in **Settings → Taxes & Charges**. Use the GST template named `GST` to include your optional business name and GSTIN on applicable bills. Existing snapshots remain fixed.

## Environment

| Setting | Default or purpose |
| --- | --- |
| `DATABASE_URL` | Existing Supabase Postgres connection for the backend |
| `JWT_SECRET` | Required random secret at least 32 bytes. Keep it stable across instances of the same release |
| `FRONTEND_URL`, `CORS_ORIGINS` | HTTPS public app origin for email and menu QR links. CORS uses a comma-separated allowlist |
| `APP_ENV`, `EMAIL_MODE` | Set `production` and `resend` on Render |
| `EMAIL_API_KEY`, `EMAIL_FROM` | Resend API key and From address on a verified domain. Disable link tracking on transactional auth emails |
| `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS` | 20 minutes, bounded to 15–30 minutes, and 14 days maximum per refresh family |
| `VERIFY_TOKEN_HOURS`, `RESET_TOKEN_HOURS`, `INVITE_TOKEN_HOURS` | 24, 1, and 24 hours |
| `ARGON2_TIME_COST`, `ARGON2_MEMORY_KIB` | Minimum 2 passes and 19,456 KiB, parallelism 1 |
| `LOGIN_RATE_LIMIT`, `LOGIN_RATE_WINDOW` | 5 per 60 seconds per IP and normalized email |
| `LOGIN_LOCKOUT_FAILURES`, `LOGIN_LOCKOUT_BASE_SECONDS`, `LOGIN_LOCKOUT_MAX_SECONDS` | 5 failures, starting at 60 seconds, capped at 900 seconds |
| `EMAIL_RATE_LIMIT`, `EMAIL_RATE_WINDOW` | 3 requests per hour per email and IP |
| `PUBLIC_ORDER_RATE_LIMIT`, `PUBLIC_ORDER_RATE_WINDOW` | 10 per 60 seconds per IP |
| `PUBLIC_MENU_RATE_LIMIT`, `PUBLIC_MENU_RATE_WINDOW` | 60 per 60 seconds per IP, shared by menu, public charge and quote calls |
| `AUTHENTICATED_RATE_LIMIT`, `AUTHENTICATED_RATE_WINDOW` | 120 per 60 seconds per user |
| `REFRESH_RATE_LIMIT`, `REFRESH_RATE_WINDOW` | 30 per 60 seconds per IP |
| `TOKEN_RATE_LIMIT`, `TOKEN_RATE_WINDOW` | 10 token redemption attempts per 60 seconds per IP |
| `ORDER_MAX_BODY_BYTES` | 32,768 bytes for orders and quotes. Up to 50 lines and 20 units total per item |
| `CLIENT_IP_HEADER`, `TRUSTED_PROXY_CIDRS` | Empty by default. Set a supported header and verified proxy CIDRs together |

On a disposable machine only, `APP_ENV=development` plus `EMAIL_MODE=development` prints email links to the local console. Use synthetic accounts and a throwaway database in this mode. Mail delivery issues in other modes log the operation type only. Resend requires a verified sending domain. [Verify a domain in Resend](https://resend.com/docs/dashboard/domains/introduction)

## Rollback

1. Stop writes and export any new charge, tender, account, and session-related metadata you may need. The rollback SQL drops the four new tables and additional columns. The process cannot reconstruct those records afterwards.
2. Roll back the frontend and API together and restore the prior frontend API target. Review account recovery before doing so. Older builds cannot verify passwords changed to Argon2id on this release. Review the original backup and recover affected credentials using the prior release's documented procedure. Avoid restoring the entire old `users` table over newer operational data.
3. Once the app is back on the previous release, run the rollback SQL only if you need to remove the added schema. The new data otherwise can be retained for a later rollout.

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/001_billing_auth.rollback.sql
```

## Sessions and Cloudflare parity

The app sends a short-lived bearer access token from memory and keeps the rotating refresh token in tab-scoped browser storage. The backend stores only its SHA-256 digest. A stolen refresh token can still be used before detection, so keep third-party scripts minimal. Reuse revokes that session family, and changes to a password, role or account status invalidate sessions using the stored token version. When frontend and API share a site, move the refresh token to a Secure, HttpOnly, SameSite cookie, with CSRF and origin checks for refresh and logout. Keep verification links in the URL fragment and require an explicit action to consume the token.

When adding a second Render instance or Worker isolate, replace the in-memory limiter with a shared atomic implementation. A Cloudflare port needs the new models and RLS migration, per-request Hyperdrive transactions including row locks, the billing and receipt data contracts, role checks and token revocation, the HTTPS Resend adapter, verified proxy IP handling, and a compatible Argon2id implementation. Measure the password hashing memory and CPU budget before cutover. Re-test the public menu and QR, payments, settings, email links, stock, and revenue.

## Local verification

Create a disposable Postgres database with the previous release's schema and synthetic rows to exercise the migration and rollback. The pytest integration fixtures use isolated in-memory databases and a mock mail adapter. The browser fixtures intercept the API at loopback.

```sh
cd backend
python -m pip install -r requirements.txt pytest
DATABASE_URL=sqlite:// python -m pytest -q
cd ../frontend
npm run build
VITE_API_URL=http://127.0.0.1:8000 npm run qa:responsive
```
