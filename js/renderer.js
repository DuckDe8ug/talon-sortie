/**
 * renderer.js
 *
 * One frame: terrain (with parallax), shadows, craft, rounds, particles,
 * then the cockpit HUD which is NOT shaken. Hit-flash uses a brightness
 * filter instead of a second sprite.
 *
 * The player's hurt circle is smaller than the jet. Wings are paint.
 * Enemy circles are closer to the hull so shots that look like hits are.
 */

import { CONFIG } from './config.js';
import { formatNum } from './util.js';
import { drawPlayerIcon, drawPlayerWorld } from './ship.js';

const FONT = '13px "DejaVu Sans Mono", "Liberation Mono", ui-monospace, monospace';
const FONT_SM = '11px "DejaVu Sans Mono", "Liberation Mono", ui-monospace, monospace';
const FONT_LG = '700 28px "Trebuchet MS", "DejaVu Sans", sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.rect(x, y, w, h);
}

function drawFlame(ctx, x, y, side, time) {
  const flick = 3 + ((Math.sin(time * 47 + x) * 0.5 + 0.5) * 7);
  ctx.fillStyle = '#ffe7a8';
  ctx.fillRect(x - 2, y, 4, 3 * side);
  ctx.fillStyle = '#ff7a18';
  ctx.fillRect(x - 1, y + 2 * side, 2, flick * side);
}

function drawCraft(ctx, sprite, entity, game) {
  if (!sprite) return;
  const x = Math.round(entity.x);
  const y = Math.round(entity.y);

  if (sprite.altitude > 2) {
    ctx.save();
    ctx.fillStyle = 'rgba(20, 12, 6, 0.28)';
    ctx.beginPath();
    ctx.ellipse(
      x + sprite.altitude * 0.7,
      y + sprite.altitude,
      sprite.w * 0.28,
      sprite.h * 0.14,
      0, 0, Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(entity.bank || 0);
  if (entity.flash > 0) ctx.filter = 'brightness(3)';
  if (entity.ghost) ctx.globalAlpha = 0.45;
  ctx.drawImage(sprite.canvas, -sprite.w / 2, -sprite.h / 2);
  ctx.filter = 'none';

  if (entity.type === 'heli') {
    ctx.save();
    ctx.rotate(game.time * 14);
    ctx.fillStyle = 'rgba(230, 238, 242, 0.75)';
    ctx.fillRect(-16, -1, 32, 2);
    ctx.restore();
  }

  if (sprite.flame && !entity.ground) {
    const nozzle = sprite.flame.side * (sprite.h / 2 - 2);
    for (const fx of sprite.flame.xs) {
      drawFlame(ctx, fx * sprite.w, nozzle, sprite.flame.side, game.time + fx);
    }
  }

  if (entity.pendingShot && !sprite.barrel) {
    const pulse = 0.45 + 0.55 * Math.sin(game.time * 34);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffe1b0';
    ctx.fillRect(-3, sprite.h / 2 - 7, 6, 4);
    ctx.globalAlpha = 1;
  }

  if (entity.type === 'depot' && entity.hp < entity.maxHp * 0.5) {
    ctx.strokeStyle = '#1a120c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-sprite.w * 0.3, -4);
    ctx.lineTo(sprite.w * 0.15, 6);
    ctx.moveTo(4, -sprite.h * 0.25);
    ctx.lineTo(-6, sprite.h * 0.2);
    ctx.stroke();
  }
  ctx.restore();

  if (sprite.barrel) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(entity.aim ?? Math.PI / 2);
    ctx.fillStyle = entity.pendingShot ? '#ffd7a1' : '#1a1612';
    const length = entity.type === 'turret' ? 18 : 14;
    ctx.fillRect(4, -2, length, 4);
    ctx.fillStyle = '#c44838';
    ctx.fillRect(4 + length - 3, -2, 3, 4);
    ctx.restore();
  }
}

function drawBullet(ctx, bullet) {
  const { x, y } = bullet;
  if (bullet.style === 'laser') {
    const ang = Math.atan2(bullet.vy, bullet.vx);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = '#d8fff8';
    ctx.fillRect(-12, -1.5, 24, 3);
    ctx.fillStyle = '#3ad7c2';
    ctx.fillRect(-14, -3, 28, 6);
    ctx.restore();
    return;
  }
  if (bullet.style === 'missile') {
    const ang = Math.atan2(bullet.vy, bullet.vx);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = '#e8d2b0';
    ctx.fillRect(-6, -2, 10, 4);
    ctx.fillStyle = '#e25a32';
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-2, -4);
    ctx.lineTo(-2, 4);
    ctx.fill();
    ctx.restore();
    return;
  }
  if (bullet.style === 'plasma') {
    ctx.fillStyle = 'rgba(186, 120, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, bullet.radius + 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d8b4ff';
    ctx.beginPath();
    ctx.arc(x, y, bullet.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff6ff';
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (bullet.style === 'lob') {
    ctx.fillStyle = '#ffb15a';
    ctx.beginPath();
    ctx.arc(x, y, bullet.radius + 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e23d3d';
    ctx.lineWidth = 2;
    ctx.stroke();
    return;
  }
  if (bullet.style === 'mg') {
    ctx.fillStyle = '#fff1b8';
    ctx.fillRect(x - 2, y - 3, 4, 6);
    ctx.fillStyle = '#f0a202';
    ctx.fillRect(x - 1, y - 2, 2, 4);
    return;
  }
  // Hostile small-arms: a diamond, distinct from the player's rounds.
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#ff5a3c';
  ctx.fillRect(-bullet.radius, -bullet.radius, bullet.radius * 2, bullet.radius * 2);
  ctx.fillStyle = '#ffd0c4';
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function drawParticle(ctx, particle) {
  const alpha = Math.max(0, particle.life / particle.max);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = particle.color;
  ctx.strokeStyle = particle.color;
  if (particle.shape === 'ring') {
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const s = particle.size || 2;
    ctx.fillRect(particle.x - s / 2, particle.y - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
}

function drawWorld(ctx, game, art) {
  art.terrain.update(game.scroll);
  ctx.fillStyle = art.terrain.base();
  ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

  const mag = game.shake || 0;
  const sx = mag ? (Math.random() - 0.5) * mag * 2 : 0;
  const sy = mag ? (Math.random() - 0.5) * mag * 2 : 0;

  ctx.save();
  ctx.translate(sx, sy);

  art.terrain.draw(ctx, game.scroll);
  art.terrain.drawClouds(ctx, game.scroll);

  ctx.save();
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 10; i += 1) {
    const y = ((game.scroll * CONFIG.terrain.dustParallax + i * 86) % (CONFIG.height + 30)) - 20;
    const x = (i * 67) % CONFIG.width;
    ctx.fillStyle = i % 2 ? 'rgba(255, 244, 220, 0.45)' : 'rgba(40, 28, 16, 0.35)';
    ctx.fillRect(x, y, 2, 12 + (i % 3) * 5);
  }
  ctx.restore();

  const sprites = art.sprites;
  // Hold craft until their center clears the top HUD. Otherwise a tank
  // scrolling in reads as a gun barrel stuck to the score bar.
  const entered = (enemy) => enemy.boss || enemy.y >= CONFIG.hudTop + 8;
  for (const enemy of game.enemies) {
    if (!enemy.ground || !entered(enemy)) continue;
    drawCraft(ctx, sprites[enemy.sprite || enemy.type], enemy, game);
  }

  for (const pickup of game.pickups) {
    const icon = sprites[`pickup_${pickup.kind}`];
    if (!icon) continue;
    const bob = Math.sin(game.time * 5 + pickup.seed) * 3;
    ctx.drawImage(
      icon.canvas,
      Math.round(pickup.x - icon.w / 2),
      Math.round(pickup.y + bob - icon.h / 2),
    );
  }

  for (const enemy of game.enemies) {
    if (enemy.ground || !entered(enemy)) continue;
    drawCraft(ctx, sprites[enemy.sprite || enemy.type], enemy, game);
  }

  for (const bullet of game.bullets) drawBullet(ctx, bullet);

  if (game.mode === 'attract' && game.decorShip) {
    drawPlayerWorld(ctx, game.decorShip.x, game.decorShip.y, game.run, {
      bank: game.decorShip.bank,
      time: game.time,
      shieldPct: 1,
    });
  } else if (game.player && !game.player.downed) {
    const ghost = game.player.invuln > 0 && Math.floor(game.time * 14) % 2 === 0;
    const max = game.run.maxShield || 1;
    drawPlayerWorld(ctx, game.player.x, game.player.y, game.run, {
      bank: game.player.bank,
      time: game.time,
      ghost,
      muzzle: game.player.muzzle,
      shieldPct: game.player.shield / max,
    });
  }

  for (const particle of game.particles) drawParticle(ctx, particle);

  ctx.font = FONT_SM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const popup of game.popups) {
    ctx.globalAlpha = Math.max(0, popup.life / popup.max);
    ctx.fillStyle = popup.color;
    ctx.fillText(popup.text, popup.x, popup.y);
  }
  ctx.globalAlpha = 1;

  if (game.debug && game.player && !game.player.downed) {
    ctx.strokeStyle = 'rgba(255, 80, 80, 0.8)';
    ctx.beginPath();
    ctx.arc(game.player.x, game.player.y, game.player.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120, 220, 255, 0.6)';
    for (const enemy of game.enemies) {
      ctx.beginPath();
      ctx.arc(enemy.x, enemy.y, enemy.radius || 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const vignette = ctx.createRadialGradient(
    CONFIG.width / 2, CONFIG.height / 2, CONFIG.height * 0.25,
    CONFIG.width / 2, CONFIG.height / 2, CONFIG.height * 0.72,
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = vignette;
  ctx.fillRect(-8, -8, CONFIG.width + 16, CONFIG.height + 16);

  ctx.restore();
}

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(trial).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

function drawBanner(ctx, game) {
  if (!game.banner) return;
  const blink = game.banner.kind === 'warn'
    ? 0.55 + 0.45 * Math.sin(game.time * 12)
    : 1;
  ctx.save();
  ctx.globalAlpha = blink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = FONT_LG;
  ctx.fillStyle = game.banner.kind === 'warn' ? '#ff5a4a' : '#f0c14a';
  const y = CONFIG.height * 0.38;
  ctx.fillText(game.banner.text, CONFIG.width / 2, y);
  if (game.banner.sub) {
    ctx.font = FONT;
    ctx.fillStyle = '#f4ead4';
    const lines = wrapLines(ctx, game.banner.sub, CONFIG.width - 64);
    lines.forEach((line, index) => {
      ctx.fillText(line, CONFIG.width / 2, y + 28 + index * 16);
    });
  }
  ctx.restore();
}

function drawBar(ctx, x, y, w, h, pct, color) {
  roundRect(ctx, x, y, w, h, 2);
  ctx.fillStyle = '#1a1612';
  ctx.fill();
  const width = Math.max(0, Math.min(1, pct)) * (w - 2);
  if (width > 0) {
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 1, width, h - 2);
  }
}

function drawHud(ctx, game, art) {
  const run = game.run;
  const player = game.player;
  if (!run || !player || game.mode === 'attract') return;

  ctx.fillStyle = 'rgba(12, 10, 8, 0.92)';
  ctx.fillRect(0, 0, CONFIG.width, CONFIG.hudTop);
  ctx.fillRect(0, CONFIG.height - CONFIG.hudBottom, CONFIG.width, CONFIG.hudBottom);
  ctx.fillStyle = '#8a6a32';
  ctx.fillRect(0, CONFIG.hudTop - 1, CONFIG.width, 1);
  ctx.fillRect(0, CONFIG.height - CONFIG.hudBottom, CONFIG.width, 1);

  ctx.font = FONT;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f4ead4';
  ctx.fillText(`SCORE ${formatNum(run.score)}`, 12, CONFIG.hudTop / 2);

  const boss = game.enemies.find((enemy) => enemy.boss && !enemy.dead);
  if (boss) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff8d7a';
    ctx.font = FONT_SM;
    ctx.fillText(boss.name.toUpperCase(), CONFIG.width / 2, 11);
    drawBar(ctx, 120, 18, CONFIG.width - 240, 8, boss.hp / boss.maxHp, boss.hp / boss.maxHp > 0.35 ? '#f0a202' : '#e23d3d');
  }

  ctx.font = FONT;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f0c14a';
  ctx.fillText(`$ ${formatNum(run.money)}`, CONFIG.width - 12, CONFIG.hudTop / 2);
  if (game.muted) {
    ctx.font = FONT_SM;
    ctx.fillStyle = '#e23d3d';
    ctx.fillText('MUTE', CONFIG.width - 12, CONFIG.hudTop / 2 + 12);
  }

  const shield = player.shield;
  const max = run.maxShield || 1;
  const pct = shield / max;
  const color = pct > 0.55 ? '#7ee0d6' : pct > 0.28 ? '#f0a202' : '#e23d3d';
  const pulse = pct < 0.28 ? 0.55 + 0.45 * Math.sin(game.time * 8) : 1;

  const baseY = CONFIG.height - CONFIG.hudBottom;
  ctx.globalAlpha = pulse;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = FONT_SM;
  ctx.fillStyle = color;
  ctx.fillText(`SHIELD ${Math.ceil(shield)}`, 12, baseY + 6);
  drawBar(ctx, 108, baseY + 8, 200, 10, pct, color);
  ctx.globalAlpha = 1;

  const weapon = CONFIG.weapons[run.weapon];
  ctx.font = FONT_SM;
  ctx.fillStyle = '#f4ead4';
  ctx.fillText(weapon ? weapon.short : run.weapon, 12, baseY + 28);

  ctx.fillStyle = '#ffb15a';
  ctx.fillText(`BOMBS ${run.bombs}`, 168, baseY + 28);

  ctx.fillStyle = run.autofire ? '#f0c14a' : '#6a5a40';
  ctx.fillText('AUTO', 250, baseY + 28);

  for (let i = 0; i < CONFIG.player.lives; i += 1) {
    ctx.globalAlpha = i < run.lives ? 1 : 0.22;
    drawPlayerIcon(ctx, CONFIG.width - 20 - (CONFIG.player.lives - i) * 16, baseY + 24, run, 14, 18);
  }
  ctx.globalAlpha = 1;

  if (player && pct < 0.28 && game.mode === 'playing') {
    ctx.fillStyle = `rgba(180, 24, 16, ${0.08 + 0.06 * Math.sin(game.time * 8)})`;
    ctx.fillRect(0, CONFIG.hudTop, CONFIG.width, 18);
    ctx.fillRect(0, CONFIG.height - CONFIG.hudBottom - 18, CONFIG.width, 18);
  }
}

function drawAttractChrome(ctx, game) {
  ctx.fillStyle = 'rgba(12, 10, 8, 0.78)';
  ctx.fillRect(0, CONFIG.height - 36, CONFIG.width, 36);
  ctx.font = FONT_SM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f0c14a';
  ctx.fillText('HOLD THE LINE  ·  SPEND THE BOUNTY', CONFIG.width / 2, CONFIG.height - 18);
  if (game.run?.best > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4ead4';
    ctx.fillText(`BEST ${formatNum(game.run.best)}`, 12, 16);
  }
}

function drawDebug(ctx, game) {
  if (!game.debug) return;
  ctx.font = FONT_SM;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#c6f57a';
  ctx.fillText(
    `FPS ${Math.round(game.fps)}   t ${game.time.toFixed(1)}   e ${game.enemies.length}   b ${game.bullets.length}`,
    8,
    CONFIG.hudTop + 4,
  );
}

export function renderFrame(ctx, game, art) {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, CONFIG.width, CONFIG.height);
  drawWorld(ctx, game, art);
  if (game.mode === 'attract') drawAttractChrome(ctx, game);
  else drawHud(ctx, game, art);
  drawBanner(ctx, game);
  drawDebug(ctx, game);
  if (game.flash > 0) {
    ctx.fillStyle = `rgba(255, 244, 230, ${Math.min(0.7, game.flash)})`;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  }
}
