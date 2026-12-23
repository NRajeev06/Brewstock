import { lazy, Suspense, useCallback, useEffect, useState, useTransition } from "react";
import { Toaster, toast } from "react-hot-toast";
import AppShell from "./components/AppShell";
import { canAccessPage } from "./accountAccess";
import { Button, EmptyState, Skeleton } from "./components/UI";
import Dashboard from "./pages/Dashboard";
import { Account, AuthScreen, Team } from "./pages/Accounts";
import Settings from "./pages/Settings";
import {
  apiError, getDashboard, getOrders, getWorkspace, hasSavedSession, logout,
  restoreSession,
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

export default function App() {
  const path = window.location.pathname;
  const isCustomerMenu = path.startsWith("/menu/");
  const [shouldRestore] = useState(() => (path === "/" || path === "/login") && hasSavedSession());
  const [user, setUser] = useState(null);
  const [restoring, setRestoring] = useState(shouldRestore);
  const [restoreError, setRestoreError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [page, setPage] = useState("dashboard");
  const [navigating, startNavigation] = useTransition();
  const navigate = useCallback(next => startNavigation(() => setPage(next)), [startNavigation]);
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
    getWorkspace().then(data => {
      if (active) setSettings(previous => previous === standardSettings ? data : previous);
    }).catch(() => {});
    const refresh = event => {
      if (document.hidden) return;
      const changed = event?.detail;
      if (!changed || changed.includes("orders")) getOrders("pending").then(rows => { if (active) setCounts(c => ({ ...c, orders: rows.length })); }).catch(() => {});
      if (user.role === "owner" && (!changed || changed.includes("reports"))) getDashboard().then(data => {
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
  return <AppShell active={currentPage} setActive={navigate} lowCount={counts.low} pendingOrders={counts.orders}
    onLogout={() => logout().catch(error => toast.error(apiError(error)))} settings={settings} user={user}>
    <Toaster position="top-right" toastOptions={{ className: "brew-toast" }} />
    <div className="page-container" data-navigating={navigating} aria-busy={navigating || undefined}>
      <Suspense fallback={<Skeleton />}>
        <Page key={currentPage} user={user} setPage={navigate} settings={settings} onSettingsChange={setSettings} />
      </Suspense>
    </div>
  </AppShell>;
}
