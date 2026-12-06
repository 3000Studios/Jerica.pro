/* Jadon's City — JADON'S MAKER (2026-12-05).
   A panel in the game's Menu where Jadon tells Muse what to build next.
   He can type his idea or say it out loud (the browser's own speech
   recognition, where it exists). Sending posts the idea to the family's
   private inbox Worker (tools/tell-claude-worker/), where Muse's desk
   picks it up, builds it, and deploys it. The panel shows "Got it!" the
   moment he sends, a friendly ETA estimate, and a MY REQUESTS list whose
   chips move Received -> Building -> Live! as the desk updates them.
   Requests go ONLY to that family inbox: no other player ever sees them,
   nothing is posted anywhere public, and nothing is recorded — the mic is
   only on while he holds the Speak button's listening state, and the words
   land in the text box for him to check before sending.
   Ideas are never lost: every request is kept in local storage first, and
   anything that could not be sent (no signal, inbox not switched on yet)
   stays queued on the device and is retried when the game next boots and
   every time this panel opens. */

/* =====================================================================
   FAMILY CONFIG — A GROWN-UP SETS THIS ONE THING, ONCE. ONLY PLACE.
   ---------------------------------------------------------------------
   TELL_CLAUDE_ENDPOINT is the web address of the family's Jadon's Maker
   inbox Worker (tools/tell-claude-worker/ in this repo — its README has
   the deploy steps). After the Worker is deployed, paste its address
   between the quotes below. Expected shape once deployed:
       'https://jadon-maker.mr-jwswain.workers.dev'
   Leave it as '' (empty) and the inbox is simply OFF: the box explains
   that in kid-friendly words, and every idea stays saved on this device
   until the endpoint is set and the game is opened again.
   (The site's _headers already allows this address in connect-src.)
   ===================================================================== */
export var TELL_CLAUDE_ENDPOINT = 'https://jadon-maker.mr-jwswain.workers.dev';
export var MAKER_MAX_CHARS = 500;      // longest idea, characters
export var MAKER_SEND_GAP_MS = 10000;  // one send per 10 seconds, max
var LS_MINE = 'jcity.maker.mine';      // [{ id|null, text, when, page, status, etaText }]
var LS_LASTSEND = 'jcity.maker.lastsend';

/* Server statuses -> the words on Jadon's chips. 'queued' is local-only:
   the idea is saved on this device and has not reached the inbox yet. */
var CHIP_TEXT = { queued: 'Sending…', new: 'Received', building: 'Building', live: 'Live!' };
function normStatus(s) {
  if (s === 'done') return 'live';           // older word for the same thing
  return CHIP_TEXT[s] ? s : 'new';
}

export function createMaker(env) {
  var doc = env.doc, $ = env.$;
  var toast = env.toast || function () {};
  var speak = env.say || function () {};   /* BOSS REFINEMENT: the game says the ETA out loud */
  var sfx = env.sfx || function () {};
  var lsGet = env.lsGet, lsSet = env.lsSet;
  var onClose = env.onClose || function () {};

  var mine = lsGet(LS_MINE, []);
  if (!Array.isArray(mine)) mine = [];
  var flushing = false;
  var recog = null, listening = false;

  function endpoint() { return String(TELL_CLAUDE_ENDPOINT || '').trim().replace(/\/+$/, ''); }
  function saveMine() { lsSet(LS_MINE, mine); }

  /* ---------------- small helpers ---------------- */
  function setStatus(msg) { var el = $('makerStatus'); if (el) el.textContent = msg || ''; }
  function showGot(text) {
    var box = $('makerGot'); if (!box) return;
    $('makerGotText').textContent = text;
    box.hidden = false;
  }
  function hideGot() { var box = $('makerGot'); if (box) box.hidden = true; }
  function updateCount() {
    var ta = $('makerText');
    $('makerCount').textContent = ta.value.length + ' / ' + MAKER_MAX_CHARS;
  }

  /* ---------------- my requests list ---------------- */
  function renderList() {
    var list = $('makerList'); if (!list) return;
    while (list.firstChild) list.removeChild(list.firstChild);
    var items = mine.slice().reverse();   // newest first
    $('makerEmpty').hidden = items.length > 0;
    items.forEach(function (item) {
      var li = doc.createElement('li');
      li.className = 'maker__item';
      var top = doc.createElement('div');
      top.className = 'maker__itemtop';
      var chip = doc.createElement('span');
      var st = item.id ? normStatus(item.status) : 'queued';
      chip.className = 'maker__chip maker__chip--' + st;
      chip.textContent = CHIP_TEXT[st];
      var eta = doc.createElement('span');
      eta.className = 'maker__eta';
      eta.textContent = st === 'live' ? 'It is in the game now!'
        : st === 'queued' ? 'Waiting to fly to Muse'
        : (item.etaText ? 'ETA: ' + item.etaText : '');
      top.appendChild(chip);
      top.appendChild(eta);
      var body = doc.createElement('p');
      body.className = 'maker__itemtext';
      body.textContent = item.text;
      li.appendChild(top);
      li.appendChild(body);
      list.appendChild(li);
    });
  }

  /* ---------------- sending ---------------- */
  function postOne(item, cb) {
    var ep = endpoint();
    if (!ep || typeof fetch === 'undefined') { cb(false); return; }
    try {
      fetch(ep + '/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: item.text, when: item.when, page: item.page || 'city' })
      }).then(function (r) {
        return r.ok ? r.json() : null;
      }).then(function (d) {
        if (d && d.id) {
          item.id = d.id;
          item.status = normStatus(d.status || 'new');
          item.etaText = d.etaText || '';
          cb(true);
        } else cb(false);
      }, function () { cb(false); });
    } catch (e) { cb(false); }
  }

  /* Send every queued idea, oldest first, gently spaced (the inbox asks
     for a small gap between posts). Stops at the first failure — nothing
     is dropped, the rest retry on the next boot or panel open. */
  function flushOutbox(announce) {
    if (flushing) return;
    var next = null;
    for (var i = 0; i < mine.length; i++) { if (!mine[i].id) { next = mine[i]; break; } }
    if (!next) return;
    if (!endpoint()) return;   // not switched on yet: ideas stay saved here
    flushing = true;
    postOne(next, function (ok) {
      flushing = false;
      saveMine();
      renderList();
      if (ok) {
        if (announce && next.etaText) {
          showGot('Got it! Muse will build it — usually ready ' + next.etaText + '.');
          speak('Got it, Jadon! Muse is on it — your change will be in the game in ' + next.etaText + '.');
        }
        setTimeout(function () { flushOutbox(announce); }, 2100);
      }
    });
  }

  function refreshStatuses() {
    var ep = endpoint();
    if (!ep || typeof fetch === 'undefined') return;
    mine.forEach(function (item) {
      if (!item.id || normStatus(item.status) === 'live') return;
      try {
        fetch(ep + '/status/' + encodeURIComponent(item.id)).then(function (r) {
          return r.ok ? r.json() : null;
        }).then(function (d) {
          if (d && d.status) {
            item.status = normStatus(d.status);
            if (d.etaText) item.etaText = d.etaText;
            saveMine();
            renderList();
          }
        }, function () { /* offline or asleep: the cached chips stay */ });
      } catch (e) { /* same */ }
    });
  }

  function send() {
    var ta = $('makerText');
    var text = ta.value.replace(/^\s+|\s+$/g, '');
    if (!text) { setStatus('Type your idea, or tap 🎤 Talk and say it out loud!'); ta.focus(); return; }
    var now = Date.now();
    var last = +lsGet(LS_LASTSEND, 0) || 0;
    if (now - last < MAKER_SEND_GAP_MS) {
      setStatus('Give Muse a tiny breather — try again in a few seconds!');
      return;
    }
    lsSet(LS_LASTSEND, now);
    var item = { id: null, text: text.slice(0, MAKER_MAX_CHARS), when: new Date(now).toISOString(), page: 'city', status: 'queued', etaText: '' };
    mine.push(item);
    saveMine();
    ta.value = '';
    updateCount();
    setStatus('');
    renderList();
    sfx('ding');
    if (!endpoint()) {
      showGot('Got it! Your idea is saved on this device. Jadon\u2019s Maker isn\u2019t switched on yet — a grown-up needs to finish the setup, then your ideas can fly to Muse.');
    } else {
      showGot('Got it! Muse will build it. Your idea is flying to Muse now…');
    }
    flushOutbox(true);
    if (endpoint()) toast('Sent to Muse!');
  }

  /* ---------------- speak it ---------------- */
  function speechCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }
  function setSpeakUI() {
    var btn = $('makerSpeak');
    btn.textContent = listening ? '🎤 Listening… tap to stop' : '🎤 Talk';
    btn.classList.toggle('listening', listening);
  }
  function stopSpeak() {
    listening = false;
    if (recog) { try { recog.stop(); } catch (e) { /* already stopped */ } recog = null; }
    setSpeakUI();
  }
  function ta0() {
    var v = $('makerText').value;
    return v && !/\s$/.test(v) ? v + ' ' : v;
  }
  function toggleSpeak() {
    var SR = speechCtor();
    if (!SR) { setStatus('This browser can\u2019t listen — you can type your idea instead!'); return; }
    if (listening) { stopSpeak(); return; }
    try {
      recog = new SR();
      recog.lang = 'en-US';
      recog.interimResults = true;   /* BOSS REFINEMENT: words appear LIVE in the box while he talks */
      var speakBase = ta0();
      recog.maxAlternatives = 1;
      recog.onresult = function (ev) {
        var fin = '', inter = '';
        for (var i = 0; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) fin += ev.results[i][0].transcript;
          else inter += ev.results[i][0].transcript;
        }
        var ta = $('makerText');
        ta.value = (speakBase + fin + inter).slice(0, MAKER_MAX_CHARS);
        updateCount();
        if (fin) setStatus('Heard you! Check the words, then tap Submit.');
      };
      recog.onerror = function (ev) {
        stopSpeak();
        if (ev && ev.error === 'not-allowed') setStatus('The microphone is off — you can type your idea instead!');
        else setStatus('Hmm, I didn\u2019t catch that — try again, or type it!');
      };
      recog.onend = function () { if (listening) { listening = false; recog = null; setSpeakUI(); } };
      recog.start();
      listening = true;
      setSpeakUI();
      setStatus('Listening… say your idea!');
    } catch (e) {
      stopSpeak();
      setStatus('This browser can\u2019t listen — you can type your idea instead!');
    }
  }

  /* ---------------- panel lifecycle ---------------- */
  function open() {
    hideGot();
    setStatus('');
    renderList();
    flushOutbox();
    refreshStatuses();
    var ta = $('makerText');
    if (ta) ta.focus();
  }
  function bind() {
    if (!speechCtor()) {
      var btn = $('makerSpeak');
      btn.title = 'This browser can\u2019t listen — typing works great!';
    }
    setSpeakUI();
    updateCount();
    renderList();
    $('makerText').addEventListener('input', updateCount);
    $('makerSend').addEventListener('click', send);
    $('makerSpeak').addEventListener('click', toggleSpeak);
    $('makerClose').addEventListener('click', function () { stopSpeak(); onClose(); });
    flushOutbox();   // boot retry: anything queued from last time tries now
  }

  return { bind: bind, open: open, flushOutbox: flushOutbox, refreshStatuses: refreshStatuses };
}
