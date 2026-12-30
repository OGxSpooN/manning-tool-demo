import { compactCode, normalizeKey, parseIntSafe, parseNumber } from "./util.js";

export const CATALOG_HEADERS = [
  "cornwell_sku",
  "scan_barcode",
  "alt_barcodes",
  "name",
  "category",
  "brand",
  "wholesale_price",
  "suggested_retail_price",
  "qty_on_hand",
  "truck_qty",
  "storage_qty",
  "hold_qty",
  "location",
  "destination",
  "notes",
];

export const DEFAULT_LOCATIONS = [
  "Receiving/Box",
  "Shop Storage",
  "Truck Bay/Shelf",
  "Truck Shelf A1",
  "Truck Shelf A2",
  "Truck Drawer 1",
  "Storage Rack B1",
  "Hold Shelf",
];

export const DEFAULT_DESTINATIONS = ["Storage", "Truck", "Customer Hold"];

export function emptyProduct() {
  return {
    id: "",
    cornwell_sku: "",
    scan_barcode: "",
    alt_barcodes: "",
    name: "",
    category: "Tools",
    brand: "Cornwell",
    wholesale_price: 0,
    suggested_retail_price: 0,
    qty_on_hand: 0,
    truck_qty: 0,
    storage_qty: 0,
    hold_qty: 0,
    location: "Truck Bay/Shelf",
    destination: "Truck",
    notes: "",
  };
}

export function qtyOnHand(p) {
  if (p && Number.isFinite(Number(p.qty_on_hand)) && p.qty_on_hand !== "" && p.qty_on_hand != null) {
    const explicit = Number(p.qty_on_hand);
    const split = (Number(p.truck_qty) || 0) + (Number(p.storage_qty) || 0) + (Number(p.hold_qty) || 0);
    if (explicit > 0 || split === 0) return Math.max(0, explicit);
  }
  return Math.max(0, (Number(p.truck_qty) || 0) + (Number(p.storage_qty) || 0) + (Number(p.hold_qty) || 0));
}

export function syncQtyFields(p) {
  const truck = Math.max(0, parseIntSafe(p.truck_qty, 0));
  const storage = Math.max(0, parseIntSafe(p.storage_qty, 0));
  const hold = Math.max(0, parseIntSafe(p.hold_qty, 0));
  const split = truck + storage + hold;
  let qty = parseIntSafe(p.qty_on_hand, split);
  if (!Number.isFinite(qty) || qty < 0) qty = split;
  const dest = String(p.destination || p.location || "Truck").toLowerCase();
  if (qty !== split) {
    const next = { ...p, truck_qty: truck, storage_qty: storage, hold_qty: hold, qty_on_hand: qty };
    const delta = qty - split;
    if (dest.includes("storage")) next.storage_qty = Math.max(0, storage + delta);
    else if (dest.includes("hold") || dest.includes("customer")) next.hold_qty = Math.max(0, hold + delta);
    else next.truck_qty = Math.max(0, truck + delta);
    next.qty_on_hand = (Number(next.truck_qty) || 0) + (Number(next.storage_qty) || 0) + (Number(next.hold_qty) || 0);
    return next;
  }
  return { ...p, truck_qty: truck, storage_qty: storage, hold_qty: hold, qty_on_hand: split || qty };
}

export function normalizeProduct(raw, index) {
  const n = {};
  Object.keys(raw || {}).forEach((k) => {
    n[normalizeKey(k)] = raw[k];
  });
  const sku = String(n.cornwell_sku || n.sku || n.part_number || n.custom_sku || "").trim();
  const barcode = String(n.scan_barcode || n.barcode || n.upc || n.ean || n.scannable_sku || "").trim();
  const alt = String(n.alt_barcodes || n.alt_barcode || "").trim();
  const name = String(n.name || n.product_name || n.description || n.product_description || "").trim();
  if (!sku && !barcode && !name) return null;
  const wholesale = parseNumber(n.wholesale_price || n.wholesale_cost || n.wholesale || n.cost, 0);
  const retail = parseNumber(n.suggested_retail_price || n.list_price || n.msrp || n.retail_price || n.retail || n.list, 0);
  const truck = parseIntSafe(n.truck_qty, 0);
  const storage = parseIntSafe(n.storage_qty, 0);
  const hold = parseIntSafe(n.hold_qty, 0);
  const qty = parseIntSafe(n.qty_on_hand || n.qty || n.quantity || n.stock, truck + storage + hold);
  const location = String(n.location || n.current_location || "").trim();
  const destination = String(n.destination || n.headed_to || "").trim();
  const product = syncQtyFields({
    id: String(n.id || sku || barcode || ("item-" + (index || 0))),
    cornwell_sku: sku || ("SKU-" + ((index || 0) + 1)),
    scan_barcode: barcode,
    alt_barcodes: alt,
    name: name || sku || barcode,
    category: String(n.category || "Tools").trim() || "Tools",
    brand: String(n.brand || "Cornwell").trim() || "Cornwell",
    wholesale_price: wholesale,
    suggested_retail_price: retail,
    qty_on_hand: qty,
    truck_qty: truck,
    storage_qty: storage,
    hold_qty: hold,
    location: location || inferLocation(destination, truck, storage, hold),
    destination: destination || inferDestination(truck, storage, hold),
    notes: String(n.notes || "").trim(),
  });
  product.description = String(n.description || n.product_description || raw.description || "").trim();
  product.image_url = String(n.image_url || n.image || raw.image_url || "").trim();
  product.product_url = String(n.product_url || n.url || raw.product_url || "").trim();
  product.options = Array.isArray(raw.options) ? raw.options : (Array.isArray(n.options) ? n.options : []);
  product.combinations = Array.isArray(raw.combinations) ? raw.combinations : (Array.isArray(n.combinations) ? n.combinations : []);
  return product;
}

function inferDestination(truck, storage, hold) {
  if (hold > 0 && truck === 0 && storage === 0) return "Customer Hold";
  if (storage > 0 && truck === 0) return "Storage";
  return "Truck";
}

function inferLocation(destination, truck, storage, hold) {
  const d = String(destination || "").toLowerCase();
  if (d.includes("storage") || (storage > 0 && truck === 0)) return "Shop Storage";
  if (d.includes("hold") || hold > 0) return "Hold Shelf";
  if (d.includes("receiv") || d.includes("box")) return "Receiving/Box";
  return "Truck Bay/Shelf";
}

export function normalizeRows(rawRows) {
  const out = [];
  (rawRows || []).forEach((r, i) => {
    const p = normalizeProduct(r, i);
    if (p) out.push(p);
  });
  return out;
}

export function parseCsvText(text) {
  const rows = [];
  let cur = [];
  let field = "";
  let inQ = false;
  const s = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") {
      cur.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      cur.push(field);
      field = "";
      if (cur.some((c) => String(c).trim() !== "")) rows.push(cur);
      cur = [];
    } else field += ch;
  }
  cur.push(field);
  if (cur.some((c) => String(c).trim() !== "")) rows.push(cur);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => normalizeKey(h));
  const objs = [];
  for (let r = 1; r < rows.length; r++) {
    const o = {};
    for (let c = 0; c < headers.length; c++) o[headers[c]] = String(rows[r][c] || "").trim();
    objs.push(o);
  }
  return normalizeRows(objs);
}

export function productSearchBlob(p) {
  return [
    p.cornwell_sku,
    p.scan_barcode,
    p.alt_barcodes,
    p.name,
    p.category,
    p.brand,
    p.location,
    p.destination,
    p.notes,
    p.description,
    p.subcategory,
  ].join(" ").toLowerCase();
}

export function altBarcodeList(p) {
  return String(p.alt_barcodes || "").split(/[,\s;|]+/).map((s) => s.trim()).filter(Boolean);
}

export function findProduct(catalog, raw) {
  const q = compactCode(raw);
  if (!q) return null;
  for (let i = 0; i < catalog.length; i++) {
    const p = catalog[i];
    if (p.scan_barcode && compactCode(p.scan_barcode) === q) {
      return { product: p, index: i, via: "barcode", code: p.scan_barcode };
    }
    const alts = altBarcodeList(p);
    for (const alt of alts) {
      if (compactCode(alt) === q) return { product: p, index: i, via: "alt_barcode", code: alt };
    }
    if (p.cornwell_sku && compactCode(p.cornwell_sku) === q) {
      return { product: p, index: i, via: "sku", code: p.cornwell_sku };
    }
  }
  return null;
}

export function searchCatalog(catalog, query, limit) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return catalog.slice(0, limit || catalog.length);
  const hits = [];
  for (const p of catalog) {
    if (productSearchBlob(p).includes(q)) hits.push(p);
    if (limit && hits.length >= limit) break;
  }
  return hits;
}

export function applyPlacementMove(item, fromVal, destVal, locVal, qty) {
  const prev = {
    truck_qty: Number(item.truck_qty) || 0,
    storage_qty: Number(item.storage_qty) || 0,
    hold_qty: Number(item.hold_qty) || 0,
    qty_on_hand: qtyOnHand(item),
    destination: item.destination || "Truck",
    location: item.location || "",
  };
  const n = Math.max(1, parseIntSafe(qty, 1));
  const from = String(fromVal || "").toLowerCase();
  if (from.includes("storage")) item.storage_qty = Math.max(0, prev.storage_qty - n);
  else if (from.includes("truck")) item.truck_qty = Math.max(0, prev.truck_qty - n);
  else if (from.includes("hold")) item.hold_qty = Math.max(0, prev.hold_qty - n);

  const dest = String(destVal || "Truck");
  const dl = dest.toLowerCase();
  if (dl.includes("storage")) item.storage_qty = (Number(item.storage_qty) || 0) + n;
  else if (dl.includes("hold") || dl.includes("shop") || dl.includes("customer")) item.hold_qty = (Number(item.hold_qty) || 0) + n;
  else item.truck_qty = (Number(item.truck_qty) || 0) + n;

  item.destination = dest;
  if (locVal) item.location = locVal;
  item.qty_on_hand = (Number(item.truck_qty) || 0) + (Number(item.storage_qty) || 0) + (Number(item.hold_qty) || 0);
  return prev;
}

export function decrementSale(item, qty) {
  const n = Math.max(1, parseIntSafe(qty, 1));
  const prev = {
    truck_qty: Number(item.truck_qty) || 0,
    storage_qty: Number(item.storage_qty) || 0,
    hold_qty: Number(item.hold_qty) || 0,
    qty_on_hand: qtyOnHand(item),
  };
  let left = n;
  const take = (key) => {
    const have = Number(item[key]) || 0;
    const used = Math.min(have, left);
    item[key] = have - used;
    left -= used;
  };
  take("truck_qty");
  take("hold_qty");
  take("storage_qty");
  item.qty_on_hand = (Number(item.truck_qty) || 0) + (Number(item.storage_qty) || 0) + (Number(item.hold_qty) || 0);
  return prev;
}

export function restoreQty(item, prev) {
  if (!item || !prev) return;
  item.truck_qty = prev.truck_qty;
  item.storage_qty = prev.storage_qty;
  item.hold_qty = prev.hold_qty;
  item.qty_on_hand = prev.qty_on_hand;
  if (prev.destination != null) item.destination = prev.destination;
  if (prev.location != null) item.location = prev.location;
}

export function linkBarcode(item, code) {
  const c = String(code || "").trim();
  if (!c) return item;
  if (!item.scan_barcode) item.scan_barcode = c;
  else if (compactCode(item.scan_barcode) !== compactCode(c)) {
    const alts = altBarcodeList(item);
    if (!alts.some((a) => compactCode(a) === compactCode(c))) alts.push(c);
    item.alt_barcodes = alts.join(",");
  }
  return item;
}

export function catalogToRows(catalog) {
  return (catalog || []).map((p) => ({
    cornwell_sku: p.cornwell_sku,
    scan_barcode: p.scan_barcode,
    alt_barcodes: p.alt_barcodes,
    name: p.name,
    category: p.category,
    brand: p.brand,
    wholesale_price: Number(p.wholesale_price || 0).toFixed(2),
    suggested_retail_price: Number(p.suggested_retail_price || 0).toFixed(2),
    qty_on_hand: qtyOnHand(p),
    truck_qty: Number(p.truck_qty || 0),
    storage_qty: Number(p.storage_qty || 0),
    hold_qty: Number(p.hold_qty || 0),
    location: p.location || "",
    destination: p.destination || "Truck",
    notes: p.notes || "",
    description: p.description || "",
    image_url: p.image_url || "",
    product_url: p.product_url || "",
  }));
}

export function validateProduct(p) {
  const errors = [];
  if (!String(p.cornwell_sku || "").trim()) errors.push("Cornwell custom SKU is required.");
  if (!String(p.name || "").trim()) errors.push("Product name is required.");
  if (Number(p.wholesale_price) < 0) errors.push("Wholesale price cannot be negative.");
  if (Number(p.suggested_retail_price) < 0) errors.push("Suggested retail cannot be negative.");
  return errors;
}

export function upsertProduct(catalog, product) {
  const next = catalog.slice();
  const sku = compactCode(product.cornwell_sku);
  const idx = next.findIndex((p) => compactCode(p.cornwell_sku) === sku);
  const normalized = normalizeProduct(product, idx >= 0 ? idx : next.length);
  if (!normalized) return { catalog: next, index: -1 };
  if (idx >= 0) next[idx] = { ...next[idx], ...normalized, id: next[idx].id || normalized.id };
  else next.unshift(normalized);
  return { catalog: next, index: idx >= 0 ? idx : 0, product: idx >= 0 ? next[idx] : next[0] };
}
