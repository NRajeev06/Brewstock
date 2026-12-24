import { useEffect, useState } from "react";
import { Coffee, Eye, EyeOff, LockKeyhole, UserPlus, UserRound, Users } from "lucide-react";
import { Badge, Button, EmptyState, Field, IconButton, Input, Panel, Select, Skeleton } from "../components/UI";
import { accountAction, apiError, changePassword, endSession, getTeam, inviteStaff, loginAdmin, saveTeamMember } from "../api";

import useCafeQuery from "../useCafeQuery";

const routeNames = {
  "/register": ["Register", "register"],
  "/complete-registration": ["Create workspace", "complete-registration"],
  "/verify-email": ["Verify email", "verify-email"],
  "/resend-verification": ["Send verification again", "resend-verification"],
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
  const emailFlow = ["login", "register", "forgot-password", "resend-verification"].includes(action);
  const completingRegistration = action === "complete-registration";
  const newPassword = completingRegistration || ["reset-password", "accept-invite"].includes(action);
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
        if (completingRegistration) {
          body.name = values.name;
          body.cafe_name = values.cafe_name;
        }
        const result = await accountAction(action, body);
        setDone(true);
        setMessage(result.message);
      }
    } catch (failure) {
      setError(true);
      setMessage(action === "register" && failure.response?.status === 503
        ? "Registration email is temporarily unavailable. Please try again later."
        : apiError(failure, "Could not complete this account request."));
    } finally {
      setBusy(false);
    }
  }

  return <div className="auth-screen"><Panel className="auth-panel">
    <header className="auth-heading">
      <Coffee aria-hidden="true" />
      <h1>BrewStock</h1>
      <p>{action === "login" ? "Sign in to the café workspace" : title}</p>
    </header>
    {(message ?? initialMessage) && <p className={error ? "workspace-feedback" : "workspace-muted"} role={error ? "alert" : "status"}>{message ?? initialMessage}</p>}
    {!done && action === "register" && <p className="workspace-muted">Verify your email to create your own café workspace.</p>}
    {tokenFlow && !linkToken && <p className="workspace-feedback" role="alert">Open the link from your BrewStock email.</p>}
    {!done && (!tokenFlow || linkToken) && <form key={mode} onSubmit={submit}>
      {emailFlow && <Field label="Email"><Input name="email" type="email" autoComplete="email" maxLength={254} required /></Field>}
      {completingRegistration && <>
        <Field label="Your name"><Input name="name" autoComplete="name" maxLength={100} required /></Field>
        <Field label="Workspace name"><Input name="cafe_name" autoComplete="organization" maxLength={160} required /></Field>
      </>}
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
    <div className="account-links">
      {action === "login" && <a href="/register" onClick={event => choose("/register", event)}>Register</a>}
      {action !== "login" && <a href="/" onClick={event => choose("/", event)}>Sign in</a>}
      {action !== "forgot-password" && <a href="/forgot-password" onClick={event => choose("/forgot-password", event)}>Forgot password</a>}
      {action !== "resend-verification" && <a href="/resend-verification" onClick={event => choose("/resend-verification", event)}>Send verification again</a>}
    </div>
  </Panel></div>;
}


export function Account({ user }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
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
  const passwordType = showPasswords ? "text" : "password";
  return <div className="page-pad page-scroll"><div className="workspace-settings">
    <div className="workspace-settings-columns">
      <Panel className="workspace-panel workspace-section">
        <div className="workspace-profile">
          <span className="workspace-avatar"><UserRound size={20} aria-hidden="true" /></span>
          <div>
            <div className="workspace-row-heading"><strong>{user.name}</strong><Badge>{user.role === "owner" ? "Owner" : "Staff"}</Badge></div>
            <p className="workspace-muted">{user.email}</p>
          </div>
        </div>
      </Panel>
      <Panel className="workspace-panel workspace-section">
        <h2><LockKeyhole aria-hidden="true" /> Change password</h2>
        <p className="workspace-muted">Use at least 10 characters. You’ll sign in again after changing your password.</p>
        <form className="workspace-security" onSubmit={submit}>
          <Field label="Current password"><Input name="old_password" type={passwordType} autoComplete="current-password" required /></Field>
          <Field label="New password"><Input name="new_password" type={passwordType} autoComplete="new-password" minLength={10} maxLength={128} required /></Field>
          <Field label="Confirm password"><Input name="confirm" type={passwordType} autoComplete="new-password" minLength={10} maxLength={128} required /></Field>
          <label className="workspace-check"><input type="checkbox" checked={showPasswords} onChange={event => setShowPasswords(event.target.checked)} /> Show passwords</label>
          {error && <p className="workspace-feedback" role="alert">{error}</p>}
          <div className="workspace-actions"><Button type="submit" variant="primary" disabled={busy}>{busy ? "Updating…" : "Change password"}</Button></div>
        </form>
      </Panel>
    </div>
  </div></div>;
}

export function Team() {
  const query = useCafeQuery("/team/", getTeam, { includeCafeParam: false });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  async function run(key, action, noticeOnSuccess) {
    if (busy) return false;
    setBusy(key);
    setError("");
    setNotice("");
    try {
      const result = await action();
      setNotice(result?.message || noticeOnSuccess);
      return true;
    } catch (failure) {
      setError(apiError(failure));
      return false;
    } finally {
      setBusy("");
    }
  }

  return <div className="page-pad page-scroll"><div className="workspace-settings">
    {error && <p className="workspace-feedback" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="workspace-settings-columns">
      <Panel className="workspace-panel">
        <div className="workspace-section"><h2><Users aria-hidden="true" /> Members</h2></div>
        {query.error ? <EmptyState title="Could not load team members" error><Button onClick={query.refresh}>Retry</Button></EmptyState>
          : query.loading ? <Skeleton label="Loading team members" rows={2} />
          : query.data.length === 0 ? <EmptyState title="No team members yet" />
          : <ul className="workspace-list" aria-label="Team members">{query.data.map(member =>
            <li className="workspace-row" key={member.id}>
              <div>
                <strong>{member.name}</strong>
                <p className="workspace-muted">{member.email}</p>
                <Badge tone={!member.is_active ? "neutral" : member.verified ? "positive" : "warning"}>
                  {!member.is_active ? "Inactive" : member.verified ? "Verified" : "Awaiting verification"}
                </Badge>
              </div>
              <div className="workspace-actions">
                <Field label={"Role for " + member.name}>
                  <Select value={member.role} disabled={Boolean(busy) || !member.verified || !member.is_active}
                    onChange={event => run(member.id, () => saveTeamMember(member.id, { role: event.target.value }), "Role saved.")}>
                    <option value="staff">Staff</option><option value="owner">Owner</option>
                  </Select>
                </Field>
                <Button disabled={Boolean(busy)} onClick={() => run(member.id,
                  () => saveTeamMember(member.id, { is_active: !member.is_active }), "Account updated.")}>
                  {busy === member.id ? "Updating…" : member.is_active ? "Deactivate" : "Reactivate"}
                </Button>
              </div>
            </li>)}</ul>}
      </Panel>
      <Panel className="workspace-panel workspace-section">
        <h2><UserPlus aria-hidden="true" /> Invite staff</h2>
        <form className="workspace-security" onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          if (await run("invite", () => inviteStaff(Object.fromEntries(new FormData(form))), "Invitation queued.")) {
            form.reset();
            query.refresh();
          }
        }}>
          <Field label="Name"><Input name="name" maxLength={100} required /></Field>
          <Field label="Email"><Input name="email" type="email" maxLength={254} required /></Field>
          <div className="workspace-actions"><Button type="submit" variant="primary" disabled={Boolean(busy) || query.loading}>{busy === "invite" ? "Sending…" : "Send invite"}</Button></div>
        </form>
      </Panel>
    </div>
  </div></div>;
}
