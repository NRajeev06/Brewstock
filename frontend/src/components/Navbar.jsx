import { useEffect, useState, useRef } from "react";

const NAV = [
  { id: "dashboard", label: "Dashboard",      icon: "⊞" },
  { id: "orders",    label: "Orders",          icon: "🕐" },
  { id: "pos",       label: "POS Counter",     icon: "🖥️" },
  { id: "customers", label: "CRM & Loyalty",   icon: "👥" },
  { id: "tables",    label: "Tables",          icon: "🪑" },
  { id: "revenue",   label: "Revenue",         icon: "💰" },
  { id: "menu",      label: "Menu",            icon: "🍽️" },
  { id: "inventory", label: "Inventory",       icon: "📦" },
  { id: "stocklog",  label: "Stock Log",       icon: "📋" },
  { id: "suppliers", label: "Suppliers",       icon: "🏭" },
  { id: "reports",   label: "Reports",         icon: "📊" },
  { id: "settings",  label: "Settings",        icon: "⚙" },
];

export default function Navbar({ active, setActive, lowCount, pendingOrders, onLogout, settings, user }) {
  const userInitial = (user?.name || "O").trim().charAt(0).toUpperCase() || "O";
  const [time, setTime] = useState("");
  const [showMenuDropdown, setShowMenuDropdown] = useState(false);
  const navRef = useRef(null);

  useEffect(() => {
    const updateTime = () => {
      const d = new Date();
      setTime(d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const todayStr = new Date().toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric"
  });

  // Handle horizontal mouse wheel scrolling over nav bar
  const handleWheel = (e) => {
    if (navRef.current) {
      navRef.current.scrollLeft += e.deltaY;
    }
  };

  return (
    <header className="top-navbar-header" style={{
      height: 66,
      background: "var(--bg-card)",
      borderBottom: "1px solid var(--border-color)",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "0 18px",
      flexShrink: 0,
      zIndex: 100,
      gap: 12,
      boxShadow: "0 4px 20px rgba(0,0,0,0.15)",
      transition: "background-color 0.25s ease, border-color 0.25s ease"
    }}>

      {/* Brand Logo (Left) */}
      <div 
        onClick={() => setActive("dashboard")} 
        style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", userSelect: "none", flexShrink: 0 }}
        className="brand-logo-container"
      >
        <div style={{
          width: 38, height: 38, background: "var(--accent-color)", borderRadius: 11,
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 19,
          color: "#fff", boxShadow: "0 4px 14px var(--accent-glow-shadow)",
          transition: "transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)"
        }} className="brand-logo-icon">
          ☕
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ color: "var(--text-primary)", fontWeight: 800, fontSize: 15, letterSpacing: "-0.4px", lineHeight: 1.1 }}>
            {settings?.name || "BrewStock"}
          </div>
          <div className="navbar-hide-mobile" style={{ color: "var(--text-secondary)", fontSize: 10, fontWeight: 600, marginTop: 1 }}>
            Café POS
          </div>
        </div>
      </div>

      {/* Middle Centered Navigation Bar */}
      <div className="navbar-hide-mobile" style={{ flex: 1, display: "flex", justifyContent: "center", overflow: "hidden" }}>
        <nav 
          ref={navRef}
          onWheel={handleWheel}
          style={{
            display: "flex",
            alignItems: "center",
            background: "var(--bg-input)",
            border: "1px solid var(--border-color)",
            borderRadius: 14,
            padding: "3px 4px",
            gap: 2,
            overflowX: "auto",
            scrollBehavior: "smooth",
            touchAction: "pan-x",
            maxWidth: "100%",
            boxShadow: "inset 0 2px 4px rgba(0,0,0,0.1)"
          }} 
          className="middle-nav-bar"
        >
          {NAV.map(item => {
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActive(item.id)}
                className={`nav-item-btn ${isActive ? "nav-item-active" : ""}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "7px 11px",
                  borderRadius: 10,
                  border: "none",
                  fontSize: 12.5,
                  fontWeight: isActive ? 700 : 500,
                  background: isActive ? "var(--accent-color)" : "transparent",
                  color: isActive ? "#FFFFFF" : "var(--text-secondary)",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  position: "relative",
                  flexShrink: 0,
                  transition: "all 0.2s cubic-bezier(0.16, 1, 0.3, 1)"
                }}
              >
                <span style={{ fontSize: 14, display: "flex", alignItems: "center" }}>{item.icon}</span>
                <span>{item.label}</span>

                {/* Pending orders badge */}
                {item.id === "orders" && pendingOrders > 0 && (
                  <span style={{
                    background: isActive ? "#FFFFFF" : "#EF4444",
                    color: isActive ? "#EF4444" : "#FFFFFF",
                    borderRadius: 20, padding: "1px 6px", fontSize: 10, fontWeight: 800,
                    boxShadow: "0 2px 6px rgba(239, 68, 68, 0.3)"
                  }}>
                    {pendingOrders}
                  </span>
                )}

                {/* Low stock badge */}
                {item.id === "inventory" && lowCount > 0 && (
                  <span style={{
                    background: isActive ? "#FFFFFF" : "var(--accent-color)",
                    color: isActive ? "var(--accent-color)" : "#FFFFFF",
                    borderRadius: 20, padding: "1px 6px", fontSize: 10, fontWeight: 800,
                    boxShadow: "0 2px 6px var(--accent-glow-shadow)"
                  }}>
                    {lowCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Quick All-Pages Dropdown Toggle */}
      <div style={{ position: "relative" }}>
        <button
          onClick={() => setShowMenuDropdown(!showMenuDropdown)}
          style={{
            padding: "6px 10px", borderRadius: 10, border: "1px solid var(--border-color)",
            background: "var(--bg-input)", color: "var(--text-primary)", fontWeight: 700, fontSize: 12,
            display: "flex", alignItems: "center", gap: 4, cursor: "pointer", flexShrink: 0
          }}
          title="All Navigation Pages"
        >
          <span>⋮ Pages</span>
          <span style={{ fontSize: 9 }}>▼</span>
        </button>

        {showMenuDropdown && (
          <div style={{
            position: "absolute", top: 44, right: 0, width: 200,
            background: "var(--bg-card)", border: "1px solid var(--border-color)",
            borderRadius: 14, boxShadow: "var(--shadow-modal)", padding: 6, zIndex: 200,
            display: "grid", gridTemplateColumns: "1fr", gap: 2
          }}>
            {NAV.map(item => (
              <div
                key={item.id}
                onClick={() => { setActive(item.id); setShowMenuDropdown(false); }}
                style={{
                  padding: "8px 12px", borderRadius: 8, fontSize: 13, fontWeight: active === item.id ? 700 : 500,
                  display: "flex", alignItems: "center", gap: 10, cursor: "pointer",
                  background: active === item.id ? "rgba(249,115,22,0.15)" : "transparent",
                  color: active === item.id ? "var(--accent-color)" : "var(--text-primary)",
                  transition: "background 0.15s"
                }}
              >
                <span>{item.icon}</span>
                <span>{item.label}</span>
                {item.id === "orders" && pendingOrders > 0 && (
                  <span style={{ marginLeft: "auto", background: "#EF4444", color: "#fff", borderRadius: 10, padding: "1px 6px", fontSize: 10, fontWeight: 700 }}>{pendingOrders}</span>
                )}
                {item.id === "inventory" && lowCount > 0 && (
                  <span style={{ marginLeft: "auto", background: "var(--accent-color)", color: "#fff", borderRadius: 10, padding: "1px 6px", fontSize: 10, fontWeight: 700 }}>{lowCount}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right User & Actions Bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
        
        {/* Alerts */}
        <div className="navbar-hide-mobile" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {pendingOrders > 0 && (
            <div 
              onClick={() => setActive("orders")} 
              style={{
                background: "rgba(249,115,22,0.12)", border: "1px solid rgba(249,115,22,0.3)", color: "var(--accent-color)",
                padding: "4px 10px", borderRadius: 18, fontSize: 11, fontWeight: 700, cursor: "pointer",
                display: "flex", alignItems: "center", gap: 5
              }}
              className="alert-chip"
              title="Pending Orders"
            >
              <span className="pulse-dot" style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--accent-color)" }} />
              {pendingOrders} Pending
            </div>
          )}
          {lowCount > 0 && (
            <div 
              onClick={() => setActive("inventory")} 
              style={{
                background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)", color: "#EF4444",
                padding: "4px 10px", borderRadius: 18, fontSize: 11, fontWeight: 700, cursor: "pointer",
                display: "flex", alignItems: "center", gap: 5
              }}
              className="alert-chip"
              title="Low Stock Alert"
            >
              <span>⚠</span> {lowCount} Low
            </div>
          )}
        </div>

        {/* Date & Time pill */}
        <div className="navbar-hide-tablet" style={{
          fontSize: 11.5, fontWeight: 600, color: "var(--text-secondary)",
          background: "var(--bg-input)", padding: "5px 10px", borderRadius: 8,
          border: "1px solid var(--border-color)", display: "flex", alignItems: "center", gap: 6
        }}>
          <span>📅 {todayStr}</span>
          <span style={{ opacity: 0.4 }}>|</span>
          <span style={{ color: "var(--text-primary)", fontWeight: 700 }}>{time}</span>
        </div>

        {/* Owner Profile & Logout */}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div
            title={user?.name ? `${user.name} (${user.role || "owner"})` : "Owner"}
            style={{
            width: 32, height: 32, borderRadius: "50%", background: "var(--accent-color)",
            display: "flex", alignItems: "center", justifyContent: "center",
            color: "#fff", fontWeight: 700, fontSize: 13, boxShadow: "0 2px 8px var(--accent-glow-shadow)"
          }}>
            {userInitial}
          </div>
          {onLogout && (
            <button
              onClick={onLogout}
              title="Log Out"
              style={{
                background: "var(--bg-input)",
                border: "1px solid var(--border-color)",
                color: "var(--text-secondary)",
                fontSize: 14,
                cursor: "pointer",
                padding: "5px 8px",
                borderRadius: 8,
                transition: "all 0.2s ease"
              }}
              className="logout-nav-btn"
            >
              🚪
            </button>
          )}
        </div>

      </div>

    </header>
  );
}
