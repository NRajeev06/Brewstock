import { useEffect, useState } from "react";
import { Button, Field, Input } from "./UI";
import { apiError, quoteCash } from "../api";
import { formatMoney } from "../billingView";

export function BillAmounts({ bill, currency }) {
  const rows = [
    ...(bill.subtotal == null ? [] : [["Subtotal", bill.subtotal]]),
    ...((bill.discount_amount || 0) > 0 ? [["Discount", -bill.discount_amount]] : []),
    ...((bill.service_charge_amount || 0) > 0 ? [["Service charge", bill.service_charge_amount]] : []),
    ...(bill.charges || []).map(charge => [charge.name, charge.amount]),
    ...((bill.loyalty_points_redeemed || 0) > 0 ? [["Loyalty redemption", -bill.loyalty_points_redeemed]] : []),
  ];
  return <dl className="bill-amounts">
    {rows.map(([name, value], i) => <div key={name + i}><dt>{name}</dt><dd>{formatMoney(value, currency)}</dd></div>)}
    <div className="bill-total"><dt>Total</dt><dd>{formatMoney(bill.total_amount, currency)}</dd></div>
    {bill.payment_method === "cash" && bill.amount_tendered != null && <>
      <div><dt>Received</dt><dd>{formatMoney(bill.amount_tendered, currency)}</dd></div>
      <div><dt>Change</dt><dd>{formatMoney(bill.change_returned, currency)}</dd></div>
    </>}
  </dl>;
}

export function CashPayment({ order, currency, busy, submit }) {
  const [entry, setEntry] = useState("");
  const [result, setResult] = useState(null);
  const [quickAmounts, setQuickAmounts] = useState([]);
  const [retry, setRetry] = useState(0);
  const valid = entry === "" || /^[0-9]{1,14}(?:[.][0-9]{0,2})?$/.test(entry);
  useEffect(() => {
    if (!valid || busy) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      quoteCash(order.id, entry === "" ? null : entry, controller.signal).then(data => {
        if (!controller.signal.aborted) {
          setResult({ entry, data });
          setQuickAmounts(data.suggestions || []);
        }
      }).catch(error => {
        if (!controller.signal.aborted) setResult({ entry, error: apiError(error) });
      });
    }, entry === "" ? 0 : 140);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [entry, order.id, retry, busy, valid]);

  const fresh = valid && result?.entry === entry ? result : null;
  const quote = fresh?.data;
  const canConfirm = !busy && quote?.can_confirm === true;
  const short = quote && Number(quote.short_by) > 0;
  return <form className="account-form" onSubmit={event => {
    event.preventDefault();
    if (canConfirm) submit("cash", quote.amount_tendered);
  }}>
    <Field label="Amount received"><Input type="text" inputMode="decimal" autoFocus
      value={entry} onChange={e => setEntry(e.target.value.replace(",", "."))} disabled={busy} /></Field>
    <div className="account-links" aria-label="Quick cash amounts">
      <Button type="button" disabled={busy} onClick={() => setEntry(Number(order.total_amount).toFixed(2))}>Exact</Button>
      {quickAmounts.map(amount => <Button type="button" key={amount} disabled={busy}
        onClick={() => setEntry(Number(amount).toFixed(2))}>{formatMoney(amount, currency)}</Button>)}
    </div>
    {!valid && <p role="alert">Enter an amount with up to two decimal places.</p>}
    {fresh?.error && <div role="alert">{fresh.error} <Button type="button" onClick={() => setRetry(x => x + 1)}>Retry</Button></div>}
    <div role="status" className={short ? "payment-short" : "cash-change"}>
      {short ? "Short by " + formatMoney(quote.short_by, currency)
        : <>Change to return <strong>{formatMoney(quote?.change_returned, currency)}</strong></>}
    </div>
    <Button type="submit" variant="primary" disabled={!canConfirm}>{busy ? "Recording payment…" : "Confirm cash payment"}</Button>
  </form>;
}
