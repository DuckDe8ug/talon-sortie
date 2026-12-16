#!/usr/bin/env node
/**
 * Build Talon Sortie for IPFS / a .brave domain.
 *
 *   npm run build:ipfs
 *
 * Talon Sortie has no bundler: the game is plain ES modules with relative
 * paths, so "building" means copying the runtime files into ipfs-dist/,
 * checking that nothing in them points at the site root or an outside host,
 * then packing the folder into a CAR and a zip and printing the root CID.
 *
 * Outputs (all git-ignored):
 *   ipfs-dist/                 the folder to upload or `ipfs add -r`
 *   ipfs-dist.car              the same folder as a CAR (root = directory CID)
 *   talon-sortie-ipfs.zip      the same folder zipped, files at the zip root
 */
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'ipfs-dist');
const carPath = path.join(root, 'ipfs-dist.car');
const zipPath = path.join(root, 'talon-sortie-ipfs.zip');
const RUNTIME = ['index.html', 'css', 'js'];

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', ...opts });
  if (res.error || res.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} failed${res.error ? ': ' + res.error.message : ''}`);
  }
  return res;
}

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files.sort();
}

// --- 1. copy runtime files -------------------------------------------------
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
for (const name of RUNTIME) {
  await cp(path.join(root, name), path.join(outDir, name), { recursive: true });
}

// --- 2. gateway-safety checks ---------------------------------------------
const problems = [];
const files = await walk(outDir);
for (const file of files) {
  const rel = path.relative(outDir, file);
  if (!/\.(html|css|m?js)$/.test(file)) continue;
  const text = await readFile(file, 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const where = `${rel}:${i + 1}`;
    // Root-absolute references in HTML attributes, CSS url(), and imports.
    if (/\b(src|href|action|poster)\s*=\s*["']\/(?!\/)/.test(line)) problems.push(`${where} root-absolute attribute`);
    if (/url\(\s*["']?\/(?!\/)/.test(line)) problems.push(`${where} root-absolute url()`);
    if (/\b(import|from)\s*\(?\s*["']\/(?!\/)/.test(line)) problems.push(`${where} root-absolute import`);
    if (/serviceWorker\s*\.\s*register/.test(line)) problems.push(`${where} service worker registration`);
    // External hosts: anything loaded over the network from another origin.
    const ext = line.match(/(?:src|href)\s*=\s*["']https?:\/\/[^"']+|url\(\s*["']?https?:\/\/[^)]+|@import\s+["']https?:\/\/[^"']+/);
    if (ext) problems.push(`${where} external resource ${ext[0]}`);
  });
}
const html = await readFile(path.join(outDir, 'index.html'), 'utf8');
if (!/ipfs-gateway-slash/.test(html)) problems.push('index.html is missing the trailing-slash fix for path gateways');
if (problems.length) {
  console.error('IPFS build check failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log(`copied ${files.length} files to ipfs-dist/ and passed the gateway-safety check`);

// --- 3. pack CAR -----------------------------------------------------------
await rm(carPath, { force: true });
const localCar = path.join(root, 'node_modules', '.bin', 'ipfs-car');
let carBin = localCar;
try { await stat(localCar); } catch { carBin = null; }
if (carBin) run(carBin, ['pack', 'ipfs-dist', '--output', 'ipfs-dist.car']);
else run('npx', ['--yes', 'ipfs-car@1', 'pack', 'ipfs-dist', '--output', 'ipfs-dist.car']);

const { CarReader } = await import('@ipld/car');
const reader = await CarReader.fromBytes(await readFile(carPath));
const roots = await reader.getRoots();
if (roots.length !== 1) throw new Error(`expected one CAR root, got ${roots.length}`);
const cid = roots[0].toString(); // CIDv1 base32 (bafy...)
if (!cid.startsWith('bafy')) throw new Error(`root CID is not CIDv1 base32: ${cid}`);
let blocks = 0;
for await (const _ of reader.blocks()) blocks += 1;

// --- 4. zip ----------------------------------------------------------------
await rm(zipPath, { force: true });
// Fixed timestamps keep the zip reproducible. Files sit at the zip root.
const fixed = new Date('2026-01-01T00:00:00');
const { utimes } = await import('node:fs/promises');
for (const f of files) await utimes(f, fixed, fixed);
await utimes(outDir, fixed, fixed);
run('python3', ['-c', `
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
    for base, dirs, names in os.walk(src):
        dirs.sort()
        for n in sorted(names):
            full = os.path.join(base, n)
            z.write(full, os.path.relpath(full, src))
`, outDir, zipPath]);

const carSize = (await stat(carPath)).size;
const zipSize = (await stat(zipPath)).size;
const summary = { cid, blocks, files: files.map((f) => path.relative(outDir, f)), carBytes: carSize, zipBytes: zipSize };
await writeFile(path.join(root, 'ipfs-build.json'), JSON.stringify(summary, null, 2) + '\n');

console.log('');
console.log(`Root CID:  ${cid}`);
console.log(`CAR:       ipfs-dist.car (${carSize} bytes, ${blocks} blocks)`);
console.log(`Zip:       talon-sortie-ipfs.zip (${zipSize} bytes)`);
console.log(`Folder:    ipfs-dist/`);
console.log('');
console.log(`Path gateway:      https://ipfs.io/ipfs/${cid}/`);
console.log(`Subdomain gateway: https://${cid}.ipfs.dweb.link/`);
