// Generates the synthetic demo data in data/seed/. Deterministic: same output every run.
// All people, addresses and phone numbers are fictional (0400 000 xxx range).
import { writeFileSync, mkdirSync } from 'node:fs';

let s = 20261130;
const rand = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + rand() * (b - a);
const r5 = (x) => Math.round(x * 1e5) / 1e5;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const rect = (w, e, sLat, nLat) => [[[w, nLat], [e, nLat], [e, sLat], [w, sLat], [w, nLat]]];

const town = {
  name: 'Wattle Creek',
  state: 'VIC',
  note: 'Fictional town for demo purposes. All data is synthetic.',
  centre: { lat: -37.4, lng: 145.1 },
  postcodes: [
    { postcode: '3778', suburb: 'Bellbird Flat', polygon: { type: 'Polygon', coordinates: rect(145.035, 145.08, -37.445, -37.355) } },
    { postcode: '3777', suburb: 'Wattle Creek', polygon: { type: 'Polygon', coordinates: rect(145.08, 145.13, -37.445, -37.355) } },
    { postcode: '3779', suburb: 'Kurrajong Hill', polygon: { type: 'Polygon', coordinates: rect(145.13, 145.195, -37.445, -37.355) } },
  ],
  zonePresets: {
    'wattle-creek-v1': { label: 'Wattle Creek & Bellbird Flat (initial)', polygon: { type: 'Polygon', coordinates: [[[145.045, -37.365], [145.095, -37.358], [145.128, -37.375], [145.126, -37.428], [145.09, -37.442], [145.05, -37.432], [145.045, -37.365]]] } },
    'wattle-creek-v2-east': { label: 'Expanded east to Kurrajong Hill', polygon: { type: 'Polygon', coordinates: [[[145.045, -37.365], [145.095, -37.358], [145.15, -37.362], [145.182, -37.385], [145.18, -37.425], [145.14, -37.438], [145.09, -37.442], [145.05, -37.432], [145.045, -37.365]]] } },
  },
};

const names = ['Margaret K.', 'Bill T.', 'Joan P.', 'Arthur W.', 'Dorothy M.', 'Ken L.', 'Beryl H.', 'Graham S.', 'Shirley D.', 'Ron B.',
  'Pat O.', 'Nola F.', 'Des R.', 'Irene C.', 'Barry G.', 'Lorraine V.', 'Trevor N.', 'Elaine J.', 'Keith A.', 'Gwen E.',
  'Mavis Q.', 'Len Y.', 'Faye U.', 'Neville I.', 'Coral Z.', 'Merv X.', 'Judith K.', 'Alan P.', 'Rhonda T.', 'Colin W.',
  'Thelma S.', 'Wal D.', 'Noreen B.', 'Stan M.', 'Val H.', 'Doug L.', 'Edna G.', 'Bruce F.', 'Hazel R.', 'Reg C.'];
const streets = ['Banksia Rd', 'Wattle Ln', 'Ironbark Ct', 'Grevillea St', 'Lyrebird Way', 'Messmate Rd', 'Bottlebrush Ave', 'Kookaburra Cres', 'Tea Tree Ln', 'Stringybark Rd', 'Correa Ct', 'Blackwood Dr'];
const codeWords = ['blue wren', 'gum leaf', 'red robin', 'river stone', 'silver fern', 'paper bark', 'honey eater', 'wombat hole', 'old bridge', 'magpie song', 'tin roof', 'rose garden', 'black kettle', 'lemon tree'];
const contactNames = ['Sue (daughter)', 'Mark (son)', 'Linda (neighbour)', 'Paul (nephew)', 'Jenny (friend)', 'Tony (son-in-law)', 'Kath (sister)'];
const elsewhere = [
  { place: 'Melbourne CBD', lat: -37.8136, lng: 144.9631 },
  { place: 'Lilydale', lat: -37.7569, lng: 145.3499 },
  { place: 'Box Hill', lat: -37.8189, lng: 145.125 },
  { place: 'Healesville', lat: -37.6536, lng: 145.5146 },
  { place: 'Yea', lat: -37.2111, lng: 145.4278 },
  { place: 'Whittlesea', lat: -37.5139, lng: 145.1187 },
];

// Layout: index 0 Margaret (3777, home); 1-8 in 3778 (1-6 home); 9-34 in 3777 (9-22 home); 35-39 in 3779 east (home).
const postcodeFor = (i) => (i >= 1 && i <= 8 ? '3778' : i >= 35 ? '3779' : '3777');
const atHome = (i) => i === 0 || (i >= 1 && i <= 6) || (i >= 9 && i <= 22) || i >= 35;
const homeBox = { '3778': [145.052, 145.077, -37.425, -37.372], '3777': [145.084, 145.12, -37.43, -37.372], '3779': [145.152, 145.172, -37.415, -37.385] };

const ids = [...Array(40).keys()];
const pow = new Set([0, ...shuffle(ids.filter((i) => i)).slice(0, 9)]);
const alone = new Set([0, ...shuffle(ids.filter((i) => i)).slice(0, 11)]);
const mob = new Set([0, ...shuffle(ids.filter((i) => i)).slice(0, 7)]);
const cog = new Set(shuffle(ids.filter((i) => i)).slice(0, 5));
pow.add(36); // one east resident is power-dependent so the zone expansion matters

const people = [];
const world = { phones: {}, devices: {} };
for (const i of ids) {
  const pc = postcodeFor(i);
  const [w, e, sLat, nLat] = homeBox[pc];
  const homeLat = r5(between(sLat, nLat));
  const homeLng = r5(between(w, e));
  const suburb = town.postcodes.find((p) => p.postcode === pc).suburb;
  const phone = `+614000000${String(i + 1).padStart(2, '0')}`;
  const hasContact = rand() < 0.75;
  people.push({
    id: `p-${String(i + 1).padStart(3, '0')}`,
    display_name: names[i],
    phone_e164: phone,
    home_address: `${Math.floor(between(1, 180))} ${pick(streets)}, ${suburb} VIC ${pc}`,
    home_lat: homeLat,
    home_lng: homeLng,
    lives_alone: alone.has(i) ? 1 : 0,
    mobility_limited: mob.has(i) ? 1 : 0,
    power_dependent: pow.has(i) ? 1 : 0,
    cognitive_or_communication_need: cog.has(i) ? 1 : 0,
    preferred_channel: rand() < 0.8 ? 'SMS' : 'CALL',
    agreed_message_phrase: codeWords[i % codeWords.length],
    trusted_contact_name: hasContact ? pick(contactNames) : null,
    trusted_contact_phone: hasContact ? `+614000001${String(i + 1).padStart(2, '0')}` : null,
    consent_location_check: 1,
    consent_device_watch: 0,
    consent_recorded_at: '2026-10-15T00:00:00Z',
  });
  if (atHome(i)) {
    world.phones[phone] = { lat: r5(homeLat + between(-0.0005, 0.0005)), lng: r5(homeLng + between(-0.0005, 0.0005)), place: 'home' };
  } else {
    const p = pick(elsewhere);
    world.phones[phone] = { lat: r5(p.lat + between(-0.01, 0.01)), lng: r5(p.lng + between(-0.01, 0.01)), place: p.place };
  }
}

// 8 devices: 4 medical (power-dependent owners), 4 pendants (live-alone owners)
const medicalOwners = [0, ...[...pow].filter((i) => i !== 0 && atHome(i)).slice(0, 3)];
const pendantOwners = [...alone].filter((i) => !medicalOwners.includes(i)).slice(0, 4);
const medicalLabels = ['Oxygen concentrator', 'CPAP machine', 'Home dialysis monitor', 'Oxygen concentrator'];
const devices = [];
[...medicalOwners.map((o, k) => [o, 'MEDICAL_DEVICE', medicalLabels[k]]), ...pendantOwners.map((o) => [o, 'ALARM_PENDANT', 'Personal alarm pendant'])].forEach(([owner, kind, label], k) => {
  const n = String(k + 1).padStart(2, '0');
  const iccid = `89610000000000001${n}`.padEnd(19, '0');
  const msisdn = `+614700001${n}`;
  const imei = `3500000000001${n}`.padEnd(15, '0');
  devices.push({ id: `d-${n}`, person_id: people[owner].id, kind, iccid, msisdn, imei, label });
  people[owner].consent_device_watch = 1;
  world.devices[iccid] = { msisdn, imei, online: true, ratePlan: 'IoT-Safety-1MB', communicationPlan: 'Telstra-LTE-M' };
});

const phoneOf = (i) => people[i].phone_e164;
const firstHome3777 = [10, 11, 12];
const scenario = {
  name: 'bushfire',
  title: 'Wattle Creek Bushfire – Watch and Act',
  hazard: 'BUSHFIRE',
  durationSimSeconds: 540,
  steps: [
    { at: 0, type: 'declare_event', zone: 'wattle-creek-v1', label: 'Warning declared – zone v1' },
    { at: 60, type: 'prompt', label: 'Network checks in – phones outside the zone drop to a lower tier (still visible)' },
    { at: 120, type: 'prompt', label: 'Open Resident Simulator and reply as residents (SAFE / LEFT / HELP)' },
    { at: 125, type: 'reply', auto: true, phone: phoneOf(9), raw: 'HELP can’t get the car out' },
    { at: 130, type: 'reply', auto: true, phone: phoneOf(1), raw: 'Safe, staying put' },
    { at: 135, type: 'reply', auto: true, phone: phoneOf(firstHome3777[0]), raw: 'OK here' },
    { at: 140, type: 'reply', auto: true, phone: phoneOf(firstHome3777[1]), raw: 'fine thanks' },
    { at: 145, type: 'reply', auto: true, phone: phoneOf(23), raw: 'LEFT yesterday, at my sister’s' },
    { at: 150, type: 'reply', auto: true, phone: phoneOf(24), raw: 'gone to Melbourne' },
    { at: 180, type: 'outage_start', outage: { id: 'OUT-2026-1130-001', type: 'UNPLANNED', technology: ['4G', '5G'], postcodes: ['3778'], suburbs: ['Bellbird Flat'], likelyCause: 'Power loss at site' }, label: 'Unplanned network outage in 3778' },
    { at: 240, type: 'device_offline', iccid: devices[0].iccid, reasonCode: 'NO_SIGNAL', label: `${people[0].display_name}’s oxygen concentrator goes offline` },
    { at: 300, type: 'expand_zone', zone: 'wattle-creek-v2-east', label: 'Fire jumps east – zone expanded (v2)' },
    { at: 360, type: 'prompt', label: 'Coordinator: assign Team A to the top 5 and Team B to the next 5' },
    { at: 480, type: 'outage_clear', outageId: 'OUT-2026-1130-001', label: 'Outage in 3778 cleared – outreach resumes' },
  ],
};

mkdirSync('data/seed', { recursive: true });
const out = (f, v) => writeFileSync(`data/seed/${f}`, JSON.stringify(v, null, 2) + '\n');
out('town.json', town);
out('people.json', people);
out('devices.json', devices);
out('world.json', world);
out('scenario-bushfire.json', scenario);
console.log(`people=${people.length} devices=${devices.length} power=${people.filter((p) => p.power_dependent).length} alone=${people.filter((p) => p.lives_alone).length} mobility=${people.filter((p) => p.mobility_limited).length}`);
