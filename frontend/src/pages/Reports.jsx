import { Download as UIDownload } from "lucide-react";
import { EmptyState, Skeleton } from "../components/UI";
import { useEffect, useState } from "react";
import { getDashboard, getItems, exportCSV } from "../api";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";

export default function Reports({ settings }) {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(false);
  const [items, setItems] = useState([]);

  useEffect(() => {
    Promise.all([getDashboard(), getItems()]).then(([dashboard, inventory]) => {
      setStats(dashboard);
      setItems(inventory);
    }).catch(() => setError(true));
  }, []);

  const catMap = {};
  items.forEach(i => {
    const cat = i.category?.name || "Uncategorised";
    if (!catMap[cat]) catMap[cat] = { name: cat, count: 0, value: 0 };
    catMap[cat].count++;
    catMap[cat].value += i.stock * i.unit_price;
  });
  const catData = Object.values(catMap);

  const topItems = [...items].sort((a, b) => (b.stock * b.unit_price) - (a.stock * a.unit_price)).slice(0, 8);
  const topData = topItems.map(i => ({
    name: i.name.length > 14 ? i.name.slice(0, 14) + "…" : i.name,
    value: parseFloat((i.stock * i.unit_price).toFixed(2))
  }));

  const COLORS = ["#94A3B8", "#3B82F6", "#10B981", "#8B5CF6", "#EF4444", "#F59E0B", "#06B6D4", "#EC4899"];

  const tooltipStyle = { background: "var(--bg-card)", border: "1px solid var(--border-color)", borderRadius: 8, color: "var(--text-primary)", fontSize: 12 };

  if (error) return <EmptyState title="Could not load reports" error />;
  if (!stats) return <Skeleton label="Loading reports" />;

  return (
    <div className="page-pad" style={{ overflowY: "auto", height: "100%" }}>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 20 }}>
        <button onClick={exportCSV} style={{
          background: "var(--bg-hover)", color: "var(--text-primary)", border: "1px solid var(--border-color)",
          padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 14
        }}><UIDownload aria-hidden="true" /> Export Full CSV</button>
      </div>

      <dl className="grid-4 metric-strip">
        <div><dt>Inventory value</dt><dd>{settings?.currency_symbol || "₹"}{stats.total_inventory_value.toFixed(0)}</dd></div>
        <div><dt>Items below minimum</dt><dd>{stats.low_stock_count}</dd></div>
        <div><dt>Items tracked</dt><dd>{stats.total_items}</dd></div>
      </dl>

      <div className="grid-2">
        <div style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)", padding: 24, display: "flex", flexDirection: "column" }}>
          <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 20, color: "var(--text-primary)" }}>Top Items by Stock Value</div>
          {topData.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: 40 }}>No data yet</div>
          ) : (
            <div style={{ width: "100%", height: 280, minHeight: 280 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topData} layout="vertical" margin={{ left: 10 }}>
                  <XAxis type="number" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} width={90} />
                  <Tooltip formatter={v => `${settings?.currency_symbol || "₹"}${v}`} contentStyle={tooltipStyle} />
                  <Bar isAnimationActive={false} dataKey="value" radius={[0, 6, 6, 0]}>
                    {topData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)", padding: 24, display: "flex", flexDirection: "column" }}>
          <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 20, color: "var(--text-primary)" }}>Category Breakdown</div>
          {catData.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: 40 }}>No data yet</div>
          ) : (
            <>
              <div style={{ width: "100%", height: 200, minHeight: 200 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={catData}>
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                    <YAxis tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar isAnimationActive={false} dataKey="count" name="Items" radius={[6, 6, 0, 0]}>
                      {catData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
                {catData.map((c, i) => (
                  <div key={c.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ width: 10, height: 10, borderRadius: 8, background: COLORS[i % COLORS.length] }} />
                      <span style={{ color: "var(--text-secondary)" }}>{c.name}</span>
                    </div>
                    <div style={{ display: "flex", gap: 16 }}>
                      <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{c.count} items</span>
                      <span style={{ color: "var(--status-success)", fontWeight: 600 }}>{settings?.currency_symbol || "₹"}{c.value.toFixed(0)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}