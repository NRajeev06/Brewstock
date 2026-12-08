import { useEffect, useState } from "react";
import { getDashboard, exportCSV } from "../api";

const CAT_COLORS = {
  Beverages:   { bg: "rgba(249,115,22,0.12)",  text: "var(--accent-color)" },
  "Dry Goods": { bg: "rgba(139,92,246,0.12)",  text: "#8B5CF6" },
  Packaging:   { bg: "rgba(59,130,246,0.12)",  text: "#3B82F6" },
  Cleaning:    { bg: "rgba(16,185,129,0.12)",  text: "#10B981" },
};

export default function Dashboard({ setPage, settings }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDashboard().then(setStats).finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "#5A5E68", fontSize: 16 }}>
      Loading dashboard…
    </div>
  );

  return (
    <div style={{ padding: 32, overflowY: "auto", height: "100%", boxSizing: "border-box" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16, marginBottom: 28 }}>
        {[
          { label: "Total Items",      value: stats.total_items,         icon: "📦", color: "#3B82F6", bg: "rgba(59,130,246,0.12)" },
          { label: "Low Stock Alerts", value: stats.low_stock_count,     icon: "⚠",  color: "#F59E0B", bg: "rgba(245,158,11,0.12)" },
          { label: "Inventory Value",  value: `${settings?.currency_symbol || "₹"}${stats.total_inventory_value.toFixed(0)}`, icon: settings?.currency_symbol || "₹", color: "#10B981", bg: "rgba(16,185,129,0.12)" },
          { label: "Categories",       value: stats.total_categories,    icon: "⊞",  color: "#8B5CF6", bg: "rgba(139,92,246,0.12)" },
        ].map(c => (
          <div key={c.label} style={{
            background: "var(--bg-card)", borderRadius: 16, padding: "20px 24px",
            border: "1px solid var(--border-color)", display: "flex", alignItems: "center", gap: 16
          }}>
            <div style={{
              width: 44, height: 44, background: c.bg, borderRadius: 12,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 20, color: c.color
            }}>{c.icon}</div>
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, color: "var(--text-primary)" }}>{c.value}</div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{c.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 300px", gap: 20 }}>
        <div style={{ background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border-color)", overflow: "hidden" }}>
          <div style={{ padding: "18px 24px", borderBottom: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: "var(--text-primary)" }}>⚠ Low Stock Alerts</div>
            <button onClick={exportCSV} style={{
              background: "var(--bg-input)", border: "1px solid var(--border-color)", borderRadius: 8,
              padding: "6px 14px", fontSize: 12, fontWeight: 600, color: "var(--text-secondary)"
            }}>⬇ Export CSV</button>
          </div>
          {stats.low_stock_items.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: "#5A5E68" }}>✅ All items are well stocked!</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "var(--bg-input)" }}>
                  {["Item", "Category", "Stock", "Min", "Level"].map(h => (
                    <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontSize: 11, color: "#5A5E68", fontWeight: 600, textTransform: "uppercase" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stats.low_stock_items.map((item, i) => {
                  const cat = CAT_COLORS[item.category?.name] || { bg: "var(--bg-hover)", text: "var(--text-secondary)" };
                  const pct = Math.min(Math.round((item.stock / (item.min_stock || 1)) * 100), 100);
                  return (
                    <tr key={item.id} style={{ borderTop: "1px solid var(--border-color)" }}>
                      <td style={{ padding: "12px 16px", fontWeight: 600, fontSize: 14, color: "var(--text-primary)" }}>{item.name}</td>
                      <td style={{ padding: "12px 16px" }}>
                        <span style={{ background: cat.bg, color: cat.text, padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600 }}>
                          {item.category?.name || "—"}
                        </span>
                      </td>
                      <td style={{ padding: "12px 16px", fontWeight: 700, color: "#EF4444", fontSize: 14 }}>{item.stock} {item.unit}</td>
                      <td style={{ padding: "12px 16px", color: "var(--text-secondary)", fontSize: 14 }}>{item.min_stock}</td>
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <div style={{ width: 60, height: 6, background: "var(--bg-hover)", borderRadius: 10, overflow: "hidden" }}>
                            <div style={{ width: `${pct}%`, height: "100%", background: pct < 50 ? "#EF4444" : "#F59E0B", borderRadius: 10 }} />
                          </div>
                          <span style={{ fontSize: 11, color: "#5A5E68" }}>{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div style={{ background: "var(--bg-input)", borderRadius: 16, padding: 24, border: "1px solid var(--border-color)" }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 16, color: "var(--text-primary)" }}>Quick Actions</div>
          {[
            { icon: "🖥️", label: "Open POS Counter", target: "pos" },
            { icon: "🪑", label: "Manage tables", target: "tables" },
            { icon: "🍽️", label: "Update menu", target: "menu" },
            { icon: "📊", label: "View full reports", target: "reports" },
          ].map(a => (
            <div
              key={a.label}
              onClick={() => setPage && setPage(a.target)}
              className="quick-action-item"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "12px 8px",
                borderBottom: "1px solid var(--border-color)",
                cursor: "pointer"
              }}
            >
              <span style={{ fontSize: 20 }}>{a.icon}</span>
              <span style={{ fontSize: 13, color: "var(--text-primary)" }}>{a.label}</span>
            </div>
          ))}
          <div style={{ marginTop: 20, background: "var(--bg-card)", borderRadius: 12, padding: 16, border: "1px solid var(--border-color)" }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>Total Value</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: "var(--accent-color)" }}>{settings?.currency_symbol || "₹"}{stats.total_inventory_value.toFixed(0)}</div>
            <div style={{ fontSize: 11, color: "#5A5E68", marginTop: 4 }}>across {stats.total_items} items</div>
          </div>
        </div>
      </div>
    </div>
  );
}