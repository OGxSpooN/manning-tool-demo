const CENSUS = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "ManningToolCompany/1.0 (dealer zone address check; Third Hand Consulting)";

let lastNominatimAt = 0;

async function censusGeocode(address) {
  const url = CENSUS + "?address=" + encodeURIComponent(address)
    + "&benchmark=Public_AR_Current&format=json";
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error("Census geocoder HTTP " + res.status);
  const data = await res.json();
  const match = data && data.result && data.result.addressMatches && data.result.addressMatches[0];
  if (!match || !match.coordinates) return null;
  return {
    lat: Number(match.coordinates.y),
    lng: Number(match.coordinates.x),
    matchedAddress: match.matchedAddress || address,
    source: "census",
  };
}

async function nominatimGeocode(address) {
  const wait = 1100 - (Date.now() - lastNominatimAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatimAt = Date.now();
  const url = NOMINATIM + "?format=jsonv2&limit=1&countrycodes=us&q=" + encodeURIComponent(address);
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
  });
  if (!res.ok) throw new Error("Nominatim HTTP " + res.status);
  const data = await res.json();
  const hit = Array.isArray(data) ? data[0] : null;
  if (!hit) return null;
  return {
    lat: Number(hit.lat),
    lng: Number(hit.lon),
    matchedAddress: hit.display_name || address,
    source: "nominatim",
  };
}

export async function geocodeAddress(address) {
  const q = String(address || "").trim();
  if (q.length < 8) throw new Error("Enter a full shop street address.");
  try {
    const census = await censusGeocode(q);
    if (census && Number.isFinite(census.lat) && Number.isFinite(census.lng)) return census;
  } catch {
    // Fall through to Nominatim when Census is unavailable or finds no match.
  }
  const osm = await nominatimGeocode(q);
  if (osm && Number.isFinite(osm.lat) && Number.isFinite(osm.lng)) return osm;
  throw new Error("Could not locate that address. Check the street, city, and ZIP.");
}
