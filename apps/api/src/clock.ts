// Simulated clock. Runs at real time by default; the scenario runner can speed it up or pause it.
// Every timestamp and every cadence in RollCall uses this clock.
const state = { anchorReal: Date.now(), anchorSim: Date.now(), speed: 1, paused: false };

export const clock = {
  now: () => (state.paused ? state.anchorSim : state.anchorSim + (Date.now() - state.anchorReal) * state.speed),
  set(c: { simNow?: number; speed?: number; paused?: boolean }) {
    const simNow = c.simNow ?? clock.now();
    Object.assign(state, { anchorReal: Date.now(), anchorSim: simNow, speed: c.speed ?? state.speed, paused: c.paused ?? state.paused });
  },
  state: () => ({ simNow: clock.now(), speed: state.speed, paused: state.paused }),
};

export const iso = (t = clock.now()) => new Date(t).toISOString();
export const ms = (isoStr: string) => Date.parse(isoStr);
