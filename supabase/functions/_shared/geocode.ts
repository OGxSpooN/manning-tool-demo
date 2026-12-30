const CENSUS = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "ManningToolCompany/1.0 (https://ogxspoon.github.io/manning-tool-demo/; dealer zone address check)";

let lastNominatimAt = 0;

export type GeocodeHit = {
  lat: number;
  lng: number;
  matchedAddress: string;
  source: "census" | "nominatim";
};

async function censusGeocode(address: string): Promise<GeocodeHit | null> {
  const url = CENSUS + "?address=" + encodeURIComponent(address)
    + "&benchmark=Public_AR_Current&format=json";
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error("Census geocoder HTTP " + res.status);
  const data = await res.json();
  const match = data?.result?.addressMatches?.[0];
  if (!match?.coordinates) return null;
  return {
    lat: Number(match.coordinates.y),
    lng: Number(match.coordinates.x),
    matchedAddress: match.matchedAddress || address,
    source: "census",
  };
}

async function nominatimGeocode(address: string): Promise<GeocodeHit | null> {
  const wait = 1100 - (Date.now() - lastNominatimAt);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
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

export async function geocodeAddress(address: string): Promise<GeocodeHit> {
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
