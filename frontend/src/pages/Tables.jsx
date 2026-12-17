import { UserRound as UIUserRound, X as UIX } from "lucide-react";
import { Button, EmptyState, Skeleton } from "../components/UI";
import { useState } from "react";
import useCafeQuery from "../useCafeQuery";
import { getTables, createTable, updateTable, deleteTable } from "../api";
import Modal, { Field, Input, ModalButtons } from "../components/Modal";
import toast from "react-hot-toast";

const STATUS_STYLE = {
  available: { bg: "rgba(16,185,129,0.12)", border: "#10B981", text: "var(--status-success)", label: "Available" },
  occupied:  { bg: "rgba(239,68,68,0.12)",  border: "#EF4444", text: "var(--status-danger)", label: "Occupied" },
  reserved:  { bg: "rgba(245,158,11,0.12)", border: "#F59E0B", text: "var(--status-warning)", label: "Reserved" },
};

const BLANK = { name: "", capacity: 4 };
const RESERVE_BLANK = { reserved_name: "", reserved_phone: "", reserved_time: "" };

export default function Tables() {
  const { data: tables = [], loading, error: loadError, stale, refresh } =
    useCafeQuery("/tables/", getTables, { interval: 30000 });
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [reserveModal, setReserveModal] = useState(null);
  const [reserveForm, setReserveForm] = useState(RESERVE_BLANK);
  const adding = tables.some(table => table.id === "new");

  const handleAddTable = async () => {
    if (!form.name.trim()) return toast.error("Table name required");
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1) return toast.error("Enter a valid seating capacity");
    setModal(false);
    try {
      await createTable({ name: form.name.trim(), capacity });
      toast.success("Table added!");
      setForm(BLANK);
    } catch {
      toast.error("Failed to add table");
      setModal(true);
    }
  };

  const handleStatusChange = async (table, status) => {
    if (status === "reserved") {
      setReserveModal(table);
      return;
    }
    if (status === table.status) return;
    try {
      await updateTable(table.id, { status, reserved_name: null, reserved_phone: null, reserved_time: null });
      toast.success(`${table.name} marked ${status}`);
    } catch {
      toast.error(`Could not change ${table.name}. Previous status restored.`);
    }
  };

  const handleReserve = async () => {
    if (!reserveForm.reserved_name.trim()) return toast.error("Customer name required");
    const reservation = {
      status: "reserved",
      reserved_name: reserveForm.reserved_name,
      reserved_phone: reserveForm.reserved_phone || null,
      reserved_time: reserveForm.reserved_time ? new Date(reserveForm.reserved_time).toISOString() : null,
    };
    setReserveModal(null);
    setReserveForm(RESERVE_BLANK);
    try {
      await updateTable(reserveModal.id, reservation);
      toast.success(`${reserveModal.name} reserved!`);
    } catch {
      toast.error(`Could not reserve ${reserveModal.name}. Previous status restored.`);
    }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Delete ${name}?`)) return;
    try {
      await deleteTable(id);
      toast.success("Table deleted");
    } catch {
      toast.error(`Could not delete ${name}`);
    }
  };

  const counts = {
    available: tables.filter(t => t.status === "available").length,
    occupied:  tables.filter(t => t.status === "occupied").length,
    reserved:  tables.filter(t => t.status === "reserved").length,
  };

  return (
    <div className="page-pad" style={{ overflowY: "auto", height: "100%" }}>

      <div className="section-heading table-toolbar">
        <dl className="inventory-counts">
          {Object.entries(counts).map(([status, count]) => <div key={status}><dt>{STATUS_STYLE[status].label}</dt><dd>{count}</dd></div>)}
        </dl>
        <Button variant="primary" disabled={loading || loadError || adding} onClick={() => setModal(true)}>Add table</Button>
      </div>

      {/* Table Grid */}
      {stale && <p role="status">Showing last known table status. <Button onClick={refresh}>Retry</Button></p>}
      {loading ? <Skeleton label="Loading tables" /> : loadError ? <EmptyState title="Could not load tables" error><Button onClick={refresh}>Retry</Button></EmptyState> : tables.length === 0 ? <EmptyState title="No tables yet" /> : (
        <div className="floor-grid">
          {tables.map(table => {
            const style = STATUS_STYLE[table.status] || STATUS_STYLE.available;
            return (
              <article className="floor-table" key={table.id} aria-busy={!!table.pending} style={{
                background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)",
                padding: 20, position: "relative"
              }}>
                <button aria-label={`Delete ${table.name}`} disabled={!!table.pending} data-icon-only="" onClick={() => handleDelete(table.id, table.name)} style={{
                  position: "absolute", top: 10, right: 10, border: "none", background: "none",
                  color: "var(--text-secondary)", fontSize: 16, cursor: "pointer"
                }}><UIX aria-hidden="true" /></button>

                <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)", textAlign: "center", marginBottom: 2 }}>{table.name}</div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", textAlign: "center", marginBottom: 12 }}>{table.capacity} seats</div>

                <div role="status" style={{
                  background: style.bg, color: style.text, padding: "6px 0",
                  borderRadius: 8, textAlign: "center", fontWeight: 700, fontSize: 12, marginBottom: 12
                }}>{style.label}{table.pending && ` · ${table.pending}`}</div>

                {table.status === "reserved" && table.reserved_name && (
                  <div style={{ fontSize: 12, color: "var(--text-secondary)", textAlign: "center", marginBottom: 12 }}>
                    <UIUserRound aria-hidden="true" /> {table.reserved_name}
                    {table.reserved_time && <div>{new Date(table.reserved_time).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</div>}
                  </div>
                )}

                <div className="floor-actions">
                  {["available", "occupied", "reserved"].map(s => (
                    <button key={s} disabled={!!table.pending} onClick={() => handleStatusChange(table, s)} style={{
                      flex: 1, padding: "6px 4px", borderRadius: 7, fontSize: 12, fontWeight: 700,
                      border: `1px solid ${table.status === s ? STATUS_STYLE[s].border : "var(--border-color)"}`,
                      background: table.status === s ? STATUS_STYLE[s].bg : "transparent",
                      color: table.status === s ? STATUS_STYLE[s].text : "var(--text-secondary)"
                    }} aria-pressed={table.status === s}>{STATUS_STYLE[s].label}</button>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add Table Modal */}
      {modal && (
        <Modal title="Add New Table" onClose={() => setModal(false)} width={400}>
          <Field label="Table Name"><Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Table 1, T-5" /></Field>
          <Field label="Seating Capacity"><Input type="number" value={form.capacity} onChange={e => setForm(p => ({ ...p, capacity: e.target.value }))} /></Field>
          <ModalButtons onCancel={() => setModal(false)} onSave={handleAddTable} loading={adding} saveLabel="Add Table" />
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
