import { useEffect, useState } from "react";
import { Coffee, Eye, EyeOff } from "lucide-react";
import { Button, Field, IconButton, Input, Panel, Skeleton } from "../components/UI";
import { accountAction, apiError, changePassword, endSession, getTeam, inviteStaff, loginAdmin, saveTeamMember } from "../api";
import { GoogleButtons, GoogleCallback } from "./GoogleSignIn";

const routeNames = {
  "/verify-email": ["Verify email", "verify-email"],
  "/resend-verification": ["Resend verification", "resend-verification"],
  "/forgot-password": ["Forgot password", "forgot-password"],
  "/reset-password": ["Reset password", "reset-password"],
  "/accept-invite": ["Accept invite", "accept-invite"],
};

export function AuthScreen({ onLogin, initialMessage }) {
  const [mode, setMode] = useState(window.location.pathname);
  const [linkToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") || "");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(false);
  const [title, action] = routeNames[mode] || ["Sign in", "login"];
  const emailFlow = ["login", "forgot-password", "resend-verification"].includes(action);
  const newPassword = ["reset-password", "accept-invite"].includes(action);
  const tokenFlow = action === "verify-email" || newPassword;

  useEffect(() => {
    if (linkToken) window.history.replaceState(null, "", window.location.pathname);
  }, [linkToken]);

  function choose(next, event) {
    event.preventDefault();
    window.history.replaceState(null, "", next);
    setMode(next);
    setShowPassword(false);
    setMessage("");
    setError(false);
    setDone(false);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || done) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (newPassword && values.password !== values.confirmPassword) {
      setError(true);
      setMessage("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      if (action === "login") onLogin(await loginAdmin({ email: values.email, password: values.password }));
      else {
        const body = emailFlow ? { email: values.email } : { token: linkToken };
        if (newPassword) body.password = values.password;
        const result = await accountAction(action, body);
        setDone(true);
        setMessage(result.message);
      }
    } catch (failure) {
      setError(true);
      setMessage(apiError(failure, "Could not complete this account request."));
    } finally {
      setBusy(false);
    }
  }

  if (mode === "/google-sign-in") return <GoogleCallback onLogin={onLogin} />;

  return <div className="auth-screen"><Panel className="auth-panel">
    <Coffee aria-hidden="true" />
    <h1>BrewStock</h1>
    <p>{action === "login" ? "Sign in to the café workspace" : title}</p>
    {(message ?? initialMessage) && <p role={error ? "alert" : "status"}>{message ?? initialMessage}</p>}
    {tokenFlow && !linkToken && <p role="alert">Open the link from your BrewStock email.</p>}
    {!done && (!tokenFlow || linkToken) && <form key={mode} onSubmit={submit}>
      {emailFlow && <Field label="Email"><Input name="email" type="email" autoComplete="email" maxLength={254} required /></Field>}
      {(action === "login" || newPassword) && <div className="password-control">
        <Field label={newPassword ? "New password" : "Password"}>
          <Input name="password" type={showPassword ? "text" : "password"} autoComplete={newPassword ? "new-password" : "current-password"}
            maxLength={128} minLength={newPassword ? 10 : undefined} required />
        </Field>
        <IconButton type="button" label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>
          {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </IconButton>
      </div>}
      {newPassword && <Field label="Confirm password"><Input name="confirmPassword" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></Field>}
      <Button type="submit" variant="primary" className="auth-submit" disabled={busy}>{busy ? "Please wait…" : title}</Button>
    </form>}
    {action === "login" && <GoogleButtons onError={message => { setError(true); setMessage(message); }} />}
    <div className="account-links">
      {action !== "login" && <a href="/" onClick={event => choose("/", event)}>Sign in</a>}
      {action !== "forgot-password" && <a href="/forgot-password" onClick={event => choose("/forgot-password", event)}>Forgot password</a>}
      {action !== "resend-verification" && <a href="/resend-verification" onClick={event => choose("/resend-verification", event)}>Resend verification</a>}
    </div>
  </Panel></div>;
}

export function Account({ user }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (body.new_password !== body.confirm) return setError("Passwords do not match.");
    setBusy(true);
    setError("");
    try {
      const result = await changePassword(body.old_password, body.new_password);
      endSession();
      window.dispatchEvent(new CustomEvent("auth:notice", { detail: result.message }));
    } catch (failure) {
      setError(apiError(failure));
    } finally {
      setBusy(false);
    }
  }
  return <div className="page-pad page-scroll"><Panel>
    <h2>Change password</h2>
    <p>{user.email}</p>
    <form className="account-form" onSubmit={submit}>
      <Field label="Current password"><Input name="old_password" type="password" autoComplete="current-password" required /></Field>
      <Field label="New password"><Input name="new_password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></Field>
      <Field label="Confirm password"><Input name="confirm" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></Field>
      {error && <p role="alert">{error}</p>}
      <Button type="submit" variant="primary" disabled={busy}>{busy ? "Updating…" : "Change password"}</Button>
    </form>
  </Panel></div>;
}

export function Team() {
  const [team, setTeam] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  function load() {
    return getTeam().then(setTeam).catch(failure => setError(apiError(failure)));
  }
  useEffect(() => { load(); }, []);

  async function run(action, noticeOnSuccess) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await action();
      setNotice(result?.message || noticeOnSuccess);
      await load();
      return true;
    } catch (failure) {
      setError(apiError(failure));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return <div className="page-pad page-scroll">
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <Panel><h2>Invite staff</h2>
      <form className="account-form" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        if (await run(() => inviteStaff(Object.fromEntries(new FormData(form))), "Invitation queued.")) form.reset();
      }}>
        <Field label="Name"><Input name="name" maxLength={100} required /></Field>
        <Field label="Email"><Input name="email" type="email" maxLength={254} required /></Field>
        <Button type="submit" variant="primary" disabled={busy}>Send invite</Button>
      </form>
    </Panel>
    {team === null ? (error ? <Button onClick={load}>Retry</Button> : <Skeleton />) : team.map(member =>
      <Panel className="team-member" key={member.id}>
        <div><strong>{member.name}</strong><p>{member.email}</p><p>{!member.is_active ? "Inactive" : member.verified ? "Verified" : "Awaiting verification"}</p></div>
        <Field label={"Role for " + member.name}>
          <select value={member.role} disabled={busy || !member.verified || !member.is_active}
            onChange={event => run(() => saveTeamMember(member.id, { role: event.target.value }), "Role saved.")}>
            <option value="staff">Staff</option><option value="owner">Owner</option>
          </select>
        </Field>
        <Button disabled={busy} onClick={() => run(() => saveTeamMember(member.id, { is_active: !member.is_active }), "Account updated.")}>
          {member.is_active ? "Deactivate" : "Reactivate"}
        </Button>
      </Panel>)}
  </div>;
}
