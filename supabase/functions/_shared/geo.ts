type Ring = number[][];
type Polygon = Ring[];

function pointInRing(lng: number, lat: number, ring: Ring) {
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

function pointInPolygon(lng: number, lat: number, polygon: Polygon) {
  if (!polygon || !polygon.length) return false;
  if (!pointInRing(lng, lat, polygon[0])) return false;
  for (let h = 1; h < polygon.length; h++) {
    if (pointInRing(lng, lat, polygon[h])) return false;
  }
  return true;
}

function geometryContains(geometry: { type?: string; coordinates?: unknown }, lng: number, lat: number) {
  if (!geometry) return false;
  if (geometry.type === "Polygon") return pointInPolygon(lng, lat, geometry.coordinates as Polygon);
  if (geometry.type === "MultiPolygon") {
    return ((geometry.coordinates as Polygon[]) || []).some((poly) => pointInPolygon(lng, lat, poly));
  }
  return false;
}

export function featureContains(feature: { type?: string; geometry?: unknown; coordinates?: unknown }, lng: number, lat: number) {
  if (!feature) return false;
  if (feature.type === "Feature") return geometryContains(feature.geometry as { type?: string; coordinates?: unknown }, lng, lat);
  return geometryContains(feature as { type?: string; coordinates?: unknown }, lng, lat);
}

export function zonesContain(zones: Array<{ geojson?: unknown }>, lng: number, lat: number) {
  return (zones || []).some((zone) => featureContains((zone.geojson || zone) as { type?: string }, lng, lat));
}
