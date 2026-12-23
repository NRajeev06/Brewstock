# Google sign-in setup

1. Back up the target database. Apply `001_billing_auth.sql`, followed by `002_google_accounts.sql`. The second migration adds an RLS-enabled table for the Google account links. Keep production migrations operator-run. To roll this optional feature back, remove the Google settings and then apply `002_google_accounts.rollback.sql`.
2. In Google Cloud, configure the Google Auth Platform consent screen and create a **Web application** OAuth client. Register `https://brewstock-ivory.vercel.app/google-sign-in` as an authorized redirect URI for production. For a staging hostname, use a staging OAuth client and its exact frontend callback URI. Add the Google accounts allowed to test if your OAuth app is still in Testing.
3. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the Cloudflare production secrets file. Keep `FRONTEND_URL` set to your actual Vercel origin. Both Google settings must be present for the app to display the buttons.
4. Deploy the Worker and paired Vercel frontend. Sign in once using the **Link Google account** flow and your current verified BrewStock password. On future visits choose **Continue with Google**. An unlinked Google identity cannot sign in or create a BrewStock account.

The app uses the Google authorization-code flow with state and PKCE. The Worker exchanges the code with Google and reads the profile from Google’s UserInfo endpoint. The first link requires a verified Google email that matches an active, verified BrewStock account, plus the current BrewStock password. Later sign-ins use the linked Google subject and still enforce account status and roles.

[Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)
