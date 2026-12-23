import { useState } from "react";
import { Coffee, LayoutGrid, CreditCard } from "lucide-react";
import { toast } from "react-hot-toast";
import { Button, EmptyState, Field, Input, Panel, Select, Skeleton } from "../components/UI";
import { apiError, getSettings, testSwipeConnection, updateSettings } from "../api";
import useCafeQuery from "../useCafeQuery";
import TaxesCharges from "./TaxesCharges";

export default function Settings({ settings, onSettingsChange }) {
  const query = useCafeQuery("/auth/settings", getSettings);
  const [draft, setDraft] = useState({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState("");
  const details = { ...query.data, ...draft };
  const changed = Object.keys(draft).some(key => draft[key] !== query.data?.[key]);

  function field(key, value) {
    setDraft(previous => ({ ...previous, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !changed) return;
    setBusy("save");
    setFailure("");
    try {
      const result = await updateSettings(draft);
      onSettingsChange(result);
      setDraft({});
      toast.success("Settings saved.");
    } catch (error) {
      setFailure(apiError(error));
    } finally {
      setBusy("");
    }
  }

  async function testTerminal() {
    setBusy("test");
    setFailure("");
    try {
      const result = await testSwipeConnection(details);
      if (result.connected) toast.success(result.message);
      else setFailure(result.message);
    } catch (error) {
      setFailure(apiError(error));
    } finally {
      setBusy("");
    }
  }

  const textInput = (label, key, options = {}) => <Field label={label}>
    <Input value={details[key] ?? ""} onChange={event => field(key,
      options.type === "number" && event.target.value !== "" ? Number(event.target.value) : event.target.value
    )} {...options} />
  </Field>;

  return <div className="page-pad page-scroll"><div className="workspace-settings">
    <div className="workspace-settings-columns">
      <Panel className="workspace-panel">
        {query.error ? <EmptyState title="Could not load settings" error><Button onClick={query.refresh}>Retry</Button></EmptyState>
          : query.loading ? <Skeleton label="Loading settings" />
          : <form onSubmit={submit}>
            <fieldset className="workspace-fieldset" disabled={Boolean(busy)}>
              <div className="workspace-section">
                <h2><Coffee aria-hidden="true" /> Café details</h2>
                <div className="workspace-fields">
                  {textInput("Café Name", "name", { required: true })}
                  {textInput("Currency Symbol", "currency_symbol", { required: true, maxLength: 6 })}
                  {textInput("Business name (optional)", "business_name", { maxLength: 160 })}
                  {textInput("GSTIN (optional)", "gstin", { maxLength: 15 })}
                </div>
              </div>
              <div className="workspace-section">
                <h2><LayoutGrid aria-hidden="true" /> Appearance</h2>
                <div className="workspace-fields">
                  <Field label="Theme"><Select value={details.theme || settings.theme} onChange={event => field("theme", event.target.value)}>
                    <option value="dark">Dark</option><option value="light">Light</option>
                    <option value="emerald">Emerald</option><option value="midnight">Midnight</option>
                  </Select></Field>
                  <Field label="Navigation layout"><Select value={details.nav_layout || "top"} onChange={event => field("nav_layout", event.target.value)}>
                    <option value="top">Top navigation</option><option value="sidebar">Sidebar</option>
                  </Select></Field>
                </div>
              </div>
              <div className="workspace-section">
                <h2><CreditCard aria-hidden="true" /> Card terminal</h2>
                <div className="workspace-fields">
                  <Field label="Terminal mode"><Select value={details.swipe_terminal_type || "simulated"} onChange={event => field("swipe_terminal_type", event.target.value)}>
                    <option value="simulated">Simulated</option><option value="real">Physical terminal</option>
                  </Select></Field>
                </div>
                {details.swipe_terminal_type === "real" && <>
                  <div className="workspace-fields">
                    {textInput("Terminal IP", "swipe_terminal_ip", { required: true })}
                    {textInput("Terminal port", "swipe_terminal_port", { type: "number", min: 1, max: 65535, required: true })}
                  </div>
                  <Button onClick={testTerminal}>{busy === "test" ? "Testing…" : "Test connection"}</Button>
                </>}
              </div>
              <div className="workspace-section workspace-save">
                {failure && <p className="workspace-feedback" role="alert">{failure}</p>}
                <Button type="submit" variant="primary" disabled={!changed}>{busy === "save" ? "Saving…" : "Save settings"}</Button>
              </div>
            </fieldset>
          </form>}
      </Panel>
      <TaxesCharges />
    </div>
  </div></div>;
}
