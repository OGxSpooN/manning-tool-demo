#!/usr/bin/env node
import { createServer } from "node:http";
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { geocodeAddress } from "../server/geocode.mjs";
import { zonesContain } from "../js/geo.js";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const DATA_DIR = process.env.MTC_DATA_DIR || join(ROOT, "server", "data");
const DEALERS_PATH = join(DATA_DIR, "dealers.json");
const ORDERS_PATH = join(DATA_DIR, "orders.json");
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".csv": "text/csv; charset=utf-8",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ico": "image/x-icon",
};

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2));
}

function loadDealers() {
  return readJson(DEALERS_PATH, { dealers: [] });
}

function saveDealers(data) {
  writeJson(DEALERS_PATH, data);
}

function loadOrders() {
  return readJson(ORDERS_PATH, { orders: [] });
}

function saveOrders(data) {
  writeJson(ORDERS_PATH, data);
}

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": typeof body === "string" || Buffer.isBuffer(body) ? (headers["Content-Type"] || "text/plain; charset=utf-8") : "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (err) { reject(err); }
    });
    req.on("error", reject);
  });
}

function findDealer(id) {
  return (loadDealers().dealers || []).find((d) => d.id === id) || null;
}

function publicDealer(dealer) {
  if (!dealer) return null;
  return {
    id: dealer.id,
    name: dealer.name,
    showContact: !!dealer.showContact,
    contactName: dealer.showContact ? dealer.contactName || "" : "",
    contactPhone: dealer.showContact ? dealer.contactPhone || "" : "",
    contactEmail: dealer.showContact ? dealer.contactEmail || "" : "",
    zones: (dealer.zones || []).map((z) => ({ id: z.id, name: z.name, geojson: z.geojson })),
  };
}

async function gateAddress(dealer, address) {
  const geo = await geocodeAddress(address);
  const inside = zonesContain(dealer.zones || [], geo.lng, geo.lat);
  return { ...geo, inside };
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, { ok: true, backend: "local-json" });
  }
  if (req.method === "GET" && url.pathname === "/api/dealers") {
    const data = loadDealers();
    return send(res, 200, { dealers: (data.dealers || []).map(publicDealer) });
  }
  const dealerMatch = url.pathname.match(/^\/api\/dealers\/([^/]+)$/);
  if (dealerMatch && req.method === "GET") {
    const dealer = findDealer(decodeURIComponent(dealerMatch[1]));
    if (!dealer) return send(res, 404, { error: "Dealer not found" });
    return send(res, 200, { dealer: publicDealer(dealer) });
  }
  if (dealerMatch && req.method === "PUT") {
    const id = decodeURIComponent(dealerMatch[1]);
    const body = await readBody(req);
    const data = loadDealers();
    const idx = (data.dealers || []).findIndex((d) => d.id === id);
    const next = {
      id,
      name: String(body.name || id),
      showContact: body.showContact !== false,
      contactName: String(body.contactName || ""),
      contactPhone: String(body.contactPhone || ""),
      contactEmail: String(body.contactEmail || ""),
      zones: Array.isArray(body.zones) ? body.zones : [],
    };
    if (idx >= 0) data.dealers[idx] = next;
    else data.dealers.push(next);
    saveDealers(data);
    return send(res, 200, { dealer: publicDealer(next) });
  }
  if (req.method === "POST" && url.pathname === "/api/gate") {
    const body = await readBody(req);
    const dealer = findDealer(body.dealerId);
    if (!dealer) return send(res, 404, { error: "Dealer not found" });
    try {
      const result = await gateAddress(dealer, body.address);
      if (!result.inside) {
        return send(res, 200, {
          allowed: false,
          matchedAddress: result.matchedAddress,
          message: dealer.showContact
            ? "That shop address is outside this dealer's territory."
            : "We'll connect you with your local dealer.",
          contact: dealer.showContact ? {
            name: dealer.contactName || dealer.name,
            phone: dealer.contactPhone || "",
            email: dealer.contactEmail || "",
          } : null,
        });
      }
      return send(res, 200, {
        allowed: true,
        matchedAddress: result.matchedAddress,
        lat: result.lat,
        lng: result.lng,
        source: result.source,
      });
    } catch (err) {
      return send(res, 400, { error: err.message });
    }
  }
  if (req.method === "GET" && url.pathname === "/api/orders") {
    const dealerId = url.searchParams.get("dealerId") || "";
    const orders = (loadOrders().orders || []).filter((o) => !dealerId || o.dealerId === dealerId);
    return send(res, 200, { orders });
  }
  if (req.method === "POST" && url.pathname === "/api/orders") {
    const body = await readBody(req);
    const dealer = findDealer(body.dealerId);
    if (!dealer) return send(res, 404, { error: "Dealer not found" });
    try {
      const result = await gateAddress(dealer, body.address);
      if (!result.inside) {
        return send(res, 403, {
          error: "Address is outside this dealer's territory.",
          allowed: false,
          matchedAddress: result.matchedAddress,
        });
      }
      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) return send(res, 400, { error: "Add at least one catalog item." });
      const order = {
        id: "ord-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
        dealerId: dealer.id,
        status: "pending",
        createdAt: new Date().toISOString(),
        shopName: String(body.shopName || "").trim() || "Shop",
        contactName: String(body.contactName || "").trim(),
        phone: String(body.phone || "").trim(),
        email: String(body.email || "").trim(),
        address: String(body.address || "").trim(),
        matchedAddress: result.matchedAddress,
        lat: result.lat,
        lng: result.lng,
        notes: String(body.notes || "").trim(),
        items: items.map((item) => ({
          sku: String(item.sku || "").trim(),
          name: String(item.name || "").trim(),
          qty: Math.max(1, Number(item.qty) || 1),
          price: Number(item.price) || 0,
        })),
      };
      const data = loadOrders();
      data.orders.unshift(order);
      saveOrders(data);
      return send(res, 201, { order });
    } catch (err) {
      return send(res, 400, { error: err.message });
    }
  }
  const orderMatch = url.pathname.match(/^\/api\/orders\/([^/]+)$/);
  if (orderMatch && req.method === "PATCH") {
    const id = decodeURIComponent(orderMatch[1]);
    const body = await readBody(req);
    const data = loadOrders();
    const order = (data.orders || []).find((o) => o.id === id);
    if (!order) return send(res, 404, { error: "Order not found" });
    if (body.status) order.status = String(body.status);
    if (body.invoiceNumber) order.invoiceNumber = String(body.invoiceNumber);
    saveOrders(data);
    return send(res, 200, { order });
  }
  return send(res, 404, { error: "Not found" });
}

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const cleaned = normalize(decoded).replace(/^(\.\.[/\\])+/, "");
  return join(ROOT, cleaned);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    let filePath = safePath(url.pathname === "/" ? "/index.html" : url.pathname);
    if (!filePath.startsWith(ROOT)) return send(res, 403, "Forbidden");
    if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, "index.html");
    if (!existsSync(filePath)) return send(res, 404, "Not found");
    const ext = extname(filePath);
    const body = readFileSync(filePath);
    send(res, 200, body, { "Content-Type": MIME[ext] || "application/octet-stream" });
  } catch (err) {
    send(res, 500, { error: err.message || "Server error" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Manning Tool Company running at http://localhost:" + PORT);
});
