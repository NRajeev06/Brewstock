import { useEffect, useState } from "react";
import { getCustomers, createCustomer } from "../api";
import Modal, { Field, Input } from "../components/Modal";
import toast from "react-hot-toast";

export default function Customers({ settings }) {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "" });
  const [saving, setSaving] = useState(false);

  const currencySymbol = settings?.currency_symbol || "₹";

  const load = (q = search) => {
    if (customers.length === 0) setLoading(true);
    getCustomers(q)
      .then(setCustomers)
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
      toast.success("Customer saved successfully! 🎉");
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
    <div className="page-pad" style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      
      {/* Top Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, flexShrink: 0, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 800, color: "var(--text-primary)", margin: 0, letterSpacing: "-0.5px" }}>
            👥 Customer CRM & Loyalty Rewards
          </h2>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>
            Manage customer profiles, reward points, visit frequency, and purchase history.
          </div>
        </div>

        <button
          onClick={() => { setForm({ name: "", phone: "", email: "" }); setShowModal(true); }}
          style={{
            background: "var(--accent-color)", color: "#FFFFFF", border: "none",
            padding: "10px 20px", borderRadius: 12, fontWeight: 700, fontSize: 13,
            display: "flex", alignItems: "center", gap: 8, cursor: "pointer"
          }}
        >
          + Add New Customer
        </button>
      </div>

      {/* Metric Cards */}
      <div className="grid-4" style={{ gap: 14, marginBottom: 20, flexShrink: 0 }}>
        <div style={{ background: "var(--bg-card)", borderRadius: 14, padding: 16, border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 700, textTransform: "uppercase" }}>TOTAL CUSTOMERS</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "var(--text-primary)", marginTop: 6 }}>{customers.length}</div>
        </div>
        <div style={{ background: "var(--bg-card)", borderRadius: 14, padding: 16, border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 700, textTransform: "uppercase" }}>ACTIVE LOYALTY POINTS</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#F59E0B", marginTop: 6 }}>🌟 {totalPoints} Pts</div>
        </div>
        <div style={{ background: "var(--bg-card)", borderRadius: 14, padding: 16, border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 700, textTransform: "uppercase" }}>AVG SPEND PER CUSTOMER</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#10B981", marginTop: 6 }}>{currencySymbol}{avgSpend}</div>
        </div>
        <div style={{ background: "var(--bg-card)", borderRadius: 14, padding: 16, border: "1px solid var(--border-color)" }}>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 700, textTransform: "uppercase" }}>REWARD RULE</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--accent-color)", marginTop: 8 }}>1 Pt per {currencySymbol}100 spent</div>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>1 Pt = {currencySymbol}1 discount</div>
        </div>
      </div>

      {/* Search Input */}
      <div style={{ marginBottom: 16, flexShrink: 0 }}>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="🔍 Search customers by name or phone number…"
          style={{
            width: "100%", padding: "12px 16px", borderRadius: 12,
            border: "1px solid var(--border-color)", background: "var(--bg-card)",
            color: "var(--text-primary)", fontSize: 14, outline: "none", boxSizing: "border-box"
          }}
        />
      </div>

      {/* Customers Table */}
      <div className="responsive-table-wrap" style={{ flex: 1, overflowY: "auto", background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border-color)" }}>
        {loading ? (
          <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: 60 }}>Loading customer database…</div>
        ) : customers.length === 0 ? (
          <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: "60px 20px" }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>👥</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)" }}>No customers found</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>Add customer phone numbers during POS checkout to start rewarding loyalty points!</div>
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "var(--bg-input)", borderBottom: "1px solid var(--border-color)", color: "var(--text-secondary)", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5 }}>
                <th style={{ padding: "14px 20px" }}>Customer Name</th>
                <th style={{ padding: "14px 20px" }}>Phone Number</th>
                <th style={{ padding: "14px 20px" }}>Visits</th>
                <th style={{ padding: "14px 20px" }}>Total Spend</th>
                <th style={{ padding: "14px 20px" }}>Loyalty Points Balance</th>
                <th style={{ padding: "14px 20px" }}>Member Since</th>
              </tr>
            </thead>
            <tbody>
              {customers.map(c => (
                <tr key={c.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                  <td style={{ padding: "14px 20px", fontWeight: 700, color: "var(--text-primary)" }}>
                    {c.name}
                    {c.email && <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 400 }}>{c.email}</div>}
                  </td>
                  <td style={{ padding: "14px 20px", fontWeight: 600, color: "var(--accent-color)" }}>
                    📱 {c.phone}
                  </td>
                  <td style={{ padding: "14px 20px", fontWeight: 600, color: "var(--text-primary)" }}>
                    {c.total_visits} visit{c.total_visits !== 1 ? "s" : ""}
                  </td>
                  <td style={{ padding: "14px 20px", fontWeight: 700, color: "#10B981" }}>
                    {currencySymbol}{c.total_spend.toFixed(2)}
                  </td>
                  <td style={{ padding: "14px 20px" }}>
                    <span style={{
                      background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.3)",
                      color: "#F59E0B", padding: "4px 12px", borderRadius: 20, fontWeight: 800, fontSize: 12
                    }}>
                      🌟 {c.loyalty_points} Pts ({currencySymbol}{c.loyalty_points})
                    </span>
                  </td>
                  <td style={{ padding: "14px 20px", color: "var(--text-secondary)", fontSize: 12 }}>
                    {new Date(c.created_at).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
                marginTop: 10, background: "var(--accent-color)", color: "#FFFFFF",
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
