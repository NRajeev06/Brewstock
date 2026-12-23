const email = "owner@example.test";
const password = "brewstock-qa";
export const credentials = { email, password };
const user = { id: 1, name: "Sam Rivera", email, role: "owner", cafe_id: 1 };
const session = { authenticated: true, token: "local-qa-session", refresh_token: "local-qa-refresh", user };
const createdAt = "2026-12-15T09:15:00Z";
const supplier = { id: 1, name: "Hilltop Coffee Cooperative", contact: "+91 98765 43210", email: "orders@example.test", notes: "Delivers every Tuesday" };
const categories = [{ id: 1, name: "Coffee", icon: "☕" }, { id: 2, name: "Bakery", icon: "🍰" }];
const inventory = [
  { id: 1, name: "Arabica coffee beans", category: { id: 1, name: "Beverages" }, is_low_stock: true, stock: 2, min_stock: 5, unit: "kg", unit_price: 850, expiry_date: "2027-03-01", supplier },
  { id: 2, name: "Whole milk", category: { id: 2, name: "Dairy" }, is_low_stock: false, stock: 20, min_stock: 5, unit: "L", unit_price: 64, expiry_date: "2026-12-28", supplier },
  { id: 3, name: "Takeaway cups and lids", category: { id: 3, name: "Packaging" }, is_low_stock: false, stock: 120, min_stock: 30, unit: "pcs", unit_price: 8, expiry_date: null, supplier: null },
];

const menu = [
  { id: 1, category_id: 1, category: categories[0], name: "Flat white", description: "Double espresso with steamed milk", price: 180, is_available: 1, ingredients: [] },
  { id: 2, category_id: 1, category: categories[0], name: "Cold brew", description: "Coffee steeped overnight and served over ice", price: 210, is_available: 1, ingredients: [] },
  { id: 3, category_id: 2, category: categories[1], name: "Almond croissant", description: "Flaky pastry with almond filling", price: 160, is_available: 1, ingredients: [] },
];
const orders = [
  { id: 21, status: "pending", payment_status: "unpaid", table_number: "Window 4", customer_name: "Alex Chen", total_amount: 378, created_at: createdAt, order_items: [{ menu_item_id: 1, menu_item: menu[0], quantity: 2, unit_price: 180, subtotal: 360 }] },
  { id: 20, status: "preparing", payment_status: "unpaid", customer_name: "Jordan Patel", total_amount: 220.5, created_at: createdAt, order_items: [{ menu_item_id: 2, menu_item: menu[1], quantity: 1, unit_price: 210, subtotal: 210 }] },
  { id: 19, status: "completed", payment_status: "paid", payment_method: "cash", customer_name: "Maya Singh", total_amount: 168, created_at: createdAt, order_items: [{ menu_item_id: 3, menu_item: menu[2], quantity: 1, unit_price: 160, subtotal: 160 }] },
];
const revenue = {
  period: "today", total_revenue: 546, total_orders: 2, completed_orders_count: 2, avg_bill: 273,
  payment_breakdown: { cash: 168, upi: 378, card: 0 },
  hourly_data: [{ hour: "09:00", revenue: 168 }, { hour: "10:00", revenue: 378 }],
  daily_data: [{ day: "Dec 15", revenue: 546 }],
  top_items: [{ name: "Flat white", count: 2, quantity: 2, total: 360, revenue: 360 }],
  completed_orders: [{ ...orders[2], table_number: "N/A", items: [{ name: "Almond croissant", quantity: 1, unit_price: 160, subtotal: 160 }] }],
};

export async function stubCafe(context, { layout = "top", scenario = "populated", role = "owner" } = {}) {
  const empty = scenario === "empty";
  const list = rows => empty ? [] : rows;
  const settings = { name: "BrewStock Café", currency_symbol: "₹", theme: "dark", nav_layout: layout };
  await context.route("http://127.0.0.1:8000/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    const method = request.method();
    const respond = (json, status = 200) => route.fulfill({
      status,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET, POST, PATCH, OPTIONS",
      },
      json,
    });
    if (method === "OPTIONS") return respond(null);
    if (path === "/auth/google/config") return respond({ enabled: false });
    if (path === "/auth/login") {
      const submitted = request.postDataJSON();
      return submitted.email === email && submitted.password === password ? respond({ ...session, user: { ...user, role } }) : respond({ detail: "Invalid credentials" }, 401);
    }
    if (path === "/auth/refresh" || path === "/auth/verify-token") return respond({ ...session, user: { ...user, role } });
    if (path === "/auth/settings" || path === "/auth/workspace") return respond(settings);
    if (path === "/charges") return respond([]);
    if (path === "/team") return respond([{ ...user, is_active: true, verified: true }]);
    if (path === "/orders" && method === "POST") return respond({ id: 22 }, 201);
    if (path === "/orders/quote") {
      const lines = request.postDataJSON().items.map(line => ({
        menu_item_id: line.menu_item_id, subtotal: menu.find(item => item.id === line.menu_item_id).price * line.quantity,
      }));
      const subtotal = lines.reduce((sum, line) => sum + line.subtotal, 0);
      return respond({ subtotal, total_amount: subtotal, charges: [], lines });
    }
    if (/^\/orders\/\d+\/payment\/quote$/.test(path)) {
      const due = orders[0].total_amount;
      const entered = request.postDataJSON().amount_tendered;
      const amount = entered == null ? null : Number(entered);
      return respond({ amount_due: due, amount_tendered: amount, short_by: amount == null ? 0 : Math.max(0, due - amount),
        change_returned: amount == null ? 0 : Math.max(0, amount - due), can_confirm: amount != null && amount >= due,
        suggestions: [50, 100, 200, 380, 400, 500] });
    }
    if (/^\/orders\/\d+\/payment$/.test(path)) {
      const body = request.postDataJSON();
      return respond({ ...orders[0], payment_status: "paid", payment_method: body.payment_method,
        amount_tendered: body.amount_tendered, change_returned: body.amount_tendered - orders[0].total_amount });
    }
    if (scenario === "failure" && method === "GET") return respond({ detail: "Fixture unavailable" }, 503);
    if (path === "/reports/dashboard") return respond({
      total_items: empty ? 0 : inventory.length,
      low_stock_count: empty ? 0 : 1,
      total_inventory_value: empty ? 0 : 3940,
      total_categories: empty ? 0 : 3,
      low_stock_items: list([inventory[0]]),
    });
    if (path === "/items") return respond(list(inventory));
    if (path === "/reports/inventory") return respond({ categories: list([{ name: "Beverages", count: 2, value: 3940 }]),
      top_items: list([{ name: "Arabica coffee beans", value: 1700 }]) });
    if (path === "/stock") return respond(list([{ id: 1, item_id: 1, type: "used", quantity: -1.5, note: "Morning service", logged_at: createdAt }]));
    if (path === "/suppliers") return respond(list([supplier]));
    if (path === "/menu/items") return respond(list(menu));
    if (path === "/menu/categories") return respond(list(categories));
    if (path === "/menu/qr/1/url") return respond({ url: "http://127.0.0.1:4173/menu/1" });
    if (path === "/orders") {
      const status = url.searchParams.get("status");
      return respond(list(status ? orders.filter(order => order.status === status) : orders));
    }
    if (path === "/tables") return respond(list([{ id: 1, name: "Window 4", status: "available", capacity: 4 }, { id: 2, name: "Patio 2", status: "reserved", capacity: 2, reserved_name: "Alex Chen", reserved_time: createdAt }]));
    if (path === "/customers") return respond(list([{ id: 1, name: "Maya Singh", phone: "+91 98765 43210", email: "maya@example.test", total_visits: 12, total_spend: 3900, loyalty_points: 39, created_at: createdAt }]));
    if (path === "/revenue/summary") return respond(revenue);
    throw new Error(`Missing QA fixture for ${method} ${path}`);
  });
}
