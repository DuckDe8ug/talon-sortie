# Publishing Talon Sortie on IPFS and a .brave domain

Talon Sortie is a static site: `index.html`, `css/` and `js/`, with no server
and no build step. That makes it a good fit for IPFS, which is where a
`.brave` domain (registered through Unstoppable Domains) points.

## 1. Build

```sh
npm run build:ipfs
```

This copies the game into `ipfs-dist/`, checks it for root-absolute paths,
outside hosts and service workers, packs the folder into `ipfs-dist.car`,
zips it as `talon-sortie-ipfs.zip` (files at the zip root), and prints the
root CID, for example:

```
Root CID:  bafybeicju2hrgaak5rcsz5pcxlkqd3ldjaxvgjiktkng2tb42cetyxeify
```

The CID is a CIDv1 in base32 (starts with `bafy`). It is the CID of the
**folder**, so `index.html` is served at the root of it. Packing uses
`ipfs-car` through `npx`, so no IPFS daemon is needed. If `ipfs-car` is not
installed locally, `npx` downloads it. The result matches
`ipfs add -r --cid-version=1 ipfs-dist` from kubo.

To test the build the way a gateway serves it:

```sh
npm install --no-save playwright   # once, only for the test
npm run test:ipfs                  # serves ipfs-dist under /ipfs/<CID>/ in headless Chrome
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` if Playwright's own
browser is not installed.

### Why the build is gateway-safe

- Every path in the game is relative (`css/style.css`, `js/main.js`,
  `./util.js`), so it works under `/ipfs/<CID>/` as well as at a domain root.
- Path gateways such as `https://ipfs.io/ipfs/<CID>` sometimes serve the page
  without the trailing slash. Relative links would then resolve to
  `/ipfs/css/...`. A small inline script in `index.html` loads the stylesheet
  and the entry module from `/ipfs/<CID>/` in that case. On a normal host it
  changes nothing.
- There is no routing, no CDN, no web fonts (only system fonts) and no
  service worker.
- Saved progress uses `localStorage` inside `try/catch`, so the game still
  runs if storage is blocked.

## 2. Upload to IPFS

Pick one.

**Pinata, Fleek or Storacha (hosted pinning).** Create an account and upload
the folder `ipfs-dist/`, the zip, or the CAR. If you upload the zip, make
sure the service unpacks it as a folder and does not wrap it in an extra
top-level directory. If you upload the CAR, the service should keep the CAR's
root. Afterwards compare the CID the service shows with the one
`npm run build:ipfs` printed. If they differ, the upload was wrapped or
repackaged, and the site will show a directory listing or a 404.

**Your own Artix server (kubo).**

```sh
sudo pacman -S kubo          # or install kubo from the AUR / upstream tarball
ipfs init                    # once
sudo ln -s /etc/runit/sv/ipfs /run/runit/service/   # if you run the daemon as a service
# or just: ipfs daemon &
ipfs dag import ipfs-dist.car        # imports and pins the CAR
# or, from the folder:
ipfs add -r --cid-version=1 ipfs-dist
```

A home node only serves content while it is online and reachable. For a
public site, also pin it with a pinning service, or keep the server up.

Check it before touching the domain:

- `https://ipfs.io/ipfs/<CID>/`
- `https://<CID>.ipfs.dweb.link/`
- `ipfs://<CID>/` in Brave

The first load through a public gateway can take a while while the gateway
finds the content.

## 3. Point the .brave domain at it

1. Sign in at <https://unstoppabledomains.com> and open **My Domains**.
2. Select your `.brave` domain and open its website / IPFS settings.
3. Paste the root CID (the `bafy...` string, without `ipfs://` or a gateway
   URL) and save. Unstoppable Domains covers the network fee for the update.
4. Wait a few minutes, then open `yourname.brave` in Brave.

Until a site is set, the domain shows the default ud.me profile page.
Browsers other than Brave do not resolve `.brave` directly. Share a gateway
link such as `https://ipfs.io/ipfs/<CID>/` with those visitors.

## 4. Updating

Each change produces a new CID, because IPFS addresses content by its hash.

1. Change the game.
2. Run `npm run build:ipfs` and note the new root CID.
3. Upload the new `ipfs-dist/` or CAR.
4. Paste the new CID into the same Unstoppable Domains website setting.

The domain name stays the same. Saved progress (cleared sectors, best score)
is stored per site origin in the browser, so it carries over between
versions on the same domain.

## 5. Removing old versions

Old versions stay reachable only while someone keeps them pinned. After an
update, unpin the previous CID:

```sh
ipfs pin ls --type=recursive     # list what your node pins
ipfs pin rm <OLD_CID>
ipfs repo gc                     # delete the unpinned blocks and free the space
```

On Pinata, Fleek or Storacha, delete (unpin) the old upload in the dashboard.

You cannot delete copies that other people or gateway caches already have,
and the domain's record history is public. Treat everything you publish as
public, and never put keys or private data in the build.

## IPNS (optional)

IPNS gives a fixed name that can be re-pointed to new CIDs
(`ipfs name publish <CID>`), so the domain setting would not need editing
for each update. Check that Unstoppable Domains accepts an IPNS name for
`.brave` before relying on it. Pasting the new CID for each update always
works.
