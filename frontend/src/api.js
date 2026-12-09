import axios from "axios";

export const API_URL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

const api = axios.create({ baseURL: API_URL });

const GET_CACHE_TTL_MS = 15000;
const _getCache = new Map();
const _inFlightGets = new Map();

export function clearApiCache() {
  _getCache.clear();
  _inFlightGets.clear();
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
      _getCache.set(key, { ts: Date.now(), data: r.data });
      return r.data;
    })
    .finally(() => {
      _inFlightGets.delete(key);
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
    const method = (response?.config?.method || "get").toLowerCase();
    if (method !== "get") {
      clearApiCache();
      window.dispatchEvent(new Event("brewstock:data-changed"));
    }
    return response;
  },
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || "";
    if (status === 401 && !error?.config?.skipAuth && !url.includes("/auth/login")) {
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
export const getTables = () =>
  cachedGet("/tables/", { params: { cafe_id: getCafeId() }, ttl: 10000 });

export const createTable = (data) =>
  api.post("/tables/", { ...data, cafe_id: getCafeId() }).then(r => r.data);

export const updateTable = (id, data) =>
  api.patch(`/tables/${id}`, data).then(r => r.data);

export const deleteTable = (id) =>
  api.delete(`/tables/${id}`);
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