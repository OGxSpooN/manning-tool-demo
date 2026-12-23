import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parsePrice } from "../js/voice.js";
import { addInvoiceLine, customerInvoiceText, invoiceTotals } from "../js/invoice.js";

describe("voice price parsing", () => {
  it("reads the spoken sell phrase with a dollar amount", () => {
    const r = parsePrice("I'll sell it for you for $85");
    assert.equal(r.triggered, true);
    assert.equal(r.price, 85);
  });

  it("reads word amounts", () => {
    const r = parsePrice("I will sell it for you for eighty five dollars");
    assert.equal(r.price, 85);
  });

  it("still parses a typed fallback amount", () => {
    const r = parsePrice("92.50");
    assert.equal(r.price, 92.5);
  });
});

describe("invoices", () => {
  const product = { cornwell_sku: "JR72", name: "Ratchet", scan_barcode: "099575101014", wholesale_price: 68.5, suggested_retail_price: 114.99 };

  it("adds lines and computes tax without putting wholesale on the customer copy", () => {
    let lines = addInvoiceLine([], product, 85, 1);
    lines = addInvoiceLine(lines, product, 85, 1);
    assert.equal(lines[0].qty, 2);
    const totals = invoiceTotals(lines, { taxEnabled: true, taxRate: 10 });
    assert.equal(totals.subtotal, 170);
    assert.equal(totals.tax, 17);
    assert.equal(totals.total, 187);
    assert.equal(totals.wholesale, 137);
    const text = customerInvoiceText({ number: "MTC-1001", date: "Dec 23", lines, totals }, { name: "Basin Diesel" });
    assert.match(text, /Ratchet/);
    assert.match(text, /Total: \$187.00/);
    assert.doesNotMatch(text, /68\.50/);
    assert.doesNotMatch(text.toLowerCase(), /wholesale/);
    assert.doesNotMatch(text.toLowerCase(), /margin/);
  });
});
