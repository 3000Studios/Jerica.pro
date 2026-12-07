/* Jerica's City — JC-P3-06 CUSTOMIZE (character customization).
   Very detailed dress-up with a LIVE PREVIEW on Jerica: every tap
   re-skins the live avatar in the game world immediately (same
   approach as the base game's skinJerica — recolor by mesh-name
   groups, rebuild the 'hair' group for style changes, bolt-on
   overlay meshes for hats / glasses / backpack / jewelry / jacket).
   Buying reuses the shop's purchase() — one purchase path, in-game
   coins only, never real money. Defaults match JERICA_SPEC exactly
   (pink hoodie, purple skirt, white shoes, pink ponytail) so existing
   players see no change until they customize.
   HOSTING (phone addendum 2026-12-07): the PHONE is the primary home.
   phone.js calls openCustomize(containerEl) and the UI renders INTO
   that container. openCustomize() with no argument opens the
   standalone floating panel (HUD "Dress Up" button + the shop's
   Clothes tab). closeCustomize() unmounts from whichever host is
   active. ES module, Node-safe (no THREE import at top level —
   THREE comes from ctx.THREE). init() never throws. */
import { purchase, ensureSave } from './shop.js';
/* JC-BUILD T3: the Ride tab reuses the Jeep + skateboard catalogs
   (one source of truth for ids/prices/colours) and buys through the
   same purchase() path as clothing. */
import { JEEP_PAINTS, JEEP_RIMS, JEEP_SPEAKERS, ensureJeepSave } from './jeep.js';
import { DECKS, ownsDeck, effectiveDeck } from './skateboard.js';

/* ---------------- catalogs ----------------
   Every item: { id, name, price (coins), emoji }. Price 0 = default /
   free — always owned. Clothing ids are stored in save.inventory
   when bought; worn ids live in save.look. */
export var TOPS = [
  { id: 'top-pink-hoodie', name: 'Pink Hoodie', type: 'hoodie', color: '#FF5DA2', price: 0, emoji: '💗' },
  { id: 'top-blue-hoodie', name: 'Blue Hoodie', type: 'hoodie', color: '#3D8BFF', price: 40, emoji: '💙' },
  { id: 'top-sunny-tee', name: 'Sunny Tee', type: 'tee', color: '#FFD21F', price: 35, emoji: '☀️' },
  { id: 'top-mint-sweater', name: 'Mint Sweater', type: 'sweater', color: '#7FE3B0', price: 45, emoji: '🌿' },
  { id: 'top-star-vest', name: 'Star Vest', type: 'vest', color: '#7B2FBE', price: 50, emoji: '⭐' },
  { id: 'top-rainbow-hoodie', name: 'Rainbow Hoodie', type: 'hoodie', color: '#FF7A59', price: 80, emoji: '🌈' }
];

export var BOTTOMS = [
  { id: 'bot-purple-skirt', name: 'Purple Skirt', type: 'skirt', color: '#7B2FBE', price: 0, emoji: '💜' },
  { id: 'bot-blue-jeans', name: 'Blue Jeans', type: 'jeans', color: '#2B4A8C', price: 45, emoji: '👖' },
  { id: 'bot-pink-pants', name: 'Pink Pants', type: 'pants', color: '#FF5DA2', price: 40, emoji: '🩷' },
  { id: 'bot-star-shorts', name: 'Star Shorts', type: 'shorts', color: '#FFD21F', price: 30, emoji: '⭐' },
  { id: 'bot-leggings', name: 'Sparkle Leggings', type: 'leggings', color: '#3A2A4A', price: 35, emoji: '✨' },
  { id: 'bot-denim-skirt', name: 'Denim Skirt', type: 'skirt', color: '#4A6A9A', price: 50, emoji: '👗' }
];

export var SHOES = [
  { id: 'shoe-white', name: 'White Sneakers', color: '#FFFFFF', price: 0, emoji: '🤍' },
  { id: 'shoe-pink', name: 'Pink Sneakers', color: '#FF5DA2', price: 25, emoji: '🩷' },
  { id: 'shoe-purple', name: 'Purple Sneakers', color: '#7B2FBE', price: 25, emoji: '💜' },
  { id: 'shoe-blue', name: 'Blue Sneakers', color: '#3D8BFF', price: 25, emoji: '💙' },
  { id: 'shoe-gold', name: 'Gold Sneakers', color: '#FFD21F', price: 60, emoji: '⭐' },
  { id: 'shoe-rainbow', name: 'Rainbow Sneakers', color: '#FF7A59', price: 70, emoji: '🌈' }
];

export var JACKETS = [
  { id: 'jacket-none', name: 'No Jacket', color: '', price: 0, emoji: '🚫' },
  { id: 'jacket-denim', name: 'Denim Jacket', color: '#4A6A9A', price: 60, emoji: '🧥' },
  { id: 'jacket-leather', name: 'Cool Leather Jacket', color: '#2A2A30', price: 90, emoji: '🖤' },
  { id: 'jacket-puffer', name: 'Puffy Puffer', color: '#FF8FB0', price: 80, emoji: '🧣' },
  { id: 'jacket-raincoat', name: 'Sunny Raincoat', color: '#FFD21F', price: 55, emoji: '🌧️' }
];

export var HAIR_STYLES = [
  { id: 'hair-ponytail', name: 'Ponytail', style: 'ponytail', price: 0, emoji: '🎀' },
  { id: 'hair-bun', name: 'Bun', style: 'bun', price: 30, emoji: '🍩' },
  { id: 'hair-pigtails', name: 'Pigtails', style: 'pigtails', price: 40, emoji: '🎀' },
  { id: 'hair-curly', name: 'Curly', style: 'curly', price: 35, emoji: '🌀' },
  { id: 'hair-spiky', name: 'Spiky', style: 'spiky', price: 30, emoji: '⚡' },
  { id: 'hair-bob', name: 'Bob', style: 'bob', price: 40, emoji: '💇' },
  { id: 'hair-long', name: 'Long Hair', style: 'long', price: 45, emoji: '💁' },
  { id: 'hair-braids', name: 'Braids', style: 'braids', price: 50, emoji: '🪢' }
];

export var HAIR_COLORS = [
  { id: 'hc-pink', name: 'Bubblegum Pink', color: '#FF5DA2', price: 0, emoji: '🩷' },
  { id: 'hc-black', name: 'Midnight Black', color: '#191008', price: 20, emoji: '🖤' },
  { id: 'hc-brown', name: 'Chocolate Brown', color: '#6B4423', price: 20, emoji: '🤎' },
  { id: 'hc-blonde', name: 'Sunny Blonde', color: '#F2D06B', price: 25, emoji: '💛' },
  { id: 'hc-red', name: 'Cherry Red', color: '#C22A2A', price: 25, emoji: '❤️' },
  { id: 'hc-blue', name: 'Ocean Blue', color: '#3D7BFF', price: 30, emoji: '💙' },
  { id: 'hc-purple', name: 'Grape Purple', color: '#7B2FBE', price: 30, emoji: '💜' },
  { id: 'hc-silver', name: 'Silver Shine', color: '#D8D8E0', price: 40, emoji: '🤍' }
];

export var SKIN_TONES = [
  { id: 'skin-tan', name: 'Warm Tan', color: '#F1C27D', price: 0, emoji: '☀️' },
  { id: 'skin-fair', name: 'Fair', color: '#FFDFC4', price: 0, emoji: '🌸' },
  { id: 'skin-honey', name: 'Honey', color: '#E8B08A', price: 0, emoji: '🍯' },
  { id: 'skin-amber', name: 'Amber', color: '#C68642', price: 0, emoji: '🧡' },
  { id: 'skin-brown', name: 'Brown', color: '#8D5524', price: 0, emoji: '🤎' },
  { id: 'skin-deep', name: 'Deep Brown', color: '#6F4420', price: 0, emoji: '🤎' }
];

export var HATS = [
  { id: 'hat-none', name: 'No Hat', kind: 'none', color: '', price: 0, emoji: '🚫' },
  { id: 'hat-cap', name: 'Star Cap', kind: 'cap', color: '#FF5DA2', price: 30, emoji: '🧢' },
  { id: 'hat-beanie', name: 'Cozy Beanie', kind: 'beanie', color: '#7B2FBE', price: 25, emoji: '🎩' },
  { id: 'hat-crown', name: 'Sparkle Crown', kind: 'crown', color: '#FFD21F', price: 100, emoji: '👑' },
  { id: 'hat-bow', name: 'Big Bow', kind: 'bow', color: '#FF2DAA', price: 35, emoji: '🎀' },
  { id: 'hat-flower', name: 'Flower Crown', kind: 'flower', color: '#FF8FB0', price: 45, emoji: '🌸' },
  { id: 'hat-headband', name: 'Star Headband', kind: 'headband', color: '#3D8BFF', price: 20, emoji: '🎧' }
];

export var GLASSES = [
  { id: 'glasses-none', name: 'No Glasses', kind: 'none', color: '', price: 0, emoji: '🚫' },
  { id: 'glasses-round', name: 'Round Glasses', kind: 'round', color: '#BFE8FF', price: 30, emoji: '👓' },
  { id: 'glasses-square', name: 'Square Glasses', kind: 'square', color: '#BFE8FF', price: 30, emoji: '🤓' },
  { id: 'glasses-shades', name: 'Cool Shades', kind: 'shades', color: '#101014', price: 40, emoji: '😎' },
  { id: 'glasses-heart', name: 'Heart Glasses', kind: 'heart', color: '#FF8FB0', price: 45, emoji: '💗' },
  { id: 'glasses-star', name: 'Star Glasses', kind: 'star', color: '#FFD21F', price: 50, emoji: '⭐' }
];

export var BACKPACKS = [
  { id: 'pack-none', name: 'No Backpack', color: '', price: 0, emoji: '🚫' },
  { id: 'pack-pink', name: 'Pink Backpack', color: '#FF5DA2', price: 50, emoji: '🎒' },
  { id: 'pack-purple', name: 'Purple Backpack', color: '#7B2FBE', price: 50, emoji: '🎒' },
  { id: 'pack-blue', name: 'Blue Backpack', color: '#3D8BFF', price: 50, emoji: '🎒' },
  { id: 'pack-rainbow', name: 'Rainbow Backpack', color: '#FF7A59', price: 80, emoji: '🌈' },
  { id: 'pack-star', name: 'Star Backpack', color: '#FFD21F', price: 70, emoji: '⭐' }
];

export var JEWELRY = [
  { id: 'jewel-none', name: 'No Jewelry', kind: 'none', color: '', price: 0, emoji: '🚫' },
  { id: 'jewel-gold', name: 'Gold Set', kind: 'gold', color: '#FFD21F', price: 60, emoji: '✨' },
  { id: 'jewel-crystal', name: 'Crystal Set', kind: 'crystal', color: '#7FE3F0', price: 70, emoji: '💎' },
  { id: 'jewel-star', name: 'Star Set', kind: 'star', color: '#FF5DA2', price: 55, emoji: '⭐' },
  { id: 'jewel-pearl', name: 'Pearl Set', kind: 'pearl', color: '#FFFFFF', price: 65, emoji: '⚪' }
];

/* look key -> catalog. Worn item ids are stored in save.look. */
export var SLOTS = [
  { key: 'top', label: 'Tops', tab: 'outfit', list: TOPS },
  { key: 'bottom', label: 'Bottoms', tab: 'outfit', list: BOTTOMS },
  { key: 'shoes', label: 'Shoes', tab: 'outfit', list: SHOES },
  { key: 'jacket', label: 'Jackets', tab: 'outfit', list: JACKETS },
  { key: 'hairStyle', label: 'Hair Styles', tab: 'hair', list: HAIR_STYLES },
  { key: 'hairColor', label: 'Hair Colors', tab: 'hair', list: HAIR_COLORS },
  { key: 'skin', label: 'Skin Tones', tab: 'skin', list: SKIN_TONES },
  { key: 'hat', label: 'Hats', tab: 'extras', list: HATS },
  { key: 'glasses', label: 'Glasses', tab: 'extras', list: GLASSES },
  { key: 'backpack', label: 'Backpacks', tab: 'extras', list: BACKPACKS },
  { key: 'jewelry', label: 'Jewelry', tab: 'extras', list: JEWELRY }
];

export var TABS = [
  { id: 'outfit', label: '👗 Outfit' },
  { id: 'hair', label: '💇 Hair' },
  { id: 'skin', label: '✨ Skin' },
  { id: 'extras', label: '🎒 Extras' },
  { id: 'ride', label: '🚙 Ride' }
];

/* ---------------- free colour tints (JC-BUILD T3) ----------------
   The mesh-group recolor engine (setColor) already takes any hex,
   so owned tops/bottoms can be re-tinted for FREE. The tint is a
   per-slot override persisted as save.look.tints = { top, bottom }
   (a hex string, or null = the item's own colour). */
export var TINT_SWATCHES = [
  { name: 'Item colour', value: null },
  { name: 'Bubblegum', value: '#ff5da2' },
  { name: 'Cherry', value: '#e83a3a' },
  { name: 'Sunset', value: '#ff7a1a' },
  { name: 'Sunny', value: '#ffd21f' },
  { name: 'Mint', value: '#7fe3b0' },
  { name: 'Sky', value: '#3d8bff' },
  { name: 'Grape', value: '#7b2fbe' },
  { name: 'Midnight', value: '#2a2a30' },
  { name: 'Snow', value: '#ffffff' }
];

export function isTint(v) {
  return v === null || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v));
}

/* The colour a slot actually renders: tint wins, else the item's
   own colour. Pure — unit-tested. */
export function effectiveColor(item, tint) {
  if (isTint(tint) && tint) return tint;
  return (item && item.color) || '#ffffff';
}

/* ---------------- Ride tab catalogs (JC-BUILD T3) ----------------
   Jeep paint / rims / speaker lights persist as save.jeep.custom
   ids; the deck pickers persist as save.board.deck. */
export var RIDE_SECTIONS = [
  { key: 'paint', label: '🚙 Jeep Paint', kind: 'jeep', list: JEEP_PAINTS },
  { key: 'rims', label: '✨ Jeep Rims', kind: 'jeep', list: JEEP_RIMS },
  { key: 'speaker', label: '🔊 Speaker Lights', kind: 'jeep', list: JEEP_SPEAKERS },
  { key: 'deck', label: '🛹 Board Decks', kind: 'deck', list: DECKS }
];

export function rideSectionFor(key) {
  for (var i = 0; i < RIDE_SECTIONS.length; i++) if (RIDE_SECTIONS[i].key === key) return RIDE_SECTIONS[i];
  return null;
}

/* Defaults = JERICA_SPEC: pink hoodie, purple skirt, white shoes,
   pink ponytail, warm tan skin, nothing else. */
export var DEFAULT_LOOK = {
  top: 'top-pink-hoodie', bottom: 'bot-purple-skirt', shoes: 'shoe-white',
  jacket: 'jacket-none', hairStyle: 'hair-ponytail', hairColor: 'hc-pink',
  skin: 'skin-tan', hat: 'hat-none', glasses: 'glasses-none',
  backpack: 'pack-none', jewelry: 'jewel-none'
};

export function findIn(list, id) {
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}

export function slotFor(key) {
  for (var i = 0; i < SLOTS.length; i++) if (SLOTS[i].key === key) return SLOTS[i];
  return null;
}

export function ensureLook(ctx) {
  var s = ensureSave(ctx);
  if (!s) return null;
  if (!s.look || typeof s.look !== 'object') s.look = {};
  var look = s.look;
  var keys = Object.keys(DEFAULT_LOOK);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var slot = slotFor(k);
    if (typeof look[k] !== 'string' || !slot || !findIn(slot.list, look[k])) look[k] = DEFAULT_LOOK[k];
  }
  /* T3: free tint overrides (additive — old saves get nulls) */
  if (!look.tints || typeof look.tints !== 'object') look.tints = { top: null, bottom: null };
  if (!isTint(look.tints.top)) look.tints.top = null;
  if (!isTint(look.tints.bottom)) look.tints.bottom = null;
  return look;
}

export function getLook(ctx) { return ensureLook(ctx); }

export function isOwned(ctx, item) {
  if (!item) return false;
  if (item.price === 0) return true; /* defaults + freebies are always owned */
  var s = ensureSave(ctx);
  return !!s && s.inventory.indexOf(item.id) !== -1;
}

/* ---------------- live re-skin engine ----------------
   Works on ctx.G.jerica (built by buildPerson, textured by
   skinJerica). Mesh-name groups mirror skinJerica's HOODIE_PARTS. */
var TOP_NAMES = ['torso', 'shoulders', 'hood', 'kangarooPocket', 'sleeve', 'forearm', 'shoulderBall', 'elbowBall', 'cuffArm', 'jacketPanel', 'pocket', 'pocketFlap', 'seam', 'collar', 'waistSeam'];
var BOTTOM_NAMES = ['skirt', 'pantsPelvis', 'pelvis', 'pantsThigh', 'pantsShin', 'legThigh', 'legShin', 'cuff'];
var SHOE_NAMES = ['shoe', 'heelCounter'];
var SKIN_NAMES = ['skull', 'jaw', 'nose', 'palm', 'finger', 'thumb'];
var _appliedSkin = '#F1C27D';
var _appliedHair = '#FF5DA2';

function hexOf(color) {
  try { return ('#' + color.getHexString()).toLowerCase(); } catch (e) { return ''; }
}

function snapshot(mesh) {
  if (!mesh.userData) mesh.userData = {};
  if (!mesh.userData._lookOrig && mesh.material) {
    mesh.userData._lookOrig = {
      map: mesh.material.map || null,
      color: mesh.material.color ? mesh.material.color.getHex() : 0xffffff
    };
  }
}

/* Recolor one mesh. If the mesh still carries its original procedural
   texture AND the new color is that group's default, restore the
   texture; otherwise go flat in the chosen color. Materials with a
   map are cloned first (they are shared in the character cache). */
function setColor(mesh, hex, defaultHex) {
  if (!mesh || !mesh.material || !mesh.material.color) return;
  snapshot(mesh);
  var orig = mesh.userData._lookOrig;
  var want = String(hex || '#ffffff').toLowerCase();
  var def = String(defaultHex || '').toLowerCase();
  try {
    if (orig.map && want === def) {
      mesh.material.map = orig.map;
      mesh.material.color.set(orig.color);
    } else {
      if (mesh.material.map) mesh.material = mesh.material.clone();
      mesh.material.map = null;
      mesh.material.color.set(hex);
    }
    mesh.material.needsUpdate = true;
  } catch (e) { /* one bad mesh must never break the avatar */ }
}

function findMesh(root, name) {
  var found = null;
  root.traverse(function (o) { if (!found && o.name === name) found = o; });
  return found;
}

function findGroup(root, name) {
  var found = null;
  root.traverse(function (o) { if (!found && o.isGroup && o.name === name) found = o; });
  return found;
}

function clearGroup(group, T) {
  if (!group) return;
  while (group.children.length) {
    var ch = group.children.pop();
    try { if (ch.geometry && ch.geometry.dispose) ch.geometry.dispose(); } catch (e) { /* ignore */ }
  }
}

function removeNamed(parent, name) {
  if (!parent) return;
  for (var i = parent.children.length - 1; i >= 0; i--) {
    if (parent.children[i].name === name) parent.remove(parent.children[i]);
  }
}

function mesh(T, geo, mat, x, y, z, parent, name) {
  var m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (name) m.name = name;
  m.castShadow = true;
  if (parent) parent.add(m);
  return m;
}

/* Hair rebuild — mirrors buildHair() geometry in jadon-characters.js
   (dome + style extras + side coverage). hr comes from the skull
   mesh so it matches the built avatar exactly. */
function rebuildHair(T, jerica, look) {
  var pivots = jerica.userData && jerica.userData.pivots;
  var head = pivots && pivots.head;
  if (!head) return false;
  var skull = findMesh(jerica, 'skull');
  var hr = 0.1;
  try {
    if (skull && skull.geometry && skull.geometry.parameters && skull.geometry.parameters.radius) hr = skull.geometry.parameters.radius;
  } catch (e) { /* keep fallback */ }
  var hairG = findGroup(head, 'hair');
  if (!hairG) { hairG = new T.Group(); hairG.name = 'hair'; head.add(hairG); }
  clearGroup(hairG, T);
  var hc = findIn(HAIR_COLORS, look.hairColor) || HAIR_COLORS[0];
  var top = findIn(TOPS, look.top) || TOPS[0];
  var hat = findIn(HATS, look.hat) || HATS[0];
  var style = (findIn(HAIR_STYLES, look.hairStyle) || HAIR_STYLES[0]).style;
  var hairM = new T.MeshStandardMaterial({ color: hc.color, roughness: 0.85 });
  var accentM = new T.MeshStandardMaterial({ color: top.color, roughness: 0.6 });
  var TAU = Math.PI * 2;
  var dome = mesh(T, new T.SphereGeometry(hr * 1.03, 14, 10, 0, TAU, 0, Math.PI * (hat.kind !== 'none' ? 0.38 : 0.46)), hairM, 0, hr * 1.12, -hr * 0.07, hairG, 'hairDome');
  dome.scale.set(0.97, 1.06, 1.0);
  var s;
  for (s = -1; s <= 1; s += 2) {
    var side = mesh(T, new T.SphereGeometry(hr * 0.4, 8, 6), hairM, s * hr * 0.88, hr * 1.05, -hr * 0.05, hairG);
    side.scale.set(0.4, 0.95, 0.9);
  }
  if (hat.kind !== 'none') { _appliedHair = hc.color; return true; } /* hat hides the styled top */
  if (style === 'ponytail') {
    var tail = mesh(T, new T.CapsuleGeometry(hr * 0.17, hr * 0.85, 4, 8), hairM, 0, hr * 1.05, -hr * 1.05, hairG, 'ponytail');
    tail.rotation.x = 0.5;
    mesh(T, new T.SphereGeometry(hr * 0.2, 8, 6), accentM, 0, hr * 1.52, -hr * 0.82, hairG);
  } else if (style === 'bun') {
    mesh(T, new T.SphereGeometry(hr * 0.42, 10, 8), hairM, 0, hr * 1.92, -hr * 0.48, hairG, 'bun');
    var wrap = mesh(T, new T.TorusGeometry(hr * 0.3, hr * 0.07, 6, 12), accentM, 0, hr * 1.78, -hr * 0.36, hairG);
    wrap.rotation.x = 1.1;
  } else if (style === 'pigtails') {
    for (s = -1; s <= 1; s += 2) {
      var pt = mesh(T, new T.CapsuleGeometry(hr * 0.14, hr * 0.6, 4, 8), hairM, s * hr * 1.0, hr * 1.0, -hr * 0.3, hairG);
      pt.rotation.z = -s * 0.5;
      mesh(T, new T.SphereGeometry(hr * 0.15, 8, 6), accentM, s * hr * 0.95, hr * 1.35, -hr * 0.25, hairG);
    }
  } else if (style === 'curly') {
    var seed = 7;
    var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (var c = 0; c < 9; c++) {
      var aa = rnd() * TAU, rr = 0.35 + rnd() * 0.5;
      mesh(T, new T.SphereGeometry(hr * (0.2 + rnd() * 0.1), 7, 5), hairM,
        Math.cos(aa) * hr * rr, hr * (1.68 + rnd() * 0.3), Math.sin(aa) * hr * rr * 0.8 - hr * 0.05, hairG);
    }
  } else if (style === 'spiky') {
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * TAU;
      var spike = mesh(T, new T.ConeGeometry(hr * 0.16, hr * 0.42, 6), hairM, Math.cos(a) * hr * 0.5, hr * 2.02, Math.sin(a) * hr * 0.42 - hr * 0.05, hairG);
      spike.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    }
    mesh(T, new T.ConeGeometry(hr * 0.18, hr * 0.5, 6), hairM, 0, hr * 2.1, 0, hairG);
  } else if (style === 'bob') {
    var fr = mesh(T, new T.SphereGeometry(hr * 0.62, 10, 7), hairM, hr * 0.1, hr * 1.32, hr * 0.62, hairG);
    fr.scale.set(1.25, 0.5, 0.8); fr.rotation.z = -0.18;
    for (s = -1; s <= 1; s += 2) {
      var bs = mesh(T, new T.SphereGeometry(hr * 0.45, 8, 6), hairM, s * hr * 0.9, hr * 0.9, hr * 0.1, hairG);
      bs.scale.set(0.5, 1.1, 0.9);
    }
  } else if (style === 'long') {
    var lg = mesh(T, new T.CapsuleGeometry(hr * 0.3, hr * 1.2, 4, 8), hairM, 0, hr * 0.6, -hr * 0.95, hairG);
    lg.rotation.x = 0.15;
    var fr2 = mesh(T, new T.SphereGeometry(hr * 0.62, 10, 7), hairM, hr * 0.1, hr * 1.32, hr * 0.62, hairG);
    fr2.scale.set(1.25, 0.5, 0.8); fr2.rotation.z = -0.18;
  } else if (style === 'braids') {
    for (s = -1; s <= 1; s += 2) {
      var br = mesh(T, new T.CapsuleGeometry(hr * 0.09, hr * 0.9, 4, 6), hairM, s * hr * 1.0, hr * 0.55, -hr * 0.2, hairG);
      br.rotation.z = -s * 0.12;
      mesh(T, new T.SphereGeometry(hr * 0.12, 8, 6), accentM, s * hr * 1.05, hr * 0.05, -hr * 0.2, hairG);
    }
  }
  /* brows match the hair color */
  jerica.traverse(function (o) {
    if (o.isMesh && o.name === 'brow') setColor(o, hc.color, '#FF5DA2');
  });
  _appliedHair = hc.color;
  return true;
}

/* Torso measurements for overlays (read from the built torso mesh). */
function torsoDims(jerica) {
  var torso = findMesh(jerica, 'torso');
  var rT = 0.09, len = 0.33;
  try {
    if (torso && torso.geometry && torso.geometry.parameters) {
      if (torso.geometry.parameters.radiusTop) rT = torso.geometry.parameters.radiusTop;
      if (torso.geometry.parameters.height) len = torso.geometry.parameters.height;
    }
  } catch (e) { /* fallbacks */ }
  return { rT: rT, len: len, front: rT * 0.74 };
}

function applyHat(T, jerica, look) {
  var pivots = jerica.userData && jerica.userData.pivots;
  var head = pivots && pivots.head;
  if (!head) return;
  removeNamed(head, 'acc-hat');
  var hat = findIn(HATS, look.hat) || HATS[0];
  if (hat.kind === 'none') return;
  var skull = findMesh(jerica, 'skull');
  var hr = 0.1;
  try { if (skull && skull.geometry.parameters.radius) hr = skull.geometry.parameters.radius; } catch (e) { /* fallback */ }
  var g = new T.Group(); g.name = 'acc-hat';
  head.add(g);
  var m = new T.MeshStandardMaterial({ color: hat.color, roughness: 0.7 });
  var gold = new T.MeshStandardMaterial({ color: '#FFD21F', roughness: 0.3, metalness: 0.6 });
  if (hat.kind === 'cap') {
    mesh(T, new T.CylinderGeometry(hr * 1.05, hr * 1.05, hr * 0.5, 14), m, 0, hr * 1.85, 0, g);
    mesh(T, new T.BoxGeometry(hr * 1.7, hr * 0.08, hr * 0.9), m, 0, hr * 1.66, hr * 0.95, g);
    mesh(T, new T.SphereGeometry(hr * 0.16, 8, 6), gold, 0, hr * 2.12, 0, g);
  } else if (hat.kind === 'beanie') {
    var b = mesh(T, new T.SphereGeometry(hr * 1.1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), m, 0, hr * 1.55, 0, g);
    b.scale.set(1, 1.1, 1);
    var brim = mesh(T, new T.TorusGeometry(hr * 1.02, hr * 0.14, 8, 16), m, 0, hr * 1.6, 0, g);
    brim.rotation.x = Math.PI / 2;
    mesh(T, new T.SphereGeometry(hr * 0.22, 8, 6), new T.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.9 }), 0, hr * 2.35, 0, g);
  } else if (hat.kind === 'crown') {
    mesh(T, new T.CylinderGeometry(hr * 0.95, hr * 1.0, hr * 0.45, 8), gold, 0, hr * 2.0, 0, g);
    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * Math.PI * 2;
      mesh(T, new T.ConeGeometry(hr * 0.14, hr * 0.4, 4), gold, Math.cos(a) * hr * 0.85, hr * 2.35, Math.sin(a) * hr * 0.85, g);
    }
  } else if (hat.kind === 'bow') {
    var bl = mesh(T, new T.SphereGeometry(hr * 0.5, 10, 8), m, -hr * 0.5, hr * 2.0, hr * 0.15, g);
    bl.scale.set(1, 0.6, 0.4); bl.rotation.z = 0.3;
    var br = mesh(T, new T.SphereGeometry(hr * 0.5, 10, 8), m, hr * 0.5, hr * 2.0, hr * 0.15, g);
    br.scale.set(1, 0.6, 0.4); br.rotation.z = -0.3;
    mesh(T, new T.SphereGeometry(hr * 0.22, 8, 6), m, 0, hr * 2.0, hr * 0.15, g);
  } else if (hat.kind === 'flower') {
    var ring = mesh(T, new T.TorusGeometry(hr * 1.0, hr * 0.1, 8, 20), new T.MeshStandardMaterial({ color: '#7FE3B0', roughness: 0.8 }), 0, hr * 1.85, 0, g);
    ring.rotation.x = 1.25;
    var petalM = new T.MeshStandardMaterial({ color: '#FF8FB0', roughness: 0.8 });
    for (var f = 0; f < 5; f++) {
      var fa = (f / 5) * Math.PI * 2;
      mesh(T, new T.SphereGeometry(hr * 0.2, 8, 6), petalM, Math.cos(fa) * hr * 1.0, hr * 1.95 + Math.sin(fa) * hr * 0.1, Math.sin(fa) * hr * 0.55, g);
    }
  } else if (hat.kind === 'headband') {
    var hb = mesh(T, new T.TorusGeometry(hr * 1.02, hr * 0.09, 8, 20), m, 0, hr * 1.7, 0, g);
    hb.rotation.x = 1.35;
    mesh(T, new T.OctahedronGeometry(hr * 0.2), gold, 0, hr * 2.45, hr * 0.35, g);
  }
}

function applyGlasses(T, jerica, look) {
  var pivots = jerica.userData && jerica.userData.pivots;
  var head = pivots && pivots.head;
  if (!head) return;
  removeNamed(head, 'acc-glasses');
  var gl = findIn(GLASSES, look.glasses) || GLASSES[0];
  if (gl.kind === 'none') return;
  var skull = findMesh(jerica, 'skull');
  var hr = 0.1;
  try { if (skull && skull.geometry.parameters.radius) hr = skull.geometry.parameters.radius; } catch (e) { /* fallback */ }
  var g = new T.Group(); g.name = 'acc-glasses';
  g.position.set(0, hr * 0.98, hr * 0.9);
  head.add(g);
  var lensM = gl.kind === 'shades'
    ? new T.MeshStandardMaterial({ color: '#101014', roughness: 0.15, metalness: 0.45 })
    : new T.MeshStandardMaterial({ color: gl.color || '#BFE8FF', roughness: 0.1, transparent: true, opacity: 0.55 });
  var frameM = new T.MeshStandardMaterial({ color: '#222228', roughness: 0.4 });
  for (var s = -1; s <= 1; s += 2) {
    if (gl.kind === 'round' || gl.kind === 'heart') {
      var lens = mesh(T, new T.CircleGeometry(hr * 0.26, 16), lensM, s * hr * 0.37, 0, 0, g);
      lens.scale.set(1, gl.kind === 'heart' ? 0.9 : 1, 1);
    } else if (gl.kind === 'star') {
      var st = mesh(T, new T.OctahedronGeometry(hr * 0.3), new T.MeshStandardMaterial({ color: '#FFD21F', roughness: 0.3, metalness: 0.5 }), s * hr * 0.37, 0, 0, g);
      st.scale.z = 0.25;
    } else {
      mesh(T, new T.BoxGeometry(hr * 0.52, hr * 0.42, hr * 0.05), lensM, s * hr * 0.37, 0, 0, g);
    }
    mesh(T, new T.BoxGeometry(hr * 0.06, hr * 0.05, hr * 0.95), frameM, s * hr * 0.66, hr * 0.08, -hr * 0.42, g);
  }
  mesh(T, new T.BoxGeometry(hr * 0.24, hr * 0.05, hr * 0.05), frameM, 0, hr * 0.05, 0, g);
}

function applyBackpack(T, jerica, look) {
  var pivots = jerica.userData && jerica.userData.pivots;
  var spine = pivots && pivots.spine;
  if (!spine) return;
  removeNamed(spine, 'acc-backpack');
  var pack = findIn(BACKPACKS, look.backpack) || BACKPACKS[0];
  if (!pack.color) return;
  var d = torsoDims(jerica);
  var g = new T.Group(); g.name = 'acc-backpack';
  g.position.set(0, d.len * 0.55, -(d.front + 0.14));
  spine.add(g);
  var m = new T.MeshStandardMaterial({ color: pack.color, roughness: 0.75 });
  var dark = new T.MeshStandardMaterial({ color: '#3A2A4A', roughness: 0.8 });
  mesh(T, new T.BoxGeometry(0.24, 0.3, 0.11), m, 0, 0, 0, g);
  mesh(T, new T.BoxGeometry(0.24, 0.09, 0.12), dark, 0, 0.12, 0, g);
  mesh(T, new T.BoxGeometry(0.15, 0.11, 0.03), new T.MeshStandardMaterial({ color: '#FFD21F', roughness: 0.6 }), 0, -0.05, 0.06, g);
  mesh(T, new T.BoxGeometry(0.04, 0.26, 0.02), dark, -0.08, 0, 0.06, g);
  mesh(T, new T.BoxGeometry(0.04, 0.26, 0.02), dark, 0.08, 0, 0.06, g);
}

function applyJewelry(T, jerica, look) {
  var pivots = jerica.userData && jerica.userData.pivots;
  if (!pivots) return;
  if (pivots.spine) removeNamed(pivots.spine, 'acc-jewelry');
  if (pivots.head) removeNamed(pivots.head, 'acc-jewelry');
  if (pivots.shoulderR) removeNamed(pivots.shoulderR, 'acc-jewelry');
  var jw = findIn(JEWELRY, look.jewelry) || JEWELRY[0];
  if (jw.kind === 'none') return;
  var m = new T.MeshStandardMaterial({
    color: jw.color, roughness: jw.kind === 'pearl' ? 0.35 : 0.25,
    metalness: jw.kind === 'gold' ? 0.7 : 0.2,
    emissive: jw.kind === 'crystal' ? '#3A9AB0' : '#000000', emissiveIntensity: jw.kind === 'crystal' ? 0.5 : 0
  });
  var d = torsoDims(jerica);
  var skull = findMesh(jerica, 'skull');
  var hr = 0.1;
  try { if (skull && skull.geometry.parameters.radius) hr = skull.geometry.parameters.radius; } catch (e) { /* fallback */ }
  /* necklace on the spine */
  var gN = new T.Group(); gN.name = 'acc-jewelry';
  gN.position.set(0, d.len * 1.0, 0);
  pivots.spine.add(gN);
  var neck = mesh(T, new T.TorusGeometry(0.085, 0.011, 8, 20), m, 0, 0, 0, gN);
  neck.rotation.x = 1.35;
  var gem = jw.kind === 'star'
    ? mesh(T, new T.OctahedronGeometry(0.028), m, 0, -0.05, 0.075, gN)
    : mesh(T, new T.OctahedronGeometry(0.022), m, 0, -0.05, 0.075, gN);
  gem.castShadow = true;
  /* earrings on the head */
  var gE = new T.Group(); gE.name = 'acc-jewelry';
  pivots.head.add(gE);
  for (var s = -1; s <= 1; s += 2) {
    mesh(T, new T.SphereGeometry(hr * 0.09, 8, 6), m, s * hr * 0.95, hr * 0.72, 0, gE);
  }
  /* bracelet on the right arm */
  if (pivots.shoulderR) {
    var gB = new T.Group(); gB.name = 'acc-jewelry';
    pivots.shoulderR.add(gB);
    var br = mesh(T, new T.TorusGeometry(0.05, 0.011, 8, 16), m, 0, -0.14, 0, gB);
    br.rotation.x = Math.PI / 2;
  }
}

function applyJacket(T, jerica, look) {
  var pivots = jerica.userData && jerica.userData.pivots;
  var spine = pivots && pivots.spine;
  if (!spine) return;
  removeNamed(spine, 'acc-jacket');
  var jk = findIn(JACKETS, look.jacket) || JACKETS[0];
  if (!jk.color) return;
  var d = torsoDims(jerica);
  var g = new T.Group(); g.name = 'acc-jacket';
  spine.add(g);
  var thick = jk.id === 'jacket-puffer' ? 0.05 : 0.016;
  var m = new T.MeshStandardMaterial({
    color: jk.color, roughness: jk.id === 'jacket-leather' ? 0.35 : 0.7,
    metalness: jk.id === 'jacket-leather' ? 0.35 : 0
  });
  for (var s = -1; s <= 1; s += 2) {
    var panel = mesh(T, new T.BoxGeometry(d.rT * 0.78, d.len * 0.88, thick), m, s * d.rT * 0.42, d.len * 0.5, d.front * 0.98 + thick / 2, g, 'jacketPanel');
    panel.rotation.y = s * 0.1;
    mesh(T, new T.BoxGeometry(d.rT * 0.4, d.len * 0.13, 0.02), m, s * d.rT * 0.45, d.len * 0.72, d.front * 1.04, g, 'pocket');
  }
  mesh(T, new T.BoxGeometry(0.018, d.len * 0.86, 0.02), new T.MeshStandardMaterial({ color: '#C0C6CE', roughness: 0.35, metalness: 0.7 }), 0, d.len * 0.5, d.front * 1.0, g, 'zip');
  var collar = mesh(T, new T.CylinderGeometry(0.055, 0.065, 0.055, 12, true), m, 0, d.len * 0.99, 0, g, 'collar');
  collar.scale.z = 0.8;
}

/* The full live re-skin. Returns true when the avatar was updated. */
export function applyLook(ctx) {
  try {
    var look = ensureLook(ctx);
    if (!look) return false;
    var G = ctx && ctx.G;
    var T = ctx && ctx.THREE;
    if (!G || !G.jerica || !T) return false;
    var jerica = G.jerica;
    var top = findIn(TOPS, look.top) || TOPS[0];
    var bottom = findIn(BOTTOMS, look.bottom) || BOTTOMS[0];
    var shoes = findIn(SHOES, look.shoes) || SHOES[0];
    var skin = findIn(SKIN_TONES, look.skin) || SKIN_TONES[0];
    var inSkirt = bottom.type === 'skirt';
    var inPants = bottom.type === 'pants' || bottom.type === 'jeans' || bottom.type === 'leggings';
    var inShorts = bottom.type === 'shorts';
    /* T3: free tint overrides win over the item's own colour */
    var topColor = effectiveColor(top, look.tints && look.tints.top);
    var bottomColor = effectiveColor(bottom, look.tints && look.tints.bottom);
    jerica.traverse(function (o) {
      if (!o.isMesh || !o.material || !o.material.color) return;
      var n = o.name || '';
      if (TOP_NAMES.indexOf(n) !== -1) {
        setColor(o, topColor, TOPS[0].color);
      } else if (n === 'skirt' || n === 'pantsPelvis' || n === 'pelvis' || n === 'cuff') {
        setColor(o, bottomColor, BOTTOMS[0].color);
      } else if (n === 'pantsThigh' || n === 'legThigh') {
        setColor(o, (inPants || inShorts) ? bottomColor : skin.color, BOTTOMS[0].color);
      } else if (n === 'pantsShin' || n === 'legShin') {
        setColor(o, inPants ? bottomColor : skin.color, BOTTOMS[0].color);
      } else if (SHOE_NAMES.indexOf(n) !== -1) {
        setColor(o, shoes.color, SHOES[0].color);
      } else if (SKIN_NAMES.indexOf(n) !== -1) {
        setColor(o, skin.color, SKIN_TONES[0].color);
      } else if (!n && o.material.color && hexOf(o.material.color) === _appliedSkin.toLowerCase()) {
        /* unnamed skin meshes (cheeks, ears, nose tip) share the old
           skin color — catch them by color match */
        setColor(o, skin.color, SKIN_TONES[0].color);
      }
    });
    /* top shape: hood + pocket only for hoodie / sweater */
    var hood = findMesh(jerica, 'hood');
    if (hood) hood.visible = (top.type === 'hoodie');
    var pocket = findMesh(jerica, 'kangarooPocket');
    if (pocket) pocket.visible = (top.type === 'hoodie' || top.type === 'sweater');
    /* bottom shape: skirt mesh only for skirts */
    var skirt = findMesh(jerica, 'skirt');
    if (skirt) skirt.visible = inSkirt;
    _appliedSkin = skin.color;
    rebuildHair(T, jerica, look);
    applyHat(T, jerica, look);
    applyGlasses(T, jerica, look);
    applyBackpack(T, jerica, look);
    applyJewelry(T, jerica, look);
    applyJacket(T, jerica, look);
    return true;
  } catch (e) {
    try { console.warn('[customize] applyLook failed (game still playable):', e); } catch (e2) { /* ignore */ }
    return false;
  }
}

/* ---------------- buy + wear (one flow) ---------------- */
function playSfx(ctx, name) {
  try { if (ctx && ctx.audio && typeof ctx.audio.play === 'function') ctx.audio.play(name); } catch (e) { /* audio is optional */ }
}

function say(ctx, msg, ms) {
  try { if (ctx && typeof ctx.toast === 'function') ctx.toast(msg, ms); } catch (e) { /* toast is optional */ }
}

/* Tap an item: if not owned, buy it first (coins only); then wear it.
   Returns { ok, reason } — 'bought' | 'worn' | 'need-coins' | 'owned'... */
export function wearItem(ctx, slotKey, item) {
  var slot = slotFor(slotKey);
  if (!slot || !item) return { ok: false, reason: 'bad-item' };
  var look = ensureLook(ctx);
  if (!look) return { ok: false, reason: 'no-save' };
  if (!isOwned(ctx, item)) {
    var r = purchase(ctx, item);
    if (!r.ok) return r;
  }
  look[slotKey] = item.id;
  applyLook(ctx);
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* keep playing */ }
  playSfx(ctx, 'ui');
  say(ctx, 'Wearing ' + item.name + '! 💖');
  if (_open) renderPanel();
  return { ok: true, reason: 'worn' };
}

/* Set (or clear, with null) a free colour tint for top/bottom.
   Free — tints never cost coins and work on any owned item. */
export function setTint(ctx, slotKey, hex) {
  if (slotKey !== 'top' && slotKey !== 'bottom') return { ok: false, reason: 'bad-slot' };
  if (!isTint(hex)) return { ok: false, reason: 'bad-color' };
  var look = ensureLook(ctx);
  if (!look) return { ok: false, reason: 'no-save' };
  look.tints[slotKey] = hex;
  applyLook(ctx);
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* keep playing */ }
  playSfx(ctx, 'ui');
  if (_open) renderPanel();
  return { ok: true, reason: 'tinted' };
}

/* Buy (if needed) + apply a Ride-tab choice: a Jeep part or a board
   deck. One purchase path (shop.purchase), coins only. The Jeep
   rebuilds in place via its applyCustom API; the skateboard picks
   the new deck up on its next frame by itself. */
export function wearRideItem(ctx, sectionKey, item) {
  var section = rideSectionFor(sectionKey);
  if (!section || !item) return { ok: false, reason: 'bad-item' };
  var s = ensureSave(ctx);
  if (!s) return { ok: false, reason: 'no-save' };
  if (section.kind === 'deck') {
    if (!ownsDeck(s, item)) {
      if (item.crystal) return { ok: false, reason: 'gift-only' };
      var rd = purchase(ctx, item);
      if (!rd.ok) return rd;
    }
    if (!s.board || typeof s.board !== 'object') s.board = { equipped: false };
    s.board.deck = item.id;
  } else {
    var j = ensureJeepSave(s);
    if (!isOwned(ctx, item)) {
      var rj = purchase(ctx, item);
      if (!rj.ok) return rj;
    }
    j.custom[section.key] = item.id;
    try {
      var jm = ctx && ctx.modules && ctx.modules.jeep;
      if (jm && typeof jm.applyCustom === 'function') jm.applyCustom();
    } catch (e) { /* the Jeep reads the custom on its next build regardless */ }
  }
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* keep playing */ }
  playSfx(ctx, 'ui');
  say(ctx, item.name + ' — looking great! 🚙');
  if (_open) renderPanel();
  return { ok: true, reason: 'worn' };
}

export function resetLook(ctx) {
  var look = ensureLook(ctx);
  if (!look) return false;
  var keys = Object.keys(DEFAULT_LOOK);
  for (var i = 0; i < keys.length; i++) look[keys[i]] = DEFAULT_LOOK[keys[i]];
  look.tints = { top: null, bottom: null }; /* T3: classic look = no tints */
  applyLook(ctx);
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* keep playing */ }
  say(ctx, 'Back to your classic look! 💗');
  if (_open) renderPanel();
  return true;
}

/* ---------------- DOM UI (browser only, all guarded) ----------------
   Same dual hosting as shop.js: renders into a phone container when
   handed one, otherwise into the standalone floating panel. */
var _ctx = null;
var _host = null;
var _embedded = false;
var _root = null;
var _coinLabel = null;
var _tab = 'outfit';
var _open = false;

function hasDom() {
  return (typeof document !== 'undefined') && document && typeof document.createElement === 'function';
}

function isEl(x) {
  return !!x && typeof x === 'object' && (x.nodeType === 1 || typeof x.appendChild === 'function');
}

function el(id) {
  try { return document.getElementById(id); } catch (e) { return null; }
}

function styleTag() {
  if (!hasDom() || el('jerica-customize-css')) return;
  try {
    var st = document.createElement('style');
    st.id = 'jerica-customize-css';
    st.textContent = [
      '#jerica-customize{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);',
      'width:min(680px,calc(100vw - 20px));max-height:min(78vh,640px);overflow:auto;',
      'background:#14102a;color:#fff;border:2px solid #ff5da2;border-radius:18px;',
      'box-shadow:0 12px 40px rgba(0,0,0,.55);z-index:60;padding:14px;}',
      '.jcustom-root{color:#fff;font-family:inherit;}',
      '.jcustom-root h2{margin:0 0 4px;font-size:22px;}',
      '.jcustom-root .cus-sub{color:#ffd9f2;font-size:13px;margin:0 0 10px;}',
      '.jcustom-root .cus-head{display:flex;justify-content:space-between;align-items:center;gap:8px;}',
      '.jcustom-root .cus-coins{background:#ff5da2;border-radius:999px;padding:8px 14px;font-weight:700;font-size:16px;white-space:nowrap;}',
      '.jcustom-root .cus-tabs{display:flex;gap:8px;margin:8px 0 12px;flex-wrap:wrap;}',
      '.jcustom-root .cus-tab{min-height:48px;min-width:64px;padding:10px 16px;border-radius:999px;border:2px solid #7b2fbe;background:#241b3d;color:#fff;font-size:15px;font-weight:700;cursor:pointer;}',
      '.jcustom-root .cus-tab[aria-pressed="true"]{background:#ff5da2;border-color:#fff;}',
      '.jcustom-root .cus-sec{font-size:16px;font-weight:800;margin:14px 0 8px;color:#ffd9f2;}',
      '.jcustom-root .cus-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;}',
      '.jcustom-root .cus-card{background:#241b3d;border:2px solid #7b2fbe;border-radius:14px;padding:12px;text-align:center;}',
      '.jcustom-root .cus-card.wearing{border-color:#ffd21f;box-shadow:0 0 0 2px #ffd21f;}',
      '.jcustom-root .cus-card .em{font-size:34px;line-height:1;}',
      '.jcustom-root .cus-card .sw{width:34px;height:34px;border-radius:50%;margin:0 auto;border:2px solid #fff;}',
      '.jcustom-root .cus-card .nm{font-weight:700;margin:6px 0 2px;font-size:15px;}',
      '.jcustom-root .cus-card .pr{font-weight:700;color:#ffd21f;margin:6px 0;}',
      '.jcustom-root .cus-btn{min-height:48px;width:100%;padding:10px;border-radius:12px;border:0;background:#ff5da2;color:#fff;font-size:16px;font-weight:800;cursor:pointer;}',
      '.jcustom-root .cus-btn:disabled{background:#55506b;cursor:default;}',
      '.jcustom-root .cus-btn.worn{background:#2fae6e;}',
      '.jcustom-root .cus-close{min-height:48px;min-width:48px;padding:10px 16px;border-radius:12px;border:2px solid #fff;background:transparent;color:#fff;font-size:16px;font-weight:800;cursor:pointer;}',
      '.jcustom-root .cus-foot{font-size:12px;color:#cdb8e8;margin:12px 0 0;text-align:center;}',
      '.jcustom-root .cus-msg{min-height:20px;font-weight:700;color:#ffd21f;margin:4px 0;}',
      '.jcustom-root .cus-reset{min-height:48px;padding:10px 16px;border-radius:12px;border:2px solid #7b2fbe;background:#241b3d;color:#fff;font-size:15px;font-weight:700;cursor:pointer;margin-top:12px;width:100%;}',
      '#jerica-customizebtn{min-height:44px;}'
    ].join('\n');
    document.head.appendChild(st);
  } catch (e) { /* styling is cosmetic */ }
}

function mountCustomize(host) {
  if (!hasDom() || !isEl(host)) return null;
  styleTag();
  try { host.innerHTML = ''; } catch (e) { /* keep going */ }
  var root = document.createElement('div');
  root.className = 'jcustom-root';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Dress Up — customize Jerica');
  root.innerHTML =
    '<div class="cus-head"><h2>👗 Dress Up</h2>' +
    '<span class="cus-coins">🪙 <span class="jcustom-coins">0</span></span>' +
    '<button type="button" class="cus-close" aria-label="Close dress up">✕</button></div>' +
    '<p class="cus-sub">Tap to try it on — you can see it on Jerica right in the city! 🪞</p>' +
    '<div class="cus-tabs" role="group" aria-label="Dress up categories">' +
    '<button type="button" class="cus-tab" data-tab="outfit" aria-pressed="true">👗 Outfit</button>' +
    '<button type="button" class="cus-tab" data-tab="hair" aria-pressed="false">💇 Hair</button>' +
    '<button type="button" class="cus-tab" data-tab="skin" aria-pressed="false">✨ Skin</button>' +
    '<button type="button" class="cus-tab" data-tab="extras" aria-pressed="false">🎒 Extras</button>' +
    '<button type="button" class="cus-tab" data-tab="ride" aria-pressed="false">🚙 Ride</button>' +
    '</div>' +
    '<div class="cus-msg" aria-live="polite"></div>' +
    '<div class="cus-body"></div>' +
    '<button type="button" class="cus-reset">↩️ Reset to my classic look</button>' +
    '<p class="cus-foot">Clothes cost game coins — never real money.<br>Tap something you don\'t own yet to buy it, then it goes right on!</p>';
  host.appendChild(root);
  _host = host;
  _root = root;
  _coinLabel = root.querySelector('.jcustom-coins');
  var close = root.querySelector('.cus-close');
  if (close) close.addEventListener('click', function () { closeCustomize(); });
  var reset = root.querySelector('.cus-reset');
  if (reset) reset.addEventListener('click', function () { resetLook(_ctx); });
  var tabs = root.querySelectorAll('.cus-tab');
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener('click', function (ev) {
      _tab = ev.currentTarget.getAttribute('data-tab');
      renderPanel();
    });
  }
  return root;
}

function cardHtml(slot, item, look) {
  var worn = look[slot.key] === item.id;
  var owned = isOwned(_ctx, item);
  var s = ensureSave(_ctx);
  var afford = s && s.coins >= item.price;
  var swatch = (item.color && (slot.key === 'hairColor' || slot.key === 'skin' || slot.key === 'shoes'))
    ? '<div class="sw" style="background:' + item.color + '"></div>'
    : '<div class="em" aria-hidden="true">' + (item.emoji || '✨') + '</div>';
  var btn;
  if (worn) btn = '<button type="button" class="cus-btn worn" disabled>👗 Wearing</button>';
  else if (owned) btn = '<button type="button" class="cus-btn" data-wear="' + slot.key + ':' + item.id + '">Wear</button>';
  else btn = '<button type="button" class="cus-btn" data-wear="' + slot.key + ':' + item.id + '"' + (afford ? '' : ' disabled') + '>' +
    (afford ? 'Buy 🪙 ' + item.price : 'Need more coins!') + '</button>';
  var price = item.price === 0 ? '<div class="pr">Free 💗</div>' : '<div class="pr">🪙 ' + item.price + '</div>';
  return '<div class="cus-card' + (worn ? ' wearing' : '') + '">' + swatch +
    '<div class="nm">' + item.name + '</div>' + price + btn + '</div>';
}

/* T3: one tint swatch card (free — no price, no buy step). */
function tintCardHtml(slotKey, sw, look) {
  var current = look.tints ? look.tints[slotKey] : null;
  var on = (current || null) === (sw.value || null);
  var item = findIn(slotFor(slotKey).list, look[slotKey]);
  var bg = sw.value || (item ? item.color : '#ffffff');
  var btn = on
    ? '<button type="button" class="cus-btn worn" disabled>🎨 On now</button>'
    : '<button type="button" class="cus-btn" data-tint="' + slotKey + ':' + (sw.value || '') + '">Tint it!</button>';
  return '<div class="cus-card' + (on ? ' wearing' : '') + '">' +
    '<div class="sw" style="background:' + bg + '"></div>' +
    '<div class="nm">' + sw.name + '</div><div class="pr">Free 🎨</div>' + btn + '</div>';
}

/* T3: one Ride-tab card (Jeep part or board deck). */
function rideCardHtml(section, item, s) {
  var worn, owned;
  if (section.kind === 'deck') {
    worn = effectiveDeck(s).id === item.id;
    owned = ownsDeck(s, item);
  } else {
    var j = ensureJeepSave(s);
    worn = j.custom[section.key] === item.id;
    owned = isOwned(_ctx, item);
  }
  var afford = s && s.coins >= item.price;
  var btn;
  if (worn) btn = '<button type="button" class="cus-btn worn" disabled>✔ On now</button>';
  else if (owned) btn = '<button type="button" class="cus-btn" data-ride="' + section.key + ':' + item.id + '">Use it</button>';
  else if (item.crystal) btn = '<button type="button" class="cus-btn" disabled>Win it at the Tower Light-Up! 🗼</button>';
  else btn = '<button type="button" class="cus-btn" data-ride="' + section.key + ':' + item.id + '"' + (afford ? '' : ' disabled') + '>' +
    (afford ? 'Buy 🪙 ' + item.price : 'Need more coins!') + '</button>';
  var price = item.price === 0 ? '<div class="pr">Free 💗</div>' : '<div class="pr">🪙 ' + item.price + '</div>';
  return '<div class="cus-card' + (worn ? ' wearing' : '') + '">' +
    '<div class="sw" style="background:' + (item.color || '#888') + '"></div>' +
    '<div class="nm">' + item.name + '</div>' + price + btn + '</div>';
}

function renderPanel() {
  if (!_root || !_ctx) return;
  var look = ensureLook(_ctx);
  var s = ensureSave(_ctx);
  if (_coinLabel && s) _coinLabel.textContent = String(s.coins);
  var tabs = _root.querySelectorAll('.cus-tab');
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].setAttribute('aria-pressed', String(tabs[i].getAttribute('data-tab') === _tab));
  }
  var body = _root.querySelector('.cus-body');
  if (!body) return;
  var html = '';
  for (var i = 0; i < SLOTS.length; i++) {
    var slot = SLOTS[i];
    if (slot.tab !== _tab) continue;
    html += '<div class="cus-sec">' + slot.label + '</div><div class="cus-grid">';
    for (var j = 0; j < slot.list.length; j++) html += cardHtml(slot, slot.list[j], look);
    html += '</div>';
  }
  if (_tab === 'outfit') {
    /* T3: free tint rows under the outfit slots */
    [['top', '🎨 Top colour tint'], ['bottom', '🎨 Bottom colour tint']].forEach(function (ts) {
      html += '<div class="cus-sec">' + ts[1] + ' — free!</div><div class="cus-grid">';
      for (var j = 0; j < TINT_SWATCHES.length; j++) html += tintCardHtml(ts[0], TINT_SWATCHES[j], look);
      html += '</div>';
    });
  }
  if (_tab === 'ride' && s) {
    for (var ri = 0; ri < RIDE_SECTIONS.length; ri++) {
      var sec = RIDE_SECTIONS[ri];
      html += '<div class="cus-sec">' + sec.label + '</div><div class="cus-grid">';
      for (var rj = 0; rj < sec.list.length; rj++) html += rideCardHtml(sec, sec.list[rj], s);
      html += '</div>';
    }
  }
  body.innerHTML = html;
  function panelMsg(ok, okText, r) {
    var msg = _root ? _root.querySelector('.cus-msg') : null;
    if (!msg) return;
    msg.textContent = ok ? okText
      : (r && r.reason === 'need-coins' ? 'Need more coins! Play more to earn coins. 🪙'
        : r && r.reason === 'gift-only' ? 'The Crystal Board is a gift — watch for the Tower Light-Up! 🗼'
        : 'Hmm, that did not work — try again!');
  }
  var btns = body.querySelectorAll('[data-wear]');
  for (var k = 0; k < btns.length; k++) {
    btns[k].addEventListener('click', function (ev) {
      var parts = ev.currentTarget.getAttribute('data-wear').split(':');
      var slot2 = slotFor(parts[0]);
      var item = slot2 ? findIn(slot2.list, parts[1]) : null;
      if (!slot2 || !item) return;
      var r = wearItem(_ctx, slot2.key, item);
      panelMsg(r.ok, 'Looking great in ' + item.name + '! 💖', r);
      renderPanel();
    });
  }
  var tbtns = body.querySelectorAll('[data-tint]');
  for (var tk = 0; tk < tbtns.length; tk++) {
    tbtns[tk].addEventListener('click', function (ev) {
      var parts = ev.currentTarget.getAttribute('data-tint').split(':');
      var r = setTint(_ctx, parts[0], parts[1] ? parts[1] : null);
      panelMsg(r.ok, 'Tint on! 🎨', r);
      renderPanel();
    });
  }
  var rbtns = body.querySelectorAll('[data-ride]');
  for (var rk = 0; rk < rbtns.length; rk++) {
    rbtns[rk].addEventListener('click', function (ev) {
      var parts = ev.currentTarget.getAttribute('data-ride').split(':');
      var sec2 = rideSectionFor(parts[0]);
      var item2 = sec2 ? findIn(sec2.list, parts[1]) : null;
      if (!sec2 || !item2) return;
      var r = wearRideItem(_ctx, sec2.key, item2);
      panelMsg(r.ok, item2.name + ' — on now! 🚙', r);
      renderPanel();
    });
  }
}

/* openCustomize(arg):
   - arg is a DOM element → PHONE mode: render into that container.
   - arg is anything else / nothing → standalone floating panel.
   Returns true when the panel is showing, false with no DOM. */
export function openCustomize(arg) {
  if (!hasDom()) return false;
  try {
    applyLook(_ctx);
    if (isEl(arg)) {
      _embedded = true;
      mountCustomize(arg);
      _tab = 'outfit';
      _open = true;
      renderPanel();
      return true;
    }
    _embedded = false;
    var panel = el('jerica-customize');
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'jerica-customize';
      document.body.appendChild(panel);
    }
    panel.hidden = false;
    mountCustomize(panel);
    _tab = 'outfit';
    _open = true;
    renderPanel();
    return true;
  } catch (e) {
    try { console.warn('[customize] open failed:', e); } catch (e2) { /* ignore */ }
    return false;
  }
}

export function closeCustomize() {
  _open = false;
  try {
    if (_embedded && _host) {
      _host.innerHTML = '';
    } else {
      var panel = el('jerica-customize');
      if (panel) panel.hidden = true;
    }
  } catch (e) { /* ignore */ }
  _host = null; _root = null; _coinLabel = null; _embedded = false;
  return true;
}

export function isCustomizeOpen() { return _open; }

function addHudButtons() {
  if (!hasDom()) return;
  try {
    var tr = document.querySelector('#hud .hud--tr');
    if (tr && !el('jerica-customizebtn')) {
      var b = document.createElement('button');
      b.id = 'jerica-customizebtn';
      b.className = 'hbtn';
      b.type = 'button';
      b.textContent = '👗 Dress Up';
      b.title = 'Change Jerica\'s outfit, hair and accessories';
      b.addEventListener('click', function () { openCustomize(); });
      tr.insertBefore(b, tr.firstChild);
    }
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('jerica:open-customize', function () { openCustomize(); });
    }
  } catch (e) { /* HUD buttons are a bonus — never break the HUD */ }
}

export function init(ctx) {
  try {
    _ctx = ctx || null;
    ensureLook(ctx);
    applyLook(ctx);
    addHudButtons();
    return true;
  } catch (e) {
    try { console.warn('[customize] init failed (game still playable):', e); } catch (e2) { /* ignore */ }
    return false;
  }
}

export default { init: init, openCustomize: openCustomize, closeCustomize: closeCustomize, applyLook: applyLook, wearItem: wearItem, resetLook: resetLook, getLook: getLook };
