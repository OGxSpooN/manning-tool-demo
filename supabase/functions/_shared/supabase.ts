export function serviceClient() {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  return { url, key };
}

export async function sbFetch(path: string, init: RequestInit = {}) {
  const { url, key } = serviceClient();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", key);
  headers.set("Authorization", "Bearer " + key);
  if (!headers.has("Content-Type") && init.body) headers.set("Content-Type", "application/json");
  const res = await fetch(url + path, { ...init, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error((data && (data.message || data.error)) || ("Supabase HTTP " + res.status));
  }
  return data;
}

export async function loadDealerBundle(dealerId: string) {
  const dealers = await sbFetch("/rest/v1/dealers?id=eq." + encodeURIComponent(dealerId) + "&select=*");
  const dealer = Array.isArray(dealers) ? dealers[0] : null;
  if (!dealer || dealer.active === false) return null;
  const zones = await sbFetch(
    "/rest/v1/dealer_zones?dealer_id=eq." + encodeURIComponent(dealerId) + "&active=eq.true&select=id,name,geojson,active",
  );
  return { dealer, zones: Array.isArray(zones) ? zones : [] };
}
