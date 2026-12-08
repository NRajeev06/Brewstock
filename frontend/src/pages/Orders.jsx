import { useEffect, useState } from "react";
import { getOrders, updateOrderStatus, deleteOrder, collectPayment, createPaymentQR, checkPaymentStatus, triggerCardTerminal } from "../api";
import Modal from "../components/Modal";
import toast from "react-hot-toast";

const STATUS_STYLE = {
  pending:    { bg: "rgba(245,158,11,0.12)", text: "#F59E0B", label: "Pending",    icon: "🕐", next: "completed" },
  preparing:  { bg: "rgba(245,158,11,0.12)", text: "#F59E0B", label: "Pending",    icon: "🕐", next: "completed" },
  ready:      { bg: "rgba(245,158,11,0.12)", text: "#F59E0B", label: "Pending",    icon: "🕐", next: "completed" },
  completed:  { bg: "rgba(139,92,246,0.12)", text: "#8B5CF6", label: "Completed",  icon: "🎉", next: null },
};

const NEXT_LABEL = {
  pending:   "Mark Completed",
  preparing: "Mark Completed",
  ready:     "Mark Completed",
};

const PAYMENT_METHODS = [
  { id: "cash", label: "Cash",         icon: "💵" },
  { id: "card", label: "Card Machine", icon: "💳" },
  { id: "upi",  label: "UPI",          icon: "📱" },
];

export default function Orders({ settings }) {
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [paymentModal, setPaymentModal] = useState(null);
  const [paymentProcess, setPaymentProcess] = useState(null);
  const [upiTimer, setUpiTimer] = useState(180);
  const [upiImage, setUpiImage] = useState("");
  const [upiType, setUpiType] = useState("p2p");

  const load = () => {
    setLoading(true);
    getOrders(filter === "all" ? undefined : filter)
      .then(setOrders)
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [filter]);

  useEffect(() => {
    const interval = setInterval(load, 15000);
    return () => clearInterval(interval);
  }, [filter]);

  const handleStatusUpdate = async (id, currentStatus) => {
    const next = STATUS_STYLE[currentStatus]?.next;
    if (!next) return;
    try {
      await updateOrderStatus(id, next);
      toast.success(`Order marked as ${next}!`);
      load();
    } catch (e) {
      toast.error("Failed to update status");
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Delete this order?")) return;
    await deleteOrder(id);
    toast.success("Order deleted");
    load();
  };

  const handleCollectPayment = async (method) => {
    try {
      await collectPayment(paymentModal.id, method);
      toast.success(`Payment collected via ${method.toUpperCase()}!`);
      setPaymentModal(null);
      setPaymentProcess(null);
      setUpiImage("");
      setUpiType("p2p");
      load();
    } catch (e) {
      toast.error("Failed to record payment");
    }
  };

  // Card Swipe simulator state-machine triggers
  useEffect(() => {
    let t1, t2, t3, t4;
    let active = true;
    if (paymentProcess && paymentProcess.method === "card") {
      if (paymentProcess.status === "initiating") {
        if (settings?.swipe_terminal_type === "simulated") {
          t1 = setTimeout(() => {
            if (active) setPaymentProcess(prev => prev ? { ...prev, status: "waiting" } : null);
          }, 1500);
        } else {
          // Trigger the real socket transaction via backend
          triggerCardTerminal(paymentModal.id)
            .then(res => {
              if (active) {
                setPaymentProcess(prev => prev ? { ...prev, status: "approved" } : null);
                toast.success("Card payment approved!");
              }
            })
            .catch(err => {
              if (active) {
                setPaymentProcess(prev => prev ? { 
                  ...prev, 
                  status: "failed", 
                  autoAdvance: false, 
                  errorMsg: err.response?.data?.detail || "Terminal connection failed" 
                } : null);
              }
            });
        }
      } else if (paymentProcess.status === "waiting" && paymentProcess.autoAdvance) {
        t2 = setTimeout(() => {
          if (active) setPaymentProcess(prev => prev ? { ...prev, status: "processing" } : null);
        }, 5000);
      } else if (paymentProcess.status === "processing") {
        t3 = setTimeout(() => {
          if (active) setPaymentProcess(prev => prev ? { ...prev, status: "approved" } : null);
        }, 2200);
      } else if (paymentProcess.status === "approved") {
        t4 = setTimeout(() => {
          handleCollectPayment("card");
        }, 1500);
      }
    }
    return () => {
      active = false;
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [paymentProcess?.status, paymentProcess?.method, paymentProcess?.autoAdvance]);

  // UPI QR simulator timer & auto approve
  useEffect(() => {
    let interval, t1, t2;
    let active = true;
    if (paymentProcess && paymentProcess.method === "upi") {
      if (paymentProcess.status === "initiating") {
        createPaymentQR(paymentModal.id)
          .then(res => {
            if (active) {
              setUpiType(res.integration);
              if (res.integration === "razorpay") {
                setUpiImage(res.image_url);
              }
              setPaymentProcess(prev => prev ? { ...prev, status: "waiting" } : null);
            }
          })
          .catch(err => {
            if (active) {
              setUpiType("p2p");
              setPaymentProcess(prev => prev ? { ...prev, status: "waiting" } : null);
              toast.error("Failed to contact Razorpay. Falling back to Direct UPI VPA QR.");
            }
          });
      } else if (paymentProcess.status === "waiting") {
        setUpiTimer(180);
        
        if (upiType === "razorpay") {
          interval = setInterval(() => {
            checkPaymentStatus(paymentModal.id)
              .then(res => {
                if (res.paid && active) {
                  clearInterval(interval);
                  setPaymentProcess(prev => prev ? { ...prev, status: "approved" } : null);
                }
              })
              .catch(() => {});
          }, 3000);
        } else if (paymentProcess.autoAdvance) {
          t2 = setTimeout(() => {
            if (active) setPaymentProcess(prev => prev ? { ...prev, status: "approved" } : null);
          }, 8000);
        }

        const timerInterval = setInterval(() => {
          setUpiTimer(t => {
            if (t <= 1) {
              if (active) setPaymentProcess(prev => prev ? { ...prev, status: "failed", errorMsg: "Transaction Timed Out" } : null);
              clearInterval(timerInterval);
              clearInterval(interval);
              return 0;
            }
            return t - 1;
          });
        }, 1000);

        return () => {
          clearInterval(timerInterval);
          clearInterval(interval);
          clearTimeout(t2);
        };
      } else if (paymentProcess.status === "approved") {
        t2 = setTimeout(() => {
          handleCollectPayment("upi");
        }, 1500);
      }
    }
    return () => {
      active = false;
      clearInterval(interval);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [paymentProcess?.status, paymentProcess?.method, paymentProcess?.autoAdvance, upiType]);

  const handlePrint = (order) => {
    if (window.electronAPI?.isElectron) {
      window.electronAPI.printReceipt(order).then(result => {
        if (result.success) toast.success("Bill printed!");
        else toast.error(result.error || "Print failed");
      });
      return;
    }

    const now = new Date().toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
    const gst = (order.total_amount * 0.05 / 1.05).toFixed(0);
    const subtotal = (order.total_amount - parseFloat(gst)).toFixed(0);

    const content = `
      <html>
      <head>
        <title>Bill - Order #${order.id}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: monospace; font-size: 12px; width: 280px; margin: 0 auto; padding: 10px; }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .line { border-top: 1px dashed #000; margin: 6px 0; }
          .row { display: flex; justify-content: space-between; margin: 3px 0; }
          .big { font-size: 16px; font-weight: bold; }
          .logo { font-size: 18px; font-weight: bold; margin-bottom: 4px; }
          @media print {
            body { width: 80mm; }
          }
        </style>
      </head>
      <body>
        <div class="center logo">BrewStock Cafe</div>
        <div class="center">Thank you for visiting!</div>
        <div class="line"></div>
        <div>Order #: ${order.id}</div>
        <div>Date: ${now}</div>
        <div>Customer: ${order.customer_name || "Walk-in"}</div>
        <div>Table: ${order.table_number || "N/A"}</div>
        ${order.payment_method ? `<div>Payment: ${order.payment_method.toUpperCase()}</div>` : ""}
        <div class="line"></div>
        <div class="row bold"><span>Item</span><span>Amt</span></div>
        <div class="line"></div>
        ${order.order_items.map(item => `
          <div class="row">
            <span>${item.quantity}x ${item.menu_item?.name || "Item"}</span>
            <span>Rs.${item.subtotal.toFixed(0)}</span>
          </div>
        `).join("")}
        <div class="line"></div>
        <div class="row"><span>Subtotal</span><span>Rs.${subtotal}</span></div>
        <div class="row"><span>GST (5%)</span><span>Rs.${gst}</span></div>
        <div class="line"></div>
        <div class="row big bold"><span>TOTAL</span><span>Rs.${order.total_amount.toFixed(0)}</span></div>
        <div class="line"></div>
        <div class="center" style="margin-top:8px">Powered by BrewStock</div>
      </body>
      </html>
    `;

    let iframe = document.getElementById("print-iframe");
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.id = "print-iframe";
      iframe.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:400px;height:600px;border:none;";
      document.body.appendChild(iframe);
    }

    iframe.onload = () => {
      setTimeout(() => {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      }, 300);
    };

    iframe.srcdoc = content;
  };

  const pending   = orders.filter(o => o.status !== "completed");
  const completed = orders.filter(o => o.status === "completed");

  const countsMap = {
    all: orders.length,
    pending: pending.length,
    completed: completed.length
  };

  return (
    <div style={{ padding: 32, display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", boxSizing: "border-box" }}>

      <div style={{ display: "flex", gap: 12, marginBottom: 20, alignItems: "center", flexShrink: 0 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {["all", "pending", "completed"].map(s => (
            <button key={s} onClick={() => setFilter(s)} style={{
              padding: "8px 14px", borderRadius: 10,
              border: `1px solid ${filter === s ? "var(--accent-color)" : "var(--border-color)"}`,
              background: filter === s ? "rgba(249,115,22,0.12)" : "var(--bg-card)",
              color: filter === s ? "var(--accent-color)" : "var(--text-secondary)",
              fontWeight: 600, fontSize: 12, display: "flex", alignItems: "center"
            }}>
              {s === "all" ? "All Orders" : `${STATUS_STYLE[s]?.icon} ${STATUS_STYLE[s]?.label}`}
              <span style={{
                marginLeft: 6,
                background: s === "pending" && countsMap[s] > 0 ? "#EF4444" : "var(--bg-hover)",
                color: s === "pending" && countsMap[s] > 0 ? "#fff" : "var(--text-secondary)",
                borderRadius: 20, padding: "1px 7px", fontSize: 10, fontWeight: 700
              }}>
                {countsMap[s]}
              </span>
            </button>
          ))}
        </div>
        <button onClick={load} style={{
          marginLeft: "auto", background: "var(--bg-card)", border: "1px solid var(--border-color)",
          borderRadius: 10, padding: "8px 16px", fontSize: 13, fontWeight: 600, color: "var(--text-secondary)"
        }}>🔄 Refresh</button>
      </div>

      {pending.length > 0 && (
        <div style={{
          background: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 12,
          padding: "12px 20px", marginBottom: 20, display: "flex", alignItems: "center", gap: 10, flexShrink: 0
        }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#EF4444", animation: "pulse 1s infinite" }} />
          <span style={{ fontWeight: 600, color: "#F59E0B", fontSize: 14 }}>
            {pending.length} new order{pending.length > 1 ? "s" : ""} waiting!
          </span>
        </div>
      )}

      {filter === "all" ? (
        <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16, minHeight: 0 }}>
          {[
            { key: "pending",   list: pending },
            { key: "completed", list: completed },
          ].map(col => {
            const s = STATUS_STYLE[col.key];
            return (
              <div key={col.key} style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
                <div style={{
                  display: "flex", alignItems: "center", gap: 8,
                  marginBottom: 12, padding: "8px 12px", borderRadius: 10,
                  background: s.bg, flexShrink: 0
                }}>
                  <span style={{ fontSize: 16 }}>{s.icon}</span>
                  <span style={{ fontWeight: 700, color: s.text, fontSize: 13 }}>{s.label}</span>
                  <span style={{
                    marginLeft: "auto", background: s.text, color: "var(--bg-app)",
                    borderRadius: 20, padding: "1px 8px", fontSize: 11, fontWeight: 700
                  }}>{col.list.length}</span>
                </div>
                <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, paddingRight: 4 }}>
                  {col.list.length === 0 ? (
                    <div style={{ background: "var(--bg-card)", borderRadius: 12, border: "1px dashed var(--border-color)", padding: 20, textAlign: "center", color: "#5A5E68", fontSize: 12 }}>
                      No orders
                    </div>
                  ) : col.list.map(order => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      onUpdate={handleStatusUpdate}
                      onDelete={handleDelete}
                      onPayment={() => setPaymentModal(order)}
                      onPrint={handlePrint}
                      settings={settings}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          {loading ? (
            <div style={{ textAlign: "center", color: "#5A5E68", padding: 60 }}>Loading orders…</div>
          ) : orders.length === 0 ? (
            <div style={{ background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border-color)", padding: 60, textAlign: "center", color: "#5A5E68" }}>
              No {filter} orders
            </div>
          ) : orders.map(order => (
            <OrderCard
              key={order.id}
              order={order}
              onUpdate={handleStatusUpdate}
              onDelete={handleDelete}
              onPayment={() => setPaymentModal(order)}
              onPrint={handlePrint}
              wide
              settings={settings}
            />
          ))}
        </div>
      )}

      {paymentModal && (
        <Modal
          title={
            paymentProcess 
              ? `${paymentProcess.method === 'upi' ? '📱 UPI' : '💳 Card'} Terminal — Order #${paymentModal.id}`
              : `Collect Payment — Order #${paymentModal.id}`
          }
          onClose={() => { setPaymentModal(null); setPaymentProcess(null); setUpiImage(""); setUpiType("p2p"); }}
          width={450}
        >
          {!paymentProcess ? (
            <>
              <div style={{ textAlign: "center", marginBottom: 24 }}>
                <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 4 }}>Amount Due</div>
                <div style={{ fontSize: 36, fontWeight: 800, color: "var(--accent-color)" }}>{settings?.currency_symbol || "₹"}{paymentModal.total_amount.toFixed(0)}</div>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 12, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.5px" }}>
                Select Payment Method
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                {PAYMENT_METHODS.map(m => (
                  <button key={m.id} onClick={() => {
                    if (m.id === "cash") {
                      handleCollectPayment("cash");
                    } else {
                      setPaymentProcess({
                        method: m.id,
                        status: "initiating",
                        autoAdvance: true,
                        errorMsg: ""
                      });
                    }
                  }} style={{
                    padding: "20px 10px", borderRadius: 14, border: "1px solid var(--border-color)",
                    background: "var(--bg-input)", color: "var(--text-primary)", display: "flex", flexDirection: "column",
                    alignItems: "center", gap: 8, fontWeight: 700, fontSize: 13, cursor: "pointer"
                  }}>
                    <span style={{ fontSize: 28 }}>{m.icon}</span>
                    {m.label}
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 16, fontSize: 11, color: "#5A5E68", textAlign: "center", lineHeight: 1.5 }}>
                For Card/UPI, the transaction will be transferred to the external terminal automatically.
              </div>
            </>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              
              {/* Integration Status Badge */}
              <div style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "4px 10px",
                borderRadius: 50,
                background: settings?.swipe_terminal_type === "simulated" ? "rgba(249,115,22,0.12)" : "rgba(59,130,246,0.12)",
                color: settings?.swipe_terminal_type === "simulated" ? "var(--accent-color)" : "#3B82F6",
                fontSize: 11,
                fontWeight: 600,
                marginBottom: 20
              }}>
                <span style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: settings?.swipe_terminal_type === "simulated" ? "var(--accent-color)" : "#3B82F6",
                  animation: "pulse 1s infinite"
                }} />
                {paymentProcess.method === "card"
                  ? `${settings?.swipe_terminal_type?.toUpperCase() || 'SIMULATED'} CARD TERMINAL (${settings?.swipe_terminal_ip || '192.168.1.100'})`
                  : `DYNAMIC UPI GENERATOR (${settings?.upi_id || 'merchant@upi'})`
                }
              </div>

              {/* CARD terminal interface */}
              {paymentProcess.method === "card" && (
                <>
                  <div style={{
                    background: "#1E222B",
                    border: "4px solid #2D3343",
                    borderRadius: 16,
                    padding: 16,
                    width: "240px",
                    margin: "0 auto 20px",
                    boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 12
                  }}>
                    {/* Glowing LCD Screen */}
                    <div style={{
                      background: "#0d0e12",
                      borderRadius: 8,
                      padding: 12,
                      height: "100px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                      alignItems: "center",
                      fontFamily: "monospace",
                      color: paymentProcess.status === "failed" ? "#EF4444" : paymentProcess.status === "approved" ? "#00FF66" : "#3B82F6",
                      fontSize: 12,
                      border: "2px solid #161a22",
                      textAlign: "center",
                      boxShadow: paymentProcess.status === "failed" 
                        ? "inset 0 0 10px rgba(239,68,68,0.15)"
                        : paymentProcess.status === "approved" 
                          ? "inset 0 0 10px rgba(0,255,102,0.15)"
                          : "inset 0 0 10px rgba(59,130,246,0.15)"
                    }}>
                      {paymentProcess.status === "initiating" && (
                        <>
                          <div style={{ fontWeight: "bold", fontSize: 13 }}>CONNECTING...</div>
                          <span style={{ fontSize: 9, color: "var(--text-secondary)", marginTop: 4 }}>HANDSHAKING TERMINAL</span>
                        </>
                      )}
                      {paymentProcess.status === "waiting" && (
                        <>
                          <div style={{ color: "#F59E0B", fontWeight: "bold", animation: "blink 1.2s infinite" }}>INSERT / TAP CARD</div>
                          <span style={{ fontSize: 16, color: "#fff", fontWeight: "bold", marginTop: 6 }}>{settings?.currency_symbol || "₹"}{paymentModal.total_amount.toFixed(0)}</span>
                        </>
                      )}
                      {paymentProcess.status === "processing" && (
                        <>
                          <div style={{ color: "#3B82F6", fontWeight: "bold" }}>PROCESSING PIN...</div>
                          <span style={{ fontSize: 9, color: "var(--text-secondary)", marginTop: 4 }}>PLEASE WAIT</span>
                        </>
                      )}
                      {paymentProcess.status === "approved" && (
                        <>
                          <div style={{ color: "#10B981", fontSize: 14, fontWeight: "bold" }}>APPROVED!</div>
                          <span style={{ fontSize: 9, color: "var(--text-secondary)", marginTop: 4 }}>REF: TXN-{Math.floor(100000 + Math.random() * 900000)}</span>
                        </>
                      )}
                      {paymentProcess.status === "failed" && (
                        <>
                          <div style={{ color: "#EF4444", fontWeight: "bold" }}>DECLINED</div>
                          <span style={{ fontSize: 9, color: "var(--text-secondary)", marginTop: 4 }}>{paymentProcess.errorMsg || "TRANSACTION CANCELLED"}</span>
                        </>
                      )}
                    </div>
                    {/* Keypad */}
                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: 6,
                      padding: "4px 0"
                    }}>
                      {[1,2,3,4,5,6,7,8,9,"*",0,"#"].map((k, idx) => (
                        <div key={idx} style={{
                          background: "#2D3343",
                          color: "var(--text-secondary)",
                          borderRadius: 4,
                          padding: "6px 0",
                          textAlign: "center",
                          fontSize: 10,
                          fontWeight: "bold",
                          borderBottom: "2px solid #1c202a"
                        }}>{k}</div>
                      ))}
                    </div>
                  </div>

                  {/* Card Terminal Process logs */}
                  <div style={{
                    width: "100%",
                    background: "var(--bg-app)",
                    border: "1px solid var(--border-color)",
                    borderRadius: 10,
                    padding: 12,
                    fontSize: 12,
                    fontFamily: "monospace",
                    color: "var(--text-secondary)",
                    marginBottom: 20,
                    boxSizing: "border-box"
                  }}>
                    <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                      <span style={{ color: "#5A5E68" }}>[00:01]</span>
                      <span>Initialize terminal: OK</span>
                    </div>
                    {paymentProcess.status !== "initiating" && (
                      <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                        <span style={{ color: "#5A5E68" }}>[00:02]</span>
                        <span>Amount pushed: {settings?.currency_symbol || "₹"}{paymentModal.total_amount.toFixed(0)}</span>
                      </div>
                    )}
                    {paymentProcess.status === "processing" && (
                      <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                        <span style={{ color: "#5A5E68" }}>[00:06]</span>
                        <span style={{ color: "#F59E0B" }}>Card Inserted. PIN verification pending.</span>
                      </div>
                    )}
                    {paymentProcess.status === "approved" && (
                      <>
                        <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                          <span style={{ color: "#5A5E68" }}>[00:06]</span>
                          <span>Card Verified (VISA CHIP)</span>
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <span style={{ color: "#5A5E68" }}>[00:08]</span>
                          <span style={{ color: "#10B981" }}>Transaction authorized. Status: SUCCESS</span>
                        </div>
                      </>
                    )}
                    {paymentProcess.status === "failed" && (
                      <div style={{ display: "flex", gap: 8 }}>
                        <span style={{ color: "#5A5E68" }}>[00:04]</span>
                        <span style={{ color: "#EF4444" }}>Terminal Error: {paymentProcess.errorMsg || "Cancelled"}</span>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* UPI Dynamic QR View */}
              {paymentProcess.method === "upi" && (
                <>
                  <div style={{ textAlign: "center", marginBottom: 20 }}>
                    {paymentProcess.status === "initiating" ? (
                      <div style={{ height: 200, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-secondary)" }}>
                        Generating Dynamic UPI QR Code…
                      </div>
                    ) : (
                      <div style={{
                        background: "#fff",
                        padding: 12,
                        borderRadius: 14,
                        display: "inline-block",
                        boxShadow: "0 10px 30px rgba(0,0,0,0.3)"
                      }}>
                        <img 
                          src={upiType === "razorpay" ? upiImage : `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=0&data=${encodeURIComponent(
                            `upi://pay?pa=${settings.upi_id || 'merchant@upi'}&pn=${encodeURIComponent(settings.name || 'BrewStock')}&am=${paymentModal.total_amount.toFixed(2)}&tn=Order_${paymentModal.id}&cu=INR`
                          )}`} 
                          alt="UPI QR Code" 
                          style={{ display: "block", width: 200, height: 200 }} 
                        />
                      </div>
                    )}
                  </div>
                  <div style={{ textAlign: "center", marginBottom: 20 }}>
                    <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)", marginBottom: 4 }}>
                      Scan QR to Pay
                    </div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: "var(--accent-color)", marginBottom: 6 }}>
                      {settings?.currency_symbol || "₹"}{paymentModal.total_amount.toFixed(0)}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                      UPI ID: <span style={{ color: "var(--text-primary)", fontFamily: "monospace" }}>{settings.upi_id || "merchant@upi"}</span>
                    </div>
                  </div>

                  {/* Timer & Status */}
                  {paymentProcess.status === "waiting" && (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      width: "100%",
                      background: "rgba(245,158,11,0.06)",
                      border: "1px solid rgba(245,158,11,0.15)",
                      borderRadius: 10,
                      padding: 10,
                      marginBottom: 20,
                      boxSizing: "border-box"
                    }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#F59E0B", animation: "pulse 1s infinite" }} />
                      <span style={{ fontSize: 12, color: "#F59E0B", fontWeight: 600 }}>
                        Waiting for payment… QR expires in {Math.floor(upiTimer / 60)}:{String(upiTimer % 60).padStart(2, '0')}
                      </span>
                    </div>
                  )}

                  {paymentProcess.status === "approved" && (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      width: "100%",
                      background: "rgba(16,185,129,0.06)",
                      border: "1px solid rgba(16,185,129,0.15)",
                      borderRadius: 10,
                      padding: 10,
                      marginBottom: 20,
                      boxSizing: "border-box"
                    }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#10B981" }} />
                      <span style={{ fontSize: 12, color: "#10B981", fontWeight: 600 }}>
                        Payment Received Successfully!
                      </span>
                    </div>
                  )}

                  {paymentProcess.status === "failed" && (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      width: "100%",
                      background: "rgba(239,68,68,0.06)",
                      border: "1px solid rgba(239,68,68,0.15)",
                      borderRadius: 10,
                      padding: 10,
                      marginBottom: 20,
                      boxSizing: "border-box"
                    }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#EF4444" }} />
                      <span style={{ fontSize: 12, color: "#EF4444", fontWeight: 600 }}>
                        UPI Error: {paymentProcess.errorMsg || "Expired"}
                      </span>
                    </div>
                  )}
                </>
              )}

              {/* DEMO / SIMULATION OVERRIDES (For cashiers to manually trigger actions) */}
              <div style={{
                width: "100%",
                borderTop: "1px solid var(--border-color)",
                paddingTop: 16,
                marginTop: 4
              }}>
                <div style={{ fontSize: 10, color: "#5A5E68", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px", marginBottom: 8, textAlign: "center" }}>
                  🔧 Simulation Dashboard (Sandbox)
                </div>
                
                {/* Auto advance toggle */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, padding: "0 6px" }}>
                  <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Auto-simulate customer interaction:</span>
                  <button 
                    onClick={() => setPaymentProcess(prev => prev ? { ...prev, autoAdvance: !prev.autoAdvance } : null)}
                    style={{
                      background: paymentProcess.autoAdvance ? "var(--accent-color)" : "var(--bg-hover)",
                      color: paymentProcess.autoAdvance ? "#fff" : "var(--text-secondary)",
                      border: "none",
                      padding: "4px 8px",
                      borderRadius: 6,
                      fontSize: 10,
                      fontWeight: "bold"
                    }}
                  >
                    {paymentProcess.autoAdvance ? "ENABLED (Auto Success)" : "DISABLED (Manual)"}
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <button 
                    disabled={paymentProcess.status === "approved"}
                    onClick={() => {
                      setPaymentProcess(prev => prev ? { ...prev, status: "approved", autoAdvance: false } : null);
                    }} 
                    style={{
                      background: "#10B981",
                      color: "#fff",
                      border: "none",
                      padding: "8px",
                      borderRadius: 8,
                      fontWeight: 700,
                      fontSize: 11
                    }}
                  >
                    Simulate Success
                  </button>
                  <button 
                    disabled={paymentProcess.status === "approved" || paymentProcess.status === "failed"}
                    onClick={() => {
                      setPaymentProcess(prev => prev ? { 
                        ...prev, 
                        status: "failed", 
                        autoAdvance: false, 
                        errorMsg: paymentProcess.method === "card" ? "CARD CHIP REJECTED" : "DECLINED BY USER" 
                      } : null);
                    }} 
                    style={{
                      background: "rgba(239, 68, 68, 0.15)",
                      color: "#EF4444",
                      border: "1px solid rgba(239, 68, 68, 0.3)",
                      padding: "8px",
                      borderRadius: 8,
                      fontWeight: 700,
                      fontSize: 11
                    }}
                  >
                    Simulate Decline
                  </button>
                </div>
              </div>

              {/* Back / Cancel button */}
              <button 
                onClick={() => setPaymentProcess(null)} 
                style={{
                  background: "transparent",
                  color: "var(--text-secondary)",
                  border: "none",
                  marginTop: 16,
                  fontSize: 12,
                  fontWeight: 600,
                  textDecoration: "underline",
                  cursor: "pointer"
                }}
              >
                Go Back / Select Another Method
              </button>

            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function OrderCard({ order, onUpdate, onDelete, onPayment, onPrint, wide, settings }) {
  const s = STATUS_STYLE[order.status] || STATUS_STYLE.pending;
  const isPaid = order.payment_status === "paid";
  const formatTime = (iso) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div style={{
      background: "var(--bg-card)", borderRadius: 14, border: "1px solid var(--border-color)",
      padding: 16, display: wide ? "flex" : "block", gap: wide ? 20 : 0,
      alignItems: wide ? "flex-start" : "unset"
    }}>
      <div style={{ flex: wide ? "0 0 200px" : "unset", marginBottom: wide ? 0 : 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <div style={{ fontWeight: 700, color: "var(--accent-color)", fontSize: 15 }}>#{order.id}</div>
          <span style={{ background: s.bg, color: s.text, padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
            {s.icon} {s.label}
          </span>
        </div>
        <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 2, color: "var(--text-primary)" }}>
          {order.customer_name || "Walk-in"}
        </div>
        {order.table_number && (
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>🪑 {order.table_number}</div>
        )}
        <div style={{ fontSize: 11, color: "#5A5E68", marginTop: 4 }}>{formatTime(order.created_at)}</div>
        <div style={{ marginTop: 6 }}>
          {isPaid ? (
            <span style={{ background: "rgba(16,185,129,0.12)", color: "#10B981", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
              ✅ Paid via {order.payment_method?.toUpperCase()}
            </span>
          ) : (
            <span style={{ background: "rgba(239,68,68,0.12)", color: "#EF4444", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
              ⏳ Unpaid
            </span>
          )}
        </div>
      </div>

      <div style={{ flex: 1, marginBottom: wide ? 0 : 12 }}>
        {order.order_items?.map((oi, i) => (
          <div key={i} style={{
            display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0",
            borderBottom: i < order.order_items.length - 1 ? "1px solid var(--border-color)" : "none"
          }}>
            <span style={{ color: "var(--text-primary)" }}>{oi.quantity}× {oi.menu_item?.name || `Item #${oi.menu_item_id}`}</span>
            <span style={{ fontWeight: 600, color: "#10B981" }}>{settings?.currency_symbol || "₹"}{oi.subtotal.toFixed(0)}</span>
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--border-color)" }}>
          <span style={{ fontWeight: 700, fontSize: 14, color: "var(--text-primary)" }}>Total</span>
          <span style={{ fontWeight: 700, fontSize: 16, color: "var(--accent-color)" }}>{settings?.currency_symbol || "₹"}{order.total_amount.toFixed(0)}</span>
        </div>
        {order.note && (
          <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-secondary)", background: "var(--bg-input)", borderRadius: 8, padding: "6px 10px" }}>
            📝 {order.note}
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 6, flex: wide ? "0 0 auto" : "unset", flexDirection: wide ? "column" : "row", flexWrap: "wrap" }}>
        {s.next && (
          <button onClick={() => onUpdate(order.id, order.status)} style={{
            background: "var(--accent-color)", color: "#fff", border: "none",
            padding: "8px 10px", borderRadius: 8, fontWeight: 700, fontSize: 11, cursor: "pointer",
            whiteSpace: "nowrap", flexShrink: 0, flex: 1
          }}>{NEXT_LABEL[order.status]}</button>
        )}
        {!isPaid && (
          <button onClick={onPayment} style={{
            background: "#10B981", color: "#fff", border: "none",
            padding: "8px 10px", borderRadius: 8, fontWeight: 700, fontSize: 11, cursor: "pointer",
            whiteSpace: "nowrap", flexShrink: 0, flex: 1
          }}>💰 Collect Payment</button>
        )}
        {isPaid && (
          <button onClick={() => onPrint(order)} style={{
            background: "#3B82F6", color: "#fff", border: "none",
            padding: "8px 10px", borderRadius: 8, fontWeight: 700, fontSize: 11, cursor: "pointer",
            whiteSpace: "nowrap", flexShrink: 0, flex: 1
          }}>🖨️ Print Bill</button>
        )}
        <button onClick={() => onDelete(order.id)} style={{
          border: "1px solid rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.1)",
          color: "#EF4444", borderRadius: 8, padding: "8px 10px", fontSize: 11, fontWeight: 600, cursor: "pointer",
          whiteSpace: "nowrap", flexShrink: 0
        }}>Delete</button>
      </div>
    </div>
  );
}