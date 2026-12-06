// Live Data module: truthful JSON source adapter with timeout, backoff + jitter, online/offline and visibility handling.
// States: loading | live | error | offline. Never invents data: consumers only ever receive what the source returned.
export function createSource({ url, intervalMs = 60000, timeoutMs = 8000, validate = (d) => d }) {
  const subs = new Set();
  let state = { status: 'loading', data: null, updatedAt: null, error: null };
  let timer = 0, failures = 0, inflight = null, stopped = false;

  const emit = (patch) => { state = { ...state, ...patch }; subs.forEach((fn) => fn(state)); };
  const schedule = (ms) => { clearTimeout(timer); if (!stopped) timer = setTimeout(load, ms); };
  const backoff = () => Math.min(120000, 5000 * 2 ** Math.min(failures, 5)) * (0.75 + Math.random() * 0.5);

  async function load() {
    if (inflight) inflight.abort();
    if (!navigator.onLine) { emit({ status: 'offline' }); return; }
    if (document.hidden) return; // refresh happens again on visibilitychange
    const ctl = new AbortController();
    inflight = ctl;
    const to = setTimeout(() => ctl.abort(), timeoutMs);
    if (!state.data) emit({ status: 'loading' });
    try {
      const res = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' }, credentials: 'omit', cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = validate(await res.json());
      failures = 0;
      emit({ status: 'live', data, updatedAt: new Date(), error: null });
      schedule(intervalMs);
    } catch (err) {
      if (ctl.signal.aborted && stopped) return;
      failures++;
      emit({ status: navigator.onLine ? 'error' : 'offline', error: String(err && err.message || err) });
      schedule(backoff());
    } finally {
      clearTimeout(to);
      if (inflight === ctl) inflight = null;
    }
  }

  addEventListener('online', () => { failures = 0; load(); });
  addEventListener('offline', () => emit({ status: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else if (!state.updatedAt || Date.now() - state.updatedAt > intervalMs) load();
    else schedule(intervalMs - (Date.now() - state.updatedAt));
  });

  return {
    get state() { return state; },
    subscribe(fn) { subs.add(fn); fn(state); return () => subs.delete(fn); },
    refresh() { failures = 0; load(); },
    start() { stopped = false; load(); },
    stop() { stopped = true; clearTimeout(timer); if (inflight) inflight.abort(); }
  };
}

// POST helper with timeout; returns { status, body } or throws on network failure.
export async function postJSON(url, payload, timeoutMs = 10000) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'POST', signal: ctl.signal, credentials: 'omit', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(payload) });
    let body = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  } finally { clearTimeout(to); }
}
