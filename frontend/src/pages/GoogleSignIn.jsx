import { useEffect, useState } from "react";
import { apiError, finishGoogleSignIn, getGoogleSignInConfig } from "../api";
import { Button, Field, Input, Panel } from "../components/UI";

const flowKey = "brewstock-google-flow";
const callbackPath = "/google-sign-in";

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export function GoogleButtons({ onError }) {
  const [config, setConfig] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    getGoogleSignInConfig().then(result => {
      if (active && result.enabled && result.redirect_uri === window.location.origin + callbackPath) setConfig(result);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function start(mode) {
    setBusy(true);
    try {
      const state = random();
      const verifier = random();
      const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
      sessionStorage.setItem(flowKey, JSON.stringify({ state, verifier, mode, started: Date.now() }));
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.search = new URLSearchParams({
        client_id: config.client_id, redirect_uri: config.redirect_uri,
        response_type: "code", scope: "openid email", state,
        code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account",
      });
      window.location.assign(url);
    } catch {
      onError("Could not start Google sign-in. Try again.");
      setBusy(false);
    }
  }

  if (!config) return null;
  return <div className="account-links">
    <Button type="button" disabled={busy} onClick={() => start("login")}>Continue with Google</Button>
    <Button type="button" disabled={busy} onClick={() => start("link")}>Link Google account</Button>
  </div>;
}

function currentCallback() {
  try {
    const query = new URLSearchParams(window.location.search);
    const flow = JSON.parse(sessionStorage.getItem(flowKey));
    const code = query.get("code");
    if (query.get("error") || !code || !flow || flow.state !== query.get("state") ||
        typeof flow.started !== "number" || Date.now() - flow.started > 10 * 60_000) return null;
    return { code, ...flow };
  } catch {
    return null;
  }
}

export function GoogleCallback({ onLogin }) {
  const [callback] = useState(currentCallback);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    window.history.replaceState(null, "", callbackPath);
    // Make the authorization response single-use in the browser as well as at Google.
    sessionStorage.removeItem(flowKey);
  }, []);
  async function finish(event) {
    event.preventDefault();
    if (busy || !callback || failure) return;
    const { code, verifier, mode } = callback;
    const body = { code, verifier };
    if (mode === "link") body.password = new FormData(event.currentTarget).get("password");
    setBusy(true);
    try {
      const user = await finishGoogleSignIn(body);
      window.history.replaceState(null, "", "/");
      onLogin(user);
    } catch (error) {
      setFailure(apiError(error, "Google sign-in could not be completed."));
    } finally {
      setBusy(false);
    }
  }
  return <div className="auth-screen"><Panel className="auth-panel">
    <h1>Google sign-in</h1>
    {(!callback || failure) ? <p role="alert">{failure || "This Google sign-in request expired or was cancelled."}</p>
      : <form onSubmit={finish}>
        {callback.mode === "link" && <>
          <p>Confirm your existing BrewStock account to link Google.</p>
          <Field label="BrewStock password"><Input name="password" type="password" autoComplete="current-password" maxLength={128} required /></Field>
        </>}
        <Button type="submit" variant="primary" disabled={busy}>{busy ? "Working…" : callback.mode === "link" ? "Link and sign in" : "Finish sign-in"}</Button>
      </form>}
    <div className="account-links"><a href="/">Back to sign in</a></div>
  </Panel></div>;
}
