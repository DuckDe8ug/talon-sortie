/**
 * bosses.js
 *
 * One tick function per sector boss. They enter from the top, settle
 * on a home line, then loop a readable attack script with a gap in it.
 *
 * Dune Warden alternates an aimed burst and a ring that is open at
 * the bottom — tuck under the ring, slide off the burst.
 * Tidebreaker sweeps a fan that pauses mid-arc (the pause is the door),
 * then drops slow lobs, then aims.
 *
 * Phase two starts under half hull and is the same script, meaner,
 * plus a couple of escorts. Escorts are ordinary enemies, so they
 * pay out like everything else.
 */

import { CONFIG } from './config.js';
import { spawnEnemyBullet } from './shots.js';

function tryShot(enemy, dt, every, allowed, fire) {
  enemy.fireCd -= dt;
  if (!allowed || enemy.fireCd > 0) return;
  enemy.fireCd = every;
  fire();
}

/**
 * Spring toward a point. Returns false during the entrance, so the
 * caller can hold fire until the hull is actually on screen.
 */
function settle(enemy, game, homeY, amp, freq) {
  if (enemy.age < 1.55) {
    enemy.vx = (game.width / 2 - enemy.x) * 1.35;
    enemy.vy = (homeY - enemy.y) * 2.05;
    return false;
  }
  const targetX = game.width / 2 + Math.sin(enemy.age * freq) * amp;
  enemy.vx = (targetX - enemy.x) * 2.3;
  enemy.vy = (homeY - enemy.y) * 2;
  return true;
}

function aimedSpread(game, enemy, count, arc, speed, damage) {
  if (!game.player || game.player.downed) return;
  const base = Math.atan2(game.player.y - enemy.y, game.player.x - enemy.x);
  for (let i = 0; i < count; i += 1) {
    const angle = base + (i - (count - 1) / 2) * arc;
    spawnEnemyBullet(game, {
      x: enemy.x,
      y: enemy.y + 10,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      damage,
      radius: 4,
    });
  }
}

/** Ring of rounds with a wedge removed around "down", so a lane stays open. */
function ringGap(game, enemy, count, speed, rotation, gap) {
  for (let i = 0; i < count; i += 1) {
    const angle = rotation + (i / count) * Math.PI * 2;
    let delta = angle - Math.PI / 2;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    if (Math.abs(delta) < gap) continue;
    spawnEnemyBullet(game, {
      x: enemy.x,
      y: enemy.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      damage: 11,
      radius: 5,
    });
  }
}

function tickWarden(enemy, dt, game) {
  const stats = CONFIG.enemies.duneWarden;
  const ready = settle(enemy, game, stats.homeY, enemy.hp < enemy.maxHp * 0.5 ? 150 : 108, enemy.hp < enemy.maxHp * 0.5 ? 0.95 : 0.58);
  if (!ready || game.wrappingUp || !game.player || game.player.downed) return;

  const phase2 = enemy.hp < enemy.maxHp * 0.5;
  if (phase2 && !enemy.escort) {
    enemy.escort = true;
    game.spawnEnemy('fighter', enemy.x - 46, enemy.y + 16, { behavior: 'sine', amp: 36 });
    game.spawnEnemy('fighter', enemy.x + 46, enemy.y + 16, { behavior: 'sine', amp: 36 });
  }

  enemy.clock += dt;
  const cycle = phase2 ? 4.5 : 5.5;
  const mark = enemy.clock % cycle;
  if (mark < 1.85) {
    tryShot(enemy, dt, phase2 ? 0.36 : 0.46, true, () => {
      aimedSpread(game, enemy, phase2 ? 4 : 3, 0.16, phase2 ? 176 : 150, 11);
    });
  } else if (mark < 3.6) {
    tryShot(enemy, dt, phase2 ? 0.72 : 0.95, true, () => {
      ringGap(game, enemy, phase2 ? 12 : 10, phase2 ? 142 : 118, enemy.age * 0.65, phase2 ? 0.4 : 0.58);
    });
  } else {
    enemy.fireCd -= dt;
  }
}

function tickTide(enemy, dt, game) {
  const stats = CONFIG.enemies.tidebreaker;
  const ready = settle(enemy, game, stats.homeY, enemy.hp < enemy.maxHp * 0.5 ? 130 : 96, enemy.hp < enemy.maxHp * 0.5 ? 0.8 : 0.5);
  if (!ready || game.wrappingUp || !game.player || game.player.downed) return;

  const phase2 = enemy.hp < enemy.maxHp * 0.5;
  if (phase2 && !enemy.escort) {
    enemy.escort = true;
    game.spawnEnemy('interceptor', -24, 100, { behavior: 'strafe', dir: 1 });
    game.spawnEnemy('interceptor', game.width + 24, 150, { behavior: 'strafe', dir: -1 });
  }

  enemy.clock += dt;
  const cycle = phase2 ? 5.3 : 6.3;
  const mark = enemy.clock % cycle;

  if (mark < 2.05) {
    // The sweep skips a slice of time. That pause is the gap you fly through.
    const door = mark < 0.78 || mark > 1.18;
    tryShot(enemy, dt, 0.11, door, () => {
      const along = mark / 2.05;
      const angle = Math.PI * 0.12 + (Math.PI * 0.76) * along;
      spawnEnemyBullet(game, {
        x: enemy.x,
        y: enemy.y + 18,
        vx: Math.cos(angle) * (phase2 ? 172 : 146),
        vy: Math.sin(angle) * (phase2 ? 172 : 146),
        damage: 12,
        radius: 4,
      });
    });
  } else if (mark < 3.55) {
    tryShot(enemy, dt, 0.58, true, () => {
      const offsets = [-56, 0, 56];
      for (const offset of offsets) {
        const aimX = game.player.x + offset;
        const angle = Math.atan2(game.player.y - enemy.y, aimX - enemy.x);
        spawnEnemyBullet(game, {
          x: enemy.x,
          y: enemy.y + 16,
          vx: Math.cos(angle) * 100,
          vy: Math.sin(angle) * 100,
          damage: 15,
          radius: 6,
          style: 'lob',
        });
      }
    });
  } else if (mark < 4.9) {
    tryShot(enemy, dt, phase2 ? 0.4 : 0.5, true, () => {
      aimedSpread(game, enemy, phase2 ? 5 : 3, 0.18, 168, 12);
    });
  } else {
    enemy.fireCd -= dt;
  }
}

function spiral(game, enemy, speed, spin, damage) {
  const angle = enemy.age * spin;
  spawnEnemyBullet(game, {
    x: enemy.x,
    y: enemy.y + 8,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    damage,
    radius: 4,
  });
}

function rain(game, enemy, gapX, speed, damage) {
  const columns = 7;
  const open = Math.floor((enemy.age * 0.7) % columns);
  for (let i = 0; i < columns; i += 1) {
    if (i === open || i === (open + 1) % columns) continue;
    const x = 36 + i * ((game.width - 72) / (columns - 1));
    spawnEnemyBullet(game, {
      x,
      y: enemy.y + 20,
      vx: (x - enemy.x) * 0.15,
      vy: speed,
      damage,
      radius: 4,
    });
  }
  void gapX;
}

function cross(game, enemy, speed, damage) {
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + enemy.age * 0.2;
    spawnEnemyBullet(game, {
      x: enemy.x,
      y: enemy.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      damage,
      radius: 4,
    });
  }
}

function mines(game, enemy, speed, damage) {
  for (const offset of [-40, 40]) {
    spawnEnemyBullet(game, {
      x: enemy.x + offset,
      y: enemy.y + 12,
      vx: offset * 0.15,
      vy: speed,
      damage,
      radius: 6,
      style: 'lob',
    });
  }
}

/**
 * Later bosses share this phase runner. Each phase is a name plus
 * how long it lasts. Phase two shortens the gaps and adds a shot.
 */
function makeTicker(home, amp, freq, phases, escort) {
  return function tick(enemy, dt, game) {
    const ready = settle(enemy, game, home, enemy.hp < enemy.maxHp * 0.5 ? amp + 36 : amp, enemy.hp < enemy.maxHp * 0.5 ? freq + 0.25 : freq);
    if (!ready || game.wrappingUp || !game.player || game.player.downed) return;
    const phase2 = enemy.hp < enemy.maxHp * 0.5;
    if (phase2 && escort && !enemy.escort) {
      enemy.escort = true;
      game.spawnEnemy(escort, enemy.x - 50, enemy.y + 20, { behavior: escort === 'heli' ? 'hover' : 'sine', amp: 30 });
      game.spawnEnemy(escort, enemy.x + 50, enemy.y + 20, { behavior: escort === 'heli' ? 'hover' : 'sine', amp: 30 });
    }
    enemy.clock += dt;
    const cycle = phases.reduce((sum, phase) => sum + phase[1], 0) * (phase2 ? 0.86 : 1);
    let mark = enemy.clock % cycle;
    for (const [name, dur, every] of phases) {
      const span = dur * (phase2 ? 0.86 : 1);
      if (mark < span) {
        const rate = (every || 0.42) / (phase2 ? 1.2 : 1);
        if (name === 'rest') {
          enemy.fireCd -= dt;
          return;
        }
        tryShot(enemy, dt, rate, true, () => {
          if (name === 'aimed') aimedSpread(game, enemy, phase2 ? 4 : 3, 0.15, phase2 ? 180 : 150, 12);
          else if (name === 'ring') ringGap(game, enemy, phase2 ? 12 : 10, phase2 ? 140 : 116, enemy.age * 0.7, phase2 ? 0.38 : 0.55);
          else if (name === 'sweep') {
            const along = mark / span;
            const angle = Math.PI * 0.15 + Math.PI * 0.7 * along;
            spawnEnemyBullet(game, {
              x: enemy.x, y: enemy.y + 14,
              vx: Math.cos(angle) * 160, vy: Math.sin(angle) * 160, damage: 12, radius: 4,
            });
          } else if (name === 'spiral') spiral(game, enemy, phase2 ? 150 : 128, 2.4, 11);
          else if (name === 'rain') rain(game, enemy, 0, phase2 ? 170 : 140, 11);
          else if (name === 'cross') cross(game, enemy, phase2 ? 150 : 124, 12);
          else if (name === 'mine') mines(game, enemy, phase2 ? 120 : 96, 14);
        });
        return;
      }
      mark -= span;
    }
  };
}

/** Tighter copy of the Dune Warden. Same two ideas, less room. */
function tickSlot(enemy, dt, game) {
  const ready = settle(enemy, game, 146, enemy.hp < enemy.maxHp * 0.5 ? 160 : 120, 0.85);
  if (!ready || game.wrappingUp || !game.player || game.player.downed) return;
  const phase2 = enemy.hp < enemy.maxHp * 0.5;
  enemy.clock += dt;
  const mark = enemy.clock % (phase2 ? 4.1 : 5);
  if (mark < 1.6) {
    tryShot(enemy, dt, phase2 ? 0.3 : 0.38, true, () => aimedSpread(game, enemy, phase2 ? 5 : 4, 0.12, 186, 12));
  } else if (mark < 3.3) {
    tryShot(enemy, dt, 0.7, true, () => ringGap(game, enemy, 14, 150, enemy.age * 0.8, 0.32));
  } else enemy.fireCd -= dt;
}

/** Faster Tidebreaker. The door in the sweep is narrower. */
function tickAtoll(enemy, dt, game) {
  const ready = settle(enemy, game, 152, 110, 0.7);
  if (!ready || game.wrappingUp || !game.player || game.player.downed) return;
  const phase2 = enemy.hp < enemy.maxHp * 0.5;
  if (phase2 && !enemy.escort) {
    enemy.escort = true;
    game.spawnEnemy('boat', enemy.x - 70, enemy.y + 40, { behavior: 'ground', follow: 'shore' });
    game.spawnEnemy('heli', enemy.x + 40, enemy.y + 10, { behavior: 'hover' });
  }
  enemy.clock += dt;
  const mark = enemy.clock % (phase2 ? 4.8 : 5.6);
  if (mark < 1.7) {
    const door = mark < 0.7 || mark > 0.95;
    tryShot(enemy, dt, 0.09, door, () => {
      const angle = Math.PI * 0.1 + (Math.PI * 0.8) * (mark / 1.7);
      spawnEnemyBullet(game, {
        x: enemy.x, y: enemy.y + 16,
        vx: Math.cos(angle) * 180, vy: Math.sin(angle) * 180, damage: 12, radius: 4,
      });
    });
  } else if (mark < 3.2) {
    tryShot(enemy, dt, 0.48, true, () => mines(game, enemy, 110, 14));
  } else if (mark < 4.4) {
    tryShot(enemy, dt, 0.36, true, () => aimedSpread(game, enemy, 4, 0.16, 170, 12));
  } else enemy.fireCd -= dt;
}

const SCRIPTED = {
  frostWarden: makeTicker(148, 96, 0.55, [['ring', 1.8, 0.85], ['aimed', 1.6, 0.4], ['rest', 1.1]], 'heli'),
  floeBreaker: makeTicker(154, 80, 0.5, [['sweep', 1.8, 0.1], ['mine', 1.5, 0.55], ['aimed', 1.4, 0.42]], 'heli'),
  canopyKing: makeTicker(142, 120, 0.7, [['spiral', 1.8, 0.12], ['aimed', 1.5, 0.36], ['rest', 1]], 'gunship'),
  ashTyrant: makeTicker(150, 100, 0.8, [['aimed', 1.4, 0.28], ['ring', 1.6, 0.7], ['spiral', 1.5, 0.1]], 'bomber'),
  peakGuard: makeTicker(140, 70, 0.45, [['rain', 1.8, 0.7], ['aimed', 1.5, 0.38], ['rest', 1.2]], 'heli'),
  harvester: makeTicker(156, 90, 0.5, [['mine', 1.6, 0.5], ['sweep', 1.6, 0.11], ['aimed', 1.4, 0.4]], 'bomber'),
  millwright: makeTicker(148, 60, 0.4, [['cross', 1.5, 0.7], ['aimed', 1.6, 0.34], ['ring', 1.6, 0.8]], 'gunship'),
  blackout: makeTicker(144, 130, 0.9, [['spiral', 1.7, 0.1], ['ring', 1.5, 0.75], ['aimed', 1.4, 0.32]], 'interceptor'),
  bogQueen: makeTicker(160, 50, 0.35, [['mine', 2, 0.48], ['aimed', 1.6, 0.45], ['rest', 1.3]], 'gunship'),
  derrick: makeTicker(150, 80, 0.55, [['mine', 1.5, 0.42], ['ring', 1.6, 0.72], ['rain', 1.5, 0.8]], 'heli'),
  mirage: makeTicker(146, 140, 1, [['spiral', 1.8, 0.09], ['rain', 1.5, 0.75], ['rest', 1]], 'interceptor'),
  runway: makeTicker(142, 110, 0.75, [['aimed', 1.3, 0.26], ['sweep', 1.5, 0.1], ['ring', 1.5, 0.7]], 'fighter'),
  ironConsist: makeTicker(154, 40, 0.3, [['cross', 1.4, 0.65], ['rain', 1.6, 0.7], ['aimed', 1.5, 0.36]], 'gunship'),
  sluice: makeTicker(152, 70, 0.5, [['sweep', 1.6, 0.1], ['mine', 1.5, 0.5], ['ring', 1.5, 0.78]], 'heli'),
  stratus: makeTicker(136, 100, 0.65, [['ring', 1.6, 0.7], ['spiral', 1.6, 0.1], ['aimed', 1.4, 0.3]], 'heli'),
  ironKeep: makeTicker(148, 80, 0.6, [['aimed', 1.3, 0.24], ['ring', 1.4, 0.62], ['sweep', 1.4, 0.09], ['spiral', 1.3, 0.1]], 'gunship'),
};

export const BOSS_TYPES = {
  duneWarden: { boss: true, behavior: 'boss', tick: tickWarden },
  tidebreaker: { boss: true, behavior: 'boss', tick: tickTide },
  slotWarden: { boss: true, behavior: 'boss', tick: tickSlot },
  atoll: { boss: true, behavior: 'boss', tick: tickAtoll },
};

for (const [name, tick] of Object.entries(SCRIPTED)) {
  BOSS_TYPES[name] = { boss: true, behavior: 'boss', tick };
}
