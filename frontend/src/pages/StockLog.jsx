import { ListFilters, ResponsiveRow } from "../components/ResponsiveList";
import { EmptyState, Skeleton, Table } from "../components/UI";
import { useEffect, useState } from "react";
import { getStockLog, getItems, logStock } from "../api";
import Modal, { Field, Input, Select, ModalButtons } from "../components/Modal";
import toast from "react-hot-toast";

const TYPE_STYLE = {
  received:   { bg: "rgba(16,185,129,0.12)", text: "#10B981", icon: "↑", label: "Received" },
  used:       { bg: "rgba(245,158,11,0.12)", text: "#F59E0B", icon: "↓", label: "Used" },
  waste:      { bg: "rgba(236,72,153,0.12)", text: "#EC4899", icon: "✕", label: "Waste" },
  adjustment: { bg: "rgba(59,130,246,0.12)", text: "#3B82F6", icon: "~", label: "Adjustment" },
};

export default function StockLog() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [logs, setLogs] = useState([]);
  const [items, setItems] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ item_id: "", type: "used", quantity: "", note: "" });
  const [saving, setSaving] = useState(false);
  const [filterType, setFilterType] = useState("all");

  const load = () => {
    setError(false);
    return getStockLog({ limit: 100 }).then(setLogs).catch(() => setError(true)).finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    getItems().then(setItems).catch(() => toast.error("Could not load items for stock changes"));
  }, []);

  const filtered = filterType === "all" ? logs : logs.filter(l => l.type === filterType);

  const handleLog = async () => {
    if (!form.item_id) return toast.error("Select an item");
    if (!form.quantity || parseFloat(form.quantity) <= 0) return toast.error("Enter a valid quantity");
    setSaving(true);
    try {
      await logStock({
        item_id: parseInt(form.item_id),
        type: form.type,
        quantity: parseFloat(form.quantity),
        note: form.note || null
      });
      toast.success("Stock logged!");
      setModal(false);
      setForm({ item_id: "", type: "used", quantity: "", note: "" });
      load();
    } catch (e) {
      toast.error(e.response?.data?.detail || "Failed to log");
    } finally {
      setSaving(false);
    }
  };

  const formatTime = (iso) => {
    const d = new Date(iso);
    return d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  };

  return (
    <div className="page-pad" style={{ overflowY: "auto", height: "100%" }}>
      <div style={{ display: "flex", gap: 12, marginBottom: 20, alignItems: "center", flexWrap: "wrap" }}>
        <ListFilters>
          {["all", "received", "used", "waste", "adjustment"].map(t => (
            <button key={t} aria-pressed={filterType === t} onClick={() => setFilterType(t)} style={{
              padding: "8px 14px", borderRadius: 10,
              border: `1px solid ${filterType === t ? "var(--accent-color)" : "var(--border-color)"}`,
              background: filterType === t ? "rgba(249,115,22,0.12)" : "var(--bg-card)",
              color: filterType === t ? "var(--accent-color)" : "var(--text-secondary)",
              fontWeight: 600, fontSize: 12, textTransform: "capitalize"
            }}>{t === "all" ? "All" : TYPE_STYLE[t]?.label}</button>
          ))}
        </ListFilters>
        <div style={{ marginLeft: "auto" }}>
          <button onClick={() => setModal(true)} style={{
            background: "var(--accent-color)", color: "var(--accent-ink)", border: "none",
            padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 14
          }}>+ Log Stock Change</button>
        </div>
      </div>

      <div style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)", overflow: "hidden" }}>
        {loading ? <Skeleton label="Loading stock activity" /> : error ? <EmptyState title="Could not load stock activity" error /> : filtered.length === 0 ? (
          <div style={{ padding: 60, textAlign: "center", color: "var(--text-secondary)" }}>No stock activity yet.</div>
        ) : (
          <div className="responsive-table-wrap">
          <Table className="responsive-list">
            <thead>
              <tr style={{ background: "var(--bg-input)" }}>
                {["Type", "Item", "Quantity", "Note", "Logged At"].map(h => (
                  <th scope="col" key={h} style={{ padding: "12px 16px", textAlign: "left", fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((log, i) => {
                const t = TYPE_STYLE[log.type] || { bg: "var(--bg-hover)", text: "var(--text-secondary)", icon: "?", label: log.type };
                const item = items.find(it => it.id === log.item_id);
                return (
                  <ResponsiveRow key={log.id} columns={["Type","Item","Quantity","Note","Logged at"]} summary={[0,1,2,4]} numeric={[2]} style={{ borderTop: "1px solid var(--border-color)" }}>
                    <td style={{ padding: "13px 16px" }}>
                      <span style={{ background: t.bg, color: t.text, padding: "4px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}>
                         {t.label}
                      </span>
                    </td>
                    <td style={{ padding: "13px 16px", fontWeight: 600, fontSize: 14, color: "var(--text-primary)" }}>{item?.name || `Item #${log.item_id}`}</td>
                    <td style={{ padding: "13px 16px", fontWeight: 700, fontSize: 16, color: log.quantity > 0 ? "#10B981" : "#EF4444" }}>
                      {log.quantity > 0 ? "+" : ""}{log.quantity} {item?.unit || ""}
                    </td>
                    <td style={{ padding: "13px 16px", color: "var(--text-secondary)", fontSize: 14 }}>{log.note || "—"}</td>
                    <td style={{ padding: "13px 16px", color: "var(--text-secondary)", fontSize: 14 }}>{formatTime(log.logged_at)}</td>
                  </ResponsiveRow>
                );
              })}
            </tbody>
          </Table>
          </div>
        )}
      </div>

      {modal && (
        <Modal title="Log Stock Change" onClose={() => setModal(false)}>
          <Field label="Item">
            <Select value={form.item_id} onChange={e => setForm(p => ({ ...p, item_id: e.target.value }))}>
              <option value="">Select an item…</option>
              {items.map(i => <option key={i.id} value={i.id}>{i.name} (current: {i.stock} {i.unit})</option>)}
            </Select>
          </Field>
          <Field label="Type">
            <Select value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
              <option value="used">Used (reduces stock)</option>
              <option value="received">Received (adds stock)</option>
              <option value="waste">Waste (reduces stock)</option>
              <option value="adjustment">Manual Adjustment</option>
            </Select>
          </Field>
          <Field label="Quantity">
            <Input type="number" min="0.01" step="0.01" value={form.quantity}
              onChange={e => setForm(p => ({ ...p, quantity: e.target.value }))}
              placeholder="e.g. 2.5" />
          </Field>
          <Field label="Note (optional)">
            <Input value={form.note} onChange={e => setForm(p => ({ ...p, note: e.target.value }))} placeholder="e.g. Morning shift usage" />
          </Field>
          <ModalButtons onCancel={() => setModal(false)} onSave={handleLog} loading={saving} saveLabel="Log Change" />
        </Modal>
      )}
    </div>
  );
}