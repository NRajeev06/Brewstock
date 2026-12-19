const staffPages = new Set(["orders", "pos", "tables", "stocklog", "account"]);

export function canAccessPage(role, page) {
  return role === "owner" || staffPages.has(page);
}
