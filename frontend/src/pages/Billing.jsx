import { useEffect, useState } from "react";
import { getBills, createBill, deleteBill, getItems } from "../api";
import Modal, { Field, Input, ModalButtons } from "../components/Modal";
import toast from "react-hot-toast";

export default function Billing() {
  const [bills, setBills] = useState([]);
  const [items, setItems] = useState([]);
  const [modal, setModal] = useState(false);
  const [customer, setCustomer] = useState("");
  const [note, setNote] = useState("");
  const [cart, setCart] = useState([]);
  const [saving, setSaving] = useState(false);

  const load = () => getBills().then(setBills);

  useEffect(() => {
    load();
    getItems().then(setItems);
  }, []);

  const addToCart = (itemId) => {
    const item = items.find(i => i.id === parseInt(itemId));
    if (!item) return;
    const exists = cart.find(c => c.item_id === item.id);
    if (exists) {
      setCart(cart.map(c => c.item_id === item.id ? { ...c, quantity: c.quantity + 1 } : c));
    } else {
      setCart([...cart, { item_id: item.id, name: item.name, unit: item.unit, quantity: 1, unit_price: item.unit_price }]);
    }
  };

  const updateQty = (item_id, qty) => {
    if (qty <= 0) {
      setCart(cart.filter(c => c.item_id !== item_id));
    } else {
      setCart(cart.map(c => c.item_id === item_id ? { ...c, quantity: parseFloat(qty) } : c));
    }
  };

  const total = cart.reduce((sum, c) => sum + c.quantity * c.unit_price, 0);

  const handleCreate = async () => {
    if (cart.length === 0) return toast.error("Add at least one item");
    setSaving(true);
    try {
      await createBill({
        customer_name: customer || null,
        note: note || null,
        items: cart.map(c => ({
          item_id: c.item_id,
          quantity: c.quantity,
          unit_price: c.unit_price,
          subtotal: parseFloat((c.quantity * c.unit_price).toFixed(2))
        }))
      });
      toast.success("Bill created! Stock updated automatically.");
      setModal(false);
      setCart([]);
      setCustomer("");
      setNote("");
      load();
      getItems().then(setItems);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Failed to create bill");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Delete this bill?")) return;
    await deleteBill(id);
    toast.success("Bill deleted");
    load();
  };

  const formatDate = (iso) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div style={{ padding: 32, overflowY: "auto", height: "100%" }}>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 20 }}>
        <button onClick={() => setModal(true)} style={{
          background: "#D97706", color: "#fff", border: "none",
          padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 14
        }}>+ New Bill</button>
      </div>

      {/* Bills Table */}
      <div style={{ background: "#fff", borderRadius: 8, border: "1px solid #E7E5E4", overflow: "hidden" }}>
        {bills.length === 0 ? (
          <div style={{ padding: 60, textAlign: "center", color: "#A8A29E" }}>
            No bills yet. Create your first bill!
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "#FAFAF9" }}>
                {["Bill #", "Customer", "Items", "Total", "Date", "Actions"].map(h => (
                  <th scope="col" key={h} style={{ padding: "12px 16px", textAlign: "left", fontSize: 12, color: "#A8A29E", fontWeight: 600, textTransform: "uppercase" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bills.map((bill, i) => (
                <tr key={bill.id} style={{ borderTop: "1px solid #F5F5F4", background: i % 2 === 0 ? "#fff" : "#FAFAF9" }}>
                  <td style={{ padding: "13px 16px", fontWeight: 700, color: "#D97706" }}>#{bill.id}</td>
                  <td style={{ padding: "13px 16px", fontWeight: 600, fontSize: 14 }}>{bill.customer_name || "Walk-in"}</td>
                  <td style={{ padding: "13px 16px", color: "#78716C", fontSize: 14 }}>{bill.items?.length || 0} item{bill.items?.length !== 1 ? "s" : ""}</td>
                  <td style={{ padding: "13px 16px", fontWeight: 700, fontSize: 16, color: "var(--status-success)" }}>${bill.total_amount.toFixed(2)}</td>
                  <td style={{ padding: "13px 16px", color: "#A8A29E", fontSize: 14 }}>{formatDate(bill.created_at)}</td>
                  <td style={{ padding: "13px 16px" }}>
                    <button onClick={() => handleDelete(bill.id)} style={{
                      border: "1px solid #FEE2E2", background: "#FEF2F2",
                      color: "var(--status-danger)", borderRadius: 8, padding: "5px 12px", fontSize: 12, fontWeight: 600
                    }}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* New Bill Modal */}
      {modal && (
        <Modal title="Create New Bill" onClose={() => setModal(false)} width={560}>
          <Field label="Customer Name (optional)">
            <Input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="e.g. Table 3 or Rahul" />
          </Field>

          {/* Add Item */}
          <Field label="Add Item">
            <select onChange={e => { addToCart(e.target.value); e.target.value = ""; }}
              style={{ width: "100%", padding: "10px 14px", borderRadius: 10, border: "1px solid #E7E5E4", fontSize: 14, outline: "none", color: "#1C1917", background: "#fff" }}>
              <option value="">Select item to add…</option>
              {items.map(i => (
                <option key={i.id} value={i.id}>{i.name} — ${i.unit_price} / {i.unit} (stock: {i.stock})</option>
              ))}
            </select>
          </Field>

          {/* Cart */}
          {cart.length > 0 && (
            <div style={{ background: "#FAFAF9", borderRadius: 8, padding: 16, marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#78716C", textTransform: "uppercase", marginBottom: 10 }}>Bill Items</div>
              {cart.map(c => (
                <div key={c.item_id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, flex: 1 }}>{c.name}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button aria-label="Decrease quantity" data-icon-only="" onClick={() => updateQty(c.item_id, c.quantity - 1)} style={{
                      width: 28, height: 28, borderRadius: 8, border: "1px solid #E7E5E4",
                      background: "#fff", fontWeight: 700, fontSize: 16, color: "#78716C"
                    }}>−</button>
                    <span style={{ fontWeight: 700, minWidth: 30, textAlign: "center" }}>{c.quantity}</span>
                    <button aria-label="Increase quantity" data-icon-only="" onClick={() => updateQty(c.item_id, c.quantity + 1)} style={{
                      width: 28, height: 28, borderRadius: 8, border: "1px solid #E7E5E4",
                      background: "#fff", fontWeight: 700, fontSize: 16, color: "#78716C"
                    }}>+</button>
                    <span style={{ minWidth: 60, textAlign: "right", fontWeight: 600, color: "var(--status-success)" }}>
                      ${(c.quantity * c.unit_price).toFixed(2)}
                    </span>
                  </div>
                </div>
              ))}
              <div style={{ borderTop: "1px solid #E7E5E4", marginTop: 12, paddingTop: 12, display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontWeight: 700, fontSize: 16 }}>Total</span>
                <span style={{ fontWeight: 700, fontSize: 16, color: "#D97706" }}>${total.toFixed(2)}</span>
              </div>
            </div>
          )}

          <Field label="Note (optional)">
            <Input value={note} onChange={e => setNote(e.target.value)} placeholder="Any note for this bill…" />
          </Field>

          <ModalButtons onCancel={() => setModal(false)} onSave={handleCreate} loading={saving} saveLabel={`Create Bill — $${total.toFixed(2)}`} />
        </Modal>
      )}
    </div>
  );
}