const NAV = [
  { id: "dashboard", label: "Dashboard",      icon: "⊞" },
  { id: "orders",    label: "Orders",          icon: "🕐" },
  { id: "pos",       label: "POS Counter",     icon: "🖥️" },
  { id: "customers", label: "CRM & Loyalty",   icon: "👥" },
  { id: "tables",    label: "Tables",          icon: "🪑" },
  { id: "revenue",   label: "Revenue",         icon: "💰" },
  { id: "menu",      label: "Menu Management", icon: "🍽️" },
  { id: "inventory", label: "Inventory",       icon: "📦" },
  { id: "stocklog",  label: "Stock Log",       icon: "📋" },
  { id: "suppliers", label: "Suppliers",       icon: "🏭" },
  { id: "reports",   label: "Reports",         icon: "📊" },
  { id: "settings",  label: "Settings",        icon: "⚙" },
];

export default function Sidebar({ active, setActive, lowCount, pendingOrders, onLogout, settings, user, onClose }) {
  const userInitial = (user?.name || "O").trim().charAt(0).toUpperCase() || "O";
  return (
    <div style={{
      width: 224, background: "var(--bg-card)", display: "flex",
      flexDirection: "column", padding: "24px 0", flexShrink: 0,
      height: "100dvh", borderRight: "1px solid var(--border-color)",
      transition: "background-color 0.25s ease, border-color 0.25s ease"
    }}>
      <div style={{ padding: "0 22px 28px", display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{
          width: 38, height: 38, background: "var(--accent-color)", borderRadius: 11,
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 19,
          color: "#fff", transition: "background-color 0.25s ease"
        }}>☕</div>
        <div style={{ flex: 1 }}>
          <div style={{ color: "var(--text-primary)", fontWeight: 800, fontSize: 15, letterSpacing: "-0.3px", transition: "color 0.25s ease" }}>{settings?.name || "BrewStock"}</div>
          <div style={{ color: "var(--text-secondary)", fontSize: 11, transition: "color 0.25s ease" }}>Café POS System</div>
        </div>
        {onClose && (
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--text-secondary)", fontSize: 18, cursor: "pointer" }}>✕</button>
        )}
      </div>

      <div style={{ flex: 1, padding: "0 12px", overflowY: "auto" }}>
        {NAV.map(item => (
          <div key={item.id} onClick={() => setActive(item.id)} style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 14px", borderRadius: 10, marginBottom: 2, cursor: "pointer",
            background: active === item.id ? "var(--bg-hover)" : "transparent",
            color: active === item.id ? "var(--text-primary)" : "var(--text-secondary)",
            fontWeight: active === item.id ? 600 : 500, fontSize: 14,
            borderLeft: active === item.id ? "3px solid var(--accent-color)" : "3px solid transparent",
            transition: "all 0.2s ease"
          }}>
            <span style={{ fontSize: 16 }}>{item.icon}</span>
            {item.label}
            {item.id === "orders" && pendingOrders > 0 && (
              <span style={{
                marginLeft: "auto", background: "#EF4444", color: "#fff",
                borderRadius: 20, padding: "1px 7px", fontSize: 11, fontWeight: 700
              }}>{pendingOrders}</span>
            )}
            {item.id === "inventory" && lowCount > 0 && (
              <span style={{
                marginLeft: "auto", background: "var(--accent-color)", color: "#fff",
                borderRadius: 20, padding: "1px 7px", fontSize: 11, fontWeight: 700,
                transition: "background-color 0.25s ease"
              }}>{lowCount}</span>
            )}
          </div>
        ))}
      </div>

      <div style={{ padding: "16px 22px 0", borderTop: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", transition: "border-color 0.25s ease" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: "50%", background: "var(--accent-color)",
            display: "flex", alignItems: "center", justifyContent: "center",
            color: "#fff", fontWeight: 700, fontSize: 13, transition: "background-color 0.25s ease"
          }}>{userInitial}</div>
          <div>
            <div style={{ color: "var(--text-primary)", fontSize: 13, fontWeight: 600, transition: "color 0.25s ease" }}>{user?.name || "Owner"}</div>
            <div style={{ color: "var(--text-secondary)", fontSize: 11, transition: "color 0.25s ease", textTransform: "capitalize" }}>{user?.role || "Owner"}</div>
          </div>
        </div>
        {onLogout && (
          <button
            onClick={onLogout}
            title="Log Out"
            style={{
              background: "none",
              border: "none",
              color: "var(--text-secondary)",
              fontSize: 16,
              cursor: "pointer",
              padding: "4px 8px",
              borderRadius: 6,
              transition: "all 0.2s"
            }}
            className="logout-sidebar-btn"
          >
            🚪
          </button>
        )}
      </div>
    </div>
  );
}