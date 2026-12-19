import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Toaster, toast } from "react-hot-toast";
import AppShell from "./components/AppShell";
import { canAccessPage } from "./accountAccess";
import { Button, EmptyState, Field, Input, Panel, Skeleton } from "./components/UI";
import Dashboard from "./pages/Dashboard";
import { Account, AuthScreen, Team } from "./pages/Accounts";
import TaxesCharges from "./pages/TaxesCharges";
import {
  apiError, getDashboard, getOrders, getSettings, getWorkspace, hasSavedSession, logout,
  restoreSession, testSwipeConnection, updateSettings,
} from "./api";

const pages = {
  dashboard: Dashboard,
  inventory: lazy(() => import("./pages/Inventory")),
  stocklog: lazy(() => import("./pages/StockLog")),
  suppliers: lazy(() => import("./pages/Suppliers")),
  reports: lazy(() => import("./pages/Reports")),
  menu: lazy(() => import("./pages/MenuManagement")),
  orders: lazy(() => import("./pages/Orders")),
  tables: lazy(() => import("./pages/Tables")),
  pos: lazy(() => import("./pages/POS")),
  revenue: lazy(() => import("./pages/Revenue")),
  customers: lazy(() => import("./pages/Customers")),
  settings: Settings,
  team: Team,
  account: Account,
};
const CustomerMenu = lazy(() => import("./pages/CustomerMenu"));
const standardSettings = { name: "BrewStock", currency_symbol: "₹", theme: "dark", nav_layout: "top" };

function Settings({ settings, onSettingsChange }) {
  const [details, setDetails] = useState(null);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    return getSettings().then(setDetails).catch(error => setFailure(apiError(error)));
  }
  useEffect(() => { load(); }, []);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setFailure("");
    try {
      const result = await updateSettings(details);
      setDetails(result);
      onSettingsChange(result);
      toast.success("Settings saved.");
    } catch (error) { setFailure(apiError(error)); }
    finally { setBusy(false); }
  }
  function field(key, value) {
    setDetails(previous => ({ ...previous, [key]: value }));
  }
  const textInput = (label, key, options = {}) => <Field label={label}>
    <Input value={details[key] ?? ""} onChange={e => field(key, options.type === "number" ? Number(e.target.value) : e.target.value)} {...options} />
  </Field>;

  return <div className="page-pad page-scroll">
    {failure && <p role="alert">{failure}</p>}
    {details === null ? (failure ? <Button onClick={load}>Retry</Button> : <Skeleton label="Loading settings" />)
      : <Panel><h2>Café details</h2>
        <form className="account-form" onSubmit={submit}>
          {textInput("Café Name", "name", { required: true })}
          {textInput("Currency Symbol", "currency_symbol", { required: true, maxLength: 6 })}
          {textInput("Business name (optional)", "business_name", { maxLength: 160 })}
          {textInput("GSTIN (optional)", "gstin", { maxLength: 15 })}
          <Field label="Theme"><select value={details.theme || settings.theme} onChange={e => field("theme", e.target.value)}>
            <option value="dark">Dark</option><option value="light">Light</option>
            <option value="emerald">Emerald</option><option value="midnight">Midnight</option>
          </select></Field>
          <Field label="Navigation layout"><select value={details.nav_layout || "top"} onChange={e => field("nav_layout", e.target.value)}>
            <option value="top">Top navigation</option><option value="sidebar">Sidebar</option>
          </select></Field>
          <h3>Card terminal</h3>
          <Field label="Terminal mode"><select value={details.swipe_terminal_type || "simulated"} onChange={e => field("swipe_terminal_type", e.target.value)}>
            <option value="simulated">Simulated</option><option value="real">Physical terminal</option>
          </select></Field>
          {details.swipe_terminal_type !== "simulated" && <>
            {textInput("Terminal IP", "swipe_terminal_ip", { required: true })}
            {textInput("Terminal port", "swipe_terminal_port", { type: "number", min: 1, max: 65535, required: true })}
            <Button type="button" disabled={busy} onClick={async () => {
              setBusy(true);
              try {
                const result = await testSwipeConnection(details);
                if (result.connected) toast.success(result.message);
                else setFailure(result.message);
              } catch (error) { setFailure(apiError(error)); }
              finally { setBusy(false); }
            }}>Test connection</Button>
          </>}
          <Button type="submit" variant="primary" disabled={busy}>Save settings</Button>
        </form>
      </Panel>}
    <TaxesCharges />
  </div>;
}

export default function App() {
  const path = window.location.pathname;
  const isCustomerMenu = path.startsWith("/menu/");
  const [shouldRestore] = useState(() => (path === "/" || path === "/login") && hasSavedSession());
  const [user, setUser] = useState(null);
  const [restoring, setRestoring] = useState(shouldRestore);
  const [restoreError, setRestoreError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [page, setPage] = useState("dashboard");
  const [counts, setCounts] = useState({ low: 0, orders: 0 });
  const [settings, setSettings] = useState(standardSettings);

  const onLogin = useCallback(account => {
    setUser(account);
    setPage(account.role === "owner" ? "dashboard" : "pos");
  }, []);

  const finishRestore = useCallback(() =>
    restoreSession().then(account => { if (account) onLogin(account); })
      .catch(error => { if (error.response?.status !== 401) setRestoreError(apiError(error)); })
      .finally(() => setRestoring(false)), [onLogin]);

  function resume() {
    setRestoreError("");
    setRestoring(true);
    finishRestore();
  }

  useEffect(() => {
    // Retire tokens saved by the previous shared-password release.
    localStorage.removeItem("admin-token");
    localStorage.removeItem("admin-user");
    const reset = () => {
      setUser(null);
      setSettings(standardSettings);
      setCounts({ low: 0, orders: 0 });
    };
    const notice = event => setAuthNotice(event.detail);
    window.addEventListener("auth:unauthorized", reset);
    window.addEventListener("auth:notice", notice);
    if (shouldRestore) finishRestore();
    return () => {
      window.removeEventListener("auth:unauthorized", reset);
      window.removeEventListener("auth:notice", notice);
    };
  }, [shouldRestore, finishRestore]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme || "dark");
  }, [settings.theme]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    getWorkspace().then(data => { if (active) setSettings(data); }).catch(() => {});
    const refresh = () => {
      if (document.hidden) return;
      getOrders("pending").then(rows => { if (active) setCounts(c => ({ ...c, orders: rows.length })); }).catch(() => {});
      if (user.role === "owner") getDashboard().then(data => {
        if (active) setCounts(c => ({ ...c, low: data.low_stock_count }));
      }).catch(() => {});
    };
    refresh();
    const timer = setInterval(refresh, 20000);
    window.addEventListener("brewstock:data-changed", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("brewstock:data-changed", refresh);
    };
  }, [user]);

  if (isCustomerMenu) return <Suspense fallback={<Skeleton label="Loading menu" />}><CustomerMenu /></Suspense>;
  if (restoring) return <Skeleton label="Restoring your session" />;
  if (restoreError && !user) return <EmptyState error title={restoreError}><Button onClick={resume}>Retry</Button>
    <Button onClick={() => setRestoreError("")}>Back to sign in</Button></EmptyState>;
  if (!user) return <AuthScreen onLogin={onLogin} initialMessage={authNotice} />;

  const currentPage = canAccessPage(user.role, page) ? page : "pos";
  const Page = pages[currentPage] || pages.pos;
  return <AppShell active={currentPage} setActive={setPage} lowCount={counts.low} pendingOrders={counts.orders}
    onLogout={() => logout().catch(error => toast.error(apiError(error)))} settings={settings} user={user}>
    <Toaster position="top-right" toastOptions={{ className: "brew-toast" }} />
    <div key={currentPage} className="page-container">
      <Suspense fallback={<Skeleton />}>
        <Page user={user} setPage={setPage} settings={settings} onSettingsChange={setSettings} />
      </Suspense>
    </div>
  </AppShell>;
}
