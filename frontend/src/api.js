import axios from "axios";

export const API_URL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

const api = axios.create({ baseURL: API_URL });

const GET_CACHE_TTL_MS = 15000;
const _getCache = new Map();
const _inFlightGets = new Map();
const listeners = new Set();
let session = 0;

export function subscribeToCache(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish(key, entry) {
  _getCache.set(key, entry);
  listeners.forEach(listener => listener());
}

export function cafeSnapshot(path) {
  return _getCache.get(_cacheKey(path, { cafe_id: getCafeId() }))?.data;
}

export function clearApiCache() {
  session++;
  _getCache.clear();
  _inFlightGets.clear();
  listeners.forEach(listener => listener());
}

function _cacheKey(url, params = {}) {
  const sorted = Object.keys(params || {})
    .filter((k) => params[k] !== undefined && params[k] !== null)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return `${getCafeId()}:${url}?${sorted}`;
}

function cachedGet(url, { params = {}, ttl = GET_CACHE_TTL_MS, ...config } = {}) {
  const key = _cacheKey(url, params);
  const startedIn = session;
  const now = Date.now();
  const cached = _getCache.get(key);
  if (cached && now - cached.ts < ttl) {
    return Promise.resolve(cached.data);
  }
  if (_inFlightGets.has(key)) {
    return _inFlightGets.get(key);
  }
  const req = api
    .get(url, { params, ...config })
    .then((r) => {
      // A mutation, a newer request or logout may have retired this read.
      if (startedIn !== session) throw new Error("Session changed");
      if (_inFlightGets.get(key) !== req) {
        // An edit may have replaced this list while the read was pending.
        return _getCache.get(key)?.data ?? cachedGet(url, { params, ttl, ...config });
      }
      publish(key, { ts: Date.now(), data: r.data });
      return r.data;
    })
    .finally(() => {
      if (_inFlightGets.get(key) === req) _inFlightGets.delete(key);
    });
  _inFlightGets.set(key, req);
  return req;
}

export function getCafeId() {
  try {
    const raw = localStorage.getItem("admin-user");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.cafe_id) {
        return Number(parsed.cafe_id);
      }
    }
  } catch {
    // ignore invalid localStorage data
  }
  return 1;
}

api.interceptors.request.use((config) => {
  config.session = session;
  if (!config.skipAuth) {
    const token = localStorage.getItem("admin-token");
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response.config.session !== session) throw new Error("Session changed");
    const method = (response?.config?.method || "get").toLowerCase();
    const path = response.config.url.split("?")[0];
    if (method !== "get" && !path.startsWith("/tables/") && path !== "/items/import/preview") {
      if (path === "/auth/login" || path === "/auth/register") {
        clearApiCache();
      } else {
        // Invalidate only affected lists. A menu edit, for example, leaves
        // the floor plan and inventory counts usable.
        const resource = path.split("/")[1];
        const affected = {
          menu: ["menu", "orders", "reports"],
          orders: ["orders", "tables", "items", "stock", "reports", "revenue", "customers"],
          items: ["items", "reports", "stock", "menu"],
          stock: ["items", "stock", "reports"],
          suppliers: ["suppliers", "items", "reports"],
          customers: ["customers", "orders"],
          auth: ["auth"],
        }[resource];
        for (const key of new Set([..._getCache.keys(), ..._inFlightGets.keys()])) {
          if (affected && !affected.includes(key.split("/")[1])) continue;
          const entry = _getCache.get(key);
          if (entry) entry.ts = 0;
          _inFlightGets.delete(key);
        }
        // Status and payment responses contain the confirmed OrderOut.
        // Apply them before a background refresh can expose old actions.
        const match = path.match(/^\/orders\/(\d+)(?:\/(?:status|payment))?$/);
        if (match) {
          const key = _cacheKey("/orders/", { cafe_id: getCafeId() });
          const entry = _getCache.get(key);
          const id = Number(match[1]);
          if (entry) {
            const data = method === "delete"
              ? entry.data.filter(order => order.id !== id)
              : entry.data.map(order => order.id === id ? response.data : order);
            publish(key, { ...entry, data });
          }
        }
      }
      window.dispatchEvent(new Event("brewstock:data-changed"));
    }
    return response;
  },
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || "";
    if (status === 401 && error.config?.session === session && !error.config.skipAuth && !url.includes("/auth/login")) {
      clearApiCache();
      localStorage.removeItem("admin-token");
      window.dispatchEvent(new Event("auth:unauthorized"));
    }
    return Promise.reject(error);
  }
);

// ── Items ──────────────────────────────────────────
export const getItems = (params = {}) =>
  cachedGet("/items/", { params: { cafe_id: getCafeId(), ...params } });

export const createItem = (data) =>
  api.post("/items/", { ...data, cafe_id: getCafeId() }).then(r => r.data);

export const updateItem = (id, data) =>
  api.patch(`/items/${id}`, data).then(r => r.data);

export const deleteItem = (id) =>
  api.delete(`/items/${id}`);

export const clearAllItems = () =>
  api.delete("/items/clear-all", { params: { cafe_id: getCafeId() } }).then(r => r.data);

// ── Stock Log ──────────────────────────────────────
export const getStockLog = (params = {}) =>
  cachedGet("/stock/", { params: { cafe_id: getCafeId(), ...params } });

export const logStock = (data) =>
  api.post("/stock/", data).then(r => r.data);

// ── Suppliers ──────────────────────────────────────
export const getSuppliers = () =>
  cachedGet("/suppliers/", { params: { cafe_id: getCafeId() } });

export const createSupplier = (data) =>
  api.post("/suppliers/", { ...data, cafe_id: getCafeId() }).then(r => r.data);

export const deleteSupplier = (id) =>
  api.delete(`/suppliers/${id}`);

// ── Reports ────────────────────────────────────────
export const getDashboard = () =>
  cachedGet("/reports/dashboard", { params: { cafe_id: getCafeId() } });

export const exportCSV = async () => {
  try {
    const response = await api.get("/reports/export/csv", {
      params: { cafe_id: getCafeId() },
      responseType: "blob",
    });
    const blob = new Blob([response.data], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "inventory_report.csv");
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error("Failed to export CSV:", err);
  }
};

// ── Menu ──────────────────────────────────────────
export const getMenuCategories = () =>
  cachedGet("/menu/categories", { params: { cafe_id: getCafeId() } });

export const createMenuCategory = (data) =>
  api.post("/menu/categories", { ...data, cafe_id: getCafeId() }).then(r => r.data);

export const deleteMenuCategory = (id) =>
  api.delete(`/menu/categories/${id}`);

export const getMenuItems = () =>
  cachedGet("/menu/items", { params: { cafe_id: getCafeId() } });

export const getMenuQRUrl = (cafeId = getCafeId()) =>
  cachedGet(`/menu/qr/${cafeId}/url`, { skipAuth: true, ttl: 60000 });

export const createMenuItem = (data) =>
  api.post("/menu/items", { ...data, cafe_id: getCafeId() }).then(r => r.data);

export const updateMenuItem = (id, data) =>
  api.patch(`/menu/items/${id}`, data).then(r => r.data);

export const deleteMenuItem = (id) =>
  api.delete(`/menu/items/${id}`);

// ── Orders ────────────────────────────────────────
export const getOrders = (status, force = false) =>
  cachedGet("/orders/", { params: { cafe_id: getCafeId(), status }, ttl: force ? 0 : 8000 });

export const createOrder = (data) =>
  api.post("/orders/", { ...data, cafe_id: getCafeId() }).then(r => r.data);

export const createPublicOrder = (data, cafeId = getCafeId()) =>
  api.post("/orders/", { ...data, cafe_id: cafeId }, { skipAuth: true }).then(r => r.data);

export const updateOrderStatus = (id, status) =>
  api.patch(`/orders/${id}/status`, { status }).then(r => r.data);

export const collectPayment = (id, payment_method) =>
  api.patch(`/orders/${id}/payment`, { payment_method }).then(r => r.data);

export const deleteOrder = (id) =>
  api.delete(`/orders/${id}`);

export const createPaymentQR = (id) =>
  api.post(`/orders/${id}/create-payment-qr`).then(r => r.data);

export const checkPaymentStatus = (id) =>
  api.get(`/orders/${id}/check-payment-status`).then(r => r.data);

export const triggerCardTerminal = (id) =>
  api.post(`/orders/${id}/trigger-card-terminal`).then(r => r.data);

// ── Tables ────────────────────────────────────────
export function getTables() {
  const tables = cafeSnapshot("/tables/");
  if (tables?.some(table => table.pending)) return Promise.resolve(tables);
  return cachedGet("/tables/", { params: { cafe_id: getCafeId() }, ttl: 10000 });
}

// Keep independent edits on different tables, including across navigation.
// Only the request that owns a pending row can confirm or roll it back.
async function saveTable(id, changes, request) {
  const key = _cacheKey("/tables/", { cafe_id: getCafeId() });
  const entry = _getCache.get(key);
  const previous = entry?.data.find(table => table.id === id);
  if (!entry || previous?.pending) throw new Error("Table list is not ready");
  const pending = { ...previous, ...changes, id, pending: changes ? "Saving…" : "Deleting…" };
  _inFlightGets.delete(key);
  const data = previous ? entry.data.map(row => row === previous ? pending : row) : [...entry.data, pending];
  publish(key, { ...entry, data });

  function settle(row) {
    const current = _getCache.get(key);
    if (!current?.data.includes(pending)) return;
    const next = row
      ? current.data.map(item => item === pending ? row : item)
      : current.data.filter(item => item !== pending);
    if (!previous && row) next.sort((a, b) => a.name.localeCompare(b.name));
    publish(key, { ...current, data: next });
  }

  try {
    const response = await request();
    settle(response.data || null);
    return response.data;
  } catch (error) {
    settle(previous);
    throw error;
  }
}

export const createTable = data =>
  saveTable("new", { ...data, status: "available" }, () => api.post("/tables/", { ...data, cafe_id: getCafeId() }));

export const updateTable = (id, data) =>
  saveTable(id, data, () => api.patch(`/tables/${id}`, data));

export const deleteTable = id =>
  saveTable(id, null, () => api.delete(`/tables/${id}`));
// ── Revenue ───────────────────────────────────────
export const getRevenueSummary = (period) =>
  cachedGet("/revenue/summary", { params: { cafe_id: getCafeId(), period } });

export const getDailySettlement = (dateStr) =>
  cachedGet("/revenue/daily-settlement", { params: { cafe_id: getCafeId(), date_str: dateStr }, ttl: 5000 });

export const previewImportInventory = (file, mapping = null) => {
  const formData = new FormData();
  formData.append("file", file);
  if (mapping) {
    formData.append("mapping", JSON.stringify(mapping));
  }
  return api.post(`/items/import/preview?cafe_id=${getCafeId()}`, formData, {
    headers: { "Content-Type": "multipart/form-data" }
  }).then(r => r.data);
};

export const importCSV = (file, mapping = null) => {
  const formData = new FormData();
  formData.append("file", file);
  if (mapping) {
    formData.append("mapping", JSON.stringify(mapping));
  }
  return api.post(`/items/import?cafe_id=${getCafeId()}`, formData, {
    headers: { "Content-Type": "multipart/form-data" }
  }).then(r => r.data);
};

export const downloadSampleCSV = () => {
  const headers = ["Name", "Category", "Unit", "Quantity", "Min Stock", "Unit Price", "Expiry Date", "Supplier"];
  const rows = [
    ["Arabica Coffee Beans", "Coffee", "kg", "25.0", "5.0", "450.00", "2026-12-31", "Bean Suppliers Co."],
    ["Whole Milk", "Dairy", "l", "40.0", "10.0", "60.00", "2026-08-15", "Fresh Dairy Farms"],
    ["Sugar Packets", "Pantry", "pcs", "100.0", "20.0", "2.50", "", "Global Foods Inc."]
  ];
  const csvContent = [
    headers.join(","),
    ...rows.map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","))
  ].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", "sample_inventory_template.csv");
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

export const getAuthStatus = () =>
  api.get("/auth/status", { skipAuth: true }).then(r => r.data);

export const registerUser = (data) =>
  api.post("/auth/register", data, { skipAuth: true }).then(r => r.data);

export const loginAdmin = (credentials) => {
  const payload = typeof credentials === "string"
    ? { password: credentials }
    : credentials;
  return api.post("/auth/login", payload).then(r => r.data);
};

export const verifyToken = (token) =>
  api.get("/auth/verify-token", { params: { token } }).then(r => r.data);

export const getMe = () =>
  api.get("/auth/me").then(r => r.data);

export const getSettings = () =>
  cachedGet("/auth/settings", { params: { cafe_id: getCafeId() }, ttl: 30000 });

export const updateSettings = (data) =>
  api.patch("/auth/settings", data, { params: { cafe_id: getCafeId() } }).then(r => r.data);

export const changePassword = (oldPassword, newPassword) =>
  api.post("/auth/change-password", { old_password: oldPassword, new_password: newPassword }, { params: { cafe_id: getCafeId() } }).then(r => r.data);

export const testSwipeConnection = (data) =>
  api.post("/auth/test-swipe-connection", data).then(r => r.data);

// ── Customers CRM & Loyalty ──────────────────────
export const getCustomers = (query) =>
  cachedGet("/customers/", { params: { cafe_id: getCafeId(), query } });

export const searchCustomerByPhone = (phone) =>
  api.get("/customers/search", { params: { cafe_id: getCafeId(), phone } }).then(r => r.data);

export const createCustomer = (data) =>
  api.post("/customers/", { ...data, cafe_id: getCafeId() }).then(r => r.data);
