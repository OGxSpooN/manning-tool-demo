import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { nearestShop, distMeters } from "../js/gps.js";
import { fillTemplate, parsePaymentCsv, paymentQueue, smsHref } from "../js/payments.js";
import { generateRouteSeed, seedCounts } from "../js/seed.js";
import { buildBackup, parseBackup } from "../js/backup.js";
import { mergeSettings, stickyScanSettings } from "../js/settings.js";

describe("gps", () => {
  it("matches a nearby shop and ignores distant ones", () => {
    const shops = [
      { id: "a", name: "Near", lat: 42.2249, lng: -121.7817 },
      { id: "b", name: "Far", lat: 45, lng: -122 },
    ];
    const hit = nearestShop(shops, 42.2250, -121.7818, 150);
    assert.equal(hit.matched, true);
    assert.equal(hit.shop.id, "a");
    assert.ok(distMeters(42.2249, -121.7817, 42.2250, -121.7818) < 150);
  });
});

describe("payments", () => {
  it("builds a follow-up queue and prefills reminder text", () => {
    const customers = [{ id: "c1", name: "Mike Evans", shopName: "Basin Diesel", weeklyPayment: 50, balance: 100, phone: "5551112222" }];
    const payments = [{ id: "p1", customerId: "c1", status: "declined", amount: 50, date: "2026-12-20", resolved: false }];
    const queue = paymentQueue(payments, customers, "2026-12-23");
    assert.equal(queue.length, 1);
    assert.equal(queue[0].daysOpen, 3);
    const text = fillTemplate("Hey {first}, balance {balance} at {shop}", { ...customers[0], shop: customers[0].shopName });
    assert.match(text, /Mike/);
    assert.match(text, /\$100.00/);
    assert.match(smsHref(customers[0].phone, text), /^sms:/);
  });

  it("imports declined rows from CSV", () => {
    const rows = parsePaymentCsv("customer_name,shop,amount,status,date\nMike Evans,Basin Diesel,50,declined,2026-12-20\n");
    assert.equal(rows[0].status, "declined");
    assert.equal(rows[0].amount, 50);
  });
});

describe("seed and backup", () => {
  it("generates a realistic route size", () => {
    const seed = generateRouteSeed({ shopCount: 250, seed: 1 });
    const counts = seedCounts(seed);
    assert.equal(counts.shops, 250);
    assert.ok(counts.customers >= 300 && counts.customers <= 400);
    assert.ok(counts.paymentIssues > 0);
  });

  it("round-trips a JSON backup", () => {
    const backup = buildBackup({
      settings: { action: "load" },
      catalog: [{ cornwell_sku: "JR72" }],
      shops: [],
      customers: [],
      invoices: [],
      payments: [],
      scanLog: [],
      meta: {},
    });
    const parsed = parseBackup(JSON.stringify(backup));
    assert.equal(parsed.catalog[0].cornwell_sku, "JR72");
    assert.equal(parsed.settings.action, "load");
  });

  it("keeps sticky scan settings", () => {
    const s = mergeSettings({ action: "load", destination: "Storage", location: "Shop Storage", taxEnabled: true, taxRate: 7.5 });
    const sticky = stickyScanSettings(s);
    assert.equal(sticky.action, "load");
    assert.equal(sticky.destination, "Storage");
    assert.equal(sticky.taxEnabled, true);
  });
});
