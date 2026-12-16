/**
 * entities.js
 *
 * Everything that isn't the player: how an enemy moves, when it shoots,
 * and the tiny helpers that build bullets, pickups, and particles.
 *
 * Motion comes from a behavior name (`sine`, `strafe`, `dive`, `hover`,
 * `ground`). Guns come from the type (`aimed`, `lob`, `spread`, `drift`).
 * A wave can put a fighter on a dive without inventing a new enemy —
 * the body and the gun stay, the path changes. See levels.js.
 *
 * Boss scripts live in bosses.js and are merged into ENEMY_TYPES here
 * so the rest of the game can treat "duneWarden" like any other type.
 */

import { CONFIG } from './config.js';
import { angleTo, clamp, uid } from './util.js';
import { spawnEnemyBullet } from './shots.js';
import { BOSS_TYPES } from './bosses.js';

const BEHAVIORS = {
  sine(enemy, _dt, _game) {
    const stats = CONFIG.enemies[enemy.type];
    const freq = stats.freq ?? 2;
    const amp = enemy.amp ?? 36;
    // Derivative of sin(age * freq) * amp, so the path is a real sine
    // rather than a velocity that wanders off.
    enemy.vx = Math.cos(enemy.age * freq + enemy.seed) * amp * freq;
    enemy.vy = stats.speed;
  },

  strafe(enemy, _dt, _game) {
    const stats = CONFIG.enemies[enemy.type];
    enemy.vx = (enemy.dir || 1) * stats.speed;
    enemy.vy = stats.drift ?? 34;
  },

  dive(enemy, _dt, game) {
    const stats = CONFIG.enemies[enemy.type];
    if (enemy.age < 1.45 && game.player) {
      enemy.vx = (game.player.x - enemy.x) * 0.85;
      enemy.vy = stats.speed * 2.05;
    } else {
      enemy.vx = Math.cos(enemy.age * 1.5 + enemy.seed) * 48;
      enemy.vy = stats.speed;
    }
  },

  hover(enemy, _dt, _game) {
    const stats = CONFIG.enemies[enemy.type];
    if (enemy.age < 1.15) {
      // originX is the spawn x, so a formation doesn't collapse to center.
      enemy.vx = ((enemy.originX ?? enemy.x) - enemy.x) * 1.2;
      enemy.vy = stats.speed * 1.55;
    } else if (enemy.age < 7) {
      enemy.vx = Math.cos(enemy.age * 1.05 + enemy.seed) * 70;
      enemy.vy = Math.cos(enemy.age * 1.4 + enemy.seed) * 18;
    } else {
      // Don't let a gunship camp the top of the sector forever.
      enemy.vx = Math.cos(enemy.age + enemy.seed) * 40;
      enemy.vy = stats.speed;
    }
  },

  ground(enemy, dt, game) {
    enemy.vy = game.scrollSpeed;
    // Tanks hug the painted road as it bends. Parked vehicles stay put
    // on the pad they spawned on; that pad scrolls with them.
    if ((enemy.follow === 'road' || enemy.follow === 'shore') && game.anchorX) {
      const target = game.anchorX(enemy.follow, enemy.y, enemy.lane ?? 0, enemy.lanes ?? 1);
      const step = 120 * dt;
      const delta = target - enemy.x;
      enemy.x += Math.max(-step, Math.min(step, delta));
      enemy.vx = 0;
    } else {
      enemy.vx = 0;
    }
    if (game.player && (enemy.type === 'tank' || enemy.type === 'turret' || enemy.type === 'aa' || enemy.type === 'armor' || enemy.type === 'sam')) {
      enemy.aim = angleTo(enemy.x, enemy.y, game.player.x, game.player.y);
    }
  },
};

function canShoot(enemy, game, def) {
  if (!game.player || game.player.downed) return false;
  if (enemy.y < 28 || enemy.y > game.height - 40) return false;
  if (enemy.x < -8 || enemy.x > game.width + 8) return false;
  if (def.frontOnly && game.player.y < enemy.y - 8) return false;
  return true;
}

function muzzle(enemy, game) {
  game.burst(enemy.x, enemy.y + enemy.radius * 0.4, {
    count: 3,
    speed: 36,
    life: 0.12,
    size: 2,
    colors: ['#ffb15a', '#ff5a3c'],
  });
}

function fireAimed(enemy, game, stats) {
  const angle = angleTo(enemy.x, enemy.y, game.player.x, game.player.y);
  spawnEnemyBullet(game, {
    x: enemy.x,
    y: enemy.y,
    vx: Math.cos(angle) * stats.bulletSpeed,
    vy: Math.sin(angle) * stats.bulletSpeed,
    damage: stats.bulletDamage,
    radius: 4,
  });
  muzzle(enemy, game);
}

function fireSpread(enemy, game, stats) {
  const base = angleTo(enemy.x, enemy.y, game.player.x, game.player.y);
  for (let i = -1; i <= 1; i += 1) {
    const angle = base + i * 0.2;
    spawnEnemyBullet(game, {
      x: enemy.x,
      y: enemy.y,
      vx: Math.cos(angle) * stats.bulletSpeed,
      vy: Math.sin(angle) * stats.bulletSpeed,
      damage: stats.bulletDamage,
      radius: 4,
    });
  }
  muzzle(enemy, game);
}

function fireLob(enemy, game, stats) {
  const straight = Math.PI / 2;
  const toward = angleTo(enemy.x, enemy.y, game.player.x, game.player.y);
  const angle = straight + (toward - straight) * 0.35;
  spawnEnemyBullet(game, {
    x: enemy.x,
    y: enemy.y + enemy.radius,
    vx: Math.cos(angle) * stats.bulletSpeed,
    vy: Math.sin(angle) * stats.bulletSpeed,
    damage: stats.bulletDamage,
    radius: 6,
    style: 'lob',
  });
  muzzle(enemy, game);
}

function fireDrift(enemy, game, stats) {
  // Mostly downward, biased along the strafe so the stream leads the dart.
  const angle = Math.atan2(1, (enemy.dir || 1) * 0.35);
  spawnEnemyBullet(game, {
    x: enemy.x,
    y: enemy.y,
    vx: Math.cos(angle) * stats.bulletSpeed,
    vy: Math.sin(angle) * stats.bulletSpeed,
    damage: stats.bulletDamage,
    radius: 4,
  });
  muzzle(enemy, game);
}

const GUNS = {
  aimed: fireAimed,
  spread: fireSpread,
  lob: fireLob,
  drift: fireDrift,
};

export const ENEMY_TYPES = {
  fighter: { behavior: 'sine', shoot: 'aimed', frontOnly: true },
  interceptor: { behavior: 'strafe', shoot: 'drift' },
  bomber: { behavior: 'sine', shoot: 'lob', frontOnly: true },
  gunship: { behavior: 'hover', shoot: 'spread', frontOnly: true },
  tank: { behavior: 'ground', shoot: 'aimed', ground: true },
  turret: { behavior: 'ground', shoot: 'aimed', ground: true },
  depot: { behavior: 'ground', ground: true },
  car: { behavior: 'ground', ground: true },
  truck: { behavior: 'ground', ground: true },
  fuelpump: { behavior: 'ground', ground: true },
  fueltank: { behavior: 'ground', ground: true },
  boat: { behavior: 'ground', shoot: 'aimed', ground: true },
  train: { behavior: 'ground', ground: true },
  sam: { behavior: 'ground', shoot: 'lob', ground: true },
  heli: { behavior: 'hover', shoot: 'aimed', frontOnly: true },
  aa: { behavior: 'ground', shoot: 'aimed', ground: true },
  armor: { behavior: 'ground', shoot: 'aimed', ground: true },
  ...BOSS_TYPES,
};

export function createEnemy(type, x, y, extra = {}) {
  const stats = CONFIG.enemies[type];
  const def = ENEMY_TYPES[type];
  if (!stats || !def) {
    console.warn(`[talon] Unknown enemy "${type}". Add it to CONFIG.enemies and ENEMY_TYPES.`);
    return null;
  }
  return {
    uid: uid(),
    type,
    name: stats.name,
    x,
    y,
    originX: x,
    vx: extra.vx ?? 0,
    vy: extra.vy ?? 0,
    hp: stats.hp,
    maxHp: stats.hp,
    radius: stats.radius,
    ground: !!def.ground,
    boss: !!def.boss,
    behavior: extra.behavior || def.behavior || 'sine',
    dir: extra.dir ?? 1,
    amp: extra.amp ?? 36,
    drop: extra.drop ?? null,
    follow: extra.follow ?? null,
    lane: extra.lane ?? 0,
    lanes: extra.lanes ?? 1,
    sprite: extra.sprite ?? null,
    age: 0,
    seed: Math.random() * Math.PI * 2,
    fireCd: 0.4 + Math.random() * 0.5,
    shotWind: 0,
    pendingShot: false,
    touchCd: 0.4,
    flash: 0,
    aim: Math.PI / 2,
    bank: 0,
    dead: false,
    clock: 0,
    escort: false,
  };
}

function stepGuns(enemy, dt, game, def) {
  if (!def.shoot || def.boss) return;
  if (game.wrappingUp) return;
  const base = CONFIG.enemies[enemy.type];
  const scale = enemy.fireScale || 1;
  const stats = scale === 1 ? base : {
    ...base,
    bulletDamage: Math.max(1, Math.round(base.bulletDamage * scale)),
    bulletSpeed: base.bulletSpeed * (1 + (scale - 1) * 0.35),
  };

  if (enemy.pendingShot) {
    enemy.shotWind -= dt;
    if (enemy.shotWind <= 0) {
      enemy.pendingShot = false;
      if (canShoot(enemy, game, def)) GUNS[def.shoot](enemy, game, stats);
    }
    return;
  }

  enemy.fireCd -= dt;
  if (enemy.fireCd > 0 || !canShoot(enemy, game, def)) return;
  enemy.pendingShot = true;
  enemy.shotWind = (base.shotWindup ?? 0.24) / Math.min(scale, 1.6);
  enemy.fireCd = ((base.fireEvery ?? 1.4) / scale) * (0.88 + Math.random() * 0.28);
}

export function updateEnemy(enemy, dt, game) {
  const def = ENEMY_TYPES[enemy.type];
  if (!def || enemy.dead) return;
  enemy.age += dt;
  enemy.flash = Math.max(0, enemy.flash - dt);
  enemy.touchCd = Math.max(0, enemy.touchCd - dt);

  if (def.tick) def.tick(enemy, dt, game);
  else if (BEHAVIORS[enemy.behavior]) BEHAVIORS[enemy.behavior](enemy, dt, game);

  enemy.x += enemy.vx * dt;
  enemy.y += enemy.vy * dt;

  if (!enemy.ground && enemy.behavior !== 'strafe') {
    if (enemy.x < 18) {
      enemy.x = 18;
      enemy.vx = Math.abs(enemy.vx);
    } else if (enemy.x > game.width - 18) {
      enemy.x = game.width - 18;
      enemy.vx = -Math.abs(enemy.vx);
    }
  }

  if (enemy.boss) enemy.bank = clamp(enemy.vx / 420, -0.18, 0.18);
  else if (!enemy.ground) enemy.bank = clamp(enemy.vx / 220, -0.4, 0.4);
  else enemy.bank = 0;

  stepGuns(enemy, dt, game, def);
}

export function makeParticle(opts) {
  return {
    shape: 'square',
    gravity: 0,
    drag: 0,
    grow: 0,
    radius: opts.size || 2,
    ...opts,
    max: opts.life,
  };
}

export function updateParticle(particle, dt) {
  particle.life -= dt;
  particle.x += particle.vx * dt;
  particle.y += particle.vy * dt;
  particle.vy += (particle.gravity || 0) * dt;
  // drag is a per-second damping rate, so a burst looks the same at 30 or 60 fps.
  if (particle.drag) {
    const keep = Math.exp(-particle.drag * dt);
    particle.vx *= keep;
    particle.vy *= keep;
  }
  if (particle.shape === 'ring') {
    particle.radius += (particle.grow || 0) * dt;
  }
}

export function makePickup(kind, x, y) {
  return {
    kind,
    x,
    y,
    seed: Math.random() * Math.PI * 2,
    radius: CONFIG.pickup.radius,
  };
}

export function updatePickup(pickup, dt, game) {
  // Pickups sit on the ground, so they scroll with the terrain.
  pickup.y += game.scrollSpeed * dt;
  pickup.x += Math.sin(game.time * 3 + pickup.seed) * 10 * dt;
}
