import { Banknote, Smartphone, CreditCard as UICreditCard, Eye as UIEye, ReceiptText as UIReceiptText, Trophy as UITrophy } from "lucide-react";
import { ListFilters, ResponsiveRow } from "../components/ResponsiveList";
import { Button, EmptyState, Skeleton } from "../components/UI";
import { useEffect, useState, useMemo } from "react";
import { apiError, exportRevenueCSV, getRevenueSummary } from "../api";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, PieChart, Pie } from "recharts";
import { BillAmounts } from "../components/BillingSummary";
import { formatMoney } from "../billingView";
import toast from "react-hot-toast";
import Modal from "../components/Modal";

const PERIODS = [
  { id: "today", label: "Today" },
  { id: "week",  label: "This Week" },
  { id: "month", label: "This Month" },
  { id: "all",   label: "All Time" },
];

const COLORS = ["#94A3B8", "#3B82F6", "#10B981", "#8B5CF6", "#EF4444", "#F59E0B", "#06B6D4", "#EC4899"];

const PAYMENT_COLORS = { cash: "#10B981", card: "#3B82F6", upi: "#8B5CF6" };
const PAYMENT_ICONS = { cash: <Banknote aria-hidden="true" />, card: <UICreditCard aria-hidden="true" />, upi: <Smartphone aria-hidden="true" /> };

const tooltipTextStyle = { color: "var(--text-primary)" };
const tooltipStyle = {
  background: "var(--bg-card)", border: "1px solid var(--border-color)",
  borderRadius: 8, color: "var(--text-primary)", fontSize: 12
};

const formatDate = (isoStr) => {
  if (!isoStr) return "N/A";
  try {
    const d = new Date(isoStr);
    return d.toLocaleString("en-US", {
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
    });
  } catch (e) {
    return isoStr;
  }
};

export default function Revenue({ settings }) {
  const [period, setPeriod] = useState("today");
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);

  // Filters for completed orders table
  const [searchQuery, setSearchQuery] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Selected order for details modal
  const [selectedOrder, setSelectedOrder] = useState(null);

  const load = (p) => {
    setLoadError(false);
    setLoading(true);
    getRevenueSummary(p)
      .then(setData)
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(period); }, [period]);

  const chartData = data?.period === "today" ? data?.hourly_data : data?.daily_data;
  const chartKey  = data?.period === "today" ? "hour" : "day";

  const paymentData = data ? [
    { name: "Cash", value: data.payment_breakdown.cash || 0, color: PAYMENT_COLORS.cash },
    { name: "Card", value: data.payment_breakdown.card || 0, color: PAYMENT_COLORS.card },
    { name: "UPI",  value: data.payment_breakdown.upi || 0,  color: PAYMENT_COLORS.upi },
  ].filter(p => p.value > 0) : [];

  const completedOrders = useMemo(() => {
    if (!data?.completed_orders) return [];
    return data.completed_orders.filter(order => {
      // Search filter
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q || 
        `#${order.id}`.includes(q) ||
        (order.customer_name && order.customer_name.toLowerCase().includes(q)) ||
        (order.table_number && order.table_number.toLowerCase().includes(q)) ||
        order.items.some(item => item.name.toLowerCase().includes(q));

      // Payment filter
      const matchesPayment = paymentFilter === "all" || order.payment_method?.toLowerCase() === paymentFilter.toLowerCase();

      // Status filter
      const matchesStatus = statusFilter === "all" || 
        (statusFilter === "completed" && order.status === "completed") ||
        (statusFilter === "paid" && order.payment_status === "paid") ||
        (statusFilter === "unpaid" && order.payment_status === "unpaid");

      return matchesSearch && matchesPayment && matchesStatus;
    });
  }, [data?.completed_orders, searchQuery, paymentFilter, statusFilter]);

  const currencySymbol = settings?.currency_symbol || "₹";

  return (
    <div className="page-pad" style={{ overflowY: "auto", height: "100%" }}>

      {/* Period Tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 24, flexWrap: "wrap" }}>
        {PERIODS.map(p => (
          <button key={p.id} onClick={() => setPeriod(p.id)} style={{
            padding: "10px 22px", borderRadius: 10, border: "none", fontWeight: 700, fontSize: 14,
            background: period === p.id ? "var(--accent-color)" : "var(--bg-card)",
            color: period === p.id ? "var(--accent-ink)" : "var(--text-secondary)",
            transition: "all 0.15s"
          }}>{p.label}</button>
        ))}
      </div>

      {loading ? <Skeleton label="Loading revenue" /> : loadError ? <EmptyState title="Could not load revenue" error /> : !data ? <EmptyState title="No revenue data" /> : (
        <>
          <dl className="grid-4 metric-strip">
            <div><dt>Total revenue</dt><dd>{currencySymbol}{data.total_revenue.toFixed(0)}</dd></div>
            <div><dt>Paid orders</dt><dd>{data.total_orders}</dd></div>
            <div><dt>Completed orders</dt><dd>{data.completed_orders_count ?? data.total_orders}</dd></div>
            <div><dt>Average bill</dt><dd>{currencySymbol}{data.avg_bill.toFixed(0)}</dd></div>
          </dl>
          <section className="revenue-charges">
            <h2>Charges collected</h2>
            <dl className="bill-amounts">
              {Object.entries(data.charges_by_name || {}).map(([name, amount]) =>
                <div key={name}><dt>{name}</dt><dd>{formatMoney(amount, currencySymbol)}</dd></div>)}
              <div><dt>Total charges</dt><dd>{formatMoney(data.total_charges_collected ?? 0, currencySymbol)}</dd></div>
            </dl>
            <Button onClick={() => exportRevenueCSV(period).catch(error => toast.error(apiError(error)))}>Export revenue CSV</Button>
          </section>
          <p className="revenue-upi">Paid via UPI <strong>{currencySymbol}{(data.payment_breakdown.upi || 0).toFixed(0)}</strong></p>

          <div className="grid-2" style={{ marginBottom: 20 }}>

            {/* Revenue Chart */}
            <div style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)", padding: 24 }}>
              <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)", marginBottom: 20 }}>
                {period === "today" ? "Hourly Revenue" : "Daily Revenue"}
              </div>
              {!chartData || chartData.length === 0 ? (
                <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: 40 }}>
                  No paid orders {period === "today" ? "today" : "in this period"} yet
                </div>
              ) : (
                <div style={{ width: "100%", height: 240, minHeight: 240 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ left: 0 }}>
                      <XAxis dataKey={chartKey} tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                      <YAxis tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                      <Tooltip
                        formatter={(v) => [`${currencySymbol}${v.toFixed(0)}`, "Revenue"]}
                        contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipTextStyle}
                      />
                      <Bar isAnimationActive={false} dataKey="revenue" radius={[6, 6, 0, 0]}>
                        {chartData.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Payment Method Breakdown */}
            <div style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)", padding: 24 }}>
              <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)", marginBottom: 20 }}>
                Payment Method Breakdown
              </div>
              {paymentData.length === 0 ? (
                <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: 40 }}>
                  No payments recorded yet
                </div>
              ) : (
                <>
                  <div style={{ width: "100%", height: 160, minHeight: 160 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie isAnimationActive={false}
                          data={paymentData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={70}
                          innerRadius={40}
                        >
                          {paymentData.map((entry, i) => (
                            <Cell key={i} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v) => `${currencySymbol}${v.toFixed(0)}`} contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipTextStyle} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 8 }}>
                    {["cash", "card", "upi"].map(method => (
                      <div key={method} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <div style={{ width: 10, height: 10, borderRadius: 8, background: PAYMENT_COLORS[method] }} />
                          <span style={{ color: "var(--text-secondary)", fontSize: 14 }}>
                            {PAYMENT_ICONS[method]} {method.toUpperCase()}
                          </span>
                        </div>
                        <span style={{ color: "var(--text-primary)", fontWeight: 700, fontSize: 14 }}>
                          {currencySymbol}{(data.payment_breakdown[method] || 0).toFixed(0)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Top Selling Items */}
          <div style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)", padding: 24, marginBottom: 20 }}>
            <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)", marginBottom: 20 }}>
              <UITrophy aria-hidden="true" /> Top Selling Items
            </div>
            {data.top_items.length === 0 ? (
              <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: 40 }}>
                No sales data yet
              </div>
            ) : (
              <div className="grid-2" style={{ gap: 16 }}>

                {/* Bar chart */}
                <div style={{ width: "100%", height: 240, minHeight: 240 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.top_items} layout="vertical" margin={{ left: 10 }}>
                      <XAxis type="number" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} width={100} />
                      <Tooltip formatter={(v) => [`${currencySymbol}${v.toFixed(0)}`, "Revenue"]} contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipTextStyle} />
                      <Bar isAnimationActive={false} dataKey="revenue" radius={[0, 6, 6, 0]}>
                        {data.top_items.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Table */}
                <div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: "8px 16px", marginBottom: 8 }}>
                    <span style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>Item</span>
                    <span style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>Qty</span>
                    <span style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>Revenue</span>
                  </div>
                  {data.top_items.map((item, i) => (
                    <div key={item.name} style={{
                      display: "grid", gridTemplateColumns: "1fr auto auto", gap: "8px 16px",
                      padding: "10px 0", borderBottom: "1px solid var(--border-color)",
                      alignItems: "center"
                    }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ width: 8, height: 8, borderRadius: 8, background: COLORS[i % COLORS.length], flexShrink: 0 }} />
                        <span style={{ color: "var(--text-primary)", fontSize: 14, fontWeight: 500 }}>{item.name}</span>
                      </div>
                      <span style={{ color: "var(--text-secondary)", fontSize: 14, textAlign: "right" }}>{item.qty}</span>
                      <span style={{ color: "var(--status-success)", fontSize: 14, fontWeight: 700, textAlign: "right" }}>{currencySymbol}{item.revenue.toFixed(0)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 🧾 Orders Completed & Details Section */}
          <div style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)", padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16, marginBottom: 20 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 8 }}>
                  <UIReceiptText aria-hidden="true" /> Completed Orders & Details
                  <span style={{
                    fontSize: 12, padding: "2px 10px", borderRadius: 8,
                    background: "rgba(139,92,246,0.15)", color: "var(--status-info)", fontWeight: 700
                  }}>
                    {completedOrders.length} {completedOrders.length === 1 ? "Order" : "Orders"}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
                  Detailed list of fulfilled and paid orders for {PERIODS.find(p => p.id === period)?.label.toLowerCase()}
                </div>
              </div>

              {/* Filters */}
              <ListFilters>
                {/* Search */}
                <input aria-label="Search order #, customer, item"
                  type="text"
                  placeholder="Search order #, customer, item…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    padding: "8px 14px", borderRadius: 10, border: "1px solid var(--border-color)",
                    background: "var(--bg-input)", color: "var(--text-primary)", fontSize: 14, outline: "none",
                    minWidth: 200
                  }}
                />

                {/* Payment filter */}
                <select
                  aria-label="Payment method" value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value)}
                  style={{
                    padding: "8px 12px", borderRadius: 10, border: "1px solid var(--border-color)",
                    background: "var(--bg-input)", color: "var(--text-primary)", fontSize: 14, outline: "none"
                  }}
                >
                  <option value="all">All Payment Methods</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="upi">UPI</option>
                </select>

                {/* Status filter */}
                <select
                  aria-label="Order status" value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  style={{
                    padding: "8px 12px", borderRadius: 10, border: "1px solid var(--border-color)",
                    background: "var(--bg-input)", color: "var(--text-primary)", fontSize: 14, outline: "none"
                  }}
                >
                  <option value="all">All Order Status</option>
                  <option value="completed">Completed</option>
                  <option value="paid">Paid</option>
                </select>
              </ListFilters>
            </div>

            {completedOrders.length === 0 ? (
              <div style={{ textAlign: "center", color: "var(--text-secondary)", padding: 40, fontSize: 14 }}>
                No completed orders found for this period matching your filter.
              </div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="revenue-orders-table responsive-list" style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 14 }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--border-color)", color: "var(--text-secondary)", fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5 }}>
                      <th scope="col" style={{ padding: "12px 14px" }}>Order ID</th>
                      <th scope="col" style={{ padding: "12px 14px" }}>Date & Time</th>
                      <th scope="col" style={{ padding: "12px 14px" }}>Customer / Table</th>
                      <th scope="col" style={{ padding: "12px 14px" }}>Items Summary</th>
                      <th scope="col" style={{ padding: "12px 14px" }}>Payment Method</th>
                      <th scope="col" style={{ padding: "12px 14px" }}>Status</th>
                      <th scope="col" style={{ padding: "12px 14px", textAlign: "right" }}>Total Amount</th>
                      <th scope="col" style={{ padding: "12px 14px", textAlign: "center" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {completedOrders.map((order) => {
                      const itemsSummary = order.items.map(i => `${i.quantity}x ${i.name}`).join(", ");
                      const displaySummary = itemsSummary.length > 35 ? itemsSummary.slice(0, 35) + "…" : itemsSummary;
                      
                      return (
                        <ResponsiveRow key={order.id} columns={["Order", "Date", "Customer / table", "Items", "Payment", "Status", "Total", "Actions"]} summary={[0, 2, 6, 7]} numeric={[6]} style={{ borderBottom: "1px solid var(--border-color)", transition: "background 0.15s" }}>
                          <td style={{ padding: "12px 14px", fontWeight: 700, color: "var(--accent-color)" }}>
                            #{order.id}
                          </td>
                          <td style={{ padding: "12px 14px", color: "var(--text-secondary)" }}>
                            {formatDate(order.created_at)}
                          </td>
                          <td style={{ padding: "12px 14px", color: "var(--text-primary)", fontWeight: 500 }}>
                            {order.customer_name}
                            <span style={{ fontSize: 12, color: "var(--text-secondary)", marginLeft: 6 }}>
                              ({order.table_number !== "N/A" ? `Table ${order.table_number}` : "Takeaway"})
                            </span>
                          </td>
                          <td style={{ padding: "12px 14px", color: "var(--text-secondary)", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={itemsSummary}>
                            {displaySummary}
                          </td>
                          <td style={{ padding: "12px 14px" }}>
                            <span style={{
                              display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 10px", borderRadius: 8,
                              background: PAYMENT_COLORS[order.payment_method?.toLowerCase()] ? `${PAYMENT_COLORS[order.payment_method.toLowerCase()]}1A` : "rgba(255,255,255,0.08)",
                              color: "var(--text-primary)",
                              fontWeight: 600, fontSize: 12
                            }}>
                              {PAYMENT_ICONS[order.payment_method?.toLowerCase()] || <UICreditCard aria-hidden="true" />} {order.payment_method ? order.payment_method.toUpperCase() : "N/A"}
                            </span>
                          </td>
                          <td style={{ padding: "12px 14px" }}>
                            <span style={{
                              display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 10px", borderRadius: 8,
                              background: order.status === "completed" ? "rgba(139,92,246,0.15)" : "rgba(16,185,129,0.15)",
                              color: order.status === "completed" ? "var(--status-info)" : "var(--status-success)",
                              fontWeight: 600, fontSize: 12
                            }}>
                              {order.status === "completed" ? "Completed" : "Paid"}
                            </span>
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 700, color: "var(--status-success)" }}>
                            {currencySymbol}{order.total_amount.toFixed(2)}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "center" }}>
                            <button
                              onClick={() => setSelectedOrder(order)}
                              style={{
                                padding: "6px 14px", borderRadius: 8, border: "1px solid var(--border-color)",
                                background: "var(--bg-input)", color: "var(--text-primary)", fontWeight: 600, fontSize: 12,
                                transition: "all 0.15s"
                              }}
                            >
                              <UIEye aria-hidden="true" /> Details
                            </button>
                          </td>
                        </ResponsiveRow>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Order Details Modal */}
      {selectedOrder && (
        <Modal
          title={`Order #${selectedOrder.id} Details`}
          onClose={() => setSelectedOrder(null)}
          width={560}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            
            {/* Header badges */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 14, borderBottom: "1px solid var(--border-color)" }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "var(--text-primary)" }}>
                  Order #{selectedOrder.id}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                  Placed on {formatDate(selectedOrder.created_at)}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <span style={{
                  padding: "4px 12px", borderRadius: 10, fontSize: 12, fontWeight: 700,
                  background: selectedOrder.status === "completed" ? "rgba(139,92,246,0.15)" : "rgba(16,185,129,0.15)",
                  color: selectedOrder.status === "completed" ? "var(--status-info)" : "var(--status-success)"
                }}>
                  {selectedOrder.status.toUpperCase()}
                </span>
                <span style={{
                  padding: "4px 12px", borderRadius: 10, fontSize: 12, fontWeight: 700,
                  background: "rgba(16,185,129,0.15)", color: "var(--status-success)"
                }}>
                  {selectedOrder.payment_status.toUpperCase()}
                </span>
              </div>
            </div>

            {/* Info Grid */}
            <div className="form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, background: "var(--bg-input)", padding: 14, borderRadius: 8 }}>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>Customer</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", marginTop: 2 }}>{selectedOrder.customer_name}</div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>Table / Location</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", marginTop: 2 }}>
                  {selectedOrder.table_number !== "N/A" ? `Table ${selectedOrder.table_number}` : "Takeaway"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>Payment Method</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", marginTop: 2 }}>
                  {PAYMENT_ICONS[selectedOrder.payment_method?.toLowerCase()] || <UICreditCard aria-hidden="true" />} {selectedOrder.payment_method ? selectedOrder.payment_method.toUpperCase() : "N/A"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>Paid Timestamp</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", marginTop: 2 }}>
                  {formatDate(selectedOrder.paid_at || selectedOrder.created_at)}
                </div>
              </div>
            </div>

            {/* Items Table */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>
                Items Ordered ({selectedOrder.items.reduce((acc, i) => acc + i.quantity, 0)})
              </div>
              <div style={{ border: "1px solid var(--border-color)", borderRadius: 8, overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: "var(--bg-input)", color: "var(--text-secondary)", fontSize: 12, textTransform: "uppercase" }}>
                      <th scope="col" style={{ padding: "10px 14px" }}>Item Name</th>
                      <th scope="col" style={{ padding: "10px 14px", textAlign: "center" }}>Qty</th>
                      <th scope="col" style={{ padding: "10px 14px", textAlign: "right" }}>Price</th>
                      <th scope="col" style={{ padding: "10px 14px", textAlign: "right" }}>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedOrder.items.map((item, idx) => (
                      <tr key={idx} style={{ borderTop: "1px solid var(--border-color)" }}>
                        <td style={{ padding: "10px 14px", fontWeight: 600, color: "var(--text-primary)" }}>{item.name}</td>
                        <td style={{ padding: "10px 14px", textAlign: "center", color: "var(--text-secondary)" }}>x{item.quantity}</td>
                        <td style={{ padding: "10px 14px", textAlign: "right", color: "var(--text-secondary)" }}>{currencySymbol}{item.unit_price.toFixed(2)}</td>
                        <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "var(--text-primary)" }}>{currencySymbol}{item.subtotal.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Note if present */}
            {selectedOrder.note && (
              <div style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)", borderRadius: 10, padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--status-warning)", textTransform: "uppercase" }}>Note</div>
                <div style={{ fontSize: 14, color: "var(--text-primary)", marginTop: 2 }}>{selectedOrder.note}</div>
              </div>
            )}

            {/* Total Footer */}
            <div style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "14px 18px", borderRadius: 8, background: "var(--bg-input)",
              border: "1px solid var(--border-color)", marginTop: 4
            }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--text-secondary)" }}>Grand Total</span>
              <span style={{ fontSize: 20, fontWeight: 800, color: "var(--status-success)" }}>
                {currencySymbol}{selectedOrder.total_amount.toFixed(2)}
              </span>
            </div>
              {selectedOrder.bill_business_name && <p>{selectedOrder.bill_business_name}</p>}
              {selectedOrder.bill_gstin && <p>GSTIN {selectedOrder.bill_gstin}</p>}
              {selectedOrder.subtotal == null && <p>Legacy order</p>}
              <BillAmounts bill={selectedOrder} currency={currencySymbol} />


            {/* Close button */}
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
              <button
                onClick={() => setSelectedOrder(null)}
                style={{
                  padding: "10px 24px", borderRadius: 10, border: "none",
                  background: "var(--accent-color)", color: "var(--accent-ink)", fontWeight: 700, fontSize: 14
                }}
              >
                Close
              </button>
            </div>

          </div>
        </Modal>
      )}

    </div>
  );
}