#!/usr/bin/env node
/**
 * Re-runnable importer for the public Ecwid/Lightspeed catalog at
 * https://store53972175.company.site/ (store id 53972175).
 *
 * Uses only public, read-only storefront data. Does not log in.
 * Respects robots.txt, caches responses, and rate-limits requests.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const STORE_ID = "53972175";
const STORE_URL = "https://store53972175.company.site";
const STOREFRONT_API = "https://us-vir5-storefront-api.ecwid.com/storefront/api/v1/" + STORE_ID;
const REST_BASE = "https://app.ecwid.com/api/v3/" + STORE_ID;
const USER_AGENT = "ManningToolCatalogImporter/1.0 (Third Hand Consulting; public catalog import for dealer app)";
const CACHE_DIR = join(ROOT, ".cache", "ecwid");
const OUT_JSON = join(ROOT, "data", "ecwid-catalog.json");
const OUT_CSV = join(ROOT, "data", "ecwid-catalog.csv");
const DELAY_MS = Number(process.env.IMPORT_DELAY_MS || 1100);
const PAGE_SIZE = 100;

const CSV_HEADERS = [
  "cornwell_sku",
  "name",
  "category",
  "subcategory",
  "description",
  "suggested_retail_price",
  "image_url",
  "product_url",
  "options",
  "brand",
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cachePath(key) {
  const hash = createHash("sha1").update(key).digest("hex");
  return join(CACHE_DIR, hash + ".json");
}

function readCache(key) {
  const path = cachePath(key);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function writeCache(key, value) {
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(cachePath(key), JSON.stringify(value));
}

function parseRobots(text) {
  const lines = String(text || "").split(/\r?\n/);
  const groups = [];
  let current = null;
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (field === "user-agent") {
      if (!current || current.rulesStarted) {
        current = { agents: [value.toLowerCase()], rules: [], rulesStarted: false };
        groups.push(current);
      } else {
        current.agents.push(value.toLowerCase());
      }
    } else if (current && (field === "allow" || field === "disallow")) {
      current.rulesStarted = true;
      current.rules.push({ type: field, path: value });
    }
  }
  return groups;
}

function robotsAllows(groups, pathname) {
  const star = groups.find((g) => g.agents.includes("*"));
  if (!star) return true;
  let winner = { type: "allow", path: "" };
  for (const rule of star.rules) {
    if (!rule.path) continue;
    const pattern = rule.path.replace(/\$$/, "");
    const anchoredEnd = rule.path.endsWith("$");
    const hit = anchoredEnd ? pathname === pattern || pathname === rule.path : pathname.startsWith(pattern);
    if (hit && rule.path.length >= winner.path.length) winner = rule;
  }
  return winner.type !== "disallow";
}

let lastRequestAt = 0;
async function politeFetch(url, options = {}) {
  const cached = options.cacheKey ? readCache(options.cacheKey) : null;
  if (cached && !options.skipCache) return cached;
  const wait = DELAY_MS - (Date.now() - lastRequestAt);
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  const res = await fetch(url, {
    method: options.method || "GET",
    headers: {
      "User-Agent": USER_AGENT,
      Accept: options.accept || "application/json, text/plain, */*",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error("HTTP " + res.status + " for " + url + " :: " + text.slice(0, 180));
  }
  let parsed = text;
  const type = res.headers.get("content-type") || "";
  if (type.includes("json") || text.startsWith("{") || text.startsWith("[")) {
    parsed = JSON.parse(text);
  }
  if (options.cacheKey) writeCache(options.cacheKey, parsed);
  return parsed;
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function csvEscape(v) {
  const s = String(v == null ? "" : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function categoryPath(categoriesById, categoryId) {
  const names = [];
  let current = categoriesById.get(categoryId);
  const guard = new Set();
  while (current && !guard.has(current.id)) {
    guard.add(current.id);
    names.unshift(current.name);
    current = current.parentId ? categoriesById.get(current.parentId) : null;
  }
  return names;
}

function simplifyOptions(product) {
  const options = (product.options || []).map((opt) => ({
    name: opt.name || "",
    type: opt.type || "",
    required: !!opt.required,
    choices: (opt.choices || []).map((c) => ({
      text: c.text || "",
      priceModifier: Number(c.priceModifier || 0),
      priceModifierType: c.priceModifierType || "ABSOLUTE",
    })),
  }));
  const combinations = (product.combinations || []).map((c) => ({
    sku: c.sku || "",
    price: c.price != null ? Number(c.price) : null,
    options: c.options || c.combination || [],
    imageUrl: c.imageUrl || c.originalImageUrl || "",
  }));
  return { options, combinations };
}

async function loadRobots() {
  const url = STORE_URL + "/robots.txt";
  const text = await politeFetch(url, { cacheKey: "robots", accept: "text/plain" });
  const groups = parseRobots(typeof text === "string" ? text : String(text));
  if (!robotsAllows(groups, "/sitemap.xml")) {
    throw new Error("robots.txt disallows /sitemap.xml");
  }
  return groups;
}

async function loadPublicToken() {
  const data = await politeFetch(STOREFRONT_API + "/initial-data", {
    method: "POST",
    body: {},
    cacheKey: "initial-data",
    headers: { Origin: STORE_URL, Referer: STORE_URL + "/" },
  });
  const tokens = data?.storeProfile?.value?.integrations?.apps?.publicTokens || {};
  const token = tokens["ecwid-storefront"] || tokens["ecwid-startersite-app"] || "";
  if (!token || !String(token).startsWith("public_")) {
    throw new Error("Public storefront token was not available from initial-data.");
  }
  return token;
}

async function fetchAll(token, kind) {
  const items = [];
  let offset = 0;
  let total = Infinity;
  while (offset < total) {
    const url = REST_BASE + "/" + kind + "?token=" + encodeURIComponent(token)
      + "&limit=" + PAGE_SIZE + "&offset=" + offset
      + (kind === "products" ? "&enabled=true&cleanUrls=true&baseUrl=" + encodeURIComponent(STORE_URL) : "");
    const page = await politeFetch(url, { cacheKey: kind + ":" + offset });
    total = Number(page.total || 0);
    const batch = page.items || [];
    items.push(...batch);
    process.stdout.write("Fetched " + kind + " " + items.length + "/" + total + "\n");
    if (!batch.length) break;
    offset += batch.length;
  }
  return items;
}

function toCatalogItem(product, categoriesById) {
  const sku = String(product.sku || "").trim();
  const path = categoryPath(categoriesById, product.defaultCategoryId || (product.categoryIds || [])[0]);
  const category = path[0] || (product.categories && product.categories[0] && product.categories[0].name) || "Tools";
  const subcategory = path.length > 1 ? path[path.length - 1] : "";
  const { options, combinations } = simplifyOptions(product);
  const price = Number(product.defaultDisplayedPrice ?? product.price ?? 0) || 0;
  return {
    cornwell_sku: sku || ("ECWID-" + product.id),
    name: String(product.name || sku).trim(),
    category,
    subcategory,
    description: stripHtml(product.description || product.seoDescription || ""),
    suggested_retail_price: price,
    image_url: product.imageUrl || product.originalImageUrl || product.thumbnailUrl || "",
    product_url: product.url || "",
    options,
    combinations,
    brand: "Cornwell",
    ecwid_product_id: product.id,
    in_stock: product.inStock !== false,
  };
}

async function main() {
  mkdirSync(join(ROOT, "data"), { recursive: true });
  mkdirSync(CACHE_DIR, { recursive: true });
  const started = new Date().toISOString();
  const robots = await loadRobots();
  if (!robotsAllows(robots, "/")) throw new Error("robots.txt disallows catalog pages");

  const sitemap = await politeFetch(STORE_URL + "/sitemap.xml", {
    cacheKey: "sitemap",
    accept: "application/xml, text/xml, */*",
  });
  const sitemapText = typeof sitemap === "string" ? sitemap : JSON.stringify(sitemap);
  const sitemapProductCount = (sitemapText.match(/-p[0-9]+/g) || []).length;

  const token = await loadPublicToken();
  const categories = await fetchAll(token, "categories");
  const products = await fetchAll(token, "products");
  const categoriesById = new Map(categories.map((c) => [c.id, c]));
  const items = products.map((p) => toCatalogItem(p, categoriesById)).filter((p) => p.cornwell_sku);

  const missingPrice = items.filter((p) => !p.suggested_retail_price).length;
  const missingImage = items.filter((p) => !p.image_url).length;
  const missingSku = products.filter((p) => !String(p.sku || "").trim()).length;
  const withOptions = items.filter((p) => (p.options && p.options.length) || (p.combinations && p.combinations.length)).length;
  const importedAt = new Date().toISOString();
  const payload = {
    source: STORE_URL + "/",
    sourceName: "Cornwell Quality Tools Online Catalog (Ecwid store 53972175)",
    importedAt,
    startedAt: started,
    itemCount: items.length,
    sitemapProductCount,
    missing: {
      sku: missingSku,
      price: missingPrice,
      image: missingImage,
      wholesale: items.length,
      barcodes: items.length,
      note: "Wholesale cost and scannable barcodes are not published on the public storefront. Storefront UI currently hides prices, but the public storefront JSON still includes suggested retail.",
    },
    items,
  };
  writeFileSync(OUT_JSON, JSON.stringify(payload, null, 2));
  const csvLines = [CSV_HEADERS.join(",")];
  for (const item of items) {
    csvLines.push(CSV_HEADERS.map((h) => csvEscape(h === "options" ? JSON.stringify({ options: item.options, combinations: item.combinations }) : item[h])).join(","));
  }
  writeFileSync(OUT_CSV, csvLines.join("\n") + "\n");
  writeFileSync(join(ROOT, "data", "catalog-import-meta.json"), JSON.stringify({
    source: payload.source,
    sourceName: payload.sourceName,
    importedAt,
    itemCount: items.length,
    sitemapProductCount,
    missing: payload.missing,
    withOptions,
  }, null, 2));
  console.log("Imported " + items.length + " products from " + STORE_URL + "/");
  console.log("Wrote " + OUT_JSON);
  console.log("Wrote " + OUT_CSV);
  console.log("Missing price: " + missingPrice + "; missing image: " + missingImage + "; with options/variants: " + withOptions);
}

const isDirect = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirect) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

export { parseRobots, robotsAllows, stripHtml, toCatalogItem };
