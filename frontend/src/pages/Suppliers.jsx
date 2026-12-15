import { ListFilters, ResponsiveRow } from "../components/ResponsiveList";
import { Button, EmptyState, Input as SearchInput, Panel, Skeleton, Table } from "../components/UI";
import { useEffect, useState } from "react";
import { getSuppliers, createSupplier, deleteSupplier } from "../api";
import Modal, { Field, Input, ModalButtons } from "../components/Modal";
import toast from "react-hot-toast";

const BLANK = { name: "", contact: "", email: "", notes: "" };

export default function Suppliers() {
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setError(false);
    return getSuppliers().then(setSuppliers).catch(() => setError(true)).finally(() => setLoading(false));
  };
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

  const query = search.trim().toLowerCase();
  const filtered = suppliers.filter(supplier => [supplier.name, supplier.contact, supplier.email].some(value => value?.toLowerCase().includes(query)));

  return (
    <div className="page-pad" style={{ overflowY: "auto", height: "100%" }}>
      <div className="orders-toolbar">
        <ListFilters label="Search suppliers"><SearchInput aria-label="Search suppliers" placeholder="Search by name or contact" value={search} onChange={event => setSearch(event.target.value)} /></ListFilters>
        <Button variant="primary" onClick={() => setModal(true)}>Add supplier</Button>
      </div>
      <Panel>
        {loading ? <Skeleton label="Loading suppliers" /> : error ? <EmptyState title="Could not load suppliers" error /> : filtered.length === 0 ? <EmptyState title="No suppliers found" /> : (
          <Table className="responsive-list">
            <thead><tr><th scope="col">Supplier</th><th scope="col">Phone</th><th scope="col">Email</th><th scope="col">Notes</th><th scope="col">Actions</th></tr></thead>
            <tbody>{filtered.map(supplier => (
              <ResponsiveRow key={supplier.id} columns={["Supplier", "Phone", "Email", "Notes", "Actions"]} summary={[0, 1, 2, 4]}>
                <td>{supplier.name}</td><td>{supplier.contact || "—"}</td><td>{supplier.email || "—"}</td><td>{supplier.notes || "—"}</td>
                <td><Button variant="danger" onClick={() => handleDelete(supplier.id, supplier.name)}>Delete</Button></td>
              </ResponsiveRow>
            ))}</tbody>
          </Table>
        )}
      </Panel>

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