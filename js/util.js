/**
 * util.js
 *
 * Small pure helpers shared by the sim and the renderer.
 * No game rules here — if a number affects difficulty it belongs in config.js.
 */

let seq = 1;

/** Monotonic id for bullets remembering which enemies they already pierced. */
export function uid() {
  seq += 1;
  return seq;
}

export function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function rand(a, b) {
  return a + Math.random() * (b - a);
}

export function chance(p) {
  return Math.random() < p;
}

export function angleTo(x1, y1, x2, y2) {
  return Math.atan2(y2 - y1, x2 - x1);
}

export function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function circlesHit(a, b) {
  const r = a.radius + b.radius;
  return dist2(a.x, a.y, b.x, b.y) <= r * r;
}

export function formatNum(n) {
  return Math.floor(n).toLocaleString('en-US');
}

/**
 * Evenly space `count` positions across [margin, width - margin].
 * A single unit sits in the middle.
 */
export function spreadX(i, count, width, margin = 56) {
  if (count <= 1) return width / 2;
  const span = width - margin * 2;
  return margin + span * (i / (count - 1));
}

/** Mulberry32. Same seed, same terrain, so a sector looks stable across deaths. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function padRows(rows, name) {
  const width = rows[0]?.length ?? 0;
  rows.forEach((row, i) => {
    if (row.length !== width) {
      throw new Error(`${name} sprite row ${i} is ${row.length} wide, expected ${width}`);
    }
  });
  return { rows, width, height: rows.length };
}
