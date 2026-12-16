/**
 * Headless playthrough used as a smoke test.
 * Requires Playwright and a server already serving this folder.
 *
 *   node scripts/playthrough.mjs http://127.0.0.1:8734 /opt/cursor/artifacts
 */

import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] || 'http://127.0.0.1:8734';
const outDir = process.argv[3] || '/opt/cursor/artifacts';

await mkdir(outDir, { recursive: true });

const errors = [];
const launchOptions = {
  headless: true,
  args: [
    '--disable-background-timer-throttling',
    '--autoplay-policy=no-user-gesture-required',
    '--no-sandbox',
    '--disable-dev-shm-usage',
  ],
};
// Optional: point at a system Chrome so the smoke test need not download a browser.
if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) {
  launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
}
const browser = await chromium.launch(launchOptions);
const page = await browser.newPage({ viewport: { width: 1100, height: 920 } });
page.setDefaultTimeout(20000);
page.on('pageerror', (err) => errors.push(String(err)));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});

async function shot(name) {
  const stage = page.locator('#stage');
  await stage.screenshot({ path: `${outDir}/${name}.png` });
  console.log('shot', name);
}

async function state() {
  return page.evaluate(() => window.__TALON);
}

function installPilot() {
  return page.evaluate(() => {
    if (window.__pilot) return;
    window.__pilot = true;
    const canvas = document.getElementById('game');
    let firing = false;
    let bombLock = 0;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    function tick() {
      const g = window.__TALON;
      if (!g || g.mode !== 'playing' || !g.player) {
        firing = false;
      } else {
        const p = g.player;
        const field = g.playfield;
        let ax = 0;
        let ay = 0;
        for (const bullet of g.bullets) {
          if (bullet.friendly) continue;
          const dx = p.x - bullet.x;
          const dy = p.y - bullet.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          if (dist < 125) {
            const push = (125 - dist) / 125;
            ax += (dx / dist) * push;
            ay += (dy / dist) * push * 0.8;
          }
        }
        for (const enemy of g.enemies) {
          const dx = p.x - enemy.x;
          const dy = p.y - enemy.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          if (dist < 84) {
            const push = (84 - dist) / 84;
            ax += (dx / dist) * push * 1.5;
            ay += (dy / dist) * push * 1.5;
          }
        }
        let aimX = g.width / 2;
        let best = Infinity;
        const pool = g.boss ? [g.boss, ...g.enemies] : g.enemies;
        for (const enemy of pool) {
          if (enemy.y > p.y - 8) continue;
          const dist = Math.abs(enemy.x - p.x) + Math.max(0, p.y - enemy.y) * 0.12;
          if (dist < best) {
            best = dist;
            aimX = enemy.x;
          }
        }
        const dodging = Math.hypot(ax, ay) > 0.4;
        const destX = dodging ? p.x + ax * 150 : p.x + (aimX - p.x) * 0.7;
        const destY = field.bottom - 28 + ay * 70;
        const x = clamp(destX, field.left + 4, field.right - 4);
        const y = clamp(destY, field.top + 40, field.bottom);
        const rect = canvas.getBoundingClientRect();
        const sx = rect.left + (x / g.width) * rect.width;
        const sy = rect.top + (y / g.height) * rect.height;
        canvas.dispatchEvent(new MouseEvent('mousemove', {
          clientX: sx, clientY: sy, bubbles: true,
        }));
        if (!firing) {
          canvas.dispatchEvent(new MouseEvent('mousedown', {
            clientX: sx, clientY: sy, bubbles: true, button: 0,
          }));
          firing = true;
        }
        const threats = g.bullets.filter((bullet) => !bullet.friendly).length;
        if (p.shield < 45 && threats > 4 && g.run.bombs > 0 && performance.now() > bombLock) {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keyup', { key: 'b', bubbles: true }));
          bombLock = performance.now() + 1000;
        }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__TALON && window.__TALON.mode === 'attract');
  await page.waitForTimeout(600);
  const boot = await page.locator('#boot-error').getAttribute('hidden');
  if (boot === null) {
    const text = await page.locator('#boot-error').innerText();
    throw new Error(`boot error: ${text}`);
  }
  await shot('title');

  await page.click('#btn-start');
  await page.waitForFunction(() => window.__TALON && window.__TALON.mode === 'playing');
  await installPilot();

  const combatDeadline = Date.now() + 20000;
  let combatShot = false;
  while (!combatShot && Date.now() < combatDeadline) {
    const g = await state();
    if (g.mode === 'dead') break;
    if (g.kills >= 1 && g.time > 5 && g.enemies.length > 0) {
      await shot('combat');
      combatShot = true;
      break;
    }
    await page.waitForTimeout(200);
  }
  if (!combatShot) throw new Error(`never reached combat: ${JSON.stringify(await state())}`);

  let bossSeen = null;
  let bossShot = false;
  let retries = 0;
  const clearDeadline = Date.now() + 150000;
  while (Date.now() < clearDeadline) {
    const g = await state();
    if (g.mode === 'dead') {
      retries += 1;
      if (retries > 3) throw new Error('game over too many times before the boss');
      console.log('retry', retries, 'score', g.run.score);
      await page.click('#btn-retry');
      await page.waitForFunction(() => window.__TALON.mode === 'playing' && window.__TALON.time < 1);
      bossSeen = null;
      continue;
    }
    if (g.mode === 'cleared') break;
    if (g.boss && bossSeen == null) bossSeen = g.time;
    if (!bossShot && g.boss && g.boss.y > 100 && (g.boss.hp < g.boss.maxHp || (bossSeen != null && g.time - bossSeen > 2.2))) {
      await shot('boss');
      bossShot = true;
      console.log('boss', g.boss.name, 'hp', Math.round(g.boss.hp), 't', g.time.toFixed(1));
    }
    await page.waitForTimeout(250);
  }

  const cleared = await state();
  if (cleared.mode !== 'cleared') {
    throw new Error(`did not clear sector 1, mode=${cleared.mode} t=${cleared.time}`);
  }
  if (!bossShot) throw new Error('boss never appeared for a screenshot');
  console.log('cleared', cleared.levelName, 'kills', cleared.kills, 'money', cleared.run.money, 'retries', retries);

  await page.click('#btn-advance');
  await page.waitForSelector('#screen-shop:not([hidden])');
  const before = (await state()).run.money;
  const buy = page.locator('[data-action="buy"][data-id="twin"]');
  if (await buy.isDisabled()) throw new Error(`cannot afford twin lance with $${before}`);
  await buy.click();
  await page.waitForFunction(() => window.__TALON.run.weapon === 'twin' && window.__TALON.run.owned.includes('twin'));
  const after = await state();
  if (after.run.money >= before) throw new Error('money did not drop after the purchase');
  await shot('shop');
  console.log('bought twin', before, '->', after.run.money);

  await page.click('#btn-launch');
  await page.waitForFunction(() => window.__TALON.mode === 'playing' && window.__TALON.levelIndex === 1 && window.__TALON.time > 1.6);
  const level2 = await state();
  if (level2.levelName !== 'Glass Coast') throw new Error(`expected Glass Coast, got ${level2.levelName}`);
  if (level2.enemies.length < 1) throw new Error('level 2 spawned no enemies');
  console.log('level 2', level2.levelName, 'enemies', level2.enemies.length, 'weapon', level2.run.weapon);

  const visibleError = await page.locator('#boot-error').evaluate((node) => !node.hidden && node.textContent);
  if (visibleError) throw new Error(visibleError);
  if (errors.length) throw new Error(`page errors:\n${errors.join('\n')}`);
  console.log('playthrough ok');
} catch (err) {
  await page.screenshot({ path: `${outDir}/failure.png` }).catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await browser.close();
}
