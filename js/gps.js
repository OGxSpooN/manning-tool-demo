export const DEFAULT_MATCH_METERS = 150;

export function distMeters(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLng = (bLng - aLng) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function nearestShop(shops, lat, lng, maxMeters) {
  let best = null;
  let bestD = Infinity;
  for (const s of shops || []) {
    if (!s || (!s.lat && !s.lng)) continue;
    const d = distMeters(lat, lng, Number(s.lat), Number(s.lng));
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  const limit = maxMeters == null ? DEFAULT_MATCH_METERS : maxMeters;
  return {
    shop: best,
    distance: bestD,
    matched: !!(best && bestD <= limit),
  };
}

export function formatDistance(m) {
  if (!Number.isFinite(m)) return "";
  if (m < 1000) return Math.round(m) + " m";
  return (m / 1609.34).toFixed(1) + " mi";
}
