import { config, sourceOf } from '../config.js';
import { fetchJson } from './http.js';

export interface CcDevice { iccid: string; imsi: string; msisdn: string; imei: string; status: string; ratePlan: string; communicationPlan: string; dateModified: string }
export interface CcSession { iccid: string; dateSessionStarted: string | null; dateSessionEnded: string | null; ipAddress: string | null }

const auth = () => ({ authorization: `Basic ${Buffer.from(`${config.cc.username}:${config.cc.apiKey}`).toString('base64')}` });
const url = (p: string) => `${config.cc.baseUrl}${p}`;

// Cisco Control Center REST API (mock, or DevNet sandbox / production via CC_MODE=live).
export const controlCenter = {
  source: sourceOf(config.cc.mode),
  device: (iccid: string) => fetchJson<CcDevice>(url(config.cc.paths.device(iccid)), { headers: auth() }, 1),
  session: (iccid: string) => fetchJson<CcSession>(url(config.cc.paths.sessionInfo(iccid)), { headers: auth() }, 1),
  sendSms: (iccid: string, messageText: string) => fetchJson<{ smsMsgId: number }>(url(config.cc.paths.sms(iccid)), { method: 'POST', headers: auth(), body: JSON.stringify({ messageText }) }),
};
