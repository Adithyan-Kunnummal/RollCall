-- People who opted in before the emergency
CREATE TABLE IF NOT EXISTS person (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  phone_e164 TEXT NOT NULL,
  home_address TEXT NOT NULL,
  home_lat REAL NOT NULL,
  home_lng REAL NOT NULL,
  lives_alone INTEGER NOT NULL DEFAULT 0,
  mobility_limited INTEGER NOT NULL DEFAULT 0,
  power_dependent INTEGER NOT NULL DEFAULT 0,
  cognitive_or_communication_need INTEGER NOT NULL DEFAULT 0,
  preferred_channel TEXT NOT NULL CHECK (preferred_channel IN ('SMS','CALL')),
  agreed_message_phrase TEXT NOT NULL,
  trusted_contact_name TEXT,
  trusted_contact_phone TEXT,
  consent_location_check INTEGER NOT NULL,
  consent_device_watch INTEGER NOT NULL DEFAULT 0,
  consent_recorded_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- IoT devices a person depends on (pendant, medical device) — Telstra IoT SIMs
CREATE TABLE IF NOT EXISTS device (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES person(id),
  kind TEXT NOT NULL CHECK (kind IN ('ALARM_PENDANT','MEDICAL_DEVICE','HOME_HUB')),
  iccid TEXT NOT NULL,
  msisdn TEXT NOT NULL,
  label TEXT NOT NULL,
  imei TEXT                             -- registered IMEI, compared against Control Center (IMEI_CHANGED)
);

CREATE TABLE IF NOT EXISTS event (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  hazard TEXT NOT NULL CHECK (hazard IN ('BUSHFIRE','FLOOD')),
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','CLOSED')),
  declared_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE TABLE IF NOT EXISTS zone_version (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES event(id),
  version INTEGER NOT NULL,
  geojson TEXT NOT NULL,
  lv_circles TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Results of network checks (NO coordinates of phones stored, ever)
CREATE TABLE IF NOT EXISTS verification (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  zone_version INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('TRUE','FALSE','PARTIAL','UNKNOWN','ERROR')),
  match_rate INTEGER,
  last_location_time TEXT,
  source TEXT NOT NULL CHECK (source IN ('SIMULATED','LIVE')),
  checked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS outage (
  id TEXT PRIMARY KEY,
  external_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('PLANNED','UNPLANNED')),
  technology TEXT,
  postcodes TEXT NOT NULL,
  suburbs TEXT NOT NULL,
  starts_at TEXT,
  est_restore_at TEXT,
  cause TEXT,
  source TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS device_event (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('LOST_CONNECTIVITY','RECONNECTED','IMEI_CHANGED')),
  reason_code TEXT,
  event_time TEXT NOT NULL,
  source TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS outreach (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('SMS','CALL','TRUSTED_CONTACT_SMS')),
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED','SENT','DELIVERED','FAILED')),
  attempt INTEGER NOT NULL,
  sent_at TEXT
);

CREATE TABLE IF NOT EXISTS reply (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  raw TEXT NOT NULL,
  parsed TEXT NOT NULL CHECK (parsed IN ('SAFE_LEFT','SAFE_STAYING','HELP','UNCLEAR')),
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS decision (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('ASSIGN_TEAM','MARK_CLEARED','ESCALATE_000','NOTE')),
  team TEXT,
  note TEXT,
  by_user TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  person_id TEXT,
  event_id TEXT,
  detail TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_verification_event ON verification(event_id, person_id, checked_at);
CREATE INDEX IF NOT EXISTS ix_outreach_event ON outreach(event_id, person_id);
CREATE INDEX IF NOT EXISTS ix_reply_event ON reply(event_id, person_id);
CREATE INDEX IF NOT EXISTS ix_audit_person ON audit_log(person_id, action);
