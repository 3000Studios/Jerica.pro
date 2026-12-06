/* /city/ page: the game opener video is the FIRST and ONLY thing seen
   when the page loads (Final touches). The overlay ships visible in the
   HTML with the poster as its background, so the poster paints with the
   first frame — no landing, HUD or world can flash before it. It plays
   (tap anywhere for sound), and when it ends or is skipped it fades to
   reveal the landing; Start then loads the 3D game, which keeps the
   page light until a player actually plays. The ?play=1 deep link still
   starts the game directly (and hides the opener). Reduced-motion
   visitors never get the overlay at all. */
var doc = document, W = window;
var started = false;
var openerDone = false;
var finishOpener = null;

function reducedMotion() {
  var root = doc.documentElement;
  return root.dataset.motion === 'reduced' ||
    (root.dataset.motion !== 'full' &&
      W.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

var gameLoad = null;

/* SITEWOW: load the game module in the background while the opener video
   plays. boot() runs on import and immediately arms its window
   pointerdown/keydown kick (AUDIO.ensure()), so the first tap anywhere
   during the opener — the sound tap, the Skip tap — unlocks the game's
   audio inside a genuine user gesture, and the world is already built
   when the opener ends. */
function loadGame() {
  if (gameLoad) return gameLoad;
  gameLoad = new Promise(function (resolve) {
    var go = function () {
      import('/lib/jadon/jadon-city.js').then(function () { resolve(); }, function (e) {
        var err = doc.getElementById('err');
        err.textContent = '';
        var h = doc.createElement('h2'); h.textContent = 'The game could not load';
        var p = doc.createElement('p'); p.textContent = 'Check your internet connection and try again. (' + (e && e.message ? e.message : 'unknown error') + ')';
        var b = doc.createElement('a'); b.href = '/city/'; b.className = 'btn btn--play'; b.textContent = 'Try again';
        err.append(h, p, b); err.hidden = false;
        doc.getElementById('loader').classList.add('done');
        resolve();
      });
    };
    if (W.JadonLayout) go();
    else W.addEventListener('load', go, { once: true });
  });
  return gameLoad;
}

function showOpener() {
  loadGame();   /* SITEWOW: preload while the opener plays */
  var wrap = doc.getElementById('gameOpener');
  var video = doc.getElementById('gameOpenerVideo');
  if (!wrap || !video || reducedMotion()) {
    if (wrap) wrap.hidden = true;
    openerDone = true;
    return;
  }
  var soundBtn = doc.getElementById('gameOpenerSound');
  var skipBtn = doc.getElementById('gameOpenerSkip');
  var finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    openerDone = true;
    wrap.classList.add('game-opener--leaving');
    try { video.pause(); } catch (e) { /* already stopped */ }
    W.setTimeout(function () {
      wrap.hidden = true;
      wrap.classList.remove('game-opener--leaving');
    }, 480);
  }
  finishOpener = function () {
    // Instant hide for paths that go straight into the game (Play while
    // the opener is somehow still up, ?play=1): no fade to wait on.
    finished = true;
    openerDone = true;
    try { video.pause(); } catch (e) { /* already stopped */ }
    wrap.hidden = true;
    wrap.classList.remove('game-opener--leaving');
  };
  function enableSound() {
    if (video.muted) {
      video.muted = false;
      video.play().catch(function () {});
    }
    if (soundBtn) soundBtn.hidden = true;
  }
  if (soundBtn) soundBtn.addEventListener('click', enableSound);
  wrap.addEventListener('pointerdown', function (event) {
    if (skipBtn && event.target instanceof Element && event.target.closest('#gameOpenerSkip')) return;
    enableSound();
  });
  if (skipBtn) skipBtn.addEventListener('click', finish);
  doc.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !wrap.hidden) finish();
  });
  video.addEventListener('ended', finish);
  video.addEventListener('error', finish);
  // Safety nets: a video that cannot load at all, or one that stalls
  // mid-play, must never trap the player on the opener — reveal instead.
  W.setTimeout(function () {
    if (!finished && video.readyState === 0) finish();
  }, 6000);
  W.setTimeout(function () { if (!finished) finish(); }, 25000);
  // The overlay is already on screen (poster showing); start the film.
  // Sound is attempted first — a returning visitor's browser may allow
  // it; everyone else gets muted playback + the Tap for sound button,
  // and the first tap anywhere turns the sound on (enableSound above).
  video.preload = 'auto';
  video.muted = false;
  var attempt = video.play();
  if (attempt && attempt.catch) {
    attempt.catch(function () {
      video.muted = true;
      if (soundBtn) soundBtn.hidden = false;
      video.play().catch(function () {});
    });
  }
}

function playOpener() {
  // Start pressed: the opener already played on load, so this goes
  // straight to the game. If it is somehow still up, drop it instantly.
  if (!openerDone && finishOpener) finishOpener();
  openerDone = true;
  start();
}

function start() {
  if (started) return;
  started = true;
  var openerEl = doc.getElementById('gameOpener');
  if (openerEl) openerEl.hidden = true;
  openerDone = true;
  doc.body.classList.add('playing');
  var game = doc.getElementById('game');
  game.hidden = false;
  try {
    if (W.matchMedia('(pointer: coarse)').matches && doc.documentElement.requestFullscreen) {
      doc.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(function () {});
    }
  } catch (e) { /* fullscreen is optional */ }
  loadGame();   /* SITEWOW: the module is already loading (or loaded) */
}

function exitGame() {
  if (doc.fullscreenElement && doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
  W.location.href = '/city/';
}

doc.getElementById('playBtn').addEventListener('click', playOpener);
doc.getElementById('exitBtn').addEventListener('click', exitGame);
if (/[?&]play=1\b/.test(W.location.search)) start();
else showOpener();
