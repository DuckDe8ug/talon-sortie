/**
 * levels.js
 *
 * Sectors are data. A wave is "at this time, spawn this many of that
 * type, on this path." The boss time is the length of the sector —
 * leave a breath after the last wave so the warning can play.
 *
 * Patterns (the path):
 *   sine-row   spread across the top, weaving down
 *   dive-row   commit toward the player's x, then pull out
 *   hover-row  drop in and loiter
 *   strafe     enter from the side named by `side`
 *   ground     sit on the scroll at fractional x positions in `xs`
 *
 * `drop: 'shield' | 'bomb' | 'money'` on a ground wave forces the
 * first unit's wreck to leave that pickup.
 * `at: 'road' | 'base' | 'shore'` parks a ground wave on the generated
 * map (tanks on the highway, turrets beside a town) instead of a raw x.
 *
 * `map` is the ground for the sector: biome, seed, and how the road,
 * shore, and wadi wander. Chunk size and cloud parallax are in
 * CONFIG.terrain. See README, "The ground".
 *
 * Copy the template at the bottom of this file to add a sector.
 */

import { spreadX } from './util.js';

function placeRow(wave, game, behavior) {
  const count = wave.count ?? 1;
  for (let i = 0; i < count; i += 1) {
    const x = spreadX(i, count, game.width, 58);
    game.spawnEnemy(wave.type, x, (wave.y ?? -28) - i * 36, {
      behavior,
      amp: wave.amp ?? 34,
    });
  }
}

export const PATTERNS = {
  'sine-row': (wave, game) => placeRow(wave, game, 'sine'),
  'dive-row': (wave, game) => placeRow(wave, game, 'dive'),
  'hover-row': (wave, game) => placeRow(wave, game, 'hover'),

  strafe(wave, game) {
    const count = wave.count ?? 3;
    const fromLeft = (wave.side ?? 'left') === 'left';
    for (let i = 0; i < count; i += 1) {
      game.spawnEnemy(wave.type, fromLeft ? -30 : game.width + 30, 78 + i * 48, {
        behavior: 'strafe',
        dir: fromLeft ? 1 : -1,
      });
    }
  },

  ground(wave, game) {
    if (wave.at) {
      const count = wave.count ?? 1;
      for (let i = 0; i < count; i += 1) {
        const y = -24 - i * 48;
        const x = game.anchorX
          ? game.anchorX(wave.at, y, i, count)
          : game.width * 0.5;
        game.spawnEnemy(wave.type, x, y, {
          behavior: 'ground',
          drop: i === 0 ? wave.drop : undefined,
          follow: wave.at === 'road' || wave.at === 'shore' ? wave.at : null,
          lane: i,
          lanes: count,
        });
      }
      return;
    }
    const spots = wave.xs ?? [0.5];
    spots.forEach((frac, i) => {
      game.spawnEnemy(wave.type, frac * game.width, -18 - i * 56, {
        behavior: 'ground',
        drop: i === 0 ? wave.drop : undefined,
      });
    });
  },
};

export function spawnWave(wave, game) {
  const pattern = PATTERNS[wave.pattern];
  if (!pattern) {
    console.warn(`[talon] Unknown pattern "${wave.pattern}".`);
    return;
  }
  pattern(wave, game);
}

/**
 * Layers to draw for a crossfade. The incoming texture's alpha goes
 * 0 → 1 over 1.8s; the previous one stays opaque underneath.
 */
export function terrainLayers(level, time) {
  const fallback = level.map?.biome || 'desert';
  const segments = level.terrainSchedule?.length
    ? level.terrainSchedule
    : [{ t: 0, terrain: fallback }];
  let index = 0;
  for (let i = 0; i < segments.length; i += 1) {
    if (time >= segments[i].t) index = i;
  }
  const fade = 1.8;
  if (index > 0 && time - segments[index].t < fade) {
    const alpha = (time - segments[index].t) / fade;
    return [
      { name: segments[index - 1].terrain, alpha: 1 },
      { name: segments[index].terrain, alpha },
    ];
  }
  return [{ name: segments[index].terrain, alpha: 1 }];
}

function cloneLevel(level) {
  return {
    ...level,
    waves: level.waves.map((wave) => ({
      ...wave,
      xs: wave.xs ? [...wave.xs] : undefined,
      spawned: false,
    })),
    boss: { ...level.boss, spawned: false, warned: false },
    terrainSchedule: level.terrainSchedule
      ? level.terrainSchedule.map((segment) => ({ ...segment }))
      : null,
  };
}

export function instantiateLevel(index) {
  const source = LEVELS[index];
  if (!source) throw new Error(`No sector at index ${index}`);
  return cloneLevel(source);
}

export const LEVELS = [
  {
    id: 'dust-channel',
    code: 'SECTOR 01',
    name: 'Dust Channel',
    brief: 'Armor is rolling up the dry basin. Break the column and drop the Dune Warden.',
    map: {
      biome: 'desert',
      seed: 0xd0571,
      featureEvery: 168,
      road: { bias: 0.74, wobble: 36, span: 320, width: 26 },
      wadi: { bias: 0.3, wobble: 110, span: 460, width: 36 },
    },
    scrollSpeed: 74,
    bossScroll: 32,
    boss: { type: 'duneWarden', t: 33 },
    waves: [
      { t: 1.3, pattern: 'sine-row', type: 'fighter', count: 3, amp: 28 },
      { t: 4.6, pattern: 'ground', type: 'tank', at: 'road', count: 2 },
      { t: 7.5, pattern: 'sine-row', type: 'fighter', count: 4, amp: 40 },
      { t: 10.6, pattern: 'ground', type: 'turret', at: 'base', count: 2 },
      { t: 13.4, pattern: 'sine-row', type: 'bomber', count: 1, amp: 16 },
      { t: 14.2, pattern: 'sine-row', type: 'fighter', count: 2, amp: 52 },
      { t: 17.4, pattern: 'strafe', type: 'interceptor', count: 3, side: 'left' },
      { t: 20.6, pattern: 'ground', type: 'depot', at: 'base', count: 1, drop: 'shield' },
      { t: 21.2, pattern: 'ground', type: 'tank', at: 'road', count: 2 },
      { t: 24.4, pattern: 'strafe', type: 'interceptor', count: 3, side: 'right' },
      { t: 27.2, pattern: 'dive-row', type: 'fighter', count: 3 },
      { t: 29.4, pattern: 'sine-row', type: 'fighter', count: 4, amp: 34 },
    ],
  },
  {
    id: 'glass-coast',
    code: 'SECTOR 02',
    name: 'Glass Coast',
    brief: 'Cross the water, then the harbor blocks. Tidebreaker holds the port.',
    map: {
      biome: 'coast',
      seed: 0xc0a57,
      featureEvery: 164,
      inlets: true,
      shore: { bias: 0.34, wobble: 36, span: 340, inlet: 120 },
      road: { inset: 118, wobble: 22, span: 300, width: 22 },
    },
    scrollSpeed: 86,
    bossScroll: 36,
    boss: { type: 'tidebreaker', t: 34 },
    waves: [
      { t: 1.1, pattern: 'sine-row', type: 'fighter', count: 4, amp: 32 },
      { t: 3.8, pattern: 'strafe', type: 'interceptor', count: 3, side: 'left' },
      { t: 6.4, pattern: 'ground', type: 'turret', at: 'base', count: 2 },
      { t: 9.2, pattern: 'hover-row', type: 'gunship', count: 2 },
      { t: 12.4, pattern: 'sine-row', type: 'bomber', count: 2, amp: 22 },
      { t: 15.6, pattern: 'ground', type: 'depot', at: 'base', count: 1 },
      { t: 16.4, pattern: 'strafe', type: 'interceptor', count: 4, side: 'right' },
      { t: 19.6, pattern: 'hover-row', type: 'gunship', count: 1 },
      { t: 20.4, pattern: 'sine-row', type: 'fighter', count: 4, amp: 46 },
      { t: 23.4, pattern: 'ground', type: 'tank', at: 'road', count: 3 },
      { t: 26.2, pattern: 'dive-row', type: 'gunship', count: 2 },
      { t: 28.8, pattern: 'sine-row', type: 'fighter', count: 5, amp: 28 },
    ],
  },
];

function W(t, pattern, type, count, extra = {}) {
  return { t, pattern, type, count, ...extra };
}

/** HP, payout, and rate of fire relative to the stat block. Sectors 1–2 stay at 1. */
function threat(index) {
  const t = index - 1;
  return {
    hp: 1 + t * 0.055,
    pay: 1 + t * 0.07,
    fire: 1 + t * 0.025,
  };
}

function sector(index, fields) {
  return { threat: threat(index), scrollSpeed: 78 + index * 1.4, bossScroll: 30 + index * 0.3, ...fields };
}

LEVELS.push(
  sector(2, {
    id: 'white-reach', code: 'SECTOR 03', name: 'White Reach',
    brief: 'Snow buries the road. Helicopters hunt anything that moves. Drop the Frost Warden.',
    map: { biome: 'tundra', seed: 0x71ce, featureEvery: 180, road: { bias: 0.68, wobble: 28, span: 300, width: 24 } },
    boss: { type: 'frostWarden', t: 36 },
    waves: [
      W(1.2, 'sine-row', 'fighter', 3, { amp: 30 }),
      W(4.2, 'hover-row', 'heli', 2),
      W(7.4, 'ground', 'armor', 2, { at: 'road' }),
      W(10.4, 'ground', 'sam', 1, { at: 'base' }),
      W(13.2, 'strafe', 'interceptor', 3, { side: 'left' }),
      W(16.4, 'sine-row', 'fighter', 4, { amp: 36 }),
      W(19.6, 'hover-row', 'heli', 2),
      W(22.8, 'ground', 'armor', 3, { at: 'road' }),
      W(26.2, 'dive-row', 'fighter', 3),
      W(29.4, 'ground', 'aa', 2, { at: 'base' }),
      W(32.2, 'sine-row', 'bomber', 2, { amp: 18 }),
    ],
  }),
  sector(3, {
    id: 'pack-ice', code: 'SECTOR 04', name: 'Pack Ice',
    brief: 'The sea is a sheet of floes. Gunboats work the leads. Floe Breaker waits at the pack.',
    map: { biome: 'ice', seed: 0x1ce5, featureEvery: 176, inlets: true, shore: { bias: 0.4, wobble: 28, span: 320, inlet: 90 }, road: { inset: 100, wobble: 16, span: 280, width: 20 } },
    boss: { type: 'floeBreaker', t: 36 },
    waves: [
      W(1.1, 'ground', 'boat', 2, { at: 'shore' }),
      W(4, 'hover-row', 'heli', 2),
      W(7.2, 'strafe', 'interceptor', 3, { side: 'right' }),
      W(10.2, 'ground', 'boat', 3, { at: 'shore' }),
      W(13.4, 'sine-row', 'fighter', 4, { amp: 34 }),
      W(16.6, 'hover-row', 'heli', 2),
      W(19.8, 'ground', 'sam', 2, { at: 'base' }),
      W(23, 'strafe', 'interceptor', 4, { side: 'left' }),
      W(26.4, 'ground', 'boat', 3, { at: 'shore' }),
      W(29.6, 'dive-row', 'heli', 2),
      W(32.4, 'sine-row', 'fighter', 4, { amp: 28 }),
    ],
  }),
  sector(4, {
    id: 'green-cut', code: 'SECTOR 05', name: 'Green Cut',
    brief: 'The river is the only road. Canopy King owns the bend.',
    map: { biome: 'jungle', seed: 0x6e11, featureEvery: 168, road: { bias: 0.7, wobble: 24, span: 280, width: 22 } },
    boss: { type: 'canopyKing', t: 36 },
    waves: [
      W(1.2, 'sine-row', 'fighter', 4, { amp: 26 }),
      W(4.2, 'hover-row', 'gunship', 2),
      W(7.2, 'ground', 'boat', 2, { at: 'shore' }),
      W(10.4, 'ground', 'turret', 2, { at: 'base' }),
      W(13.4, 'sine-row', 'bomber', 2, { amp: 16 }),
      W(16.6, 'strafe', 'interceptor', 3, { side: 'left' }),
      W(19.6, 'hover-row', 'gunship', 2),
      W(22.8, 'ground', 'boat', 3, { at: 'shore' }),
      W(26, 'dive-row', 'fighter', 4),
      W(29.2, 'ground', 'turret', 3, { at: 'base' }),
      W(32.2, 'sine-row', 'fighter', 5, { amp: 32 }),
    ],
  }),
  sector(5, {
    id: 'cinder-basin', code: 'SECTOR 06', name: 'Cinder Basin',
    brief: 'Ash, lava, and a column that does not stop for either. Ash Tyrant holds the vent.',
    map: { biome: 'volcano', seed: 0xa54, featureEvery: 172, road: { bias: 0.66, wobble: 22, span: 300, width: 24 } },
    boss: { type: 'ashTyrant', t: 36 },
    waves: [
      W(1.1, 'sine-row', 'bomber', 2, { amp: 14 }),
      W(4, 'ground', 'armor', 2, { at: 'road' }),
      W(7.2, 'ground', 'sam', 2, { at: 'base' }),
      W(10.2, 'strafe', 'interceptor', 4, { side: 'right' }),
      W(13.4, 'ground', 'turret', 2, { at: 'base' }),
      W(16.4, 'sine-row', 'fighter', 4, { amp: 30 }),
      W(19.6, 'ground', 'armor', 3, { at: 'road' }),
      W(22.8, 'hover-row', 'gunship', 2),
      W(26, 'ground', 'aa', 2, { at: 'base' }),
      W(29.2, 'dive-row', 'bomber', 2),
      W(32.2, 'sine-row', 'fighter', 5, { amp: 24 }),
    ],
  }),
  sector(6, {
    id: 'red-slot', code: 'SECTOR 07', name: 'Red Slot',
    brief: 'The canyon funnels everything onto one road. Slot Warden is a meaner Dune Warden.',
    map: { biome: 'canyon', seed: 0x5107, featureEvery: 170, road: { bias: 0.62, wobble: 18, span: 260, width: 24 } },
    boss: { type: 'slotWarden', t: 36 },
    waves: [
      W(1.2, 'ground', 'tank', 3, { at: 'road' }),
      W(4.4, 'sine-row', 'fighter', 4, { amp: 22 }),
      W(7.4, 'strafe', 'interceptor', 3, { side: 'left' }),
      W(10.6, 'ground', 'armor', 2, { at: 'road' }),
      W(13.6, 'dive-row', 'fighter', 3),
      W(16.6, 'ground', 'turret', 2, { at: 'base' }),
      W(19.6, 'sine-row', 'bomber', 2, { amp: 12 }),
      W(22.8, 'ground', 'tank', 3, { at: 'road' }),
      W(26, 'strafe', 'interceptor', 4, { side: 'right' }),
      W(29.2, 'ground', 'sam', 2, { at: 'base' }),
      W(32.2, 'sine-row', 'fighter', 5, { amp: 20 }),
    ],
  }),
  sector(7, {
    id: 'high-saddle', code: 'SECTOR 08', name: 'High Saddle',
    brief: 'Switchbacks and rotors. Peak Guard rains fire down the saddle.',
    map: { biome: 'alpine', seed: 0xa190, featureEvery: 184, road: { bias: 0.58, wobble: 34, span: 240, width: 20 } },
    boss: { type: 'peakGuard', t: 36 },
    waves: [
      W(1.1, 'hover-row', 'heli', 2),
      W(4.2, 'sine-row', 'fighter', 3, { amp: 40 }),
      W(7.2, 'ground', 'aa', 2, { at: 'base' }),
      W(10.4, 'strafe', 'interceptor', 4, { side: 'left' }),
      W(13.4, 'hover-row', 'heli', 3),
      W(16.6, 'ground', 'sam', 1, { at: 'base' }),
      W(19.4, 'sine-row', 'fighter', 4, { amp: 36 }),
      W(22.6, 'dive-row', 'heli', 2),
      W(25.8, 'ground', 'aa', 3, { at: 'base' }),
      W(29, 'strafe', 'interceptor', 4, { side: 'right' }),
      W(32, 'hover-row', 'heli', 2),
    ],
  }),
  sector(8, {
    id: 'hedgerow', code: 'SECTOR 09', name: 'Hedgerow',
    brief: 'Villages, barns, and an armored column using the lanes. Harvester clears the fields.',
    map: { biome: 'farm', seed: 0xf4a3, featureEvery: 160, road: { bias: 0.64, wobble: 20, span: 280, width: 22 } },
    boss: { type: 'harvester', t: 36 },
    waves: [
      W(1.2, 'ground', 'armor', 2, { at: 'road' }),
      W(4.2, 'sine-row', 'fighter', 4, { amp: 28 }),
      W(7.2, 'sine-row', 'bomber', 2, { amp: 14 }),
      W(10.4, 'ground', 'turret', 2, { at: 'base' }),
      W(13.4, 'ground', 'armor', 3, { at: 'road' }),
      W(16.6, 'strafe', 'interceptor', 3, { side: 'right' }),
      W(19.6, 'dive-row', 'fighter', 3),
      W(22.6, 'ground', 'sam', 2, { at: 'base' }),
      W(25.8, 'sine-row', 'bomber', 2, { amp: 18 }),
      W(29, 'ground', 'armor', 3, { at: 'road' }),
      W(32, 'hover-row', 'gunship', 2),
    ],
  }),
  sector(9, {
    id: 'stack-works', code: 'SECTOR 10', name: 'Stack Works',
    brief: 'Factories, fuel, and AA on every roof. Millwright runs the yard.',
    map: { biome: 'industrial', seed: 0x57ac, featureEvery: 156, road: { bias: 0.6, wobble: 16, span: 260, width: 26 } },
    boss: { type: 'millwright', t: 36 },
    waves: [
      W(1, 'ground', 'aa', 2, { at: 'base' }),
      W(3.8, 'ground', 'armor', 2, { at: 'road' }),
      W(6.8, 'hover-row', 'gunship', 2),
      W(9.8, 'ground', 'sam', 2, { at: 'base' }),
      W(12.8, 'sine-row', 'fighter', 4, { amp: 24 }),
      W(15.8, 'ground', 'aa', 3, { at: 'base' }),
      W(18.8, 'strafe', 'interceptor', 4, { side: 'left' }),
      W(22, 'ground', 'armor', 3, { at: 'road' }),
      W(25.2, 'hover-row', 'gunship', 2),
      W(28.4, 'dive-row', 'bomber', 2),
      W(31.6, 'ground', 'sam', 2, { at: 'base' }),
    ],
  }),
  sector(10, {
    id: 'neon-grid', code: 'SECTOR 11', name: 'Neon Grid',
    brief: 'A city that never switches the lights off. Blackout flies the grid.',
    map: { biome: 'night', seed: 0x6e0, featureEvery: 150, road: { bias: 0.55, wobble: 14, span: 240, width: 24 } },
    boss: { type: 'blackout', t: 36 },
    waves: [
      W(1, 'strafe', 'interceptor', 4, { side: 'left' }),
      W(3.6, 'hover-row', 'heli', 2),
      W(6.6, 'ground', 'aa', 2, { at: 'base' }),
      W(9.6, 'sine-row', 'fighter', 5, { amp: 30 }),
      W(12.6, 'strafe', 'interceptor', 4, { side: 'right' }),
      W(15.8, 'hover-row', 'heli', 3),
      W(18.8, 'ground', 'sam', 2, { at: 'base' }),
      W(21.8, 'dive-row', 'fighter', 4),
      W(25, 'ground', 'aa', 3, { at: 'base' }),
      W(28.2, 'sine-row', 'bomber', 2, { amp: 16 }),
      W(31.4, 'hover-row', 'heli', 2),
    ],
  }),
  sector(11, {
    id: 'blackwater', code: 'SECTOR 12', name: 'Blackwater',
    brief: 'Reeds, still water, and boats that do not drift. Bog Queen sits in the channel.',
    map: { biome: 'swamp', seed: 0xb0c, featureEvery: 170, road: { bias: 0.72, wobble: 20, span: 300, width: 20 } },
    boss: { type: 'bogQueen', t: 36 },
    waves: [
      W(1.1, 'ground', 'boat', 3, { at: 'shore' }),
      W(4.2, 'hover-row', 'gunship', 2),
      W(7.2, 'ground', 'turret', 2, { at: 'base' }),
      W(10.2, 'sine-row', 'fighter', 4, { amp: 22 }),
      W(13.4, 'ground', 'boat', 3, { at: 'shore' }),
      W(16.4, 'ground', 'sam', 2, { at: 'base' }),
      W(19.4, 'hover-row', 'gunship', 2),
      W(22.6, 'strafe', 'interceptor', 3, { side: 'left' }),
      W(25.8, 'ground', 'boat', 3, { at: 'shore' }),
      W(29, 'dive-row', 'fighter', 3),
      W(32, 'ground', 'turret', 3, { at: 'base' }),
    ],
  }),
  sector(12, {
    id: 'chain-isles', code: 'SECTOR 13', name: 'Chain Isles',
    brief: 'Islands, piers, and a boss that fights like a harder Tidebreaker.',
    map: { biome: 'archipelago', seed: 0x151e, featureEvery: 164, inlets: true, shore: { bias: 0.38, wobble: 30, span: 300, inlet: 100 }, road: { inset: 108, wobble: 18, span: 280, width: 20 } },
    boss: { type: 'atoll', t: 36 },
    waves: [
      W(1, 'ground', 'boat', 3, { at: 'shore' }),
      W(3.8, 'sine-row', 'fighter', 4, { amp: 32 }),
      W(6.8, 'hover-row', 'heli', 2),
      W(9.8, 'ground', 'turret', 2, { at: 'base' }),
      W(12.8, 'strafe', 'interceptor', 4, { side: 'right' }),
      W(15.8, 'ground', 'boat', 3, { at: 'shore' }),
      W(18.8, 'hover-row', 'heli', 2),
      W(22, 'sine-row', 'bomber', 2, { amp: 16 }),
      W(25, 'ground', 'sam', 2, { at: 'base' }),
      W(28.2, 'dive-row', 'fighter', 4),
      W(31.4, 'ground', 'boat', 3, { at: 'shore' }),
    ],
  }),
  sector(13, {
    id: 'rig-line', code: 'SECTOR 14', name: 'Rig Line',
    brief: 'Platforms in dark water. Derrick is the last rig that still answers.',
    map: { biome: 'rig', seed: 0x14c, featureEvery: 168, shore: { bias: 0.32, wobble: 22, span: 320, inlet: 70 }, road: { inset: 120, wobble: 12, span: 260, width: 18 } },
    boss: { type: 'derrick', t: 36 },
    waves: [
      W(1, 'ground', 'boat', 3, { at: 'shore' }),
      W(3.8, 'ground', 'sam', 2, { at: 'base' }),
      W(6.8, 'hover-row', 'heli', 2),
      W(9.8, 'hover-row', 'gunship', 2),
      W(12.8, 'ground', 'boat', 3, { at: 'shore' }),
      W(15.8, 'sine-row', 'fighter', 4, { amp: 26 }),
      W(18.8, 'ground', 'aa', 2, { at: 'base' }),
      W(22, 'strafe', 'interceptor', 4, { side: 'left' }),
      W(25.2, 'ground', 'sam', 2, { at: 'base' }),
      W(28.4, 'dive-row', 'heli', 2),
      W(31.4, 'ground', 'boat', 4, { at: 'shore' }),
    ],
  }),
  sector(14, {
    id: 'glass-pan', code: 'SECTOR 15', name: 'Glass Pan',
    brief: 'Salt to the horizon. Mirage is the thing that is actually there.',
    map: { biome: 'salt', seed: 0x5a17, featureEvery: 190, road: { bias: 0.5, wobble: 40, span: 360, width: 28 } },
    boss: { type: 'mirage', t: 36 },
    waves: [
      W(1, 'strafe', 'interceptor', 4, { side: 'left' }),
      W(3.6, 'sine-row', 'fighter', 4, { amp: 48 }),
      W(6.6, 'ground', 'armor', 2, { at: 'road' }),
      W(9.6, 'strafe', 'interceptor', 4, { side: 'right' }),
      W(12.6, 'dive-row', 'fighter', 3),
      W(15.6, 'ground', 'sam', 2, { at: 'base' }),
      W(18.6, 'sine-row', 'fighter', 5, { amp: 40 }),
      W(21.8, 'ground', 'armor', 3, { at: 'road' }),
      W(25, 'hover-row', 'heli', 2),
      W(28.2, 'strafe', 'interceptor', 5, { side: 'left' }),
      W(31.4, 'sine-row', 'bomber', 2, { amp: 20 }),
    ],
  }),
  sector(15, {
    id: 'hardstand', code: 'SECTOR 16', name: 'Hardstand',
    brief: 'A military strip. Fighters launch in pairs. Runway is the last one up.',
    map: { biome: 'airbase', seed: 0xa1b, featureEvery: 150, road: { bias: 0.48, wobble: 10, span: 400, width: 30 } },
    boss: { type: 'runway', t: 36 },
    waves: [
      W(1, 'sine-row', 'fighter', 4, { amp: 20 }),
      W(3.4, 'sine-row', 'bomber', 2, { amp: 10 }),
      W(6.2, 'ground', 'aa', 2, { at: 'base' }),
      W(9.2, 'strafe', 'interceptor', 4, { side: 'right' }),
      W(12.2, 'ground', 'sam', 2, { at: 'base' }),
      W(15.2, 'dive-row', 'fighter', 4),
      W(18.2, 'sine-row', 'bomber', 2, { amp: 14 }),
      W(21.4, 'ground', 'aa', 3, { at: 'base' }),
      W(24.6, 'hover-row', 'heli', 2),
      W(27.8, 'sine-row', 'fighter', 5, { amp: 24 }),
      W(31, 'ground', 'sam', 2, { at: 'base' }),
    ],
  }),
  sector(16, {
    id: 'switchyard', code: 'SECTOR 17', name: 'Switchyard',
    brief: 'Rails, consists, and guns between the sheds. Iron Consist will not leave the main line.',
    map: { biome: 'rail', seed: 0x7a11, featureEvery: 154, road: { bias: 0.58, wobble: 12, span: 280, width: 22 } },
    boss: { type: 'ironConsist', t: 36 },
    waves: [
      W(1, 'ground', 'train', 1, { at: 'road' }),
      W(3.6, 'ground', 'armor', 2, { at: 'road' }),
      W(6.6, 'ground', 'aa', 2, { at: 'base' }),
      W(9.6, 'sine-row', 'fighter', 4, { amp: 22 }),
      W(12.6, 'ground', 'train', 2, { at: 'road' }),
      W(15.6, 'ground', 'turret', 2, { at: 'base' }),
      W(18.6, 'strafe', 'interceptor', 4, { side: 'left' }),
      W(21.8, 'ground', 'armor', 3, { at: 'road' }),
      W(25, 'hover-row', 'gunship', 2),
      W(28.2, 'ground', 'aa', 3, { at: 'base' }),
      W(31.2, 'ground', 'train', 2, { at: 'road' }),
    ],
  }),
  sector(17, {
    id: 'spillway', code: 'SECTOR 18', name: 'Spillway',
    brief: 'The dam holds a reservoir and a gun line. Sluice opens when you reach the wall.',
    map: { biome: 'dam', seed: 0xda3, featureEvery: 176, road: { bias: 0.7, wobble: 18, span: 300, width: 22 } },
    boss: { type: 'sluice', t: 36 },
    waves: [
      W(1, 'ground', 'boat', 2, { at: 'shore' }),
      W(3.8, 'ground', 'sam', 2, { at: 'base' }),
      W(6.8, 'ground', 'armor', 2, { at: 'road' }),
      W(9.8, 'hover-row', 'gunship', 2),
      W(12.8, 'sine-row', 'fighter', 4, { amp: 26 }),
      W(15.8, 'ground', 'aa', 2, { at: 'base' }),
      W(18.8, 'ground', 'boat', 3, { at: 'shore' }),
      W(22, 'dive-row', 'fighter', 3),
      W(25.2, 'ground', 'sam', 2, { at: 'base' }),
      W(28.4, 'ground', 'armor', 3, { at: 'road' }),
      W(31.4, 'hover-row', 'gunship', 2),
    ],
  }),
  sector(18, {
    id: 'overcast', code: 'SECTOR 19', name: 'Overcast',
    brief: 'Above the weather. The ground is cloud and the guns are rotors. Stratus is the ceiling.',
    map: { biome: 'cloud', seed: 0xc10d, featureEvery: 200, road: { bias: 0.5, wobble: 30, span: 340, width: 18 } },
    scrollSpeed: 108,
    boss: { type: 'stratus', t: 36 },
    waves: [
      W(1, 'hover-row', 'heli', 3),
      W(3.4, 'strafe', 'interceptor', 4, { side: 'right' }),
      W(6.2, 'sine-row', 'bomber', 2, { amp: 20 }),
      W(9.2, 'sine-row', 'fighter', 5, { amp: 36 }),
      W(12.2, 'hover-row', 'heli', 3),
      W(15.2, 'dive-row', 'fighter', 4),
      W(18.2, 'strafe', 'interceptor', 4, { side: 'left' }),
      W(21.4, 'hover-row', 'gunship', 2),
      W(24.6, 'sine-row', 'fighter', 5, { amp: 28 }),
      W(27.8, 'hover-row', 'heli', 3),
      W(31, 'sine-row', 'bomber', 2, { amp: 12 }),
    ],
  }),
  sector(19, {
    id: 'iron-keep', code: 'SECTOR 20', name: 'Iron Keep',
    brief: 'The fortress at the end of the map. Armor, SAMs, and Iron Keep.',
    map: { biome: 'fortress', seed: 0x1ee9, featureEvery: 148, road: { bias: 0.56, wobble: 12, span: 240, width: 26 } },
    scrollSpeed: 112,
    bossScroll: 28,
    boss: { type: 'ironKeep', t: 36 },
    waves: [
      W(0.8, 'ground', 'armor', 3, { at: 'road' }),
      W(3.2, 'ground', 'sam', 2, { at: 'base' }),
      W(5.6, 'ground', 'aa', 3, { at: 'base' }),
      W(8.2, 'hover-row', 'gunship', 2),
      W(11, 'sine-row', 'fighter', 5, { amp: 24 }),
      W(13.8, 'ground', 'armor', 3, { at: 'road' }),
      W(16.6, 'hover-row', 'heli', 2),
      W(19.4, 'strafe', 'interceptor', 4, { side: 'left' }),
      W(22.2, 'ground', 'aa', 3, { at: 'base' }),
      W(25, 'dive-row', 'gunship', 2),
      W(27.8, 'ground', 'sam', 2, { at: 'base' }),
      W(30.6, 'sine-row', 'bomber', 2, { amp: 12 }),
      W(33, 'ground', 'armor', 3, { at: 'road' }),
    ],
  }),
);

/*
 * Template — push another object onto LEVELS:
 *
 * {
 *   id: 'night-ridge',
 *   code: 'SECTOR 03',
 *   name: 'Night Ridge',
 *   brief: 'One sentence the debrief can repeat.',
 *   map: {
 *     biome: 'desert',          // or 'coast'
 *     seed: 0xabc,
 *     featureEvery: 180,        // pixels between fuel stops, lots, towns
 *     road: { bias: 0.6, wobble: 50, span: 300, width: 26 },
 *     // wadi: { bias: 0.3, wobble: 80, span: 480, width: 34 },
 *     // shore: { bias: 0.34, wobble: 36, span: 340, inlet: 110 },
 *   },
 *   scrollSpeed: 80,
 *   bossScroll: 34,
 *   boss: { type: 'duneWarden', t: 40 },   // type must exist in bosses.js
 *   waves: [
 *     { t: 2, pattern: 'sine-row', type: 'fighter', count: 3 },
 *   ],
 * }
 */
