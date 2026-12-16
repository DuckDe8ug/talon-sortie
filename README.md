# Talon Sortie

A vertical shoot 'em up in the browser. You fly a fighter up a scrolling sector, spend the cash you shoot out of the ground, and refit in the hangar before the next boss. The campaign is twenty sectors. The title screen remembers how far you have cleared and lets you launch any open sector.

The tone sits with 1990s vertical shareware shooters (the Raptor / Tyrian era). None of their art, audio, names, or levels are in this project. Ships are pixel maps, terrain is generated, and every sound is a few oscillators.

There is no build step.

## Run it

From this folder:

```bash
npx --yes serve . -l 8734
```

Then open [http://127.0.0.1:8734](http://127.0.0.1:8734).

`npm start` does the same thing. Any static server works (`python3 -m http.server 8734`). Opening `index.html` as a file works in browsers that allow ES modules on `file://`. Chrome does not, so use a server there.

Check that the sector data, enemy types, and sprite rows still agree:

```bash
node scripts/check-content.mjs
```

## Controls

| Input | Action |
| --- | --- |
| Arrow keys or WASD | Fly. Diagonals are not faster. |
| Mouse | The jet chases the cursor. A keypress takes the stick back until the mouse moves again. |
| Hold Space or the left mouse button | Fire the equipped weapon. |
| F | Toggle autofire. |
| B, Shift, or right-click | Quake bomb. Clears trash and incoming fire. Bosses lose a chunk. |
| 1–4, or Q / E | Swap owned weapons. |
| Esc or P | Pause. Esc again, or the Resume button, continues. |
| M | Mute music and effects. |
| ` | Tiny debug readout (FPS, clock, entity counts, hit circles). |

On a touch screen, drag on the playfield to fly and fire. Bomb and pause buttons sit on the glass.

You get three ships at the start of each sector. The shield soaks hits and trickles back if you stay clear. At zero the ship is lost. Cash, guns, and bombs carry across a retry; abandoning the run from the pause screen starts over.

## How a sortie is put together

```
index.html          placards (title, pause, debrief, hangar, wreck)
css/style.css
js/config.js        every tunable number
js/main.js          which placard is up
js/game.js          frame loop, collisions, the run (cash, lives, rack)
js/input.js         keys, mouse, touch
js/entities.js      enemy motion and guns
js/bosses.js        sector bosses
js/weapons.js       what the rack actually fires
js/levels.js        sectors as data
js/shop.js          hangar rules
js/renderer.js      one frame, HUD included
js/sprites.js       pixel maps baked to canvases
js/spriteData.js    the maps themselves
js/terrain.js       desert, ocean, city
js/shots.js         hostile round cap
js/audio.js         synth
js/util.js
```

`window.__TALON` is a plain snapshot of the sim (mode, clock, craft, cash). Useful while tuning. The game never reads it back.

## Add a weapon

1. Add a block to `CONFIG.weapons` in `js/config.js` (name, price, cooldown, damage, speed) and append its id to `CONFIG.weaponOrder`. Order is hangar order and the 1–4 keys.
2. Add a `fireXxx` function and a line in the `FIRE` map in `js/weapons.js`. Call `spawn(...)` with a `style` the renderer understands (`mg`, `laser`, `missile`, `plasma`) or add a branch in `drawBullet` in `js/renderer.js`. Shots should leave from `muzzleOffset(id)` so they match the module on the jet.
3. Add a part with the **same id** to `CONFIG.ship.parts` (`when: 'owned'`, `muzzles` in logical ship space) and a function in `SHIP_DRAW` in `js/ship.js`. Owning the weapon mounts the part; equipping it lights it.
4. Reload. The hangar lists `weaponOrder` by itself and the preview redraws. The issued machine gun is the one with `price: 0` and `sell: 0`; it cannot be sold, so the rack is never empty.

Homing is `homing: true` plus a `turn` rate in radians per second. `pierce: 1` means the round survives its first target. `splash` is a blast radius in pixels.

## Add an enemy

1. Add stats in `CONFIG.enemies`: `hp`, `speed`, `radius`, `score`, `money`, and if it shoots, `fireEvery`, `shotWindup`, `bulletSpeed`, `bulletDamage`, `touch`.
2. Draw a nose-up pixel map in `js/spriteData.js` (every row the same width; `.` is empty) and a palette plus a `META` entry in `js/sprites.js`. `flip: true` turns the nose down-screen. `flame` and `barrel` are optional.
3. Register the type in `ENEMY_TYPES` in `js/entities.js`. `behavior` is the default path (`sine`, `strafe`, `dive`, `hover`, `ground`). `shoot` is `aimed`, `spread`, `lob`, or `drift`. `ground: true` scrolls with the terrain. `frontOnly: true` means it will not fire at a jet that has flown past it.
4. Put the type on a wave in `js/levels.js`.

A wave's pattern overrides the path without a new type. A fighter on `dive-row` still has the fighter's gun.

Bosses are different on purpose: add a stat block, a sprite in `createSprites`, and a `tick` function in `js/bosses.js` on `BOSS_TYPES`. Boss ticks set `vx` / `vy` (the shared loop integrates them) and fire through `spawnEnemyBullet`.

## Add a sector

Push an object onto `LEVELS` in `js/levels.js`. There is a commented template at the bottom of that file. In short:

- `map` describes the ground. `biome` is one of the names in `BIOMES` (`desert`, `coast`, `tundra`, `ice`, `jungle`, `volcano`, `canyon`, `alpine`, `farm`, `industrial`, `night`, `swamp`, `archipelago`, `rig`, `salt`, `airbase`, `rail`, `dam`, `cloud`, `fortress`). `seed` keeps a retry looking identical. `road`, `shore`, and `wadi` are the wandering lines (see below). `threat` on a sector multiplies enemy hull, fire rate, and payout.
- `scrollSpeed` is the cruise. `bossScroll` is the slower pace once the boss is on the glass.
- `waves` is `{ t, pattern, type, count?, amp?, side?, xs?, at?, drop? }`. `t` is seconds from the start of the sector and must stay below `boss.t`.
- Patterns: `sine-row`, `dive-row`, `hover-row`, `strafe` (`side: 'left' | 'right'`), `ground`. A ground wave uses `at: 'road' | 'base' | 'shore'` so tanks sit on the highway and turrets sit on a town. `xs` still works as raw fractions. `drop: 'shield'` forces the first wreck to leave that pickup.
- `boss: { type, t }` names a key in `BOSS_TYPES`. The debrief after the last sector returns to base; a sector that isn't last opens the hangar.

`node scripts/check-content.mjs` will complain if a wave names a type, pattern, or anchor that does not exist, or if a sprite row is ragged.

## The jet

`js/ship.js` builds the player ship from `CONFIG.ship.parts`, in `order`. The fuselage, wings, engines, and cockpit are always on. A part whose id matches a weapon is drawn while that weapon is in `run.owned`, and drawn brighter while it is `run.weapon`. Bomb pylons are always there; the little bombs on them match `run.bombs` (up to six). Shield lattice appears once you have bought at least one rank, and gets another line per rank.

The carbon skin, gold canopy, weapon mounts, roundels, and the number 07 are painted once into an offscreen canvas at 3× or 4× the size you see (higher when the display has a larger device pixel ratio) and reused until the loadout changes. Ailerons, nav lights, wingtip vortices, the blue-core afterburner, the ion trail, and a smoke trail are drawn every frame. A sideways bank rolls the jet and slides a highlight across the spine. Below about 55% shield the plate picks up scorch; below 30% the jet also leaves smoke. Those are three cached plates, not a new bake every frame. The playfield blit turns smoothing on for that one image. The hurt circle does not grow with the artwork. The ground shadow is a blurred ellipse that stays under the jet when it banks.

The hangar paints the same jet, larger, into `#ship-preview`. Buying or selling calls that again, so the plate matches what you will fly.

Logical coordinates have the origin at the ship center and negative y toward the nose. `muzzles` and `nozzles` use that space. `display` in `CONFIG.ship` is the on-screen size in game pixels.

## The ground

`js/terrain.js` bakes the map in horizontal strips (`CONFIG.terrain.chunkHeight` pixels of travel) onto offscreen canvases as they are about to scroll in. A frame only blits those canvases, plus two cloud sheets at `cloudParallax` and `scudParallax`. Explosions call `scorch()`, which paints into the chunk that was on screen, so craters stay put without a per-frame decal list.

Dust Channel is `biome: 'desert'`: dunes, a dry wash (`wadi`), a dirt highway, scrub, rocks, and a roadside feature every `featureEvery` pixels — fuel stop, vehicle lot, town, or airstrip, then it repeats. Glass Coast is `biome: 'coast'`: open water, a foamed shoreline, beaches, a coast road, and inlets that cross the road as bridges. The same feature cycle runs there, with piers instead of airstrips, and the harbor gets denser the farther you fly (`length` is derived from the boss time).

Fuel stops and lots are not just paint. The chunk records props and the sim spawns them when that stretch of road reaches the glass:

| Prop | What it is |
| --- | --- |
| `car`, `truck` | Parked on the shoulder and in lots. Small cash. |
| `fuelpump` | The pump under the canopy. |
| `fueltank` | The cylinder beside the shop or on a pier. Big blast, hurts neighbors, leaves a hot scar. |
| `turret` | One per town, plus any you add in a wave. |

To move the highway, edit the level `map.road`: `bias` is a fraction of the screen width (desert), `inset` is pixels inland of the shore (coast), `wobble` is how far the knots swing, `span` is the distance between knots, `width` is the pavement. `shore` and `wadi` use the same idea. `inlets: true` makes every third shore span bite inland; if that bite crosses the road you get a bridge.

`CONFIG.terrain` is the global set: chunk size, how far ahead to prebuild (`lookahead`), crater cap, cloud speeds and opacity, and the smallest explosion that scars the dirt (`scorchMinScale`). Feature spacing defaults to `featureEvery` there and can be overridden per sector.

A new roadside kind is a branch in `paintSites` / `emitSite` in `terrain.js` (draw the pad, push `{ type, x, distance }` for anything that should pay out) plus an enemy stat block and a sprite. `distance` is pixels of travel from the start of the sector; the chunk and the prop share it, so the sprite stays on the pad as both scroll.
