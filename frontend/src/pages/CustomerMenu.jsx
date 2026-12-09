import { useEffect, useState } from "react";
import { API_URL, createPublicOrder } from "../api";

const match = window.location.pathname.match(/^\/menu\/(\d+)/);
const CAFE_ID = match ? parseInt(match[1], 10) : 1;
const GST_RATE = 0.05;

export default function CustomerMenu({ settings: propSettings }) {
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [cart, setCart] = useState([]);
  const [orderForm, setOrderForm] = useState({ name: "", table: "", note: "" });
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [orderId, setOrderId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [settings, setSettings] = useState(propSettings || { name: "BrewStock", currency_symbol: "₹" });

  useEffect(() => {
    if (propSettings) {
      setSettings(propSettings);
    }
  }, [propSettings]);

  useEffect(() => {
    Promise.all([
      fetch(`${API_URL}/menu/categories?cafe_id=${CAFE_ID}`).then(r => r.json()),
      fetch(`${API_URL}/menu/items?cafe_id=${CAFE_ID}`).then(r => r.json()),
    ]).then(([cats, menuItems]) => {
      setCategories(Array.isArray(cats) ? cats : []);
      setItems(Array.isArray(menuItems) ? menuItems.filter(i => i.is_available) : []);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const filtered = activeCategory === "all"
    ? items
    : items.filter(i => i.category_id === parseInt(activeCategory));

  const addToCart = (item) => {
    setCart(prev => {
      const exists = prev.find(c => c.id === item.id);
      if (exists) return prev.map(c => c.id === item.id ? { ...c, qty: c.qty + 1 } : c);
      return [...prev, { ...item, qty: 1 }];
    });
  };

  const updateQty = (id, delta) => {
    setCart(prev => prev.map(c => c.id === id ? { ...c, qty: c.qty + delta } : c).filter(c => c.qty > 0));
  };

  const cartCount = cart.reduce((s, c) => s + c.qty, 0);
  const subtotal = cart.reduce((s, c) => s + c.price * c.qty, 0);
  const gst = subtotal * GST_RATE;
  const total = subtotal + gst;

  const placeOrder = async () => {
    if (cart.length === 0) return;
    setPlacing(true);
    try {
      const res = await createPublicOrder({
        customer_name: orderForm.name || null,
        table_number: orderForm.table || null,
        note: orderForm.note || null,
        items: cart.map(c => ({
          menu_item_id: c.id,
          quantity: c.qty,
          unit_price: c.price,
          subtotal: parseFloat((c.price * c.qty).toFixed(2))
        }))
      }, CAFE_ID);
      setOrderId(res.id);
      setOrderPlaced(true);
      setCart([]);
      setCartOpen(false);
    } catch (e) {
      alert(e.response?.data?.detail || "Failed to place order. Please try again.");
    } finally {
      setPlacing(false);
    }
  };

  if (orderPlaced) return (
    <div style={{ minHeight: "100vh", background: "var(--bg-app)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 32, textAlign: "center" }}>
      <div style={{ fontSize: 80, marginBottom: 24 }}>🎉</div>
      <div style={{ fontSize: 28, fontWeight: 700, color: "var(--text-primary)", marginBottom: 8 }}>Order Placed!</div>
      <div style={{ fontSize: 16, color: "var(--text-secondary)", marginBottom: 8 }}>Your order #{orderId} has been received</div>
      <div style={{ fontSize: 14, color: "#5A5E68", marginBottom: 32 }}>We'll prepare it shortly. Thank you!</div>
      <button onClick={() => setOrderPlaced(false)} style={{
        background: "var(--accent-color)", color: "#fff", border: "none",
        padding: "14px 32px", borderRadius: 50, fontWeight: 700, fontSize: 16
      }}>Order More</button>
    </div>
  );

  if (loading) return (
    <div style={{ minHeight: "100vh", background: "var(--bg-app)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: "#5A5E68", fontSize: 16 }}>Loading menu…</div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-app)", fontFamily: "'DM Sans', sans-serif", paddingBottom: 100 }}>

      <div style={{ background: "var(--bg-card)", padding: "24px 20px 20px", position: "sticky", top: 0, zIndex: 50, borderBottom: "1px solid var(--border-color)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <div style={{
            width: 40, height: 40, background: "var(--accent-color)", borderRadius: 10,
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20
          }}>☕</div>
          <div>
            <div style={{ color: "var(--text-primary)", fontWeight: 700, fontSize: 18 }}>{settings?.name || "BrewStock Cafe"}</div>
            <div style={{ color: "var(--text-secondary)", fontSize: 12 }}>Scan. Order. Enjoy.</div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
          <button onClick={() => setActiveCategory("all")} style={{
            padding: "8px 16px", borderRadius: 50, border: "none", flexShrink: 0,
            background: activeCategory === "all" ? "var(--accent-color)" : "var(--bg-hover)",
            color: activeCategory === "all" ? "#fff" : "var(--text-secondary)",
            fontWeight: 600, fontSize: 13
          }}>All</button>
          {categories.map(cat => (
            <button key={cat.id} onClick={() => setActiveCategory(String(cat.id))} style={{
              padding: "8px 16px", borderRadius: 50, border: "none", flexShrink: 0,
              background: activeCategory === String(cat.id) ? "var(--accent-color)" : "var(--bg-hover)",
              color: activeCategory === String(cat.id) ? "#fff" : "var(--text-secondary)",
              fontWeight: 600, fontSize: 13
            }}>{cat.icon} {cat.name}</button>
          ))}
        </div>
      </div>

      <div style={{ padding: "20px 16px" }}>
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", color: "#5A5E68", padding: 60 }}>No items available</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {filtered.map(item => {
              const cartItem = cart.find(c => c.id === item.id);
              const itemGST = item.price * GST_RATE;
              return (
                <div key={item.id} style={{
                  background: "var(--bg-card)", borderRadius: 16, overflow: "hidden",
                  display: "flex", border: "1px solid var(--border-color)"
                }}>
                  <div style={{
                    width: 110, flexShrink: 0,
                    background: item.image_url ? `url(${item.image_url}) center/cover` : "var(--bg-hover)",
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 36
                  }}>
                    {!item.image_url && "🍽️"}
                  </div>

                  <div style={{ flex: 1, padding: "14px 16px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15, color: "var(--text-primary)", marginBottom: 4 }}>{item.name}</div>
                      {item.description && (
                        <div style={{ fontSize: 12, color: "#5A5E68", lineHeight: 1.5, marginBottom: 8 }}>
                          {item.description.length > 70 ? item.description.slice(0, 70) + "…" : item.description}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 17, color: "var(--accent-color)" }}>{settings?.currency_symbol || "₹"}{item.price}</div>
                        <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>+{settings?.currency_symbol || "₹"}{itemGST.toFixed(0)} GST</div>
                      </div>
                      {cartItem ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <button onClick={() => updateQty(item.id, -1)} style={{
                            width: 32, height: 32, borderRadius: "50%", border: "2px solid var(--accent-color)",
                            background: "transparent", color: "var(--accent-color)", fontWeight: 700, fontSize: 18
                          }}>−</button>
                          <span style={{ fontWeight: 700, fontSize: 16, minWidth: 20, textAlign: "center", color: "var(--text-primary)" }}>{cartItem.qty}</span>
                          <button onClick={() => updateQty(item.id, 1)} style={{
                            width: 32, height: 32, borderRadius: "50%", border: "none",
                            background: "var(--accent-color)", color: "#fff", fontWeight: 700, fontSize: 18
                          }}>+</button>
                        </div>
                      ) : (
                        <button onClick={() => addToCart(item)} style={{
                          background: "var(--accent-color)", color: "#fff", border: "none",
                          padding: "8px 18px", borderRadius: 50, fontWeight: 700, fontSize: 13
                        }}>Add +</button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {cartCount > 0 && !cartOpen && (
        <div style={{ position: "fixed", bottom: 24, left: 16, right: 16, zIndex: 100 }}>
          <button onClick={() => setCartOpen(true)} style={{
            width: "100%", background: "var(--bg-card)", color: "var(--text-primary)", border: "1px solid var(--border-color)",
            padding: "16px 24px", borderRadius: 16, fontWeight: 700, fontSize: 15,
            display: "flex", justifyContent: "space-between", alignItems: "center",
            boxShadow: "var(--shadow-modal)"
          }}>
            <span style={{ background: "var(--accent-color)", borderRadius: 50, padding: "2px 10px", fontSize: 13, color: "#fff" }}>{cartCount}</span>
            <span>View Cart</span>
            <span style={{ color: "var(--accent-color)", fontWeight: 700 }}>{settings?.currency_symbol || "₹"}{total.toFixed(0)}</span>
          </button>
        </div>
      )}

      {cartOpen && (
        <div style={{ position: "fixed", inset: 0, zIndex: 200 }}>
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)" }} onClick={() => setCartOpen(false)} />
          <div style={{
            position: "absolute", bottom: 0, left: 0, right: 0,
            background: "var(--bg-card)", borderRadius: "20px 20px 0 0", border: "1px solid var(--border-color)", borderBottom: "none",
            padding: 24, maxHeight: "85vh", overflowY: "auto"
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text-primary)" }}>Your Order</div>
              <button onClick={() => setCartOpen(false)} style={{ border: "none", background: "none", fontSize: 22, color: "var(--text-secondary)" }}>✕</button>
            </div>

            {cart.map(item => (
              <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, paddingBottom: 16, borderBottom: "1px solid var(--border-color)" }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-primary)" }}>{item.name}</div>
                  <div style={{ color: "var(--accent-color)", fontWeight: 700, fontSize: 13 }}>{settings?.currency_symbol || "₹"}{item.price} each</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button onClick={() => updateQty(item.id, -1)} style={{
                    width: 30, height: 30, borderRadius: "50%", border: "1px solid var(--border-color)",
                    background: "transparent", fontWeight: 700, fontSize: 16, color: "var(--text-secondary)"
                  }}>−</button>
                  <span style={{ fontWeight: 700, minWidth: 20, textAlign: "center", color: "var(--text-primary)" }}>{item.qty}</span>
                  <button onClick={() => updateQty(item.id, 1)} style={{
                    width: 30, height: 30, borderRadius: "50%", border: "none",
                    background: "var(--accent-color)", color: "#fff", fontWeight: 700, fontSize: 16
                  }}>+</button>
                  <span style={{ minWidth: 55, textAlign: "right", fontWeight: 600, color: "#10B981" }}>{settings?.currency_symbol || "₹"}{(item.price * item.qty).toFixed(0)}</span>
                </div>
              </div>
            ))}

            <div style={{ marginBottom: 16 }}>
              <input
                placeholder="Your name (optional)"
                value={orderForm.name}
                onChange={e => setOrderForm(p => ({ ...p, name: e.target.value }))}
                style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: "1px solid var(--border-color)", fontSize: 14, outline: "none", marginBottom: 10, boxSizing: "border-box", background: "var(--bg-input)", color: "var(--text-primary)" }}
              />
              <input
                placeholder="Table number (optional)"
                value={orderForm.table}
                onChange={e => setOrderForm(p => ({ ...p, table: e.target.value }))}
                style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: "1px solid var(--border-color)", fontSize: 14, outline: "none", marginBottom: 10, boxSizing: "border-box", background: "var(--bg-input)", color: "var(--text-primary)" }}
              />
              <input
                placeholder="Any special requests? (optional)"
                value={orderForm.note}
                onChange={e => setOrderForm(p => ({ ...p, note: e.target.value }))}
                style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: "1px solid var(--border-color)", fontSize: 14, outline: "none", boxSizing: "border-box", background: "var(--bg-input)", color: "var(--text-primary)" }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Subtotal</span>
              <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>{settings?.currency_symbol || "₹"}{subtotal.toFixed(0)}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
              <span style={{ color: "var(--text-secondary)", fontSize: 13 }}>GST (5%)</span>
              <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>{settings?.currency_symbol || "₹"}{gst.toFixed(0)}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16, paddingTop: 12, borderTop: "1px solid var(--border-color)" }}>
              <span style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)" }}>Total</span>
              <span style={{ fontWeight: 700, fontSize: 20, color: "var(--accent-color)" }}>{settings?.currency_symbol || "₹"}{total.toFixed(0)}</span>
            </div>
            <button onClick={placeOrder} disabled={placing} style={{
              width: "100%", background: placing ? "#9CA3AF" : "var(--accent-color)",
              color: "#fff", border: "none", padding: "16px", borderRadius: 14,
              fontWeight: 700, fontSize: 16
            }}>{placing ? "Placing Order…" : "Place Order 🚀"}</button>
          </div>
        </div>
      )}
    </div>
  );
}