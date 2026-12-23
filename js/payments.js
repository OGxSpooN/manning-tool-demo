import { firstName, money, todayISO, daysBetween } from "./util.js";

export const DEFAULT_TEMPLATES = {
  t1: "Hey {first}, it's Brandon from the tool truck. Looks like this week's payment of {weekly} didn't go through. No worries. You can update the card or pay me when I stop by {shop}. Thanks!",
  t2: "Hi {first}, Brandon again. The weekly payment still shows declined and your balance is {balance}. Want me to run a different card, or catch it up on my next stop?",
  t3: "Hey {first}, it's Brandon. I'll swing by {shop} so we can sort out the {balance} balance together. If another time works better, let me know.",
};

export function fillTemplate(tpl, customer) {
  const c = customer || {};
  return String(tpl || "")
    .split("{first}").join(firstName(c.name || c.techName))
    .split("{weekly}").join(money(c.weekly || c.weeklyPayment || 0))
    .split("{balance}").join(money(c.balance || 0))
    .split("{shop}").join(c.shop || c.shopName || "the shop")
    .split("{day}").join(c.routeDay || c.day || "next");
}

export function reminderStage(daysOpen) {
  const d = Number(daysOpen) || 0;
  if (d < 2) return 1;
  if (d < 5) return 2;
  if (d < 7) return 3;
  return 4;
}

export function isOpenPaymentIssue(p) {
  if (!p) return false;
  if (p.resolved) return false;
  return p.status === "declined" || p.status === "missed";
}

export function paymentQueue(payments, customers, today) {
  const byId = new Map((customers || []).map((c) => [c.id, c]));
  return (payments || [])
    .filter(isOpenPaymentIssue)
    .map((p) => {
      const customer = byId.get(p.customerId) || {};
      const daysOpen = daysBetween(p.date || todayISO(), today || todayISO());
      return {
        payment: p,
        customer,
        daysOpen,
        stage: reminderStage(daysOpen),
      };
    })
    .sort((a, b) => b.daysOpen - a.daysOpen || (b.customer.balance || 0) - (a.customer.balance || 0));
}

export function smsHref(phone, body) {
  const digits = String(phone || "").replace(/[^\d+]/g, "");
  return "sms:" + digits + "?&body=" + encodeURIComponent(body || "");
}

export function mailHref(email, subject, body) {
  return "mailto:" + encodeURIComponent(email || "") + "?subject=" + encodeURIComponent(subject || "") + "&body=" + encodeURIComponent(body || "");
}

export function parsePaymentCsv(text) {
  const rows = [];
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return rows;
  const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_"));
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const o = {};
    headers.forEach((h, idx) => {
      o[h] = (cols[idx] || "").trim();
    });
    const statusRaw = String(o.status || o.result || o.trancode || "").toLowerCase();
    let status = "paid";
    if (/declin|fail|nsf|denied/.test(statusRaw)) status = "declined";
    else if (/miss|skip|unpaid|past/.test(statusRaw)) status = "missed";
    rows.push({
      customerName: o.customer_name || o.customer || o.name || o.tech || "",
      shop: o.shop || o.shop_name || o.account || "",
      amount: parseFloat(String(o.amount || o.weekly || "0").replace(/[^0-9.-]/g, "")) || 0,
      status,
      date: o.date || o.tran_date || todayISO(),
      reason: o.reason || o.message || statusRaw,
      invoice: o.invoice || o.ref || "",
      source: "csv",
    });
  }
  return rows;
}

function splitCsvLine(line) {
  const out = [];
  let cur = "";
  let inQ = false;
  const s = String(line || "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export function matchCustomer(customers, row) {
  const name = String(row.customerName || "").trim().toLowerCase();
  const shop = String(row.shop || "").trim().toLowerCase();
  return (customers || []).find((c) => {
    const cn = String(c.name || "").toLowerCase();
    const cs = String(c.shopName || c.shop || "").toLowerCase();
    if (name && cn === name && (!shop || cs === shop)) return true;
    if (name && cn === name) return true;
    return false;
  }) || null;
}

export const DATACAP_DEFAULTS = {
  reportingBaseUrl: "https://reporting.dcap.com",
  payBaseUrl: "https://pay.dcap.com",
};
