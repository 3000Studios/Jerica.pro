// Adventure Log page boot: renders Jadon's journal as auto-written blog posts.
// The journal lives in localStorage on this origin (written by the game via
// window.JadonLog.post), so this page and the game always agree. No server,
// no accounts, nothing leaves the browser.
import { JadonLog } from './jadonlog.js';

const mount = document.getElementById('adventure-log');
const countEl = document.getElementById('log-count');

function refresh() {
  if (!mount) return;
  const entries = JadonLog.entries();
  JadonLog.renderInto(mount, entries);
  if (countEl) {
    countEl.textContent = entries.length
      ? entries.length + (entries.length === 1 ? ' story in the log so far. Every single one is true (the cartoon kind of true).' : ' stories in the log so far. Every single one is true (the cartoon kind of true).')
      : 'No stories yet — the log writes itself the moment the hero does something legendary in the game.';
  }
}

refresh();

// If the game (or another tab) posts while this page is open, the new story
// appears on its own — that's the magic trick, so show it off.
window.addEventListener('jadonlog:posted', refresh);
window.addEventListener('storage', (e) => {
  if (e.key === 'jadonlog.journal.v1') refresh();
});
