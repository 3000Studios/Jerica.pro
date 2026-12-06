/* Jadon's City — CALL DAD button + voice chat UI (2026-12-05).
   One big button (top-right of the HUD, always visible) that:
     1. rings Dad inside the game when he is already in the friend-code room, and
     2. buzzes Dad's phone through ntfy.sh (free, no account) so he can open the
        game and join with the family friend code.
   The moment Dad connects, a voice channel opens on the SAME PeerJS connection
   the room already uses (see jadon-net.js voice section). Voice only ever
   exists inside a friend-code session, with people who already have the code.
   Nothing is recorded. Push-to-talk is the default for the kid; Dad can switch
   his side to open mic, mute either direction, hang up, or turn voice off
   completely in the Menu — the kid's side cannot override any of that. */

/* =====================================================================
   FAMILY CONFIG — DAD SETS THIS ONE THING, ONCE. THIS IS THE ONLY PLACE.
   ---------------------------------------------------------------------
   NTFY_TOPIC is the family's private ntfy.sh topic string. Dad makes one
   up in the ntfy phone app (a long random string, e.g. a few made-up
   words + numbers), subscribes to it there, and pastes the SAME string
   between the quotes below. Treat it like a house key: anyone who knows
   it can buzz Dad's phone (they still cannot join the game without the
   friend code, and they can never hear or join a voice call).
   Leave it as '' (empty) and the phone push is simply OFF — the in-game
   ring and voice chat still work whenever Dad is in the room.
   ===================================================================== */
export var NTFY_TOPIC = '';
export var NTFY_BASE = 'https://ntfy.sh/';
export var PUSH_MESSAGE = "Jadon is calling you in Jadon's City! Open the game and join with the family friend code.";
export var PUSH_COOLDOWN_MS = 60000;   // one phone buzz per minute, max (the in-game ring has no cooldown)
export var RING_TIMEOUT_MS = 30000;    // an unanswered ring banner gives up after 30 s
export var CALLBACK_WINDOW_MS = 120000; // after pressing CALL DAD, a call back is answered automatically for 2 min
export var JOIN_WATCH_MS = 300000;     // ...and if Dad joins within 5 min of the press, voice opens on connect

export function createCallDad(env) {
  var doc = env.doc, $ = env.$;
  var toast = env.toast || function () {};
  var sfx = env.sfx || function () {};
  var lsGet = env.lsGet, lsSet = env.lsSet;

  var net = null;
  var voiceOn = lsGet('jcity.voice.on', true) !== false;   // Dad's master switch (Menu)
  var openMic = lsGet('jcity.voice.openmic', false) === true; // default: hold-to-talk
  var muted = false, hearing = true;
  var ringIn = null;        // { from, nick, timer, chime }
  var ringOutAt = 0;        // when I last pressed CALL DAD (arms auto-answer + join watch)
  var inVoice = false;
  var meter = null;         // { raf, ac, an }

  function net_() { return net || (env.getNet ? env.getNet() : null); }
  function inSession(n) { return !!(n && n.state !== 'off' && n.state !== 'connecting'); }
  function applyVoiceCfg() {
    var n = net_();
    if (n && n.voiceConfigure) n.voiceConfigure({ enabled: voiceOn, ptt: !openMic, muted: muted, hearing: hearing });
  }

  /* ---------------- the button ---------------- */
  function press() {
    var n = net_();
    var session = inSession(n) && n.playerCount() > 1;
    if (session) n.send('vring');
    ringOutAt = Date.now();
    var pushed = sendPush();
    if (session && pushed) toast('Calling Dad — ringing in the game and on his phone!');
    else if (session) toast('Calling Dad in the game!');
    else if (pushed) toast("Dad's phone bell is ringing! He can join with the friend code.");
    else if (NTFY_TOPIC) toast("The phone bell didn't ring this time — Dad can join with the friend code any time!");
    else toast('Dad can join with the friend code any time!');
    showCalling();
    sfx('ding');
  }

  function sendPush() {
    var topic = String(NTFY_TOPIC || '').trim();
    if (!topic || typeof fetch === 'undefined') return false;
    var last = +lsGet('jcity.calldad.lastpush', 0) || 0;
    if (Date.now() - last < PUSH_COOLDOWN_MS) return false; // already buzzed in the last minute
    lsSet('jcity.calldad.lastpush', Date.now());
    try {
      fetch(NTFY_BASE + encodeURIComponent(topic), {
        method: 'POST',
        body: PUSH_MESSAGE,
        headers: { 'Title': "Jadon is calling! (Jadon's City)", 'Tags': 'telephone_receiver,video_game', 'Priority': 'high' }
      }).then(function (r) {
        if (!r || !r.ok) toast("Dad didn't pick up the phone bell — he can join with the friend code any time!");
      }, function () {
        toast("Dad didn't pick up the phone bell — he can join with the friend code any time!");
      });
    } catch (e) { return false; }
    return true;
  }

  /* ---------------- incoming ring ---------------- */
  function startRingIn(from, nick) {
    if (ringIn || inVoice) return;
    stopRingIn();
    ringIn = { from: from, nick: nick || 'Jadon' };
    $('callBannerText').textContent = (nick || 'Jadon').toUpperCase() + ' IS CALLING!';
    $('callBanner').hidden = false;
    sfx('ding');
    ringIn.chime = setInterval(function () { sfx('ding'); }, 2200);
    ringIn.timer = setTimeout(function () {
      var who = ringIn ? ringIn.nick : 'Jadon';
      stopRingIn();
      var n = net_(); if (n && n.voiceDecline) n.voiceDecline();
      toast('Missed call from ' + who + '.');
    }, RING_TIMEOUT_MS);
  }
  function stopRingIn() {
    if (!ringIn) { var b = $('callBanner'); if (b) b.hidden = true; return; }
    clearTimeout(ringIn.timer);
    clearInterval(ringIn.chime);
    ringIn = null;
    $('callBanner').hidden = true;
  }
  function answer() {
    var n = net_();
    var from = ringIn ? ringIn.from : null;
    stopRingIn();
    sfx('ding');   /* SOUND piece: call connected */
    if (!n) return;
    ringOutAt = Date.now(); // arm auto-answer for a call-back, too
    var st = n.voiceState ? n.voiceState() : { pending: [] };
    if (st.pending && st.pending.length) n.voiceAnswer();
    else if (from) n.voiceCall(from);
  }
  function dismiss() {
    var n = net_();
    stopRingIn();
    if (n && n.voiceDecline) n.voiceDecline();
  }

  /* ---------------- voice bar UI ---------------- */
  var callingTimer = null;
  function showCalling() {
    $('voiceBar').hidden = false;
    $('voiceChip').textContent = '📞 Calling Dad…';
    $('pttBtn').hidden = true;
    clearTimeout(callingTimer);
    callingTimer = setTimeout(function () { if (!inVoice) hideVoice(); }, 45000);
  }
  function showVoice(nick) {
    clearTimeout(callingTimer);
    $('voiceBar').hidden = false;
    $('voiceChip').textContent = '🎉 ' + (nick || 'Dad') + "'s here!";
    $('pttBtn').hidden = openMic;
    $('voiceMuteBtn').textContent = muted ? 'Unmute me' : 'Mute me';
    $('voiceHearBtn').textContent = hearing ? 'Speaker: on' : 'Speaker: off';
    startMeter();
  }
  function hideVoice() {
    $('voiceBar').hidden = true;
    stopMeter();
  }
  function startMeter() {
    stopMeter();
    var n = net_();
    var st = n && n.voiceState ? n.voiceState() : null;
    var stream = st && st.stream;
    var dots = doc.querySelectorAll('#voiceMeter i');
    if (!stream || !dots.length) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ac = new AC();
      var an = ac.createAnalyser();
      an.fftSize = 256;
      ac.createMediaStreamSource(stream).connect(an);
      var data = new Uint8Array(an.frequencyBinCount);
      meter = { raf: 0, ac: ac, an: an };
      var tick = function () {
        if (!meter) return;
        an.getByteTimeDomainData(data);
        var peak = 0;
        for (var i = 0; i < data.length; i++) { var d = Math.abs(data[i] - 128) / 128; if (d > peak) peak = d; }
        for (var j = 0; j < dots.length; j++) {
          var on = peak > 0.04 + j * 0.16;
          dots[j].style.transform = on ? 'scale(1.5)' : 'scale(1)';
          dots[j].style.opacity = on ? '1' : '.35';
        }
        meter.raf = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) { meter = null; /* the dots just stay still — CSS keeps them dancing gently */ }
  }
  function stopMeter() {
    if (!meter) return;
    cancelAnimationFrame(meter.raf);
    try { meter.ac.close(); } catch (e) { /* ignore */ }
    meter = null;
  }

  /* ---------------- net events ---------------- */
  function onNetEvent(ev) {
    var n = net_();
    if (!ev || !n) return;
    switch (ev.type) {
      case 'vring':
        // Dad's screen (or any room member's): ring! Unless it is my own ring.
        if (!inVoice) startRingIn(ev.from, ev.nick);
        break;
      case 'voice-incoming':
        if (ringOutAt && Date.now() - ringOutAt < CALLBACK_WINDOW_MS) { n.voiceAnswer(); } // I called, they called back
        else if (ringIn && ringIn.from === ev.from) { /* banner already up; ANSWER answers the pending call */ }
        else startRingIn(ev.from, ev.nick);
        break;
      case 'join':
        // Dad just walked into the room after my CALL DAD press: open voice (spec step 4).
        if (ringOutAt && Date.now() - ringOutAt < JOIN_WATCH_MS && !inVoice) {
          var id = ev.id;
          setTimeout(function () { var nn = net_(); if (nn && !inVoice) nn.voiceCall(id); }, 600);
        }
        break;
      case 'voice-on':
        inVoice = true;
        ringOutAt = 0;
        stopRingIn();
        showVoice(ev.nick);
        break;
      case 'voice-off': {
        var st = n.voiceState ? n.voiceState() : { active: false };
        if (!st.active) { inVoice = false; hideVoice(); }
        break;
      }
      case 'vend':
        toast('Call ended.');
        break;
      case 'voice-mic-denied':
        sfx('denied', { vol: 0.5 });   /* SOUND piece */
        toast("Voice needs the microphone — you can still play together!");
        hideVoice();
        break;
      case 'voice-failed':
        sfx('denied', { vol: 0.5 });   /* SOUND piece */
        toast("Voice couldn't connect — you can still play together!");
        break;
      case 'state':
        if (ev.state === 'off') { if (inVoice) sfx('pop', { vol: 0.35 }); inVoice = false; ringOutAt = 0; stopRingIn(); hideVoice(); }   /* SOUND piece: call ended */
        break;
    }
  }

  /* ---------------- wiring ---------------- */
  function setNet(n) {
    if (!n || net === n) return;
    net = n;
    n.onEvent(onNetEvent);
    applyVoiceCfg();
  }
  function bind() {
    $('callDadBtn').addEventListener('click', press);
    $('callAnswer').addEventListener('click', answer);
    $('callDismiss').addEventListener('click', dismiss);
    $('voiceEndBtn').addEventListener('click', function () {
      var n = net_();
      ringOutAt = 0;
      if (n && n.voiceHangup) n.voiceHangup();
      inVoice = false;
      hideVoice();
    });
    $('voiceMuteBtn').addEventListener('click', function () {
      muted = !muted;
      $('voiceMuteBtn').textContent = muted ? 'Unmute me' : 'Mute me';
      applyVoiceCfg();
    });
    $('voiceHearBtn').addEventListener('click', function () {
      hearing = !hearing;
      $('voiceHearBtn').textContent = hearing ? 'Speaker: on' : 'Speaker: off';
      applyVoiceCfg();
    });
    var ptt = $('pttBtn');
    var talk = function (on) { return function (e) { if (e && e.preventDefault) e.preventDefault(); var n = net_(); if (n && n.voiceConfigure) n.voiceConfigure({ talking: on }); ptt.classList.toggle('talking', on); }; };
    ptt.addEventListener('pointerdown', talk(true));
    ptt.addEventListener('pointerup', talk(false));
    ptt.addEventListener('pointerleave', talk(false));
    ptt.addEventListener('pointercancel', talk(false));
    $('voiceOnBtn').addEventListener('click', function () {
      voiceOn = !voiceOn;
      lsSet('jcity.voice.on', voiceOn);
      $('voiceOnBtn').textContent = voiceOn ? 'Voice chat: on' : 'Voice chat: off';
      if (!voiceOn) { inVoice = false; hideVoice(); }
      applyVoiceCfg();
    });
    $('voiceOnBtn').textContent = voiceOn ? 'Voice chat: on' : 'Voice chat: off';
    $('voiceModeBtn').addEventListener('click', function () {
      openMic = !openMic;
      lsSet('jcity.voice.openmic', openMic);
      $('voiceModeBtn').textContent = openMic ? 'Voice: open mic' : 'Voice: hold to talk';
      $('pttBtn').hidden = openMic || !inVoice;
      applyVoiceCfg();
    });
    $('voiceModeBtn').textContent = openMic ? 'Voice: open mic' : 'Voice: hold to talk';
  }

  return { bind: bind, setNet: setNet, onNetEvent: onNetEvent, press: press };
}
