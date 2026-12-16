/**
 * game.js
 *
 * The sortie. Owns the run (cash, rack, lives), the frame loop, and
 * collisions. Movement patterns live in entities.js, shots in weapons.js,
 * sector scripts in levels.js. This file decides when those things
 * are allowed to matter.
 *
 * Frame order while playing:
 *   1. Real-time clock and wave schedule (hitstop does not delay the boss)
 *   2. Player move / fire / bomb
 *   3. Enemies, then projectiles, then pickups
 *   4. Collisions (rounds, ramming, pickups, shot-blocking)
 *   5. Particles, so a death burst is visible the same frame
 *   6. Cull
 *
 * window.__TALON is a plain snapshot for the smoke test and for tuning
 * in the console. It is not a cheat menu — nothing here reads it back.
 */

import { CONFIG, getPlayfield } from './config.js';
import { circlesHit, clamp, dist2, formatNum } from './util.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createSprites } from './sprites.js';
import { createTerrain } from './terrain.js';
import { renderFrame } from './renderer.js';
import { fireWeapon, stepBullet } from './weapons.js';
import {
  createEnemy,
  makeParticle,
  makePickup,
  updateEnemy,
  updateParticle,
  updatePickup,
} from './entities.js';
import { LEVELS, instantiateLevel, spawnWave } from './levels.js';

const BEST_KEY = 'talon-sortie-best';
const PROGRESS_KEY = 'talon-sortie-cleared';

const BURST = {
  fire: ['#ffe7a8', '#ff8a2a', '#e23d3d', '#fff6e0'],
  smoke: ['#6e6860', '#3a3834'],
};

function readBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

function freshRun() {
  return {
    money: 0,
    score: 0,
    lives: CONFIG.player.lives,
    bombs: CONFIG.player.startingBombs,
    maxShield: CONFIG.player.maxShield,
    owned: [CONFIG.player.startingWeapon],
    weapon: CONFIG.player.startingWeapon,
    shieldRanks: 0,
    autofire: false,
    best: readBest(),
  };
}

export function createGame(canvas, hooks = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const input = createInput(canvas);
  const audio = createAudio();
  const art = {
    sprites: createSprites(),
    terrain: createTerrain(),
  };

  const game = {
    width: CONFIG.width,
    height: CONFIG.height,
    mode: 'attract',
    time: 0,
    scroll: 0,
    scrollSpeed: 70,
    level: null,
    levelIndex: -1,
    levelKills: 0,
    levelMoney: 0,
    run: freshRun(),
    player: null,
    enemies: [],
    bullets: [],
    pickups: [],
    particles: [],
    popups: [],
    banner: null,
    shake: 0,
    flash: 0,
    hitstop: 0,
    wrappingUp: false,
    wrapTimer: 0,
    signaled: false,
    bossAlive: false,
    control: 'keys',
    debug: false,
    fps: 60,
    muted: false,
    decorShip: null,
    get playfield() {
      return getPlayfield();
    },
  };

  function noteScore() {
    const run = game.run;
    if (run.score > run.best) {
      run.best = run.score;
      try {
        localStorage.setItem(BEST_KEY, String(run.best));
      } catch {
        // Private mode and file:// can refuse storage. The run still counts.
      }
    }
  }

  function popup(x, y, text, color) {
    if (game.popups.length > 24) game.popups.shift();
    game.popups.push({ x, y, text, color, life: 0.8, max: 0.8 });
  }

  function spawnParticle(opts) {
    if (game.particles.length >= CONFIG.particleCap) game.particles.shift();
    game.particles.push(makeParticle(opts));
  }

  function burst(x, y, opts) {
    const colors = opts.colors || BURST.fire;
    const count = opts.count ?? 10;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (opts.speed ?? 80) * (0.35 + Math.random());
      spawnParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: (opts.life ?? 0.4) * (0.55 + Math.random() * 0.6),
        size: opts.size ?? 2,
        color: colors[i % colors.length],
        shape: opts.shape || 'square',
        gravity: opts.gravity ?? 0,
        drag: opts.drag ?? 0.6,
      });
    }
  }

  function explode(x, y, scale) {
    burst(x, y, {
      count: 8 + scale * 7,
      speed: 80 + scale * 36,
      life: 0.32 + scale * 0.08,
      size: 2 + Math.min(2, scale),
      colors: BURST.fire,
    });
    burst(x, y, {
      count: 5 + scale * 2,
      speed: 28,
      life: 0.55,
      size: 4,
      colors: BURST.smoke,
      drag: 0.96,
    });
    spawnParticle({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.28,
      size: 4,
      color: '#fff6e0',
      shape: 'ring',
      grow: 80 * scale,
      radius: 6,
    });
    game.shake = Math.max(game.shake, 2.2 * scale);
    audio.explosion(scale);
    if (scale >= CONFIG.terrain.scorchMinScale) {
      art.terrain.scorch(x, y, game.scroll, 7 + scale * 6, scale >= 2);
    }
  }

  function spawnMapProps(interactive) {
    art.terrain.update(game.scroll);
    for (const prop of art.terrain.takeSpawns(game.scroll)) {
      const y = art.terrain.screenY(prop.distance, game.scroll);
      if (interactive) {
        game.spawnEnemy(prop.type, prop.x, y, {
          behavior: 'ground',
          sprite: prop.sprite,
        });
      } else {
        game.enemies.push({
          type: prop.type,
          sprite: prop.sprite,
          x: prop.x,
          y,
          ground: true,
          fixed: true,
          bank: 0,
          flash: 0,
          seed: prop.distance,
          aim: Math.PI / 2,
        });
      }
    }
  }

  game.spawnParticle = spawnParticle;
  game.burst = burst;
  game.spawnBullet = (opts) => {
    game.bullets.push({
      friendly: false,
      damage: 1,
      radius: 3,
      life: 1.6,
      pierce: 0,
      splash: 0,
      splashDamage: 0,
      homing: false,
      turn: 3,
      style: opts.style || (opts.friendly ? 'mg' : 'enemy'),
      vx: 0,
      vy: 0,
      x: 0,
      y: 0,
      ...opts,
      hit: opts.hit || new Set(),
    });
  };

  game.spawnEnemy = (type, x, y, extra) => {
    const enemy = createEnemy(type, x, y, extra);
    if (!enemy) return null;
    const threat = game.level?.threat || { hp: 1, pay: 1, fire: 1 };
    enemy.hp = Math.max(1, Math.round(enemy.hp * threat.hp));
    enemy.maxHp = enemy.hp;
    enemy.pay = threat.pay;
    enemy.fireScale = threat.fire;
    game.enemies.push(enemy);
    return enemy;
  };

  game.anchorX = (at, screenY, lane = 0, lanes = 1) => (
    art.terrain.anchorX(at, screenY, game.scroll, lane, lanes)
  );

  function spawnPickup(kind, x, y) {
    game.pickups.push(makePickup(kind, x, y));
  }

  function rollDrop(enemy) {
    if (enemy.boss) {
      spawnPickup('shield', enemy.x, enemy.y);
      return;
    }
    if (enemy.drop) {
      spawnPickup(enemy.drop, enemy.x, enemy.y);
      return;
    }
    const table = CONFIG.pickup;
    const roll = Math.random();
    if (roll < table.shieldChance) spawnPickup('shield', enemy.x, enemy.y);
    else if (roll < table.shieldChance + table.bombChance) spawnPickup('bomb', enemy.x, enemy.y);
    else if (roll < table.shieldChance + table.bombChance + table.moneyChance) {
      spawnPickup('money', enemy.x, enemy.y);
    }
  }

  function award(enemy) {
    const stats = CONFIG.enemies[enemy.type];
    const pay = enemy.pay || 1;
    const score = Math.round(stats.score * pay);
    const money = Math.round(stats.money * pay);
    game.run.score += score;
    game.run.money += money;
    game.levelKills += 1;
    game.levelMoney += money;
    const boom = enemy.type === 'fueltank'
      ? 3.2
      : enemy.boss ? 3.4 : Math.max(0.8, enemy.radius / 16);
    explode(enemy.x, enemy.y, boom);
    popup(enemy.x, enemy.y - 8, `+$${money}`, '#f0c14a');
    // A cooking fuel tank takes the pumps, cars, and the pilot with it.
    if (enemy.type === 'fueltank') {
      game.flash = Math.max(game.flash, 0.5);
      game.hitstop = Math.max(game.hitstop, 0.08);
      const reach = 76 * 76;
      for (const other of game.enemies) {
        if (other === enemy || other.dead) continue;
        if (dist2(other.x, other.y, enemy.x, enemy.y) > reach) continue;
        damageEnemy(other, other.type === 'fueltank' ? 80 : 30);
      }
      if (game.player && dist2(game.player.x, game.player.y, enemy.x, enemy.y) <= reach) {
        damagePlayer(20);
      }
    }
    if (enemy.boss) {
      game.wrappingUp = true;
      game.wrapTimer = 1.85;
      game.hitstop = Math.max(game.hitstop, 0.18);
      if (game.player) game.player.invuln = Math.max(game.player.invuln, 2.4);
      game.banner = { text: 'BOSS DOWN', sub: stats.name, life: 1.6, kind: 'info' };
    }
    rollDrop(enemy);
  }

  function damageEnemy(enemy, amount) {
    if (!enemy || enemy.dead) return;
    enemy.hp -= amount;
    enemy.flash = 0.07;
    if (enemy.hp <= 0) {
      enemy.dead = true;
      award(enemy);
    }
  }

  function killPlayer() {
    const player = game.player;
    explode(player.x, player.y, 2.4);
    game.hitstop = Math.max(game.hitstop, 0.1);
    game.bullets = game.bullets.filter((bullet) => bullet.friendly);
    if (game.run.lives <= 1) {
      game.run.lives = 0;
      player.downed = true;
      player.shield = 0;
      game.mode = 'dead';
      noteScore();
      hooks.onGameOver?.(summary());
      hooks.onMode?.('dead');
      return;
    }
    game.run.lives -= 1;
    player.shield = game.run.maxShield * 0.65;
    player.invuln = CONFIG.player.invuln;
    player.sinceHit = 0;
    const field = getPlayfield();
    player.x = CONFIG.width / 2;
    player.y = field.bottom - 18;
    player.prevX = player.x;
  }

  function damagePlayer(amount) {
    const player = game.player;
    if (!player || player.downed || player.invuln > 0) return;
    if (game.mode !== 'playing' || game.wrappingUp) return;
    player.shield -= amount;
    player.sinceHit = 0;
    player.hurt = 0.12;
    game.shake = Math.max(game.shake, 5);
    audio.playerHit();
    if (player.shield <= 0) {
      player.shield = 0;
      killPlayer();
    }
  }

  function splash(bullet, skipUid) {
    for (const enemy of game.enemies) {
      if (enemy.dead || enemy.uid === skipUid) continue;
      if (dist2(enemy.x, enemy.y, bullet.x, bullet.y) <= bullet.splash * bullet.splash) {
        damageEnemy(enemy, bullet.splashDamage);
      }
    }
    explode(bullet.x, bullet.y, 0.6);
  }

  function detonate() {
    const player = game.player;
    if (!player || player.downed || game.wrappingUp) return;
    if (game.run.bombs <= 0 || player.bombCd > 0) return;
    game.run.bombs -= 1;
    player.bombCd = CONFIG.bomb.cooldown;
    game.flash = 0.85;
    game.shake = 12;
    audio.bomb();
    game.bullets = game.bullets.filter((bullet) => bullet.friendly);
    for (const enemy of game.enemies) {
      if (enemy.dead) continue;
      damageEnemy(enemy, enemy.boss ? CONFIG.bomb.bossDamage : enemy.hp + 50);
    }
    explode(player.x, player.y - 40, 2.8);
  }

  function collect(pickup) {
    const player = game.player;
    const table = CONFIG.pickup;
    if (pickup.kind === 'shield') {
      const room = game.run.maxShield - player.shield;
      const gain = Math.min(room, table.shieldAmount);
      player.shield += gain;
      if (gain < table.shieldAmount * 0.5) {
        game.run.money += table.overflowMoney;
        popup(pickup.x, pickup.y, `+$${table.overflowMoney}`, '#f0c14a');
      } else {
        popup(pickup.x, pickup.y, `+${Math.round(gain)} SH`, '#7ee0d6');
      }
    } else if (pickup.kind === 'bomb') {
      if (game.run.bombs >= CONFIG.bomb.max) {
        game.run.money += table.overflowMoney;
        popup(pickup.x, pickup.y, `+$${table.overflowMoney}`, '#f0c14a');
      } else {
        game.run.bombs += 1;
        popup(pickup.x, pickup.y, '+BOMB', '#ff8a5a');
      }
    } else {
      game.run.money += table.moneyAmount;
      popup(pickup.x, pickup.y, `+$${table.moneyAmount}`, '#f0c14a');
    }
    audio.pickup();
  }

  function tryEquip(id) {
    const spec = CONFIG.weapons[id];
    if (!spec) return;
    if (!game.run.owned.includes(id)) {
      if (!game.banner || game.banner.kind !== 'warn') {
        game.banner = { text: 'NOT IN RACK', sub: spec.name, life: 0.7, kind: 'info' };
      }
      audio.deny();
      return;
    }
    if (game.run.weapon === id) return;
    game.run.weapon = id;
    game.player.fireCd = Math.max(game.player.fireCd, 0.1);
    audio.ui();
  }

  function cycleWeapon(dir) {
    const order = CONFIG.weaponOrder.filter((id) => game.run.owned.includes(id));
    const index = order.indexOf(game.run.weapon);
    const next = order[(index + dir + order.length) % order.length];
    tryEquip(next);
  }

  function movePlayer(dt) {
    const player = game.player;
    const field = getPlayfield();
    if (input.movementDown()) game.control = 'keys';
    else if (input.mouse.moved) game.control = 'mouse';

    if (game.control === 'mouse') {
      const targetX = clamp(input.mouse.x, field.left, field.right);
      const targetY = clamp(input.mouse.y, field.top, field.bottom);
      const gain = 1 - Math.exp(-dt * CONFIG.player.mouseSharpness);
      player.x += (targetX - player.x) * gain;
      player.y += (targetY - player.y) * gain;
    } else {
      let mx = 0;
      let my = 0;
      if (input.isDown('arrowleft') || input.isDown('a')) mx -= 1;
      if (input.isDown('arrowright') || input.isDown('d')) mx += 1;
      if (input.isDown('arrowup') || input.isDown('w')) my -= 1;
      if (input.isDown('arrowdown') || input.isDown('s')) my += 1;
      if (mx || my) {
        const length = Math.hypot(mx, my);
        player.x += (mx / length) * CONFIG.player.speed * dt;
        player.y += (my / length) * CONFIG.player.speed * dt;
      }
    }

    player.x = clamp(player.x, field.left, field.right);
    player.y = clamp(player.y, field.top, field.bottom);
    const vx = (player.x - player.prevX) / Math.max(dt, 0.001);
    player.bank = clamp(vx / 480, -CONFIG.player.maxBank, CONFIG.player.maxBank);
    player.prevX = player.x;
  }

  function stepEffects(dt) {
    for (const particle of game.particles) updateParticle(particle, dt);
    game.particles = game.particles.filter((particle) => particle.life > 0);
    for (const item of game.popups) {
      item.life -= dt;
      item.y -= 26 * dt;
    }
    game.popups = game.popups.filter((item) => item.life > 0);
    if (game.banner) {
      game.banner.life -= dt;
      if (game.banner.life <= 0) game.banner = null;
    }
    game.shake *= Math.exp(-CONFIG.shakeDecay * dt);
    if (game.shake < 0.2) game.shake = 0;
    game.flash = Math.max(0, game.flash - dt * 1.5);
  }

  function collisions() {
    const player = game.player;
    if (!player || player.downed) return;

    for (const bullet of game.bullets) {
      if (!bullet.friendly || bullet.dead || bullet.style === 'missile') continue;
      for (const other of game.bullets) {
        if (other.friendly || other.dead) continue;
        if (!circlesHit(bullet, other)) continue;
        other.dead = true;
        if (bullet.style !== 'laser') bullet.dead = true;
        burst(other.x, other.y, { count: 3, speed: 40, life: 0.12, size: 2, colors: ['#ffe7a8', '#ff5a3c'] });
        if (bullet.dead) break;
      }
    }

    for (const bullet of game.bullets) {
      if (!bullet.friendly || bullet.dead) continue;
      for (const enemy of game.enemies) {
        if (bullet.dead || enemy.dead) continue;
        if (bullet.hit.has(enemy.uid)) continue;
        if (!circlesHit(bullet, enemy)) continue;
        bullet.hit.add(enemy.uid);
        damageEnemy(enemy, bullet.damage);
        if (bullet.pierce > 0) bullet.pierce -= 1;
        else {
          bullet.dead = true;
          if (bullet.splash) splash(bullet, enemy.uid);
          else burst(bullet.x, bullet.y, { count: 4, speed: 50, life: 0.12, size: 2, colors: BURST.fire });
        }
      }
    }

    if (!player.downed && player.invuln <= 0 && !game.wrappingUp) {
      for (const bullet of game.bullets) {
        if (bullet.friendly || bullet.dead) continue;
        if (!circlesHit(bullet, player)) continue;
        bullet.dead = true;
        damagePlayer(bullet.damage);
        if (player.downed || player.invuln > 0) break;
      }
    }

    if (!player.downed && player.invuln <= 0 && !game.wrappingUp) {
      for (const enemy of game.enemies) {
        if (enemy.dead || enemy.touchCd > 0) continue;
        if (!circlesHit(enemy, player)) continue;
        enemy.touchCd = 0.65;
        damagePlayer(CONFIG.enemies[enemy.type].touch ?? 12);
        if (!enemy.boss) damageEnemy(enemy, 26);
        if (player.downed || player.invuln > 0) break;
      }
    }

    if (!player.downed) {
      for (const pickup of game.pickups) {
        if (pickup.taken) continue;
        if (!circlesHit(pickup, player)) continue;
        pickup.taken = true;
        collect(pickup);
      }
    }
  }

  function cull() {
    game.bullets = game.bullets.filter((bullet) => (
      !bullet.dead
      && bullet.life > 0
      && bullet.y > -48
      && bullet.y < CONFIG.height + 48
      && bullet.x > -48
      && bullet.x < CONFIG.width + 48
    ));
    game.enemies = game.enemies.filter((enemy) => {
      if (enemy.dead) return false;
      if (enemy.boss) return true;
      if (enemy.y > CONFIG.height + 100) return false;
      if (enemy.y < -180) return false;
      if (enemy.x < -170 || enemy.x > CONFIG.width + 170) return false;
      return true;
    });
    game.pickups = game.pickups.filter((pickup) => !pickup.taken && pickup.y < CONFIG.height + 30);
  }

  function summary() {
    const level = game.level;
    return {
      levelIndex: game.levelIndex,
      levelName: level?.name ?? '',
      code: level?.code ?? '',
      brief: level?.brief ?? '',
      kills: game.levelKills,
      earned: game.levelMoney,
      score: game.run.score,
      best: game.run.best,
      money: game.run.money,
      isFinal: game.levelIndex >= LEVELS.length - 1,
    };
  }

  function updatePlaying(dt) {
    let step = dt;
    if (game.hitstop > 0) {
      game.hitstop -= dt;
      step = dt * 0.22;
    }
    game.time += dt;

    const level = game.level;
    for (const wave of level.waves) {
      if (!wave.spawned && game.time >= wave.t && !game.wrappingUp) {
        wave.spawned = true;
        spawnWave(wave, game);
      }
    }
    if (!level.boss.warned && game.time >= level.boss.t - 2.5) {
      level.boss.warned = true;
      game.banner = {
        text: 'WARNING',
        sub: CONFIG.enemies[level.boss.type].name,
        life: 2.5,
        kind: 'warn',
      };
      audio.alarm();
    }
    if (!level.boss.spawned && game.time >= level.boss.t) {
      level.boss.spawned = true;
      game.spawnEnemy(level.boss.type, CONFIG.width / 2, -36, { behavior: 'boss' });
    }

    game.bossAlive = game.enemies.some((enemy) => enemy.boss && !enemy.dead);
    const cruise = (game.bossAlive || game.wrappingUp) ? level.bossScroll : level.scrollSpeed;
    game.scrollSpeed += (cruise - game.scrollSpeed) * Math.min(1, dt * 1.4);
    game.scroll += game.scrollSpeed * step;
    art.terrain.update(game.scroll);
    spawnMapProps(true);

    const player = game.player;
    if (player.invuln > 0) player.invuln -= dt;
    if (player.muzzle > 0) player.muzzle -= dt;
    if (player.bombCd > 0) player.bombCd -= dt;
    player.fireCd = Math.max(0, player.fireCd - dt);
    player.sinceHit += dt;
    if (!player.downed && player.shield > 0 && player.shield < game.run.maxShield
      && player.sinceHit > CONFIG.player.regenDelay) {
      player.shield = Math.min(game.run.maxShield, player.shield + CONFIG.player.regenRate * dt);
    }

    if (!player.downed) {
      movePlayer(dt);
      const firing = game.run.autofire || input.isDown('space') || input.mouse.down;
      if (firing && player.fireCd <= 0) {
        const sfx = fireWeapon(game.run.weapon, player, game);
        const spec = CONFIG.weapons[game.run.weapon];
        player.fireCd = spec ? spec.cooldown : 0.2;
        if (sfx) audio.shoot(sfx);
      }
      if (input.justPressed('b') || input.justPressed('shift') || input.consumeRight()) detonate();
      for (let i = 0; i < CONFIG.weaponOrder.length; i += 1) {
        if (input.justPressed(String(i + 1))) tryEquip(CONFIG.weaponOrder[i]);
      }
      if (input.justPressed('q')) cycleWeapon(-1);
      if (input.justPressed('e')) cycleWeapon(1);
      if (input.justPressed('f')) game.run.autofire = !game.run.autofire;
    } else {
      input.consumeRight();
    }

    for (const enemy of game.enemies) updateEnemy(enemy, step, game);
    for (const bullet of game.bullets) stepBullet(bullet, step, game);
    for (const pickup of game.pickups) updatePickup(pickup, step, game);

    collisions();
    stepEffects(dt);
    cull();

    game.bossAlive = game.enemies.some((enemy) => enemy.boss && !enemy.dead);
    if (game.wrappingUp) {
      game.wrapTimer -= dt;
      if (game.wrapTimer <= 0 && !game.signaled) {
        game.signaled = true;
        game.mode = 'cleared';
        noteScore();
        noteProgress(game.levelIndex);
        hooks.onLevelComplete?.(summary());
        hooks.onMode?.('cleared');
      }
    }
  }

  function resetAttract() {
    art.terrain.use(LEVELS[0].map, LEVELS[0]);
    game.scroll = 0;
    game.enemies = [
      { type: 'fighter', x: 78, y: 610, vy: 34, seed: 0.4, bank: 0, flash: 0, ground: false },
      { type: 'bomber', x: 400, y: 30, vy: 20, seed: 1.7, bank: 0, flash: 0, ground: false },
    ];
    game.decorShip = { x: CONFIG.width / 2, y: CONFIG.height - 78, bank: 0 };
    game.scrollSpeed = 68;
  }

  function updateAttract(dt) {
    game.time += dt;
    game.scroll += game.scrollSpeed * dt;
    art.terrain.update(game.scroll);
    spawnMapProps(false);
    const ship = game.decorShip;
    ship.x = CONFIG.width / 2 + Math.sin(game.time * 0.7) * 78;
    ship.y = CONFIG.height - 78;
    ship.bank = Math.cos(game.time * 0.7) * 0.28;
    for (const unit of game.enemies) {
      if (unit.fixed) {
        unit.y += game.scrollSpeed * dt;
        continue;
      }
      unit.y += unit.vy * dt;
      unit.x += Math.sin(game.time * 1.6 + (unit.seed || 0)) * 18 * dt;
      unit.bank = Math.cos(game.time * 1.6 + (unit.seed || 0)) * 0.2;
      if (unit.y > CONFIG.height + 36) {
        unit.y = -28;
        unit.x = 48 + Math.random() * (CONFIG.width - 96);
      }
    }
    game.enemies = game.enemies.filter((unit) => !(unit.fixed && unit.y > CONFIG.height + 60));
    stepEffects(dt);
  }

  function handleMeta(dt) {
    if (input.justPressed('`')) game.debug = !game.debug;
    if (input.justPressed('m')) {
      audio.toggle();
      game.muted = audio.isMuted();
    }
    if (input.consumeBlur() && game.mode === 'playing') {
      game.mode = 'paused';
      input.releasePointer();
      hooks.onMode?.('paused');
    }
    if (input.justPressed('escape') || input.justPressed('p')) {
      if (game.mode === 'playing') {
        game.mode = 'paused';
        input.releasePointer();
        hooks.onMode?.('paused');
      } else if (game.mode === 'paused') {
        game.mode = 'playing';
        hooks.onMode?.('playing');
      }
    }
    // dt is unused on purpose: meta keys are edge-triggered, not held.
    void dt;
  }

  function publish() {
    const boss = game.enemies.find((enemy) => enemy.boss && !enemy.dead) || null;
    const player = game.player;
    window.__TALON = {
      mode: game.mode,
      time: game.time,
      levelIndex: game.levelIndex,
      levelName: game.level?.name ?? null,
      levelId: game.level?.id ?? null,
      kills: game.levelKills,
      earned: game.levelMoney,
      player: player && !player.downed ? {
        x: player.x,
        y: player.y,
        shield: player.shield,
        maxShield: game.run.maxShield,
        invuln: player.invuln,
      } : null,
      run: {
        money: game.run.money,
        score: game.run.score,
        bombs: game.run.bombs,
        weapon: game.run.weapon,
        owned: [...game.run.owned],
        lives: game.run.lives,
        maxShield: game.run.maxShield,
        best: game.run.best,
      },
      enemies: game.enemies.filter((enemy) => !enemy.dead).map((enemy) => ({
        type: enemy.type,
        x: enemy.x,
        y: enemy.y,
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        boss: !!enemy.boss,
      })),
      bullets: game.bullets.filter((bullet) => !bullet.dead).map((bullet) => ({
        x: bullet.x,
        y: bullet.y,
        friendly: !!bullet.friendly,
      })),
      boss: boss ? {
        type: boss.type,
        name: boss.name,
        hp: boss.hp,
        maxHp: boss.maxHp,
        x: boss.x,
        y: boss.y,
      } : null,
      banner: game.banner?.text ?? null,
      playfield: getPlayfield(),
      width: CONFIG.width,
      height: CONFIG.height,
      fps: Math.round(game.fps),
    };
  }

  let last = performance.now();
  let raf = 0;

  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    const instant = dt > 0 ? 1 / dt : 60;
    game.fps += (instant - game.fps) * 0.08;

    handleMeta(dt);
    if (game.mode === 'playing') updatePlaying(dt);
    else if (game.mode === 'attract') updateAttract(dt);
    else stepEffects(dt);

    audio.pump();
    renderFrame(ctx, game, art);
    publish();
    input.endFrame();
    raf = requestAnimationFrame(frame);
  }

  function readProgress() {
    try {
      return Math.max(0, Number(localStorage.getItem(PROGRESS_KEY) || 0) || 0);
    } catch {
      return 0;
    }
  }

  function noteProgress(index) {
    const next = Math.max(readProgress(), index + 1);
    try {
      localStorage.setItem(PROGRESS_KEY, String(next));
    } catch {
      // Storage can refuse. The sortie still counts for this session.
    }
  }

  function applyStipend(index) {
    const run = game.run;
    const grant = (id) => {
      if (!run.owned.includes(id)) run.owned.push(id);
    };
    if (index >= 4) grant('twin');
    if (index >= 9) grant('missile');
    if (index >= 14) grant('plasma');
    if (index >= 14) run.weapon = 'plasma';
    else if (index >= 9) run.weapon = 'missile';
    else if (index >= 4) run.weapon = 'twin';
    run.bombs = Math.max(run.bombs, Math.min(CONFIG.bomb.max, 2 + ((index / 4) | 0)));
    const ranks = Math.min(CONFIG.shop.shieldRanks, (index / 7) | 0);
    if (ranks > run.shieldRanks) {
      run.shieldRanks = ranks;
      run.maxShield = CONFIG.player.maxShield + ranks * CONFIG.shop.shieldAmount;
    }
    run.money += index * 140;
  }

  /**
   * Jump the clock to the boss, then delete it. Used by the campaign
   * check (`?debug=1`). Two calls: one to summon, one to finish.
   */
  function debugSkip() {
    if (game.mode !== 'playing' || !game.level) return game.mode;
    const boss = game.enemies.find((enemy) => enemy.boss && !enemy.dead);
    if (!boss) {
      for (const wave of game.level.waves) wave.spawned = true;
      game.level.boss.warned = true;
      game.time = Math.max(game.time, game.level.boss.t);
      return 'arming';
    }
    damageEnemy(boss, boss.hp + 1);
    return game.mode;
  }

  function startLevel(index, options = {}) {
    const level = instantiateLevel(index);
    const field = getPlayfield();
    if (options.stipend) applyStipend(index);
    game.level = level;
    game.levelIndex = index;
    game.time = 0;
    game.scroll = 0;
    game.scrollSpeed = level.scrollSpeed;
    art.terrain.use(level.map, level);
    game.levelKills = 0;
    game.levelMoney = 0;
    game.enemies = [];
    game.bullets = [];
    game.pickups = [];
    game.particles = [];
    game.popups = [];
    game.wrappingUp = false;
    game.wrapTimer = 0;
    game.signaled = false;
    game.bossAlive = false;
    game.hitstop = 0;
    game.flash = 0;
    game.shake = 0;
    game.control = 'keys';
    game.run.lives = CONFIG.player.lives;
    game.player = {
      x: CONFIG.width / 2,
      y: field.bottom - 20,
      prevX: CONFIG.width / 2,
      radius: CONFIG.player.radius,
      shield: game.run.maxShield,
      invuln: 1.5,
      sinceHit: 0,
      hurt: 0,
      muzzle: 0,
      fireCd: 0,
      bombCd: 0,
      downed: false,
      bank: 0,
    };
    game.banner = { text: level.name.toUpperCase(), sub: level.brief, life: 2.3, kind: 'info' };
    spawnMapProps(true);
    game.mode = 'playing';
    hooks.onMode?.('playing');
  }

  function abandon() {
    noteScore();
    game.level = null;
    game.levelIndex = -1;
    game.player = null;
    game.bullets = [];
    game.pickups = [];
    game.particles = [];
    game.popups = [];
    game.banner = null;
    game.wrappingUp = false;
    game.signaled = false;
    game.run = freshRun();
    game.time = 0;
    game.mode = 'attract';
    resetAttract();
    hooks.onMode?.('attract');
  }

  resetAttract();
  raf = requestAnimationFrame(frame);

  return {
    newRun() {
      game.run = freshRun();
      return game.run;
    },
    startLevel,
    abandon,
    setMode(mode) {
      game.mode = mode;
      if (mode === 'paused') input.releasePointer();
      hooks.onMode?.(mode);
    },
    getMode: () => game.mode,
    getLevelIndex: () => game.levelIndex,
    getRun: () => game.run,
    getBest: () => Math.max(game.run?.best || 0, readBest()),
    getProgress: readProgress,
    debugSkip,
    setMusic: (on) => audio.setBed(on),
    unlockAudio: () => audio.unlock(),
    playUi() {
      audio.unlock();
      audio.ui();
    },
    playDeny() {
      audio.unlock();
      audio.deny();
    },
    fanfare() {
      audio.unlock();
      audio.fanfare();
    },
    toggleMute() {
      const muted = audio.toggle();
      game.muted = muted;
      return muted;
    },
    isMuted: () => audio.isMuted(),
    requestPause: () => input.pressVirtual('escape'),
    requestBomb: () => input.pressVirtual('b'),
    formatNum,
    destroy() {
      cancelAnimationFrame(raf);
    },
  };
}
