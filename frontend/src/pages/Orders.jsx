import StoredIcon from "../components/StoredIcon";
import { Armchair as UIArmchair, CircleCheck as UICircleCheck, Hourglass as UIHourglass, NotebookPen as UINotebookPen, Printer as UIPrinter, ReceiptText as UIReceiptText, Wallet as UIWallet } from "lucide-react";
import { RefreshCw } from "lucide-react";
import { Badge, Button, EmptyState, Skeleton, Tabs } from "../components/UI";
import { useState } from "react";
import useCafeQuery from "../useCafeQuery";
import { getOrders, updateOrderStatus, deleteOrder, collectPayment, triggerCardTerminal, apiError } from "../api";
import { BillAmounts, CashPayment } from "../components/BillingSummary";
import { formatMoney } from "../billingView";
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
  const [method, setMethod] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [paymentError, setPaymentError] = useState("");
  const currency = settings?.currency_symbol || "₹";

  const handleStatusUpdate = async (id, currentStatus) => {
    const next = STATUS_STYLE[currentStatus]?.next;
    if (!next) return;
    try {
      await updateOrderStatus(id, next);
      toast.success(`Order marked as ${next}!`);
      load();
    } catch (error) {
      toast.error(apiError(error, "Failed to update status."));
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Delete this order?")) return;
    try {
      await deleteOrder(id);
      toast.success("Order deleted");
      load();
    } catch (error) { toast.error(apiError(error)); }
  };

  const handleCollectPayment = async (selectedMethod, amount) => {
    if (recordingPayment) return;
    setRecordingPayment(true);
    setPaymentError("");
    try {
      if (selectedMethod === "card") await triggerCardTerminal(paymentModal.id);
      else {
        const paid = await collectPayment(paymentModal.id, selectedMethod, amount);
        if (selectedMethod === "cash") setReceipt(paid);
      }
      toast.success("Payment recorded.");
      setPaymentModal(null);
      load();
    } catch (error) {
      setPaymentError(apiError(error, "Failed to record payment."));
    } finally {
      setRecordingPayment(false);
    }
  };

  const handlePrint = (order) => {
    printDocumentHtml(buildBillHtml(order, settings));
  };

  const handlePrintKot = (order) => {
    const isTakeaway = order.order_type ? order.order_type === "takeaway" : (order.note || "").toUpperCase().includes("TAKEAWAY") || !order.table_number;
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
      onPayment={() => { setMethod(""); setPaymentError(""); setPaymentModal(order); }} onReceipt={setReceipt} onPrint={handlePrint} onPrintKot={handlePrintKot} settings={settings} />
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

      {paymentModal && <Modal title={"Collect Payment — Order #" + paymentModal.id}
        onClose={() => { if (!recordingPayment) setPaymentModal(null); }} width={450}>
        <dl className="bill-amounts"><div className="bill-total"><dt>Amount due</dt>
          <dd>{formatMoney(paymentModal.total_amount, currency)}</dd></div></dl>
        {paymentError && <p role="alert">{paymentError}</p>}
        {!method ? <div className="account-links">{PAYMENT_METHODS.map(m =>
          <Button key={m.id} type="button" onClick={() => setMethod(m.id)}>{m.label}</Button>)}</div>
          : <>
            {method === "cash" ? <CashPayment order={paymentModal} currency={currency}
              busy={recordingPayment} submit={handleCollectPayment} /> : <div className="account-form">
                <p>{method === "upi" ? "Collect on your own UPI QR or machine, then confirm."
                  : settings?.swipe_terminal_type === "simulated" ? "Run a simulated card payment."
                  : "Send the amount to the card terminal and wait for approval."}</p>
                <Button type="button" variant="primary" disabled={recordingPayment} onClick={() => handleCollectPayment(method)}>
                  {recordingPayment ? "Recording payment…" : method === "upi" ? "Confirm UPI payment" : "Confirm card payment"}
                </Button>
              </div>}
            <Button type="button" disabled={recordingPayment} onClick={() => { setMethod(""); setPaymentError(""); }}>Other payment methods</Button>
          </>}
      </Modal>}
      {receipt && <Modal title={"Receipt — Order #" + receipt.id} onClose={() => setReceipt(null)} width={450}>
        {receipt.bill_business_name && <strong>{receipt.bill_business_name}</strong>}
        {receipt.bill_gstin && <p>GSTIN {receipt.bill_gstin}</p>}
        {receipt.subtotal == null && <p>Legacy order</p>}
        <ul>{(receipt.order_items || []).map(item => <li key={item.id ?? item.menu_item_id}>
          {item.quantity} × {item.menu_item?.name || "Item"} · {formatMoney(item.subtotal, currency)}
        </li>)}</ul>
        <BillAmounts bill={receipt} currency={currency} />
        <Button onClick={() => handlePrint(receipt)}>Print receipt</Button>
      </Modal>}
    </div>
  );
}

function OrderCard({ order, onUpdate, onDelete, onPayment, onReceipt, onPrint, onPrintKot, wide, settings }) {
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
          <span style={{ fontWeight: 700, fontSize: 16, color: "var(--accent-color)" }}>{settings?.currency_symbol || "₹"}{Number(order.total_amount).toFixed(2)}</span>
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
        {isPaid && <Button onClick={() => onReceipt(order)}>View receipt</Button>}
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
