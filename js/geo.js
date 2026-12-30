export function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i][0]);
    const yi = Number(ring[i][1]);
    const xj = Number(ring[j][0]);
    const yj = Number(ring[j][1]);
    const intersect = ((yi > lat) !== (yj > lat))
      && (lng < ((xj - xi) * (lat - yi)) / ((yj - yi) || Number.EPSILON) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(lng, lat, polygon) {
  if (!polygon || !polygon.length) return false;
  if (!pointInRing(lng, lat, polygon[0])) return false;
  for (let h = 1; h < polygon.length; h++) {
    if (pointInRing(lng, lat, polygon[h])) return false;
  }
  return true;
}

export function geometryContains(geometry, lng, lat) {
  if (!geometry) return false;
  if (geometry.type === "Polygon") return pointInPolygon(lng, lat, geometry.coordinates);
  if (geometry.type === "MultiPolygon") {
    return (geometry.coordinates || []).some((poly) => pointInPolygon(lng, lat, poly));
  }
  return false;
}

export function featureContains(feature, lng, lat) {
  if (!feature) return false;
  if (feature.type === "Feature") return geometryContains(feature.geometry, lng, lat);
  return geometryContains(feature, lng, lat);
}

export function zonesContain(zones, lng, lat) {
  return (zones || []).some((zone) => featureContains(zone.geojson || zone, lng, lat));
}

export function closeRing(coords) {
  const ring = (coords || []).map((pt) => [Number(pt[0]), Number(pt[1])]);
  if (ring.length < 3) return ring;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
  return ring;
}

export const SAMPLE_KLAMATH_ZONE = {
  type: "Feature",
  properties: { name: "Klamath Basin" },
  geometry: {
    type: "Polygon",
    coordinates: [[
      [-122.05, 42.05],
      [-121.50, 42.05],
      [-121.50, 42.42],
      [-122.05, 42.42],
      [-122.05, 42.05],
    ]],
  },
};
