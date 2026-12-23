import { useState } from "react";
import { Plus, ReceiptText } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Panel, Select, Skeleton } from "../components/UI";
import { apiError, deleteCharge, getCharges, saveCharge } from "../api";
import useCafeQuery from "../useCafeQuery";

const empty = { name: "", type: "percentage", value: "0", applies_to: "all", active: false };
const gst = { ...empty, name: "GST" };
const packaging = { ...empty, name: "Packaging charge", type: "flat", applies_to: "takeaway" };
const coverage = { all: "All orders", dine_in: "Dine-in only", takeaway: "Takeaway only" };

export default function TaxesCharges() {
  const query = useCafeQuery("/charges/", getCharges, { includeCafeParam: false });
  const [form, setForm] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      await action();
    } catch (error) {
      setFeedback(apiError(error));
    } finally {
      setBusy(false);
    }
  }

  function open(row) {
    setFeedback("");
    setForm(row);
  }

  const field = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  return <Panel className="workspace-panel">
    <div className="workspace-section">
      <h2><ReceiptText aria-hidden="true" /> Taxes &amp; Charges</h2>
      {feedback && <p className="workspace-feedback" role="alert">{feedback}</p>}
      <div className="workspace-toolbar">
        <Button onClick={() => open(empty)} disabled={busy || !query.data}><Plus size={16} aria-hidden="true" /> Add charge</Button>
        <Button variant="ghost" onClick={() => open(gst)} disabled={busy || !query.data}>GST template</Button>
        <Button variant="ghost" onClick={() => open(packaging)} disabled={busy || !query.data}>Packaging template</Button>
      </div>
    </div>
    {query.error ? <EmptyState title="Could not load charges" error><Button onClick={query.refresh}>Retry</Button></EmptyState>
      : query.loading ? <Skeleton label="Loading charges" rows={2} />
      : query.data.length === 0 ? <EmptyState title="No charges configured" />
      : <ul className="workspace-list" aria-label="Configured charges">{query.data.map(row => <li className="workspace-row" key={row.id}>
        <div>
          <div className="workspace-row-heading"><strong>{row.name}</strong><Badge tone={row.active ? "positive" : "neutral"}>{row.active ? "Active" : "Inactive"}</Badge></div>
          <p className="workspace-muted">{row.value}{row.type === "percentage" ? "%" : " flat"} · {coverage[row.applies_to]}</p>
        </div>
        <div className="workspace-actions">
          <Button variant="ghost" disabled={busy} onClick={() => open(row)}>Edit</Button>
          <Button variant="ghost" disabled={busy} onClick={() => {
            if (window.confirm("Remove this charge from future orders?")) {
              run(async () => {
                await deleteCharge(row.id);
                setForm(previous => previous?.id === row.id ? null : previous);
              });
            }
          }}>Remove</Button>
        </div>
      </li>)}</ul>}
    {form && <form className="workspace-section workspace-edit" onSubmit={event => {
      event.preventDefault();
      run(async () => {
        await saveCharge(form.id, form);
        setForm(null);
      });
    }}>
      <fieldset className="workspace-fieldset" disabled={busy}>
        <div className="workspace-fields">
          <Field label="Charge name"><Input autoFocus value={form.name} maxLength={80} onChange={event => field("name", event.target.value)} required /></Field>
          <Field label="Type"><Select value={form.type} onChange={event => field("type", event.target.value)}>
            <option value="percentage">Percentage</option><option value="flat">Flat amount</option>
          </Select></Field>
          <Field label="Value"><Input type="number" min="0" max={form.type === "percentage" ? "100" : "9999999999.99"} step=".01" value={form.value} onChange={event => field("value", event.target.value)} required /></Field>
          <Field label="Applies to"><Select value={form.applies_to} onChange={event => field("applies_to", event.target.value)}>
            {Object.entries(coverage).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </Select></Field>
        </div>
        <label className="workspace-check"><input type="checkbox" checked={form.active} onChange={event => field("active", event.target.checked)} /> Active</label>
        <div className="workspace-actions">
          <Button type="submit" variant="primary">{busy ? "Saving…" : "Save charge"}</Button>
          <Button onClick={() => setForm(null)}>Cancel</Button>
        </div>
      </fieldset>
    </form>}
  </Panel>;
}
