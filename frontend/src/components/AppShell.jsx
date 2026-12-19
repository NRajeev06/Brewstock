import { useState } from "react";
import {
  Armchair, Boxes, ChartColumn, ClipboardList, Coffee, Ellipsis, LayoutDashboard,
  LogOut, Package, ReceiptText, Settings, ShoppingCart, Truck, Users, Utensils,
} from "lucide-react";
import Modal from "./Modal";
import { canAccessPage } from "../accountAccess";
import { Badge, Button, IconButton, PageHeader } from "./UI";
import styles from "./AppShell.module.css";

const destinations = [
  { id: "dashboard", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { id: "orders", label: "Orders", short: "Orders", icon: ReceiptText },
  { id: "pos", label: "POS Counter", short: "POS", icon: ShoppingCart },
  { id: "inventory", label: "Inventory", short: "Stock", icon: Boxes },
  { id: "tables", label: "Tables", icon: Armchair },
  { id: "customers", label: "CRM & Loyalty", icon: Users },
  { id: "menu", label: "Menu Management", icon: Utensils },
  { id: "revenue", label: "Revenue", icon: ChartColumn },
  { id: "stocklog", label: "Stock Log", icon: ClipboardList },
  { id: "suppliers", label: "Suppliers", icon: Truck },
  { id: "reports", label: "Reports", icon: Package },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "team", label: "Team", icon: Users },
  { id: "account", label: "Account", icon: Settings },
];

function Navigation({ items, active, choose, counts, kind, onMore }) {
  const moreActive = !items.some(item => item.id === active);
  return (
    <nav aria-label={kind === "more" ? "All pages" : "Main navigation"} className={styles[kind]}>
      {items.map(({ id, label, short, icon: Icon }) => {
        const count = counts[id];
        const description = id === "orders" ? "pending orders" : "low-stock items";
        return (
          <button key={id} type="button" className={styles.navButton} title={label}
            aria-label={count > 0 ? `${label}, ${count} ${description}` : label}
            aria-current={active === id ? "page" : undefined} onClick={() => choose(id)}>
            <Icon aria-hidden="true" />
            <span className={styles.navLabel}>{kind === "bottom" ? short || label : label}</span>
            {count > 0 && <Badge tone={id === "orders" ? "warning" : "negative"} className={styles.count} aria-hidden="true">{count > 99 ? "99+" : count}</Badge>}
          </button>
        );
      })}
      {onMore && <button type="button" className={styles.navButton} aria-label="More pages" aria-haspopup="dialog" aria-current={moreActive ? "page" : undefined} onClick={onMore}><Ellipsis aria-hidden="true" /><span>More</span></button>}
    </nav>
  );
}

export default function AppShell({ active, setActive, lowCount, pendingOrders, onLogout, settings, user, children }) {
  const [showMore, setShowMore] = useState(false);
  const sidebar = settings?.nav_layout === "sidebar";
  const name = settings?.name || "BrewStock";
  const allowed = destinations.filter(item => canAccessPage(user?.role, item.id));
  const primary = allowed.slice(0, 4);
  const topDestinations = allowed.slice(0, 7);
  const title = destinations.find(item => item.id === active)?.label;
  const counts = { orders: pendingOrders, inventory: lowCount };
  const choose = id => {
    setActive(id);
    setShowMore(false);
  };
  const openMore = () => setShowMore(true);
  const brand = <button className={styles.brand} type="button" onClick={() => choose(user?.role === "owner" ? "dashboard" : "pos")} aria-label={`${name} home`}><Coffee aria-hidden="true" /><span>{name}</span></button>;
  return (
    <div className={styles.shell} data-layout={sidebar ? "sidebar" : "top"}>
      <a href="#main-content" className={styles.skip}>Skip to content</a>
      {sidebar ? (
        <aside className={styles.sidebar}>
          {brand}
          <Navigation items={allowed} active={active} choose={choose} counts={counts} kind="rail" />
          <footer className={styles.account}>
            <span>{user?.name || "Owner"}</span>
            <IconButton label="Log out" onClick={onLogout}><LogOut aria-hidden="true" /></IconButton>
          </footer>
        </aside>
      ) : (
        <header className={styles.topBar}>
          <div className={styles.topInner}>
            {brand}
            <Navigation items={topDestinations} active={active} choose={choose} counts={counts} kind="top" onMore={openMore} />
            <IconButton label="Log out" onClick={onLogout}><LogOut aria-hidden="true" /></IconButton>
          </div>
        </header>
      )}
      <div className={styles.workspace}>
        <PageHeader title={title} className={styles.heading}>
          {sidebar && <span className={styles.cafe}>{name}</span>}
        </PageHeader>
        <main id="main-content" tabIndex={-1} className={styles.main}>{children}</main>
      </div>
      <Navigation items={primary} active={active} choose={choose} counts={counts} kind="bottom" onMore={openMore} />
      {showMore && (
        <Modal title="More pages" variant="sheet" onClose={() => setShowMore(false)}>
          <Navigation items={allowed} active={active} choose={choose} counts={counts} kind="more" />
          <footer className={styles.moreFooter}><span>{user?.name || "Owner"}</span><Button onClick={() => { setShowMore(false); onLogout(); }}><LogOut aria-hidden="true" /> Log out</Button></footer>
        </Modal>
      )}
    </div>
  );
}
