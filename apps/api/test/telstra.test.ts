import { describe, expect, it } from 'vitest';
import { zonedToIso } from '../src/adapters/networkAvailability.js';
import { stateOf, suburbOf, postcodeOf } from '../src/geo.js';

describe('Network Availability timestamps', () => {
  it('converts Telstra zoned timestamps to UTC (incl. daylight saving)', () => {
    expect(zonedToIso('2026-11-26 09:57:35 Australia/Perth')).toBe('2026-11-26T01:57:35.000Z'); // AWST +8
    expect(zonedToIso('2026-11-30 12:00:00 Australia/Melbourne')).toBe('2026-11-30T01:00:00.000Z'); // AEDT +11
    expect(zonedToIso('2026-07-01 12:00:00 Australia/Melbourne')).toBe('2026-07-01T02:00:00.000Z'); // AEST +10
  });
  it('returns null for missing or malformed input', () => {
    expect(zonedToIso(null)).toBeNull();
    expect(zonedToIso('yesterday')).toBeNull();
    expect(zonedToIso('2026-11-26 09:57:35 Not/AZone')).toBeNull();
  });
});

describe('address parts for Network Availability queries', () => {
  it('extracts suburb, state and postcode', () => {
    const a = '9 Tea Tree Ln, Wattle Creek VIC 3777';
    expect([suburbOf(a), stateOf(a), postcodeOf(a)]).toEqual(['Wattle Creek', 'VIC', '3777']);
  });
});
