import { compactCode } from "./util.js";
import { normalizeProduct } from "./catalog.js";

const CUSTOM_FIELDS = [
  "scan_barcode",
  "alt_barcodes",
  "wholesale_price",
  "qty_on_hand",
  "truck_qty",
  "storage_qty",
  "hold_qty",
  "location",
  "destination",
  "notes",
];

export function importedToProduct(item, index) {
  return normalizeProduct({
    cornwell_sku: item.cornwell_sku || item.sku,
    name: item.name,
    category: item.subcategory || item.category || "Tools",
    brand: item.brand || "Cornwell",
    suggested_retail_price: item.suggested_retail_price || item.price || 0,
    description: item.description || "",
    image_url: item.image_url || "",
    product_url: item.product_url || "",
    options: item.options || [],
    combinations: item.combinations || [],
    wholesale_price: 0,
    qty_on_hand: 0,
    truck_qty: 0,
    storage_qty: 0,
    hold_qty: 0,
  }, index);
}

export function mergeImportedCatalog(existing, importedItems) {
  const current = Array.isArray(existing) ? existing.slice() : [];
  const bySku = new Map(current.map((p, i) => [compactCode(p.cornwell_sku), i]));
  const seen = new Set();
  for (let i = 0; i < (importedItems || []).length; i++) {
    const incoming = importedToProduct(importedItems[i], i);
    if (!incoming) continue;
    const key = compactCode(incoming.cornwell_sku);
    seen.add(key);
    if (bySku.has(key)) {
      const prev = current[bySku.get(key)];
      const next = {
        ...prev,
        name: incoming.name || prev.name,
        category: incoming.category || prev.category,
        brand: incoming.brand || prev.brand,
        description: incoming.description || prev.description || "",
        image_url: incoming.image_url || prev.image_url || "",
        product_url: incoming.product_url || prev.product_url || "",
        options: incoming.options || prev.options || [],
        combinations: incoming.combinations || prev.combinations || [],
        suggested_retail_price: incoming.suggested_retail_price || prev.suggested_retail_price,
      };
      for (const field of CUSTOM_FIELDS) next[field] = prev[field];
      current[bySku.get(key)] = next;
    } else {
      current.push(incoming);
      bySku.set(key, current.length - 1);
    }
  }
  return current;
}

export function catalogImportLabel(meta) {
  if (!meta || !meta.importedAt) return "";
  const when = String(meta.importedAt).replace("T", " ").replace(/\.\d+Z$/, " UTC");
  return (meta.sourceName || meta.source || "Imported catalog") + " · " + when;
}
