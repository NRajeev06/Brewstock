import { useEffect, useState } from "react";
import { createOrder, getTables, updateTable, getDailySettlement, searchCustomerByPhone, createCustomer, getMenuCategories, getMenuItems } from "../api";
import Modal from "../components/Modal";
import toast from "react-hot-toast";

const GST_RATE = 0.05;

export default function POS({ settings, setPage }) {
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [tables, setTables] = useState([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [cart, setCart] = useState([]);
  const [orderType, setOrderType] = useState("dine_in");
  const [selectedTable, setSelectedTable] = useState(null);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [customer, setCustomer] = useState("");
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);

  // Settlement modal states
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [settlementData, setSettlementData] = useState(null);
  const [loadingSettlement, setLoadingSettlement] = useState(false);
  const [openingFloat, setOpeningFloat] = useState("1000");

  // Customer CRM & Loyalty states
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustEmail, setNewCustEmail] = useState("");
  const [pointsToRedeem, setPointsToRedeem] = useState(0);

  // Discount & Service Charge states
  const [discountType, setDiscountType] = useState("none"); // "percent", "fixed", "none"
  const [discountVal, setDiscountVal] = useState(0);
  const [serviceChargeRate, setServiceChargeRate] = useState(0); // 0 or 0.05
  const [showDiscountModal, setShowDiscountModal] = useState(false);

  const load = () => {
    Promise.all([
      getMenuCategories(),
      getMenuItems(),
      getTables(),
    ]).then(([cats, menuItems, tbls]) => {
      setCategories(cats);
      setItems(menuItems.filter(i => i.is_available));
      setTables(tbls);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleOpenSettlement = () => {
    setLoadingSettlement(true);
    setShowSettlementModal(true);
    getDailySettlement()
      .then(setSettlementData)
      .finally(() => setLoadingSettlement(false));
  };

  const handleLookupCustomer = async () => {
    if (!customerPhone.trim()) return toast.error("Enter a phone number");
    try {
      const cust = await searchCustomerByPhone(customerPhone.trim());
      setSelectedCustomer(cust);
      setCustomer(cust.name);
      toast.success(`Customer ${cust.name} selected (${cust.loyalty_points} Pts)`);
    } catch (e) {
      toast.error("Customer not found. Enter details to create new profile.");
      setShowAddCustomerModal(true);
    }
  };

  const handleCreateNewCustomer = async (e) => {
    e.preventDefault();
    if (!newCustName.trim() || !customerPhone.trim()) return toast.error("Name and Phone required");
    try {
      const cust = await createCustomer({
        name: newCustName.trim(),
        phone: customerPhone.trim(),
        email: newCustEmail.trim() || null
      });
      setSelectedCustomer(cust);
      setCustomer(cust.name);
      setShowAddCustomerModal(false);
      toast.success(`Created customer profile for ${cust.name}! 🎉`);
    } catch (err) {
      toast.error("Failed to create customer profile");
    }
  };

  const currencySymbol = settings?.currency_symbol || "₹";

  const filtered = items.filter(i => {
    const matchCat = activeCategory === "all" || i.category_id === parseInt(activeCategory);
    const matchSearch = i.name.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  const addToCart = (item) => {
    setCart(prev => {
      const exists = prev.find(c => c.id === item.id);
      if (exists) return prev.map(c => c.id === item.id ? { ...c, qty: c.qty + 1 } : c);
      return [...prev, { ...item, qty: 1 }];
    });
    toast.success(`Added ${item.name} to order`, { id: `cart-${item.id}`, duration: 1200 });
  };

  const updateQty = (id, delta) => {
    setCart(prev => prev.map(c => c.id === id ? { ...c, qty: c.qty + delta } : c).filter(c => c.qty > 0));
  };

  const subtotal = cart.reduce((s, c) => s + c.price * c.qty, 0);

  let discountAmt = 0;
  if (discountType === "percent") {
    discountAmt = (subtotal * parseFloat(discountVal || 0)) / 100;
  } else if (discountType === "fixed") {
    discountAmt = parseFloat(discountVal || 0);
  }
  discountAmt = Math.min(subtotal, Math.max(0, discountAmt));

  const serviceChargeAmt = (subtotal - discountAmt) * parseFloat(serviceChargeRate || 0);
  const taxableAmount = Math.max(0, subtotal - discountAmt + serviceChargeAmt);
  const gst = taxableAmount * GST_RATE;

  const pointsRedeemedAmt = Math.min(selectedCustomer?.loyalty_points || 0, parseFloat(pointsToRedeem || 0));
  const finalTotal = Math.max(0, taxableAmount + gst - pointsRedeemedAmt);
  const pointsEarned = Math.max(0, Math.floor(Math.max(0, subtotal - discountAmt) / 100));

  const printKOT = (newOrder, cartItems, currentOrderType, currentSelectedTable, currentCustomer, currentNote) => {
    const nowStr = new Date().toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
    const orderId = newOrder?.id || "NEW";
    const tableStr = currentOrderType === "dine_in" ? (currentSelectedTable?.name || "Table") : "TAKEAWAY";
    const cafeName = settings?.name || "BrewStock Café";

    const content = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>KOT - Order #${orderId}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            font-family: 'Courier New', Courier, monospace;
            font-size: 13px;
            width: 280px;
            margin: 0 auto;
            padding: 12px;
            color: #000;
            background: #fff;
          }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .line { border-top: 2px dashed #000; margin: 8px 0; }
          .row { display: flex; justify-content: space-between; margin: 5px 0; font-size: 14px; }
          .big-hdr { font-size: 18px; font-weight: bold; text-transform: uppercase; margin-bottom: 4px; }
          @media print {
            body { width: 80mm; padding: 4px; }
          }
        </style>
      </head>
      <body>
        <div class="center bold big-hdr">${cafeName}</div>
        <div class="center bold" style="font-size: 14px; letter-spacing: 1px;">*** KITCHEN ORDER TICKET (KOT) ***</div>
        <div class="line"></div>

        <div style="font-size: 14px;" class="bold">KOT ORDER #: ${orderId}</div>
        <div>DATE/TIME: ${nowStr}</div>
        <div>ORDER TYPE: <span class="bold">${currentOrderType === "dine_in" ? `DINE IN (${tableStr})` : "TAKEAWAY"}</span></div>
        ${currentCustomer ? `<div>CUSTOMER: ${currentCustomer}</div>` : ""}
        
        <div class="line"></div>

        <div class="row bold" style="border-bottom: 1px solid #000; padding-bottom: 4px;">
          <span>QTY & ITEM NAME</span>
        </div>

        ${cartItems.map(item => `
          <div class="row bold" style="margin: 6px 0;">
            <span style="font-size: 15px;">${item.qty}x ${item.name}</span>
          </div>
        `).join("")}

        ${currentNote ? `
          <div class="line"></div>
          <div class="bold" style="font-size: 13px;">INSTRUCTIONS:</div>
          <div style="font-size: 13px; font-style: italic;">${currentNote}</div>
        ` : ""}

        <div class="line"></div>

        <div class="center bold" style="margin-top: 8px; font-size: 12px;">
          *** FOR KITCHEN USE ONLY ***
        </div>
      </body>
      </html>
    `;

    let iframe = document.getElementById("kot-print-iframe");
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.id = "kot-print-iframe";
      iframe.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:400px;height:600px;border:none;";
      document.body.appendChild(iframe);
    }

    iframe.onload = () => {
      setTimeout(() => {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      }, 250);
    };

    iframe.srcdoc = content;
  };

  const placeOrder = async () => {
    if (cart.length === 0) return;
    if (orderType === "dine_in" && !selectedTable) {
      setShowTablePicker(true);
      return;
    }
    setPlacing(true);
    try {
      const newOrder = await createOrder({
        customer_name: customer || (selectedCustomer ? selectedCustomer.name : null),
        customer_id: selectedCustomer ? selectedCustomer.id : null,
        table_id: orderType === "dine_in" ? selectedTable?.id : null,
        table_number: orderType === "dine_in" ? selectedTable?.name : null,
        discount_amount: parseFloat(discountAmt.toFixed(2)),
        discount_type: discountType,
        discount_value: parseFloat(discountVal || 0),
        service_charge_amount: parseFloat(serviceChargeAmt.toFixed(2)),
        loyalty_points_redeemed: parseInt(pointsRedeemedAmt || 0),
        note: `${orderType === "takeaway" ? "TAKEAWAY" : "DINE IN"}${note ? " — " + note : ""}`,
        items: cart.map(c => ({
          menu_item_id: c.id,
          quantity: c.qty,
          unit_price: c.price,
          subtotal: parseFloat((c.price * c.qty).toFixed(2))
        }))
      });

      if (orderType === "dine_in" && selectedTable?.id) {
        await updateTable(selectedTable.id, { status: "occupied" }).catch(() => {});
      }

      printKOT(newOrder, cart, orderType, selectedTable, customer, note);

      toast.success("Order placed & KOT printed! 🎉");
      setCart([]);
      setCustomer("");
      setSelectedCustomer(null);
      setCustomerPhone("");
      setDiscountType("none");
      setDiscountVal(0);
      setServiceChargeRate(0);
      setPointsToRedeem(0);
      setNote("");
      setSelectedTable(null);
      load();

      if (setPage) {
        setPage("orders");
      }
    } catch (e) {
      toast.error(e.response?.data?.detail || "Failed to place order");
    } finally {
      setPlacing(false);
    }
  };

  if (loading) return (
    <div style={{ height: "100%", background: "var(--bg-app)", display: "flex", alignItems: "center", justifyContent: "center", color: "#5A5E68" }}>
      Loading POS…
    </div>
  );

  const availableTables = tables.filter(t => t.status === "available");

  return (
    <div style={{ display: "flex", height: "100%", background: "var(--bg-app)", overflow: "hidden" }}>

      {/* Left — Menu */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

        {/* Top bar */}
        <div style={{ background: "var(--bg-card)", padding: "14px 20px", display: "flex", gap: 12, alignItems: "center", borderBottom: "1px solid var(--border-color)" }}>
          <div style={{ display: "flex", background: "var(--bg-app)", borderRadius: 10, padding: 4, gap: 4 }}>
            {["dine_in", "takeaway"].map(type => (
              <button key={type} onClick={() => { setOrderType(type); if (type === "takeaway") setSelectedTable(null); }} style={{
                padding: "8px 16px", borderRadius: 8, border: "none", fontWeight: 700, fontSize: 13,
                background: orderType === type ? "var(--accent-color)" : "transparent",
                color: orderType === type ? "#fff" : "#5A5E68"
              }}>{type === "dine_in" ? "🪑 Dine In" : "🥡 Takeaway"}</button>
            ))}
          </div>

          {orderType === "dine_in" && (
            <button onClick={() => setShowTablePicker(true)} style={{
              padding: "9px 16px", borderRadius: 10,
              border: `1px solid ${selectedTable ? "var(--accent-color)" : "var(--border-color)"}`,
              background: selectedTable ? "rgba(249,115,22,0.12)" : "var(--bg-app)",
              color: selectedTable ? "var(--accent-color)" : "var(--text-secondary)", fontSize: 13, fontWeight: 600
            }}>
              {selectedTable ? `🪑 ${selectedTable.name}` : "Select Table"}
            </button>
          )}

          <input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="Customer name"
            style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid var(--border-color)", background: "var(--bg-app)", color: "var(--text-primary)", fontSize: 13, outline: "none", flex: 1 }} />

          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="🔍 Search menu…"
            style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid var(--border-color)", background: "var(--bg-app)", color: "var(--text-primary)", fontSize: 13, outline: "none", width: 160 }} />

          {/* Daily Settlement Button */}
          <button
            onClick={handleOpenSettlement}
            style={{
              padding: "9px 16px", borderRadius: 10, border: "1px solid rgba(139,92,246,0.3)",
              background: "rgba(139,92,246,0.12)", color: "#8B5CF6", fontSize: 13, fontWeight: 700,
              display: "flex", alignItems: "center", gap: 6, cursor: "pointer", whiteSpace: "nowrap"
            }}
            title="End of Day POS Counter Settlement & Z-Report"
          >
            📊 Settlement
          </button>
        </div>

        {/* Categories */}
        <div style={{ display: "flex", gap: 8, padding: "12px 20px", background: "var(--bg-card)", overflowX: "auto", borderBottom: "1px solid var(--border-color)" }}>
          {[{ id: "all", name: `All (${items.length})`, icon: "🍽️" }, ...categories].map(cat => (
            <button key={cat.id} onClick={() => setActiveCategory(String(cat.id))} style={{
              padding: "8px 18px", borderRadius: 50, border: "none", flexShrink: 0,
              background: activeCategory === String(cat.id) ? "var(--accent-color)" : "var(--bg-hover)",
              color: activeCategory === String(cat.id) ? "#fff" : "var(--text-secondary)",
              fontWeight: 600, fontSize: 13
            }}>{cat.icon} {cat.name}</button>
          ))}
        </div>

        {/* Menu Grid */}
        <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
          {filtered.length === 0 ? (
            <div style={{ textAlign: "center", color: "#5A5E68", padding: 60 }}>No items found</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 12 }}>
              {filtered.map(item => {
                const cartItem = cart.find(c => c.id === item.id);
                return (
                  <div key={item.id} onClick={() => addToCart(item)} style={{
                    background: "var(--bg-card)", borderRadius: 14, overflow: "hidden",
                    border: cartItem ? "2px solid var(--accent-color)" : "2px solid var(--border-color)",
                    cursor: "pointer", transition: "all 0.15s", position: "relative"
                  }}>
                    <div style={{ position: "absolute", top: 8, left: 8, width: 8, height: 8, borderRadius: "50%", background: "#10B981" }} />
                    {cartItem && (
                      <div style={{ position: "absolute", top: 8, right: 8, background: "var(--accent-color)", color: "#fff", borderRadius: 50, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 12 }}>
                        {cartItem.qty}
                      </div>
                    )}
                    <div style={{
                      height: 100, background: item.image_url ? `url(${item.image_url}) center/cover` : "var(--bg-hover)",
                      display: "flex", alignItems: "center", justifyContent: "center", fontSize: 36
                    }}>
                      {!item.image_url && "🍽️"}
                    </div>
                    <div style={{ padding: "10px 12px" }}>
                      <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-primary)", marginBottom: 4, lineHeight: 1.3 }}>
                        {item.name.length > 18 ? item.name.slice(0, 18) + "…" : item.name}
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 15, color: "var(--accent-color)" }}>{currencySymbol}{item.price}</div>
                      <div style={{ fontSize: 10, color: "#5A5E68" }}>+{currencySymbol}{(item.price * GST_RATE).toFixed(0)} GST</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right — Cart */}
      <div style={{ width: 340, background: "var(--bg-card)", display: "flex", flexDirection: "column", borderLeft: "1px solid var(--border-color)" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border-color)" }}>
          <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)" }}>Current Order</div>
          {orderType === "dine_in" && selectedTable && <div style={{ fontSize: 12, color: "var(--accent-color)", marginTop: 2 }}>🪑 {selectedTable.name}</div>}
          {orderType === "takeaway" && <div style={{ fontSize: 12, color: "#3B82F6", marginTop: 2 }}>🥡 Takeaway</div>}
        </div>

        {/* Customer CRM & Loyalty Lookup Box */}
        <div style={{ padding: "10px 14px", background: "var(--bg-input)", borderBottom: "1px solid var(--border-color)" }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input
              type="text"
              value={customerPhone}
              onChange={e => setCustomerPhone(e.target.value)}
              placeholder="📱 Customer Phone #..."
              style={{ flex: 1, padding: "7px 10px", borderRadius: 8, border: "1px solid var(--border-color)", background: "var(--bg-card)", color: "var(--text-primary)", fontSize: 12, outline: "none" }}
            />
            <button onClick={handleLookupCustomer} style={{ padding: "7px 12px", borderRadius: 8, border: "none", background: "var(--accent-color)", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}>
              Lookup
            </button>
          </div>

          {selectedCustomer ? (
            <div style={{ marginTop: 8, padding: 8, borderRadius: 8, background: "rgba(249,115,22,0.12)", border: "1px solid rgba(249,115,22,0.3)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text-primary)" }}>👤 {selectedCustomer.name}</div>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#F59E0B" }}>🌟 {selectedCustomer.loyalty_points} Pts</div>
              </div>
              {selectedCustomer.loyalty_points > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                  <input
                    type="number"
                    value={pointsToRedeem}
                    onChange={e => setPointsToRedeem(Math.min(selectedCustomer.loyalty_points, Math.max(0, parseInt(e.target.value || 0))))}
                    placeholder="Pts"
                    style={{ width: 60, padding: "4px 6px", borderRadius: 6, border: "1px solid var(--border-color)", background: "var(--bg-card)", color: "var(--text-primary)", fontSize: 11 }}
                  />
                  <button onClick={() => setPointsToRedeem(selectedCustomer.loyalty_points)} style={{ background: "#F59E0B", color: "#fff", border: "none", padding: "4px 8px", borderRadius: 6, fontSize: 10, fontWeight: 700, cursor: "pointer" }}>Max</button>
                  <span style={{ fontSize: 10, color: "var(--text-secondary)" }}>(-{currencySymbol}{pointsRedeemedAmt})</span>
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px" }}>
          {cart.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: "50px 20px" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>🛒</div>
              <div style={{ fontSize: 14, color: "var(--text-secondary)" }}>Cart is empty</div>
              <div style={{ fontSize: 12, marginTop: 4, color: "var(--text-secondary)" }}>Tap products to add to order</div>
            </div>
          ) : cart.map(item => (
            <div key={item.id} style={{ marginBottom: 10, padding: "10px 12px", background: "var(--bg-app)", borderRadius: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text-primary)", flex: 1, paddingRight: 8 }}>{item.name}</div>
                <div style={{ color: "#10B981", fontWeight: 700, fontSize: 13 }}>{currencySymbol}{(item.price * item.qty).toFixed(0)}</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button onClick={() => updateQty(item.id, -1)} style={{ width: 26, height: 26, borderRadius: "50%", border: "1px solid var(--border-color)", background: "transparent", color: "var(--text-secondary)", fontWeight: 700 }}>−</button>
                <span style={{ color: "var(--text-primary)", fontWeight: 700, minWidth: 16, textAlign: "center" }}>{item.qty}</span>
                <button onClick={() => updateQty(item.id, 1)} style={{ width: 26, height: 26, borderRadius: "50%", border: "none", background: "var(--accent-color)", color: "#fff", fontWeight: 700 }}>+</button>
                <span style={{ color: "var(--text-secondary)", fontSize: 11, marginLeft: 4 }}>{currencySymbol}{item.price} each</span>
              </div>
            </div>
          ))}
        </div>

        {cart.length > 0 && (
          <div style={{ padding: "0 16px 10px" }}>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="Order note…"
              style={{ width: "100%", padding: "8px 12px", borderRadius: 10, border: "1px solid var(--border-color)", background: "var(--bg-app)", color: "var(--text-primary)", fontSize: 12, outline: "none", boxSizing: "border-box" }} />
          </div>
        )}

        <div style={{ padding: "14px 16px", borderTop: "1px solid var(--border-color)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ color: "var(--text-secondary)", fontSize: 12 }}>Subtotal</span>
            <span style={{ color: "var(--text-primary)", fontWeight: 600, fontSize: 13 }}>{currencySymbol}{subtotal.toFixed(0)}</span>
          </div>

          {/* Discount Action & Breakdown */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ color: "var(--text-secondary)", fontSize: 12 }}>Discount</span>
              <button onClick={() => setShowDiscountModal(true)} style={{ background: "rgba(249,115,22,0.12)", color: "var(--accent-color)", border: "1px solid rgba(249,115,22,0.3)", borderRadius: 6, padding: "2px 6px", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>
                {discountType === "none" ? "+ Apply" : `${discountVal}${discountType === "percent" ? "%" : currencySymbol}`}
              </button>
            </div>
            {discountAmt > 0 && (
              <span style={{ color: "#EF4444", fontWeight: 700, fontSize: 13 }}>−{currencySymbol}{discountAmt.toFixed(0)}</span>
            )}
          </div>

          {/* Service Charge Toggle */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ color: "var(--text-secondary)", fontSize: 12 }}>Service Charge</span>
              <button onClick={() => setServiceChargeRate(serviceChargeRate === 0 ? 0.05 : 0)} style={{ background: serviceChargeRate > 0 ? "rgba(16,185,129,0.12)" : "var(--bg-input)", color: serviceChargeRate > 0 ? "#10B981" : "var(--text-secondary)", border: "1px solid var(--border-color)", borderRadius: 6, padding: "2px 6px", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>
                {serviceChargeRate > 0 ? "5% Active" : "Off"}
              </button>
            </div>
            {serviceChargeAmt > 0 && (
              <span style={{ color: "#10B981", fontWeight: 600, fontSize: 13 }}>+{currencySymbol}{serviceChargeAmt.toFixed(0)}</span>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ color: "var(--text-secondary)", fontSize: 12 }}>GST (5%)</span>
            <span style={{ color: "var(--text-primary)", fontWeight: 600, fontSize: 13 }}>{currencySymbol}{gst.toFixed(0)}</span>
          </div>

          {pointsRedeemedAmt > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ color: "#F59E0B", fontSize: 12, fontWeight: 600 }}>🌟 Points Redeemed ({pointsToRedeem} Pts)</span>
              <span style={{ color: "#F59E0B", fontWeight: 700, fontSize: 13 }}>−{currencySymbol}{pointsRedeemedAmt.toFixed(0)}</span>
            </div>
          )}

          {selectedCustomer && pointsEarned > 0 && (
            <div style={{ fontSize: 10, color: "#10B981", fontWeight: 700, marginBottom: 8, textAlign: "right" }}>
              🎉 Earns +{pointsEarned} Loyalty Pts
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, paddingTop: 10, borderTop: "1px solid var(--border-color)" }}>
            <span style={{ color: "var(--text-primary)", fontWeight: 700, fontSize: 15 }}>Total</span>
            <span style={{ color: "var(--accent-color)", fontWeight: 800, fontSize: 20 }}>{currencySymbol}{finalTotal.toFixed(0)}</span>
          </div>
          
          <button onClick={placeOrder} disabled={placing || cart.length === 0} style={{
            width: "100%", background: cart.length === 0 ? "var(--bg-hover)" : "var(--accent-color)",
            color: cart.length === 0 ? "var(--text-secondary)" : "#fff", border: "none",
            padding: "13px", borderRadius: 12, fontWeight: 700, fontSize: 14
          }}>{placing ? "Placing…" : `Place Order • ${currencySymbol}${finalTotal.toFixed(0)}`}</button>
          {cart.length > 0 && (
            <button onClick={() => { setCart([]); setSelectedCustomer(null); setDiscountType("none"); setDiscountVal(0); setServiceChargeRate(0); setPointsToRedeem(0); }} style={{
              width: "100%", background: "transparent", color: "var(--text-secondary)",
              border: "none", padding: "8px", fontSize: 12, marginTop: 4
            }}>Clear Order</button>
          )}
        </div>
      </div>

      {/* Discount Modal */}
      {showDiscountModal && (
        <Modal title="Apply Bill Discount" onClose={() => setShowDiscountModal(false)} width={420}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>Preset Discounts</label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 6 }}>
                {[
                  { label: "10% Staff", type: "percent", val: 10 },
                  { label: "15% Happy Hour", type: "percent", val: 15 },
                  { label: "20% VIP", type: "percent", val: 20 },
                ].map(opt => (
                  <button key={opt.label} onClick={() => { setDiscountType(opt.type); setDiscountVal(opt.val); setShowDiscountModal(false); }} style={{ padding: 10, borderRadius: 10, border: "1px solid var(--border-color)", background: "var(--bg-input)", color: "var(--text-primary)", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>Custom Discount</label>
              <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                <select value={discountType} onChange={e => setDiscountType(e.target.value)} style={{ padding: "10px", borderRadius: 8, border: "1px solid var(--border-color)", background: "var(--bg-input)", color: "var(--text-primary)", fontSize: 13 }}>
                  <option value="none">No Discount</option>
                  <option value="percent">Percentage (%)</option>
                  <option value="fixed">Fixed Amount ({currencySymbol})</option>
                </select>
                {discountType !== "none" && (
                  <input
                    type="number"
                    value={discountVal}
                    onChange={e => setDiscountVal(e.target.value)}
                    placeholder="Value"
                    style={{ flex: 1, padding: "10px", borderRadius: 8, border: "1px solid var(--border-color)", background: "var(--bg-input)", color: "var(--text-primary)", fontSize: 13 }}
                  />
                )}
              </div>
            </div>

            <button onClick={() => setShowDiscountModal(false)} style={{ background: "var(--accent-color)", color: "#fff", border: "none", padding: 12, borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
              Apply Discount
            </button>
          </div>
        </Modal>
      )}

      {/* Add Customer Modal */}
      {showAddCustomerModal && (
        <Modal title="Create Customer Profile" onClose={() => setShowAddCustomerModal(false)} width={400}>
          <form onSubmit={handleCreateNewCustomer} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>Full Name</label>
              <input value={newCustName} onChange={e => setNewCustName(e.target.value)} placeholder="Customer Name" required style={{ width: "100%", padding: "10px", borderRadius: 8, border: "1px solid var(--border-color)", background: "var(--bg-input)", color: "var(--text-primary)", fontSize: 13, outline: "none", marginTop: 4, boxSizing: "border-box" }} />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>Phone Number</label>
              <input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="Mobile Number" required style={{ width: "100%", padding: "10px", borderRadius: 8, border: "1px solid var(--border-color)", background: "var(--bg-input)", color: "var(--text-primary)", fontSize: 13, outline: "none", marginTop: 4, boxSizing: "border-box" }} />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>Email (Optional)</label>
              <input value={newCustEmail} onChange={e => setNewCustEmail(e.target.value)} placeholder="Email address" style={{ width: "100%", padding: "10px", borderRadius: 8, border: "1px solid var(--border-color)", background: "var(--bg-input)", color: "var(--text-primary)", fontSize: 13, outline: "none", marginTop: 4, boxSizing: "border-box" }} />
            </div>
            <button type="submit" style={{ background: "var(--accent-color)", color: "#fff", border: "none", padding: 12, borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer", marginTop: 6 }}>
              Save & Link to Order
            </button>
          </form>
        </Modal>
      )}

      {/* Table Picker Modal */}
      {showTablePicker && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300 }} onClick={() => setShowTablePicker(false)}>
          <div style={{ background: "var(--bg-card)", borderRadius: 18, padding: 28, width: 480, border: "1px solid var(--border-color)" }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 20 }}>
              <div style={{ fontWeight: 700, fontSize: 17, color: "var(--text-primary)" }}>Select a Table</div>
              <button onClick={() => setShowTablePicker(false)} style={{ border: "none", background: "none", color: "var(--text-secondary)", fontSize: 20 }}>✕</button>
            </div>
            {tables.length === 0 ? (
              <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: "30px 10px", lineHeight: 1.6 }}>
                <div style={{ fontSize: 36, marginBottom: 8 }}>🪑</div>
                <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)" }}>No tables found in system</div>
                <div style={{ fontSize: 13, marginTop: 4, color: "var(--text-secondary)" }}>
                  Please create tables in the <strong>Tables</strong> tab or switch order to <strong>Takeaway</strong>.
                </div>
                {setPage && (
                  <button onClick={() => { setShowTablePicker(false); setPage("tables"); }} style={{
                    marginTop: 16, background: "var(--accent-color)", color: "#fff", border: "none",
                    padding: "10px 20px", borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: "pointer"
                  }}>
                    Go to Tables Page
                  </button>
                )}
              </div>
            ) : availableTables.length === 0 ? (
              <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: "30px 10px", lineHeight: 1.6 }}>
                <div style={{ fontSize: 36, marginBottom: 8 }}>🔴</div>
                <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)" }}>All tables are occupied or reserved</div>
                <div style={{ fontSize: 13, marginTop: 4, color: "var(--text-secondary)" }}>
                  Clear a table in the <strong>Tables</strong> tab, or switch order to <strong>Takeaway</strong>.
                </div>
                {setPage && (
                  <button onClick={() => { setShowTablePicker(false); setPage("tables"); }} style={{
                    marginTop: 16, background: "var(--bg-hover)", color: "var(--text-primary)", border: "1px solid var(--border-color)",
                    padding: "10px 20px", borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: "pointer"
                  }}>
                    Manage Tables
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                {availableTables.map(t => (
                  <button key={t.id} onClick={() => { setSelectedTable(t); setShowTablePicker(false); }} style={{
                    padding: "16px 10px", borderRadius: 12, border: "1px solid var(--border-color)",
                    background: "var(--bg-app)", color: "var(--text-primary)", fontWeight: 700, fontSize: 14,
                    cursor: "pointer"
                  }}>
                    🪑 {t.name}
                    <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 400, marginTop: 2 }}>{t.capacity} seats</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Daily Settlement Modal */}
      {showSettlementModal && (
        <Modal
          title="📊 POS Daily Counter Settlement (Z-Report)"
          onClose={() => setShowSettlementModal(false)}
          width={640}
        >
          {loadingSettlement || !settlementData ? (
            <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: 40 }}>
              Loading POS counter settlement data…
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>

              {/* Date & Shift Timestamp Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 12, borderBottom: "1px solid var(--border-color)" }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>
                    Settlement Date
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: "var(--text-primary)", marginTop: 2 }}>
                    {settlementData.settlement_date}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>Shift Hours</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "var(--accent-color)" }}>
                    {settlementData.first_order_time} — {settlementData.last_order_time}
                  </div>
                </div>
              </div>

              {/* Key Stat Grid */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
                <div style={{ background: "var(--bg-input)", borderRadius: 12, padding: "12px 14px", border: "1px solid var(--border-color)" }}>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600 }}>TOTAL REVENUE</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: "#10B981", marginTop: 4 }}>{currencySymbol}{settlementData.total_revenue.toFixed(2)}</div>
                </div>
                <div style={{ background: "var(--bg-input)", borderRadius: 12, padding: "12px 14px", border: "1px solid var(--border-color)" }}>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600 }}>TOTAL ORDERS</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: "var(--text-primary)", marginTop: 4 }}>{settlementData.total_orders}</div>
                </div>
                <div style={{ background: "var(--bg-input)", borderRadius: 12, padding: "12px 14px", border: "1px solid var(--border-color)" }}>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600 }}>AVG BILL</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: "#3B82F6", marginTop: 4 }}>{currencySymbol}{settlementData.avg_bill.toFixed(2)}</div>
                </div>
                <div style={{ background: "var(--bg-input)", borderRadius: 12, padding: "12px 14px", border: "1px solid var(--border-color)" }}>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600 }}>COMPLETED</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: "#8B5CF6", marginTop: 4 }}>{settlementData.completed_orders}</div>
                </div>
              </div>

              {/* Payment Breakdown & Cash Reconciliation */}
              <div style={{ background: "var(--bg-input)", borderRadius: 14, padding: 16, border: "1px solid var(--border-color)" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>
                  💵 Payment Breakdown & Cash Drawer
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 14 }}>
                  <div style={{ padding: 10, borderRadius: 10, background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.2)" }}>
                    <div style={{ fontSize: 11, color: "#10B981", fontWeight: 700 }}>💵 CASH SALES</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#10B981", marginTop: 4 }}>{currencySymbol}{settlementData.cash_revenue.toFixed(2)}</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: "rgba(59,130,246,0.1)", border: "1px solid rgba(59,130,246,0.2)" }}>
                    <div style={{ fontSize: 11, color: "#3B82F6", fontWeight: 700 }}>💳 CARD SALES</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#3B82F6", marginTop: 4 }}>{currencySymbol}{settlementData.card_revenue.toFixed(2)}</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: "rgba(139,92,246,0.1)", border: "1px solid rgba(139,92,246,0.2)" }}>
                    <div style={{ fontSize: 11, color: "#8B5CF6", fontWeight: 700 }}>📱 UPI SALES</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#8B5CF6", marginTop: 4 }}>{currencySymbol}{settlementData.upi_revenue.toFixed(2)}</div>
                  </div>
                </div>

                {/* Cash Drawer Calculator */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, paddingTop: 12, borderTop: "1px solid var(--border-color)" }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600 }}>Opening Cash Float ({currencySymbol})</label>
                    <input
                      type="number"
                      value={openingFloat}
                      onChange={e => setOpeningFloat(e.target.value)}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border-color)", background: "var(--bg-card)", color: "var(--text-primary)", fontSize: 13, outline: "none", marginTop: 4 }}
                    />
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600 }}>EXPECTED CASH IN DRAWER</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: "#10B981", marginTop: 4 }}>
                      {currencySymbol}{(parseFloat(openingFloat || 0) + settlementData.cash_revenue).toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Order Types */}
              <div style={{ background: "var(--bg-input)", borderRadius: 12, padding: 14, border: "1px solid var(--border-color)" }}>
                <div style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 700, textTransform: "uppercase", marginBottom: 8 }}>Order Type Breakdown</div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--border-color)", fontSize: 13 }}>
                  <span>🪑 Dine In Orders</span>
                  <span style={{ fontWeight: 700 }}>{settlementData.dine_in_orders}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 13 }}>
                  <span>🥡 Takeaway Orders</span>
                  <span style={{ fontWeight: 700 }}>{settlementData.takeaway_orders}</span>
                </div>
              </div>

              {/* Modal Buttons */}
              <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
                <button
                  onClick={handlePrintSettlement}
                  style={{
                    flex: 1, padding: "12px", borderRadius: 10, border: "none",
                    background: "#3B82F6", color: "#fff", fontWeight: 700, fontSize: 14,
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer"
                  }}
                >
                  🖨️ Print Settlement Report (Z-Report)
                </button>
                <button
                  onClick={() => setShowSettlementModal(false)}
                  style={{
                    padding: "12px 24px", borderRadius: 10, border: "1px solid var(--border-color)",
                    background: "var(--bg-input)", color: "var(--text-primary)", fontWeight: 600, fontSize: 14, cursor: "pointer"
                  }}
                >
                  Close
                </button>
              </div>

            </div>
          )}
        </Modal>
      )}

      {/* Hidden Printable Receipt for Z-Report */}
      {settlementData && (
        <div id="printable-settlement-receipt" className="print-receipt-element">
          <div style={{ textAlign: "center", marginBottom: 12 }}>
            <div style={{ fontSize: 18, fontWeight: "bold" }}>{settings?.name || "BREWSTOCK CAFÉ POS"}</div>
            <div style={{ fontSize: 14, fontWeight: "bold", marginTop: 4 }}>*** DAILY POS SETTLEMENT REPORT ***</div>
            <div style={{ fontSize: 12 }}>-----------------------------------------</div>
          </div>
          <div style={{ fontSize: 12, marginBottom: 10 }}>
            <div>DATE: {settlementData.settlement_date}   TIME: {settlementData.settlement_time.split(" ")[1]}</div>
            <div>REPORT TYPE: Z-Report (Shift End)</div>
            <div>CASHIER/ADMIN: Owner</div>
            <div>SHIFT HOURS: {settlementData.first_order_time} - {settlementData.last_order_time}</div>
          </div>
          <div style={{ fontSize: 12 }}>-----------------------------------------</div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0" }}>
            <span>GROSS REVENUE:</span>
            <span style={{ fontWeight: "bold" }}>{currencySymbol}{settlementData.total_revenue.toFixed(2)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0" }}>
            <span>TOTAL ORDERS:</span>
            <span>{settlementData.total_orders}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0" }}>
            <span>COMPLETED ORDERS:</span>
            <span>{settlementData.completed_orders}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0" }}>
            <span>AVERAGE TICKET:</span>
            <span>{currencySymbol}{settlementData.avg_bill.toFixed(2)}</span>
          </div>
          <div style={{ fontSize: 12 }}>-----------------------------------------</div>
          <div style={{ fontWeight: "bold", margin: "6px 0 4px" }}>PAYMENT METHOD BREAKDOWN:</div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "2px 0" }}>
            <span>CASH SALES:</span>
            <span>{currencySymbol}{settlementData.cash_revenue.toFixed(2)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "2px 0" }}>
            <span>CARD SALES:</span>
            <span>{currencySymbol}{settlementData.card_revenue.toFixed(2)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "2px 0" }}>
            <span>UPI SALES:</span>
            <span>{currencySymbol}{settlementData.upi_revenue.toFixed(2)}</span>
          </div>
          <div style={{ fontSize: 12 }}>-----------------------------------------</div>
          <div style={{ fontWeight: "bold", margin: "6px 0 4px" }}>CASH DRAWER RECONCILIATION:</div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "2px 0" }}>
            <span>OPENING FLOAT:</span>
            <span>{currencySymbol}{parseFloat(openingFloat || 0).toFixed(2)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "2px 0" }}>
            <span>CASH SALES:</span>
            <span>+{currencySymbol}{settlementData.cash_revenue.toFixed(2)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", fontWeight: "bold" }}>
            <span>EXPECTED CASH IN DRAWER:</span>
            <span>={currencySymbol}{(parseFloat(openingFloat || 0) + settlementData.cash_revenue).toFixed(2)}</span>
          </div>
          <div style={{ fontSize: 12 }}>-----------------------------------------</div>
          <div style={{ fontWeight: "bold", margin: "6px 0 4px" }}>ORDER TYPES:</div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "2px 0" }}>
            <span>DINE IN ORDERS:</span>
            <span>{settlementData.dine_in_orders}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "2px 0" }}>
            <span>TAKEAWAY ORDERS:</span>
            <span>{settlementData.takeaway_orders}</span>
          </div>
          <div style={{ fontSize: 12 }}>-----------------------------------------</div>
          <div style={{ marginTop: 24, fontSize: 12 }}>
            <div>VERIFIED BY ADMIN: ______________________</div>
            <div style={{ marginTop: 8 }}>SIGNATURE: __________________________</div>
          </div>
          <div style={{ textAlign: "center", marginTop: 20, fontSize: 11 }}>
            *** END OF SETTLEMENT REPORT ***
          </div>
        </div>
      )}
    </div>
  );
}