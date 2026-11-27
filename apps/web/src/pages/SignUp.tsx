import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import type { Town } from '../types';

const field = 'mt-1 block w-full rounded-md border-2 border-slate-500 px-3 py-2 text-lg';
const label = 'block text-lg font-bold';

/** Accessible sign-up: large text, high contrast, keyboard navigable, plain-English consent. */
export function SignUp() {
  const town = useQuery({ queryKey: ['town'], queryFn: () => api<Town>('/town') });
  const [f, setF] = useState({
    displayName: '', phone: '+614', street: '', postcode: '3777', livesAlone: false, mobilityLimited: false, powerDependent: false, cognitiveOrCommunicationNeed: false,
    preferredChannel: 'SMS', codeWord: '', trustedContactName: '', trustedContactPhone: '', consentLocationCheck: false, consentDeviceWatch: false,
    hasDevice: false, deviceKind: 'ALARM_PENDANT', deviceLabel: '', deviceIccid: '', deviceMsisdn: '',
  });
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pc = town.data?.postcodes.find((p) => p.postcode === f.postcode);
    // shortcut: home position = centre of the chosen postcode area (no geocoder offline); use a real geocoder in production.
    const ring = pc?.polygon.coordinates[0] ?? [[145.1, -37.4]];
    const homeLng = ring.reduce((a, c) => a + c[0], 0) / ring.length, homeLat = ring.reduce((a, c) => a + c[1], 0) / ring.length;
    try {
      await api('/signup', {
        body: {
          displayName: f.displayName, phone: f.phone, homeAddress: `${f.street}, ${pc?.suburb ?? 'Wattle Creek'} VIC ${f.postcode}`, homeLat, homeLng,
          livesAlone: f.livesAlone, mobilityLimited: f.mobilityLimited, powerDependent: f.powerDependent, cognitiveOrCommunicationNeed: f.cognitiveOrCommunicationNeed,
          preferredChannel: f.preferredChannel, codeWord: f.codeWord,
          trustedContactName: f.trustedContactName || undefined, trustedContactPhone: f.trustedContactPhone || undefined,
          consentLocationCheck: f.consentLocationCheck, consentDeviceWatch: f.consentDeviceWatch,
          device: f.hasDevice ? { kind: f.deviceKind, label: f.deviceLabel, iccid: f.deviceIccid, msisdn: f.deviceMsisdn } : undefined,
        },
      });
      setResult({ ok: true, text: `Thank you. You're registered. In a warning we'll message you with your code word “${f.codeWord}” so you know it's really us.` });
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message });
    }
  };

  return (
    <main className="mx-auto max-w-2xl bg-white p-6 text-lg text-slate-950">
      <h1 className="text-4xl font-bold">Join RollCall</h1>
      <p className="mt-2">If a flood or fire warning is issued for your area, RollCall helps local emergency teams check on you first. You choose what to share. This demo uses made-up data only.</p>
      <form onSubmit={submit} className="mt-6 space-y-6" noValidate>
        <fieldset className="space-y-3"><legend className="text-2xl font-bold">Your details</legend>
          <label className={label}>Your name<input required className={field} value={f.displayName} onChange={set('displayName')} autoComplete="name" /></label>
          <label className={label}>Mobile number<input required className={field} value={f.phone} onChange={set('phone')} inputMode="tel" aria-describedby="phone-help" /></label>
          <p id="phone-help" className="text-base text-slate-700">Format: +614 then 8 digits, e.g. +61400000123</p>
          <label className={label}>Street address<input required className={field} value={f.street} onChange={set('street')} placeholder="12 Banksia Rd" autoComplete="street-address" /></label>
          <label className={label}>Suburb
            <select className={field} value={f.postcode} onChange={set('postcode')}>{town.data?.postcodes.map((p) => <option key={p.postcode} value={p.postcode}>{p.suburb} {p.postcode}</option>)}</select>
          </label>
        </fieldset>

        <fieldset className="space-y-2"><legend className="text-2xl font-bold">What would help us help you?</legend>
          {([['powerDependent', 'I depend on power for medical equipment (e.g. oxygen, dialysis)'], ['mobilityLimited', 'I have limited mobility'], ['livesAlone', 'I live alone'], ['cognitiveOrCommunicationNeed', 'I have a cognitive or communication need']] as const).map(([k, t]) => (
            <label key={k} className="flex items-center gap-3"><input type="checkbox" className="h-6 w-6" checked={f[k]} onChange={set(k)} /> {t}</label>
          ))}
        </fieldset>

        <fieldset className="space-y-3"><legend className="text-2xl font-bold">How we contact you</legend>
          <div role="radiogroup" aria-label="Preferred contact" className="flex gap-6">
            {['SMS', 'CALL'].map((c) => <label key={c} className="flex items-center gap-2"><input type="radio" name="channel" className="h-6 w-6" value={c} checked={f.preferredChannel === c} onChange={set('preferredChannel')} /> {c === 'SMS' ? 'Text message' : 'Phone call'}</label>)}
          </div>
          <label className={label}>Your code word<input required className={field} value={f.codeWord} onChange={set('codeWord')} aria-describedby="code-help" /></label>
          <p id="code-help" className="text-base text-slate-700">A word or two you'll recognise. Every real RollCall message includes it. We will never ask for money or passwords.</p>
          <label className={label}>Trusted contact's name (optional)<input className={field} value={f.trustedContactName} onChange={set('trustedContactName')} /></label>
          <label className={label}>Trusted contact's mobile (optional)<input className={field} value={f.trustedContactPhone} onChange={set('trustedContactPhone')} inputMode="tel" /></label>
        </fieldset>

        <fieldset className="space-y-3"><legend className="text-2xl font-bold">A device you depend on (optional)</legend>
          <label className="flex items-center gap-3"><input type="checkbox" className="h-6 w-6" checked={f.hasDevice} onChange={set('hasDevice')} /> I have a connected alarm pendant or medical device</label>
          {f.hasDevice && (
            <>
              <label className={label}>Type<select className={field} value={f.deviceKind} onChange={set('deviceKind')}><option value="ALARM_PENDANT">Personal alarm pendant</option><option value="MEDICAL_DEVICE">Medical device</option><option value="HOME_HUB">Home hub</option></select></label>
              <label className={label}>Name for it<input className={field} value={f.deviceLabel} onChange={set('deviceLabel')} placeholder="Oxygen concentrator" /></label>
              <label className={label}>SIM number (ICCID, on the device label)<input className={field} value={f.deviceIccid} onChange={set('deviceIccid')} inputMode="numeric" /></label>
              <label className={label}>Device mobile number<input className={field} value={f.deviceMsisdn} onChange={set('deviceMsisdn')} inputMode="tel" placeholder="+614700001xx" /></label>
            </>
          )}
        </fieldset>

        <fieldset className="space-y-3 rounded-lg border-4 border-blue-800 p-4"><legend className="px-2 text-2xl font-bold">Your consent</legend>
          <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-6 w-6 shrink-0" checked={f.consentLocationCheck} onChange={set('consentLocationCheck')} required />
            <span>During a declared flood or fire warning only, RollCall may ask the mobile network whether my phone is inside the warning area. It gets a yes or no answer, not my location.</span></label>
          <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-6 w-6 shrink-0" checked={f.consentDeviceWatch} onChange={set('consentDeviceWatch')} />
            <span>RollCall may watch whether my registered device is connected to the network, so a team can check on me if it goes silent (for example, if my power goes out).</span></label>
          <p className="text-base">A person — not a computer — decides who gets a visit. You can withdraw at any time.</p>
        </fieldset>

        {result && <p role={result.ok ? 'status' : 'alert'} className={`rounded-md border-2 p-3 font-semibold ${result.ok ? 'border-green-800 bg-green-50 text-green-950' : 'border-red-800 bg-red-50 text-red-950'}`}>{result.text}</p>}
        <button className="w-full rounded-lg bg-blue-800 px-4 py-3 text-xl font-bold text-white hover:bg-blue-900">Register</button>
      </form>
    </main>
  );
}
