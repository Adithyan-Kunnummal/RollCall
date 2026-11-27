import { locationVerification } from './locationVerification.js';
import { networkAvailability } from './networkAvailability.js';
import { lossOfConnectivity } from './lossOfConnectivity.js';
import { controlCenter } from './controlCenter.js';
import { reachability } from './reachability.js';
import { messaging } from './messaging.js';

// Single registry so services never import a concrete transport (and tests can swap one in).
export const adapters = { lv: locationVerification, na: networkAvailability, loc: lossOfConnectivity, cc: controlCenter, reach: reachability, messaging };

export const adapterBadges = () => ({
  locationVerification: adapters.lv.source,
  networkAvailability: adapters.na.source,
  lossOfConnectivity: adapters.loc.source,
  controlCenter: adapters.cc.source,
  deviceReachability: adapters.reach.enabled ? 'PROPOSED API' : 'OFF',
  messaging: adapters.messaging.source,
});
