import { describe, it, expect } from 'vitest';
import { coverCircles, distanceM, type Polygon } from '../src/geo.js';
import { zoneV1, zoneV2 } from './helpers.js';

const covered = (poly: Polygon) => {
  const circles = coverCircles(poly);
  const allVerticesCovered = poly.coordinates[0].every(([lng, lat]) => circles.some((c) => distanceM(lat, lng, c.lat, c.lng) <= c.radiusM));
  return { circles, allVerticesCovered };
};

describe('polygon → circle cover', () => {
  it('covers the demo zones with ≤6 circles of radius ≥2000 m', () => {
    for (const z of [zoneV1, zoneV2]) {
      const { circles, allVerticesCovered } = covered(z);
      expect(allVerticesCovered).toBe(true);
      expect(circles.length).toBeGreaterThan(0);
      expect(circles.length).toBeLessThanOrEqual(6);
      for (const c of circles) expect(c.radiusM).toBeGreaterThanOrEqual(2000);
    }
  });

  it('holds for random polygons of many sizes and shapes', () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 300; i++) {
      const n = 3 + Math.floor(rnd() * 9), cx = 145 + rnd(), cy = -37.5 + rnd(), size = 0.005 + rnd() * 0.4;
      const ring = Array.from({ length: n }, (_, k) => { const a = (k / n) * 2 * Math.PI, r = size * (0.3 + rnd()); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
      ring.push(ring[0]);
      const { circles, allVerticesCovered } = covered({ type: 'Polygon', coordinates: [ring] });
      expect(allVerticesCovered).toBe(true);
      expect(circles.length).toBeLessThanOrEqual(6);
      expect(Math.min(...circles.map((c) => c.radiusM))).toBeGreaterThanOrEqual(2000);
    }
  });
});
