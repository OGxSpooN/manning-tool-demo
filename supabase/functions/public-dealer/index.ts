import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { sbFetch } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  try {
    const url = new URL(req.url);
    const dealerId = url.searchParams.get("dealerId") || "manning";
    const rows = await sbFetch(
      "/rest/v1/public_ordering_zones?dealer_id=eq." + encodeURIComponent(dealerId) + "&select=*",
    );
    if (!Array.isArray(rows) || !rows.length) return jsonResponse({ error: "Dealer not found" }, 404);
    return jsonResponse({
      dealer: {
        id: rows[0].dealer_id,
        name: rows[0].dealer_name,
        zones: rows.map((row: { zone_id: string; zone_name: string; geojson: unknown }) => ({
          id: row.zone_id,
          name: row.zone_name,
          geojson: row.geojson,
        })),
      },
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Dealer lookup failed" }, 400);
  }
});
