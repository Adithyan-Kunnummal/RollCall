import type { FastifyInstance } from 'fastify';
import { world, distanceM, inOutage, iso, now } from '../world.js';

const minLatency = Number(process.env.MOCK_LV_LATENCY_MIN ?? 150);
const maxLatency = Number(process.env.MOCK_LV_LATENCY_MAX ?? 600);

export default async function (app: FastifyInstance) {
  app.post('/location-verification/v1/verify', async (req, reply) => {
    const b = req.body as { device?: { phoneNumber?: string }; area?: { areaType?: string; center?: { latitude: number; longitude: number }; radius?: number } };
    if (!b?.device?.phoneNumber || b.area?.areaType !== 'CIRCLE' || !b.area.center || !b.area.radius) {
      return reply.code(400).send({ status: 400, code: 'INVALID_ARGUMENT', message: 'device.phoneNumber and a CIRCLE area are required' });
    }
    await new Promise((r) => setTimeout(r, minLatency + Math.random() * (maxLatency - minLatency)));
    if (Math.random() < 0.01) return reply.code(503).send({ status: 503, code: 'UNAVAILABLE', message: 'Service temporarily unavailable' });
    const phone = world.phones.get(b.device.phoneNumber);
    if (!phone) return reply.code(404).send({ status: 404, code: 'IDENTIFIER_NOT_FOUND', message: 'Device identifier not found' });

    // A phone in an outage area can't be located by the network.
    if (inOutage(phone.lat, phone.lng) || Math.random() < 0.05) {
      return { lastLocationTime: iso(now() - 45 * 60e3), verificationResult: 'UNKNOWN' };
    }
    const d = distanceM(phone.lat, phone.lng, b.area.center.latitude, b.area.center.longitude);
    const edge = Math.abs(d - b.area.radius);
    const lastLocationTime = iso(now() - Math.random() * 60e3);
    if (edge < 400) return { lastLocationTime, verificationResult: 'PARTIAL', matchRate: Math.round(40 + Math.random() * 40) };
    return { lastLocationTime, verificationResult: d <= b.area.radius ? 'TRUE' : 'FALSE' };
  });
}
