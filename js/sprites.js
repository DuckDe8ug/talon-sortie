/**
 * sprites.js
 *
 * Bakes pixel maps into canvases once at boot. Gameplay draws those
 * canvases; it does not redraw vectors every frame.
 *
 * Character key (per palette — the same digit is a different paint on
 * a different craft):
 *   1 highlight   2 hull     3 shade     4 metal/dark
 *   5 canopy      6 accent   7 engine    8 trim
 *
 * Enemy maps are stored nose-up and flipped here so the bitmap's nose
 * points down-screen, toward the player. The player bitmap stays nose-up.
 */

import { padRows } from './util.js';
import { SPRITE_MAPS } from './spriteData.js';

const OUTLINE = '#140e0a';

const PALETTES = {
  player: {
    1: '#f4f7fb',
    2: '#c5d0dc',
    3: '#7d8b9c',
    4: '#2a333d',
    5: '#3ad7c2',
    6: '#f0a202',
    7: '#4c5764',
    8: '#9aabbd',
  },
  fighter: {
    1: '#e4ecc0',
    2: '#8d9a5e',
    3: '#4c5532',
    4: '#1c2114',
    5: '#e23d3d',
    6: '#c44838',
    7: '#3a3324',
    8: '#c5ce8a',
  },
  interceptor: {
    1: '#f6d5cc',
    2: '#8d5568',
    3: '#4a2e3c',
    4: '#1a1016',
    5: '#ffb15a',
    6: '#e23d3d',
    7: '#3a242c',
    8: '#e0a098',
  },
  bomber: {
    1: '#f3e6cc',
    2: '#b08958',
    3: '#6d5234',
    4: '#2a1c12',
    5: '#7ee0d6',
    6: '#e07a32',
    7: '#3a2a1c',
    8: '#e0c49a',
  },
  gunship: {
    1: '#e4ebf4',
    2: '#6d7c90',
    3: '#3a4556',
    4: '#151a22',
    5: '#ff5a3c',
    6: '#d64545',
    7: '#2a313c',
    8: '#aeb8c8',
  },
  tank: {
    1: '#e4dcc6',
    2: '#7c7f64',
    3: '#4a4636',
    4: '#221e18',
    5: '#c44838',
    6: '#5c5340',
    7: '#2c281e',
    8: '#b7b498',
  },
  turret: {
    1: '#efe4d2',
    2: '#8c8272',
    3: '#51483e',
    4: '#1c1814',
    5: '#ffb15a',
    6: '#a89880',
    7: '#3a322c',
    8: '#d5c8b4',
  },
  depot: {
    1: '#f4f1ea',
    2: '#b7b1a6',
    3: '#6e675e',
    4: '#2a2622',
    5: '#f0c14a',
    6: '#8a8480',
    7: '#3e3a36',
    8: '#ded6c8',
  },
};

/** Draw-time extras that aren't part of the pixel map. */
const META = {
  player: { flame: { side: 1, xs: [-0.34, 0.34] }, altitude: 14 },
  fighter: { flip: true, flame: { side: -1, xs: [-0.3, 0.3] }, altitude: 11 },
  interceptor: { flip: true, flame: { side: -1, xs: [-0.18, 0.18] }, altitude: 10 },
  bomber: { flip: true, flame: { side: -1, xs: [-0.36, 0.36] }, altitude: 8 },
  gunship: { flip: true, flame: { side: -1, xs: [-0.32, 0.32] }, altitude: 11 },
  tank: { barrel: true, altitude: 2 },
  turret: { barrel: true, altitude: 2 },
  depot: { altitude: 1 },
};

function bake(rows, palette, scale = 2) {
  const { width, height } = padRows(rows, 'sprite');
  const pad = 1;
  const canvas = document.createElement('canvas');
  canvas.width = (width + pad * 2) * scale;
  canvas.height = (height + pad * 2) * scale;
  const ctx = canvas.getContext('2d');

  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === '.' || row[x] === ' ') continue;
      ctx.fillStyle = OUTLINE;
      ctx.fillRect((x + pad - 1) * scale, (y + pad) * scale, scale, scale);
      ctx.fillRect((x + pad + 1) * scale, (y + pad) * scale, scale, scale);
      ctx.fillRect((x + pad) * scale, (y + pad - 1) * scale, scale, scale);
      ctx.fillRect((x + pad) * scale, (y + pad + 1) * scale, scale, scale);
    }
  });

  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      ctx.fillStyle = palette[ch] || '#ff00ff';
      ctx.fillRect((x + pad) * scale, (y + pad) * scale, scale, scale);
    }
  });

  return canvas;
}

function icon(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  draw(canvas.getContext('2d'), size);
  return {
    canvas,
    w: size,
    h: size,
    altitude: 2,
    flame: null,
    barrel: false,
  };
}

function paintBoss(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  return canvas;
}

/**
 * Dune Warden — wide flying wing, nose toward +y (down-screen).
 * Drawn as chunky rects so it sits in the same pixel world as the fighters.
 */
function drawWarden(ctx, w, h) {
  const p = (x, y, rw, rh, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, rw, rh);
  };
  const cx = w / 2;
  // Wide flying wing. Nose is the bottom of the bitmap (toward the player);
  // the engines sit at the top, which is the rear.
  p(6, 22, w - 12, 16, '#1a120c');
  p(16, 16, w - 32, 28, '#1a120c');
  p(cx - 8, 8, 16, h - 16, '#1a120c');
  p(10, 24, w - 20, 12, '#a67c4a');
  p(20, 18, w - 40, 22, '#c4a36b');
  p(cx - 6, 14, 12, h - 26, '#e6d2ae');
  p(cx - 4, 28, 8, 10, '#3ad7c2');
  p(cx - 2, h - 16, 4, 12, '#f4ead4');
  p(14, 26, 18, 6, '#6a4a30');
  p(w - 32, 26, 18, 6, '#6a4a30');
  p(2, 20, 16, 8, '#8a3a32');
  p(w - 18, 20, 16, 8, '#8a3a32');
  p(cx - 18, 4, 12, 16, '#3a2418');
  p(cx + 6, 4, 12, 16, '#3a2418');
  p(cx - 16, 6, 8, 8, '#ffb15a');
  p(cx + 8, 6, 8, 8, '#ffb15a');
  p(cx - 22, 34, 10, 8, '#4a3424');
  p(cx + 12, 34, 10, 8, '#4a3424');
}

/** Tidebreaker — long gunboat hull, nose down-screen, two turret mounts. */
function drawTide(ctx, w, h) {
  const p = (x, y, rw, rh, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, rw, rh);
  };
  p(w / 2 - 16, 6, 32, h - 14, '#101820');
  p(18, 20, w - 36, h - 36, '#101820');
  p(w / 2 - 12, 8, 24, h - 20, '#6a8c9a');
  p(22, 24, w - 44, h - 46, '#8eb4c0');
  p(w / 2 - 8, 18, 16, 16, '#d8e4ea');
  p(w / 2 - 5, 22, 10, 8, '#e23d3d');
  p(w / 2 - 8, h / 2 - 4, 16, 14, '#d8e4ea');
  p(w / 2 - 4, h / 2, 8, 6, '#ffb15a');
  p(8, 30, 18, 10, '#3a545e');
  p(w - 26, 30, 18, 10, '#3a545e');
  p(8, h - 36, 18, 10, '#3a545e');
  p(w - 26, h - 36, 18, 10, '#3a545e');
  p(w / 2 - 8, 4, 6, 10, '#1a2830');
  p(w / 2 + 2, 4, 6, 10, '#1a2830');
  p(w / 2 - 6, 6, 4, 6, '#7ee0d6');
  p(w / 2 + 2, 6, 4, 6, '#7ee0d6');
  p(w / 2 - 4, h - 16, 8, 12, '#e7f2f4');
}

function drawShieldIcon(ctx, s) {
  ctx.fillStyle = '#14302e';
  ctx.fillRect(1, 1, s - 2, s - 2);
  ctx.fillStyle = '#7ee0d6';
  ctx.fillRect(s / 2 - 2, 3, 4, s - 8);
  ctx.fillRect(4, 6, s - 8, 4);
  ctx.fillStyle = '#e7fffb';
  ctx.fillRect(s / 2 - 1, 4, 2, 4);
}

function drawMoneyIcon(ctx, s) {
  ctx.fillStyle = '#6a4a10';
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s / 2 - 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f0c14a';
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s / 2 - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6a4a10';
  ctx.fillRect(s / 2 - 1, 4, 2, s - 8);
  ctx.fillRect(5, s / 2 - 1, s - 10, 2);
}

function drawCar(ctx, w, h, body) {
  ctx.fillStyle = 'rgba(20, 16, 10, 0.4)';
  ctx.fillRect(5, 7, w - 8, h - 10);
  ctx.fillStyle = '#161412';
  ctx.fillRect(2, 7, 4, 6);
  ctx.fillRect(w - 6, 7, 4, 6);
  ctx.fillRect(2, h - 14, 4, 6);
  ctx.fillRect(w - 6, h - 14, 4, 6);
  ctx.fillStyle = body;
  ctx.fillRect(5, 4, w - 10, h - 10);
  ctx.fillStyle = '#243038';
  ctx.fillRect(7, 8, w - 14, 9);
  ctx.fillStyle = '#b7e4dc';
  ctx.fillRect(8, 9, w - 16, 3);
  ctx.fillStyle = '#f4ead4';
  ctx.fillRect(w / 2 - 3, h - 9, 6, 2);
}

function drawTruck(ctx, w, h) {
  ctx.fillStyle = 'rgba(20, 16, 10, 0.4)';
  ctx.fillRect(4, 6, w - 6, h - 8);
  ctx.fillStyle = '#161412';
  for (const y of [8, 18, h - 16]) {
    ctx.fillRect(1, y, 4, 5);
    ctx.fillRect(w - 5, y, 4, 5);
  }
  ctx.fillStyle = '#6e6848';
  ctx.fillRect(4, 3, w - 8, h - 18);
  ctx.fillStyle = '#3e4a34';
  ctx.fillRect(4, h - 18, w - 8, 14);
  ctx.fillStyle = '#b7e0d8';
  ctx.fillRect(6, h - 14, w - 12, 4);
  ctx.fillStyle = '#c44838';
  ctx.fillRect(6, 5, w - 12, 3);
}

function drawPump(ctx, w, h) {
  ctx.fillStyle = 'rgba(20, 16, 10, 0.35)';
  ctx.fillRect(4, h - 8, w - 6, 5);
  ctx.fillStyle = '#2c2824';
  ctx.fillRect(3, h - 7, w - 6, 5);
  ctx.fillStyle = '#e8e2d6';
  ctx.fillRect(w / 2 - 4, 8, 8, h - 16);
  ctx.fillStyle = '#c44838';
  ctx.fillRect(w / 2 - 6, 3, 12, 7);
  ctx.fillStyle = '#f0c14a';
  ctx.fillRect(w / 2 - 4, 5, 8, 3);
  ctx.fillStyle = '#1a1612';
  ctx.fillRect(w / 2 + 4, 12, 6, 2);
  ctx.fillRect(w / 2 + 8, 12, 2, 8);
}

function drawFuelTank(ctx, w, h) {
  ctx.fillStyle = 'rgba(20, 16, 10, 0.45)';
  ctx.beginPath();
  ctx.ellipse(w / 2 + 2, h / 2 + 3, w / 2 - 5, h / 2 - 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e4e0d8';
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w / 2 - 5, h / 2 - 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e25a32';
  ctx.fillRect(6, h / 2 - 3, w - 12, 5);
  ctx.fillStyle = '#f4ead4';
  ctx.fillRect(8, h / 2 - 1, w - 16, 1);
  ctx.fillStyle = '#2a241c';
  ctx.fillRect(8, h - 6, 4, 5);
  ctx.fillRect(w - 12, h - 6, 4, 5);
  ctx.fillStyle = '#3a3430';
  ctx.fillRect(2, h / 2 - 4, 4, 8);
  ctx.fillRect(w - 6, h / 2 - 4, 4, 8);
}

function drawBombIcon(ctx, s) {
  ctx.fillStyle = '#3a1814';
  ctx.beginPath();
  ctx.arc(s / 2, s / 2 + 1, s / 2 - 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e25a32';
  ctx.beginPath();
  ctx.arc(s / 2, s / 2 + 1, s / 2 - 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f0c14a';
  ctx.fillRect(s / 2 - 1, 2, 2, 5);
}

/**
 * Build every sprite the renderer asks for by name.
 * Keys match enemy `type` strings, plus `player` and `pickup_*`.
 */
export function createSprites() {
  const sprites = {};
  for (const [name, rows] of Object.entries(SPRITE_MAPS)) {
    const palette = PALETTES[name];
    if (!palette) throw new Error(`No palette for sprite "${name}"`);
    const meta = META[name] || {};
    const src = meta.flip ? [...rows].reverse() : rows;
    const canvas = bake(src, palette, 2);
    sprites[name] = {
      canvas,
      w: canvas.width,
      h: canvas.height,
      altitude: meta.altitude ?? 0,
      flame: meta.flame ?? null,
      barrel: !!meta.barrel,
    };
  }

  sprites.duneWarden = {
    canvas: paintBoss(112, 72, drawWarden),
    w: 112,
    h: 72,
    altitude: 18,
    flame: { side: -1, xs: [-0.22, 0.22] },
    barrel: false,
  };
  sprites.tidebreaker = {
    canvas: paintBoss(120, 86, drawTide),
    w: 120,
    h: 86,
    altitude: 16,
    flame: { side: -1, xs: [-0.16, 0.16] },
    barrel: false,
  };
  sprites.pickup_shield = icon(18, drawShieldIcon);
  sprites.pickup_money = icon(18, drawMoneyIcon);
  sprites.pickup_bomb = icon(18, drawBombIcon);
  const cars = [
    ['car', '#c44838'],
    ['car1', '#2c5f96'],
    ['car2', '#e4dcc8'],
  ];
  for (const [name, color] of cars) {
    sprites[name] = spriteOf(26, 32, (ctx, w, h) => drawCar(ctx, w, h, color), 5);
  }
  sprites.truck = spriteOf(30, 44, drawTruck, 5);
  sprites.fuelpump = spriteOf(20, 28, drawPump, 4);
  sprites.fueltank = spriteOf(40, 26, drawFuelTank, 5);
  sprites.boat = spriteOf(32, 22, drawBoat, 2);
  sprites.train = spriteOf(20, 52, drawTrain, 2);
  sprites.sam = spriteOf(26, 26, drawSam, 3);
  sprites.heli = { ...spriteOf(32, 28, drawHeli, 12), flame: null };
  sprites.aa = { ...spriteOf(24, 24, drawAa, 3), barrel: true };
  sprites.armor = { ...spriteOf(28, 32, drawArmor, 3), barrel: true };
  const bosses = [
    ['frostWarden', '#9fd4e4', '#1c3a48', 'wedge'],
    ['floeBreaker', '#d5e6ee', '#1a3040', 'barge'],
    ['canopyKing', '#3e9a48', '#14301c', 'wedge'],
    ['ashTyrant', '#e05018', '#2a140e', 'diamond'],
    ['slotWarden', '#c47a3a', '#3a2414', 'wedge'],
    ['peakGuard', '#d8e4ea', '#243038', 'diamond'],
    ['harvester', '#c4a24a', '#3a3018', 'barge'],
    ['millwright', '#8a949c', '#1c2428', 'barge'],
    ['blackout', '#7ec8ff', '#10141c', 'diamond'],
    ['bogQueen', '#6a8a40', '#1c2814', 'wedge'],
    ['atoll', '#3aa0c4', '#0e2430', 'barge'],
    ['derrick', '#e0a020', '#2a2418', 'barge'],
    ['mirage', '#f0e6c8', '#3a3428', 'diamond'],
    ['runway', '#8a9a78', '#1c2418', 'wedge'],
    ['ironConsist', '#6a6460', '#1a1816', 'barge'],
    ['sluice', '#5aa0b0', '#102830', 'barge'],
    ['stratus', '#e8f2f8', '#243848', 'diamond'],
    ['ironKeep', '#c44838', '#1a1614', 'keep'],
  ];
  for (const [name, accent, hull, shape] of bosses) {
    sprites[name] = {
      canvas: paintBoss(112, 78, (ctx, w, h) => drawBossShape(ctx, w, h, accent, hull, shape)),
      w: 112,
      h: 78,
      altitude: 16,
      flame: { side: -1, xs: [-0.2, 0.2] },
      barrel: false,
    };
  }
  return sprites;
}

function drawBoat(ctx, w, h) {
  ctx.fillStyle = '#1a3040';
  ctx.fillRect(2, 6, w - 4, h - 8);
  ctx.fillStyle = '#c44838';
  ctx.fillRect(4, 2, w - 8, 6);
  ctx.fillStyle = '#d8e4ea';
  ctx.fillRect(w / 2 - 3, 4, 6, 6);
}

function drawTrain(ctx, w, h) {
  ctx.fillStyle = '#2a2622';
  ctx.fillRect(2, 2, w - 4, h - 4);
  ctx.fillStyle = '#c44838';
  ctx.fillRect(3, 3, w - 6, 8);
  ctx.fillStyle = '#f0c14a';
  for (let y = 16; y < h - 6; y += 8) ctx.fillRect(4, y, w - 8, 3);
  ctx.fillStyle = '#6a6460';
  ctx.fillRect(0, h / 2 - 2, w, 3);
}

function drawSam(ctx, w, h) {
  ctx.fillStyle = '#3a4438';
  ctx.fillRect(4, 8, w - 8, h - 12);
  ctx.fillStyle = '#d8d2c4';
  ctx.fillRect(6, 2, 4, h - 8);
  ctx.fillRect(w - 10, 2, 4, h - 8);
  ctx.fillStyle = '#e05018';
  ctx.fillRect(6, 2, 4, 3);
  ctx.fillRect(w - 10, 2, 4, 3);
}

function drawHeli(ctx, w, h) {
  ctx.fillStyle = '#2a4a38';
  ctx.fillRect(8, 8, w - 16, h - 12);
  ctx.fillStyle = '#1a2820';
  ctx.fillRect(w / 2 - 2, 4, 4, h - 6);
  ctx.fillStyle = '#9fd4c4';
  ctx.fillRect(w / 2 - 4, 10, 8, 6);
  ctx.fillStyle = 'rgba(220, 230, 236, 0.8)';
  ctx.fillRect(2, 6, w - 4, 2);
}

function drawAa(ctx, w, h) {
  ctx.fillStyle = '#4a4030';
  ctx.fillRect(3, 6, w - 6, h - 8);
  ctx.fillStyle = '#1a1612';
  ctx.fillRect(6, 2, 3, 10);
  ctx.fillRect(w - 9, 2, 3, 10);
  ctx.fillStyle = '#f0c14a';
  ctx.fillRect(w / 2 - 2, h - 6, 4, 4);
}

function drawArmor(ctx, w, h) {
  ctx.fillStyle = '#3e5a32';
  ctx.fillRect(4, 4, w - 8, h - 6);
  ctx.fillStyle = '#2a4024';
  ctx.fillRect(8, 8, w - 16, 10);
  ctx.fillStyle = '#c8d0b8';
  ctx.fillRect(w / 2 - 2, 2, 4, 8);
  ctx.fillStyle = '#1a2018';
  ctx.fillRect(2, h / 2, 4, 6);
  ctx.fillRect(w - 6, h / 2, 4, 6);
}

function drawBossShape(ctx, w, h, accent, hull, shape) {
  ctx.fillStyle = hull;
  if (shape === 'barge') {
    ctx.fillRect(18, 16, w - 36, h - 28);
    ctx.fillRect(8, 28, w - 16, 18);
  } else if (shape === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(w / 2, 6);
    ctx.lineTo(w - 16, h / 2);
    ctx.lineTo(w / 2, h - 10);
    ctx.lineTo(16, h / 2);
    ctx.fill();
  } else if (shape === 'keep') {
    ctx.fillRect(28, 10, w - 56, h - 18);
    ctx.fillRect(16, 22, 16, h - 36);
    ctx.fillRect(w - 32, 22, 16, h - 36);
  } else {
    ctx.beginPath();
    ctx.moveTo(w / 2, 4);
    ctx.lineTo(w - 18, h - 16);
    ctx.lineTo(18, h - 16);
    ctx.fill();
  }
  ctx.fillStyle = accent;
  ctx.fillRect(w / 2 - 4, 14, 8, h - 32);
  ctx.fillStyle = '#f4ead4';
  ctx.fillRect(w / 2 - 6, 20, 12, 8);
}

function spriteOf(w, h, draw, altitude) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  return { canvas, w, h, altitude, flame: null, barrel: false };
}
