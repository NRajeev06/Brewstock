function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Print an HTML receipt/KOT/report reliably across Desktop, iPadOS Safari,
 * Android Chrome/Tablets, and mobile browsers using a direct body print root
 * instead of off-screen iframes (which print blank or get blocked on tablets).
 */
export function printDocumentHtml(innerHtml) {
  let printRoot = document.getElementById("brewstock-print-root");
  if (!printRoot) {
    printRoot = document.createElement("div");
    printRoot.id = "brewstock-print-root";
    document.body.appendChild(printRoot);
  }
  printRoot.innerHTML = innerHtml;

  const cleanup = () => {
    const el = document.getElementById("brewstock-print-root");
    if (el) el.innerHTML = "";
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);

  // Trigger print inside the active call frame (critical for iPad/iOS Safari)
  try {
    window.focus();
    window.print();
  } finally {
    // Fallback cleanup for browsers that don't fire afterprint reliably
    setTimeout(cleanup, 60000);
  }
}

export function buildKotHtml({
  orderId,
  cartItems,
  orderType,
  tableName,
  customerName,
  note,
  cafeName = "BrewStock Café",
}) {
  const nowStr = new Date().toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  const tableStr = orderType === "dine_in" ? (tableName || "Table") : "TAKEAWAY";
  const itemsHtml = (cartItems || [])
    .map((item) => {
      const qty = item.qty ?? item.quantity ?? 1;
      const name = item.name || item.menu_item?.name || "Item";
      return `
        <div class="row bold" style="margin: 6px 0;">
          <span style="font-size: 15px;">${escapeHtml(qty)}x ${escapeHtml(name)}</span>
        </div>
      `;
    })
    .join("");

  return `
    <div class="receipt-wrap">
      <div class="center bold big-hdr">${escapeHtml(cafeName)}</div>
      <div class="center bold" style="font-size: 13px; letter-spacing: 0.5px;">*** KITCHEN ORDER TICKET (KOT) ***</div>
      <div class="dashed-line"></div>
      <div class="bold" style="font-size: 14px;">KOT ORDER #: ${escapeHtml(orderId || "NEW")}</div>
      <div>DATE/TIME: ${escapeHtml(nowStr)}</div>
      <div>ORDER TYPE: <span class="bold">${orderType === "dine_in" ? `DINE IN (${escapeHtml(tableStr)})` : "TAKEAWAY"}</span></div>
      ${customerName ? `<div>CUSTOMER: ${escapeHtml(customerName)}</div>` : ""}
      <div class="dashed-line"></div>
      <div class="row bold" style="border-bottom: 1px solid #000; padding-bottom: 4px;">
        <span>QTY &amp; ITEM NAME</span>
      </div>
      ${itemsHtml}
      ${note ? `
        <div class="dashed-line"></div>
        <div class="bold" style="font-size: 13px;">INSTRUCTIONS:</div>
        <div style="font-size: 13px; font-style: italic;">${escapeHtml(note)}</div>
      ` : ""}
      <div class="dashed-line"></div>
      <div class="center bold" style="margin-top: 8px; font-size: 12px;">*** FOR KITCHEN USE ONLY ***</div>
    </div>
  `;
}

export function buildBillHtml(order, settings = {}) {
  const now = new Date(order.paid_at || order.created_at || Date.now()).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  const cafeName = settings?.name || "BrewStock Cafe";
  const currency = settings?.currency_symbol || "Rs.";

  const format = value => escapeHtml(currency) + Number(value ?? 0).toFixed(2);
  const row = (label, value) => '<div class="row"><span>' + escapeHtml(label) + '</span><span>' + format(value) + '</span></div>';
  const breakdown = [
    ...(order.subtotal == null ? [] : [row("Subtotal", order.subtotal)]),
    ...(order.discount_amount > 0 ? [row("Discount", -order.discount_amount)] : []),
    ...(order.service_charge_amount > 0 ? [row("Service charge", order.service_charge_amount)] : []),
    ...(order.charges || []).map(charge => row(charge.name, charge.amount)),
    ...(order.loyalty_points_redeemed > 0 ? [row("Loyalty redemption", -order.loyalty_points_redeemed)] : []),
  ].join("");
  const cash = order.payment_method === "cash" && order.amount_tendered != null
    ? row("Received", order.amount_tendered) + row("Change", order.change_returned)
    : "";

  const itemsHtml = (order.order_items || [])
    .map((item) => `
      <div class="row">
        <span>${escapeHtml(item.quantity)}x ${escapeHtml(item.menu_item?.name || "Item")}</span>
        <span>${escapeHtml(currency)}${Number(item.subtotal || 0).toFixed(2)}</span>
      </div>
    `)
    .join("");

  return `
    <div class="receipt-wrap">
      <div class="center bold logo">${escapeHtml(cafeName)}</div>
      <div class="center">Thank you for visiting!</div>
      ${order.bill_business_name ? '<div class="center">' + escapeHtml(order.bill_business_name) + '</div>' : ""}
      ${order.bill_gstin ? "<div>GSTIN " + escapeHtml(order.bill_gstin) + "</div>" : ""}
      <div class="dashed-line"></div>
      <div>Order #: ${escapeHtml(order.id)}</div>
      <div>Date: ${escapeHtml(now)}</div>
      <div>Customer: ${escapeHtml(order.customer_name || "Walk-in")}</div>
      <div>Table: ${escapeHtml(order.table_number || "N/A")}</div>
      ${order.payment_method ? `<div>Payment: ${escapeHtml(order.payment_method.toUpperCase())}</div>` : ""}
      <div class="dashed-line"></div>
      <div class="row bold"><span>Item</span><span>Amt</span></div>
      <div class="dashed-line"></div>
      ${itemsHtml}
      <div class="dashed-line"></div>
      ${order.subtotal == null ? "<div>Legacy order</div>" : ""}
      ${breakdown}
      <div class="dashed-line"></div>
      <div class="row big bold"><span>TOTAL</span><span>${escapeHtml(currency)}${Number(order.total_amount || 0).toFixed(2)}</span></div>
      ${cash}
      <div class="dashed-line"></div>
      <div class="center" style="margin-top: 8px;">Powered by BrewStock</div>
    </div>
  `;
}

export function buildSettlementHtml({ settlementData, settings = {} }) {
  const currency = settings?.currency_symbol || "₹";
  const cafeName = settings?.name || "BREWSTOCK CAFÉ POS";
  const floatVal = Number(settlementData.opening_float ?? 0);
  const expectedCash = Number(settlementData.expected_cash ?? 0);

  return `
    <div class="receipt-wrap">
      <div class="center" style="margin-bottom: 10px;">
        <div class="bold" style="font-size: 17px;">${escapeHtml(cafeName)}</div>
        <div class="bold" style="font-size: 13px; margin-top: 4px;">*** DAILY POS SETTLEMENT REPORT ***</div>
      </div>
      <div class="dashed-line"></div>
      <div>DATE: ${escapeHtml(settlementData.settlement_date)}  TIME: ${escapeHtml((settlementData.settlement_time || "").split(" ")[1] || "")}</div>
      <div>REPORT TYPE: Z-Report (Shift End)</div>
      <div>SHIFT HOURS: ${escapeHtml(settlementData.first_order_time)} - ${escapeHtml(settlementData.last_order_time)}</div>
      <div class="dashed-line"></div>
      <div class="row"><span>GROSS REVENUE:</span><span class="bold">${escapeHtml(currency)}${Number(settlementData.total_revenue || 0).toFixed(2)}</span></div>
      <div class="row"><span>TOTAL ORDERS:</span><span>${escapeHtml(settlementData.total_orders)}</span></div>
      <div class="row"><span>COMPLETED ORDERS:</span><span>${escapeHtml(settlementData.completed_orders)}</span></div>
      <div class="row"><span>AVERAGE TICKET:</span><span>${escapeHtml(currency)}${Number(settlementData.avg_bill || 0).toFixed(2)}</span></div>
      <div class="dashed-line"></div>
      <div class="bold" style="margin: 4px 0;">PAYMENT BREAKDOWN:</div>
      <div class="row"><span>CASH SALES:</span><span>${escapeHtml(currency)}${Number(settlementData.cash_revenue || 0).toFixed(2)}</span></div>
      <div class="row"><span>CARD SALES:</span><span>${escapeHtml(currency)}${Number(settlementData.card_revenue || 0).toFixed(2)}</span></div>
      <div class="row"><span>UPI SALES:</span><span>${escapeHtml(currency)}${Number(settlementData.upi_revenue || 0).toFixed(2)}</span></div>
      <div class="dashed-line"></div>
      <div class="bold" style="margin: 4px 0;">CASH DRAWER RECONCILIATION:</div>
      <div class="row"><span>OPENING FLOAT:</span><span>${escapeHtml(currency)}${floatVal.toFixed(2)}</span></div>
      <div class="row"><span>CASH SALES:</span><span>+${escapeHtml(currency)}${Number(settlementData.cash_revenue || 0).toFixed(2)}</span></div>
      <div class="row bold"><span>EXPECTED CASH:</span><span>=${escapeHtml(currency)}${expectedCash.toFixed(2)}</span></div>
      <div class="dashed-line"></div>
      <div class="row"><span>DINE IN ORDERS:</span><span>${escapeHtml(settlementData.dine_in_orders)}</span></div>
      <div class="row"><span>TAKEAWAY ORDERS:</span><span>${escapeHtml(settlementData.takeaway_orders)}</span></div>
      <div class="dashed-line"></div>
      <div style="margin-top: 18px;">
        <div>VERIFIED BY: ______________________</div>
        <div style="margin-top: 8px;">SIGNATURE: ________________________</div>
      </div>
      <div class="center" style="margin-top: 14px; font-size: 11px;">*** END OF SETTLEMENT REPORT ***</div>
    </div>
  `;
}
