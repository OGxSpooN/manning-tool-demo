import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { geocodeAddress } from "../_shared/geocode.ts";
import { zonesContain } from "../_shared/geo.ts";
import { loadDealerBundle, sbFetch } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  if (req.method !== "POST") return jsonResponse({ error: "POST required" }, 405);
  try {
    const body = await req.json();
    const dealerId = String(body.dealerId || "manning");
    const bundle = await loadDealerBundle(dealerId);
    if (!bundle) return jsonResponse({ error: "Dealer not found" }, 404);
    const geo = await geocodeAddress(body.address);
    if (!zonesContain(bundle.zones, geo.lng, geo.lat)) {
      return jsonResponse({
        error: "Address is outside this dealer's territory.",
        allowed: false,
        matchedAddress: geo.matchedAddress,
      }, 403);
    }
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return jsonResponse({ error: "Add at least one catalog item." }, 400);
    const order = {
      id: "ord-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      dealer_id: dealerId,
      status: "pending",
      shop_name: String(body.shopName || "").trim() || "Shop",
      contact_name: String(body.contactName || "").trim(),
      phone: String(body.phone || "").trim(),
      email: String(body.email || "").trim(),
      address: String(body.address || "").trim(),
      matched_address: geo.matchedAddress,
      lat: geo.lat,
      lng: geo.lng,
      notes: String(body.notes || "").trim(),
      items: items.map((item: { sku?: string; name?: string; qty?: number; price?: number }) => ({
        sku: String(item.sku || "").trim(),
        name: String(item.name || "").trim(),
        qty: Math.max(1, Number(item.qty) || 1),
        price: Number(item.price) || 0,
      })),
    };
    const inserted = await sbFetch("/rest/v1/order_requests", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(order),
    });
    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    return jsonResponse({
      order: {
        id: row.id,
        dealerId: row.dealer_id,
        status: row.status,
        createdAt: row.created_at,
        shopName: row.shop_name,
        contactName: row.contact_name,
        phone: row.phone,
        email: row.email,
        address: row.address,
        matchedAddress: row.matched_address,
        lat: row.lat,
        lng: row.lng,
        notes: row.notes,
        items: row.items,
      },
    }, 201);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Order failed" }, 400);
  }
});
