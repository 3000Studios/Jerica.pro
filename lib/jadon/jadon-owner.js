/* Jadon's City: owner unlock (client side).
   The secret combo only asks for this. Nothing opens until the site's server has checked a real Google sign-in
   and handed back a signed owner ticket. The owner's email is never in this file or in the browser: the server
   keeps it as a secret. Sign-in goes to Google's own page and comes straight back to /city/ (no Google scripts on
   the site). Tickets hold no email, just "owner" and an expiry. In multiplayer the owner sends a short ticket tied
   to their player id, and the host checks the signature with the public key before letting the weapon count. */

var API = '/api/owner/';
var LS_KEY = 'jcity.owner';
var SS_NONCE = 'jcity.owner.nonce';

function b64u(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64u(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) throw new Error('b64');
  var bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)), out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function nowS() { return Math.floor(Date.now() / 1000); }
function lsGet() { try { return JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) { return null; } }
function lsSet(v) { try { if (v) localStorage.setItem(LS_KEY, JSON.stringify(v)); else localStorage.removeItem(LS_KEY); } catch (e) { /* storage off */ } }

export function parseReturnHash(hash) {
  if (typeof hash !== 'string' || hash.length < 2) return null;
  var q = new URLSearchParams(hash.charAt(0) === '#' ? hash.slice(1) : hash);
  if (!q.has('id_token') && !q.has('error')) return null;
  if (!q.has('state')) return null;
  return { idToken: q.get('id_token'), state: q.get('state'), error: q.get('error') };
}

export function createOwner(opts) {
  opts = opts || {};
  var W = opts.window || window;
  var fetchFn = opts.fetch || W.fetch.bind(W);
  var cfgPromise = null, pubKey = null, okCache = null;

  function getConfig() {
    if (!cfgPromise) {
      cfgPromise = fetchFn(API + 'config', { headers: { Accept: 'application/json' }, cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : { ready: false }; })
        .catch(function () { cfgPromise = null; return { ready: false, offline: true }; });
    }
    return cfgPromise;
  }
  function getPub() {
    if (pubKey) return Promise.resolve(pubKey);
    return getConfig().then(function (c) {
      if (!c || !c.ready || !c.pub) return null;
      return W.crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: c.pub.x, y: c.pub.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
        .then(function (k) { pubKey = k; return k; });
    });
  }
  // Checks a ticket's signature and expiry. typ is 'sess' (owner's own device) or 'bind' (multiplayer).
  function checkTicket(ticket, typ, pid) {
    if (typeof ticket !== 'string' || ticket.length > 2048) return Promise.resolve(false);
    var parts = ticket.split('.'); if (parts.length !== 2) return Promise.resolve(false);
    var payload;
    try { payload = JSON.parse(new TextDecoder().decode(unb64u(parts[0]))); } catch (e) { return Promise.resolve(false); }
    if (!payload || payload.v !== 1 || payload.r !== 'owner' || payload.typ !== typ || !(payload.exp > nowS())) return Promise.resolve(false);
    if (typ === 'bind' && payload.pid !== pid) return Promise.resolve(false);
    return getPub().then(function (k) {
      if (!k) return false;
      return W.crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64u(parts[1]), new TextEncoder().encode(parts[0]));
    }).catch(function () { return false; });
  }

  function post(route, body) {
    return fetchFn(API + route, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }).then(function (j) { j.status = r.status; return j; }); })
      .catch(function () { return { ok: false, why: 'offline' }; });
  }

  var owner = {
    // true when this device holds a valid, server-signed owner ticket
    isOwner: function () {
      var t = lsGet();
      if (!t || typeof t.ticket !== 'string' || !(t.exp > nowS())) { okCache = false; return Promise.resolve(false); }
      if (okCache !== null && okCache.ticket === t.ticket) return Promise.resolve(okCache.ok);
      return checkTicket(t.ticket, 'sess').then(function (ok) { okCache = { ticket: t.ticket, ok: ok }; if (!ok) lsSet(null); return ok; });
    },
    // sends the browser to Google's sign-in page; it comes back to /city/ with an ID token in the URL fragment
    startSignIn: function () {
      return getConfig().then(function (c) {
        if (!c || !c.ready || !c.clientId) return { ok: false, why: c && c.offline ? 'offline' : 'not-set-up' };
        var raw = new Uint8Array(24); W.crypto.getRandomValues(raw);
        var nonce = b64u(raw);
        try { W.sessionStorage.setItem(SS_NONCE, nonce); } catch (e) { return { ok: false, why: 'storage' }; }
        if (opts.beforeLeave) { try { opts.beforeLeave(); } catch (e) { /* ignore */ } }
        var u = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
          client_id: c.clientId, redirect_uri: W.location.origin + '/city/', response_type: 'id_token',
          scope: 'openid email', nonce: nonce, state: nonce, prompt: 'select_account'
        }).toString();
        W.location.assign(u);
        return { ok: true, leaving: true };
      });
    },
    // call once at boot: finishes a sign-in that just came back from Google. Resolves null when there was none.
    finishSignIn: function () {
      var back = parseReturnHash(W.location.hash);
      if (!back) return Promise.resolve(null);
      try { W.history.replaceState(null, '', W.location.pathname + W.location.search); } catch (e) { W.location.hash = ''; }
      var nonce = null;
      try { nonce = W.sessionStorage.getItem(SS_NONCE); W.sessionStorage.removeItem(SS_NONCE); } catch (e) { /* ignore */ }
      if (back.error) return Promise.resolve({ ok: false, why: 'cancelled' });
      if (!nonce || back.state !== nonce || !back.idToken) return Promise.resolve({ ok: false, why: 'stale' });
      return post('session', { idToken: back.idToken, nonce: nonce }).then(function (j) {
        if (j && j.ok && typeof j.ticket === 'string') {
          return checkTicket(j.ticket, 'sess').then(function (ok) {
            if (!ok) return { ok: false, why: 'bad-ticket' };
            lsSet({ ticket: j.ticket, exp: j.exp }); okCache = { ticket: j.ticket, ok: true };
            return { ok: true };
          });
        }
        return { ok: false, why: (j && j.why) || 'not-owner' };
      });
    },
    // multiplayer: a short ticket tied to this player's id, for the host to check
    bindTicket: function (pid) {
      var t = lsGet(); if (!t || !t.ticket) return Promise.resolve(null);
      return post('bind', { ticket: t.ticket, pid: String(pid || '') }).then(function (j) { return j && j.ok ? j.ticket : null; });
    },
    // host side: is this ticket a real owner ticket for this player id?
    checkBound: function (ticket, pid) { return checkTicket(ticket, 'bind', pid); },
    signOut: function () { lsSet(null); okCache = false; }
  };
  return owner;
}
