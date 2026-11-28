# RollCall: project context

Handover notes for anyone (human or AI agent) picking up this repo. Covers what has been built, why things are the way they are, and what is still open. The source of truth for requirements is `ROLLCALL_SPEC.md`; `README.md` covers running the app.

## What it is

RollCall is a Telstra IoT Fest 2026 hackathon entry. During a declared emergency (demo: Wattle Creek bushfire), it ranks opted-in vulnerable residents by how likely they are still in danger, so coordinators send door-knock teams to the right homes first.

Signals used:

- yes/no Location Verification per phone (CAMARA)
- network outages by postcode
- loss-of-connectivity webhooks from pendants and medical devices
- Cisco Control Center device evidence
- replies to SMS outreach

Principles that must not be broken:

- **Yes/no checks, never maps.** No phone coordinates are stored or shown, only the verification result and its time.
- **A phone is not a person.** "Phone left the zone" never marks anyone safe; only a coordinator decision clears someone.
- **Checks only during an ACTIVE event, and only for people who consented.**
- **Explainable.** Every status and every score has a plain-English reason.
- **Mock vs live is always visible** as a badge on every data source.
- **Synthetic data only.** Never real people, addresses or phone numbers.
- **Retention.** Check results, messages and replies are purged 7 days after an event closes.

## Repo layout

pnpm TypeScript monorepo (`pnpm-workspace.yaml`: `apps/*`; `allowBuilds` for better-sqlite3 and esbuild, needed by pnpm 10+).

| Path | What | Port |
|---|---|---|
| `apps/mocks` | Mock Telstra/Cisco network server (Fastify) | 4100 |
| `apps/api` | RollCall API: Fastify 5, Zod, better-sqlite3, SSE | 4000 |
| `apps/web` | React 19 + Vite 6 + Tailwind v4 + react-leaflet + TanStack Query + react-router 7 | 5173 (proxies `/api`) |
| `e2e` | Playwright demo test (1920×1080) | — |
| `scripts` | `generate-seed.mjs`, `demo-reset.mjs` | — |
| `data/seed` | Generated synthetic town, people, devices, world, scenario | — |

Root scripts: `dev` (all three apps via concurrently), `seed`, `seed:generate`, `test`, `e2e`, `demo:reset`, `typecheck`.

Config: `.env.example` lists every variable. A local `.env` (gitignored) is copied from it. Every external adapter is in mock mode by default. Going live is a base URL plus credentials change, not a code change.

Login: demo password `rollcall`. The API issues a signed name token, sent as a Bearer header, or as `?token=` for EventSource.

## Synthetic data (`scripts/generate-seed.mjs`)

The generator is deterministic: mulberry32 PRNG, seed `20261130`.

**Postcodes:**

- 3778 Bellbird Flat
- 3777 Wattle Creek
- 3779 Kurrajong Hill (east)

**Zone presets:**

- `wattle-creek-v1`
- `wattle-creek-v2-east`, the expansion that adds the east area

**People (40):**

- 26 at home, 14 elsewhere.
- Needs: power-dependent 11, lives alone 12, mobility-limited 8.
- Index 0 is **Margaret K.** (3777, at home, power-dependent, lives alone, mobility-limited, oxygen concentrator). She is the demo's hero case.

**Devices (8):** 4 medical devices and 4 pendants.

**Bushfire scenario timeline (sim seconds):**

- 0: declare zone v1
- 60 and 120: presenter prompts
- 125–150: auto replies (HELP, SAFE ×3, LEFT ×2)
- 180: outage in 3778
- 240: Margaret's device goes offline
- 300: zone expands to v2
- 360: prompt to assign teams
- 480: outage clears
- 540: scenario ends

## Mock server (`apps/mocks`)

Holds the world state: phones, devices, outages and subscriptions. It shares the sim clock with the API via `/_control/clock`.

**Location Verification behaviour:**

- 150–600 ms latency; 1% of calls return 503.
- UNKNOWN when the phone is in an outage area, plus 5% at random.
- PARTIAL within 400 m of the zone edge (matchRate 40–80).

**Other APIs:**

- Network Availability.
- Loss of Connectivity: subscriptions, with webhooks signed HMAC-SHA256 in `X-RollCall-Signature`.
- Control Center: requires Basic auth.
- Device Reachability.

**`/_control` endpoints:** state, reset, clock, outages, `devices/:iccid/offline|online`, phone moves.

## API (`apps/api`)

**Simulated clock** (`clock.ts`). Scenario speed is 1/2/10/30×. In DEMO_MODE these cadences run in sim time:

- recheck every 30 s
- no-response after 60 s
- outreach retry after 20 s
- outage poll every 5 s

**Geo** (`geo.ts`):

- Zone polygon to a cover of up to 6 circles, each with radius ≥2000 m. Prefers the fewest cells with radius ≤4000 m.
- Per-circle results are combined:
  1. Any TRUE gives TRUE.
  2. Otherwise any PARTIAL gives PARTIAL (highest matchRate).
  3. All FALSE gives FALSE; all ERROR gives ERROR.
  4. Anything else gives UNKNOWN.

**Verification worker** (`services/verificationWorker.ts`):

- Concurrency 5, plus an `LV_MAX_RPS` token window.
- Each person is checked nearest circle first and stops at TRUE.
- One retry on UNKNOWN or ERROR.
- Never-checked people go to the front of the queue.
- A zone change triggers `recheckAllNow` and puts the newly expanded area first.

**Priority engine** (`services/priorityEngine.ts`):

- Status follows spec §6.2, plus an added PENDING status.
- Deterministic score per spec §6.4, with a reason for each component.
- Tiers: Act now ≥60, Next 35–59, Watch 15–34, Low <15, Resolved.

**Outreach agent** (`services/outreachAgent.ts`):

- Template SMS; reply parsing for HELP, SAFE and LEFT; trusted-contact message.
- Optional LLM rephrase via `@anthropic-ai/sdk`, model `claude-opus-5-5`, `effort: low`. A refusal or failed validation falls back to the template.
- Skips people in `IN_ZONE_UNREACHABLE_OUTAGE` (pauses and resumes are audited).
- Skips "likely left" messages when the home is outside the zone, or when the latest LV result is from an old zone version (`signals.lv.current`).

**Device watch:**

- Connectivity webhook arrives: verify the HMAC.
- Gather Control Center evidence and audit it as `CC_EVIDENCE`.
- Check for `IMEI_CHANGED`.
- Send a wake-up ping.

**Other services:** event service (declare, update zone, close, purge), outage polling, metrics, scenario runner, engine tick every 500 ms.

**Live updates:** SSE events `list.updated`, `metrics.updated`, `scenario.updated`, `signal.received`. They are fed by an in-process EventEmitter bus, with a 250 ms debounced publish plus a periodic publish.

**Routes:** events (current, create, zone, close, purge, list, metrics, person detail timeline, decisions), people, town (public), signup, webhooks (raw body for the HMAC check), replies (Twilio form with signature check, or simulator JSON), outbox, scenario, stream, health, login.

**Database:** SQLite schema in `db/schema.sql`. It adds a `device.imei` column and indexes beyond the spec. `seed()` wipes all tables and reloads the seed files. The API seeds on start if the DB is empty.

## Telstra sandbox (live)

Location Verification works against Telstra's real developer sandbox.

**Auth:**

- `TELSTRA_CLIENT_ID` and `TELSTRA_CLIENT_SECRET` go in `.env`.
- `adapters/telstraAuth.ts` posts form-encoded `grant_type=client_credentials` to `<base>/oauth/token`.
- It caches the token and renews it a minute before expiry (tokens last 60 min).

**Endpoint:** `POST https://prod.okapi.ogw.evolve.okapi.telstra.com/telstradev/v1/sandbox/location-verification/verify`. It needs an `x-correlator` header. The request body is the same CAMARA body the mocks use.

**Sandbox behaviour:** it returns canned answers per phone number and ignores the circle.

- Most numbers return TRUE.
- `+61400004224` returns 422 `UNABLE_TO_LOCATE`, which RollCall maps to UNKNOWN.
- No FALSE or PARTIAL has been seen.

Because every check comes back TRUE, running the whole scenario live would show everyone as in zone. The scenario therefore stays on mocks (`LV_MODE=mock`).

**Dashboard live check:** the "Verify with Telstra sandbox" button calls `POST /api/live-check`, which makes one real sandbox call to each featured API in parallel: Location Verification, Network Availability for the town's three suburbs, and a Loss of Connectivity subscription for the 8 devices. Telstra rejects a localhost callback, so a placeholder https callback is sent unless `PUBLIC_BASE_URL` is https, and the UI says so.

- It makes one real sandbox call for `LIVE_CHECK_PHONE` (default `+61400000001`) against the current zone's first circle.
- It shows the answer, the latency and a Live badge.
- Each call is audited as `LIVE_CHECK`.
- The button is hidden unless the client credentials are set.

**Smoke test:** run `npx tsx scripts/lv-smoke.ts <phone> [lat] [lng]` from `apps/api`. It makes one call through the adapter and never prints secrets.

**Network Availability (confirmed against the sandbox):**

- Request: `GET /network-availability/v1/status?suburb=&state=&postcode=`, one call per area.
- Required headers: `Correlation-Id`, `Content-Language: en-au`, `Accept-Charset: utf-8`.
- Spaces must be `%20`, not `+`.
- Response: outages grouped into `current`, `past`, `near_future` and `far_future`. Timestamps look like `2026-11-26 09:57:35 Australia/Perth`, and `zonedToIso` converts them to UTC.
- RollCall uses `current` only. The outage ID is derived as `NA-<postcode>-<start>`, because the API returns no ID.

**Loss of Connectivity (subscription confirmed against the sandbox):**

- Request: `POST /loss-of-connectivity/v0/subscriptions` with `{monitoringType:"LOSS_OF_CONNECTIVITY", subscriptions:[{msisdn:["614..."], notificationDestination}]}`.
- MSISDNs are sent without the `+`.
- `Accept` must be `application/json`.
- **Unknown:** the format of the notification pushed back to the callback. `parse()` still uses the assumed format, and the HMAC signature is RollCall's own. The sandbox can't reach `localhost` anyway, so device-offline events in the demo come from the mocks.

**Auth only in live mode.** Adapters fetch OAuth tokens only when their mode is `live`, because the mocks have no token endpoint.

**Smoke test:** run `scripts/iot-smoke.ts` with `NA_MODE=live LOC_MODE=live NA_BASE_URL=<sandbox> LOC_BASE_URL=<sandbox>` to call the sandbox.

**Mocks match the real formats:** the mock server now speaks the same request and response formats as the sandbox for all three APIs.

## Web (`apps/web`)

**Pages:**

- Dashboard: event header, demo controls (speed, auto replies, start, pause/resume, reset, sim clock), data-source badges, the "Verify with Telstra sandbox" live check (see above), presenter prompt, zone controls, map with legend, ranked list grouped by tier, metrics strip.
- Person drawer: score breakdown ("why this score"), CC evidence, timeline.
- Resident simulator, Field team (`/team/:id`), Sign-up, About.

**Current look:** the original **blue/white** design.

- A monochrome black/white/grey redesign was built (`ec4a7b1`).
- It was then reverted at the user's request (`17fb8b1`).
- It is still in history if wanted again.

## Tests

- **Vitest** (`apps/api/test`): 65 tests covering geo, rules, integration, and Telstra timestamp and address parsing (`telstra.test.ts`). Config uses `DB_PATH=':memory:'`, reachability off and `WEBHOOK_SECRET=test-secret`. `test/helpers.ts` has a fake LV adapter.
- **Playwright** (`e2e/demo.spec.ts`): reset, then the bushfire scenario at 30×. Within 60 s real time it expects:
  - at least one Act now
  - Margaret in Act now with the device reason
  - zone v2 re-ranking
  - non-zero metrics

  It last passed in 14.1 s.

## Deliberate deviations from the spec (also in README)

- Spec §6.4's worked example says 83, but its components sum to 82. Tests assert 82.
- Added the `device.imei` column and the PENDING status.
- No outreach when both the phone and the home are outside the zone.
- Demo cadences run in sim time.
- Sign-up home location is the suburb centroid.

## Bugs fixed along the way (don't reintroduce)

- **pnpm `ERR_PNPM_IGNORED_BUILDS`:** use `allowBuilds:` in `pnpm-workspace.yaml`.
- **Vitest fails on dynamic route imports:** `app.ts` uses static imports.
- **Privacy test false positive:** the regex must not match `lives_alone`. It uses `(^|_)(lat|lng|lon|latitude|longitude)($|_)|coord|position`.
- **Random UNKNOWNs swamping FALSE results:** fixed by the one retry per circle.
- **East residents told "you may have left" after the zone expansion:** caused by stale v1 FALSE results. Fixed by the `lv.current` check.
- **Mock mode broke once Telstra credentials were set:** every adapter tried to fetch an OAuth token from the mocks, which have no token endpoint. Tokens are now fetched only in live mode.
- **Sandbox rejected suburbs with spaces:** `URLSearchParams` encodes a space as `+`. Use `encodeURIComponent`, which gives `%20`.
- **Old dev processes holding the ports:** stopping `pnpm dev` can leave the API (4000), mocks (4100) and Vite (5173) running. The restarted stack then fails with `EADDRINUSE` while the stale processes keep serving old settings. Kill them by PID before restarting.
- **Vite cache nearly committed:** `.vite` is now in `.gitignore`.

## Known limits / open items

- At 30×, the first full list is slow, because the LV rate limit runs in real time.
- The LLM rephrase path has never been run against the real API (no key configured).
- Automated security review for the commits and pushes failed on network. See `C:/Users/adith/.claude/security/log.txt`.
- The sandbox returns canned answers, so the bushfire scenario cannot run live. Only the dashboard live check calls Telstra while the app runs.
- The format of the Loss of Connectivity notification Telstra pushes back is unknown. The webhook parser still uses the assumed format.

## Hackathon submission (Telstra IoT Fest 2026)

- **Deadline: 30 Nov 2026, end of day Australian time.** Late entries are not accepted.
- **Finale:** teams announced 1 Dec; finale on 3 Dec at Level 2, 242 Exhibition St, Melbourne.
- **Featured APIs:** Loss of Connectivity, Location Verification (Beta), Location Retrieval (Beta), Network Availability. Mocks are allowed, but working use of the provided APIs is "viewed more favourably".
- **Required:** register on Brightidea; a Google Drive link with the material; a description of the APIs used; an elevator pitch; whether you can attend the finale.
- **Expected deliverables:** working prototype; demo video or live demo; architecture diagram; how the APIs and signals drive behaviour; use case, outcomes and impact.
- **Location Retrieval is deliberately not used** because of the "yes/no, never maps" privacy principle. Say so in the submission.
- **Status as of 28 Nov:** the app is done. The written material, architecture diagram, demo video and Brightidea submission are not started.

## Git and workflow

- Branch `feat/rollcall-mvp`, pushed to GitHub, and `main` fast-forwarded to match. Commits:
  - `a0b3e50` first commit
  - `6dd628a` MVP
  - `ec4a7b1` monochrome UI
  - `17fb8b1` revert of the monochrome UI
  - `684ba02` CONTEXT.md
  - `402e71d` Telstra sandbox Location Verification and OAuth, dashboard live check
  - `466cdc4` Network Availability and Loss of Connectivity in the real formats; mock-mode token fix
  - `081564b` live check calls all three featured APIs
- Standing rule: commit and push to the feature branch after each major feature.
- Ask before merging to `main` or force-pushing.
