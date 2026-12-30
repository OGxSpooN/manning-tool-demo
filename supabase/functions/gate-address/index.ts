import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { geocodeAddress } from "../_shared/geocode.ts";
import { zonesContain } from "../_shared/geo.ts";
import { loadDealerBundle } from "../_shared/supabase.ts";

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
    const inside = zonesContain(bundle.zones, geo.lng, geo.lat);
    if (!inside) {
      return jsonResponse({
        allowed: false,
        matchedAddress: geo.matchedAddress,
        message: bundle.dealer.show_contact
          ? "That shop address is outside this dealer's territory."
          : "We'll connect you with your local dealer.",
        contact: bundle.dealer.show_contact
          ? {
            name: bundle.dealer.contact_name || bundle.dealer.name,
            phone: bundle.dealer.contact_phone || "",
            email: bundle.dealer.contact_email || "",
          }
          : null,
      });
    }
    return jsonResponse({
      allowed: true,
      matchedAddress: geo.matchedAddress,
      lat: geo.lat,
      lng: geo.lng,
      source: geo.source,
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Gate failed" }, 400);
  }
});
