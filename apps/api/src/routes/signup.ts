import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { iso } from '../clock.js';
import { db } from '../db/migrate.js';
import { insertPerson, insertDevice } from '../db/repo/people.js';
import { audit } from '../services/audit.js';
import { subscribeDevices } from '../services/deviceWatchService.js';

const AuMobile = z.string().regex(/^\+614\d{8}$/, 'Use an Australian mobile in +614XXXXXXXX format');

export const SignupBody = z
  .object({
    displayName: z.string().trim().min(2).max(80),
    phone: AuMobile,
    homeAddress: z.string().trim().min(8).max(200).regex(/\d{4}\s*$/, 'Address must end with a 4-digit postcode'),
    homeLat: z.number().min(-44).max(-10),
    homeLng: z.number().min(112).max(154),
    livesAlone: z.boolean().default(false),
    mobilityLimited: z.boolean().default(false),
    powerDependent: z.boolean().default(false),
    cognitiveOrCommunicationNeed: z.boolean().default(false),
    preferredChannel: z.enum(['SMS', 'CALL']),
    codeWord: z.string().trim().min(3).max(40),
    trustedContactName: z.string().trim().max(80).optional(),
    trustedContactPhone: AuMobile.optional(),
    consentLocationCheck: z.literal(true, { errorMap: () => ({ message: 'Consent to the yes/no zone check is required to join RollCall' }) }),
    consentDeviceWatch: z.boolean().default(false),
    device: z.object({ kind: z.enum(['ALARM_PENDANT', 'MEDICAL_DEVICE', 'HOME_HUB']), label: z.string().trim().min(2).max(60), iccid: z.string().regex(/^\d{18,20}$/), msisdn: AuMobile.or(z.string().regex(/^\+61\d{9}$/)) }).optional(),
  })
  .refine((b) => !b.device || b.consentDeviceWatch, { message: 'Tick the device-watch consent to register a device', path: ['consentDeviceWatch'] });

export default async function (app: FastifyInstance) {
  app.post('/api/signup', async (req, reply) => {
    const b = SignupBody.parse(req.body);
    const id = randomUUID();
    db.transaction(() => {
      insertPerson({
        id, display_name: b.displayName, phone_e164: b.phone, home_address: b.homeAddress, home_lat: b.homeLat, home_lng: b.homeLng,
        lives_alone: +b.livesAlone, mobility_limited: +b.mobilityLimited, power_dependent: +b.powerDependent, cognitive_or_communication_need: +b.cognitiveOrCommunicationNeed,
        preferred_channel: b.preferredChannel, agreed_message_phrase: b.codeWord, trusted_contact_name: b.trustedContactName ?? null, trusted_contact_phone: b.trustedContactPhone ?? null,
        consent_location_check: 1, consent_device_watch: +b.consentDeviceWatch, consent_recorded_at: iso(), created_at: iso(),
      });
      if (b.device) insertDevice({ id: randomUUID(), person_id: id, kind: b.device.kind, label: b.device.label, iccid: b.device.iccid, msisdn: b.device.msisdn, imei: null });
    })();
    audit('resident', 'SIGNUP', { personId: id, detail: { consentLocationCheck: true, consentDeviceWatch: b.consentDeviceWatch, device: !!b.device } });
    if (b.device) void subscribeDevices();
    return reply.code(201).send({ id });
  });
}
