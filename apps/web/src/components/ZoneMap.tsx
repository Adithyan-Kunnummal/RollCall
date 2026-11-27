import { MapContainer, TileLayer, Polygon as LPolygon, CircleMarker, Circle as LCircle, Tooltip, Polyline, useMapEvents } from 'react-leaflet';
import type { EventView, ListRow, Polygon, Town } from '../types';
import { tierMarker, statusLabel } from './ui';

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
  const active = event?.status === 'ACTIVE';
  return (
    <MapContainer center={[town.centre.lat, town.centre.lng + 0.02]} zoom={12} className="h-full w-full" scrollWheelZoom aria-label="Map of warning zone and registered home addresses">
      <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <ClickCapture onClick={onMapClick} />
      {town.postcodes.map((p) => {
        const down = outagePostcodes.has(p.postcode);
        return (
          <LPolygon key={p.postcode + down} positions={ring(p.polygon)}
            pathOptions={down ? { color: '#000', weight: 1.5, fillColor: '#262626', fillOpacity: 0.28, dashArray: '2 4' } : { color: '#737373', weight: 1, fillOpacity: 0, dashArray: '1 5' }}>
            <Tooltip sticky>{p.suburb} {p.postcode}{down ? ': network outage' : ''}</Tooltip>
          </LPolygon>
        );
      })}
      {event?.previousZone && <LPolygon positions={ring(event.previousZone.polygon)} pathOptions={{ color: '#525252', weight: 1.5, dashArray: '6 5', fillOpacity: 0 }}><Tooltip sticky>Zone v{event.previousZone.version} (before expansion)</Tooltip></LPolygon>}
      {event?.zone && (
        <LPolygon key={`z${event.zone.version}`} positions={ring(event.zone.polygon)} pathOptions={{ color: active ? '#000' : '#737373', weight: 3, fillColor: '#000', fillOpacity: active ? 0.07 : 0.02 }}>
          <Tooltip sticky>Warning zone v{event.zone.version}</Tooltip>
        </LPolygon>
      )}
      {showCircles && event?.zone?.circles.map((c, i) => <LCircle key={i} center={[c.lat, c.lng]} radius={c.radiusM} pathOptions={{ color: '#525252', weight: 1, fillOpacity: 0, dashArray: '3 5' }} />)}
      {draft && draft.length > 0 && <Polyline positions={[...draft, ...(draft.length > 2 ? [draft[0]] : [])]} pathOptions={{ color: '#000', weight: 2.5, dashArray: '6 4' }} />}
      {draft?.map((p, i) => <CircleMarker key={`d${i}`} center={p} radius={4} pathOptions={{ color: '#000', fillColor: '#fff', fillOpacity: 1, weight: 2 }} />)}
      {rows.map((r) => {
        const m = tierMarker[r.tier];
        const sel = selectedId === r.personId;
        return (
          <CircleMarker key={r.personId + r.tier + sel} center={[r.home.lat, r.home.lng]} radius={sel ? m.radius + 3 : m.radius}
            pathOptions={{ color: sel ? '#000' : m.stroke, weight: sel ? 3 : 1.5, fillColor: m.fill, fillOpacity: 1, dashArray: m.dash }}
            eventHandlers={{ click: () => onSelect?.(r.personId) }}>
            <Tooltip>
              <div className="text-xs"><div className="font-bold">{r.name}</div><div>{r.address}</div><div>{r.tier}: {statusLabel[r.status]}</div><div className="text-steel">Registered home address</div></div>
            </Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
