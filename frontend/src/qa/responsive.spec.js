import { expect, test } from "@playwright/test";
import { credentials, stubCafe } from "./cafe-fixture.js";

const sizes = [[360, 740], [390, 844], [768, 1024], [1024, 768], [1440, 900]];
const pages = [
  ["Dashboard", "Low stock"],
  ["Orders", "Alex Chen"],
  ["POS Counter", "Flat white"],
  ["CRM & Loyalty", "Maya Singh"],
  ["Tables", "Window 4"],
  ["Revenue", "Total revenue"],
  ["Menu Management", "Flat white"],
  ["Inventory", "Arabica coffee beans"],
  ["Stock Log", "Arabica coffee beans"],
  ["Suppliers", "Hilltop Coffee Cooperative"],
  ["Reports", "Category Breakdown"],
  ["Settings", "Café Name"],
];

async function login(page, keyboard = false) {
  const email = page.getByRole("textbox", { name: "Email", exact: true });
  if (keyboard) {
    await email.focus();
    await page.keyboard.type(credentials.email);
    await page.keyboard.press("Tab");
    await page.keyboard.type(credentials.password);
    await page.keyboard.press("Enter");
  } else {
    await email.fill(credentials.email);
    await page.getByLabel("Password", { exact: true }).fill(credentials.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  }
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
}

async function navigate(page, name, ready, keyboard = false) {
  if (name !== "Dashboard") {
    let destination = page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: new RegExp(`^${name}(?:,|$)`) });
    if (!await destination.isVisible()) {
      await page.getByRole("button", { name: "More pages" }).click();
      destination = page.getByRole("dialog").getByRole("button", { name, exact: true });
    }
    if (keyboard) {
      await destination.focus();
      await page.keyboard.press("Enter");
    } else await destination.click();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  if (ready) await expect(page.getByText(ready).filter({ visible: true }).first()).toBeVisible();
}

async function overflow(page, label) {
  const dimensions = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }));
  expect.soft(dimensions.documentWidth, `${label} horizontal overflow`).toBeLessThanOrEqual(dimensions.viewportWidth);
}

async function contrast(page, label) {
  const violations = await page.evaluate(() => {
    const rgb = value => value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
    const blend = (foreground, background) => {
      const opacity = foreground[3] ?? 1;
      return background.map((channel, index) => foreground[index] * opacity + channel * (1 - opacity));
    };
    const lightness = channels => channels.slice(0, 3).reduce((sum, channel, index) => {
      const component = channel / 255;
      return sum + [0.2126, 0.7152, 0.0722][index] * (component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4);
    }, 0);
    const invalid = [];
    for (const element of document.querySelectorAll("body *")) {
      if (!(element instanceof HTMLElement) || element.matches("option, :disabled, [aria-hidden=true], .visually-hidden") ||
          !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const text = Array.from(element.childNodes).filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join(" ").trim();
      if (!text) continue;
      const style = getComputedStyle(element);
      const backgrounds = [];
      for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
        backgrounds.unshift(rgb(getComputedStyle(ancestor).backgroundColor));
      }
      const background = backgrounds.reduce((behind, layer) => blend(layer, behind), [255, 255, 255]);
      const foreground = blend(rgb(style.color), background);
      const first = lightness(foreground) + 0.05;
      const second = lightness(background) + 0.05;
      const ratio = Math.max(first, second) / Math.min(first, second);
      if (ratio < 4.5) invalid.push(`${text.slice(0, 60)} (${ratio.toFixed(2)}:1)`);
    }
    return [...new Set(invalid)];
  });
  expect.soft(violations, `${label} body text contrast`).toEqual([]);
}

for (const [width, height] of sizes) {
  test(`${width}x${height} responsive page evidence`, async ({ page, context }, info) => {
    await page.setViewportSize({ width, height });
    await stubCafe(context);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));

    async function capture(title) {
      await overflow(page, title);
      await contrast(page, title);
      await page.screenshot({ path: info.outputPath(`${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`), animations: "disabled" });
    }

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "BrewStock", exact: true })).toBeVisible();
    await capture("Login");
    await login(page);
    await expect(page.locator(".brew-toast")).toHaveCount(0);
    for (const [name, ready] of pages) {
      await test.step(name, async () => {
        await navigate(page, name, ready);
        await capture(name);
      });
    }
    await page.goto("/menu/1");
    await expect(page.getByText("Flat white", { exact: true })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
    await capture("Customer QR menu");
    expect(errors).toEqual([]);
  });
}

test("phone keyboard, dialogs, order lists and checkout", async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubCafe(context);
  await page.goto("/");
  await login(page, true);
  await navigate(page, "Inventory", "Arabica coffee beans", true);
  const details = page.getByRole("button", { name: "Show details" }).first();
  await details.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Hide details" })).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Filters" }).click();
  await expect(page.getByRole("dialog", { name: "Filters" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Close dialog" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: "Search inventory" })).toBeFocused();
  const focus = await page.getByRole("textbox", { name: "Search inventory" }).evaluate(element => getComputedStyle(element).outlineWidth);
  expect(parseFloat(focus)).toBeGreaterThanOrEqual(2);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Filters" })).toBeFocused();

  await navigate(page, "Orders", "Alex Chen", true);
  await page.getByRole("button", { name: "Collect Payment" }).first().focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Collect Payment — Order #21" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("group", { name: "Order status" }).getByRole("button", { name: /^Completed/ }).click();
  await expect(page.getByText("Maya Singh", { exact: true })).toBeVisible();
  await navigate(page, "POS Counter", "Flat white", true);
  await page.getByRole("button", { name: "Add Flat white" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /View order/ }).click();
  const cart = page.getByRole("dialog", { name: "Current order" });
  await expect(cart).toBeVisible();
  await cart.getByRole("button", { name: "Increase quantity" }).focus();
  await page.keyboard.press("Space");
  await overflow(page, "POS cart sheet");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /View order \(2\)/ })).toBeVisible();

  await page.goto("/menu/1");
  await page.getByRole("button", { name: /Add/ }).first().click();
  await page.getByRole("button", { name: /View Cart/ }).click();
  await expect(page.getByRole("dialog", { name: "Your order" })).toBeVisible();
  await overflow(page, "QR order sheet");
  await contrast(page, "QR order sheet");
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByText("Your order #22 has been received")).toBeVisible();
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  const durations = await page.evaluate(() => [...document.querySelectorAll("button")].map(button => getComputedStyle(button).transitionDuration));
  expect(durations.every(value => parseFloat(value) <= 0.001)).toBe(true);
});

test("table changes respond before the server and recover without refetching unrelated lists", async ({ page, context }) => {
  await stubCafe(context);
  await page.goto("/");
  await login(page);
  await navigate(page, "Tables", "Window 4");
  const reads = [];
  page.on("request", request => {
    if (request.method() === "GET" && request.url().startsWith("http://127.0.0.1:8000/")) {
      reads.push(new URL(request.url()).pathname);
    }
  });
  const replies = [];
  await page.route("**/tables/1", async route => {
    if (route.request().method() !== "PATCH") return route.fallback();
    const status = await new Promise(resolve => replies.push(resolve));
    await route.fulfill({
      status, headers: { "access-control-allow-origin": "*" },
      json: status === 200
        ? { id: 1, name: "Window 4", capacity: 4, status: "occupied" }
        : { detail: "Could not save" },
    });
  });
  const card = page.locator(".floor-table").filter({ hasText: "Window 4" });
  const occupied = card.getByRole("button", { name: "Occupied" });
  await occupied.click();
  await expect(occupied).toHaveAttribute("aria-pressed", "true");
  await expect(occupied).toBeDisabled();
  await expect(card.getByRole("status")).toContainText("Saving");
  await expect.poll(() => replies.length).toBe(1);
  replies.shift()(200);
  await expect(occupied).toBeEnabled();
  await card.getByRole("button", { name: "Available" }).click();
  await expect(occupied).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => replies.length).toBe(1);
  replies.shift()(503);
  await expect(occupied).toHaveAttribute("aria-pressed", "true");
  await expect(occupied).toBeEnabled();
  expect(reads).toEqual([]);
});

test("returning to Tables keeps the last floor plan visible during a slow refresh", async ({ page, context }) => {
  await stubCafe(context);
  const now = Date.now();
  await page.clock.setFixedTime(now);
  await page.goto("/");
  await login(page);
  await navigate(page, "Tables", "Window 4");
  await navigate(page, "Orders", "Alex Chen");
  await page.clock.setFixedTime(now + 11000);

  const delayed = Promise.withResolvers();
  await page.route("**/tables/?*", async route => {
    await delayed.promise;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: [{ id: 1, name: "Window 4", status: "occupied", capacity: 4 }],
    });
  });
  const refresh = page.waitForRequest("**/tables/?*");
  await navigate(page, "Tables");
  await refresh;
  const card = page.locator(".floor-table").filter({ hasText: "Window 4" });
  await expect(card.getByRole("status")).toHaveText("Available");
  delayed.resolve();
  await expect(card.getByRole("status")).toHaveText("Occupied");
});

test("POS shows products before categories arrive and requests tables only on demand", async ({ page, context }) => {
  await stubCafe(context);
  const delayed = Promise.withResolvers();
  await page.route("**/menu/categories?*", async route => {
    await delayed.promise;
    await route.fallback();
  });
  const tables = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/tables/") tables.push(request.url());
  });
  await page.goto("/");
  await login(page);
  await navigate(page, "POS Counter", "Flat white");
  expect(tables).toHaveLength(0);
  delayed.resolve();
  await page.getByRole("button", { name: "Select Table" }).click();
  await expect(page.getByRole("dialog").getByText("Window 4")).toBeVisible();
  expect(tables).toHaveLength(1);
});

test("POS does not offer an expired table while confirming availability", async ({ page, context }) => {
  await stubCafe(context);
  const now = Date.now();
  await page.clock.setFixedTime(now);
  await page.goto("/");
  await login(page);
  await navigate(page, "Tables", "Window 4");
  await navigate(page, "POS Counter", "Flat white");
  await page.clock.setFixedTime(now + 11000);
  const delayed = Promise.withResolvers();
  await page.route("**/tables/?*", async route => {
    await delayed.promise;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: [{ id: 1, name: "Window 4", status: "occupied", capacity: 4 }],
    });
  });
  const refresh = page.waitForRequest("**/tables/?*");
  await page.getByRole("button", { name: "Select Table" }).click();
  await refresh;
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Window 4")).toHaveCount(0);
  delayed.resolve();
  await expect(dialog.getByText("All tables are occupied or reserved")).toBeVisible();
});

test("order tabs filter locally and payment waits for confirmation even on a slow connection", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubCafe(context);
  await page.goto("/");
  await login(page);
  await navigate(page, "Orders", "Alex Chen");
  const delayed = Promise.withResolvers();
  let reads = 0;
  await page.route("**/orders/?*", async route => {
    reads++;
    await route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, json: {} });
  });
  await page.route("**/orders/21/payment", async route => {
    await delayed.promise;
    await route.fallback();
  });
  const tabs = page.getByRole("group", { name: "Order status" });
  await tabs.getByRole("button", { name: /^Completed/ }).click();
  await expect(page.getByText("Maya Singh")).toBeVisible();
  await tabs.getByRole("button", { name: /^Pending/ }).click();
  await expect(page.getByText("Alex Chen")).toBeVisible();
  expect(reads).toBe(0);
  await page.getByRole("button", { name: "Collect Payment" }).click();
  await page.getByRole("button", { name: "Cash", exact: true }).click();
  const input = page.getByRole("textbox", { name: "Amount received" });
  await expect(input).toBeFocused();
  await input.fill("100");
  await expect(page.getByText("Short by ₹278.00")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm cash payment" })).toBeDisabled();
  await page.getByRole("button", { name: "₹500.00", exact: true }).click();
  await expect(page.getByText("₹122.00", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm cash payment" })).toBeEnabled();
  await input.press("Enter");
  await expect(page.getByRole("button", { name: "Recording payment…" })).toBeVisible();
  await expect(page.getByText("Unpaid")).toBeVisible();
  delayed.resolve();
  await expect(page.getByText(/Could not refresh orders/)).toBeVisible();
  await expect(page.getByText("Paid via CASH")).toBeVisible();
  const receipt = page.getByRole("dialog", { name: "Receipt — Order #21" });
  await expect(receipt.getByText("Received", { exact: true })).toBeVisible();
  await expect(receipt.getByText("₹500.00", { exact: true })).toBeVisible();
  await expect(receipt.getByText("₹122.00", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Collect Payment" })).toHaveCount(0);
});

test("UPI confirms a manually collected payment without generating a QR", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubCafe(context);
  await page.goto("/");
  await login(page);
  await navigate(page, "Orders", "Alex Chen");
  await page.getByRole("button", { name: "Collect Payment" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "UPI", exact: true }).click();
  await expect(dialog.getByText("Collect on your own UPI QR or machine, then confirm.")).toBeVisible();
  await expect(dialog.locator("img")).toHaveCount(0);
  const sent = page.waitForRequest(request => request.method() === "PATCH" && request.url().endsWith("/payment"));
  await dialog.getByRole("button", { name: "Confirm UPI payment" }).click();
  expect((await sent).postDataJSON()).toEqual({ payment_method: "upi" });
  await expect(dialog).toHaveCount(0);
});

test("email link waits for confirmation and staff navigation excludes owner settings", async ({ page, context }) => {
  await stubCafe(context, { role: "staff" });
  let verifications = 0;
  await page.route("**/auth/verify-email", route => {
    verifications++;
    return route.fulfill({ json: { message: "Email verified. You can sign in." },
      headers: { "access-control-allow-origin": "*" } });
  });
  await page.goto("/verify-email#token=qa-fixture-link");
  await expect(page.getByRole("button", { name: "Verify email" })).toBeVisible();
  expect(verifications).toBe(0);
  expect(new URL(page.url()).hash).toBe("");
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page.getByRole("status")).toContainText("Email verified.");
  expect(verifications).toBe(1);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(credentials.email);
  await page.getByLabel("Password", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "POS Counter" })).toBeVisible();
  await page.getByRole("button", { name: "More pages" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByRole("dialog").getByRole("button", { name: "Revenue" })).toHaveCount(0);
  await expect(page.getByRole("dialog").getByRole("button", { name: "Team" })).toHaveCount(0);
});

test("sign-in distinguishes rejected credentials from a blocked connection", async ({ page, context }) => {
  await stubCafe(context);
  await page.goto("/");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(credentials.email);
  const password = page.getByLabel("Password", { exact: true });
  const submit = page.getByRole("button", { name: "Sign in", exact: true }).last();
  await password.fill("incorrect-test-password");
  await submit.click();
  await expect(page.getByText("Invalid credentials", { exact: true })).toBeVisible();

  await page.route("http://127.0.0.1:8000/auth/login", route => route.abort("failed"));
  await password.fill(credentials.password);
  await submit.click();
  await expect(page.getByText("Could not reach the BrewStock server. Try again.", { exact: true })).toBeVisible();
});

test("sidebar preference and portrait tablet cart", async ({ page, context }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await stubCafe(context, { layout: "sidebar" });
  await page.goto("/");
  await login(page);
  await expect(page.getByRole("complementary").getByRole("navigation")).toBeVisible();
  await navigate(page, "POS Counter", "Flat white");
  await expect(page.getByRole("button", { name: /View order/ })).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.getByRole("complementary", { name: "Current order" })).toBeVisible();
  await overflow(page, "Landscape POS with sidebar");
});

for (const scenario of ["empty", "failure"]) {
  test(`API ${scenario} states`, async ({ page, context }) => {
    await stubCafe(context, { scenario });
    await page.goto("/");
    await login(page);
    const failure = scenario === "failure";
    await expect(page.getByText(failure ? "Could not load the dashboard" : "All items are stocked", { exact: true })).toBeVisible();
    await navigate(page, "Suppliers", failure ? "Could not load suppliers" : "No suppliers found");
    await page.goto("/menu/1");
    await expect(page.getByText(failure ? "The BrewStock server is temporarily unavailable." : "No items available", { exact: true })).toBeVisible();
  });
}

test("Settings reuses confirmed edits and Account fits on a phone", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubCafe(context);
  let settingsReads = 0;
  let chargeReads = 0;
  let cafeName = "BrewStock Café";
  await page.route("**/auth/settings?*", async route => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.method() === "GET") settingsReads++;
    else cafeName = request.postDataJSON().name;
    await route.fulfill({ json: { name: cafeName, currency_symbol: "₹", theme: "dark", nav_layout: "top" } });
  });
  await page.route("**/charges/", async route => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.method() === "GET") {
      chargeReads++;
      return route.fulfill({ json: [] });
    }
    await route.fulfill({ status: 201, json: { id: 7, ...request.postDataJSON() } });
  });

  await page.goto("/");
  await login(page);
  await navigate(page, "Settings", "No charges configured");
  await page.getByLabel("Café Name").fill("Test Café");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();

  await page.getByRole("button", { name: "GST template" }).click();
  await page.getByLabel("Value", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Save charge" }).click();
  await expect(page.getByRole("list", { name: "Configured charges" })).toContainText("GST");

  await navigate(page, "Account", credentials.email);
  await overflow(page, "Account");
  await expect(page.getByRole("heading", { name: "Change password" })).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill("test-owner-password");
  await page.getByLabel("Show passwords").check();
  await expect(page.getByLabel("New password", { exact: true })).toHaveAttribute("type", "text");

  await navigate(page, "Settings", "Café Name");
  await expect(page.getByLabel("Café Name")).toHaveValue("Test Café");
  await expect(page.getByRole("list", { name: "Configured charges" })).toContainText("GST");
  expect(settingsReads).toBe(1);
  expect(chargeReads).toBe(1);
});

test("new customers create a workspace after following an email link", async ({ page, context }) => {
  await stubCafe(context);
  const email = "new-owner@example.test";
  let registrations = 0;
  let completions = 0;
  await page.route("**/auth/register", async route => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    expect(route.request().postDataJSON()).toEqual({ email });
    registrations++;
    return route.fulfill({ status: 202, json: { message: "Check your email for a verification link." } });
  });
  await page.route("**/auth/complete-registration", async route => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    expect(route.request().postDataJSON()).toEqual({ token: "synthetic-registration-token", name: "Test Owner",
      cafe_name: "Test Workspace", password: "Test password 5678" });
    completions++;
    return route.fulfill({ status: 201, json: { message: "Email verified and workspace created." } });
  });

  await page.goto("/");
  await page.getByRole("link", { name: "Register" }).click();
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Check your email for a verification link.");
  expect(completions).toBe(0);

  await page.goto("/complete-registration#token=synthetic-registration-token");
  await expect(page).toHaveURL(/\/complete-registration$/);
  await page.getByLabel("Your name").fill("Test Owner");
  await page.getByLabel("Workspace name").fill("Test Workspace");
  await page.getByLabel("New password", { exact: true }).fill("Test password 5678");
  await page.getByLabel("Confirm password").fill("Test password 5678");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page.getByRole("status")).toHaveText("Email verified and workspace created.");
  expect(registrations).toBe(1);
  expect(completions).toBe(1);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});
