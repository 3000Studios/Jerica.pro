// Gamer Board: reads and submits to the moderated board API. Shows only what the API returns; never invents entries.
import { createSource, postJSON } from './engine/live-data.js';

const BOARD_API = 'https://jadon-board.mr-jwswain.workers.dev';

const PLATFORMS = ['Xbox', 'PC', 'Switch', 'PlayStation'];
const GAMES = ['Minecraft', 'Fortnite', 'Roblox', 'Rocket League', 'Mario Kart', 'Super Smash Bros', 'Fall Guys', 'Among Us', 'FC Soccer', 'Other'];
const TAG_RE = /^[A-Za-z0-9][A-Za-z0-9 _.\-]{2,15}$/;
const BLOCKED = ['http', 'www.', '.com', '@', 'discord', 'snap', 'insta', 'tiktok'];

export function checkGamertag(raw) {
  const tag = String(raw || '').trim();
  if (!tag) return { ok: false, msg: 'Type a gamertag first.' };
  const lower = tag.toLowerCase();
  if (BLOCKED.some((b) => lower.includes(b))) return { ok: false, msg: 'Just the gamertag please: no links, emails or social media names.' };
  if (!TAG_RE.test(tag)) return { ok: false, msg: 'Use 3 to 16 letters or numbers. Spaces, dots, dashes and underscores are OK after the first letter.' };
  return { ok: true, tag };
}

function validEntries(data) {
  if (!data || data.ok !== true || !Array.isArray(data.entries)) throw new Error('Unexpected board response');
  return data.entries.filter((e) => e && (typeof e.id === 'string' || typeof e.id === 'number') && typeof e.gamertag === 'string'
    && PLATFORMS.includes(e.platform) && GAMES.includes(e.game)).slice(0, 200);
}

const $ = (id) => document.getElementById(id);
const els = {
  status: $('board-status'), statusText: document.querySelector('#board-status .live-status__text'), retry: $('board-retry'),
  list: $('board-list'), empty: $('board-empty'), form: $('board-form'), tag: $('gamertag'), tagErr: $('gamertag-error'),
  platform: $('platform'), game: $('game'), submit: $('board-submit'), msg: $('form-msg'),
  dialog: $('report-dialog'), reportTag: $('report-tag')
};
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const reported = new Set();
// Visible text plus the gamertag, so the accessible name always starts with what is shown.
function label(btn, text) { btn.textContent = text; btn.setAttribute('aria-label', `${text}: ${btn.dataset.tag}`); }

function setStatus(state, text) {
  els.status.dataset.state = state;
  if (els.statusText.textContent !== text) els.statusText.textContent = text;
  els.retry.hidden = !(state === 'error' || state === 'offline');
}

function renderEntries(entries) {
  els.list.setAttribute('aria-busy', 'false');
  const frag = document.createDocumentFragment();
  for (const e of entries) {
    const li = document.createElement('li');
    li.className = 'board-entry';
    const tag = document.createElement('span'); tag.className = 'board-entry__tag'; tag.textContent = e.gamertag;
    const meta = document.createElement('span'); meta.className = 'board-entry__meta';
    const p = document.createElement('span'); p.className = 'badge'; p.textContent = e.platform;
    const g = document.createElement('span'); g.className = 'badge badge--game'; g.textContent = e.game;
    meta.append(p, g);
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'pill-btn'; btn.dataset.report = String(e.id); btn.dataset.tag = e.gamertag;
    label(btn, reported.has(String(e.id)) ? 'Reported' : 'Report');
    if (reported.has(String(e.id))) btn.setAttribute('aria-disabled', 'true');
    li.append(tag, meta, btn);
    frag.append(li);
  }
  els.list.replaceChildren(frag);
  els.empty.hidden = entries.length !== 0;
}

const source = createSource({ url: `${BOARD_API}/api/board`, intervalMs: 60000, validate: validEntries });
source.subscribe((s) => {
  if (s.status === 'loading') setStatus('loading', 'Loading the board…');
  else if (s.status === 'live') { setStatus('live', `Live · updated ${timeFmt.format(s.updatedAt)}`); renderEntries(s.data); }
  else if (s.status === 'offline') setStatus('offline', s.data ? `Offline · showing the list from ${timeFmt.format(s.updatedAt)}` : 'Offline. Connect to the internet to see the board.');
  else if (s.status === 'error') setStatus('error', s.data ? `Can't reach the board right now · showing the list from ${timeFmt.format(s.updatedAt)}` : "Can't reach the board right now");
  if (s.status !== 'loading' && s.status !== 'live' && !s.data) {
    els.list.setAttribute('aria-busy', 'false');
    els.list.replaceChildren();
    els.empty.hidden = true;
  }
});
els.retry.addEventListener('click', () => { setStatus('loading', 'Loading the board…'); source.refresh(); });
source.start();

// ----- Submit -----
function showMsg(text, tone) { els.msg.hidden = false; els.msg.dataset.tone = tone; els.msg.textContent = text; }
function fieldError(text) {
  els.tagErr.hidden = !text; els.tagErr.textContent = text || '';
  els.tag.setAttribute('aria-invalid', text ? 'true' : 'false');
}
els.tag.addEventListener('input', () => { if (els.tag.getAttribute('aria-invalid') === 'true') fieldError(''); });

let sending = false;
els.form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (sending) return;
  els.msg.hidden = true;
  const check = checkGamertag(els.tag.value);
  if (!check.ok) { fieldError(check.msg); els.tag.focus(); return; }
  fieldError('');
  const platform = PLATFORMS.includes(els.platform.value) ? els.platform.value : null;
  const game = GAMES.includes(els.game.value) ? els.game.value : null;
  if (!platform || !game) { showMsg('Pick where you play and a game.', 'bad'); return; }
  sending = true; els.submit.disabled = true; els.submit.textContent = 'Sending…';
  try {
    const { status, body } = await postJSON(`${BOARD_API}/api/submit`, { gamertag: check.tag, platform, game });
    if (status === 429) showMsg('Whoa, slow down! Wait a minute, then try again.', 'bad');
    else if (body && body.ok === true && body.pending === true) { showMsg('Sent! A grown-up will check it.', 'ok'); els.form.reset(); }
    else if (body && body.ok === false && typeof body.error === 'string') showMsg(`That didn't work: ${body.error.slice(0, 140)}`, 'bad');
    else showMsg("That didn't work. Please try again later.", 'bad');
  } catch {
    showMsg(navigator.onLine ? "Can't reach the board right now. Your gamertag is still here, so try again soon." : "You're offline. Your gamertag is still here, so try again when you're connected.", 'bad');
  } finally {
    sending = false; els.submit.disabled = false; els.submit.textContent = 'Send my gamertag';
  }
});

// ----- Report (confirm first) -----
let pending = null;
els.list.addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-report]');
  if (!btn || btn.getAttribute('aria-disabled') === 'true') return;
  pending = btn;
  els.reportTag.textContent = btn.dataset.tag;
  els.dialog.returnValue = '';
  els.dialog.showModal();
});
els.dialog.addEventListener('close', async () => {
  const btn = pending; pending = null;
  if (!btn) return;
  if (els.dialog.returnValue !== 'report') { btn.focus(); return; }
  btn.setAttribute('aria-disabled', 'true'); label(btn, 'Sending…');
  try {
    const { status, body } = await postJSON(`${BOARD_API}/api/report`, { id: btn.dataset.report });
    if (status >= 200 && status < 300 && (!body || body.ok !== false)) { reported.add(btn.dataset.report); label(btn, 'Reported'); }
    else { btn.removeAttribute('aria-disabled'); label(btn, status === 429 ? 'Wait, then report' : 'Report failed, try again'); }
  } catch {
    btn.removeAttribute('aria-disabled'); label(btn, 'Report failed, try again');
  }
  btn.focus();
});
