/**
 * shots.js
 *
 * Shared constructor for hostile rounds. Weapons call game.spawnBullet
 * directly; enemies and bosses come through here so the flak cap lives
 * in one place.
 */

import { CONFIG } from './config.js';

export function spawnEnemyBullet(game, opts) {
  let hostile = 0;
  for (const bullet of game.bullets) {
    if (!bullet.friendly) hostile += 1;
  }
  if (hostile >= CONFIG.maxEnemyBullets) return;
  game.spawnBullet({
    friendly: false,
    style: 'enemy',
    life: 4.2,
    radius: 4,
    damage: 11,
    ...opts,
  });
}
