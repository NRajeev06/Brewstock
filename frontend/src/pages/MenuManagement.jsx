import StoredIcon from "../components/StoredIcon";
import { Download as UIDownload, FlaskConical as UIFlaskConical, Image as UIImage, Smartphone as UISmartphone, TriangleAlert as UITriangleAlert, Utensils as UIUtensils } from "lucide-react";
import { EmptyState, Skeleton } from "../components/UI";
import { useEffect, useState } from "react";
import useCafeQuery from "../useCafeQuery";
import {
  API_URL, getCafeId, getMenuItems, getMenuCategories, getMenuQRUrl, createMenuItem, updateMenuItem,
  deleteMenuItem, createMenuCategory, getItems
} from "../api";
import Modal, { Field, Input, Select, ModalButtons } from "../components/Modal";
import toast from "react-hot-toast";

const BLANK = {
  name: "", description: "", price: "", image_url: "",
  category_id: "", is_available: 1, ingredients: []
};

const CATEGORY_ICONS = [["☕", "Coffee"], ["🍵", "Tea"], ["🧃", "Juice"], ["🍕", "Pizza"], ["🥪", "Sandwich"], ["🍰", "Cake"], ["🧁", "Cupcake"], ["🍩", "Donut"], ["🥗", "Salad"], ["🍜", "Soup"]];

export default function MenuManagement({ settings }) {
  const menu = useCafeQuery("/menu/items", getMenuItems);
  const categoryList = useCafeQuery("/menu/categories", getMenuCategories);
  const stock = useCafeQuery("/items/", getItems);
  const items = menu.data ?? [];
  const categories = categoryList.data ?? [];
  const inventory = stock.data ?? [];
  const loading = menu.loading || categoryList.loading || stock.loading;
  const loadError = menu.error || categoryList.error || stock.error;
  const [activeCategory, setActiveCategory] = useState("all");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [catModal, setCatModal] = useState(false);
  const [catForm, setCatForm] = useState({ name: "", icon: "☕" });
  const cafeId = getCafeId();
  const [qrModal, setQrModal] = useState(false);
  const [qrUrl, setQrUrl] = useState(`${window.location.origin}/menu/${cafeId}`);

  useEffect(() => {
    getMenuQRUrl(cafeId).then(res => {
      if (res?.url) setQrUrl(res.url);
    }).catch(() => {});
  }, [cafeId]);

  const filtered = activeCategory === "all"
    ? items
    : items.filter(i => i.category_id === parseInt(activeCategory));

  const openAdd = () => { setForm(BLANK); setEditId(null); setModal("item"); };
  const openEdit = (item) => {
    setForm({
      name: item.name, description: item.description || "",
      price: item.price, image_url: item.image_url || "",
      category_id: item.category_id || "", is_available: item.is_available,
      ingredients: item.ingredients.map(i => ({
        inventory_item_id: i.inventory_item_id,
        quantity_used: i.quantity_used
      }))
    });
    setEditId(item.id);
    setModal("item");
  };

  const handleSave = async () => {
    if (!form.name.trim()) return toast.error("Name is required");
    if (!form.price) return toast.error("Price is required");
    setSaving(true);
    try {
      const payload = {
        ...form,
        price: parseFloat(form.price),
        category_id: form.category_id ? parseInt(form.category_id) : null,
        ingredients: form.ingredients.filter(i => i.inventory_item_id && i.quantity_used)
      };
      if (editId) {
        await updateMenuItem(editId, payload);
        toast.success("Item updated!");
      } else {
        await createMenuItem(payload);
        toast.success("Item added to menu!");
      }
      setModal(null);
      menu.refresh();
    } catch (e) {
      toast.error(e.response?.data?.detail || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Delete "${name}" from menu?`)) return;
    await deleteMenuItem(id);
    toast.success("Item removed");
    menu.refresh();
  };

  const handleAddCategory = async () => {
    if (!catForm.name.trim()) return toast.error("Category name required");
    await createMenuCategory(catForm);
    toast.success("Category added!");
    setCatModal(false);
    setCatForm({ name: "", icon: "☕" });
    categoryList.refresh();
  };

  const addIngredient = () => {
    setForm(p => ({ ...p, ingredients: [...p.ingredients, { inventory_item_id: "", quantity_used: "" }] }));
  };

  const updateIngredient = (idx, key, val) => {
    setForm(p => ({
      ...p,
      ingredients: p.ingredients.map((ing, i) => i === idx ? { ...ing, [key]: val } : ing)
    }));
  };

  const removeIngredient = (idx) => {
    setForm(p => ({ ...p, ingredients: p.ingredients.filter((_, i) => i !== idx) }));
  };

  const f = (k, v) => setForm(p => ({ ...p, [k]: v }));

  return (
    <div className="page-pad" style={{ overflowY: "auto", height: "100%" }}>

      <div style={{ display: "flex", gap: 12, marginBottom: 24, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 8, flex: 1, flexWrap: "wrap" }}>
          <button onClick={() => setActiveCategory("all")} style={{
            padding: "8px 16px", borderRadius: 10,
            border: `1px solid ${activeCategory === "all" ? "var(--accent-color)" : "var(--border-color)"}`,
            background: activeCategory === "all" ? "rgba(249,115,22,0.12)" : "var(--bg-card)",
            color: activeCategory === "all" ? "var(--accent-color)" : "var(--text-secondary)",
            fontWeight: 600, fontSize: 14
          }}>All Items</button>
          {categories.map(cat => (
            <button key={cat.id} onClick={() => setActiveCategory(String(cat.id))} style={{
              padding: "8px 16px", borderRadius: 10,
              border: `1px solid ${activeCategory === String(cat.id) ? "var(--accent-color)" : "var(--border-color)"}`,
              background: activeCategory === String(cat.id) ? "rgba(249,115,22,0.12)" : "var(--bg-card)",
              color: activeCategory === String(cat.id) ? "var(--accent-color)" : "var(--text-secondary)",
              fontWeight: 600, fontSize: 14
            }}><StoredIcon value={cat.icon} /> {cat.name}</button>
          ))}
          <button onClick={() => setCatModal(true)} style={{
            padding: "8px 16px", borderRadius: 10, border: "1px dashed var(--border-color)",
            background: "transparent", color: "var(--text-secondary)", fontWeight: 600, fontSize: 14
          }}>+ Category</button>
        </div>
        <button onClick={() => setQrModal(true)} style={{
          background: "var(--bg-hover)", color: "var(--text-primary)", border: "1px solid var(--border-color)",
          padding: "10px 18px", borderRadius: 10, fontWeight: 700, fontSize: 14
        }}><UISmartphone aria-hidden="true" /> QR Code</button>
        <button onClick={openAdd} style={{
          background: "var(--accent-color)", color: "var(--accent-ink)", border: "none",
          padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 14
        }}>+ Add Item</button>
      </div>

      {(menu.stale || categoryList.stale || stock.stale) && <p role="status">Could not refresh all menu details. Showing the last update.</p>}
      {loading ? <Skeleton label="Loading menu management" /> : loadError ? <EmptyState title="Could not load menu items" error /> : filtered.length === 0 ? (
        <div style={{ background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)", padding: 60, textAlign: "center", color: "var(--text-secondary)" }}>
          No menu items yet. Add your first item!
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 }}>
          {filtered.map(item => (
            <div key={item.id} style={{
              background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-color)",
              overflow: "hidden", opacity: item.is_available ? 1 : 0.6
            }}>
              <div style={{
                height: 160, background: item.image_url ? `url(${item.image_url}) center/cover` : "var(--bg-hover)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 28, position: "relative"
              }}>
                {!item.image_url && <UIUtensils aria-hidden="true" />}
                {!item.is_available && (
                  <div style={{
                    position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    color: "#fff", fontWeight: 700, fontSize: 14
                  }}>UNAVAILABLE</div>
                )}
                {item.category && (
                  <div style={{
                    position: "absolute", top: 10, left: 10,
                    background: "rgba(0,0,0,0.7)", color: "#fff",
                    padding: "3px 10px", borderRadius: 8, fontSize: 12, fontWeight: 600
                  }}><StoredIcon value={item.category.icon} /> {item.category.name}</div>
                )}
              </div>

              <div style={{ padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                  <div style={{ fontWeight: 700, fontSize: 16, color: "var(--text-primary)" }}>{item.name}</div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: "var(--accent-color)" }}>{settings?.currency_symbol || "₹"}{item.price}</div>
                </div>
                {item.description && (
                  <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 8, lineHeight: 1.5 }}>
                    {item.description.length > 60 ? item.description.slice(0, 60) + "…" : item.description}
                  </div>
                )}
                {(!item.ingredients || item.ingredients.length === 0) ? (
                  <div style={{
                    background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.3)",
                    color: "var(--status-warning)", padding: "4px 10px", borderRadius: 8, fontSize: 12,
                    fontWeight: 600, marginBottom: 10, display: "flex", alignItems: "center", gap: 6
                  }}>
                    <UITriangleAlert aria-hidden="true" /> No ingredients linked!
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 10 }}>
                    <UIFlaskConical aria-hidden="true" /> {item.ingredients.length} ingredient{item.ingredients.length > 1 ? "s" : ""} linked
                  </div>
                )}
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => openEdit(item)} style={{
                    flex: 1, padding: "7px", borderRadius: 8, border: "1px solid var(--border-color)",
                    background: "var(--bg-input)", fontSize: 12, color: "var(--status-info)", fontWeight: 600
                  }}>Edit</button>
                  <button onClick={() => handleDelete(item.id, item.name)} style={{
                    flex: 1, padding: "7px", borderRadius: 8, border: "1px solid rgba(239,68,68,0.3)",
                    background: "rgba(239,68,68,0.1)", fontSize: 12, color: "var(--status-danger)", fontWeight: 600
                  }}>Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modal === "item" && (
        <Modal title={editId ? "Edit Menu Item" : "Add Menu Item"} onClose={() => setModal(null)} width={520}>
          <Field label="Item Name"><Input value={form.name} onChange={e => f("name", e.target.value)} placeholder="e.g. Cappuccino" /></Field>
          <Field label="Description"><Input value={form.description} onChange={e => f("description", e.target.value)} placeholder="Short description…" /></Field>
          <div className="form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label={`Price (${settings?.currency_symbol || "₹"})`}><Input type="number" value={form.price} onChange={e => f("price", e.target.value)} placeholder="0" /></Field>
            <Field label="Category">
              <Select value={form.category_id} onChange={e => f("category_id", e.target.value)}>
                <option value="">No category</option>
                {categories.map(c => <option key={c.id} value={c.id}> {c.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Item Food Photo">
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              
              {/* Local File Upload Button */}
              <div style={{ display: "flex", gap: 10 }}>
                <label style={{
                  flex: 1, padding: "14px 18px", borderRadius: 8,
                  border: "2px dashed var(--accent-color)", background: "rgba(249,115,22,0.06)",
                  color: "var(--text-primary)", cursor: "pointer", display: "flex",
                  alignItems: "center", justifyContent: "center", gap: 10,
                  fontSize: 14, fontWeight: 700, transition: "all 0.2s"
                }}>
                  <span style={{ fontSize: 20 }}><UIImage aria-hidden="true" /></span>
                  <span>Choose Photo from Computer / Local Storage</span>
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={e => {
                      const file = e.target.files[0];
                      if (file) {
                        if (file.size > 5 * 1024 * 1024) {
                          toast.error("Image file size should be less than 5MB");
                          return;
                        }
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          f("image_url", reader.result);
                          toast.success("Food image loaded from local storage!");
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                  />
                </label>
              </div>

              {/* OR Web URL Paste */}
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase" }}>Or Web URL:</span>
                <input aria-label="https://example.com/photo.jpg"
                  type="text"
                  value={form.image_url || ""}
                  onChange={e => f("image_url", e.target.value)}
                  placeholder="https://example.com/photo.jpg"
                  style={{
                    flex: 1, padding: "8px 12px", borderRadius: 8,
                    border: "1px solid var(--border-color)", background: "var(--bg-input)",
                    color: "var(--text-primary)", fontSize: 12, outline: "none"
                  }}
                />
              </div>

              {/* Live Preview */}
              {form.image_url ? (
                <div style={{
                  display: "flex", alignItems: "center", gap: 14,
                  background: "var(--bg-input)", padding: 12, borderRadius: 8,
                  border: "1px solid var(--border-color)"
                }}>
                  <img
                    src={form.image_url}
                    alt="Food Preview"
                    style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 10, border: "1px solid var(--border-color)" }}
                    onError={(e) => { e.target.src = "https://via.placeholder.com/64?text=Error"; }}
                  />
                  <div style={{ flex: 1, overflow: "hidden" }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)" }}>Photo Selected</div>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 2 }}>
                      {form.image_url.startsWith("data:") ? "Local File (Base64)" : form.image_url}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => f("image_url", "")}
                    style={{
                      background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)",
                      color: "var(--status-danger)", padding: "6px 12px", borderRadius: 8, fontSize: 12,
                      fontWeight: 700, cursor: "pointer"
                    }}
                  >
                    Remove
                  </button>
                </div>
              ) : null}

            </div>
          </Field>
          <Field label="Availability">
            <Select value={form.is_available} onChange={e => f("is_available", parseInt(e.target.value))}>
              <option value={1}>Available</option>
              <option value={0}>Unavailable</option>
            </Select>
          </Field>

          <div style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                Ingredients (links to inventory)
              </label>
              <button onClick={addIngredient} style={{
                background: "var(--bg-hover)", border: "1px solid var(--border-color)", borderRadius: 8,
                padding: "4px 10px", fontSize: 12, color: "var(--text-secondary)", fontWeight: 600
              }}>+ Add</button>
            </div>
            {form.ingredients.map((ing, idx) => (
              <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 100px 32px", gap: 8, marginBottom: 8 }}>
                <Select value={ing.inventory_item_id} onChange={e => updateIngredient(idx, "inventory_item_id", parseInt(e.target.value))}>
                  <option value="">Select inventory item…</option>
                  {inventory.map(i => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                </Select>
                <Input type="number" placeholder="Qty" value={ing.quantity_used} onChange={e => updateIngredient(idx, "quantity_used", parseFloat(e.target.value))} />
                <button aria-label="Remove" data-icon-only="" onClick={() => removeIngredient(idx)} style={{
                  border: "1px solid rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.1)",
                  borderRadius: 8, color: "var(--status-danger)", fontWeight: 700, fontSize: 16
                }}>×</button>
              </div>
            ))}
          </div>

          <ModalButtons onCancel={() => setModal(null)} onSave={handleSave} loading={saving} saveLabel={editId ? "Save Changes" : "Add to Menu"} />
        </Modal>
      )}

      {catModal && (
        <Modal title="Add Category" onClose={() => setCatModal(false)} width={400}>
          <Field label="Category Name"><Input value={catForm.name} onChange={e => setCatForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Hot Beverages" /></Field>
          <Field label="Icon">
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {CATEGORY_ICONS.map(([emoji, label]) => (
                <button key={emoji} aria-label={label} aria-pressed={catForm.icon === emoji} data-icon-only="" onClick={() => setCatForm(p => ({ ...p, icon: emoji }))} style={{
                  width: 40, height: 40, borderRadius: 10, fontSize: 20,
                  border: `2px solid ${catForm.icon === emoji ? "var(--accent-color)" : "var(--border-color)"}`,
                  background: catForm.icon === emoji ? "rgba(249,115,22,0.12)" : "var(--bg-input)"
                }}><StoredIcon value={emoji} /></button>
              ))}
            </div>
          </Field>
          <ModalButtons onCancel={() => setCatModal(false)} onSave={handleAddCategory} saveLabel="Add Category" />
        </Modal>
      )}

      {qrModal && (
        <Modal title="Table QR Code" onClose={() => setQrModal(false)} width={400}>
          <div style={{ textAlign: "center", padding: "20px 0" }}>
            <div style={{ background: "#fff", display: "inline-block", padding: 12, borderRadius: 8 }}>
              <img src={`${API_URL}/menu/qr/${cafeId}`} alt="QR Code" style={{ width: 250, height: 250, display: "block" }} />
            </div>
            <div style={{ marginTop: 16, fontSize: 14, color: "var(--text-secondary)" }}>
              Customers scan this to view your menu and place orders
            </div>
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-secondary)", background: "var(--bg-input)", border: "1px solid var(--border-color)", padding: "8px 12px", borderRadius: 8 }}>
              {qrUrl}
            </div>
            <button onClick={() => window.open(`${API_URL}/menu/qr/${cafeId}`)} style={{
              marginTop: 16, background: "var(--accent-color)", color: "var(--accent-ink)", border: "none",
              padding: "10px 24px", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer"
            }}><UIDownload aria-hidden="true" /> Download QR Code</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
