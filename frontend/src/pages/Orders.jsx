import StoredIcon from "../components/StoredIcon";
import { Armchair as UIArmchair, CircleCheck as UICircleCheck, Hourglass as UIHourglass, NotebookPen as UINotebookPen, Printer as UIPrinter, ReceiptText as UIReceiptText, Wallet as UIWallet, Wrench as UIWrench } from "lucide-react";
import { RefreshCw } from "lucide-react";
import { Badge, Button, EmptyState, Skeleton, Tabs } from "../components/UI";
import { useEffect, useState } from "react";
import useCafeQuery from "../useCafeQuery";
import { getOrders, updateOrderStatus, deleteOrder, collectPayment, createPaymentQR, checkPaymentStatus, triggerCardTerminal } from "../api";
import Modal from "../components/Modal";
import { printDocumentHtml, buildBillHtml, buildKotHtml } from "../utils/printReceipt";
import toast from "react-hot-toast";

const STATUS_STYLE = {
  pending:    { bg: "rgba(245,158,11,0.12)", text: "var(--status-warning)", label: "Pending",    icon: "🕐", next: "completed" },
  preparing:  { bg: "rgba(245,158,11,0.12)", text: "var(--status-warning)", label: "Preparing",  icon: "🕐", next: "completed" },
  ready:      { bg: "rgba(245,158,11,0.12)", text: "var(--status-warning)", label: "Ready",      icon: "🕐", next: "completed" },
  completed:  { bg: "rgba(139,92,246,0.12)", text: "var(--status-info)", label: "Completed",  icon: "🎉", next: null },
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
  const { data: orders = [], loading, error: loadError, stale, refresh: load } =
    useCafeQuery("/orders/", getOrders, { interval: 15000, reload: () => getOrders(undefined, true) });
  const [filter, setFilter] = useState("all");
  const [paymentModal, setPaymentModal] = useState(null);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [paymentProcess, setPaymentProcess] = useState(null);
  const [upiTimer, setUpiTimer] = useState(180);
  const [upiImage, setUpiImage] = useState("");
  const [upiType, setUpiType] = useState("p2p");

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
    if (recordingPayment) return;
    setRecordingPayment(true);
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
    } finally {
      setRecordingPayment(false);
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
    printDocumentHtml(buildBillHtml(order, settings));
  };

  const handlePrintKot = (order) => {
    const isTakeaway = (order.note || "").toUpperCase().includes("TAKEAWAY") || !order.table_number;
    printDocumentHtml(buildKotHtml({
      orderId: order.id,
      cartItems: order.order_items || [],
      orderType: isTakeaway ? "takeaway" : "dine_in",
      tableName: order.table_number,
      customerName: order.customer_name,
      note: order.note,
      cafeName: settings?.name || "BrewStock Café",
    }));
  };

  const pending   = orders.filter(o => o.status !== "completed");
  const completed = orders.filter(o => o.status === "completed");
  const filteredOrders = orders.filter(order => order.status === filter);

  const filters = [
    { id: "all", label: "All orders" },
    { id: "pending", label: `Pending (${orders.filter(order => order.status === "pending").length})` },
    { id: "completed", label: `Completed (${completed.length})` },
  ];
  const renderOrder = order => (
    <OrderCard key={order.id} order={order} onUpdate={handleStatusUpdate} onDelete={handleDelete}
      onPayment={() => setPaymentModal(order)} onPrint={handlePrint} onPrintKot={handlePrintKot} settings={settings} />
  );

  return (
    <div className="page-pad orders-page">
      <div className="orders-toolbar">
        <Tabs className="orders-desktop-tabs" label="Order status" items={filters} value={filter} onChange={setFilter} />
        <Tabs className="orders-mobile-tabs" label="Order status" items={filters} value={filter} onChange={setFilter} />
        <Button onClick={load}><RefreshCw aria-hidden="true" /> Refresh</Button>
      </div>
      {stale && <p role="status">Could not refresh orders. Showing the last update.</p>}

      {loading ? <Skeleton label="Loading orders" /> : loadError ? <EmptyState error title="Could not load orders" /> : filter === "all" ? (
        <div className="orders-columns">
          {[
            { key: "pending", label: "Pending", list: pending.filter(order => order.status === "pending") },
            { key: "in-progress", label: "Preparing or ready", list: pending.filter(order => order.status !== "pending") },
            { key: "completed", label: "Completed", list: completed },
          ].map(({ key, label, list }) => (
            <section key={key} className="orders-column" data-status={key}>
              <h2>{label} <Badge>{list.length}</Badge></h2>
              {list.length ? list.map(renderOrder) : <EmptyState title="No orders" />}
            </section>
          ))}
          <div className="orders-phone-list orders-list">{orders.length ? orders.map(renderOrder) : <EmptyState title="No orders" />}</div>
          <div className="orders-tablet-pending">
            <section className="orders-column"><h2>Pending <Badge>{pending.length}</Badge></h2>
            {pending.length ? pending.map(renderOrder) : <EmptyState title="No pending orders" />}</section>
          </div>
        </div>
      ) : (
        <div className="orders-list">{filteredOrders.length ? filteredOrders.map(renderOrder) : <EmptyState title={`No ${filter} orders`} />}</div>
      )}

      {paymentModal && (
        <Modal
          title={
            paymentProcess 
              ? `${paymentProcess.method === 'upi' ? "UPI" : "Card"} Terminal — Order #${paymentModal.id}`
              : `Collect Payment — Order #${paymentModal.id}`
          }
          onClose={() => {
            if (recordingPayment) return;
            setPaymentModal(null);
            setPaymentProcess(null);
            setUpiImage("");
            setUpiType("p2p");
          }}
          width={450}
        >
          {recordingPayment ? <p role="status">Recording payment…</p> : !paymentProcess ? (
            <>
              <div style={{ textAlign: "center", marginBottom: 24 }}>
                <div style={{ fontSize: 14, color: "var(--text-secondary)", marginBottom: 4 }}>Amount Due</div>
                <div style={{ fontSize: 28, fontWeight: 800, color: "var(--accent-color)" }}>{settings?.currency_symbol || "₹"}{paymentModal.total_amount.toFixed(0)}</div>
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
                    padding: "20px 10px", borderRadius: 8, border: "1px solid var(--border-color)",
                    background: "var(--bg-input)", color: "var(--text-primary)", display: "flex", flexDirection: "column",
                    alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14, cursor: "pointer"
                  }}>
                    <span style={{ fontSize: 28 }}><StoredIcon value={m.icon} /></span>
                    {m.label}
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 16, fontSize: 12, color: "var(--text-secondary)", textAlign: "center", lineHeight: 1.5 }}>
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
                borderRadius: 8,
                background: settings?.swipe_terminal_type === "simulated" ? "rgba(249,115,22,0.12)" : "rgba(59,130,246,0.12)",
                color: settings?.swipe_terminal_type === "simulated" ? "var(--accent-color)" : "#3B82F6",
                fontSize: 12,
                fontWeight: 600,
                marginBottom: 20
              }}>
                <span style={{
                  width: 6,
                  height: 6,
                  borderRadius: 8,
                  background: settings?.swipe_terminal_type === "simulated" ? "var(--accent-color)" : "#3B82F6",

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
                    borderRadius: 8,
                    padding: 16,
                    width: "240px",
                    margin: "0 auto 20px",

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

                    }}>
                      {paymentProcess.status === "initiating" && (
                        <>
                          <div style={{ fontWeight: "bold", fontSize: 14 }}>CONNECTING...</div>
                          <span style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>HANDSHAKING TERMINAL</span>
                        </>
                      )}
                      {paymentProcess.status === "waiting" && (
                        <>
                          <div style={{ color: "var(--status-warning)", fontWeight: "bold",  }}>INSERT / TAP CARD</div>
                          <span style={{ fontSize: 16, color: "#fff", fontWeight: "bold", marginTop: 6 }}>{settings?.currency_symbol || "₹"}{paymentModal.total_amount.toFixed(0)}</span>
                        </>
                      )}
                      {paymentProcess.status === "processing" && (
                        <>
                          <div style={{ color: "var(--status-info)", fontWeight: "bold" }}>PROCESSING PIN...</div>
                          <span style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>PLEASE WAIT</span>
                        </>
                      )}
                      {paymentProcess.status === "approved" && (
                        <>
                          <div style={{ color: "var(--status-success)", fontSize: 14, fontWeight: "bold" }}>APPROVED!</div>
                          <span style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>REF: TXN-{Math.floor(100000 + Math.random() * 900000)}</span>
                        </>
                      )}
                      {paymentProcess.status === "failed" && (
                        <>
                          <div style={{ color: "var(--status-danger)", fontWeight: "bold" }}>DECLINED</div>
                          <span style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>{paymentProcess.errorMsg || "TRANSACTION CANCELLED"}</span>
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
                          fontSize: 12,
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
                      <span style={{ color: "var(--text-secondary)" }}>[00:01]</span>
                      <span>Initialize terminal: OK</span>
                    </div>
                    {paymentProcess.status !== "initiating" && (
                      <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                        <span style={{ color: "var(--text-secondary)" }}>[00:02]</span>
                        <span>Amount pushed: {settings?.currency_symbol || "₹"}{paymentModal.total_amount.toFixed(0)}</span>
                      </div>
                    )}
                    {paymentProcess.status === "processing" && (
                      <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                        <span style={{ color: "var(--text-secondary)" }}>[00:06]</span>
                        <span style={{ color: "var(--status-warning)" }}>Card Inserted. PIN verification pending.</span>
                      </div>
                    )}
                    {paymentProcess.status === "approved" && (
                      <>
                        <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                          <span style={{ color: "var(--text-secondary)" }}>[00:06]</span>
                          <span>Card Verified (VISA CHIP)</span>
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <span style={{ color: "var(--text-secondary)" }}>[00:08]</span>
                          <span style={{ color: "var(--status-success)" }}>Transaction authorized. Status: SUCCESS</span>
                        </div>
                      </>
                    )}
                    {paymentProcess.status === "failed" && (
                      <div style={{ display: "flex", gap: 8 }}>
                        <span style={{ color: "var(--text-secondary)" }}>[00:04]</span>
                        <span style={{ color: "var(--status-danger)" }}>Terminal Error: {paymentProcess.errorMsg || "Cancelled"}</span>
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
                        borderRadius: 8,
                        display: "inline-block",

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
                    <div style={{ fontSize: 16, fontWeight: 800, color: "var(--accent-color)", marginBottom: 6 }}>
                      {settings?.currency_symbol || "₹"}{paymentModal.total_amount.toFixed(0)}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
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
                      <div style={{ width: 8, height: 8, borderRadius: 8, background: "#F59E0B",  }} />
                      <span style={{ fontSize: 12, color: "var(--status-warning)", fontWeight: 600 }}>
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
                      <div style={{ width: 8, height: 8, borderRadius: 8, background: "#10B981" }} />
                      <span style={{ fontSize: 12, color: "var(--status-success)", fontWeight: 600 }}>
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
                      <div style={{ width: 8, height: 8, borderRadius: 8, background: "#EF4444" }} />
                      <span style={{ fontSize: 12, color: "var(--status-danger)", fontWeight: 600 }}>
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
                <div style={{ fontSize: 12, color: "var(--text-secondary)", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px", marginBottom: 8, textAlign: "center" }}>
                  <UIWrench aria-hidden="true" /> Simulation Dashboard (Sandbox)
                </div>
                
                {/* Auto advance toggle */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, padding: "0 6px" }}>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Auto-simulate customer interaction:</span>
                  <button 
                    onClick={() => setPaymentProcess(prev => prev ? { ...prev, autoAdvance: !prev.autoAdvance } : null)}
                    style={{
                      background: paymentProcess.autoAdvance ? "var(--accent-color)" : "var(--bg-hover)",
                      color: paymentProcess.autoAdvance ? "var(--accent-ink)" : "var(--text-secondary)",
                      border: "none",
                      padding: "4px 8px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: "bold"
                    }}
                  >
                    {paymentProcess.autoAdvance ? "ENABLED (Auto Success)" : "DISABLED (Manual)"}
                  </button>
                </div>

                <div className="form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <button 
                    disabled={paymentProcess.status === "approved"}
                    onClick={() => {
                      setPaymentProcess(prev => prev ? { ...prev, status: "approved", autoAdvance: false } : null);
                    }} 
                    style={{
                      background: "var(--bg-hover)",
                      color: "var(--text-primary)",
                      border: "none",
                      padding: "8px",
                      borderRadius: 8,
                      fontWeight: 700,
                      fontSize: 12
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
                      color: "var(--status-danger)",
                      border: "1px solid rgba(239, 68, 68, 0.3)",
                      padding: "8px",
                      borderRadius: 8,
                      fontWeight: 700,
                      fontSize: 12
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

function OrderCard({ order, onUpdate, onDelete, onPayment, onPrint, onPrintKot, wide, settings }) {
  const s = STATUS_STYLE[order.status] || STATUS_STYLE.pending;
  const isPaid = order.payment_status === "paid";
  const formatTime = (iso) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div style={{
      background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)",
      padding: 16, display: wide ? "flex" : "block", flexWrap: wide ? "wrap" : "nowrap", gap: wide ? 16 : 0,
      alignItems: wide ? "flex-start" : "unset"
    }}>
      <div style={{ flex: wide ? "0 0 200px" : "unset", marginBottom: wide ? 0 : 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <div style={{ fontWeight: 700, color: "var(--accent-color)", fontSize: 16 }}>#{order.id}</div>
          <span style={{ background: s.bg, color: s.text, padding: "3px 10px", borderRadius: 8, fontSize: 12, fontWeight: 700 }}>
            <StoredIcon value={s.icon} /> {s.label}
          </span>
        </div>
        <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 2, color: "var(--text-primary)" }}>
          {order.customer_name || "Walk-in"}
        </div>
        {order.table_number && (
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}><UIArmchair aria-hidden="true" /> {order.table_number}</div>
        )}
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>{formatTime(order.created_at)}</div>
        <div style={{ marginTop: 6 }}>
          {isPaid ? (
            <span style={{ background: "rgba(16,185,129,0.12)", color: "var(--status-success)", padding: "3px 10px", borderRadius: 8, fontSize: 12, fontWeight: 700 }}>
              <UICircleCheck aria-hidden="true" /> Paid via {order.payment_method?.toUpperCase()}
            </span>
          ) : (
            <span style={{ background: "rgba(239,68,68,0.12)", color: "var(--status-danger)", padding: "3px 10px", borderRadius: 8, fontSize: 12, fontWeight: 700 }}>
              <UIHourglass aria-hidden="true" /> Unpaid
            </span>
          )}
        </div>
      </div>

      <div style={{ flex: 1, marginBottom: wide ? 0 : 12 }}>
        {order.order_items?.map((oi, i) => (
          <div key={i} style={{
            display: "flex", justifyContent: "space-between", fontSize: 14, padding: "4px 0",
            borderBottom: i < order.order_items.length - 1 ? "1px solid var(--border-color)" : "none"
          }}>
            <span style={{ color: "var(--text-primary)" }}>{oi.quantity}× {oi.menu_item?.name || `Item #${oi.menu_item_id}`}</span>
            <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{settings?.currency_symbol || "₹"}{oi.subtotal.toFixed(0)}</span>
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--border-color)" }}>
          <span style={{ fontWeight: 700, fontSize: 14, color: "var(--text-primary)" }}>Total</span>
          <span style={{ fontWeight: 700, fontSize: 16, color: "var(--accent-color)" }}>{settings?.currency_symbol || "₹"}{order.total_amount.toFixed(0)}</span>
        </div>
        {order.note && (
          <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-secondary)", background: "var(--bg-input)", borderRadius: 8, padding: "6px 10px" }}>
            <UINotebookPen aria-hidden="true" /> {order.note}
          </div>
        )}
      </div>

      <div className="order-actions" style={{ display: "flex", gap: 8, flex: wide ? "0 0 auto" : "unset", flexDirection: wide ? "column" : "row", flexWrap: "wrap" }}>
        {s.next && (
          <button onClick={() => onUpdate(order.id, order.status)} style={{
            background: "var(--accent-color)", color: "var(--accent-ink)", border: "none",
            padding: "8px 10px", borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: "pointer",
            whiteSpace: "nowrap", flexShrink: 0, flex: 1
          }}>{NEXT_LABEL[order.status]}</button>
        )}
        {!isPaid && (
          <button onClick={onPayment} style={{
            background: "var(--bg-hover)", color: "var(--text-primary)", border: "none",
            padding: "8px 10px", borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: "pointer",
            whiteSpace: "nowrap", flexShrink: 0, flex: 1
          }}><UIWallet aria-hidden="true" /> Collect Payment</button>
        )}
        {isPaid && (
          <button onClick={() => onPrint(order)} style={{
            background: "var(--bg-hover)", color: "var(--text-primary)", border: "none",
            padding: "8px 10px", borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: "pointer",
            whiteSpace: "nowrap", flexShrink: 0, flex: 1
          }}><UIPrinter aria-hidden="true" /> Print Bill</button>
        )}
        <button onClick={() => onPrintKot(order)} style={{
          background: "var(--bg-input)", color: "var(--text-primary)", border: "1px solid var(--border-color)",
          padding: "8px 10px", borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: "pointer",
          whiteSpace: "nowrap", flexShrink: 0, flex: 1
        }}><UIReceiptText aria-hidden="true" /> Print KOT</button>
        <button onClick={() => onDelete(order.id)} style={{
          border: "1px solid rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.1)",
          color: "var(--status-danger)", borderRadius: 8, padding: "8px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer",
          whiteSpace: "nowrap", flexShrink: 0
        }}>Delete</button>
      </div>
    </div>
  );
}
