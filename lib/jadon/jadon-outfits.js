/* Jadon's City outfits (Piece 7, RADIO-OUTFITS-SAVE.md §2).
   The hero is a GLB model: outfits retint the clothing materials (matched
   by mesh/material name hints) and bolt on simple procedural accessories
   (cape, cap, goggles, scarf, shades, vest, bow tie) at the model's own
   pivots, so every outfit reads clearly in game. Cosmetic ONLY: an outfit
   never changes a single stat. Unlocks are read from the auto-save
   (quests / missions / badges land in Pieces 8 and 10).
   Nothing touches window/document until an apply/picker call happens. */

/* pieces colours are hex strings; hat/accessory name the bolt-on part. */
export var OUTFITS = [
  { id: 'classic', name: 'City Classic', hint: 'Your everyday city look', top: '#3D8BFF', bottom: '#FF8A3D', shoes: '#FFFFFF', hair: '#6B4423', unlock: { type: 'default' } },
  { id: 'hero', name: 'Hero Suit', hint: 'Cape + star tee. For saving the day', top: '#E8382F', bottom: '#2B4BD8', shoes: '#FFD23F', hair: '#6B4423', accessory: 'cape', cape: '#FFD23F', unlock: { type: 'default' } },
  { id: 'paintpro', name: 'Paint Pro', hint: 'Splattered overalls + goggles', top: '#2ED47A', bottom: '#3D8BFF', shoes: '#FF5CE1', hair: '#6B4423', accessory: 'goggles', unlock: { type: 'quest', ref: 'paint-the-town', label: 'Finish the Paint the Town quest!' } },
  { id: 'racer', name: 'Racer Fit', hint: 'Jacket + checkered cap', top: '#22242E', bottom: '#5A6070', shoes: '#E8382F', hair: '#6B4423', accessory: 'cap', capColor: '#11131C', unlock: { type: 'quest', ref: 'car-swap-meet', label: 'Finish the Great Car Swap Meet quest!' } },
  { id: 'skybuddy', name: 'Sky Buddy', hint: 'Pilot scarf + aviator shades', top: '#7A4FD0', bottom: '#3AD7FF', shoes: '#FFFFFF', hair: '#6B4423', accessory: 'scarf', scarf: '#FFD23F', unlock: { type: 'quest', ref: 'rockets-lost-collar', label: 'Finish Rocket\'s Lost Collar quest!' } },
  { id: 'starlight', name: 'Starlight PJs', hint: 'Glow stars for night adventures', top: '#2B3A8F', bottom: '#2B3A8F', shoes: '#FFD23F', hair: '#6B4423', unlock: { type: 'quest', ref: 'midnight-lighthouse-picnic', label: 'Finish the Midnight Lighthouse Picnic quest!' } },
  { id: 'stopper', name: 'Trouble Stopper', hint: 'Badge vest + whistle', top: '#FFB02E', bottom: '#2B4BD8', shoes: '#22242E', hair: '#6B4423', accessory: 'vest', unlock: { type: 'missions', ref: 3, label: 'Stop 3 bad guys on missions!' } },
  { id: 'grumble', name: 'Grumble Green', hint: 'A very polite bow-tie set', top: '#3E9B4F', bottom: '#6B4423', shoes: '#22242E', hair: '#6B4423', accessory: 'bowtie', unlock: { type: 'quest', ref: 'grumbles-apology-tour', label: 'Finish Grumble\'s Apology Tour quest!' } }
];

export function outfitById(id) {
  for (var i = 0; i < OUTFITS.length; i++) if (OUTFITS[i].id === id) return OUTFITS[i];
  return OUTFITS[0];
}
/* top colours by id — jadon-net tints remote friends' shirts with these. */
export function outfitColors() {
  var m = {};
  OUTFITS.forEach(function (o) { m[o.id] = o.top; });
  return m;
}

/* Is this outfit wearable given the save? Unlock sources (spec §2):
   default | quest done | N bad-guy missions stopped | badge | explicit
   grant list in save.player.unlockedOutfits. */
export function isUnlocked(outfit, save) {
  var u = outfit.unlock || { type: 'default' };
  if (u.type === 'default') return true;
  var p = (save && save.player) || {};
  if (Array.isArray(p.unlockedOutfits) && p.unlockedOutfits.indexOf(outfit.id) >= 0) return true;
  if (u.type === 'quest') {
    var q = save && save.quests && save.quests[u.ref];
    return !!(q && (q.state === 'done' || q.done));
  }
  if (u.type === 'missions') {
    var stopped = (save && save.missions && save.missions.stopped) || {};
    return Object.keys(stopped).length >= (u.ref || 1);
  }
  if (u.type === 'badge') {
    var badges = (save && save.player && save.player.badges) || [];
    return badges.indexOf(u.ref) >= 0;
  }
  return false;
}

/* First-time reaction lines (spec §2): Rocket / a townsfolk says one of
   these the first time they see each new outfit. */
export var REACTIONS = {
  classic: 'Back to classic Jadon!',
  hero: 'WHOA. Cape Jadon!',
  paintpro: 'Those goggles mean BUSINESS.',
  racer: 'Vroom vroom! Cool cap!',
  skybuddy: 'Pilot Jadon, ready for takeoff!',
  starlight: 'Glow-in-the-dark Jadon!',
  stopper: 'The Trouble Stopper is ON DUTY.',
  grumble: 'What a polite bow tie!'
};

/* ---------- applying an outfit to the avatar ----------
   ctx: { THREE, avatar (Group), inner (Group), pivots {head, spine, hips} }
   Materials are cloned once and remembered, so tints never leak into the
   shared GLB materials, and 'classic' restores the factory colours. */
var NAME_HINTS = [
  { re: /(hair|cap|hat|hood)/i, part: 'hair' },
  { re: /(shoe|sneaker|boot|foot|feet)/i, part: 'shoes' },
  { re: /(pant|short|leg|trouser|jean|bottom)/i, part: 'bottom' },
  { re: /(shirt|tee|top|torso|chest|body|jacket|hoodie|sweater|vest|overall)/i, part: 'top' }
];
function partOf(mesh) {
  var names = [mesh.name || '', mesh.material && mesh.material.name || ''];
  for (var n = 0; n < names.length; n++)
    for (var i = 0; i < NAME_HINTS.length; i++)
      if (NAME_HINTS[i].re.test(names[n])) return NAME_HINTS[i].part;
  return null;
}

export function applyOutfit(ctx, outfit) {
  if (!ctx || !ctx.avatar || !outfit) return null;
  var T = ctx.THREE;
  var root = ctx.inner || ctx.avatar;
  if (!root.userData.outfitMats) {
    var mats = [];
    root.traverse(function (o) {
      if (!o.isMesh || !o.material || !o.material.color) return;
      if (Array.isArray(o.material)) return;             // rare in this GLB; leave multi-material meshes alone
      if (!o.userData.ownMat) { o.material = o.material.clone(); o.userData.ownMat = true; }
      mats.push({ mesh: o, mat: o.material, orig: o.material.color.getHex(), part: partOf(o) });
    });
    root.userData.outfitMats = mats;
  }
  root.userData.outfitMats.forEach(function (rec) {
    if (!rec.part) return;
    var col = outfit[rec.part];
    if (col) rec.mat.color.set(col);
  });
  removeAccessories(ctx);
  var acc = outfit.accessory ? buildAccessory(ctx, outfit) : null;
  if (acc) {
    /* pivotFor(name) returns a holder on the model's pivot (counter-scaled
       by the caller, like the blaster holder); fall back to the model root. */
    var parent = (ctx.pivotFor && ctx.pivotFor(acc.attach)) || root;
    parent.add(acc.node);
    root.userData.outfitAcc = acc.node;
  }
  root.userData.outfitId = outfit.id;
  return acc;
}

function removeAccessories(ctx) {
  var root = ctx.inner || ctx.avatar;
  if (root.userData.outfitAcc) {
    var n = root.userData.outfitAcc;
    if (n.parent) n.parent.remove(n);
    root.userData.outfitAcc = null;
  }
}

/* Small primitive accessories, sized for the 1.42 m hero. attach names a
   pivot: 'head' | 'spine' | 'hips' (falls back to the model root). */
function buildAccessory(ctx, outfit) {
  var T = ctx.THREE;
  function mat(color, extra) {
    var o = { color: new T.Color(color), roughness: 0.55 };
    if (extra) for (var k in extra) o[k] = extra[k];
    return new T.MeshStandardMaterial(o);
  }
  function mesh(geo, m, x, y, z) { var q = new T.Mesh(geo, m); q.position.set(x || 0, y || 0, z || 0); q.castShadow = true; return q; }
  var g = new T.Group();
  switch (outfit.accessory) {
    case 'cape': {
      var cape = mesh(new T.BoxGeometry(0.52, 0.78, 0.03), mat(outfit.cape || '#FFD23F'), 0, -0.05, -0.21);
      cape.rotation.x = 0.16; g.add(cape);
      return { node: g, attach: 'spine' };
    }
    case 'cap': {
      var dome = mesh(new T.SphereGeometry(0.155, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(outfit.capColor || '#11131C'), 0, 0.1, 0);
      var brim = mesh(new T.BoxGeometry(0.24, 0.025, 0.16), mat(outfit.capColor || '#11131C'), 0, 0.1, 0.17);
      g.add(dome); g.add(brim);
      return { node: g, attach: 'head' };
    }
    case 'goggles': {
      var strap = mesh(new T.TorusGeometry(0.145, 0.018, 8, 24), mat('#22242E'), 0, 0.1, 0);
      strap.rotation.x = Math.PI / 2 - 0.25; g.add(strap);
      [-0.07, 0.07].forEach(function (x) {
        var lens = mesh(new T.CylinderGeometry(0.05, 0.05, 0.03, 16), mat('#BFEFFF', { roughness: 0.15, metalness: 0.35 }), x, 0.08, 0.135);
        lens.rotation.x = Math.PI / 2; g.add(lens);
      });
      return { node: g, attach: 'head' };
    }
    case 'scarf': {
      var ring = mesh(new T.TorusGeometry(0.11, 0.035, 10, 22), mat(outfit.scarf || '#FFD23F'), 0, -0.12, 0);
      ring.rotation.x = Math.PI / 2; g.add(ring);
      var tail = mesh(new T.BoxGeometry(0.09, 0.22, 0.02), mat(outfit.scarf || '#FFD23F'), 0.1, -0.26, -0.06);
      tail.rotation.z = 0.2; g.add(tail);
      return { node: g, attach: 'spine' };
    }
    case 'shades': {
      [-0.07, 0.07].forEach(function (x) {
        g.add(mesh(new T.BoxGeometry(0.11, 0.07, 0.02), mat('#11131C', { roughness: 0.2, metalness: 0.3 }), x, 0.06, 0.145));
      });
      var scarf = buildAccessory(ctx, { accessory: 'scarf', scarf: '#FFD23F' });
      g.add(scarf.node);
      return { node: g, attach: 'head' };
    }
    case 'vest': {
      var panel = mesh(new T.BoxGeometry(0.44, 0.5, 0.05), mat('#FFB02E'), 0, 0.02, 0.16);
      var badge = mesh(new T.CylinderGeometry(0.045, 0.045, 0.02, 6), mat('#FFD23F', { metalness: 0.6, roughness: 0.3 }), -0.12, 0.14, 0.2);
      badge.rotation.x = Math.PI / 2;
      var whistle = mesh(new T.BoxGeometry(0.05, 0.09, 0.03), mat('#E8E8F0', { metalness: 0.5, roughness: 0.35 }), 0.1, -0.18, 0.19);
      g.add(panel); g.add(badge); g.add(whistle);
      return { node: g, attach: 'spine' };
    }
    case 'bowtie': {
      [-1, 1].forEach(function (s) {
        var wing = mesh(new T.ConeGeometry(0.05, 0.11, 4), mat('#E8382F'), s * 0.055, -0.14, 0.13);
        wing.rotation.z = s * Math.PI / 2; g.add(wing);
      });
      g.add(mesh(new T.BoxGeometry(0.05, 0.05, 0.03), mat('#B01E28'), 0, -0.14, 0.13));
      return { node: g, attach: 'spine' };
    }
  }
  return null;
}
