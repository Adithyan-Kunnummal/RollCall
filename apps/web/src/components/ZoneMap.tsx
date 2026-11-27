import { MapContainer, TileLayer, Polygon as LPolygon, CircleMarker, Circle as LCircle, Tooltip, Polyline, useMapEvents } from 'react-leaflet';
import type { EventView, ListRow, Polygon, Town } from '../types';
import { tierColor, statusLabel } from './ui';

const ring = (p: Polygon) => p.coordinates[0].map(([lng, lat]) => [lat, lng] as [number, number]);

function ClickCapture({ onClick }: { onClick?: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onClick?.(e.latlng.lat, e.latlng.lng) });
  return null;
}

/**
 * Draws the warning zone, outage areas and REGISTERED HOME ADDRESSES only.
 * RollCall never knows where a phone is, so there is nothing else to draw.
 */
export function ZoneMap({ town, event, rows, outagePostcodes, draft, onMapClick, onSelect, selectedId, showCircles }: {
  town: Town; event: EventView | null; rows: ListRow[]; outagePostcodes: Set<string>;
  draft?: [number, number][]; onMapClick?: (lat: number, lng: number) => void; onSelect?: (id: string) => void; selectedId?: string | null; showCircles?: boolean;
}) {
  return (
    <MapContainer center={[town.centre.lat, town.centre.lng + 0.02]} zoom={12} className="h-full w-full rounded-b-lg" scrollWheelZoom aria-label="Map of warning zone and registered home addresses">
      <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <ClickCapture onClick={onMapClick} />
      {town.postcodes.map((p) => (
        <LPolygon key={p.postcode + outagePostcodes.has(p.postcode)} positions={ring(p.polygon)}
          pathOptions={outagePostcodes.has(p.postcode) ? { color: '#6b21a8', weight: 2, fillColor: '#a855f7', fillOpacity: 0.22, dashArray: '6 4' } : { color: '#64748b', weight: 1, fillOpacity: 0, dashArray: '2 6' }}>
          <Tooltip sticky>{p.suburb} {p.postcode}{outagePostcodes.has(p.postcode) ? ' — NETWORK OUTAGE' : ''}</Tooltip>
        </LPolygon>
      ))}
      {event?.previousZone && <LPolygon positions={ring(event.previousZone.polygon)} pathOptions={{ color: '#7f1d1d', weight: 2, dashArray: '4 6', fillOpacity: 0 }}><Tooltip sticky>Zone v{event.previousZone.version} (previous)</Tooltip></LPolygon>}
      {event?.zone && (
        <LPolygon key={`z${event.zone.version}`} positions={ring(event.zone.polygon)} pathOptions={{ color: event.status === 'ACTIVE' ? '#dc2626' : '#64748b', weight: 3, fillColor: '#ef4444', fillOpacity: event.status === 'ACTIVE' ? 0.12 : 0.04 }}>
          <Tooltip sticky>Warning zone v{event.zone.version}</Tooltip>
        </LPolygon>
      )}
      {showCircles && event?.zone?.circles.map((c, i) => <LCircle key={i} center={[c.lat, c.lng]} radius={c.radiusM} pathOptions={{ color: '#1d4ed8', weight: 1, fillOpacity: 0.03, dashArray: '3 5' }} />)}
      {draft && draft.length > 0 && <Polyline positions={[...draft, ...(draft.length > 2 ? [draft[0]] : [])]} pathOptions={{ color: '#1d4ed8', weight: 3, dashArray: '6 4' }} />}
      {draft?.map((p, i) => <CircleMarker key={`d${i}`} center={p} radius={5} pathOptions={{ color: '#1d4ed8', fillOpacity: 1 }} />)}
      {rows.map((r) => (
        <CircleMarker key={r.personId + r.tier + (selectedId === r.personId)} center={[r.home.lat, r.home.lng]} radius={selectedId === r.personId ? 11 : r.tier === 'Act now' ? 9 : 7}
          pathOptions={{ color: selectedId === r.personId ? '#1d4ed8' : '#fff', weight: selectedId === r.personId ? 3 : 1.5, fillColor: tierColor[r.tier], fillOpacity: 0.95 }}
          eventHandlers={{ click: () => onSelect?.(r.personId) }}>
          <Tooltip>
            <div className="text-xs"><div className="font-bold">Home address (registered)</div><div>{r.name} — {r.address}</div><div>{r.tier} · {statusLabel[r.status]}</div></div>
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
