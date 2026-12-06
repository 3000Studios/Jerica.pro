// Performance module: adaptive quality tier, long-task tracking, resource budget snapshot.
const state = { tier: 'high', longTasks: 0, longTaskMs: 0 };

export const perf = {
  get tier() { return state.tier; },
  get maxDpr() { return state.tier === 'low' ? 1 : 1.5; },
  snapshot() {
    const res = performance.getEntriesByType('resource');
    const nav = performance.getEntriesByType('navigation')[0];
    let bytes = nav ? nav.transferSize || 0 : 0;
    let js = 0;
    for (const r of res) { bytes += r.transferSize || 0; if (r.initiatorType === 'script' || /\.m?js(\?|$)/.test(r.name)) js += r.transferSize || 0; }
    return { tier: state.tier, longTasks: state.longTasks, longTaskMs: Math.round(state.longTaskMs), transferBytes: bytes, jsBytes: js, resources: res.length };
  }
};

export function initPerformance() {
  const nav = navigator;
  const lowMem = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2;
  const fewCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 2;
  const saveData = nav.connection && nav.connection.saveData;
  state.tier = lowMem || fewCores || saveData ? 'low' : 'high';
  document.documentElement.dataset.tier = state.tier;
  try {
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) { state.longTasks++; state.longTaskMs += e.duration; }
      if (state.longTasks > 12 && state.tier === 'high') { state.tier = 'low'; document.documentElement.dataset.tier = 'low'; }
    });
    po.observe({ type: 'longtask', buffered: true });
  } catch { /* longtask unsupported */ }
}
