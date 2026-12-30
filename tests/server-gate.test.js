import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const PORT = 4179;
const BASE = "http://127.0.0.1:" + PORT;
let child;

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(BASE + "/api/health");
      if (res.ok) return;
    } catch {
      // server still starting
    }
    await delay(150);
  }
  throw new Error("Test server did not start");
}

describe("address gate and order requests", () => {
  before(async () => {
    const dir = mkdtempSync(join(tmpdir(), "mtc-gate-"));
    writeFileSync(join(dir, "dealers.json"), readFileSync("server/data/dealers.json"));
    writeFileSync(join(dir, "orders.json"), JSON.stringify({ orders: [] }));
    child = spawn(process.execPath, ["scripts/serve.mjs"], {
      env: { ...process.env, PORT: String(PORT), MTC_DATA_DIR: dir },
      stdio: "ignore",
    });
    await waitForHealth();
  });

  after(() => {
    if (child) child.kill("SIGTERM");
  });

  it("lets a Klamath Falls address into the sample zone", async () => {
    const res = await fetch(BASE + "/api/gate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dealerId: "manning", address: "126 S 3rd St, Klamath Falls, OR 97601" }),
    });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.allowed, true);
  });

  it("blocks a Portland address", async () => {
    const res = await fetch(BASE + "/api/gate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dealerId: "manning", address: "1220 SW 5th Ave, Portland, OR 97204" }),
    });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.allowed, false);
  });

  it("rejects an order submit when the address is outside the zone", async () => {
    const res = await fetch(BASE + "/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dealerId: "manning",
        address: "1220 SW 5th Ave, Portland, OR 97204",
        shopName: "Sample Portland Shop",
        items: [{ sku: "SRF76A", name: "Flex ratchet", qty: 1, price: 179.95 }],
      }),
    });
    assert.equal(res.status, 403);
  });

  it("accepts an in-zone order request", async () => {
    const res = await fetch(BASE + "/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dealerId: "manning",
        address: "126 S 3rd St, Klamath Falls, OR 97601",
        shopName: "Sample Basin Shop",
        contactName: "Sample Tech",
        items: [{ sku: "SRF76A", name: "Flex ratchet", qty: 1, price: 179.95 }],
      }),
    });
    const data = await res.json();
    assert.equal(res.status, 201);
    assert.equal(data.order.status, "pending");
    const list = await fetch(BASE + "/api/orders?dealerId=manning").then((r) => r.json());
    assert.ok(list.orders.some((o) => o.id === data.order.id));
  });
});
