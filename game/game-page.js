/* /game/ page controller — mirrors Jadon's proven city-page.js pattern:
   PLAY routes through the sunrise cinematic (/game-opener.html?next=game),
   which redirects back here with ?play=1 and auto-starts the game below.
   start() reveals the game shell and dynamically imports the game module,
   which boots on import. ?play=1 deep-links straight into the game.
   The game module shows its own loader/error UI; this file only owns
   the start screen and the import failure path. */
var doc = document, W = window;
var started = false;

function showImportError(e) {
  var err = doc.getElementById('err');
  err.hidden = false;
  err.textContent = '';
  var h = doc.createElement('h2'); h.textContent = 'The game could not load';
  var p = doc.createElement('p');
  p.textContent = 'Check your internet connection and try again. (' +
    (e && e.message ? e.message : 'unknown error') + ')';
  var b = doc.createElement('a'); b.href = '/game/'; b.className = 'btn btn--play';
  b.textContent = 'Try again';
  err.append(h, p, b);
  var loader = doc.getElementById('loader');
  if (loader) loader.classList.add('done');
}

function start() {
  if (started) return;
  started = true;
  var startScreen = doc.getElementById('start');
  if (startScreen) startScreen.hidden = true;
  var game = doc.getElementById('game');
  game.hidden = false;
  doc.body.classList.add('playing');
  try {
    if (W.matchMedia('(pointer: coarse)').matches && doc.documentElement.requestFullscreen) {
      doc.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(function () {});
    }
  } catch (e) { /* fullscreen is optional */ }
  /* Cache discipline (JC-P2-11 lesson): versioned URL, bump ?v= on change.
     ?v=5 (JC-P3-05): cafe signs at eye level, beam/floats moved to the
     cafe SW corner, ground path to the door, signs/awnings/posters/
     billboard on south faces, video loading observable + retried,
     animated screen fallbacks, camera pitch capped. */
  import('/game/jerica-game.js?v=5').catch(showImportError);
}

function exitGame() {
  if (doc.fullscreenElement && doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
  W.location.href = '/city/';
}

/* JC-P3-03: PLAY goes through the sunrise cinematic first; the cinematic
   redirects back here with ?play=1, which auto-starts the game below. */
doc.getElementById('playBtn').addEventListener('click', function () {
  W.location.href = '/game-opener.html?next=game';
});
var exitBtn = doc.getElementById('exitBtn');
if (exitBtn) exitBtn.addEventListener('click', exitGame);
if (/[?&]play=1\b/.test(W.location.search)) start();
