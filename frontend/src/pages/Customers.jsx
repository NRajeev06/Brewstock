import { Smartphone as UISmartphone, Star as UIStar } from "lucide-react";
import { ListFilters, ResponsiveRow } from "../components/ResponsiveList";
import { EmptyState, Skeleton, Table } from "../components/UI";
import { useEffect, useState } from "react";
import { getCustomers, createCustomer } from "../api";
import Modal, { Field, Input } from "../components/Modal";
import toast from "react-hot-toast";

export default function Customers({ settings }) {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "" });
  const [saving, setSaving] = useState(false);

  const currencySymbol = settings?.currency_symbol || "₹";

  const load = (q = search) => {
    if (customers.length === 0) setLoading(true);
    setError(false);
    getCustomers(q)
      .then(setCustomers)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const timer = setTimeout(() => load(search), search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [search]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim()) {
      return toast.error("Name and Phone number are required");
    }
    setSaving(true);
    try {
      await createCustomer(form);
      toast.success("Customer saved successfully!");
      setShowModal(false);
      setForm({ name: "", phone: "", email: "" });
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save customer");
    } finally {
      setSaving(false);
    }
  };

  const totalPoints = customers.reduce((sum, c) => sum + (c.loyalty_points || 0), 0);
  const totalSpendAll = customers.reduce((sum, c) => sum + (c.total_spend || 0), 0);
  const avgSpend = customers.length ? (totalSpendAll / customers.length).toFixed(0) : 0;

  return (
    <div className="page-pad" style={{ display: "flex", flexDirection: "column", height: "100%", overflowY: "auto" }}>
      
      {/* Top Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, flexShrink: 0, flexWrap: "wrap", gap: 12 }}>
        <button
          onClick={() => { setForm({ name: "", phone: "", email: "" }); setShowModal(true); }}
          style={{
            background: "var(--accent-color)", color: "var(--accent-ink)", border: "none",
            padding: "10px 20px", borderRadius: 8, fontWeight: 700, fontSize: 14,
            display: "flex", alignItems: "center", gap: 8, cursor: "pointer"
          }}
        >
          + Add New Customer
        </button>
      </div>

      <dl className="metric-strip grid-4">
        <div><dt>Customers</dt><dd>{customers.length}</dd></div>
        <div><dt>Loyalty points</dt><dd>{totalPoints}</dd></div>
        <div><dt>Average spend</dt><dd>{currencySymbol}{avgSpend}</dd></div>
        <div><dt>Reward rule</dt><dd className="metric-note">1 point per {currencySymbol}100 spent<br />1 point = {currencySymbol}1 off</dd></div>
      </dl>

      {/* Search Input */}
      <div style={{ marginBottom: 16, flexShrink: 0 }}>
        <ListFilters label="Search customers">
        <input
          aria-label="Name or phone number"
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search customers by name or phone number…"
          style={{
            width: "100%", padding: "12px 16px", borderRadius: 8,
            border: "1px solid var(--border-color)", background: "var(--bg-card)",
            color: "var(--text-primary)", fontSize: 14, outline: "none", boxSizing: "border-box"
          }}
        />
        </ListFilters>
      </div>

      {/* Customers Table */}
      <div className="responsive-table-wrap" style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)" }}>
        {loading ? <Skeleton label="Loading customers" /> : error ? <EmptyState title="Could not load customers" error /> : customers.length === 0 ? <EmptyState title="No customers found" /> : (
          <Table className="responsive-list">
            <thead>
              <tr style={{ background: "var(--bg-input)", borderBottom: "1px solid var(--border-color)", color: "var(--text-secondary)", fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5 }}>
                <th scope="col" style={{ padding: "14px 20px" }}>Customer Name</th>
                <th scope="col" style={{ padding: "14px 20px" }}>Phone Number</th>
                <th scope="col" style={{ padding: "14px 20px" }}>Visits</th>
                <th scope="col" style={{ padding: "14px 20px" }}>Total Spend</th>
                <th scope="col" style={{ padding: "14px 20px" }}>Loyalty Points Balance</th>
                <th scope="col" style={{ padding: "14px 20px" }}>Member Since</th>
              </tr>
            </thead>
            <tbody>
              {customers.map(c => (
                <ResponsiveRow key={c.id} columns={["Customer","Phone","Visits","Total spend","Loyalty points","Member since"]} summary={[0,1,3,4]} numeric={[2,3,4]} style={{ borderBottom: "1px solid var(--border-color)" }}>
                  <td style={{ padding: "14px 20px", fontWeight: 700, color: "var(--text-primary)" }}>
                    {c.name}
                    {c.email && <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 400 }}>{c.email}</div>}
                  </td>
                  <td style={{ padding: "14px 20px", fontWeight: 600, color: "var(--accent-color)" }}>
                    <UISmartphone aria-hidden="true" /> {c.phone}
                  </td>
                  <td style={{ padding: "14px 20px", fontWeight: 600, color: "var(--text-primary)" }}>
                    {c.total_visits} visit{c.total_visits !== 1 ? "s" : ""}
                  </td>
                  <td style={{ padding: "14px 20px", fontWeight: 700, color: "var(--status-success)" }}>
                    {currencySymbol}{c.total_spend.toFixed(2)}
                  </td>
                  <td style={{ padding: "14px 20px" }}>
                    <span style={{
                      background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.3)",
                      color: "var(--status-warning)", padding: "4px 12px", borderRadius: 8, fontWeight: 800, fontSize: 12
                    }}>
                      <UIStar aria-hidden="true" /> {c.loyalty_points} Pts ({currencySymbol}{c.loyalty_points})
                    </span>
                  </td>
                  <td style={{ padding: "14px 20px", color: "var(--text-secondary)", fontSize: 12 }}>
                    {new Date(c.created_at).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" })}
                  </td>
                </ResponsiveRow>
              ))}
            </tbody>
          </Table>
        )}
      </div>

      {/* Add Customer Modal */}
      {showModal && (
        <Modal title="Add New Customer" onClose={() => setShowModal(false)} width={420}>
          <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Field label="Customer Full Name">
              <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Rahul Sharma" required />
            </Field>
            <Field label="Phone Number (Mobile)">
              <Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="e.g. 9876543210" required />
            </Field>
            <Field label="Email Address (Optional)">
              <Input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="e.g. rahul@example.com" />
            </Field>
            <button
              type="submit"
              disabled={saving}
              style={{
                marginTop: 10, background: "var(--accent-color)", color: "var(--accent-ink)",
                border: "none", padding: "12px", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer"
              }}
            >
              {saving ? "Saving…" : "Create Customer Profile"}
            </button>
          </form>
        </Modal>
      )}

    </div>
  );
}
