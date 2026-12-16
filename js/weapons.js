/**
 * weapons.js
 *
 * How each rack entry actually fires. Stats (damage, price, cooldown)
 * stay in config.js; this file is the pattern of the shot.
 *
 * To add a weapon:
 *   1. Add a block to CONFIG.weapons and its id to CONFIG.weaponOrder.
 *   2. Add a branch in fireWeapon below.
 *   3. If it needs a new look, handle `style` in renderer.js.
 *   4. Add a part with the same id in CONFIG.ship.parts and SHIP_DRAW
 *      so the gun is bolted to the jet. Its muzzles are where these
 *      bullets leave.
 * The hangar lists whatever weaponOrder contains.
 */

import { CONFIG } from './config.js';
import { muzzleOffset } from './ship.js';

function spawn(game, opts) {
  game.spawnBullet({
    friendly: true,
    life: 1.4,
    pierce: 0,
    splash: 0,
    splashDamage: 0,
    homing: false,
    turn: 3,
    hit: new Set(),
    ...opts,
  });
}

function fireMg(player, game, spec) {
  const spread = (Math.random() - 0.5) * spec.spread;
  const angle = -Math.PI / 2 + spread;
  const muzzle = muzzleOffset('mg', player.shotIndex || 0);
  spawn(game, {
    x: player.x + muzzle.x,
    y: player.y + muzzle.y,
    vx: Math.cos(angle) * spec.speed,
    vy: Math.sin(angle) * spec.speed,
    damage: spec.damage,
    radius: spec.radius,
    life: spec.life,
    style: 'mg',
  });
}

function fireTwin(player, game, spec) {
  for (let side = 0; side < 2; side += 1) {
    const muzzle = muzzleOffset('twin', side);
    spawn(game, {
      x: player.x + muzzle.x,
      y: player.y + muzzle.y,
      vx: 0,
      vy: -spec.speed,
      damage: spec.damage,
      radius: spec.radius,
      life: spec.life,
      pierce: spec.pierce,
      style: 'laser',
    });
  }
}

function fireMissile(player, game, spec) {
  const muzzle = muzzleOffset('missile', player.shotIndex || 0);
  spawn(game, {
    x: player.x + muzzle.x,
    y: player.y + muzzle.y,
    vx: 0,
    vy: -spec.speed,
    damage: spec.damage,
    radius: spec.radius,
    life: spec.life,
    splash: spec.splash,
    splashDamage: spec.splashDamage,
    homing: true,
    turn: spec.turn,
    style: 'missile',
  });
}

function firePlasma(player, game, spec) {
  const muzzle = muzzleOffset('plasma', 0);
  spawn(game, {
    x: player.x + muzzle.x,
    y: player.y + muzzle.y,
    vx: (Math.random() - 0.5) * 16,
    vy: -spec.speed,
    damage: spec.damage,
    radius: spec.radius,
    life: spec.life,
    splash: spec.splash,
    splashDamage: spec.splashDamage,
    style: 'plasma',
  });
}

const FIRE = {
  mg: fireMg,
  twin: fireTwin,
  missile: fireMissile,
  plasma: firePlasma,
};

export const WEAPON_IDS = Object.keys(FIRE);

export function fireWeapon(id, player, game) {
  const spec = CONFIG.weapons[id];
  const fn = FIRE[id];
  if (!spec || !fn) return null;
  player.shotIndex = (player.shotIndex || 0) + 1;
  fn(player, game, spec);
  player.muzzle = 0.05;
  return spec.sfx;
}

function acquire(bullet, game) {
  let best = null;
  let bestScore = Infinity;
  for (const enemy of game.enemies) {
    if (enemy.dead) continue;
    const dx = enemy.x - bullet.x;
    const dy = enemy.y - bullet.y;
    // Targets already behind the missile are a last resort, or seekers
    // loop forever under an empty sky.
    let score = dx * dx + dy * dy;
    if (dy > 36) score += 90000;
    if (score < bestScore) {
      bestScore = score;
      best = enemy;
    }
  }
  return best;
}

/** Move one projectile. Homing steers; everything else is ballistic. */
export function stepBullet(bullet, dt, game) {
  if (bullet.homing) {
    const target = acquire(bullet, game);
    if (target) {
      const desired = Math.atan2(target.y - bullet.y, target.x - bullet.x);
      let current = Math.atan2(bullet.vy, bullet.vx);
      let diff = desired - current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const max = (bullet.turn ?? 3) * dt;
      diff = Math.max(-max, Math.min(max, diff));
      current += diff;
      const speed = Math.hypot(bullet.vx, bullet.vy) || 280;
      bullet.vx = Math.cos(current) * speed;
      bullet.vy = Math.sin(current) * speed;
    }
  }

  bullet.x += bullet.vx * dt;
  bullet.y += bullet.vy * dt;
  bullet.life -= dt;

  if (bullet.style === 'missile' && Math.random() < 0.65) {
    game.spawnParticle({
      x: bullet.x,
      y: bullet.y,
      vx: (Math.random() - 0.5) * 16,
      vy: (Math.random() - 0.5) * 16,
      life: 0.22,
      size: 2,
      color: Math.random() < 0.5 ? '#e8d8c4' : '#ffb15a',
      shape: 'square',
    });
  }
}
