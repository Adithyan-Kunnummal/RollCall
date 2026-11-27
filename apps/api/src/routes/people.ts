import type { FastifyInstance } from 'fastify';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../config.js';
import { requireUser } from '../auth.js';
import { listPeople, listDevices } from '../db/repo/people.js';
import { postcodeOf } from '../geo.js';

const town = JSON.parse(readFileSync(path.join(ROOT, 'data/seed/town.json'), 'utf8'));

export default async function (app: FastifyInstance) {
  // Reference geography (fictional town, postcode areas, zone presets). Public: no personal data.
  app.get('/api/town', async () => town);

  app.get('/api/people', { preHandler: requireUser }, async () => {
    const devices = listDevices();
    return listPeople().map((p) => ({
      id: p.id, name: p.display_name, phone: p.phone_e164, address: p.home_address, postcode: postcodeOf(p.home_address),
      home: { lat: p.home_lat, lng: p.home_lng },
      needs: { power_dependent: p.power_dependent, mobility_limited: p.mobility_limited, lives_alone: p.lives_alone, cognitive_or_communication_need: p.cognitive_or_communication_need },
      preferredChannel: p.preferred_channel, trustedContact: p.trusted_contact_name, trustedContactPhone: p.trusted_contact_phone,
      consentLocationCheck: !!p.consent_location_check, consentDeviceWatch: !!p.consent_device_watch,
      devices: devices.filter((d) => d.person_id === p.id).map((d) => ({ kind: d.kind, label: d.label })),
    }));
  });
}
