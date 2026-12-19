import { useEffect, useState } from "react";
import { Button, Field, Input, Panel } from "../components/UI";
import { apiError, deleteCharge, getCharges, saveCharge } from "../api";

const empty = { name: "", type: "percentage", value: "0", applies_to: "all", active: false };
const gst = { ...empty, name: "GST" };
const packaging = { ...empty, name: "Packaging charge", type: "flat", applies_to: "takeaway" };

export default function TaxesCharges() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  function load() { return getCharges().then(setRows).catch(error => setFeedback(apiError(error))); }
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setFeedback("");
    try {
      await saveCharge(form.id, form);
      setForm(null);
      await load();
    } catch (error) {
      setFeedback(apiError(error));
    } finally { setBusy(false); }
  }
  const field = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  return <Panel>
    <h2>Taxes &amp; Charges</h2>
    {feedback && <p role="alert">{feedback}</p>}
    <div className="account-links">
      <Button onClick={() => setForm(empty)}>Add charge</Button>
      <Button onClick={() => setForm(gst)}>GST template</Button>
      <Button onClick={() => setForm(packaging)}>Packaging charge template</Button>
    </div>
    {rows.length === 0 && <p>No charges configured.</p>}
    {rows.map(row => <div className="team-member" key={row.id}>
      <strong>{row.name} · {row.active ? "Active" : "Inactive"}</strong>
      <span>{row.value}{row.type === "percentage" ? "%" : " flat"} · {row.applies_to.replace("_", " ")}</span>
      <Button onClick={() => setForm(row)}>Edit</Button>
      <Button disabled={busy} onClick={async () => {
        if (!window.confirm("Remove this charge from future orders?")) return;
        setBusy(true);
        try { await deleteCharge(row.id); await load(); }
        catch (error) { setFeedback(apiError(error)); }
        finally { setBusy(false); }
      }}>Remove</Button>
    </div>)}
    {form && <form className="account-form" onSubmit={submit}>
      <Field label="Charge name"><Input value={form.name} maxLength={80} onChange={e => field("name", e.target.value)} required /></Field>
      <Field label="Type"><select value={form.type} onChange={e => field("type", e.target.value)}>
        <option value="percentage">Percentage</option><option value="flat">Flat amount</option>
      </select></Field>
      <Field label="Value"><Input type="number" min="0" max={form.type === "percentage" ? "100" : "9999999999.99"} step=".01" value={form.value} onChange={e => field("value", e.target.value)} required /></Field>
      <Field label="Applies to"><select value={form.applies_to} onChange={e => field("applies_to", e.target.value)}>
        <option value="all">All orders</option><option value="dine_in">Dine-in only</option><option value="takeaway">Takeaway only</option>
      </select></Field>
      <label><input type="checkbox" checked={form.active} onChange={e => field("active", e.target.checked)} /> Active</label>
      <div className="account-links"><Button type="submit" variant="primary" disabled={busy}>Save charge</Button><Button type="button" onClick={() => setForm(null)}>Cancel</Button></div>
    </form>}
  </Panel>;
}
