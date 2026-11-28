export interface Polygon { type: 'Polygon'; coordinates: number[][][] } // GeoJSON, [lng, lat]
export interface Circle { lat: number; lng: number; radiusM: number }

const R = 6371000, rad = Math.PI / 180;

export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number) {
  const dLat = (bLat - aLat) * rad, dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function pointInPolygon(lat: number, lng: number, poly: Polygon) {
  const ring = poly.coordinates[0];
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Approximate a polygon with ≤ maxCircles covering circles (radius ≥ minRadiusM) for CAMARA
 * Location Verification, which only accepts circles. Grid cover over the bounding box: take the
 * rows×cols grid with the fewest cells whose circumscribed radius ≤ targetRadiusM (fewer network
 * calls), else the smallest radius. Keep only cells touching the polygon. Each circle contains its
 * whole cell, so every vertex is covered.
 */
export function coverCircles(poly: Polygon, maxCircles = 6, minRadiusM = 2000, targetRadiusM = 4000): Circle[] {
  const ring = poly.coordinates[0];
  const lngs = ring.map((c) => c[0]), lats = ring.map((c) => c[1]);
  const [w, e, s, n] = [Math.min(...lngs), Math.max(...lngs), Math.min(...lats), Math.max(...lats)];
  const midLat = (s + n) / 2;
  const widthM = distanceM(midLat, w, midLat, e), heightM = distanceM(s, w, n, w);

  const grids: { rows: number; cols: number; radius: number }[] = [];
  for (let rows = 1; rows <= maxCircles; rows++)
    for (let cols = 1; rows * cols <= maxCircles; cols++)
      grids.push({ rows, cols, radius: Math.max(minRadiusM, (Math.hypot(widthM / cols, heightM / rows) / 2) * 1.02) });
  const fits = grids.filter((g) => g.radius <= targetRadiusM).sort((a, b) => a.rows * a.cols - b.rows * b.cols || a.radius - b.radius);
  const { rows, cols, radius } = fits[0] ?? grids.sort((a, b) => a.radius - b.radius)[0];

  const dLng = (e - w) / cols, dLat = (n - s) / rows;
  const kept: Circle[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const cw = w + c * dLng, cs = s + r * dLat;
    const samples = [[cs + dLat / 2, cw + dLng / 2], [cs, cw], [cs, cw + dLng], [cs + dLat, cw], [cs + dLat, cw + dLng], [cs + dLat / 2, cw], [cs + dLat / 2, cw + dLng], [cs, cw + dLng / 2], [cs + dLat, cw + dLng / 2]];
    const touches = samples.some(([la, lo]) => pointInPolygon(la, lo, poly)) || ring.some(([lo, la]) => lo >= cw && lo <= cw + dLng && la >= cs && la <= cs + dLat);
    if (touches) kept.push({ lat: round(cs + dLat / 2), lng: round(cw + dLng / 2), radiusM: Math.ceil(radius) });
  }
  return kept;
}

const round = (x: number) => Math.round(x * 1e6) / 1e6;

/** Metres from a point to the nearest circle edge (0 if inside any circle). */
export function distanceToCirclesM(lat: number, lng: number, circles: Circle[]) {
  return Math.max(0, Math.min(...circles.map((c) => distanceM(lat, lng, c.lat, c.lng) - c.radiusM)));
}

export const postcodeOf = (address: string) => address.match(/(\d{4})\s*$/)?.[1] ?? null;
export const stateOf = (address: string) => address.match(/\s([A-Z]{2,3})\s+\d{4}\s*$/)?.[1] ?? null;
export const suburbOf =(address: string) => address.match(/,\s*([^,]+?)\s+[A-Z]{2,3}\s+\d{4}\s*$/)?.[1] ?? null;
