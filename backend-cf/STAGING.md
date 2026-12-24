# Cloudflare billing staging

This configuration targets `brewstock-billing-staging`. The Hyperdrive ID is a placeholder and the public Workers routes are disabled. Supply only an isolated staging binding when hosting this Worker. Keep the production database credentials and bindings out of this directory.

## Local staging

1. Start a disposable PostgreSQL service on `127.0.0.1:55571` with the test user `brewstock_test`. Copy the Worker source, project configuration and lockfile into a clean scratch directory. Exclude all previous environment files, package directories and fixtures.
2. From the repository root, run `python backend-cf/tests/bootstrap_staging.py <scratch>` using the existing backend test environment. The helper checks the staging configuration, requires an empty dedicated database, verifies loopback-only listening, applies the billing migration and seeds synthetic accounts.
3. From the scratch directory set `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` to `postgresql://brewstock_test:local-test-only@127.0.0.1:55571/brewstock_worker_staging` and run `uv run --locked pywrangler dev --ip 127.0.0.1 --port 55635`. The password above is a placeholder for a disposable trust-authenticated test service.
4. Run `python backend-cf/tests/staging_smoke.py <scratch>` from the repository root in the backend test environment. Each complete run consumes fixture tokens and creates test orders. Start with an empty test database for a repeat.

## Hosted staging

Set up a separate throwaway Postgres database and Hyperdrive configuration. Replace the placeholder in a staging-only config. Bind a staging JWT secret and a private staging hostname or route. Configure the staging frontend origin and Brevo sender. For mock email delivery, bind a staging-only service as `STAGING_MAIL`. The service must accept a private POST to `/messages` containing the synthetic message. Keep it inaccessible through public Worker routes.

Local tests do not measure hosted Worker CPU limits, prove delivery through Brevo, or establish connectivity to a physical card terminal. Verify each on staging before a production cutover. Apply the production migration and bootstrap a verified owner separately using [MIGRATIONS.md](../MIGRATIONS.md).

## Customer registration with Brevo

In the Cloudflare dashboard, add `EMAIL_API_KEY` as a Worker secret with a Brevo API key and set `EMAIL_FROM` to the sender email verified in Brevo. Use the HTTPS Vercel origin for `FRONTEND_URL`.

Add and verify the sender in Brevo before testing. Brevo may temporarily substitute an `@brevosend.com` address for a sender without an authenticated domain. Verify actual delivery to a controlled mailbox before opening production signup. [Brevo sender guidance](https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication)

The Register form sends a browser link. A workspace and its first owner are created in one transaction only after the recipient opens that link and submits the setup form. Use a separate staging database for that check.
