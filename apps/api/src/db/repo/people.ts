import { db } from '../migrate.js';

export interface Person {
  id: string; display_name: string; phone_e164: string; home_address: string; home_lat: number; home_lng: number;
  lives_alone: number; mobility_limited: number; power_dependent: number; cognitive_or_communication_need: number;
  preferred_channel: 'SMS' | 'CALL'; agreed_message_phrase: string; trusted_contact_name: string | null; trusted_contact_phone: string | null;
  consent_location_check: number; consent_device_watch: number; consent_recorded_at: string; created_at: string;
}
export interface Device { id: string; person_id: string; kind: 'ALARM_PENDANT' | 'MEDICAL_DEVICE' | 'HOME_HUB'; iccid: string; msisdn: string; label: string; imei: string | null }

export const listPeople = () => db.prepare('SELECT * FROM person ORDER BY id').all() as Person[];
export const getPerson = (id: string) => db.prepare('SELECT * FROM person WHERE id = ?').get(id) as Person | undefined;
export const personByPhone = (phone: string) =>
  db.prepare('SELECT * FROM person WHERE phone_e164 = ? OR trusted_contact_phone = ? ORDER BY phone_e164 = ? DESC LIMIT 1').get(phone, phone, phone) as Person | undefined;

const personCols = ['id', 'display_name', 'phone_e164', 'home_address', 'home_lat', 'home_lng', 'lives_alone', 'mobility_limited', 'power_dependent', 'cognitive_or_communication_need', 'preferred_channel', 'agreed_message_phrase', 'trusted_contact_name', 'trusted_contact_phone', 'consent_location_check', 'consent_device_watch', 'consent_recorded_at', 'created_at'];
const insPerson = db.prepare(`INSERT INTO person (${personCols.join(',')}) VALUES (${personCols.map((c) => '@' + c).join(',')})`);
export const insertPerson = (p: Person) => insPerson.run(p);

export const listDevices = () => db.prepare('SELECT * FROM device ORDER BY id').all() as Device[];
export const devicesForPerson = (personId: string) => db.prepare('SELECT * FROM device WHERE person_id = ?').all(personId) as Device[];
export const deviceByMsisdn = (msisdn: string) => db.prepare('SELECT * FROM device WHERE msisdn = ?').get(msisdn) as Device | undefined;
const insDevice = db.prepare('INSERT INTO device (id, person_id, kind, iccid, msisdn, label, imei) VALUES (@id, @person_id, @kind, @iccid, @msisdn, @label, @imei)');
export const insertDevice = (d: Device) => insDevice.run(d);
