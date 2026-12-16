/**
 * ship.js
 *
 * The player's jet, drawn as separate parts into a high-resolution
 * offscreen canvas. The bake is several times the on-screen size
 * (and at least 2× devicePixelRatio) so panel lines and glass still
 * read after it is scaled down onto the playfield.
 *
 * Which parts are present comes from CONFIG.ship.parts. Weapon modules
 * use the same id as CONFIG.weapons, so owning a gun mounts it and
 * equipping it lights it. Bullets leave from that part's `muzzles`.
 *
 * The carbon skin, gold canopy, bolted weapons, insignia, and scorch
 * are cached on the plate. Flames, the ion trail, wingtip vortices,
 * nav lights, ailerons, the bank sheen, and the smoke trail are painted
 * every frame because they move.
 */

import { CONFIG } from './config.js';

const VIEW = () => CONFIG.ship.view;
const DISP = () => CONFIG.ship.display;

function dpr() {
  const ratio = typeof window !== 'undefined' && window.devicePixelRatio
    ? window.devicePixelRatio
    : 1;
  return Math.min(3, Math.max(1, ratio));
}

/** Bake multiplier. 1× screens still get a 3× plate; retina goes to 4×. */
function bakeScale() {
  return Math.min(4, Math.max(3, Math.round(dpr() * 2)));
}

function partById(id) {
  return CONFIG.ship.parts.find((part) => part.id === id);
}

export function loadoutFromRun(run) {
  return {
    weapon: run?.weapon || 'mg',
    owned: run?.owned ? [...run.owned] : ['mg'],
    bombs: run?.bombs || 0,
    shieldRanks: run?.shieldRanks || 0,
  };
}

function damageBand(pct) {
  if (pct == null || pct >= 0.55) return 0;
  if (pct >= 0.3) return 1;
  return 2;
}

function loadoutKey(loadout) {
  return [
    [...loadout.owned].sort().join(','),
    loadout.weapon,
    loadout.bombs,
    loadout.shieldRanks,
    loadout.damage || 0,
    bakeScale(),
  ].join('|');
}

function partOn(part, loadout) {
  if (part.always) return true;
  if (part.when === 'owned') return loadout.owned.includes(part.id);
  if (part.when === 'bombs') return true;
  if (part.when === 'shield') return loadout.shieldRanks > 0;
  return false;
}

/** Game-pixel offset from the ship center to a muzzle. */
export function muzzleOffset(id, index = 0) {
  const part = partById(id);
  const points = part?.muzzles;
  if (!points?.length) return { x: 0, y: -20 };
  const [lx, ly] = points[Math.abs(index) % points.length];
  return {
    x: lx * (DISP().w / VIEW().w),
    y: ly * (DISP().h / VIEW().h),
  };
}

function nozzleOffsets() {
  const part = partById('engines');
  return (part?.nozzles || [[-13, 36], [13, 36]]).map(([lx, ly]) => ({
    x: lx * (DISP().w / VIEW().w),
    y: ly * (DISP().h / VIEW().h),
  }));
}

/**
 * Draw helpers work in logical ship space (origin at center, y down,
 * nose toward negative y) and are scaled by S into the bake canvas.
 */
function makePen(ctx, S, ox, oy) {
  const xy = (x, y) => [ox + x * S, oy + y * S];
  return {
    S,
    xy,
    move(x, y) { const p = xy(x, y); ctx.moveTo(p[0], p[1]); },
    line(x, y) { const p = xy(x, y); ctx.lineTo(p[0], p[1]); },
    quad(cx, cy, x, y) {
      const c = xy(cx, cy);
      const p = xy(x, y);
      ctx.quadraticCurveTo(c[0], c[1], p[0], p[1]);
    },
    grad(x0, y0, x1, y1) {
      const a = xy(x0, y0);
      const b = xy(x1, y1);
      return ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
    },
  };
}

function poly(ctx, pen, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? pen.move(x, y) : pen.line(x, y)));
  ctx.closePath();
}

/** Dark carbon facet with a light rim so the shape still reads on sand. */
function paintMetal(ctx, pen, pts, x0, y0, x1, y1) {
  poly(ctx, pen, pts);
  const g = pen.grad(x0, y0, x1, y1);
  g.addColorStop(0, '#a8b4c0');
  g.addColorStop(0.22, '#44515c');
  g.addColorStop(0.58, '#1a222a');
  g.addColorStop(1, '#0b0e12');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(1, pen.S * 0.42);
  ctx.strokeStyle = '#06080a';
  ctx.stroke();
  ctx.lineWidth = Math.max(1, pen.S * 0.16);
  ctx.strokeStyle = 'rgba(226, 234, 242, 0.55)';
  ctx.stroke();
}

function glowLine(ctx, pen, x0, y0, x1, y1) {
  ctx.beginPath();
  pen.move(x0, y0);
  pen.line(x1, y1);
  ctx.strokeStyle = 'rgba(70, 210, 255, 0.32)';
  ctx.lineWidth = Math.max(1.5, pen.S * 0.72);
  ctx.stroke();
  ctx.beginPath();
  pen.move(x0, y0);
  pen.line(x1, y1);
  ctx.strokeStyle = 'rgba(214, 250, 255, 0.92)';
  ctx.lineWidth = Math.max(1, pen.S * 0.16);
  ctx.stroke();
}

function bolt(ctx, pen, x, y) {
  const p = pen.xy(x, y);
  ctx.fillStyle = '#d5dee6';
  ctx.beginPath();
  ctx.arc(p[0], p[1], Math.max(0.9, pen.S * 0.4), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1a2026';
  ctx.fillRect(p[0] - pen.S * 0.08, p[1] - pen.S * 0.24, pen.S * 0.16, pen.S * 0.48);
}

function wingPoly(sign) {
  return [
    [5 * sign, -2],
    [16 * sign, 6],
    [42 * sign, 20],
    [36 * sign, 30],
    [12 * sign, 18],
    [5 * sign, 8],
  ];
}

function canardPoly(sign) {
  return [
    [3 * sign, -32],
    [15 * sign, -26],
    [12 * sign, -18],
    [3 * sign, -22],
  ];
}

function tailPoly(sign) {
  return [
    [4 * sign, 16],
    [10 * sign, 12],
    [20 * sign, 32],
    [13 * sign, 40],
    [5 * sign, 28],
  ];
}

function drawWings(ctx, pen, kit) {
  for (const sign of [-1, 1]) {
    paintMetal(ctx, pen, wingPoly(sign), 6 * sign, -4, 24 * sign, 28);
    ctx.save();
    poly(ctx, pen, wingPoly(sign));
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 244, 220, 0.22)';
    ctx.beginPath();
    pen.move(8 * sign, 0);
    pen.line(30 * sign, 14);
    pen.line(22 * sign, 16);
    pen.line(7 * sign, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    pen.move(14 * sign, 8);
    pen.line(34 * sign, 22);
    ctx.strokeStyle = 'rgba(8, 10, 14, 0.8)';
    ctx.lineWidth = Math.max(1, pen.S * 0.28);
    ctx.stroke();
    glowLine(ctx, pen, 8 * sign, 0, 40 * sign, 19);
    ctx.beginPath();
    pen.move(10 * sign, 6);
    pen.line(28 * sign, 16);
    ctx.strokeStyle = '#ff9a1f';
    ctx.lineWidth = Math.max(1.4, pen.S * 0.55);
    ctx.stroke();
    const roundel = pen.xy(24 * sign, 16);
    ctx.fillStyle = '#14181c';
    ctx.beginPath();
    ctx.arc(roundel[0], roundel[1], pen.S * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff9a1f';
    ctx.beginPath();
    ctx.arc(roundel[0], roundel[1], pen.S * 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#101418';
    ctx.beginPath();
    ctx.arc(roundel[0], roundel[1], pen.S * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const sign of [-1, 1]) {
    paintMetal(ctx, pen, canardPoly(sign), 3 * sign, -32, 12 * sign, -18);
    glowLine(ctx, pen, 4 * sign, -30, 13 * sign, -24);
  }
  for (const sign of [-1, 1]) {
    paintMetal(ctx, pen, tailPoly(sign), 6 * sign, 12, 16 * sign, 38);
    ctx.beginPath();
    pen.move(8 * sign, 18);
    pen.line(16 * sign, 34);
    ctx.strokeStyle = '#ff9a1f';
    ctx.lineWidth = Math.max(1.2, pen.S * 0.4);
    ctx.stroke();
  }
  void kit;
}

function drawEngines(ctx, pen) {
  for (const sign of [-1, 1]) {
    const x = 10 * sign;
    paintMetal(ctx, pen, [
      [x - 5.2, 12],
      [x - 4.6, 36],
      [x + 4.6, 36],
      [x + 5.2, 12],
    ], x - 5, 10, x + 5, 38);
    const intake = pen.xy(x, 14);
    ctx.fillStyle = '#07090c';
    ctx.beginPath();
    ctx.ellipse(intake[0], intake[1], 2.6 * pen.S, 1.5 * pen.S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 180, 80, 0.7)';
    ctx.lineWidth = Math.max(1, pen.S * 0.16);
    ctx.stroke();
    const [nx, ny] = pen.xy(x, 40);
    const throat = ctx.createRadialGradient(nx, ny, pen.S * 0.2, nx, ny, pen.S * 3.4);
    throat.addColorStop(0, '#f4fbff');
    throat.addColorStop(0.45, '#3aa0ff');
    throat.addColorStop(1, '#07090c');
    ctx.fillStyle = throat;
    ctx.beginPath();
    ctx.ellipse(nx, ny, 3.3 * pen.S, 2.2 * pen.S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d5dee6';
    ctx.lineWidth = Math.max(1, pen.S * 0.26);
    ctx.stroke();
    glowLine(ctx, pen, x - 3.2 * sign, 20, x - 2.6 * sign, 34);
  }
}

function fuselagePoly() {
  return [
    [0, -54],
    [3.4, -42],
    [6.4, -18],
    [7.4, 6],
    [6.2, 26],
    [3.4, 40],
    [0, 46],
    [-3.4, 40],
    [-6.2, 26],
    [-7.4, 6],
    [-6.4, -18],
    [-3.4, -42],
  ];
}

function drawFuselage(ctx, pen) {
  paintMetal(ctx, pen, fuselagePoly(), -8, -50, 8, 40);
  ctx.save();
  poly(ctx, pen, fuselagePoly());
  ctx.clip();
  const spec = pen.grad(-6, -50, 1, -8);
  spec.addColorStop(0, 'rgba(255,255,255,0.55)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = spec;
  ctx.beginPath();
  pen.move(-2.2, -50);
  pen.line(0.4, -48);
  pen.line(0.2, -12);
  pen.line(-2.4, -16);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(8, 10, 12, 0.45)';
  ctx.lineWidth = Math.max(1, pen.S * 0.12);
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    pen.move(-6, -20 + i * 10);
    pen.line(6, -28 + i * 10);
    ctx.stroke();
  }
  ctx.restore();

  const stripe = pen.xy(0, -6);
  ctx.fillStyle = '#ff9a1f';
  ctx.fillRect(stripe[0] - pen.S * 1.15, stripe[1], pen.S * 2.3, pen.S * 22);
  ctx.fillStyle = '#1a1004';
  ctx.fillRect(stripe[0] - pen.S * 0.28, stripe[1], pen.S * 0.56, pen.S * 22);

  glowLine(ctx, pen, 0, -36, 0, -10);
  glowLine(ctx, pen, -5.2, 2, 5.2, 2);
  glowLine(ctx, pen, -4.4, 18, 4.4, 18);

  ctx.font = `700 ${Math.max(8, pen.S * 2.5)}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const num = pen.xy(0, 28);
  ctx.lineWidth = Math.max(2, pen.S * 0.4);
  ctx.strokeStyle = '#140e06';
  ctx.strokeText('07', num[0], num[1]);
  ctx.fillStyle = '#ffb03a';
  ctx.fillText('07', num[0], num[1]);

  ctx.strokeStyle = '#9aa4ae';
  ctx.lineWidth = Math.max(1, pen.S * 0.18);
  ctx.beginPath();
  pen.move(0.6, -8);
  pen.line(2.8, -20);
  ctx.stroke();
  const tip = pen.xy(2.8, -20);
  ctx.fillStyle = '#ff4a4a';
  ctx.beginPath();
  ctx.arc(tip[0], tip[1], pen.S * 0.48, 0, Math.PI * 2);
  ctx.fill();

  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const v = pen.xy(4.6 * side, 8 + i * 3.4);
      ctx.fillStyle = '#07090c';
      const w = pen.S * 1.5;
      ctx.fillRect(Math.min(v[0], v[0] + w * side), v[1], w, pen.S * 0.42);
    }
    bolt(ctx, pen, 5.4 * side, -6);
    bolt(ctx, pen, 4.8 * side, 22);
  }
}

function canopyPoly() {
  return [
    [0, -42],
    [4.8, -34],
    [4.4, -22],
    [0, -15],
    [-4.4, -22],
    [-4.8, -34],
  ];
}

function drawCockpit(ctx, pen) {
  poly(ctx, pen, canopyPoly());
  ctx.fillStyle = '#1a1208';
  ctx.fill();
  ctx.save();
  ctx.clip();
  const seat = pen.xy(0, -26);
  ctx.fillStyle = '#120e0a';
  ctx.beginPath();
  ctx.ellipse(seat[0], seat[1] + pen.S * 2.2, pen.S * 2.2, pen.S * 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#070604';
  ctx.beginPath();
  ctx.ellipse(seat[0], seat[1] - pen.S * 1.2, pen.S * 1.25, pen.S * 1.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  poly(ctx, pen, canopyPoly());
  const g = pen.grad(-4, -42, 4, -16);
  g.addColorStop(0, 'rgba(255, 236, 190, 0.2)');
  g.addColorStop(0.35, 'rgba(255, 186, 70, 0.62)');
  g.addColorStop(0.72, 'rgba(120, 70, 18, 0.72)');
  g.addColorStop(1, 'rgba(40, 22, 8, 0.55)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(1, pen.S * 0.36);
  ctx.strokeStyle = '#1a1006';
  ctx.stroke();
  ctx.beginPath();
  pen.move(-3.2, -39);
  pen.quad(-0.4, -34, 1.8, -30);
  pen.quad(2.4, -27, 0.6, -23);
  ctx.strokeStyle = 'rgba(255, 250, 230, 0.9)';
  ctx.lineWidth = Math.max(1, pen.S * 0.32);
  ctx.stroke();
  ctx.beginPath();
  pen.move(2.2, -36);
  pen.line(3.6, -22);
  ctx.strokeStyle = 'rgba(150, 255, 236, 0.55)';
  ctx.lineWidth = Math.max(1, pen.S * 0.2);
  ctx.stroke();
}

function drawMg(ctx, pen, kit) {
  for (const sign of [-1, 1]) {
    const x = 16 * sign;
    paintMetal(ctx, pen, [
      [x - 2.8, 7],
      [x - 2.2, -1],
      [x + 2.2, -1],
      [x + 2.8, 7],
    ], x - 3, -2, x + 3, 8);
    bolt(ctx, pen, x - 1.4, 2);
    bolt(ctx, pen, x + 1.4, 5);
    paintMetal(ctx, pen, [
      [x - 0.75, 1],
      [x - 0.5, -12],
      [x + 0.5, -12],
      [x + 0.75, 1],
    ], x - 1, -12, x + 1, 2);
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      pen.move(x - 0.7, -8 + i * 2.2);
      pen.line(x + 0.7, -8 + i * 2.2);
      ctx.strokeStyle = 'rgba(8, 10, 12, 0.7)';
      ctx.lineWidth = Math.max(1, pen.S * 0.12);
      ctx.stroke();
    }
    const tip = pen.xy(x, -12);
    ctx.fillStyle = '#050608';
    ctx.beginPath();
    ctx.arc(tip[0], tip[1], pen.S * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = kit.lit ? '#ffb03a' : '#9aa6b0';
    ctx.lineWidth = Math.max(1, pen.S * 0.2);
    ctx.stroke();
  }
}

function drawTwin(ctx, pen, kit) {
  for (const sign of [-1, 1]) {
    const x = 38 * sign;
    ctx.strokeStyle = '#c5d0da';
    ctx.lineWidth = Math.max(1.6, pen.S * 0.45);
    ctx.beginPath();
    pen.move(x - 8 * sign, 22);
    pen.line(x, 18);
    ctx.stroke();
    bolt(ctx, pen, x - 7 * sign, 22);
    bolt(ctx, pen, x - 1.4 * sign, 19);
    paintMetal(ctx, pen, [
      [x - 3.2, 16],
      [x - 2.4, 30],
      [x + 2.4, 30],
      [x + 3.2, 16],
    ], x - 3, 14, x + 3, 30);
    const core = pen.xy(x, 16);
    const glow = ctx.createRadialGradient(core[0], core[1], 0, core[0], core[1], pen.S * 3);
    glow.addColorStop(0, kit.lit ? '#f4fffc' : '#d5eeea');
    glow.addColorStop(0.45, kit.lit ? '#2ad7c4' : '#3d6e6a');
    glow.addColorStop(1, 'rgba(10, 30, 28, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(core[0], core[1], pen.S * 1.5, pen.S * 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#061416';
    ctx.fillRect(core[0] - pen.S * 2.2, core[1] - pen.S * 0.45, pen.S * 4.4, pen.S * 1.3);
    glowLine(ctx, pen, x, 18, x, 28);
  }
}

function drawOneMissile(ctx, pen, x, y, lit) {
  poly(ctx, pen, [
    [x, y - 4.6],
    [x + 1.25, y - 1.8],
    [x + 1.25, y + 2.2],
    [x + 2.3, y + 3.6],
    [x, y + 2.2],
    [x - 2.3, y + 3.6],
    [x - 1.25, y + 2.2],
    [x - 1.25, y - 1.8],
  ]);
  const body = pen.grad(x - 1, y - 4, x + 1, y + 3);
  body.addColorStop(0, '#fff6e6');
  body.addColorStop(0.45, lit ? '#ffb15a' : '#d9d0c4');
  body.addColorStop(1, '#4a4036');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.lineWidth = Math.max(1, pen.S * 0.28);
  ctx.strokeStyle = '#14110e';
  ctx.stroke();
  const eye = pen.xy(x, y - 2.8);
  ctx.fillStyle = lit ? '#ffe08a' : '#6a5848';
  ctx.beginPath();
  ctx.arc(eye[0], eye[1], pen.S * 0.55, 0, Math.PI * 2);
  ctx.fill();
  if (lit) {
    ctx.fillStyle = 'rgba(255, 180, 60, 0.45)';
    ctx.beginPath();
    ctx.arc(eye[0], eye[1], pen.S * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMissile(ctx, pen, kit) {
  for (const sign of [-1, 1]) {
    const x = 22 * sign;
    paintMetal(ctx, pen, [
      [x - 3.4, 10],
      [x - 3.4, 24],
      [x + 3.4, 24],
      [x + 3.4, 10],
    ], x - 3, 8, x + 3, 24);
    bolt(ctx, pen, x - 2.2, 12);
    bolt(ctx, pen, x + 2.2, 21);
    drawOneMissile(ctx, pen, x - 1.5, 14, kit.lit);
    drawOneMissile(ctx, pen, x + 1.5, 19, kit.lit);
  }
}

function drawPlasma(ctx, pen, kit) {
  paintMetal(ctx, pen, [
    [-3.6, -44],
    [-2.2, -54],
    [2.2, -54],
    [3.6, -44],
  ], -3, -54, 3, -42);
  bolt(ctx, pen, -2.4, -45);
  bolt(ctx, pen, 2.4, -45);
  bolt(ctx, pen, 0, -43.2);
  const core = pen.xy(0, -50);
  const glow = ctx.createRadialGradient(core[0], core[1], pen.S * 0.2, core[0], core[1], pen.S * 5.5);
  glow.addColorStop(0, kit.lit ? '#ffffff' : '#efe4ff');
  glow.addColorStop(0.3, kit.lit ? '#d7a6ff' : '#8a6cb0');
  glow.addColorStop(1, 'rgba(40, 16, 70, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(core[0], core[1], pen.S * 1.5, pen.S * 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = kit.lit ? '#f0d8ff' : '#6a5880';
  ctx.lineWidth = Math.max(1, pen.S * 0.2);
  ctx.stroke();
}

function drawBombs(ctx, pen, kit) {
  for (const sign of [-1, 1]) {
    const x = 28 * sign;
    paintMetal(ctx, pen, [
      [x - 1.2, 22],
      [x - 1.2, 38],
      [x + 1.2, 38],
      [x + 1.2, 22],
    ], x - 1, 20, x + 1, 38);
    bolt(ctx, pen, x, 23);
    bolt(ctx, pen, x, 36);
  }
  const count = Math.min(kit.bombs, 6);
  for (let i = 0; i < count; i += 1) {
    const sign = i % 2 === 0 ? -1 : 1;
    const slot = (i / 2) | 0;
    const x = 28 * sign;
    const y = 26 + slot * 5.4;
    poly(ctx, pen, [
      [x, y - 2.6],
      [x + 1.6, y - 0.8],
      [x + 1.6, y + 1.5],
      [x + 2.4, y + 2.8],
      [x, y + 1.5],
      [x - 2.4, y + 2.8],
      [x - 1.6, y + 1.5],
      [x - 1.6, y - 0.8],
    ]);
    ctx.fillStyle = '#5c6848';
    ctx.fill();
    ctx.strokeStyle = '#1c2216';
    ctx.lineWidth = Math.max(1, pen.S * 0.22);
    ctx.stroke();
    const band = pen.xy(x, y + 0.2);
    ctx.fillStyle = '#ff9a1f';
    ctx.fillRect(band[0] - pen.S * 1.45, band[1], pen.S * 2.9, pen.S * 0.55);
  }
}

function drawShield(ctx, pen, kit) {
  const nodes = [
    [-8, -24], [8, -24],
    [-28, 12], [28, 12],
  ];
  if (kit.shieldRanks > 1) nodes.push([0, -36], [-16, 28], [16, 28]);
  const alpha = 0.4 + kit.shieldRanks * 0.16;
  ctx.strokeStyle = `rgba(126, 224, 214, ${alpha})`;
  ctx.lineWidth = Math.max(1, pen.S * 0.28);
  ctx.beginPath();
  pen.move(-8, -24);
  pen.line(-28, 12);
  pen.move(8, -24);
  pen.line(28, 12);
  if (kit.shieldRanks > 1) {
    pen.move(0, -36);
    pen.line(0, -18);
    pen.move(-8, -24);
    pen.line(-16, 28);
    pen.move(8, -24);
    pen.line(16, 28);
  }
  ctx.stroke();
  for (const [x, y] of nodes) {
    const p = pen.xy(x, y);
    ctx.fillStyle = '#10201e';
    ctx.beginPath();
    ctx.arc(p[0], p[1], pen.S * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(186, 255, 244, ${alpha})`;
    ctx.lineWidth = Math.max(1, pen.S * 0.22);
    ctx.stroke();
    bolt(ctx, pen, x, y);
  }
  if (kit.shieldRanks > 2) {
    const p = pen.xy(0, -28);
    ctx.fillStyle = 'rgba(186, 255, 244, 0.9)';
    ctx.beginPath();
    ctx.arc(p[0], p[1], pen.S * 1.15, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWear(ctx, pen, level) {
  if (!level) return;
  const spots = [
    [-16, 10, 3.2, 1.4],
    [20, 16, 2.4, 1.1],
    [5, 22, 2.8, 1.3],
    [-6, -4, 1.8, 1],
    [14, -2, 2.2, 1],
    [-22, 20, 2.6, 1.2],
    [8, 30, 3, 1.2],
    [-4, 14, 1.6, 0.8],
    [28, 8, 2, 1],
  ];
  const count = level === 1 ? 4 : spots.length;
  for (let i = 0; i < count; i += 1) {
    const [x, y, rx, ry] = spots[i];
    const p = pen.xy(x, y);
    ctx.fillStyle = i % 2 ? 'rgba(12, 8, 6, 0.9)' : 'rgba(62, 32, 14, 0.82)';
    ctx.beginPath();
    ctx.ellipse(p[0], p[1], rx * pen.S * 1.35, ry * pen.S * 1.45, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(8, 6, 4, 0.75)';
    ctx.beginPath();
    ctx.ellipse(p[0], p[1], rx * pen.S * 0.45, ry * pen.S * 0.4, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20, 14, 10, 0.65)';
  ctx.lineWidth = Math.max(1, pen.S * 0.35);
  ctx.beginPath();
  pen.move(4, -8);
  pen.quad(9, 6, 7, 26);
  if (level > 1) {
    pen.move(-14, 6);
    pen.line(-8, 24);
  }
  ctx.stroke();
}

/** Draw functions keyed by CONFIG.ship.parts[].id. */
export const SHIP_DRAW = {
  wings: drawWings,
  engines: (ctx, pen) => drawEngines(ctx, pen),
  fuselage: (ctx, pen) => drawFuselage(ctx, pen),
  cockpit: (ctx, pen) => drawCockpit(ctx, pen),
  mg: drawMg,
  twin: drawTwin,
  missile: drawMissile,
  plasma: drawPlasma,
  bombs: drawBombs,
  shield: drawShield,
};

const cache = new Map();

function bake(loadout) {
  const key = loadoutKey(loadout);
  const hit = cache.get(key);
  if (hit) return hit;
  const S = bakeScale();
  const view = VIEW();
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(view.w * S);
  canvas.height = Math.ceil(view.h * S);
  const ctx = canvas.getContext('2d');
  const pen = makePen(ctx, S, canvas.width / 2, canvas.height / 2);
  const parts = [...CONFIG.ship.parts].sort((a, b) => a.order - b.order);
  for (const part of parts) {
    if (!partOn(part, loadout)) continue;
    const draw = SHIP_DRAW[part.id];
    if (!draw) continue;
    draw(ctx, pen, {
      lit: loadout.weapon === part.id,
      bombs: loadout.bombs,
      shieldRanks: loadout.shieldRanks,
    });
  }
  drawWear(ctx, pen, loadout.damage || 0);
  cache.set(key, canvas);
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  return canvas;
}

function drawAfterburners(ctx, time) {
  const nozzles = nozzleOffsets();
  nozzles.forEach((nozzle, i) => {
    const flick = 0.55 + 0.45 * Math.sin(time * 48 + i * 1.7);
    const len = 12 + flick * 16;
    ctx.fillStyle = `rgba(255, 140, 40, ${0.16 + flick * 0.1})`;
    ctx.beginPath();
    ctx.ellipse(nozzle.x, nozzle.y + len * 0.42, 6.5 + flick * 2, len * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const grad = ctx.createLinearGradient(nozzle.x, nozzle.y, nozzle.x, nozzle.y + len);
    grad.addColorStop(0, '#f7fbff');
    grad.addColorStop(0.16, '#8fd4ff');
    grad.addColorStop(0.42, '#ff9a1f');
    grad.addColorStop(1, 'rgba(120, 30, 8, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(nozzle.x - 3.6, nozzle.y);
    ctx.lineTo(nozzle.x + 3.6, nozzle.y);
    ctx.lineTo(nozzle.x + 1.1, nozzle.y + len);
    ctx.lineTo(nozzle.x - 1.1, nozzle.y + len);
    ctx.fill();
    const core = ctx.createLinearGradient(nozzle.x, nozzle.y, nozzle.x, nozzle.y + len * 0.55);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.45, '#d7f3ff');
    core.addColorStop(1, 'rgba(120, 190, 255, 0)');
    ctx.fillStyle = core;
    ctx.fillRect(nozzle.x - 1.15, nozzle.y, 2.3, 5 + flick * 4);
    ctx.strokeStyle = `rgba(210, 244, 255, ${0.35 + flick * 0.2})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let s = 0; s < 7; s += 1) {
      const yy = nozzle.y + 2 + s * (len / 7);
      const xx = nozzle.x + Math.sin(time * 30 + s * 1.3 + i) * (0.8 + s * 0.4);
      if (s === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
  });
  const y0 = nozzles[0] ? nozzles[0].y : 26;
  for (let i = 0; i < 5; i += 1) {
    const phase = (time * 16 + i * 0.85) % 5;
    const alpha = 0.55 * (1 - phase / 5);
    ctx.fillStyle = `rgba(220, 246, 255, ${alpha})`;
    ctx.fillRect(-0.7, y0 + 4 + phase * 3.1, 1.4, 2.1);
  }
}

function paintSurface(ctx, pts, sx, sy) {
  const map = (x, y) => [x * sx, y * sy];
  ctx.beginPath();
  pts.forEach((pt, i) => {
    const p = map(pt[0], pt[1]);
    if (i === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  });
  ctx.closePath();
  const g = ctx.createLinearGradient(pts[0][0] * sx, pts[0][1] * sy, pts[2][0] * sx, pts[2][1] * sy);
  g.addColorStop(0, '#6a7682');
  g.addColorStop(1, '#12181e');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#12181e';
  ctx.lineWidth = 0.7;
  ctx.stroke();
}

function drawControlSurfaces(ctx, bank) {
  const t = Math.max(-1, Math.min(1, (bank || 0) / (CONFIG.player.maxBank || 0.28)));
  const sx = DISP().w / VIEW().w;
  const sy = DISP().h / VIEW().h;
  for (const sign of [-1, 1]) {
    const flap = 2.6;
    paintSurface(ctx, [
      [8 * sign, 12 + flap],
      [18 * sign, 15 + flap * 0.45],
      [16 * sign, 22],
      [7 * sign, 18],
    ], sx, sy);
    const deflect = -sign * t * 7;
    paintSurface(ctx, [
      [20 * sign, 16 + deflect],
      [36 * sign, 22 + deflect * 0.35],
      [34 * sign, 30],
      [18 * sign, 24],
    ], sx, sy);
  }
}

function drawNavLights(ctx, time) {
  const blink = 0.25 + 0.75 * Math.max(0, Math.sin(time * 6));
  const sx = DISP().w / VIEW().w;
  const sy = DISP().h / VIEW().h;
  const lights = [[-36, 28, '#ff4a4a'], [36, 28, '#3dff7a']];
  for (const [lx, ly, color] of lights) {
    ctx.fillStyle = color;
    ctx.globalAlpha = blink;
    ctx.beginPath();
    ctx.arc(lx * sx, ly * sy, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = blink * 0.35;
    ctx.beginPath();
    ctx.arc(lx * sx, ly * sy, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const strobe = Math.sin(time * 9) > 0.55 ? 1 : 0.15;
  ctx.fillStyle = '#f4fbff';
  ctx.globalAlpha = strobe;
  ctx.beginPath();
  ctx.arc(0, 42 * sy, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawVortices(ctx, time) {
  const sx = DISP().w / VIEW().w;
  const sy = DISP().h / VIEW().h;
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = time * 10 + i * 0.75;
      const px = 38 * sign * sx + Math.cos(a) * (1 + i * 0.45) * sign;
      const py = 27 * sy + i * 1.5 + Math.sin(a) * 0.5;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = `rgba(190, 230, 255, ${0.16 + 0.12 * Math.sin(time * 14 + sign)})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawBankSheen(ctx, bank) {
  const t = (bank || 0) / (CONFIG.player.maxBank || 0.28);
  if (Math.abs(t) < 0.08) return;
  const shift = -t * 8;
  ctx.save();
  ctx.globalAlpha = 0.28 * Math.abs(t);
  const g = ctx.createLinearGradient(shift - 7, -24, shift + 7, 18);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255, 236, 200, 0.95)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(shift - 3.5, -26, 7, 44);
  ctx.restore();
}

const smoke = [];

function drawSmokeTrail(ctx, x, y, time) {
  if (!smoke.length || time < smoke[smoke.length - 1].born || time - smoke[smoke.length - 1].born > 0.04) {
    if (smoke.length && time < smoke[smoke.length - 1].born) smoke.length = 0;
    smoke.push({ x: x + Math.sin(time * 17) * 1.5, y, born: time });
    if (smoke.length > 18) smoke.shift();
  }
  for (const puff of smoke) {
    const age = time - puff.born;
    if (age < 0 || age > 0.75) continue;
    const fade = 1 - age / 0.75;
    ctx.fillStyle = `rgba(70, 62, 54, ${fade * 0.4})`;
    ctx.beginPath();
    ctx.arc(puff.x, puff.y + age * 42, 2.5 + age * 9, 0, Math.PI * 2);
    ctx.fill();
  }
  while (smoke.length && time - smoke[0].born > 0.8) smoke.shift();
}

function drawMuzzleFlash(ctx, loadout) {
  const part = partById(loadout.weapon);
  if (!part?.muzzles) return;
  const color = {
    mg: 'rgba(255, 228, 160, 0.95)',
    twin: 'rgba(170, 255, 240, 0.95)',
    missile: 'rgba(255, 170, 70, 0.92)',
    plasma: 'rgba(226, 186, 255, 0.95)',
  }[loadout.weapon] || 'rgba(255, 244, 210, 0.95)';
  for (let i = 0; i < part.muzzles.length; i += 1) {
    const m = muzzleOffset(loadout.weapon, i);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(m.x, m.y - 8);
    ctx.lineTo(m.x + 2.1, m.y - 1);
    ctx.lineTo(m.x - 2.1, m.y - 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fillRect(m.x - 0.55, m.y - 7, 1.1, 5);
  }
}

function drawShieldPulse(ctx, loadout, time) {
  if (!loadout.shieldRanks) return;
  const pulse = 0.18 + loadout.shieldRanks * 0.07 + Math.sin(time * 5) * 0.05;
  ctx.strokeStyle = `rgba(126, 224, 214, ${pulse})`;
  ctx.lineWidth = 1.5 + loadout.shieldRanks * 0.4;
  ctx.beginPath();
  ctx.ellipse(0, -2, DISP().w * 0.46, DISP().h * 0.42, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * Draw the jet in the current transform. `scale` is 1 on the playfield
 * and larger for the hangar plate. Smoothing is turned on for this blit
 * only; the rest of the frame stays crisp and pixelated.
 */
export function drawPlayerShip(ctx, loadout, pose) {
  const plate = bake({ ...loadout, damage: damageBand(pose.shieldPct) });
  const scale = pose.scale || 1;
  const w = DISP().w * scale;
  const h = DISP().h * scale;
  ctx.save();
  ctx.rotate(pose.bank || 0);
  if (pose.ghost) ctx.globalAlpha = 0.42;
  if (pose.flash) ctx.filter = 'brightness(2.6)';
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(plate, -w / 2, -h / 2, w, h);
  ctx.imageSmoothingEnabled = prev;
  ctx.filter = 'none';
  ctx.scale(scale, scale);
  drawControlSurfaces(ctx, pose.bank || 0);
  drawBankSheen(ctx, pose.bank || 0);
  drawNavLights(ctx, pose.time || 0);
  drawVortices(ctx, pose.time || 0);
  drawAfterburners(ctx, pose.time || 0);
  drawShieldPulse(ctx, loadout, pose.time || 0);
  if (pose.muzzle > 0) drawMuzzleFlash(ctx, loadout);
  ctx.restore();
}

/** World-space jet: ground shadow, then the banked ship. */
export function drawPlayerWorld(ctx, x, y, run, pose) {
  const loadout = loadoutFromRun(run);
  const bank = pose.bank || 0;
  const low = (pose.shieldPct ?? 1) < 0.3;
  if (low) drawSmokeTrail(ctx, x, y + 20, pose.time || 0);
  ctx.save();
  ctx.filter = 'blur(5px)';
  ctx.fillStyle = 'rgba(12, 10, 8, 0.4)';
  ctx.beginPath();
  ctx.ellipse(x + bank * 16, y + 30, 20, 8, bank * 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(16, 12, 8, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x + bank * 16, y + 28, 14, 5, bank * 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  drawPlayerShip(ctx, loadout, pose);
  ctx.restore();
}

/** Large hangar plate, rendered at device pixel ratio. */
export function paintShipPreview(canvas, run) {
  const ratio = dpr();
  const cssW = canvas.clientWidth || 220;
  const cssH = canvas.clientHeight || 270;
  const bw = Math.round(cssW * ratio);
  const bh = Math.round(cssH * ratio);
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const g = ctx.createRadialGradient(cssW / 2, cssH * 0.42, 16, cssW / 2, cssH * 0.48, cssW * 0.75);
  g.addColorStop(0, '#3a3226');
  g.addColorStop(0.55, '#1a1612');
  g.addColorStop(1, '#0c0b09');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.strokeStyle = 'rgba(240, 162, 2, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(8, 8, cssW - 16, cssH - 16);
  ctx.save();
  ctx.filter = 'blur(6px)';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.ellipse(cssW / 2, cssH * 0.8, 58, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const loadout = loadoutFromRun(run);
  const t = performance.now() / 1000;
  ctx.save();
  ctx.translate(cssW / 2, cssH * 0.46);
  drawPlayerShip(ctx, loadout, {
    scale: 2.2,
    time: t,
    bank: Math.sin(t * 0.6) * 0.14,
    muzzle: 0,
  });
  ctx.restore();
}

/** Tiny life pip. Uses the cached plate, so it stays in step with the loadout. */
export function drawPlayerIcon(ctx, x, y, run, w, h) {
  const plate = bake(loadoutFromRun(run));
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(plate, x, y, w, h);
  ctx.imageSmoothingEnabled = prev;
}

/** Even larger plate for close-up screenshots. Same painter as the hangar. */
export function paintJetPlate(canvas, run) {
  const ratio = Math.max(2, dpr());
  canvas.width = Math.round(420 * ratio);
  canvas.height = Math.round(540 * ratio);
  canvas.style.width = '420px';
  canvas.style.height = '540px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = '#1a140e';
  ctx.fillRect(0, 0, 420, 540);
  ctx.save();
  ctx.filter = 'blur(10px)';
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.ellipse(222, 438, 78, 18, 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(210, 250);
  drawPlayerShip(ctx, loadoutFromRun(run), {
    scale: 3.4,
    time: 1.2,
    bank: 0.18,
    muzzle: run?.muzzle || 0,
    shieldPct: run?.shieldPct,
  });
  ctx.restore();
}
