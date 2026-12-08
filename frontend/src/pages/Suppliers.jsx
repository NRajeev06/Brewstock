import { useEffect, useState } from "react";
import { getSuppliers, createSupplier, deleteSupplier } from "../api";
import Modal, { Field, Input, ModalButtons } from "../components/Modal";
import toast from "react-hot-toast";

const BLANK = { name: "", contact: "", email: "", notes: "" };

export default function Suppliers() {
  const [suppliers, setSuppliers] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);

  const load = () => getSuppliers().then(setSuppliers);
  useEffect(() => { load(); }, []);

  const handleSave = async () => {
    if (!form.name.trim()) return toast.error("Supplier name is required");
    setSaving(true);
    try {
      await createSupplier(form);
      toast.success("Supplier added!");
      setModal(false);
      setForm(BLANK);
      load();
    } catch (e) {
      toast.error("Failed to add supplier");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Delete supplier "${name}"?`)) return;
    await deleteSupplier(id);
    toast.success("Supplier deleted");
    load();
  };

  const f = (k, v) => setForm(p => ({ ...p, [k]: v }));

  return (
    <div style={{ padding: 32, overflowY: "auto", height: "100%", boxSizing: "border-box" }}>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 20 }}>
        <button onClick={() => setModal(true)} style={{
          background: "var(--accent-color)", color: "#fff", border: "none",
          padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 14
        }}>+ Add Supplier</button>
      </div>

      {suppliers.length === 0 ? (
        <div style={{ background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border-color)", padding: 60, textAlign: "center", color: "#5A5E68" }}>
          No suppliers yet. Add your first supplier!
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 16 }}>
          {suppliers.map(s => (
            <div key={s.id} style={{ background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border-color)", padding: 24 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{
                  width: 44, height: 44, background: "rgba(249,115,22,0.12)", borderRadius: 12,
                  display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20
                }}>🏭</div>
                <button onClick={() => handleDelete(s.id, s.name)} style={{
                  border: "1px solid rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.1)",
                  color: "#EF4444", borderRadius: 8, padding: "4px 10px", fontSize: 12, fontWeight: 600
                }}>Delete</button>
              </div>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6, color: "var(--text-primary)" }}>{s.name}</div>
              {s.contact && <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 4 }}>📞 {s.contact}</div>}
              {s.email && <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 4 }}>✉ {s.email}</div>}
              {s.notes && <div style={{ fontSize: 12, color: "#5A5E68", marginTop: 8, borderTop: "1px solid var(--border-color)", paddingTop: 8 }}>{s.notes}</div>}
            </div>
          ))}
        </div>
      )}

      {modal && (
        <Modal title="Add Supplier" onClose={() => setModal(false)}>
          <Field label="Supplier Name"><Input value={form.name} onChange={e => f("name", e.target.value)} placeholder="e.g. BeanCo Ltd." /></Field>
          <Field label="Contact Number"><Input value={form.contact} onChange={e => f("contact", e.target.value)} placeholder="+91 98765 43210" /></Field>
          <Field label="Email"><Input type="email" value={form.email} onChange={e => f("email", e.target.value)} placeholder="supplier@email.com" /></Field>
          <Field label="Notes (optional)"><Input value={form.notes} onChange={e => f("notes", e.target.value)} placeholder="Any extra details…" /></Field>
          <ModalButtons onCancel={() => setModal(false)} onSave={handleSave} loading={saving} saveLabel="Add Supplier" />
        </Modal>
      )}
    </div>
  );
}