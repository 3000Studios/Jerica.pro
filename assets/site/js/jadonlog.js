// Jadon's Adventure Log — the auto-blog engine for jadon.pro.
//
// The game (and any page on this origin) reports what Jadon did by calling
//   window.JadonLog?.post('mission_complete', { mission: 'Peel Out!', villain: 'Slippery Pete', place: 'the plaza', reward: '+100 paintballs' })
// This module stores those events as a journal in localStorage and turns them
// into dated, auto-written blog posts using the template bank below. No server,
// no accounts, no trackers: the journal never leaves the player's browser,
// which is exactly the site's privacy promise. Full contract: docs/JADONLOG-EVENT-API.md.
//
// Storage format (localStorage, key "jadonlog.journal.v1"):
//   [ { "v": 1, "id": "…", "ts": 1764972000000, "type": "mission_complete",
//       "data": { "mission": "…", "villain": "…", "place": "…", "reward": "…" } }, … ]
// Newest first. Capped at 200 entries. Identical type+data within 10 seconds is
// treated as a double-fire and ignored.

const DEFAULT_KEY = 'jadonlog.journal.v1';
const MAX_ENTRIES = 200;
const DEDUPE_MS = 10000;

const state = {
  storageKey: DEFAULT_KEY,
  hero: 'Jadon',
  lastPick: Object.create(null)
};

const SIGN_OFFS = [
  'Filed under: LEGEND.',
  'Witnesses: Rocket (barked), the Mayor (nodded), one pigeon (judged).',
  '— The Adventure Log, written by the city, typed by nobody.',
  'Verified by the Department of That Definitely Happened.',
  'The pigeons have been informed. The pigeons are impressed.'
];

// Template bank: at least 3 headlines and 3 bodies per event type.
// Slots in {braces} are filled from the event's data (see docs for each type).
const TEMPLATES = {
  mission_complete: {
    tag: 'Mission complete',
    chip: 'log-chip--mission',
    headlines: [
      'TROUBLE: STOPPED. {villain} would like to file a complaint with the paint.',
      '{mission} — DONE! {place} is safe and only slightly more colourful.',
      'BREAKING: Local hero ruins {villain}\'s entire afternoon.'
    ],
    bodies: [
      'It started like any other day in {place}: birds singing, cars humming, and {villain} causing an absolutely ridiculous amount of trouble. Then {hero} rolled up. Paint flew. Plans were ruined (the bad ones). By the end, {villain} was soggy, sorry, and seeing stars — the cartoon kind. Reward earned: {reward}. The city cheers. The pigeons pretend they helped.',
      '{villain} had a scheme. {hero} had a paint blaster and zero patience for schemes. The chase tore through {place}, the splats landed exactly where they needed to, and the mission ended the way all great missions end: with {villain} apologising to a lamppost he thought was the Mayor. {reward} — banked.',
      'Official report from {place}: {villain} attempted mischief at the highest level. {hero} responded at an even higher level. Eyewitnesses describe the finale as "extremely splashy." {villain} has retired to think about his choices and possibly take up knitting. {reward}.'
    ]
  },
  quest_done: {
    tag: 'Quest complete',
    chip: 'log-chip--quest',
    headlines: [
      'QUEST COMPLETE: {quest}!',
      '{giver} asked. {hero} delivered. {quest}: handled.',
      'One good deed, extra splashy: {quest} is done!'
    ],
    bodies: [
      'It all began when {giver} waved {hero} over with a problem only a hero (or a kid with excellent shoes) could solve. There was running. There was driving. There may have been a snack break — heroes run on snacks. Final stop: {place}, job accomplished, {reward} earned. {giver}\'s review: five stars, would wave down again.',
      'Some quests need a knight. This one got {hero}. {quest} took our hero to {place} and back, with the kind of detours that make a day legendary. {reward} — and a story {giver} will be telling at the market for weeks.',
      'The job: {quest}. The hero: {hero}. The result: PERFECTION (nearly — one fence got painted, but it looks better now). {giver} is delighted, {place} is sparkling, and {reward} is officially in the trophy pile.'
    ]
  },
  troll_helped: {
    tag: 'Troll update',
    chip: 'log-chip--troll',
    headlines: [
      'PLOT TWIST: {hero} helped the troll. THE TROLL.',
      'Grumble fell down. {hero} picked him up. Everybody cried a little.',
      'Breaking news: local troll receives one (1) act of kindness, malfunctions with happiness.'
    ],
    bodies: [
      'Grumble the Troll did his whole routine: the sneaking, the squeaky mallet, the laughing, the running away — and then, right on schedule, he tripped over absolutely nothing and started crying his big wobbly cartoon tears. {hero} could have walked away. Instead: one hand, one troll, hauled upright. Grumble was so surprised he handed over {reward} and forgot to be grumpy for a full minute. A record.',
      'Eyewitnesses confirm the impossible: after the bonk, the laugh, the chase and the fall, {hero} chose KINDNESS. Grumble\'s bow tie spun. His umbrella nearly opened from shock. {reward} changed hands, and somewhere in this city a troll is telling the other trolls that {hero} is "not so bad, actually."',
      'The ancient troll rules say: bonk the hero, run, fall, cry. Nowhere in the rules does it say what happens when the hero HELPS. Today we found out: {reward}, one extremely confused troll, and a friendship nobody saw coming — least of all Grumble.'
    ]
  },
  troll_thrown: {
    tag: 'Troll update',
    chip: 'log-chip--troll',
    headlines: [
      'HE SPLATTED THE TROLL. The troll got BIG. Mistakes were made.',
      '{hero} vs. Grumble, Round 2: Grumble used the hero as a frisbee.',
      'Local hero achieves flight (troll-powered, unwilling, incredible).'
    ],
    bodies: [
      'It was going so well. Grumble had fallen, the tears were flowing, and then {hero} — for reasons science cannot explain — splatted him. Grumble grew three times bigger, picked {hero} up like a beach ball, and launched him clean across the city. The landing? Right next to the {vehicle}. So honestly? Best mistake ever. 10/10, would get thrown again.',
      'Note to self, written mid-air: DO NOT SPLAT THE CRYING TROLL. He gets BIG. He gets STRONG. He throws you over {place} and you land — perfectly, heroically, by total luck — next to a {vehicle} with your name on it. Grumble waved goodbye. The small wave. The polite one.',
      'The city watched a small hero become a sky hero. Grumble, now three times his normal grumpiness AND size, delivered {hero} to the far side of town via express troll throw. Air traffic (Rocket) salutes. Ground traffic stopped. {hero} landed by the {vehicle}, dusted off his jacket, and drove away like it was all part of the plan.'
    ]
  },
  car_slam: {
    tag: 'Car slam',
    chip: 'log-chip--slam',
    headlines: [
      'THE GROUND SHOOK. A {vehicle} will never be the same.',
      'Body slam onto a car: 10/10 technique. The alarm agrees (loudly).',
      '{hero} just turned a {vehicle} into a trampoline. A broken one.'
    ],
    bodies: [
      'Physics teachers, look away. {hero} hoisted {who} overhead, leapt, and delivered a body slam directly onto the roof of a {vehicle} in {place}. The earth shook. The car folded like a sandwich. The alarm went off, and frankly it had every right to. {who} saw stars, apologised to the steering wheel, and walked away wobbly. The car did not walk away.',
      'Somewhere in {place} there is now a {vehicle} shaped like a bowl. It got that way because {hero} slam-dunked {who} onto it from a great height, the ground did a little earthquake impression, and every window on the street rattled in applause. Alarm status: still going. Hero status: unbothered.',
      'Witnesses describe "a sound like a drum, a thunderclap, and a car sitting down very fast." {hero}\'s slam onto the {vehicle} registered on the Richter scale of AWESOME. {who} climbed out of the dent seeing cartoon stars and declared, "I would like to lie down now." The alarm provided the soundtrack.'
    ]
  },
  dance_party: {
    tag: 'Dance party',
    chip: 'log-chip--dance',
    headlines: [
      'DANCE BREAK AT {place}: {count} citizens lose control (of their feet).',
      'Emergency services confirm: it was, in fact, a dance party.',
      '{hero} pressed DANCE. The whole street said "say less."'
    ],
    bodies: [
      'It started with one hero and a beat. Then the bus driver joined. Then the librarian. By the time the song peaked, {count} people in {place} were dancing — including one citizen who was technically directing traffic and just incorporated it. {song} has never sounded better. Traffic waited. Traffic understood.',
      'Scientific fact: you cannot hear a beat like that and stand still. {hero} proved it at {place}, where {count} townsfolk, two pigeons and at least one bystander joined the world\'s least planned, most excellent dance party. Grumble watched from behind a bin and pretended not to tap his foot. His foot tapped.',
      'The city has seen chases, slams and troll launches. Nothing prepared it for {hero}\'s dance moves at {place}. {count} dancers. Zero rhythm-related injuries. One mayor doing the robot so well the actual robots took notes. Encore demanded. Encore delivered.'
    ]
  },
  outfit_unlocked: {
    tag: 'New outfit',
    chip: 'log-chip--outfit',
    headlines: [
      'NEW LOOK UNLOCKED: {outfit}!',
      'The closet grows: {hero} earns the {outfit}.',
      'Fashion emergency (the good kind): {outfit} has entered the wardrobe.'
    ],
    bodies: [
      'Every legend needs a look, and today the legend levelled up. By {how}, {hero} unlocked the {outfit} — now waiting at the closet and every wardrobe star in the city. Rocket saw it first and barked approval. The pigeons, fashion critics all, nodded once. That is the highest honour they give.',
      '{how} — and the reward isn\'t just glory, it\'s STYLE. The {outfit} joins the wardrobe, ready for missions, quests, dances and dramatic slow-motion walks away from paint explosions. Changing is free, instant, and purely for looking awesome, as fashion should be.',
      'Hold the front page of the closet: {outfit}, UNLOCKED. Earned by {how}. Townsfolk reactions range from "WHOA" to "best look yet." The mirror has been informed. The mirror approves.'
    ]
  },
  new_record: {
    tag: 'New record',
    chip: 'log-chip--record',
    headlines: [
      'RECORD BROKEN: {record} — {value}!',
      'Somebody update the trophy wall: {record} just fell.',
      'HISTORY AT {place}: {value}. {hero} did that.'
    ],
    bodies: [
      'Records exist to be broken, and today {hero} broke one beautifully: {record}, now standing at {value}. The previous record holder (also {hero}, yesterday) has accepted defeat with grace. The Gamer Board has been notified. The pigeons are already telling their grandkids.',
      'It wasn\'t even a record attempt. {hero} was just playing — and then {place} went quiet, the numbers landed, and there it was: {record}, {value}, a brand-new best. Some heroes chase records. This one trips over them while doing something cooler.',
      'Official. Certified. Slightly paint-splattered. {record}: {value}. {hero} celebrated with a backflip and immediately checked if THAT was a record too. (It was not. The backflip record is safe. For now.)'
    ]
  }
};

// Sensible defaults so a post never shows a raw {slot}.
const DEFAULTS = {
  hero: () => state.hero,
  place: () => 'the city',
  reward: () => 'a shower of paintballs',
  vehicle: () => 'Comet GT',
  who: () => 'a very surprised bad guy',
  count: () => 'a whole crowd of',
  song: () => 'the radio',
  how: () => 'being extremely heroic',
  mission: () => 'a top-secret mission',
  villain: () => 'a certain troublemaker',
  quest: () => 'a very important quest',
  giver: () => 'a grateful neighbour',
  outfit: () => 'a brand-new outfit',
  record: () => 'a city record',
  value: () => 'a personal best'
};

function fill(template, data) {
  return template.replace(/\{(\w+)\}/g, (match, key) => {
    if (data && typeof data[key] !== 'undefined' && data[key] !== null && data[key] !== '') {
      return String(data[key]);
    }
    return DEFAULTS[key] ? DEFAULTS[key]() : match;
  });
}

function pick(bank, bankKey) {
  if (!bank.length) return '';
  let i = Math.floor(Math.random() * bank.length);
  if (bank.length > 1 && state.lastPick[bankKey] === i) i = (i + 1) % bank.length;
  state.lastPick[bankKey] = i;
  return bank[i];
}

function readJournal() {
  try {
    const raw = localStorage.getItem(state.storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((e) => e && TEMPLATES[e.type]) : [];
  } catch {
    return [];
  }
}

function writeJournal(entries) {
  try {
    localStorage.setItem(state.storageKey, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
    return true;
  } catch {
    return false;
  }
}

function makeId(ts) {
  return 'jl-' + ts.toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
}

const dateFmt = new Intl.DateTimeFormat('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

export const JadonLog = {
  TYPES: Object.freeze(Object.keys(TEMPLATES)),

  // Optional setup: JadonLog.configure({ storageKey, hero }). The preview
  // harness uses a separate storageKey so sample posts never touch the real journal.
  configure(opts = {}) {
    if (opts.storageKey) state.storageKey = String(opts.storageKey);
    if (opts.hero) state.hero = String(opts.hero);
    return this;
  },

  // The one call the game makes. Returns the stored entry, or null if the
  // type is unknown or the event was a double-fire.
  post(type, data = {}) {
    if (!TEMPLATES[type]) return null;
    const now = Date.now();
    const entries = readJournal();
    const last = entries[0];
    if (last && last.type === type && now - last.ts < DEDUPE_MS &&
        JSON.stringify(last.data) === JSON.stringify(data)) {
      return null;
    }
    const entry = { v: 1, id: makeId(now), ts: now, type, data: { ...data } };
    entries.unshift(entry);
    if (!writeJournal(entries)) return null;
    try {
      window.dispatchEvent(new CustomEvent('jadonlog:posted', { detail: entry }));
    } catch { /* older browser: the blog still renders on load */ }
    return entry;
  },

  entries() {
    return readJournal();
  },

  clear() {
    try { localStorage.removeItem(state.storageKey); } catch { /* nothing to clear */ }
  },

  // Turn one journal entry into a finished blog post.
  renderPost(entry) {
    const tpl = TEMPLATES[entry.type];
    const data = entry.data || {};
    const when = new Date(entry.ts);
    return {
      id: entry.id,
      type: entry.type,
      tag: tpl.tag,
      chip: tpl.chip,
      headline: fill(pick(tpl.headlines, entry.type + ':h'), data),
      body: fill(pick(tpl.bodies, entry.type + ':b'), data),
      signOff: pick(SIGN_OFFS, 'signoff'),
      dateLabel: dateFmt.format(when),
      timeLabel: timeFmt.format(when),
      ts: entry.ts
    };
  },

  // The pinned first post shown when the journal is empty. Rendered, never stored.
  welcomePost() {
    return {
      id: 'welcome',
      type: 'welcome',
      tag: 'Start here',
      chip: 'log-chip--welcome',
      headline: 'The adventure begins…',
      body: 'This page is Jadon\'s Adventure Log — the city\'s own newspaper, and it writes itself. Every mission stopped, every quest finished, every troll helped (or launched), every car slammed and every dance party in the street lands here as a story, written the moment it happens in the game. Nothing to sign up for, nothing to post: just play, and the legend types itself up. First entry? That\'s up to the hero.',
      signOff: 'Now go make some news.',
      dateLabel: 'Posted before the very first adventure',
      timeLabel: '',
      ts: 0
    };
  },

  // Render a list of entries into a container element (safe DOM, textContent only).
  renderInto(container, entries, opts = {}) {
    const doc = container.ownerDocument;
    container.textContent = '';
    const list = entries && entries.length ? entries : null;
    const posts = list ? list.map((e) => this.renderPost(e)) : [this.welcomePost()];
    const frag = doc.createDocumentFragment();
    for (const p of posts) {
      const article = doc.createElement('article');
      article.className = 'log-post reveal';
      article.dataset.type = p.type;

      const head = doc.createElement('div');
      head.className = 'log-post__head';
      const chip = doc.createElement('span');
      chip.className = 'log-chip ' + p.chip;
      chip.textContent = p.tag;
      const time = doc.createElement('time');
      time.className = 'log-post__date';
      if (p.ts) time.dateTime = new Date(p.ts).toISOString();
      time.textContent = p.timeLabel ? p.dateLabel + ' · ' + p.timeLabel : p.dateLabel;
      head.append(chip, time);

      const h = doc.createElement('h3');
      h.className = 'log-post__title';
      h.textContent = p.headline;

      const body = doc.createElement('p');
      body.className = 'log-post__body';
      body.textContent = p.body;

      const sign = doc.createElement('p');
      sign.className = 'log-post__sign';
      sign.textContent = p.signOff;

      article.append(head, h, body, sign);
      frag.append(article);
    }
    container.append(frag);
    if (opts.announce && list) {
      container.setAttribute('aria-live', 'polite');
    }
    return posts.length;
  }
};

// Global handle so game code on any page can call window.JadonLog?.post(...)
// without importing the module.
if (typeof window !== 'undefined') {
  window.JadonLog = JadonLog;
}

export default JadonLog;
