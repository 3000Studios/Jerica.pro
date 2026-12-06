/* Jadon's City — PHOTO MODE (Super Builder, Wave 1).
   A free camera + screenshot button: enter from the camera button in
   the HUD row (or the O key), the game freezes Jadon where he stands,
   all the HUD chrome melts away, and you can fly the camera anywhere —
   or flip to Selfie and orbit Jadon himself. The shutter re-renders
   one frame, stamps a little "JADON'S CITY" badge on it and downloads
   the PNG. Photos taken are counted in SAVE.data.super.photos.

   The capture is of the 3D canvas only (that is what a photo is), so
   the HUD never appears in a saved picture. While photo mode is on,
   the city loop feeds this module's camStep instead of cameraStep and
   hands the player INP_EMPTY (see the two-line frame patch). */
import * as THREE from 'three';
var T = THREE;
var doc = typeof document !== 'undefined' ? document : null;
var W = typeof window !== 'undefined' ? window : null;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function createPhoto(ctx, hooks) {
  hooks = hooks || {};
  var P = ctx.player, audio = ctx.audio, camera = ctx.camera;
  var active = false, selfie = false;
  var pos = new T.Vector3(), yaw = 0.4, pitch = 0.28, dist = 3.4;
  var fwd = new T.Vector3(), right = new T.Vector3(), target = new T.Vector3();
  var ui = null, flashEl = null;

  function sfx(name, o) { if (audio && audio.sfx) audio.sfx(name, o || {}); }

  /* ---------------- DOM ---------------- */
  function buildDom() {
    if (!doc || ui) return;
    var app = doc.getElementById('app'); if (!app) return;
    ui = doc.createElement('div');
    ui.id = 'photoUi'; ui.className = 'photoui'; ui.hidden = true;
    ui.innerHTML =
      '<div class="photoui__hint">Drag / mouse to look · move keys or stick to fly · JUMP up · DOWN duck to sink · <b>O</b> or Esc to leave</div>' +
      '<div class="photoui__row">' +
      '<button id="photoSelfie" class="hbtn" type="button">Selfie</button>' +
      '<button id="photoSnap" class="photoui__snap" type="button" aria-label="Take the photo"></button>' +
      '<button id="photoExit" class="hbtn" type="button">Done</button>' +
      '</div>';
    app.appendChild(ui);
    flashEl = doc.createElement('div');
    flashEl.id = 'photoFlash'; flashEl.className = 'photoflash';
    app.appendChild(flashEl);
    ui.querySelector('#photoSnap').addEventListener('click', capture);
    ui.querySelector('#photoExit').addEventListener('click', exit);
    ui.querySelector('#photoSelfie').addEventListener('click', function () { setSelfie(!selfie); });
    var btn = doc.getElementById('photoBtn');
    if (btn) btn.addEventListener('click', function () { toggle(); });
    doc.addEventListener('keydown', onKey, true);
  }
  function onKey(e) {
    if (!e || !e.code) return;
    if (e.code === 'KeyO') { toggle(); if (e.preventDefault) e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); }
    else if (active && e.code === 'Escape') { exit(); if (e.preventDefault) e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); }
  }

  /* ---------------- flow ---------------- */
  function enter() {
    if (active) return;
    if (hooks.canEnter && !hooks.canEnter()) return;
    buildDom();
    var cam = hooks.cam ? hooks.cam() : null;
    if (cam) { yaw = cam.yaw; pitch = cam.pitch; }
    pos.copy(camera.position);
    selfie = false;
    active = true;
    if (doc && doc.body) doc.body.classList.add('photomode');
    if (ui) { ui.hidden = false; var sf = ui.querySelector('#photoSelfie'); if (sf) sf.textContent = 'Selfie'; }
    sfx('ui', { vol: 0.5 });
    if (ctx.hud && ctx.hud.toast) ctx.hud.toast('Photo mode! Fly the camera, then hit the big button. O or Esc to leave.', 3000);
  }
  function exit() {
    if (!active) return;
    active = false;
    if (doc && doc.body) doc.body.classList.remove('photomode');
    if (ui) ui.hidden = true;
    sfx('ui', { vol: 0.4 });
  }
  function toggle() { if (active) exit(); else enter(); }
  function setSelfie(on) {
    selfie = !!on;
    if (ui) { var sf = ui.querySelector('#photoSelfie'); if (sf) sf.textContent = selfie ? 'Free cam' : 'Selfie'; }
    sfx('ui', { vol: 0.4 });
  }

  /* ---------------- camera ---------------- */
  /* Replaces cameraStep while active. inp is the live polled input. */
  function camStep(dt, inp) {
    if (!active || !inp) return;
    var s = hooks.sens ? hooks.sens() : { sens: 1, invert: false };
    yaw -= (inp.lookX || 0) * s.sens;
    pitch = clamp(pitch + (inp.lookY || 0) * s.sens * (s.invert ? -1 : 1), -1.35, 1.35);
    var cp = Math.cos(pitch), sp = Math.sin(pitch);
    fwd.set(Math.sin(yaw) * cp, -sp, Math.cos(yaw) * cp);
    if (selfie) {
      dist = clamp(dist - (inp.moveY || 0) * dt * 4, 2, 7);
      target.set(P.pos.x, P.pos.y + 1.15, P.pos.z);
      pos.copy(target).addScaledVector(fwd, -dist);
      pos.y = Math.max(pos.y, ctx.groundY(pos.x, pos.z) + 0.3);
      camera.position.copy(pos);
      camera.lookAt(target);
      return;
    }
    right.set(fwd.z, 0, -fwd.x).normalize();
    var sp2 = (inp.sprint ? 22 : 7.5) * dt;
    pos.addScaledVector(fwd, (inp.moveY || 0) * sp2);
    pos.addScaledVector(right, (inp.moveX || 0) * sp2);
    if (inp.jumpHeld) pos.y += sp2;
    if (inp.crouchHeld) pos.y -= sp2;
    pos.x = clamp(pos.x, -430, 430); pos.z = clamp(pos.z, -430, 430);
    pos.y = clamp(pos.y, ctx.groundY(pos.x, pos.z) + 0.35, 130);
    camera.position.copy(pos);
    target.copy(pos).add(fwd);
    camera.lookAt(target);
    if (camera.fov !== 58) { camera.fov = 58; camera.updateProjectionMatrix(); }
  }

  /* ---------------- capture ---------------- */
  function capture() {
    if (!active) return;
    if (hooks.renderOnce) hooks.renderOnce();
    var src = ctx.renderer ? ctx.renderer.domElement : null;
    if (!src) return;
    sfx('shutter');
    if (flashEl) { flashEl.classList.remove('go'); void flashEl.offsetWidth; flashEl.classList.add('go'); }
    try {
      var scale = Math.min(1, 1920 / src.width);
      var out = doc.createElement('canvas');
      out.width = Math.round(src.width * scale); out.height = Math.round(src.height * scale);
      var c2 = out.getContext('2d');
      c2.drawImage(src, 0, 0, out.width, out.height);
      var fs = Math.max(18, Math.round(out.width * 0.021));
      c2.font = '800 ' + fs + 'px "Baloo 2", sans-serif';
      var label = "JADON'S CITY";
      var tw = c2.measureText(label).width, pad = fs * 0.7, bh = fs * 1.7, bw = tw + pad * 2, bx = fs * 0.8, by = out.height - bh - fs * 0.8;
      c2.fillStyle = 'rgba(10,12,30,0.62)';
      if (c2.roundRect) { c2.beginPath(); c2.roundRect(bx, by, bw, bh, bh / 2); c2.fill(); } else c2.fillRect(bx, by, bw, bh);
      c2.fillStyle = '#FFD23F';
      c2.textBaseline = 'middle';
      c2.fillText(label, bx + pad, by + bh / 2 + 1);
      var done = function (blob) {
        if (!blob) return;
        var a = doc.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'jadons-city-photo.png';
        doc.body.appendChild(a); a.click();
        setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 4000);
        var sv = hooks.save ? hooks.save() : null;
        if (sv && sv.data) { sv.data.super = sv.data.super || {}; sv.data.super.photos = (sv.data.super.photos | 0) + 1; if (hooks.markDirty) hooks.markDirty(); }
        if (ctx.hud && ctx.hud.toast) ctx.hud.toast('Photo saved! It is in your downloads.', 2600);
      };
      if (out.toBlob) out.toBlob(done, 'image/png');
      else { var a2 = doc.createElement('a'); a2.href = out.toDataURL('image/png'); a2.download = 'jadons-city-photo.png'; doc.body.appendChild(a2); a2.click(); a2.remove(); }
    } catch (e) { if (ctx.hud && ctx.hud.toast) ctx.hud.toast('The camera jammed — try again!', 2200); }
  }

  return {
    enter: enter, exit: exit, toggle: toggle, camStep: camStep, capture: capture, setSelfie: setSelfie,
    get active() { return active; },
    get selfie() { return selfie; },
    _pos: pos
  };
}
