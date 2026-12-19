# BrewStock billing release on Cloudflare

The live Vercel frontend currently calls the Python Worker. The billing PR changes the Render implementation in `backend/`. Keep the existing live app serving traffic until the Worker supports the same contracts and the operator has completed the Supabase migration and owner setup.

## Verified locally

A database-free Python Worker probe ran with Wrangler 4.176.0, compatibility date `2026-12-17`, and `argon2-cffi==25.1.0`. It generated an Argon2id hash at 19,456 KiB, two passes and parallelism one, verified a synthetic password, and rejected an incorrect one. The probe returned HTTP 200. Re-run this on the selected staging compatibility date and Cloudflare plan. Local success does not establish production CPU or memory headroom.

## Worker parity

| Area | Work required |
| --- | --- |
| Billing and data | Port the Decimal pricing and cash validation, immutable order charge snapshots, legacy-order handling, paid-order revenue breakdowns, inventory value and CSV exports. Copy the ORM changes without running migrations at Worker startup. |
| Routes | Add the eight workspace and account routes, five charge routes, three Team routes, order and cash quotes, inventory breakdown and revenue CSV. Replace login and payment behavior on the existing routes. Retire public registration, the old auth status endpoint and the two payment QR endpoints. Retain customer menu QR routes. |
| Database | Keep the Hyperdrive binding and synchronous pg8000. Verify request-owned connections, ordered row locks and transactional commits for password resets, token rotation, stock changes, and duplicate or concurrent payments. Use the disposable Postgres schema with the same migration and RLS. |
| Accounts | Keep Argon2id settings and stored digest formats. Port role checks, active-account and token-version checks and rotating refresh sessions. Load secrets through Worker environment bindings. Reuse only a matching, deliberately configured JWT secret. |
| Rate and body limits | For the deployed Worker use a shared atomic limiter, such as a Durable Object, because isolate-local counters can diverge. Keep limits by trusted client IP, normalized email and user ID. Apply request size and quantity limits and expose `Retry-After` through CORS. |
| Email | Use the Worker HTTPS fetch API for Resend. Bind `EMAIL_API_KEY`, `EMAIL_FROM` and `FRONTEND_URL`; use a mock mail binding in tests. Preserve explicit email-link confirmation and one-time use. |
| QR and terminals | Preserve the Worker’s PNG implementation for the public customer menu. Test card-terminal access from the staging network. An unreachable terminal must report failure without marking an order paid. |

## Release gates

1. Run the port in an isolated branch using separate staging bindings and a throwaway database. Re-run the API contract, payment, inventory, role, expiry and replay tests and add concurrent cash collection and refresh rotation checks on Hyperdrive.
2. Verify Argon2id startup and login on the staging Worker under its intended plan. Confirm CORS, verified email delivery, public QR ordering, receipts and CSV export. Run the Vercel browser checks against that staging API.
3. The operator runs and verifies the production migration and prepares a verified owner using the existing café. See [MIGRATIONS.md](MIGRATIONS.md). Confirm email delivery before removing the old sign-in path from production.
4. Coordinate production Worker and Vercel deployment. Verify the public menu and have the operator check normal sign-in. Keep both previous versions available for rollback.
