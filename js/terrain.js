/**
 * terrain.js
 *
 * The ground is an infinite strip of pre-rendered chunks, not a tiled
 * texture. Chunk k covers `chunkHeight` pixels of travel. Distance 0 sits
 * at the bottom of the screen when a sector starts; flying increases
 * `scroll`, chunks slide down, and new chunks are built before they enter
 * from the top.
 *
 * The same pure functions paint a chunk and place the destructible props
 * on it (pumps, fuel tanks, parked cars and trucks), so a turret wave can
 * ask for "the base" and land on a building that is actually there.
 *
 * Scorches are stamped into the chunk canvas, so they scroll for free and
 * cost nothing on later frames. See CONFIG.terrain and each level's `map`.
 */

import { CONFIG } from './config.js';
import { clamp, mulberry32 } from './util.js';

export const BIOMES = [
  'desert', 'coast',
  'tundra', 'ice', 'jungle', 'volcano', 'canyon', 'alpine',
  'farm', 'industrial', 'night', 'swamp', 'archipelago', 'rig',
  'salt', 'airbase', 'rail', 'dam', 'cloud', 'fortress',
];
export const ANCHORS = ['road', 'base', 'shore'];

const KINDS = {
  desert: ['fuel', 'lot', 'town', 'airfield', 'fuel', 'lot'],
  coast: ['fuel', 'lot', 'pier', 'town', 'fuel', 'lot'],
};

/**
 * Visual identity for every biome after the original two. Desert and
 * coast keep their hand-tuned pixel loops. `water` reuses the shore
 * and bridge. `ribbon` is a wadi, river, or lava line.
 */
const LOOK = {
  tundra: { ground: [214, 222, 228], vary: [18, 14, 12], dark: [150, 166, 178], veg: 'snow', road: ['#7a848c', '#c5ced4', '#f4f7f8'], kinds: ['fuel', 'village', 'lot', 'fuel'], ribbon: [130, 158, 176] },
  ice: { water: true, waterC: [176, 214, 226], deep: [46, 96, 124], beach: [232, 240, 244], land: [206, 220, 228], veg: 'none', road: ['#6e8c9c', '#d4e6ee', '#ffffff'], kinds: ['floe', 'rig', 'pier', 'fuel'] },
  jungle: { ground: [26, 82, 38], vary: [16, 28, 10], dark: [12, 46, 20], veg: 'jungle', road: ['#3a3428', '#6a5840', '#e0c898'], kinds: ['village', 'fuel', 'town', 'lot'], ribbon: [18, 96, 118] },
  volcano: { ground: [52, 36, 32], vary: [22, 10, 8], dark: [24, 14, 12], veg: 'none', road: ['#2a221e', '#4a3c36', '#e07030'], kinds: ['vent', 'factory', 'fuel', 'lot'], ribbon: [190, 64, 18], lava: true },
  canyon: { ground: [158, 82, 48], vary: [28, 14, 8], dark: [96, 44, 28], veg: 'scrub', road: ['#5a4030', '#8a6848', '#f0d8a0'], kinds: ['fuel', 'town', 'lot', 'fuel'], ribbon: [78, 36, 24] },
  alpine: { ground: [118, 132, 112], vary: [18, 16, 12], dark: [64, 76, 70], veg: 'pine', road: ['#4a463e', '#7a7268', '#f0e6c8'], kinds: ['village', 'fuel', 'lot', 'village'], ribbon: [186, 206, 214] },
  farm: { ground: [154, 142, 64], vary: [22, 26, 10], dark: [86, 108, 40], veg: 'crop', road: ['#5a5044', '#8a7a64', '#f4ead0'], kinds: ['village', 'fuel', 'lot', 'village'] },
  industrial: { ground: [92, 94, 98], vary: [14, 12, 12], dark: [48, 50, 54], veg: 'none', road: ['#2c3034', '#5a6068', '#f0d060'], kinds: ['factory', 'fuel', 'lot', 'factory'] },
  night: { ground: [16, 18, 32], vary: [8, 8, 16], dark: [8, 10, 20], veg: 'none', road: ['#12141c', '#2a3144', '#f0c14a'], kinds: ['nightblock', 'fuel', 'lot', 'nightblock'], night: true },
  swamp: { ground: [46, 64, 36], vary: [12, 16, 8], dark: [22, 36, 24], veg: 'reeds', road: ['#3a3428', '#6a5a40', '#d8c898'], kinds: ['village', 'fuel', 'town', 'lot'], ribbon: [18, 46, 40] },
  archipelago: { water: true, waterC: [22, 104, 132], deep: [8, 42, 72], beach: [214, 196, 148], land: [64, 122, 62], veg: 'jungle', road: ['#3a4038', '#6a7468', '#f0e6c0'], kinds: ['pier', 'village', 'fuel', 'rig'] },
  rig: { water: true, waterC: [16, 52, 66], deep: [6, 26, 36], beach: [42, 50, 48], land: [30, 38, 36], veg: 'none', road: ['#2a3030', '#4a5454', '#f0c14a'], kinds: ['rig', 'fuel', 'pier', 'rig'] },
  salt: { ground: [228, 226, 214], vary: [10, 10, 12], dark: [186, 184, 172], veg: 'none', road: ['#8a8680', '#d8d4c8', '#ffffff'], kinds: ['fuel', 'lot', 'town', 'fuel'], salt: true },
  airbase: { ground: [96, 104, 80], vary: [12, 12, 10], dark: [58, 64, 48], veg: 'none', road: ['#3a3e36', '#6a7064', '#f4f0e0'], kinds: ['hangar', 'fuel', 'airfield', 'lot'] },
  rail: { ground: [80, 74, 68], vary: [12, 10, 8], dark: [46, 42, 38], veg: 'none', road: ['#2a2622', '#5a5248', '#e8dcc0'], kinds: ['yard', 'fuel', 'factory', 'lot'], rail: true },
  dam: { ground: [64, 112, 92], vary: [14, 18, 12], dark: [28, 68, 78], veg: 'scrub', road: ['#4a5048', '#7a8478', '#f0e8d0'], kinds: ['dam', 'village', 'fuel', 'lot'], ribbon: [36, 108, 140] },
  cloud: { ground: [188, 208, 222], vary: [14, 12, 12], dark: [148, 174, 196], veg: 'none', road: ['#8aa0b0', '#d8e6f0', '#ffffff'], kinds: ['fuel', 'airfield', 'lot', 'fuel'] },
  fortress: { ground: [56, 52, 48], vary: [10, 8, 8], dark: [26, 24, 22], veg: 'none', road: ['#1c1a18', '#4a4640', '#c44838'], kinds: ['fort', 'fuel', 'factory', 'fort'] },
};

const BASE_KINDS = ['town', 'airfield', 'pier', 'lot', 'fuel', 'village', 'factory', 'nightblock', 'rig', 'dam', 'yard', 'fort', 'hangar'];

function h32(a, b) {
  let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function knot(seed, i, bias, wobble) {
  const center = bias * CONFIG.width;
  const j = (h32(seed, i * 17 + 3) - 0.5) * 2 * wobble;
  return clamp(center + j, 40, CONFIG.width - 40);
}

function curveX(seed, d, span, bias, wobble) {
  const i = d / span;
  const i0 = Math.floor(i);
  const s = smooth(i - i0);
  const a = knot(seed, i0, bias, wobble);
  const b = knot(seed, i0 + 1, bias, wobble);
  return a + (b - a) * s;
}

/** Shore with no inlet, so the coast road can stay put while a bay cuts across it. */
function shoreBase(spec, d) {
  const shore = spec.shore;
  return curveX(spec.seed ^ 0x51, d, shore.span, shore.bias, shore.wobble);
}

/** Water/land boundary. Inlets push the shore inland on every third span. */
export function shoreX(spec, d) {
  const shore = spec.shore;
  const span = shore.span;
  const i = d / span;
  const i0 = Math.floor(i);
  const t = i - i0;
  const inlet = spec.inlets && (Math.abs(i0) % 3 === 2);
  const bump = inlet ? Math.sin(t * Math.PI) * shore.inlet : 0;
  return shoreBase(spec, d) + bump;
}

export function roadX(spec, d) {
  const road = spec.road;
  if (spec.water) {
    // Follow the calm shoreline. Inlets cross this line and become bridges.
    const shore = shoreBase(spec, d);
    const span = road.span;
    const i = d / span;
    const i0 = Math.floor(i);
    const s = smooth(i - i0);
    const wob = (h32(spec.seed ^ 0x9a, i0) - 0.5) * road.wobble;
    const wob2 = (h32(spec.seed ^ 0x9a, i0 + 1) - 0.5) * road.wobble;
    return clamp(shore + road.inset + wob + (wob2 - wob) * s, shore + 26, CONFIG.width - 22);
  }
  return curveX(spec.seed, d, road.span, road.bias, road.wobble);
}

function wadiX(spec, d) {
  const w = spec.wadi;
  if (!w) return null;
  return curveX(spec.seed ^ 0x2a, d, w.span, w.bias, w.wobble);
}

function kindsFor(spec) {
  return spec.kinds || KINDS[spec.biome] || KINDS.desert;
}

function siteAt(spec, n) {
  if (n < 0) return null;
  const every = spec.featureEvery;
  const distance = every * (n + 0.55);
  const kinds = kindsFor(spec);
  const kind = kinds[n % kinds.length];
  const road = roadX(spec, distance);
  let x;
  if (spec.water) {
    const shore = shoreX(spec, distance);
    if (kind === 'pier') x = shore;
    else x = clamp(road + 40, shore + 36, CONFIG.width - 30);
  } else {
    const side = n % 2 === 0 ? 1 : -1;
    x = clamp(road + side * (spec.road.width * 0.55 + 36), 26, CONFIG.width - 26);
  }
  return { n, distance, kind, x, road };
}

function nearestSite(spec, d, allow) {
  const every = spec.featureEvery;
  const n = Math.round(d / every - 0.55);
  let best = null;
  let bestD = 1e9;
  for (let i = n - 3; i <= n + 3; i += 1) {
    const site = siteAt(spec, i);
    if (!site) continue;
    if (allow && !allow.includes(site.kind)) continue;
    const delta = Math.abs(site.distance - d);
    if (delta < bestD) {
      bestD = delta;
      best = site;
    }
  }
  return best;
}

function sitesNear(spec, d0, d1) {
  const every = spec.featureEvery;
  const n0 = Math.floor(d0 / every) - 1;
  const n1 = Math.floor(d1 / every) + 1;
  const list = [];
  for (let n = n0; n <= n1; n += 1) {
    const site = siteAt(spec, n);
    if (!site) continue;
    if (site.distance < d0 - 90 || site.distance > d1 + 90) continue;
    list.push(site);
  }
  return list;
}

function onSite(sites, x, d) {
  for (const site of sites) {
    if (Math.abs(site.distance - d) < 58 && Math.abs(site.x - x) < 52) return true;
  }
  return false;
}

function maturity(spec, d) {
  return clamp(d / (spec.length || 2600), 0, 1);
}

function paintLook(ctx, spec, k) {
  const look = spec.look;
  const H = CONFIG.terrain.chunkHeight;
  const W = CONFIG.width;
  const far = (k + 1) * H;
  const image = ctx.createImageData(W, H);
  const data = image.data;
  const water = !!spec.water;
  const wadiW = spec.wadi ? spec.wadi.width : 0;
  const g0 = look.ground;
  const vary = look.vary;
  const dark = look.dark;
  for (let y = 0; y < H; y += 1) {
    const d = far - y;
    const shore = water ? shoreX(spec, d) : 0;
    const wx = wadiX(spec, d);
    for (let x = 0; x < W; x += 1) {
      let r;
      let g;
      let b;
      if (water) {
        const side = shore - x;
        if (side > 5) {
          const depth = clamp(side / 150, 0, 1);
          const wave = 0.5 + 0.5 * Math.sin(d * 0.09 + x * 0.03);
          const deep = look.deep;
          const sh = look.waterC;
          r = deep[0] + (1 - depth) * (sh[0] - deep[0]) + wave * 10;
          g = deep[1] + (1 - depth) * (sh[1] - deep[1]) + wave * 12;
          b = deep[2] + (1 - depth) * (sh[2] - deep[2]) + wave * 6;
          if (side < 16 && h32(x, d >> 1) > 0.4) {
            r = 232;
            g = 242;
            b = 246;
          }
        } else if (side > -16) {
          const beach = look.beach;
          const n = h32(x, d >> 1);
          r = beach[0] + n * 10;
          g = beach[1] + n * 8;
          b = beach[2] + n * 6;
        } else {
          const land = look.land;
          const n = h32(x >> 1, d >> 1);
          const broad = h32(x >> 4, d >> 4);
          r = land[0] + broad * 18 + n * 8;
          g = land[1] + broad * 16 + n * 6;
          b = land[2] + broad * 12 + n * 4;
        }
      } else {
        const n = h32(x >> 1, d >> 1);
        const broad = h32(x >> 4, d >> 5);
        r = g0[0] + broad * vary[0] + (n - 0.5) * vary[0];
        g = g0[1] + broad * vary[1] + (n - 0.5) * vary[1];
        b = g0[2] + broad * vary[2] + (n - 0.5) * vary[2];
        if (n < 0.05) {
          r = dark[0];
          g = dark[1];
          b = dark[2];
        }
        if (wx != null && wadiW) {
          const band = Math.abs(x - wx);
          if (band < wadiW) {
            const col = spec.wadi.color;
            const mix = band / wadiW;
            r = col[0] * (1 - mix) + r * mix;
            g = col[1] * (1 - mix) + g * mix;
            b = col[2] * (1 - mix) + b * mix;
          }
        }
      }
      const i = (y * W + x) * 4;
      data[i] = clamp(r, 0, 255);
      data[i + 1] = clamp(g, 0, 255);
      data[i + 2] = clamp(b, 0, 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

function putBase(ctx, spec, k) {
  if (spec.look) {
    paintLook(ctx, spec, k);
    return;
  }
  const H = CONFIG.terrain.chunkHeight;
  const W = CONFIG.width;
  const far = (k + 1) * H;
  const image = ctx.createImageData(W, H);
  const data = image.data;
  const coast = spec.biome === 'coast';
  const wadiW = spec.wadi ? spec.wadi.width : 0;
  for (let y = 0; y < H; y += 1) {
    const d = far - y;
    // Shore and wadi are constant across a row. Don't recompute them per pixel.
    const shore = coast ? shoreX(spec, d) : 0;
    const wx = wadiX(spec, d);
    for (let x = 0; x < W; x += 1) {
      let r;
      let g;
      let b;
      if (coast) {
        const water = shore - x;
        if (water > 5) {
          const depth = clamp(water / 150, 0, 1);
          const wave = 0.5 + 0.5 * Math.sin(d * 0.09 + x * 0.03);
          const spark = h32(x, d >> 1);
          r = 12 + (1 - depth) * 30 + wave * 12;
          g = 58 + (1 - depth) * 52 + wave * 18;
          b = 78 + (1 - depth) * 34 + wave * 8;
          if (water < 16 && spark > 0.35) {
            r = 214 + spark * 20;
            g = 230 + spark * 12;
            b = 224;
          } else if (spark > 0.985) {
            r += 40;
            g += 36;
            b += 24;
          }
        } else if (water > -18) {
          const n = h32(x, d >> 1);
          r = 200 + n * 28;
          g = 182 + n * 22;
          b = 132 + n * 16;
        } else {
          const n = h32(x >> 1, d >> 1);
          const broad = h32(x >> 4, d >> 4);
          r = 70 + broad * 36 + n * 18;
          g = 102 + broad * 32 + n * 12;
          b = 48 + broad * 14;
        }
      } else {
        const n = h32(x >> 1, d >> 1);
        const broad = h32(x >> 4, d >> 5);
        const dune = h32((x + 30) >> 3, d >> 6);
        r = 150 + broad * 52 + dune * 30;
        g = 110 + broad * 40 + dune * 20;
        b = 58 + broad * 22 + dune * 8;
        if (n > 0.93) {
          r += 18;
          g += 14;
          b += 6;
        } else if (n < 0.05) {
          r -= 20;
          g -= 16;
          b -= 8;
        }
        if (wx != null) {
          const band = Math.abs(x - wx);
          if (band < wadiW) {
            const edge = band / wadiW;
            r = r * (0.5 + edge * 0.4) + (edge > 0.82 ? 28 : 0);
            g = g * (0.46 + edge * 0.4) + (edge > 0.82 ? 18 : 0);
            b = b * (0.42 + edge * 0.4);
          }
        }
      }
      const i = (y * W + x) * 4;
      data[i] = clamp(r, 0, 255);
      data[i + 1] = clamp(g, 0, 255);
      data[i + 2] = clamp(b, 0, 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

function drawRoad(ctx, spec, k) {
  const H = CONFIG.terrain.chunkHeight;
  const far = (k + 1) * H;
  const half = spec.road.width / 2;
  const coast = !!spec.water;
  const palette = spec.look?.road;
  const shoulder = palette ? palette[0] : (coast ? '#2e3230' : '#5a4632');
  const asphalt = palette ? palette[1] : (coast ? '#4a4e52' : '#7a6248');
  const dash = palette ? palette[2] : (coast ? '#c8c2b4' : '#d2c09a');
  for (let y = 0; y < H; y += 1) {
    const d = far - y;
    const rx = roadX(spec, d);
    const shore = coast ? shoreX(spec, d) : -999;
    const bridge = coast && rx - half < shore + 4;
    if (bridge) {
      ctx.fillStyle = '#4a3428';
      if (Math.floor(d) % 14 < 2) {
        ctx.fillRect(rx - half - 4, y, 3, 4);
        ctx.fillRect(rx + half + 1, y, 3, 4);
      }
      ctx.fillStyle = '#6e685c';
      ctx.fillRect(rx - half - 1, y, half * 2 + 2, 1);
      ctx.fillStyle = '#a39b8c';
      ctx.fillRect(rx - half + 2, y, half * 2 - 4, 1);
      ctx.fillStyle = '#c44838';
      if (Math.floor(d) % 10 < 2) ctx.fillRect(rx - half - 1, y, 2, 1);
    } else {
      ctx.fillStyle = shoulder;
      ctx.fillRect(rx - half - 2, y, half * 2 + 4, 1);
      ctx.fillStyle = asphalt;
      ctx.fillRect(rx - half, y, half * 2, 1);
      ctx.fillStyle = dash;
      if (spec.look?.rail && Math.floor(d) % 6 < 2) {
        ctx.fillStyle = '#1a1614';
        ctx.fillRect(rx - half, y, half * 2, 1);
        ctx.fillStyle = dash;
      }
      if (Math.floor(d) % 22 < 8) ctx.fillRect(rx - 1, y, 2, 1);
      // Shoulder poles, the sort of clutter a drawn map never skips.
      if (Math.floor(d) % 18 < 2) {
        ctx.fillStyle = '#2a241c';
        ctx.fillRect(rx + half + 5, y, 1, 4);
      }
      if (spec.wadi) {
        const wx = wadiX(spec, d);
        if (Math.abs(wx - rx) < spec.wadi.width) {
          ctx.fillStyle = '#6e583c';
          ctx.fillRect(rx - half - 5, y, 3, 1);
          ctx.fillRect(rx + half + 2, y, 3, 1);
        }
      }
    }
  }
}

function drawFoam(ctx, spec, k) {
  if (!spec.water) return;
  const H = CONFIG.terrain.chunkHeight;
  const far = (k + 1) * H;
  for (let y = 0; y < H; y += 2) {
    const d = far - y;
    const s = shoreX(spec, d) | 0;
    ctx.fillStyle = 'rgba(236, 246, 244, 0.9)';
    ctx.fillRect(s - 2, y, 3, 2);
    ctx.fillStyle = 'rgba(214, 236, 232, 0.45)';
    ctx.fillRect(s - 7, y, 5, 2);
    if (h32(s, d | 0) > 0.7) ctx.fillRect(s - 11, y, 3, 2);
  }
}

function drawVegLook(ctx, spec, k, sites) {
  const style = spec.look.veg;
  if (!style || style === 'none') return;
  const H = CONFIG.terrain.chunkHeight;
  const W = CONFIG.width;
  const far = (k + 1) * H;
  const step = style === 'jungle' ? 14 : style === 'crop' ? 12 : 16;
  for (let y = 3; y < H; y += step) {
    for (let x = 6; x < W; x += step) {
      const d = far - y;
      const n = h32(spec.seed ^ x, d | 0);
      if (n < (style === 'jungle' ? 0.42 : 0.62)) continue;
      const px = x + ((h32(x, d | 0) * 9) | 0) - 4;
      const py = y + ((h32(d | 0, x) * 7) | 0) - 3;
      if (spec.water && px < shoreX(spec, d) + 8) continue;
      if (Math.abs(px - roadX(spec, d)) < spec.road.width * 0.7 + 6) continue;
      if (onSite(sites, px, d)) continue;
      if (style === 'snow') {
        ctx.fillStyle = n > 0.85 ? '#f7fbff' : '#d5dee6';
        ctx.fillRect(px, py, 4, 2);
        ctx.fillStyle = '#8aa0ae';
        ctx.fillRect(px + 1, py + 2, 2, 2);
      } else if (style === 'jungle') {
        ctx.fillStyle = 'rgba(8, 20, 8, 0.4)';
        ctx.fillRect(px + 2, py + 6, 10, 4);
        ctx.fillStyle = '#1e4a28';
        ctx.fillRect(px, py, 12, 8);
        ctx.fillStyle = '#3e9a48';
        ctx.fillRect(px + 2, py, 5, 4);
      } else if (style === 'pine') {
        ctx.fillStyle = '#2a241c';
        ctx.fillRect(px + 2, py + 5, 2, 4);
        ctx.fillStyle = '#1c3a28';
        ctx.fillRect(px, py + 3, 6, 3);
        ctx.fillRect(px + 1, py + 1, 4, 3);
        ctx.fillRect(px + 2, py, 2, 2);
      } else if (style === 'crop') {
        ctx.fillStyle = n > 0.75 ? '#c4a24a' : '#6a8a32';
        ctx.fillRect(px, py, 10, 2);
        ctx.fillRect(px, py + 4, 10, 2);
      } else if (style === 'reeds') {
        ctx.fillStyle = '#6a7840';
        ctx.fillRect(px, py, 1, 6);
        ctx.fillRect(px + 3, py + 1, 1, 5);
      } else {
        ctx.fillStyle = '#6a5644';
        ctx.fillRect(px, py, 4, 2);
        ctx.fillStyle = '#8a7260';
        ctx.fillRect(px + 1, py, 2, 1);
      }
    }
  }
}

function drawVegetation(ctx, spec, k, sites) {
  const H = CONFIG.terrain.chunkHeight;
  const W = CONFIG.width;
  const far = (k + 1) * H;
  if (spec.look) {
    drawVegLook(ctx, spec, k, sites);
    return;
  }
  const coast = spec.biome === 'coast';
  const step = coast ? 15 : 16;
  for (let y = 3; y < H; y += step) {
    for (let x = 6; x < W; x += step) {
      const d = far - y;
      const n = h32(spec.seed ^ x, d | 0);
      const gate = coast ? 0.58 : 0.73;
      if (n < gate) continue;
      // Break the planting grid so scrub doesn't read as a texture stamp.
      const px = x + ((h32(x, d | 0) * 9) | 0) - 4;
      const py = y + ((h32(d | 0, x) * 7) | 0) - 3;
      if (coast && px < shoreX(spec, d) + 8) continue;
      if (Math.abs(px - roadX(spec, d)) < spec.road.width * 0.7 + 6) continue;
      if (onSite(sites, px, d)) continue;
      if (coast) {
        // Canopy, trunk, and a shadow. Tall enough to read as trees from the cockpit.
        ctx.fillStyle = 'rgba(16, 28, 14, 0.4)';
        ctx.fillRect(px + 3, py + 5, 9, 5);
        ctx.fillStyle = '#3a3428';
        ctx.fillRect(px + 4, py + 5, 2, 6);
        ctx.fillStyle = n > 0.82 ? '#2c6434' : '#3a7840';
        ctx.fillRect(px, py, 10, 7);
        ctx.fillStyle = '#1c4824';
        ctx.fillRect(px + 1, py + 1, 4, 3);
        ctx.fillStyle = '#78b45e';
        ctx.fillRect(px + 6, py, 3, 3);
      } else if (n > 0.88) {
        ctx.fillStyle = 'rgba(30, 22, 14, 0.4)';
        ctx.fillRect(px + 2, py + 2, 6, 3);
        ctx.fillStyle = '#6a5644';
        ctx.fillRect(px, py, 5, 3);
        ctx.fillStyle = '#8a7260';
        ctx.fillRect(px + 1, py, 2, 2);
        ctx.fillStyle = '#3e342c';
        ctx.fillRect(px + 4, py + 1, 3, 2);
      } else {
        ctx.fillStyle = 'rgba(30, 28, 16, 0.28)';
        ctx.fillRect(px + 2, py + 3, 6, 3);
        ctx.fillStyle = '#5a6834';
        ctx.fillRect(px, py, 5, 3);
        ctx.fillStyle = '#3e4a24';
        ctx.fillRect(px + 3, py + 1, 4, 3);
        ctx.fillStyle = '#7a6840';
        ctx.fillRect(px - 1, py + 3, 3, 2);
      }
    }
  }
}

function shadow(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(18, 14, 10, 0.42)';
  ctx.fillRect(x + 3, y + 4, w, h);
}

function building(ctx, x, y, w, h, wall, roof) {
  shadow(ctx, x, y, w, h);
  ctx.fillStyle = wall;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = roof;
  ctx.fillRect(x, y, w, Math.max(3, (h * 0.42) | 0));
  ctx.fillStyle = '#f0d8a4';
  for (let wx = x + 3; wx < x + w - 3; wx += 5) {
    ctx.fillRect(wx, y + (h * 0.62) | 0, 2, 2);
  }
}

function paintFuel(ctx, spec, y, site) {
  const x = site.x - 28;
  ctx.fillStyle = spec.biome === 'coast' ? '#3a3e3a' : '#6a5640';
  ctx.fillRect(x - 4, y - 34, 64, 72);
  shadow(ctx, x, y - 18, 40, 16);
  ctx.fillStyle = '#c44838';
  ctx.fillRect(x, y - 18, 40, 14);
  ctx.fillStyle = '#f4ead4';
  ctx.fillRect(x, y - 18, 40, 3);
  ctx.fillStyle = '#2a241c';
  ctx.fillRect(x + 3, y - 4, 2, 8);
  ctx.fillRect(x + 35, y - 4, 2, 8);
  building(ctx, x + 44, y - 28, 20, 16, '#8a8074', '#6a4038');
  // Diamond sign.
  ctx.fillStyle = '#f0c14a';
  ctx.fillRect(x + 50, y - 40, 6, 6);
}

function paintLot(ctx, spec, y, site) {
  const x = site.x - 36;
  ctx.fillStyle = spec.biome === 'coast' ? '#32363a' : '#5e5140';
  ctx.fillRect(x, y - 30, 78, 62);
  ctx.strokeStyle = 'rgba(232, 224, 204, 0.55)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i += 1) {
    ctx.strokeRect(x + 6 + i * 22, y - 22, 16, 18);
    ctx.strokeRect(x + 6 + i * 22, y + 4, 16, 18);
  }
  building(ctx, x + 52, y - 36, 26, 18, '#5c564c', '#3e4a58');
}

function paintTown(ctx, y, site, grown) {
  const roofs = ['#a8483c', '#d8d2c6', '#c47a3a', '#6a4038'];
  const walls = ['#c8c0b0', '#a89880', '#d8d0c4', '#8a8074'];
  for (let i = 0; i < 4; i += 1) {
    const col = i % 2;
    const row = (i / 2) | 0;
    building(
      ctx,
      site.x - 30 + col * 28,
      y - 36 + row * 24,
      22,
      16,
      walls[i],
      roofs[i],
    );
  }
  if (grown) {
    building(ctx, site.x + 26, y - 20, 18, 22, '#5a646c', '#3a444c');
    ctx.fillStyle = '#c45a32';
    ctx.fillRect(site.x + 30, y - 28, 4, 10);
  }
  ctx.fillStyle = '#6a6248';
  for (let i = 0; i < 5; i += 1) ctx.fillRect(site.x - 34, y - 8 + i * 6, 2, 2);
}

function paintAirfield(ctx, spec, k, site) {
  const H = CONFIG.terrain.chunkHeight;
  const far = (k + 1) * H;
  const y = far - site.distance;
  const rx = site.road - 64;
  ctx.fillStyle = 'rgba(20, 16, 12, 0.35)';
  ctx.fillRect(rx + 3, y - 60, 16, 120);
  ctx.fillStyle = '#6a6864';
  ctx.fillRect(rx, y - 64, 14, 128);
  ctx.fillStyle = '#f4ead4';
  for (let i = -56; i < 56; i += 12) ctx.fillRect(rx + 6, y + i, 2, 6);
  building(ctx, site.x - 10, y - 20, 34, 22, '#7a7468', '#4a5560');
  // A painted windsock so the strip reads as an airfield even before the trucks spawn.
  ctx.fillStyle = '#e25a32';
  ctx.fillRect(rx + 18, y - 40, 8, 2);
  ctx.fillStyle = '#2a241c';
  ctx.fillRect(rx + 16, y - 40, 2, 8);
}

function paintPier(ctx, spec, k, site) {
  if (!spec.shore) return;
  const H = CONFIG.terrain.chunkHeight;
  const far = (k + 1) * H;
  const y = far - site.distance;
  const shore = shoreX(spec, site.distance) | 0;
  ctx.fillStyle = '#6a5840';
  ctx.fillRect(shore - 48, y - 4, 52, 8);
  ctx.fillStyle = '#8a7050';
  for (let x = shore - 46; x < shore; x += 4) ctx.fillRect(x, y - 3, 2, 6);
  ctx.fillStyle = '#3a342c';
  ctx.fillRect(shore - 48, y + 4, 3, 6);
  ctx.fillRect(shore - 24, y + 4, 3, 6);
  building(ctx, shore + 8, y - 16, 16, 12, '#d8d0c4', '#a8483c');
  // Hulls. Paint, not targets — the tank on the pier is the thing that blows.
  ctx.fillStyle = '#243848';
  ctx.fillRect(shore - 40, y + 10, 12, 4);
  ctx.fillStyle = '#f4ead4';
  ctx.fillRect(shore - 30, y + 12, 3, 3);
  ctx.fillStyle = '#1c3040';
  ctx.fillRect(shore - 18, y - 16, 10, 3);
}

function oldScars(ctx, spec, k) {
  const H = CONFIG.terrain.chunkHeight;
  const far = (k + 1) * H;
  for (let i = 0; i < 4; i += 1) {
    const d = k * H + 30 + h32(spec.seed ^ 11, k * 5 + i) * (H - 60);
    const x = 20 + h32(spec.seed ^ 19, k * 9 + i) * (CONFIG.width - 40);
    if (Math.abs(x - roadX(spec, d)) < spec.road.width) continue;
    const y = far - d;
    const rad = 5 + h32(i, k) * 8;
    ctx.fillStyle = 'rgba(50, 36, 24, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * 0.62, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(24, 16, 12, 0.55)';
    ctx.beginPath();
    ctx.ellipse(x, y, rad * 0.4, rad * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function carSprite(seed, d) {
  const n = (h32(seed ^ 4, d | 0) * 3) | 0;
  return n === 0 ? 'car' : `car${n}`;
}

function pushProp(props, spec, type, x, distance, extra = {}) {
  if (distance < 0 || x < 8 || x > CONFIG.width - 8) return;
  props.push({
    type,
    x,
    distance,
    sprite: type === 'car' ? carSprite(spec.seed, distance + x) : null,
    ...extra,
  });
}

function emitSite(props, spec, site) {
  const grown = maturity(spec, site.distance);
  if (site.kind === 'fuel') {
    pushProp(props, spec, 'fuelpump', site.x - 12, site.distance - 6);
    pushProp(props, spec, 'fuelpump', site.x + 10, site.distance + 8);
    pushProp(props, spec, 'fueltank', site.x + 46, site.distance - 4);
    pushProp(props, spec, 'car', site.x - 8, site.distance + 22);
    pushProp(props, spec, 'car', site.x + 14, site.distance - 18);
    if (grown > 0.45) pushProp(props, spec, 'truck', site.x + 30, site.distance + 26);
  } else if (site.kind === 'lot') {
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const type = (row + col) % 3 === 0 ? 'truck' : 'car';
        pushProp(
          props,
          spec,
          type,
          site.x - 24 + col * 18,
          site.distance - 14 + row * 22,
        );
      }
    }
    if (grown > 0.35) pushProp(props, spec, 'fueltank', site.x + 40, site.distance + 28);
  } else if (site.kind === 'town') {
    pushProp(props, spec, 'turret', site.x + 8, site.distance + 18);
    pushProp(props, spec, 'car', site.x - 16, site.distance + 30);
    pushProp(props, spec, 'truck', site.x + 18, site.distance + 32);
  } else if (site.kind === 'airfield') {
    pushProp(props, spec, 'truck', site.x - 4, site.distance + 16);
    pushProp(props, spec, 'truck', site.x + 16, site.distance - 10);
    pushProp(props, spec, 'fuelpump', site.road - 40, site.distance + 8);
  } else if (site.kind === 'pier' && spec.shore) {
    const shore = shoreX(spec, site.distance);
    pushProp(props, spec, 'fueltank', shore - 30, site.distance);
    pushProp(props, spec, 'truck', site.road + 16, site.distance + 6);
    pushProp(props, spec, 'fuelpump', shore + 14, site.distance - 4);
  } else if (site.kind === 'village') {
    pushProp(props, spec, 'turret', site.x + 6, site.distance + 10);
    pushProp(props, spec, 'car', site.x - 14, site.distance + 18);
  } else if (site.kind === 'factory') {
    pushProp(props, spec, 'turret', site.x - 8, site.distance + 8);
    pushProp(props, spec, 'truck', site.x + 16, site.distance + 16);
    pushProp(props, spec, 'fueltank', site.x + 34, site.distance - 6);
  } else if (site.kind === 'nightblock') {
    pushProp(props, spec, 'aa', site.x, site.distance + 12);
    pushProp(props, spec, 'car', site.x + 18, site.distance + 20);
  } else if (site.kind === 'rig') {
    pushProp(props, spec, 'fueltank', site.x + 8, site.distance);
    pushProp(props, spec, 'boat', site.x - 20, site.distance + 16);
  } else if (site.kind === 'dam') {
    pushProp(props, spec, 'sam', site.x, site.distance - 6);
    pushProp(props, spec, 'turret', site.x + 24, site.distance + 8);
  } else if (site.kind === 'yard') {
    pushProp(props, spec, 'train', site.x - 10, site.distance);
    pushProp(props, spec, 'turret', site.x + 22, site.distance + 14);
  } else if (site.kind === 'fort') {
    pushProp(props, spec, 'aa', site.x - 16, site.distance + 6);
    pushProp(props, spec, 'armor', site.x + 12, site.distance + 16);
  } else if (site.kind === 'hangar') {
    pushProp(props, spec, 'truck', site.x, site.distance + 12);
    pushProp(props, spec, 'fuelpump', site.x + 22, site.distance - 4);
  } else if (site.kind === 'vent') {
    pushProp(props, spec, 'turret', site.x + 18, site.distance + 8);
  }
}

function emitShoulders(props, spec, k, sites) {
  const H = CONFIG.terrain.chunkHeight;
  const d0 = k * H;
  const d1 = d0 + H;
  for (let d = d0 + 10; d < d1; d += 40) {
    if (h32(spec.seed ^ 99, d | 0) < 0.42) continue;
    if (sites.some((site) => Math.abs(site.distance - d) < 50)) continue;
    const rx = roadX(spec, d);
    const side = h32(spec.seed ^ 7, d | 0) > 0.5 ? 1 : -1;
    let x = rx + side * (spec.road.width * 0.5 + 12);
    if (spec.water) {
      const shore = shoreX(spec, d);
      if (x < shore + 12) x = rx + (spec.road.width * 0.5 + 12);
      if (x < shore + 12) continue;
    }
    const truck = h32(spec.seed ^ 3, d | 0) > 0.78;
    const rail = spec.biome === 'rail' && h32(spec.seed ^ 11, d | 0) > 0.72;
    pushProp(props, spec, rail ? 'train' : (truck ? 'truck' : 'car'), x, d);
  }
}

function paintVillage(ctx, y, site) {
  building(ctx, site.x - 22, y - 18, 18, 14, '#c4b49a', '#a8483c');
  building(ctx, site.x + 2, y - 28, 28, 20, '#8a4038', '#6a2420');
  ctx.fillStyle = '#6a8a32';
  ctx.fillRect(site.x - 30, y + 4, 16, 6);
}

function paintFactory(ctx, y, site) {
  shadow(ctx, site.x - 34, y - 16, 70, 22);
  ctx.fillStyle = '#5c646c';
  ctx.fillRect(site.x - 36, y - 18, 72, 24);
  ctx.fillStyle = '#3a444c';
  ctx.fillRect(site.x - 36, y - 26, 72, 8);
  ctx.fillStyle = '#2a3036';
  ctx.fillRect(site.x + 20, y - 46, 6, 22);
  ctx.fillStyle = 'rgba(180, 180, 176, 0.55)';
  ctx.fillRect(site.x + 16, y - 52, 14, 6);
  ctx.fillStyle = '#f0d060';
  for (let i = 0; i < 5; i += 1) ctx.fillRect(site.x - 28 + i * 12, y - 8, 4, 3);
}

function paintNight(ctx, y, site) {
  const walls = ['#1a1e2a', '#141820', '#222838'];
  for (let i = 0; i < 3; i += 1) {
    const h = 18 + (i % 2) * 10;
    building(ctx, site.x - 28 + i * 20, y - h, 16, h, walls[i], '#0e1218');
    ctx.fillStyle = i === 1 ? '#7ee0d6' : '#f0c14a';
    ctx.fillRect(site.x - 24 + i * 20, y - h + 6, 3, 3);
    ctx.fillRect(site.x - 18 + i * 20, y - h + 12, 3, 3);
  }
}

function paintRig(ctx, y, site) {
  ctx.fillStyle = '#3a4448';
  ctx.fillRect(site.x - 22, y - 8, 48, 10);
  ctx.fillStyle = '#2a3438';
  ctx.fillRect(site.x - 16, y + 2, 3, 10);
  ctx.fillRect(site.x + 16, y + 2, 3, 10);
  ctx.fillStyle = '#c44838';
  ctx.fillRect(site.x - 2, y - 28, 4, 22);
  ctx.fillStyle = '#d8d2c4';
  ctx.fillRect(site.x - 10, y - 16, 20, 8);
  ctx.fillStyle = '#f0c14a';
  ctx.fillRect(site.x + 18, y - 18, 5, 5);
}

function paintDam(ctx, y, site) {
  ctx.fillStyle = '#8a9290';
  ctx.fillRect(40, y - 8, CONFIG.width - 80, 16);
  ctx.fillStyle = '#5a6468';
  ctx.fillRect(40, y - 8, CONFIG.width - 80, 4);
  ctx.fillStyle = '#d8dee2';
  for (let x = 56; x < CONFIG.width - 56; x += 18) ctx.fillRect(x, y - 4, 2, 8);
  ctx.fillStyle = '#3a6a78';
  ctx.fillRect(48, y + 8, CONFIG.width - 96, 18);
  void site;
}

function paintYard(ctx, y, site) {
  ctx.fillStyle = '#3a342c';
  ctx.fillRect(site.x - 40, y - 20, 84, 40);
  ctx.fillStyle = '#c8b898';
  for (let row = 0; row < 3; row += 1) {
    ctx.fillRect(site.x - 34, y - 14 + row * 12, 70, 2);
  }
  building(ctx, site.x + 28, y - 32, 18, 14, '#6a4038', '#3a3030');
}

function paintFort(ctx, y, site) {
  ctx.fillStyle = '#2a2824';
  ctx.fillRect(site.x - 36, y - 28, 72, 48);
  ctx.fillStyle = '#4a4640';
  ctx.fillRect(site.x - 36, y - 28, 10, 16);
  ctx.fillRect(site.x + 26, y - 28, 10, 16);
  ctx.fillStyle = '#1a1816';
  ctx.fillRect(site.x - 8, y - 4, 16, 18);
  ctx.fillStyle = '#c44838';
  ctx.fillRect(site.x - 2, y - 40, 4, 14);
}

function paintHangar(ctx, y, site) {
  shadow(ctx, site.x - 30, y - 14, 64, 28);
  ctx.fillStyle = '#6a7464';
  ctx.fillRect(site.x - 32, y - 16, 66, 30);
  ctx.fillStyle = '#3e4a40';
  ctx.beginPath();
  ctx.moveTo(site.x - 32, y - 16);
  ctx.lineTo(site.x + 1, y - 28);
  ctx.lineTo(site.x + 34, y - 16);
  ctx.fill();
  ctx.fillStyle = '#1c241c';
  ctx.fillRect(site.x - 8, y - 8, 22, 16);
}

function paintVent(ctx, y, site) {
  ctx.fillStyle = '#1a100c';
  ctx.beginPath();
  ctx.ellipse(site.x, y, 16, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e05018';
  ctx.beginPath();
  ctx.ellipse(site.x, y, 8, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd080';
  ctx.beginPath();
  ctx.ellipse(site.x - 1, y - 1, 3, 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function paintFloe(ctx, y, site) {
  ctx.fillStyle = '#f4f8fb';
  ctx.beginPath();
  ctx.ellipse(site.x, y, 22, 12, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c5d6e2';
  ctx.beginPath();
  ctx.ellipse(site.x + 6, y + 2, 10, 6, 0.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawExtras(ctx, spec, k) {
  const look = spec.look;
  if (!look) return;
  const H = CONFIG.terrain.chunkHeight;
  const far = (k + 1) * H;
  if (look.lava && spec.wadi) {
    for (let y = 0; y < H; y += 3) {
      const d = far - y;
      const wx = wadiX(spec, d);
      ctx.fillStyle = y % 6 === 0 ? '#ffb050' : '#e04818';
      ctx.fillRect(wx - 3, y, 6, 2);
    }
  }
  if (look.salt) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    for (let y = 8; y < H; y += 28) {
      ctx.beginPath();
      ctx.moveTo(10, y);
      ctx.lineTo(120, y + 10);
      ctx.lineTo(240, y - 4);
      ctx.lineTo(400, y + 8);
      ctx.stroke();
    }
  }
  if (look.night) {
    for (let y = 6; y < H; y += 18) {
      for (let x = 12; x < CONFIG.width; x += 22) {
        const d = far - y;
        if (h32(x, d | 0) < 0.82) continue;
        if (Math.abs(x - roadX(spec, d)) < spec.road.width) continue;
        ctx.fillStyle = h32(d | 0, x) > 0.5 ? '#f0c14a' : '#7ec8ff';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  if (spec.biome === 'ice') {
    for (let n = 0; n < 5; n += 1) {
      const d = k * H + 20 + h32(spec.seed, k * 3 + n) * (H - 40);
      const x = 16 + h32(spec.seed ^ 5, k + n) * (shoreX(spec, d) - 30);
      const y = far - d;
      ctx.fillStyle = 'rgba(244, 250, 252, 0.9)';
      ctx.beginPath();
      ctx.ellipse(x, y, 14, 8, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintSites(ctx, spec, k) {
  const H = CONFIG.terrain.chunkHeight;
  const near = k * H;
  const far = near + H;
  const sites = sitesNear(spec, near, far);
  const props = [];
  for (const site of sites) {
    const y = far - site.distance;
    if (site.kind === 'fuel') paintFuel(ctx, spec, y, site);
    else if (site.kind === 'lot') paintLot(ctx, spec, y, site);
    else if (site.kind === 'town') paintTown(ctx, y, site, maturity(spec, site.distance) > 0.4);
    else if (site.kind === 'airfield') paintAirfield(ctx, spec, k, site);
    else if (site.kind === 'pier') paintPier(ctx, spec, k, site);
    else if (site.kind === 'village') paintVillage(ctx, y, site);
    else if (site.kind === 'factory') paintFactory(ctx, y, site);
    else if (site.kind === 'nightblock') paintNight(ctx, y, site);
    else if (site.kind === 'rig') paintRig(ctx, y, site);
    else if (site.kind === 'dam') paintDam(ctx, y, site);
    else if (site.kind === 'yard') paintYard(ctx, y, site);
    else if (site.kind === 'fort') paintFort(ctx, y, site);
    else if (site.kind === 'hangar') paintHangar(ctx, y, site);
    else if (site.kind === 'vent') paintVent(ctx, y, site);
    else if (site.kind === 'floe') paintFloe(ctx, y, site);
    if (site.distance >= near && site.distance < far) emitSite(props, spec, site);
  }
  emitShoulders(props, spec, k, sites);
  props.forEach((prop, index) => {
    prop.id = `${k}:${index}:${prop.type}:${prop.distance | 0}`;
  });
  return props;
}

function stampScorch(ctx, x, y, radius, hot) {
  ctx.save();
  ctx.fillStyle = 'rgba(36, 24, 16, 0.62)';
  ctx.beginPath();
  ctx.ellipse(x, y, radius * 1.15, radius * 0.72, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(14, 10, 8, 0.78)';
  ctx.beginPath();
  ctx.ellipse(x + 1, y + 1, radius * 0.48, radius * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  if (hot) {
    ctx.fillStyle = 'rgba(170, 64, 22, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 0.8, radius * 0.5, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function localY(k, distance) {
  const H = CONFIG.terrain.chunkHeight;
  return (k + 1) * H - distance;
}

function normalizeMap(map, level) {
  const biome = map?.biome || 'desert';
  const look = LOOK[biome] || null;
  const water = biome === 'coast' || !!look?.water;
  const roadIn = map?.road || {};
  const shoreIn = map?.shore || {};
  const wadiIn = map?.wadi;
  const ribbon = look?.ribbon;
  return {
    biome,
    look,
    water,
    seed: map?.seed ?? (biome === 'coast' ? 0xc0a57 : 0xd0571),
    featureEvery: map?.featureEvery || CONFIG.terrain.featureEvery,
    inlets: map?.inlets ?? water,
    kinds: map?.kinds || look?.kinds || null,
    length: (level?.boss?.t || 34) * (level?.scrollSpeed || 80),
    road: {
      bias: roadIn.bias ?? (water ? 0.72 : 0.62),
      wobble: roadIn.wobble ?? (water ? 26 : 48),
      span: roadIn.span ?? 300,
      width: roadIn.width ?? (water ? 22 : 26),
      inset: roadIn.inset ?? 112,
    },
    shore: water ? {
      bias: shoreIn.bias ?? 0.34,
      wobble: shoreIn.wobble ?? 36,
      span: shoreIn.span ?? 340,
      inlet: shoreIn.inlet ?? 110,
    } : null,
    wadi: biome === 'desert' ? {
      bias: wadiIn?.bias ?? 0.28,
      wobble: wadiIn?.wobble ?? 90,
      span: wadiIn?.span ?? 480,
      width: wadiIn?.width ?? 34,
      color: [90, 70, 40],
    } : (ribbon ? {
      bias: wadiIn?.bias ?? 0.32,
      wobble: wadiIn?.wobble ?? 70,
      span: wadiIn?.span ?? 420,
      width: wadiIn?.width ?? 28,
      color: ribbon,
    } : null),
  };
}

function blob(ctx, x, y, rx, ry, color, h) {
  const paint = (oy) => {
    ctx.beginPath();
    ctx.ellipse(x, oy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.fillStyle = color;
  paint(y);
  if (y - ry < 0) paint(y + h);
  if (y + ry > h) paint(y - h);
}

function cloudPair(biome) {
  if (biome === 'night') return ['rgba(0, 0, 12, 0.4)', 'rgba(48, 56, 84, 0.38)'];
  if (biome === 'volcano') return ['rgba(40, 16, 8, 0.28)', 'rgba(120, 90, 70, 0.4)'];
  if (biome === 'cloud' || biome === 'ice' || biome === 'tundra' || biome === 'alpine') {
    return ['rgba(70, 90, 110, 0.18)', 'rgba(255, 255, 255, 0.55)'];
  }
  if (biome === 'jungle' || biome === 'swamp') return ['rgba(10, 30, 14, 0.2)', 'rgba(220, 230, 210, 0.4)'];
  if (biome === 'coast' || biome === 'archipelago' || biome === 'rig' || biome === 'dam') {
    return ['rgba(16, 36, 48, 0.18)', 'rgba(236, 244, 248, 0.55)'];
  }
  return ['rgba(70, 44, 18, 0.16)', 'rgba(255, 248, 236, 0.5)'];
}

function makeCloudLayer(biome, seed, count, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = CONFIG.width;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(seed);
  const [shadow, puff] = cloudPair(biome);
  for (let i = 0; i < count; i += 1) {
    const x = rng() * canvas.width;
    const y = rng() * canvas.height;
    // A few overlapping discs read as a cloud bank, not a single white capsule.
    for (let p = 0; p < 3; p += 1) {
      const ox = (rng() - 0.5) * 36 * scale;
      const oy = (rng() - 0.5) * 10 * scale;
      const rx = (14 + rng() * 28) * scale;
      const ry = (5 + rng() * 7) * scale;
      blob(ctx, x + ox + 8, y + oy + 4, rx, ry, shadow, canvas.height);
      blob(ctx, x + ox, y + oy, rx * 0.92, ry, puff, canvas.height);
    }
  }
  return canvas;
}

function blitWrap(ctx, texture, scroll, alpha) {
  const h = texture.height;
  const offset = ((scroll % h) + h) % h;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(texture, 0, offset - h);
  ctx.drawImage(texture, 0, offset);
  ctx.restore();
}

const BASE = {
  desert: '#c4a36b',
  coast: '#1a4e68',
  tundra: '#d6dee4',
  ice: '#9ec4d4',
  jungle: '#1a5226',
  volcano: '#342420',
  canyon: '#9e5230',
  alpine: '#768470',
  farm: '#9a8e40',
  industrial: '#5c5e62',
  night: '#101220',
  swamp: '#2e4024',
  archipelago: '#166888',
  rig: '#103440',
  salt: '#e4e2d6',
  airbase: '#606850',
  rail: '#504a44',
  dam: '#40705c',
  cloud: '#bcd0de',
  fortress: '#383430',
};

export function createTerrain() {
  let spec = normalizeMap({ biome: 'desert', seed: 1 }, null);
  /** @type {Map<number, {canvas: HTMLCanvasElement, props: object[]}>} */
  const chunks = new Map();
  const spawned = new Set();
  const decals = [];
  let clouds = null;
  let scud = null;

  function build(k) {
    const H = CONFIG.terrain.chunkHeight;
    const canvas = document.createElement('canvas');
    canvas.width = CONFIG.width;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    putBase(ctx, spec, k);
    drawFoam(ctx, spec, k);
    const near = k * H;
    const far = near + H;
    const sites = sitesNear(spec, near, far);
    drawVegetation(ctx, spec, k, sites);
    oldScars(ctx, spec, k);
    drawRoad(ctx, spec, k);
    drawExtras(ctx, spec, k);
    const props = paintSites(ctx, spec, k);
    for (const decal of decals) {
      if (decal.distance < near - decal.radius || decal.distance > far + decal.radius) continue;
      stampScorch(ctx, decal.x, localY(k, decal.distance), decal.radius, decal.hot);
    }
    chunks.set(k, { canvas, props });
  }

  function cover(scroll) {
    const H = CONFIG.terrain.chunkHeight;
    const first = Math.floor((scroll - 32) / H);
    const last = Math.floor((scroll + CONFIG.height + CONFIG.terrain.lookahead) / H);
    for (let k = Math.max(0, first); k <= last; k += 1) {
      if (!chunks.has(k)) build(k);
    }
    for (const key of chunks.keys()) {
      if (key < first - 1 || key > last + 1) chunks.delete(key);
    }
  }

  return {
    base() {
      return BASE[spec.biome] || '#111';
    },
    biome() {
      return spec.biome;
    },
    /** Swap in a level map. Clears chunks and scorch so a retry matches the first pass. */
    use(map, level) {
      spec = normalizeMap(map || { biome: 'desert' }, level || null);
      chunks.clear();
      spawned.clear();
      decals.length = 0;
      clouds = makeCloudLayer(spec.biome, spec.seed ^ 0xc10d, spec.biome === 'coast' ? 26 : 18, 1);
      scud = makeCloudLayer(spec.biome, spec.seed ^ 0x5c0d, 34, 0.55);
      cover(0);
    },
    update(scroll) {
      cover(scroll);
    },
    draw(ctx, scroll) {
      const H = CONFIG.terrain.chunkHeight;
      const first = Math.floor((scroll - 8) / H);
      const last = Math.floor((scroll + CONFIG.height + 8) / H);
      for (let k = Math.max(0, first); k <= last; k += 1) {
        const chunk = chunks.get(k);
        if (!chunk) continue;
        const screenY = CONFIG.height - (k + 1) * H + scroll;
        ctx.drawImage(chunk.canvas, 0, screenY);
      }
    },
    drawClouds(ctx, scroll) {
      if (!clouds) return;
      // Shadow is baked into the sheet, so one blit per layer is the whole parallax.
      blitWrap(ctx, clouds, scroll * CONFIG.terrain.cloudParallax, CONFIG.terrain.cloudAlpha);
      blitWrap(ctx, scud, scroll * CONFIG.terrain.scudParallax, CONFIG.terrain.scudAlpha);
    },
    /**
     * Props whose distance has reached the screen. Each id is returned once.
     * `distance` is stable; screen y is `height - distance + scroll`.
     */
    takeSpawns(scroll) {
      const out = [];
      const near = scroll - 40;
      const far = scroll + CONFIG.height + 70;
      for (const chunk of chunks.values()) {
        for (const prop of chunk.props) {
          if (spawned.has(prop.id)) continue;
          if (prop.distance < near || prop.distance > far) continue;
          spawned.add(prop.id);
          out.push(prop);
        }
      }
      return out;
    },
    screenY(distance, scroll) {
      return CONFIG.height - distance + scroll;
    },
    anchorX(at, screenY, scroll, lane = 0, lanes = 1) {
      const d = CONFIG.height - screenY + scroll;
      const spread = (lane - (lanes - 1) / 2) * 18;
      if (at === 'road') return clamp(roadX(spec, d) + spread, 18, CONFIG.width - 18);
      if (at === 'shore') {
        const edge = spec.water ? shoreX(spec, d) : roadX(spec, d);
        return clamp(edge + 20 + spread, 16, CONFIG.width - 16);
      }
      const site = nearestSite(spec, d, BASE_KINDS);
      const x = site ? site.x : roadX(spec, d) + 36;
      return clamp(x + spread, 18, CONFIG.width - 18);
    },
    /** Bake a blast into the ground. `hot` leaves an orange rim (fuel tanks). */
    scorch(screenX, screenY, scroll, radius, hot = false) {
      const distance = CONFIG.height - screenY + scroll;
      const mark = { x: screenX, distance, radius, hot: !!hot };
      decals.push(mark);
      if (decals.length > CONFIG.terrain.maxCraters) decals.shift();
      const H = CONFIG.terrain.chunkHeight;
      const k0 = Math.floor((distance - radius) / H);
      const k1 = Math.floor((distance + radius) / H);
      for (let k = k0; k <= k1; k += 1) {
        const chunk = chunks.get(k);
        if (!chunk) continue;
        stampScorch(chunk.canvas.getContext('2d'), screenX, localY(k, distance), radius, hot);
      }
    },
  };
}
