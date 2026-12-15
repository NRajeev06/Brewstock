import { Download as UIDownload, FileText as UIFileText, Trash2 as UITrash2, TriangleAlert as UITriangleAlert, Upload as UIUpload } from "lucide-react";
import { ListFilters, ResponsiveRow } from "../components/ResponsiveList";
import { EmptyState, Skeleton, Table } from "../components/UI";
import { useEffect, useState, useRef } from "react";
import { getItems, createItem, updateItem, deleteItem, clearAllItems, getSuppliers, previewImportInventory, importCSV, exportCSV, downloadSampleCSV } from "../api";
import Modal, { Field, Input, Select, ModalButtons } from "../components/Modal";
import toast from "react-hot-toast";

const CAT_COLORS = {
  Beverages:   { bg: "rgba(249,115,22,0.12)", text: "var(--accent-color)" },
  "Dry Goods": { bg: "rgba(139,92,246,0.12)", text: "#8B5CF6" },
  Packaging:   { bg: "rgba(59,130,246,0.12)", text: "#3B82F6" },
  Cleaning:    { bg: "rgba(16,185,129,0.12)", text: "#10B981" },
};

const BLANK = { name: "", unit: "kg", stock: 0, min_stock: 0, unit_price: 0, expiry_date: "", category_id: "", supplier_id: "" };

const IMPORT_FIELD_OPTIONS = [
  { value: "", label: "— Ignore —" },
  { value: "name", label: "Name (Required)" },
  { value: "unit", label: "Unit" },
  { value: "uom", label: "UOM (Measure Type)" },
  { value: "stock", label: "Quantity / Stock" },
  { value: "min_stock", label: "Min Stock" },
  { value: "unit_price", label: "Unit Price" },
  { value: "total_price", label: "Total Price (Fallback)" },
  { value: "category", label: "Category" },
  { value: "supplier", label: "Supplier" },
  { value: "expiry_date", label: "Expiry Date" },
];

export default function Inventory({ settings }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [items, setItems] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [search, setSearch] = useState("");
  const [filterLow, setFilterLow] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [importMapping, setImportMapping] = useState({});
  const [previewLoading, setPreviewLoading] = useState(false);
  const [importSummary, setImportSummary] = useState(null);
  const fileInputRef = useRef(null);

  const handleCSVUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    const loadingToast = toast.loading("Reading file for preview...");
    try {
      const preview = await previewImportInventory(file);
      toast.dismiss(loadingToast);
      setImportFile(file);
      setImportPreview(preview);
      setImportMapping(preview.mapping || {});
      setModal("importPreview");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to read import file", { id: loadingToast, duration: 6000 });
    }
  };

  const handleMappingChange = async (colIndex, newField) => {
    if (!importFile) return;
    const nextMapping = { ...importMapping };
    if (newField) {
      Object.keys(nextMapping).forEach((k) => {
        if (nextMapping[k] === newField) {
          delete nextMapping[k];
        }
      });
      nextMapping[String(colIndex)] = newField;
    } else {
      delete nextMapping[String(colIndex)];
    }

    setImportMapping(nextMapping);
    setPreviewLoading(true);
    try {
      const updatedPreview = await previewImportInventory(importFile, nextMapping);
      setImportPreview(updatedPreview);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to update preview");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importFile) return;
    setSaving(true);
    const loadingToast = toast.loading("Importing inventory...");
    try {
      const res = await importCSV(importFile, importMapping);
      toast.dismiss(loadingToast);
      setImportSummary(res);
      setImportFile(null);
      setImportPreview(null);
      setModal("importSummary");
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to import inventory", { id: loadingToast, duration: 6000 });
    } finally {
      setSaving(false);
    }
  };

  const handleClearAll = async () => {
    setSaving(true);
    try {
      const res = await clearAllItems();
      toast.success(res.message || "All inventory items deleted", { duration: 4000 });
      setModal(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to clear inventory");
    } finally {
      setSaving(false);
    }
  };

  const load = () => {
    setLoadError(false);
    return getItems().then(setItems).catch(() => setLoadError(true)).finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    getSuppliers().then(setSuppliers).catch(() => toast.error("Could not load suppliers"));
  }, []);

  const filtered = items.filter(i => {
    const matchSearch = i.name.toLowerCase().includes(search.toLowerCase());
    const matchLow = !filterLow || i.is_low_stock;
    return matchSearch && matchLow;
  });

  const openAdd = () => { setForm(BLANK); setEditId(null); setModal("add"); };
  const openEdit = (item) => {
    setForm({
      name: item.name, unit: item.unit, stock: item.stock,
      min_stock: item.min_stock, unit_price: item.unit_price,
      expiry_date: item.expiry_date || "",
      category_id: item.category_id || "",
      supplier_id: item.supplier_id || ""
    });
    setEditId(item.id);
    setModal("edit");
  };

  const handleSave = async () => {
    if (!form.name.trim()) return toast.error("Item name is required");
    setSaving(true);
    const payload = {
      ...form,
      stock: parseFloat(form.stock) || 0,
      min_stock: parseFloat(form.min_stock) || 0,
      unit_price: parseFloat(form.unit_price) || 0,
      category_id: form.category_id ? parseInt(form.category_id) : null,
      supplier_id: form.supplier_id ? parseInt(form.supplier_id) : null,
      expiry_date: form.expiry_date || null
    };

    try {
      if (modal === "add") {
        await createItem(payload);
        toast.success("Item added successfully");
      } else {
        await updateItem(editId, payload);
        toast.success("Item updated");
      }
      setModal(null);
      load();
    } catch {
      toast.error("Failed to save item");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete "${name}"?`)) return;
    try {
      await deleteItem(id);
      toast.success("Item deleted");
      load();
    } catch {
      toast.error("Failed to delete item");
    }
  };

  const f = (k, v) => setForm(p => ({ ...p, [k]: v }));

  return (
    <div className="page-pad" style={{ overflowY: "auto", height: "100%" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24, flexWrap: "wrap", gap: 14 }}>
        <dl className="inventory-counts">
          <div><dt>Total items</dt><dd>{items.length}</dd></div>
          <div><dt>Low stock</dt><dd>{items.filter(item => item.is_low_stock).length}</dd></div>
        </dl>
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 20, alignItems: "center", flexWrap: "wrap" }}>
        <ListFilters>
        <input
          aria-label="Search inventory" placeholder="Search items by name"
          value={search} onChange={e => setSearch(e.target.value)}
          style={{ flex: 1, padding: "10px 16px", borderRadius: 10, border: "1px solid var(--border-color)", fontSize: 14, outline: "none", background: "var(--bg-card)", color: "var(--text-primary)" }}
        />
        <button aria-pressed={filterLow} onClick={() => setFilterLow(p => !p)} style={{
          padding: "10px 16px", borderRadius: 10,
          border: `1px solid ${filterLow ? "var(--accent-color)" : "var(--border-color)"}`,
          background: filterLow ? "rgba(249,115,22,0.12)" : "var(--bg-card)",
          color: filterLow ? "var(--accent-color)" : "var(--text-secondary)", fontWeight: 600, fontSize: 14
        }}><UITriangleAlert aria-hidden="true" /> Low Stock Only</button>
        </ListFilters>
        <input type="file" ref={fileInputRef} onChange={handleCSVUpload} accept=".csv,.xlsx,.xlsm" style={{ display: "none" }} />
        <button onClick={() => fileInputRef.current?.click()} style={{
          background: "var(--bg-card)", color: "var(--text-secondary)", border: "1px solid var(--border-color)",
          padding: "10px 20px", borderRadius: 10, fontWeight: 600, fontSize: 14,
          cursor: "pointer", transition: "all 0.2s"
        }}><UIUpload aria-hidden="true" /> Import</button>
        <button onClick={downloadSampleCSV} style={{
          background: "var(--bg-card)", color: "var(--text-secondary)", border: "1px solid var(--border-color)",
          padding: "10px 20px", borderRadius: 10, fontWeight: 600, fontSize: 14,
          cursor: "pointer", transition: "all 0.2s"
        }}><UIFileText aria-hidden="true" /> Sample</button>
        <button onClick={exportCSV} style={{
          background: "var(--bg-card)", color: "var(--text-secondary)", border: "1px solid var(--border-color)",
          padding: "10px 20px", borderRadius: 10, fontWeight: 600, fontSize: 14,
          cursor: "pointer", transition: "all 0.2s"
        }}><UIDownload aria-hidden="true" /> Export</button>
        {items.length > 0 && (
          <button onClick={() => setModal("clearAll")} style={{
            background: "rgba(239,68,68,0.1)", color: "var(--status-danger)", border: "1px solid rgba(239,68,68,0.3)",
            padding: "10px 18px", borderRadius: 10, fontWeight: 600, fontSize: 14,
            cursor: "pointer", transition: "all 0.2s"
          }}><UITrash2 aria-hidden="true" /> Clear All</button>
        )}
        <button onClick={openAdd} style={{
          background: "var(--accent-color)", color: "var(--accent-ink)", border: "none",
          padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 14
        }}>+ Add Item</button>
      </div>

      <div style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)", overflow: "hidden" }}>
        {loading ? <Skeleton label="Loading inventory" /> : loadError ? <EmptyState title="Could not load inventory" error /> : filtered.length === 0 ? (
          <div style={{ padding: 60, textAlign: "center", color: "var(--text-secondary)" }}>
            No items found. {items.length === 0 && "Add your first item to get started!"}
          </div>
        ) : (
          <div className="responsive-table-wrap">
          <Table className="responsive-list">
            <thead>
              <tr style={{ background: "var(--bg-input)" }}>
                {["Name", "Category", "Stock", "Min Stock", "Unit Price", "Total Value", "Expiry Date", "Supplier", "Actions"].map(h => (
                  <th scope="col" key={h} style={{ padding: "12px 16px", textAlign: "left", fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const cat = CAT_COLORS[item.category?.name] || { bg: "var(--bg-hover)", text: "var(--text-secondary)" };
                const isLow = item.is_low_stock;
                return (
                  <ResponsiveRow key={item.id} columns={["Name","Category","Stock","Minimum","Unit price","Value","Expires","Supplier","Actions"]} summary={[0,1,2,8]} numeric={[2,3,4,5]} style={{ borderTop: "1px solid var(--border-color)" }}>
                    <td style={{ padding: "13px 16px" }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-primary)" }}>{item.name}</div>
                    </td>
                    <td style={{ padding: "13px 16px" }}>
                      <span style={{ background: cat.bg, color: cat.text, padding: "3px 10px", borderRadius: 8, fontSize: 12, fontWeight: 600 }}>
                        {item.category?.name || "Uncategorised"}
                      </span>
                    </td>
                    <td style={{ padding: "13px 16px" }}>
                      <span style={{ fontWeight: 700, fontSize: 16, color: isLow ? "#EF4444" : "var(--text-primary)" }}>
                        {item.stock} {item.unit}
                        {isLow && <span style={{ fontSize: 12, marginLeft: 4, color: "var(--status-danger)" }}>▼ LOW</span>}
                      </span>
                    </td>
                    <td style={{ padding: "13px 16px", color: "var(--text-secondary)", fontSize: 14 }}>{item.min_stock} {item.unit}</td>
                    <td style={{ padding: "13px 16px", color: "var(--text-secondary)", fontSize: 14 }}>{settings?.currency_symbol || "₹"}{item.unit_price.toFixed(0)}</td>
                    <td style={{ padding: "13px 16px", fontWeight: 600, fontSize: 14, color: "var(--text-primary)" }}>{settings?.currency_symbol || "₹"}{(item.stock * item.unit_price).toFixed(0)}</td>
                    <td style={{ padding: "13px 16px", color: "var(--text-secondary)", fontSize: 14 }}>{item.expiry_date || "—"}</td>
                    <td style={{ padding: "13px 16px", color: "var(--text-secondary)", fontSize: 14 }}>{item.supplier?.name || "—"}</td>
                    <td style={{ padding: "13px 16px" }}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button onClick={() => openEdit(item)} style={{
                          padding: "5px 12px", borderRadius: 7, border: "1px solid var(--border-color)",
                          background: "var(--bg-input)", fontSize: 12, color: "var(--status-info)", fontWeight: 600
                        }}>Edit</button>
                        <button onClick={() => handleDelete(item.id, item.name)} style={{
                          padding: "5px 12px", borderRadius: 7, border: "1px solid rgba(239,68,68,0.3)",
                          background: "rgba(239,68,68,0.1)", fontSize: 12, color: "var(--status-danger)", fontWeight: 600
                        }}>Delete</button>
                      </div>
                    </td>
                  </ResponsiveRow>
                );
              })}
            </tbody>
          </Table>
          </div>
        )}
      </div>

      {(modal === "add" || modal === "edit") && (
        <Modal title={modal === "add" ? "Add New Item" : "Edit Item"} onClose={() => setModal(null)}>
          <Field label="Item Name"><Input value={form.name} onChange={e => f("name", e.target.value)} placeholder="e.g. Arabica Coffee Beans" /></Field>
          <div className="form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Unit">
              <Select value={form.unit} onChange={e => f("unit", e.target.value)}>
                {["kg", "g", "pcs", "l", "ml", "liters", "pieces", "boxes", "bags", "bottles"].map(u => <option key={u}>{u}</option>)}
              </Select>
            </Field>
            <Field label="Category ID (optional)">
              <Input type="number" value={form.category_id} onChange={e => f("category_id", e.target.value)} placeholder="Leave blank if none" />
            </Field>
          </div>
          <div className="form-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}>
            <Field label="Current Stock"><Input type="number" value={form.stock} onChange={e => f("stock", e.target.value)} /></Field>
            <Field label="Min Stock"><Input type="number" value={form.min_stock} onChange={e => f("min_stock", e.target.value)} /></Field>
            <Field label={`Unit Price (${settings?.currency_symbol || "₹"})`}><Input type="number" value={form.unit_price} onChange={e => f("unit_price", e.target.value)} /></Field>
          </div>
          <Field label="Supplier">
            <Select value={form.supplier_id} onChange={e => f("supplier_id", e.target.value)}>
              <option value="">No supplier</option>
              {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Expiry Date (optional)"><Input type="date" value={form.expiry_date} onChange={e => f("expiry_date", e.target.value)} /></Field>
          <ModalButtons onCancel={() => setModal(null)} onSave={handleSave} loading={saving} saveLabel={modal === "add" ? "Add Item" : "Save Changes"} />
        </Modal>
      )}

      {modal === "clearAll" && (
        <Modal title="Clear All Inventory" onClose={() => setModal(null)}>
          <p style={{ color: "var(--text-secondary)", fontSize: 14, margin: "10px 0 20px 0", lineHeight: 1.5 }}>
            Are you sure you want to delete <strong>ALL {items.length} inventory items</strong>? This action will clear current stock data and cannot be undone.
          </p>
          <ModalButtons
            onCancel={() => setModal(null)}
            onSave={handleClearAll}
            loading={saving}
            saveLabel="Yes, Delete All Items"
          />
        </Modal>
      )}

      {modal === "importPreview" && importPreview && (
        <Modal
          title={`Import Preview — ${importPreview.filename}`}
          onClose={() => { if (!saving) { setModal(null); setImportFile(null); setImportPreview(null); } }}
          width="min(94vw, 980px)"
        >
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
            <span style={{ padding: "5px 12px", borderRadius: 8, background: "var(--bg-input)", border: "1px solid var(--border-color)", fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
              Total Rows: {importPreview.total_rows}
            </span>
            <span style={{ padding: "5px 12px", borderRadius: 8, background: "rgba(16,185,129,0.12)", color: "var(--status-success)", fontSize: 12, fontWeight: 700 }}>
              New: {importPreview.create_count}
            </span>
            <span style={{ padding: "5px 12px", borderRadius: 8, background: "rgba(249,115,22,0.12)", color: "var(--accent-color)", fontSize: 12, fontWeight: 700 }}>
              Update: {importPreview.update_count}
            </span>
            {importPreview.skipped_count > 0 && (
              <span style={{ padding: "5px 12px", borderRadius: 8, background: "rgba(239,68,68,0.12)", color: "var(--status-danger)", fontSize: 12, fontWeight: 700 }}>
                Skipped: {importPreview.skipped_count}
              </span>
            )}
          </div>

          {importPreview.notices?.length > 0 && (
            <div style={{
              marginBottom: 16, padding: "10px 14px", borderRadius: 10,
              background: "rgba(249,115,22,0.08)", border: "1px solid rgba(249,115,22,0.25)",
              color: "var(--text-primary)", fontSize: 12, lineHeight: 1.5
            }}>
              {importPreview.notices.map((note, idx) => (
                <div key={idx}>• {note}</div>
              ))}
            </div>
          )}

          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8, letterSpacing: "0.5px" }}>
              Detected Column Mapping (editable)
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(175px, 1fr))", gap: 10 }}>
              {importPreview.columns.map((col) => (
                <div key={col.index} style={{
                  background: "var(--bg-input)", border: "1px solid var(--border-color)",
                  borderRadius: 10, padding: 10
                }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)", marginBottom: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    Col {col.col_letter}: {col.header ? col.header : <span style={{ color: "var(--text-secondary)", fontStyle: "italic" }}>(Blank header)</span>}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 8, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {col.sample_values.length > 0 ? col.sample_values.join(", ") : "—"}
                  </div>
                  <Select
                    value={importMapping[String(col.index)] || ""}
                    onChange={(e) => handleMappingChange(col.index, e.target.value)}
                    disabled={previewLoading || saving}
                    style={{ padding: "7px 10px", fontSize: 12 }}
                  >
                    {IMPORT_FIELD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>
          </div>

          <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8, letterSpacing: "0.5px" }}>
            Preview (First {importPreview.preview_rows.length} Parsed Rows) {previewLoading && "— Updating..."}
          </div>
          <div style={{ border: "1px solid var(--border-color)", borderRadius: 8, overflowX: "auto", marginBottom: 18 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: "var(--bg-input)" }}>
                  {["Row", "Action", "Name", "Unit", "Quantity", "Min Stock", "Unit Price", "Category", "Supplier", "Expiry"].map((h) => (
                    <th scope="col" key={h} style={{ padding: "9px 10px", textAlign: "left", fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {importPreview.preview_rows.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ padding: 24, textAlign: "center", color: "var(--text-secondary)" }}>
                      No data rows found to preview.
                    </td>
                  </tr>
                ) : importPreview.preview_rows.map((r) => {
                  const badgeStyle = r.action === "skip"
                    ? { bg: "rgba(239,68,68,0.12)", color: "#EF4444", label: "Skip" }
                    : r.action === "update"
                      ? { bg: "rgba(249,115,22,0.12)", color: "var(--accent-color)", label: "Update" }
                      : { bg: "rgba(16,185,129,0.12)", color: "#10B981", label: "New" };
                  return (
                    <tr key={r.row_number} style={{ borderTop: "1px solid var(--border-color)" }}>
                      <td style={{ padding: "8px 10px", color: "var(--text-secondary)" }}>{r.row_number}</td>
                      <td style={{ padding: "8px 10px" }}>
                        <span style={{ background: badgeStyle.bg, color: badgeStyle.color, padding: "2px 8px", borderRadius: 8, fontSize: 12, fontWeight: 700 }}>
                          {badgeStyle.label}
                        </span>
                      </td>
                      <td style={{ padding: "8px 10px", fontWeight: 600, color: r.action === "skip" ? "#EF4444" : "var(--text-primary)" }}>
                        {r.name || r.reason || "—"}
                      </td>
                      <td style={{ padding: "8px 10px", color: "var(--text-primary)" }}>{r.unit || "—"}</td>
                      <td style={{ padding: "8px 10px", color: "var(--text-primary)", fontWeight: 600 }}>{r.stock}</td>
                      <td style={{ padding: "8px 10px", color: "var(--text-secondary)" }}>
                        {r.min_stock}
                        {r.min_stock_defaulted && <span style={{ fontSize: 12, color: "var(--accent-color)", marginLeft: 4 }}>(20%)</span>}
                      </td>
                      <td style={{ padding: "8px 10px", color: "var(--text-primary)" }}>
                        {settings?.currency_symbol || "₹"}{Number(r.unit_price || 0).toFixed(2)}
                        {r.price_source === "calculated" && <span style={{ fontSize: 12, color: "var(--text-secondary)", marginLeft: 4 }}>(÷qty)</span>}
                      </td>
                      <td style={{ padding: "8px 10px", color: "var(--text-secondary)" }}>{r.category || "—"}</td>
                      <td style={{ padding: "8px 10px", color: "var(--text-secondary)" }}>{r.supplier || "—"}</td>
                      <td style={{ padding: "8px 10px", color: "var(--text-secondary)" }}>{r.expiry_date || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ display: "flex", gap: 10 }}>
            <button
              onClick={() => { setModal(null); setImportFile(null); setImportPreview(null); }}
              disabled={saving}
              style={{
                flex: 1, padding: 11, borderRadius: 10, border: "1px solid var(--border-color)",
                background: "transparent", fontWeight: 600, fontSize: 14, color: "var(--text-secondary)"
              }}
            >Cancel</button>
            <button
              onClick={handleConfirmImport}
              disabled={
                saving ||
                previewLoading ||
                !Object.values(importMapping).includes("name") ||
                (importPreview.create_count + importPreview.update_count) === 0
              }
              style={{
                flex: 2, padding: 11, borderRadius: 10, border: "none",
                background: "var(--accent-color)", color: "var(--accent-ink)",
                fontWeight: 700, fontSize: 14,
                opacity: (saving || previewLoading || !Object.values(importMapping).includes("name") || (importPreview.create_count + importPreview.update_count) === 0) ? 0.5 : 1
              }}
            >
              {saving ? "Importing..." : `Import ${importPreview.create_count + importPreview.update_count} Item(s)`}
            </button>
          </div>
        </Modal>
      )}

      {modal === "importSummary" && importSummary && (
        <Modal title="Import Summary" onClose={() => setModal(null)} width={560}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 18 }}>
            <div style={{ background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.25)", borderRadius: 8, padding: "12px 14px" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--status-success)" }}>CREATED</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: "var(--status-success)" }}>{importSummary.imported || 0}</div>
            </div>
            <div style={{ background: "rgba(249,115,22,0.1)", border: "1px solid rgba(249,115,22,0.25)", borderRadius: 8, padding: "12px 14px" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-color)" }}>UPDATED</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: "var(--accent-color)" }}>{importSummary.updated || 0}</div>
            </div>
            <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)", borderRadius: 8, padding: "12px 14px" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--status-danger)" }}>SKIPPED</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: "var(--status-danger)" }}>{importSummary.skipped || 0}</div>
            </div>
          </div>

          {importSummary.min_stock_default_applied && (
            <div style={{
              marginBottom: 14, padding: "10px 14px", borderRadius: 10,
              background: "rgba(249,115,22,0.08)", border: "1px solid rgba(249,115,22,0.25)",
              color: "var(--text-primary)", fontSize: 14, lineHeight: 1.5
            }}>
              <strong>Default Applied:</strong> Min Stock column was missing, so <code>min_stock</code> was set to <strong>20% of imported quantity</strong> for each item.
            </div>
          )}

          {importSummary.notices?.filter(n => !n.toLowerCase().includes("min stock")).length > 0 && (
            <div style={{
              marginBottom: 14, padding: "10px 14px", borderRadius: 10,
              background: "var(--bg-input)", border: "1px solid var(--border-color)",
              color: "var(--text-secondary)", fontSize: 12, lineHeight: 1.5
            }}>
              {importSummary.notices
                .filter(n => !n.toLowerCase().includes("min stock"))
                .map((n, i) => <div key={i}>• {n}</div>)}
            </div>
          )}

          {importSummary.skipped_details?.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 6 }}>
                Skipped Rows
              </div>
              <div style={{
                maxHeight: 150, overflowY: "auto", background: "var(--bg-input)",
                border: "1px solid var(--border-color)", borderRadius: 10, padding: 10, fontSize: 12
              }}>
                {importSummary.skipped_details.map((s, idx) => (
                  <div key={idx} style={{ padding: "4px 0", color: "var(--status-danger)" }}>
                    Row {s.row}{s.name ? ` (${s.name})` : ""}: {s.reason}
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            onClick={() => setModal(null)}
            style={{
              width: "100%", padding: 11, borderRadius: 10, border: "none",
              background: "var(--accent-color)", color: "var(--accent-ink)", fontWeight: 700, fontSize: 14
            }}
          >Done</button>
        </Modal>
      )}
    </div>
  );
}