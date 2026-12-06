// Jerica's City — homepage opener + sticky hero video.
// No trackers, no cookies, no third-party code.
//
// OPENER (Boss's flow): the intro video plays clean and full-screen —
// nothing on it but one tiny sound-wave chip in the corner. The song is
// the video's own audio track ("The Ride Does Not Ask").
//   1. On load we TRY autoplay with sound (video.muted = false, then
//      play()). That succeeds only where the browser allows it — mostly
//      returning visitors with high media engagement. Everywhere else
//      the browser rejects it, and we fall back to muted autoplay.
//   2. The FIRST TAP anywhere (or Enter on the chip, or Esc) starts the
//      music at full volume AND reveals the site: the overlay fades out
//      and the same song keeps playing from the hero video on the page
//      underneath, started inside the tap handler so the browser
//      counts it as user-approved sound.
//   3. If the video simply ends (or fails to load), the site reveals
//      too; the hero video then plays muted and the hero's own tiny
//      chip offers the music.
// SITEWOW: whichever way the reveal happened, the FIRST GESTURE ANYWHERE
// on the page — a tap, click or keypress, not just on a chip — turns the
// music on at full volume. Browsers give no way to start sound before
// that first gesture (see CHANGES.md), so the design makes the gesture
// itself invisible: whatever the visitor was already going to do first
// is the thing that starts the song.
// HERO: the revealed homepage leads with the same video, sticky under
// the fixed header. An IntersectionObserver pauses it once the hero has
// scrolled fully past and resumes it when it comes back.
// Reduced-motion visitors skip the cinematic entirely and the hero
// video never plays — its poster frame is the hero image.

const opener = document.getElementById('opener');
const video = document.getElementById('opener-video');
const heroVideo = document.getElementById('hero-video');
const heroChip = document.getElementById('hero-chip');
const heroMedia = document.querySelector('.hero-media');

if (opener && video) {
  const root = document.documentElement;
  let revealed = false;

  const reducedMotion =
    root.dataset.motion === 'reduced' ||
    (root.dataset.motion !== 'full' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  let soundUnlocked = false;
  function playHero(withSound) {
    if (!heroVideo || reducedMotion) return;
    if (withSound) {
      soundUnlocked = true;
      heroVideo.muted = false;
      heroVideo.volume = 1;
    } else if (!soundUnlocked) {
      heroVideo.muted = true;   // no gesture yet: browsers only allow muted
    }
    const syncChip = () => { if (heroChip) heroChip.hidden = !heroVideo.muted; };
    const p = heroVideo.play();
    if (p && p.then) p.then(syncChip).catch(() => { if (heroChip) heroChip.hidden = false; });
    else syncChip();
  }

  function reveal(withSound, focusMain) {
    if (revealed) return;
    revealed = true;
    if (withSound) {
      // The tap starts the music at full volume: hand the song to the
      // hero video on the revealed page at the same timestamp, inside
      // the gesture so the browser counts it as user-approved sound,
      // and silence the overlay while it fades so the two never echo.
      if (heroVideo && video.duration) {
        try { heroVideo.currentTime = Math.min(video.currentTime, Math.max(0, video.duration - 0.1)); } catch (e) { /* metadata not ready */ }
      }
      video.muted = true;
      playHero(true);
    } else {
      playHero(false);
    }
    opener.classList.add('opener--leaving');
    root.classList.remove('opener-lock');
    window.setTimeout(() => {
      video.pause();
      opener.remove();
    }, 950);
    if (focusMain) {
      const main = document.getElementById('main');
      if (main) main.focus({ preventScroll: true });
    }
  }

  if (heroChip) {
    heroChip.addEventListener('click', () => {
      if (!heroVideo) return;
      soundUnlocked = true;
      heroVideo.muted = false;
      heroVideo.volume = 1;
      heroVideo.play().catch(() => {});
      heroChip.hidden = true;
    });
  }

  // SITEWOW: one-gesture unlock for the whole page. While the opener is
  // up, its own pointerdown handler below does the reveal; this listener
  // covers everything after — above all the no-gesture reveal (video end
  // or load failure), where the hero starts muted. The first pointer or
  // key event anywhere unmutes the hero at full volume, exactly once;
  // if the browser still refuses (no engagement yet), the hero chip
  // stays visible as the fallback.
  if (heroVideo && !reducedMotion) {
    const unlock = () => {
      if (soundUnlocked || !heroVideo.muted) {
        document.removeEventListener('pointerdown', unlock, true);
        document.removeEventListener('keydown', unlock, true);
        return;
      }
      soundUnlocked = true;
      heroVideo.muted = false;
      heroVideo.volume = 1;
      heroVideo.play().then(() => {
        if (heroChip) heroChip.hidden = true;
        document.removeEventListener('pointerdown', unlock, true);
        document.removeEventListener('keydown', unlock, true);
      }).catch(() => { soundUnlocked = false; });
    };
    document.addEventListener('pointerdown', unlock, true);
    document.addEventListener('keydown', unlock, true);
  }

  // Pause the hero when it has scrolled fully past; resume on return.
  if (heroVideo && heroMedia && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!revealed || reducedMotion) continue;
        if (e.isIntersecting) playHero(false);
        else heroVideo.pause();
      }
    }, { threshold: 0 });
    io.observe(heroMedia);
  }

  if (reducedMotion) {
    opener.remove();
    if (heroVideo) heroVideo.removeAttribute('autoplay');
  } else {
    root.classList.add('opener-lock');

    // (1) Autoplay-with-sound attempt, muted fallback.
    video.volume = 1;
    video.muted = false;
    const attempt = video.play();
    if (attempt && attempt.catch) {
      attempt.catch(() => {
        video.muted = true;
        video.play().catch(() => {});
      });
    }

    // (2) First tap anywhere = music at full volume + reveal.
    opener.addEventListener('pointerdown', () => reveal(true, false));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') reveal(true, true);
      else if ((event.key === 'Enter' || event.key === ' ') && document.activeElement && document.activeElement.id === 'opener-chip') reveal(true, true);
    });

    // (3) Video end / failure also reveals (hero then plays muted).
    video.addEventListener('ended', () => reveal(false, false));
    video.addEventListener('error', () => reveal(false, false));
    // Safety net: if the video cannot load at all, never trap the visitor
    // on a black screen — reveal the homepage instead.
    window.setTimeout(() => {
      if (!revealed && video.readyState === 0) reveal(false, false);
    }, 6000);
  }
}
