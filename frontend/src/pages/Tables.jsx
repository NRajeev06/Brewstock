import { useEffect, useState } from "react";
import { getTables, createTable, updateTable, deleteTable } from "../api";
import Modal, { Field, Input, Select, ModalButtons } from "../components/Modal";
import toast from "react-hot-toast";

const STATUS_STYLE = {
  available: { bg: "rgba(16,185,129,0.12)", border: "#10B981", text: "#10B981", label: "Available" },
  occupied:  { bg: "rgba(239,68,68,0.12)",  border: "#EF4444", text: "#EF4444", label: "Occupied" },
  reserved:  { bg: "rgba(245,158,11,0.12)", border: "#F59E0B", text: "#F59E0B", label: "Reserved" },
};

const BLANK = { name: "", capacity: 4 };
const RESERVE_BLANK = { reserved_name: "", reserved_phone: "", reserved_time: "" };

export default function Tables() {
  const [tables, setTables] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [reserveModal, setReserveModal] = useState(null);
  const [reserveForm, setReserveForm] = useState(RESERVE_BLANK);
  const [saving, setSaving] = useState(false);

  const load = () => getTables().then(setTables);
  useEffect(() => { load(); }, []);

  useEffect(() => {
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, []);

  const handleAddTable = async () => {
    if (!form.name.trim()) return toast.error("Table name required");
    setSaving(true);
    try {
      await createTable({ ...form, capacity: parseInt(form.capacity) });
      toast.success("Table added!");
      setModal(false);
      setForm(BLANK);
      load();
    } catch (e) {
      toast.error("Failed to add table");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (table, status) => {
    if (status === "reserved") {
      setReserveModal(table);
      return;
    }
    await updateTable(table.id, { status, reserved_name: null, reserved_phone: null, reserved_time: null });
    toast.success(`${table.name} marked ${status}`);
    load();
  };

  const handleReserve = async () => {
    if (!reserveForm.reserved_name.trim()) return toast.error("Customer name required");
    await updateTable(reserveModal.id, {
      status: "reserved",
      reserved_name: reserveForm.reserved_name,
      reserved_phone: reserveForm.reserved_phone || null,
      reserved_time: reserveForm.reserved_time ? new Date(reserveForm.reserved_time).toISOString() : null,
    });
    toast.success(`${reserveModal.name} reserved!`);
    setReserveModal(null);
    setReserveForm(RESERVE_BLANK);
    load();
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Delete ${name}?`)) return;
    await deleteTable(id);
    toast.success("Table deleted");
    load();
  };

  const counts = {
    available: tables.filter(t => t.status === "available").length,
    occupied:  tables.filter(t => t.status === "occupied").length,
    reserved:  tables.filter(t => t.status === "reserved").length,
  };

  return (
    <div style={{ padding: 32, overflowY: "auto", height: "100%", boxSizing: "border-box" }}>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 16, marginBottom: 24 }}>
        {[
          { key: "available", icon: "✅" },
          { key: "occupied",  icon: "🔴" },
          { key: "reserved",  icon: "🕐" },
        ].map(s => {
          const style = STATUS_STYLE[s.key];
          return (
            <div key={s.key} style={{
              background: "var(--bg-card)", borderRadius: 16, border: `1px solid ${style.border}33`,
              padding: "20px 24px", display: "flex", alignItems: "center", gap: 14
            }}>
              <div style={{
                width: 44, height: 44, background: style.bg, borderRadius: 12,
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20
              }}>{s.icon}</div>
              <div>
                <div style={{ fontSize: 24, fontWeight: 700, color: style.text }}>{counts[s.key]}</div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{style.label} Tables</div>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 20 }}>
        <button onClick={() => setModal(true)} style={{
          background: "var(--accent-color)", color: "#fff", border: "none",
          padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 14
        }}>+ Add Table</button>
      </div>

      {/* Table Grid */}
      {tables.length === 0 ? (
        <div style={{ background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border-color)", padding: 60, textAlign: "center", color: "#5A5E68" }}>
          No tables added yet. Add your first table!
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 16 }}>
          {tables.map(table => {
            const style = STATUS_STYLE[table.status] || STATUS_STYLE.available;
            return (
              <div key={table.id} style={{
                background: "var(--bg-card)", borderRadius: 16, border: `2px solid ${style.border}`,
                padding: 20, position: "relative"
              }}>
                <button onClick={() => handleDelete(table.id, table.name)} style={{
                  position: "absolute", top: 10, right: 10, border: "none", background: "none",
                  color: "#5A5E68", fontSize: 16, cursor: "pointer"
                }}>✕</button>

                <div style={{ fontSize: 36, textAlign: "center", marginBottom: 8 }}>🪑</div>
                <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)", textAlign: "center", marginBottom: 2 }}>{table.name}</div>
                <div style={{ fontSize: 12, color: "#5A5E68", textAlign: "center", marginBottom: 12 }}>{table.capacity} seats</div>

                <div style={{
                  background: style.bg, color: style.text, padding: "6px 0",
                  borderRadius: 8, textAlign: "center", fontWeight: 700, fontSize: 12, marginBottom: 12
                }}>{style.label}</div>

                {table.status === "reserved" && table.reserved_name && (
                  <div style={{ fontSize: 11, color: "var(--text-secondary)", textAlign: "center", marginBottom: 12 }}>
                    👤 {table.reserved_name}
                    {table.reserved_time && <div>{new Date(table.reserved_time).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</div>}
                  </div>
                )}

                <div style={{ display: "flex", gap: 6 }}>
                  {["available", "occupied", "reserved"].map(s => (
                    <button key={s} onClick={() => handleStatusChange(table, s)} style={{
                      flex: 1, padding: "6px 4px", borderRadius: 7, fontSize: 10, fontWeight: 700,
                      border: `1px solid ${table.status === s ? STATUS_STYLE[s].border : "var(--border-color)"}`,
                      background: table.status === s ? STATUS_STYLE[s].bg : "transparent",
                      color: table.status === s ? STATUS_STYLE[s].text : "#5A5E68"
                    }}>{s.slice(0, 4).toUpperCase()}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Table Modal */}
      {modal && (
        <Modal title="Add New Table" onClose={() => setModal(false)} width={400}>
          <Field label="Table Name"><Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Table 1, T-5" /></Field>
          <Field label="Seating Capacity"><Input type="number" value={form.capacity} onChange={e => setForm(p => ({ ...p, capacity: e.target.value }))} /></Field>
          <ModalButtons onCancel={() => setModal(false)} onSave={handleAddTable} loading={saving} saveLabel="Add Table" />
        </Modal>
      )}

      {/* Reserve Modal */}
      {reserveModal && (
        <Modal title={`Reserve ${reserveModal.name}`} onClose={() => setReserveModal(null)} width={400}>
          <Field label="Customer Name"><Input value={reserveForm.reserved_name} onChange={e => setReserveForm(p => ({ ...p, reserved_name: e.target.value }))} placeholder="e.g. Rahul Sharma" /></Field>
          <Field label="Phone Number (optional)"><Input value={reserveForm.reserved_phone} onChange={e => setReserveForm(p => ({ ...p, reserved_phone: e.target.value }))} placeholder="+91 98765 43210" /></Field>
          <Field label="Reservation Time (optional)"><Input type="datetime-local" value={reserveForm.reserved_time} onChange={e => setReserveForm(p => ({ ...p, reserved_time: e.target.value }))} /></Field>
          <ModalButtons onCancel={() => setReserveModal(null)} onSave={handleReserve} saveLabel="Confirm Reservation" />
        </Modal>
      )}
    </div>
  );
}