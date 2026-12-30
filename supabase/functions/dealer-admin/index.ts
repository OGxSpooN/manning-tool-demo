import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { loadDealerBundle, sbFetch } from "../_shared/supabase.ts";

function adminToken(req: Request) {
  const header = req.headers.get("x-dealer-admin-token") || "";
  const auth = req.headers.get("authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  return header || bearer;
}

function requireAdmin(req: Request) {
  const expected = Deno.env.get("DEALER_ADMIN_TOKEN") || "";
  if (!expected) throw new Error("DEALER_ADMIN_TOKEN is not configured");
  if (adminToken(req) !== expected) {
    const err = new Error("Dealer admin token required");
    (err as Error & { status?: number }).status = 401;
    throw err;
  }
}

function mapOrder(row: Record<string, unknown>) {
  return {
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
    invoiceNumber: row.invoice_number,
  };
}

Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  try {
    requireAdmin(req);
    const body = req.method === "GET" ? {} : await req.json().catch(() => ({}));
    const action = String(body.action || new URL(req.url).searchParams.get("action") || "");
    const dealerId = String(body.dealerId || "manning");

    if (action === "getDealer") {
      const bundle = await loadDealerBundle(dealerId);
      if (!bundle) return jsonResponse({ error: "Dealer not found" }, 404);
      return jsonResponse({
        dealer: {
          id: bundle.dealer.id,
          name: bundle.dealer.name,
          showContact: !!bundle.dealer.show_contact,
          contactName: bundle.dealer.contact_name || "",
          contactPhone: bundle.dealer.contact_phone || "",
          contactEmail: bundle.dealer.contact_email || "",
          zones: bundle.zones.map((zone: { id: string; name: string; geojson: unknown }) => ({
            id: zone.id,
            name: zone.name,
            geojson: zone.geojson,
          })),
        },
      });
    }

    if (action === "saveDealer") {
      const dealer = body.dealer || {};
      await sbFetch("/rest/v1/dealers?id=eq." + encodeURIComponent(dealerId), {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          name: String(dealer.name || dealerId),
          show_contact: dealer.showContact !== false,
          contact_name: String(dealer.contactName || ""),
          contact_phone: String(dealer.contactPhone || ""),
          contact_email: String(dealer.contactEmail || ""),
          updated_at: new Date().toISOString(),
        }),
      });
      const existing = await sbFetch("/rest/v1/dealer_zones?dealer_id=eq." + encodeURIComponent(dealerId) + "&select=id");
      const keep = new Set((dealer.zones || []).map((zone: { id: string }) => zone.id));
      for (const row of existing || []) {
        if (!keep.has(row.id)) {
          await sbFetch("/rest/v1/dealer_zones?id=eq." + encodeURIComponent(row.id), { method: "DELETE" });
        }
      }
      for (const zone of dealer.zones || []) {
        await sbFetch("/rest/v1/dealer_zones?on_conflict=id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({
            id: zone.id,
            dealer_id: dealerId,
            name: zone.name || "Zone",
            active: true,
            geojson: zone.geojson,
            updated_at: new Date().toISOString(),
          }),
        });
      }
      const bundle = await loadDealerBundle(dealerId);
      return jsonResponse({
        dealer: {
          id: bundle?.dealer.id,
          name: bundle?.dealer.name,
          showContact: !!bundle?.dealer.show_contact,
          contactName: bundle?.dealer.contact_name || "",
          contactPhone: bundle?.dealer.contact_phone || "",
          contactEmail: bundle?.dealer.contact_email || "",
          zones: (bundle?.zones || []).map((zone: { id: string; name: string; geojson: unknown }) => ({
            id: zone.id,
            name: zone.name,
            geojson: zone.geojson,
          })),
        },
      });
    }

    if (action === "listOrders") {
      const rows = await sbFetch(
        "/rest/v1/order_requests?dealer_id=eq." + encodeURIComponent(dealerId) + "&select=*&order=created_at.desc",
      );
      return jsonResponse({ orders: (rows || []).map(mapOrder) });
    }

    if (action === "patchOrder") {
      const patch: Record<string, string> = {};
      if (body.status) patch.status = String(body.status);
      if (body.invoiceNumber) patch.invoice_number = String(body.invoiceNumber);
      const rows = await sbFetch("/rest/v1/order_requests?id=eq." + encodeURIComponent(body.orderId), {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(patch),
      });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) return jsonResponse({ error: "Order not found" }, 404);
      return jsonResponse({ order: mapOrder(row) });
    }

    return jsonResponse({ error: "Unknown action" }, 400);
  } catch (err) {
    const status = (err as Error & { status?: number }).status || 400;
    return jsonResponse({ error: err instanceof Error ? err.message : "Admin request failed" }, status);
  }
});
