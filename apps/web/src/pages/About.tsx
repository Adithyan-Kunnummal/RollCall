import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { SourceBadge } from '../components/ui';

const flow = [
  ['Signal', 'Yes/no zone check per opted-in phone · network outages by postcode · dependent IoT device goes silent · replies'],
  ['Insight', 'Deterministic rules rank who is likely still in danger — with a plain-English reason for every rank'],
  ['Decision', 'A human coordinator assigns door-knocks, clears people, escalates. RollCall never dispatches anyone'],
  ['Outcome', 'Fewer wasted calls, faster first visits to the right doors'],
];

export function About() {
  const h = useQuery({ queryKey: ['health'], queryFn: () => api<{ adapters: Record<string, string> }>('/health') });
  const b = h.data?.adapters ?? {};
  const apis: [string, string, string][] = [
    ['Telstra Location Verification (CAMARA)', b.locationVerification, 'Core. “Is this phone inside this circle?” → TRUE / FALSE / PARTIAL / UNKNOWN. Zones are polygons, so each is approximated by ≤6 covering circles.'],
    ['Telstra Network Availability', b.networkAvailability, 'Outages by postcode, so “unreachable” can be told apart from “network down”. Schema assumed until the published spec is available.'],
    ['Telstra IoT Loss of Connectivity', b.lossOfConnectivity, 'Push webhook (HMAC-signed) when a registered pendant or medical device drops off. Schema assumed.'],
    ['Cisco Control Center', b.controlCenter, 'Device evidence: last session end, IMEI, SIM status; wake-up SMS.'],
    ['CAMARA Device Reachability Status', b.deviceReachability, 'Proposed future API: is the personal phone connected at all? Shown as a signal only.'],
    ['Messaging (SMS / call)', b.messaging, 'Simulated outbox by default; optional Twilio SMS. Voice calls are always simulated.'],
    ['Telstra Location Retrieval', 'NOT USED', 'Deliberately not used. RollCall verifies zone membership; it never retrieves where a phone is.'],
  ];
  return (
    <main className="mx-auto max-w-5xl space-y-8 p-6 text-lg">
      <header>
        <h1 className="text-4xl font-bold">How RollCall works</h1>
        <p className="mt-2 text-xl">The network tells responders who's still in the danger zone, so they go to the right doors first.</p>
      </header>

      <section aria-label="Signal, insight, decision, outcome" className="grid grid-cols-4 gap-0">
        {flow.map(([t, d], i) => (
          <div key={t} className={`relative p-5 ${i === 2 ? 'bg-ink text-paper' : 'border-y-2 border-l-2 border-ink bg-paper last:border-r-2'}`}>
            <div className={`text-sm font-bold ${i === 2 ? 'text-mist' : 'text-steel'}`}>{i + 1}</div>
            <h2 className="text-2xl font-bold">{t}{i < 3 && <span aria-hidden className="absolute -right-4 top-1/3 z-10 text-3xl">▶</span>}</h2>
            <p className="mt-1 text-base">{d}</p>
          </div>
        ))}
      </section>

      <section>
        <h2 className="text-2xl font-bold">APIs and what is simulated</h2>
        <table className="mt-2 w-full border-collapse bg-white text-base">
          <thead><tr className="border-b-2 border-ink text-left"><th className="p-2">API</th><th className="p-2">Status</th><th className="p-2">Use</th></tr></thead>
          <tbody>{apis.map(([n, s, u]) => <tr key={n} className="border-b border-rule"><td className="p-2 font-bold">{n}</td><td className="p-2">{s === 'NOT USED' ? <span className="inline-block border border-ink px-1.5 text-[11px] font-bold line-through">Not used</span> : <SourceBadge source={s ?? 'SIMULATED'} />}</td><td className="p-2">{u}</td></tr>)}</tbody>
        </table>
        <p className="mt-2 text-base">All people, addresses and phone numbers are synthetic. The mock network runs as a separate server, so going live is a configuration change (base URL + credentials), not a code change.</p>
      </section>

      <section>
        <h2 className="text-2xl font-bold">Privacy principles</h2>
        <ul className="mt-2 list-disc space-y-1 pl-6">
          <li><b>Yes/no, not maps.</b> RollCall never stores or shows where a phone is — only the verification result and its time.</li>
          <li><b>A phone is not a person.</b> “Phone in zone” is a reason to check on someone, never proof they are there. “Phone left the zone” never marks anyone safe — it only lowers priority until they reply or a coordinator clears them.</li>
          <li><b>Humans decide.</b> The system ranks, drafts and contacts. Only a coordinator assigns door-knocks or marks someone safe.</li>
          <li><b>Checks only run during a declared event,</b> and only for people who consented beforehand.</li>
          <li><b>Explainable.</b> Every status and every score comes with a plain-English reason.</li>
          <li><b>Mock vs live is always visible</b> as a badge on every data source.</li>
          <li><b>Retention.</b> Network check results, messages and replies are purged 7 days after an event closes.</li>
        </ul>
      </section>

      <section>
        <h2 className="text-2xl font-bold">Honest limits</h2>
        <p>Network checks are coarse — fine for zones several kilometres wide. A real deployment would sit on top of existing vulnerable-person registers and emergency management systems rather than create a new register.</p>
      </section>
    </main>
  );
}
