/**
 * Checks that sectors, enemies, weapons, and sprite maps agree with
 * each other. Run from the repo root: `node scripts/check-content.mjs`
 * No browser and no assets — this only imports the data modules.
 */

import { CONFIG } from '../js/config.js';
import { LEVELS, PATTERNS, instantiateLevel } from '../js/levels.js';
import { ENEMY_TYPES } from '../js/entities.js';
import { WEAPON_IDS } from '../js/weapons.js';
import { ANCHORS, BIOMES } from '../js/terrain.js';
import { SHIP_DRAW } from '../js/ship.js';
import { SPRITE_MAPS } from '../js/spriteData.js';
import { padRows } from '../js/util.js';

const problems = [];

function bad(message) {
  problems.push(message);
}

const procedural = new Set([
  'duneWarden', 'tidebreaker', 'frostWarden', 'floeBreaker', 'canopyKing',
  'ashTyrant', 'slotWarden', 'peakGuard', 'harvester', 'millwright',
  'blackout', 'bogQueen', 'atoll', 'derrick', 'mirage', 'runway',
  'ironConsist', 'sluice', 'stratus', 'ironKeep',
  'car', 'truck', 'fuelpump', 'fueltank',
  'boat', 'train', 'sam', 'heli', 'aa', 'armor',
]);

for (const [name, rows] of Object.entries(SPRITE_MAPS)) {
  try {
    padRows(rows, name);
  } catch (err) {
    bad(err.message);
  }
}

for (const id of CONFIG.weaponOrder) {
  if (!CONFIG.weapons[id]) bad(`weaponOrder id "${id}" has no CONFIG.weapons block`);
  if (!WEAPON_IDS.includes(id)) bad(`weaponOrder id "${id}" has no fire function`);
}
for (const id of WEAPON_IDS) {
  if (!CONFIG.weaponOrder.includes(id)) bad(`fire function "${id}" is missing from weaponOrder`);
}

const configEnemies = Object.keys(CONFIG.enemies);
const typeEnemies = Object.keys(ENEMY_TYPES);
for (const id of configEnemies) {
  if (!ENEMY_TYPES[id]) bad(`CONFIG.enemies.${id} has no ENEMY_TYPES entry`);
  if (!procedural.has(id) && !SPRITE_MAPS[id]) bad(`enemy "${id}" has no sprite map`);
}
for (const id of typeEnemies) {
  if (!CONFIG.enemies[id]) bad(`ENEMY_TYPES.${id} has no CONFIG.enemies block`);
}

for (const part of CONFIG.ship.parts) {
  if (!SHIP_DRAW[part.id]) bad(`ship part "${part.id}" has no SHIP_DRAW function`);
}
for (const id of CONFIG.weaponOrder) {
  if (!CONFIG.ship.parts.some((part) => part.id === id)) {
    bad(`weapon "${id}" has no matching ship part`);
  }
}

if (LEVELS.length !== 20) bad(`expected 20 sectors, found ${LEVELS.length}`);

LEVELS.forEach((level, index) => {
  const copy = instantiateLevel(index);
  if (copy.waves.some((wave) => wave.spawned)) bad(`${level.id} clone started already spawned`);
  if (!level.map || !BIOMES.includes(level.map.biome)) {
    bad(`${level.id} map.biome must be one of ${BIOMES.join(', ')}`);
  }
  if (!copy.map) bad(`${level.id} clone dropped its map`);
  if (!ENEMY_TYPES[level.boss.type]) bad(`${level.id} boss "${level.boss.type}" is missing`);
  if (!CONFIG.enemies[level.boss.type]) bad(`${level.id} boss has no stat block`);
  let previous = -1;
  for (const wave of level.waves) {
    if (!PATTERNS[wave.pattern]) bad(`${level.id} pattern "${wave.pattern}"`);
    if (!ENEMY_TYPES[wave.type]) bad(`${level.id} wave type "${wave.type}"`);
    if (wave.t < previous) bad(`${level.id} waves are not in time order`);
    if (wave.t >= level.boss.t) bad(`${level.id} wave at t=${wave.t} is not before the boss`);
    if (wave.at && !ANCHORS.includes(wave.at)) bad(`${level.id} anchor "${wave.at}"`);
    previous = wave.t;
  }
});

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

console.log(`content ok — ${LEVELS.length} sectors, ${typeEnemies.length} enemy types, ${WEAPON_IDS.length} weapons`);
