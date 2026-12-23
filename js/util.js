export const APP_NAME = "Manning Tool Company";
export const APP_VERSION = "1.0.0";
export const BACKUP_VERSION = 1;

export function money(n) {
  const v = Number(n) || 0;
  return "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

export function uid(prefix) {
  return (prefix || "id") + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

export function todayISO(d) {
  const dt = d ? new Date(d) : new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

export function nowISO() {
  return new Date().toISOString();
}

export function daysBetween(a, b) {
  const ms = Date.parse(b || todayISO()) - Date.parse(a);
  if (!Number.isFinite(ms)) return 0;
  return Math.round(ms / 86400000);
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function parseNumber(v, fallback) {
  const n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : (fallback == null ? 0 : fallback);
}

export function parseIntSafe(v, fallback) {
  const n = parseInt(String(v == null ? "" : v).replace(/[^0-9-]/g, ""), 10);
  return Number.isFinite(n) ? n : (fallback == null ? 0 : fallback);
}

export function normalizeKey(s) {
  return String(s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

export function compactCode(s) {
  return String(s || "").trim().toLowerCase().replace(/\s+/g, "");
}

export function downloadBlob(filename, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}

export function downloadText(filename, text, type) {
  downloadBlob(filename, new Blob([text], { type: type || "text/plain;charset=utf-8" }));
}

export function firstName(name) {
  return String(name || "").trim().split(/\s+/)[0] || "there";
}

export function csvEscape(v) {
  const s = String(v == null ? "" : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function toCsv(headers, rows) {
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(","));
  }
  return lines.join("\n");
}

export function deepClone(v) {
  return JSON.parse(JSON.stringify(v));
}
