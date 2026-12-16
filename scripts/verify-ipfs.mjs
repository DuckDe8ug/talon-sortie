#!/usr/bin/env node
/**
 * Serve ipfs-dist/ the way an IPFS path gateway does, under /ipfs/<CID>/,
 * and check the game in headless Chromium.
 *
 *   npm run build:ipfs && npm run test:ipfs
 *
 * Checks:
 *   - /ipfs/<CID> (no trailing slash) still loads every asset via the <base> fix
 *   - every request under the subpath succeeds (no 404s), no console errors
 *   - the title screen renders, Scramble starts sector 1, and play continues
 *   - ?debug=1 can launch a later sector (sector 6)
 *   - localStorage being blocked does not break boot
 * Screenshots: shot-ipfs.png (gameplay under the subpath) and
 * shot-ipfs-title.png next to it. Override the output dir with argv[2].
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'ipfs-dist');
const outDir = path.resolve(process.argv[2] || path.join(root, '..'));
const { cid } = JSON.parse(await readFile(path.join(root, 'ipfs-build.json'), 'utf8'));
const prefix = `/ipfs/${cid}`;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

const served = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let p = decodeURIComponent(url.pathname);
  let status = 200;
  try {
    if (p === prefix) {
      // Like a gateway that does not redirect: serve index.html at the bare CID path.
      p = prefix + '/';
    }
    if (!p.startsWith(prefix + '/')) throw Object.assign(new Error('outside'), { code: 'ENOENT' });
    let rel = p.slice(prefix.length + 1);
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(dist, rel));
    if (!file.startsWith(dist)) throw Object.assign(new Error('escape'), { code: 'ENOENT' });
    const st = await stat(file);
    if (st.isDirectory()) {
      res.writeHead(301, { Location: p + '/' });
      res.end();
      served.push([301, p]);
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    status = 404;
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  }
  served.push([status, p]);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}${prefix}`;

const failures = [];
const launchOptions = {
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
};
if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
else {
  try { await stat('/usr/bin/google-chrome'); launchOptions.executablePath = '/usr/bin/google-chrome'; } catch {}
}
const browser = await chromium.launch(launchOptions);

function watch(page, label) {
  const log = { console: [], pageErrors: [], bad: [], requests: [] };
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.console.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => log.pageErrors.push(String(e)));
  page.on('requestfailed', (r) => log.bad.push(`failed ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { log.requests.push(`${r.status()} ${r.url()}`); if (r.status() >= 400) log.bad.push(`${r.status()} ${r.url()}`); });
  log.label = label;
  return log;
}

async function bootCheck(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__TALON && window.__TALON.mode === 'attract', null, { timeout: 15000 });
  const bootHidden = await page.locator('#boot-error').getAttribute('hidden');
  if (bootHidden === null) failures.push(`boot error at ${url}: ${await page.locator('#boot-error').innerText()}`);
  const title = await page.locator('#screen-title h1').innerText();
  const visible = await page.locator('#screen-title').isVisible();
  if (title.trim().toLowerCase() !== 'talon sortie' || !visible) failures.push(`title screen not rendered at ${url}`);
  return title.trim();
}

const results = {};
try {
  // 1. Bare CID path without trailing slash.
  {
    const page = await browser.newPage({ viewport: { width: 1100, height: 920 } });
    const log = watch(page, 'no-slash');
    const title = await bootCheck(page, base);
    results.noSlash = { finalUrl: page.url().replace(`127.0.0.1:${port}`, 'host'), title, ...log };
    const baseHref = await page.evaluate(() => [...document.querySelectorAll('script[type=module]')].map((s) => s.getAttribute('src')).join(','));
    results.noSlash.baseHref = baseHref;
    if (baseHref !== prefix + '/js/main.js') failures.push(`no-slash page loaded entry module from ${baseHref}, expected ${prefix}/js/main.js`);
    await page.close();
  }

  // 2. Normal subpath load, title screen, start sector 1, play.
  {
    const page = await browser.newPage({ viewport: { width: 1100, height: 920 } });
    const log = watch(page, 'subpath');
    const title = await bootCheck(page, base + '/');
    await page.waitForTimeout(700);
    const sectors = await page.locator('#sector-list button, #sector-list [data-sector]').count();
    await page.locator('#stage').screenshot({ path: path.join(outDir, 'shot-ipfs-title.png') });
    await page.click('#btn-start');
    await page.waitForFunction(() => window.__TALON && window.__TALON.mode === 'playing', null, { timeout: 15000 });
    await page.keyboard.down('Space');
    await page.waitForFunction(() => window.__TALON.time > 6, null, { timeout: 30000 });
    const g = await page.evaluate(() => ({ mode: window.__TALON.mode, time: window.__TALON.time, level: window.__TALON.levelName, kills: window.__TALON.kills, enemies: window.__TALON.enemies.length }));
    await page.keyboard.up('Space');
    await page.screenshot({ path: path.join(outDir, 'shot-ipfs.png') });
    if (g.mode !== 'playing') failures.push(`sector did not keep running: ${JSON.stringify(g)}`);
    results.subpath = { title, sectorButtons: sectors, gameplay: g, ...log };
    await page.close();
  }

  // 3. Later sector via ?debug=1 and the sector list.
  {
    const page = await browser.newPage({ viewport: { width: 1100, height: 920 } });
    const log = watch(page, 'debug-sector');
    await bootCheck(page, base + '/?debug=1');
    await page.evaluate(() => window.__startSector(5));
    await page.waitForFunction(() => window.__TALON && window.__TALON.mode === 'playing', null, { timeout: 15000 });
    await page.waitForFunction(() => window.__TALON.time > 3, null, { timeout: 30000 });
    const g = await page.evaluate(() => ({ mode: window.__TALON.mode, time: window.__TALON.time, level: window.__TALON.levelName }));
    results.debugSector = { gameplay: g, ...log };
    await page.close();
  }

  // 4. Storage blocked (some gateway/privacy contexts throw on localStorage).
  {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 920 } });
    await ctx.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    });
    const page = await ctx.newPage();
    const log = watch(page, 'storage-blocked');
    const title = await bootCheck(page, base + '/');
    await page.click('#btn-start');
    await page.waitForFunction(() => window.__TALON && window.__TALON.mode === 'playing', null, { timeout: 15000 });
    results.storageBlocked = { title, mode: await page.evaluate(() => window.__TALON.mode), ...log };
    await ctx.close();
  }
} catch (err) {
  failures.push(String(err && err.stack || err));
} finally {
  await browser.close();
  server.close();
}

for (const key of Object.keys(results)) {
  const r = results[key];
  for (const b of r.bad) failures.push(`[${key}] ${b}`);
  for (const e of r.pageErrors) failures.push(`[${key}] pageerror ${e}`);
  for (const c of r.console) failures.push(`[${key}] console ${c}`);
}
const notFound = served.filter(([s]) => s >= 400);

console.log(JSON.stringify({ cid, prefix, results, serverResponses: served.length, serverErrors: notFound }, null, 2));
if (notFound.length) failures.push(`server returned ${notFound.length} error responses`);
if (failures.length) {
  console.error('\nFAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log('\nIPFS subpath check passed');
