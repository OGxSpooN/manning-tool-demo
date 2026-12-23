import { money } from "./util.js";

export function lineTotal(line) {
  return (Number(line.price) || 0) * (Number(line.qty) || 0);
}

export function invoiceSubtotal(lines) {
  return (lines || []).reduce((s, l) => s + lineTotal(l), 0);
}

export function invoiceTax(subtotal, settings) {
  if (!settings || !settings.taxEnabled) return 0;
  const rate = Number(settings.taxRate) || 0;
  return Math.round(subtotal * rate) / 100;
}

export function invoiceTotals(lines, settings) {
  const subtotal = invoiceSubtotal(lines);
  const tax = invoiceTax(subtotal, settings);
  const wholesale = (lines || []).reduce((s, l) => s + (Number(l.wholesale) || 0) * (Number(l.qty) || 0), 0);
  const total = subtotal + tax;
  return {
    subtotal,
    tax,
    total,
    wholesale,
    margin: subtotal - wholesale,
    marginPct: subtotal > 0 ? ((subtotal - wholesale) / subtotal) * 100 : 0,
  };
}

export function addInvoiceLine(lines, product, price, qty) {
  const next = (lines || []).map((l) => ({ ...l }));
  const sku = product.cornwell_sku;
  const p = Number(price) || 0;
  const q = Math.max(1, Number(qty) || 1);
  const existing = next.find((l) => l.sku === sku && Math.abs(l.price - p) < 0.009);
  if (existing) existing.qty += q;
  else {
    next.push({
      sku,
      barcode: product.scan_barcode || "",
      name: product.name,
      price: p,
      wholesale: Number(product.wholesale_price) || 0,
      qty: q,
    });
  }
  return next;
}

export function customerInvoiceText(invoice, shop) {
  const lines = invoice.lines || [];
  const totals = invoice.totals || invoiceTotals(lines, invoice.settings);
  const out = [];
  out.push("Manning Tool Company");
  out.push("Cornwell Tools");
  out.push("Invoice " + (invoice.number || ""));
  out.push("Date: " + (invoice.date || ""));
  out.push("Customer: " + ((shop && shop.name) || invoice.customerName || "Walk-in"));
  out.push("");
  for (const l of lines) {
    out.push(l.qty + " x " + l.name + " (" + l.sku + ")  " + money(lineTotal(l)));
  }
  out.push("");
  out.push("Subtotal: " + money(totals.subtotal));
  if (totals.tax) out.push("Tax: " + money(totals.tax));
  out.push("Total: " + money(totals.total));
  return out.join("\n");
}

export function customerInvoiceHtml(invoice, shop, thermal) {
  const lines = invoice.lines || [];
  const totals = invoice.totals || invoiceTotals(lines, invoice.settings);
  const name = (shop && shop.name) || invoice.customerName || "Walk-in";
  let h = '<div class="paper' + (thermal ? " thermal" : "") + '">';
  h += "<h3>Manning Tool Company</h3>";
  h += '<div class="paper-sub">Cornwell Tools</div><div class="dash"></div>';
  h += '<div class="lr"><span>Invoice #</span><span>' + escapeHtml(invoice.number || "") + "</span></div>";
  h += '<div class="lr"><span>Date</span><span>' + escapeHtml(invoice.date || "") + "</span></div>";
  h += '<div class="lr"><span>Customer</span><span>' + escapeHtml(name) + "</span></div><div class=\"dash\"></div>";
  if (!lines.length) h += '<div class="paper-empty">No items on this invoice yet.</div>';
  for (const l of lines) {
    h += '<div class="lr"><span>' + l.qty + " x " + escapeHtml(l.name) + " (" + escapeHtml(l.sku) + ")</span><span>" + money(lineTotal(l)) + "</span></div>";
  }
  h += '<div class="dash"></div>';
  h += '<div class="lr"><span>Subtotal</span><span>' + money(totals.subtotal) + "</span></div>";
  if (totals.tax) h += '<div class="lr"><span>Tax</span><span>' + money(totals.tax) + "</span></div>";
  h += '<div class="lr paper-total"><span>Total</span><span>' + money(totals.total) + "</span></div>";
  h += "</div>";
  return h;
}

function escapeHtml(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

export function nextInvoiceNumber(existing) {
  const nums = (existing || []).map((inv) => {
    const m = String(inv.number || "").match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
  });
  const max = nums.length ? Math.max(...nums) : 1000;
  return "MTC-" + String(max + 1).padStart(4, "0");
}
