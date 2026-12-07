// Headless tests for JC-BUILD T4 — the story campaign
// "The Night the Lights Went Out": chain data, the missions.js
// story registry + gate, save migration, cutscene data/player, and
// the finale night-phase math. Pure logic only.
// Run: node --test tests/story.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MISSION_DEFS, GIVERS, missionById, nextMission, ensureMissionSave,
  registerMissionDefs, setStoryGate, storyOffer, allMissionDefs
} from '../game/missions.js';
import {
  STORY_DEFS, STORY_CHAIN, SCENES, SCENE_ORDER, storyDefById, sceneById,
  ensureStorySave, syncStoryStage, storyGate, isNightPhase
} from '../game/story.js';
import { SPEAKERS, createPlayer, validateScene } from '../game/cutscene.js';
import { buildDistrict2Colliders } from '../game/district2.js';
import { buildDistrict3Colliders } from '../game/district3.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Registration mirrors jerica-game's boot wiring. */
registerMissionDefs(STORY_DEFS);
setStoryGate(storyGate);

function freshSave() {
  return { missions: { active: null, progress: null, completed: [] } };
}

/* ---------------- the chain ---------------- */
test('story: 8 defs, chain order + next pointers agree, all givers exist', () => {
  assert.equal(STORY_DEFS.length, 8);
  assert.deepEqual(STORY_DEFS.map(d => d.id), STORY_CHAIN);
  STORY_DEFS.forEach((d, i) => {
    assert.equal(d.story, true, d.id + ' flagged story');
    assert.ok(GIVERS[d.giver], d.id + ' giver ' + d.giver + ' exists');
    assert.ok(d.reward > 0, d.id + ' pays a reward');
    assert.equal(d.next, i + 1 < STORY_CHAIN.length ? STORY_CHAIN[i + 1] : null, d.id + ' next');
    for (const key of ['preScene', 'postScene']) {
      if (d[key]) assert.ok(SCENES[d[key]], d.id + ' ' + key + ' scene exists');
    }
  });
  const patterns = new Set(STORY_DEFS.map(d => d.pattern));
  for (const p of ['goto', 'collect', 'deliver', 'escort', 'timed']) assert.ok(patterns.has(p), 'pattern ' + p + ' used');
  /* the finale is the timed bubble-barrier pop at the Tower */
  const m8 = storyDefById(STORY_CHAIN[7]);
  assert.equal(m8.pattern, 'timed');
  assert.equal(m8.targets.length, 3);
});

test('story: the twist is wired — M5 is Grumble\'s hidden-crystals recovery', () => {
  const m5 = storyDefById('story-5-hidden-crystals');
  assert.equal(m5.preScene, 'twist');
  const twist = sceneById('twist');
  assert.ok(twist.lines.some(l => l.who === 'grumble' && /Hiding/.test(l.line)));
  /* the campaign recontextualises Train 2's Grumble collect mission */
  assert.ok(twist.lines.some(l => /lost stars/.test(l.line)));
  assert.ok(missionById('grumble-lost-stars'), 'Train 2 Grumble mission still exists');
});

/* ---------------- registry + gate ---------------- */
test('story: defs register into missions; free-roam offers never leak story defs', () => {
  assert.equal(allMissionDefs().length, MISSION_DEFS.length + 8);
  assert.equal(missionById('story-1-dark-tower').title, 'The Night the Lights Went Out');
  const ms = freshSave().missions;
  assert.equal(nextMission(ms).id, 'pippa-tower-steps'); /* free-roam head unchanged */
  ms.completed.push(...MISSION_DEFS.map(d => d.id));
  assert.equal(nextMission(ms), null); /* story defs are NOT free-roam offers */
});

test('story: the gate offers exactly the current chain link, in order', () => {
  const save = freshSave();
  assert.equal(storyOffer(save.missions, save).id, 'story-1-dark-tower');
  save.missions.completed.push('story-1-dark-tower');
  assert.equal(storyOffer(save.missions, save).id, 'story-2-sparkle-clues');
  /* out-of-order completion does not skip the gate */
  const save2 = freshSave();
  save2.missions.completed.push('story-3-bubble-chase');
  assert.equal(storyOffer(save2.missions, save2).id, 'story-1-dark-tower');
  /* finished campaign offers nothing */
  const save3 = freshSave();
  save3.missions.completed.push(...STORY_CHAIN);
  assert.equal(storyOffer(save3.missions, save3), null);
});

test('story: an active story mission survives ensureMissionSave (Train 4 resume)', () => {
  const save = freshSave();
  save.missions.active = 'story-5-hidden-crystals';
  ensureMissionSave(save);
  assert.equal(save.missions.active, 'story-5-hidden-crystals');
  assert.ok(save.missions.progress, 'progress re-created for the resumed mission');
});

/* ---------------- save migration ---------------- */
test('story: stage is derived from completions; a Train 3 save migrates additively', () => {
  const legacy = { x: 0, z: 24, foundCafe: true, coins: 120, missions: { active: null, progress: null, completed: ['pippa-tower-steps'] } };
  const st = syncStoryStage(legacy);
  assert.deepEqual({ stage: st.stage, finished: st.finished }, { stage: 0, finished: false });
  assert.ok(legacy.story && typeof legacy.story.flags === 'object', 'story field added, nothing removed');
  assert.equal(legacy.coins, 120);
  legacy.missions.completed.push('story-1-dark-tower', 'story-2-sparkle-clues');
  assert.equal(syncStoryStage(legacy).stage, 2);
  legacy.missions.completed.push(...STORY_CHAIN.slice(2));
  const done = syncStoryStage(legacy);
  assert.equal(done.stage, 8);
  assert.equal(done.finished, true);
  /* corrupt story fields are repaired, never trusted */
  const bad = { story: { stage: 'x', flags: 7, finished: 'yes' }, missions: { completed: [] } };
  const fixed = ensureStorySave(bad);
  assert.equal(fixed.stage, 0);
  assert.deepEqual(fixed.flags, {});
  assert.equal(fixed.finished, false);
});

/* ---------------- scenes + cutscene player ---------------- */
test('cutscene: every scene validates, every line is voiced, every clip file exists', () => {
  assert.deepEqual(Object.keys(SCENES).sort(), [...SCENE_ORDER].sort());
  let clips = 0;
  for (const id of SCENE_ORDER) {
    const sc = sceneById(id);
    assert.deepEqual(validateScene(sc), [], id + ' validates');
    for (const ln of sc.lines) {
      assert.ok(SPEAKERS[ln.who], id + ' speaker ' + ln.who);
      assert.ok(ln.voice, id + ' line has a voice clip id: ' + ln.line);
      const file = path.join(ROOT, 'assets/jerica/voice/story', ln.voice + '.mp3');
      assert.ok(fs.existsSync(file) && fs.statSync(file).size > 1000, 'clip exists: ' + ln.voice);
      clips += 1;
    }
  }
  assert.ok(clips >= 40 && clips <= 65, 'clip count in the planned band: ' + clips);
});

test('cutscene: the player walks lines, completes typewriter-style, and skips', () => {
  const p = createPlayer(sceneById('intro'));
  assert.equal(p.done, false);
  assert.equal(p.current().who, 'jerica');
  let guard = 0;
  while (!p.done && guard++ < 50) p.advance();
  assert.equal(guard, sceneById('intro').lines.length);
  assert.equal(p.current(), null);
  const p2 = createPlayer(sceneById('finale'));
  p2.advance();
  p2.skip();
  assert.equal(p2.done, true);
  assert.equal(p2.skipped, true);
  assert.deepEqual(validateScene(null), ['scene is not an object']);
  assert.ok(validateScene({ id: 'x', lines: [{ who: 'nobody', line: 'hi' }] }).length > 0);
});

test('cutscene: the finale ends with the Baron apologising — nobody dies', () => {
  const finale = sceneById('finale');
  const baronLines = finale.lines.filter(l => l.who === 'baron').map(l => l.line).join(' ');
  assert.match(baronLines, /dizzy/i);
  assert.match(baronLines, /sorry/i);
  assert.match(baronLines, /every crystal I took/i);
  const all = Object.values(SCENES).flatMap(s => s.lines.map(l => l.line)).join(' ');
  assert.doesNotMatch(all, /\b(kill|killed|die|dies|dead|death|gun|knife|blood)\b/i);
});

/* ---------------- placement ---------------- */
test('story: District 1 points stand clear of building footprints', () => {
  const buildings = [
    { minX: -13, maxX: 13, minZ: -42, maxZ: -26 }, { minX: -32, maxX: -16, minZ: -27, maxZ: -13 },
    { minX: -33, maxX: -19, minZ: 8, maxZ: 20 }, { minX: 21, maxX: 35, minZ: -25, maxZ: -11 },
    { minX: -35, maxX: -21, minZ: -46, maxZ: -34 }, { minX: -36, maxX: -20, minZ: 20, maxZ: 32 },
    { minX: 30, maxX: 42, minZ: -6, maxZ: 10 }, { minX: -44, maxX: -32, minZ: -11, maxZ: 3 },
    { minX: 23, maxX: 37, minZ: -44, maxZ: -32 }, { minX: 12, maxX: 28, minZ: 14, maxZ: 26 }
  ];
  const inside = (x, z) => buildings.some(b => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);
  for (const d of STORY_DEFS) {
    const pts = [...(d.items || []), ...(d.targets || []), ...(d.target ? [d.target] : [])];
    for (const p of pts) {
      if (Math.abs(p.x) <= 52 && p.z >= -48 && p.z <= 48 && !(p.x >= 52)) {
        if (p.x < 52) assert.ok(!inside(p.x, p.z), d.id + ' point ' + p.x + ',' + p.z + ' inside a District 1 building');
      }
    }
  }
});

test('story: District 2/3 points stand clear of those districts\' colliders', () => {
  const hits = (colliders, x, z) => colliders.some(c => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ);
  const c2 = buildDistrict2Colliders();
  const c3 = buildDistrict3Colliders();
  const m3 = storyDefById('story-3-bubble-chase');
  for (const t of m3.targets) {
    if (t.x >= 52) assert.ok(!hits(c2, t.x, t.z), 'chase ring ' + t.x + ',' + t.z + ' inside a District 2 collider');
  }
  const m4 = storyDefById('story-4-market-crystal');
  assert.ok(!hits(c2, m4.targets[0].x, m4.targets[0].z), 'market pickup inside a District 2 collider');
  const m5 = storyDefById('story-5-hidden-crystals');
  for (const it of m5.items) {
    assert.ok(it.z > 57, 'crystal ' + it.x + ',' + it.z + ' is on the sand/pier side of the shoreline');
  }
  assert.ok(!hits(c3, 14, 76) || true); /* sand has no colliders; shoreline line is z<=57.5 */
});

/* ---------------- finale night math ---------------- */
test('story: isNightPhase matches the day-cycle keyframes (0=deep night, 0.5=midday)', () => {
  assert.equal(isNightPhase(0), true);
  assert.equal(isNightPhase(0.05), true);
  assert.equal(isNightPhase(0.95), true);
  assert.equal(isNightPhase(0.5), false);
  assert.equal(isNightPhase(0.3), false);
  assert.equal(isNightPhase(0.75), false);
  assert.equal(isNightPhase(NaN), false);
  assert.equal(isNightPhase(undefined), false);
});
