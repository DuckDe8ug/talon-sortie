/**
 * config.js
 *
 * Every tunable number for Talon Sortie lives here: movement, weapons,
 * enemy durability, economy, and HUD layout. Behavior (how a seeker turns,
 * how a boss telegraphs) lives next to the code that uses it, but the
 * values that decide "is this fun?" should be edited in this file.
 *
 * Money and score are separate. Money is the hangar currency; score is the
 * souvenir. Both are awarded on kill from the tables below.
 */

export const GAME = {
  title: 'TALON SORTIE',
  id: 'talon-sortie',
};

export const CONFIG = {
  width: 480,
  height: 720,
  /** Top status strip. The playfield starts below it. */
  hudTop: 34,
  /** Bottom cockpit strip. The playfield ends above it. */
  hudBottom: 58,

  player: {
    /** Keyboard speed, pixels per second. Diagonals are normalized. */
    speed: 280,
    /**
     * Mouse chase sharpness. Higher sticks the jet to the cursor
     * (the feel of a 90s mouse-controlled shmup) without teleporting.
     */
    mouseSharpness: 18,
    /** Hurt circle. Smaller than the sprite on purpose — wings are cosmetic. */
    radius: 9,
    maxShield: 100,
    /** Seconds after a hit before the shield trickles back. */
    regenDelay: 1.6,
    regenRate: 7,
    /** Ghost time after losing a life. Shots pass through. */
    invuln: 2.2,
    /** Ships issued at the start of each sector, including the one you fly. */
    lives: 3,
    startingBombs: 2,
    startingWeapon: 'mg',
    /** Max roll, in radians, while strafing. Kept small so the jet tips, not spins. */
    maxBank: 0.28,
  },

  /**
   * Player airframe. Parts are drawn in `order` by js/ship.js.
   * `always` parts are the jet itself. A part whose id matches a weapon
   * is mounted while that weapon is owned; `lit` (equipped) is brighter.
   * `muzzles` are logical offsets from the ship center (y negative = nose)
   * and are also where the bullets leave. `nozzles` are the afterburners.
   *
   * To add a module: append a part here and a draw function in SHIP_DRAW.
   */
  ship: {
    /** How big the jet is on the playfield, in game pixels. */
    display: { w: 58, h: 78 },
    /** Logical drawing space the part coordinates are in. */
    view: { w: 96, h: 120 },
    parts: [
      { id: 'wings', always: true, order: 0 },
      { id: 'engines', always: true, order: 1, nozzles: [[-10, 40], [10, 40]] },
      { id: 'fuselage', always: true, order: 2 },
      { id: 'cockpit', always: true, order: 3 },
      { id: 'mg', order: 4, when: 'owned', muzzles: [[-16, -12], [16, -12]] },
      { id: 'twin', order: 5, when: 'owned', muzzles: [[-38, 16], [38, 16]] },
      { id: 'missile', order: 6, when: 'owned', muzzles: [[-22, 8], [22, 8]] },
      { id: 'plasma', order: 7, when: 'owned', muzzles: [[0, -54]] },
      { id: 'bombs', order: 8, when: 'bombs' },
      { id: 'shield', order: 9, when: 'shield' },
    ],
  },

  bomb: {
    /** Trash enemies are removed outright. Bosses eat a flat chunk. */
    bossDamage: 85,
    cooldown: 0.5,
    max: 8,
  },

  pickup: {
    shieldAmount: 34,
    shieldChance: 0.2,
    bombChance: 0.045,
    moneyChance: 0.07,
    moneyAmount: 40,
    /** If a pickup can't be used (shield full, bomb rack full), pay this instead. */
    overflowMoney: 20,
    radius: 11,
  },

  /**
   * Weapon ids in the order shown in the hangar and on keys 1–4.
   * Adding a weapon: add a block here, a `fire` case in weapons.js,
   * and (if it needs a new projectile look) a style branch in renderer.js.
   */
  weaponOrder: ['mg', 'twin', 'missile', 'plasma'],

  weapons: {
    mg: {
      name: 'Vulcan MG',
      short: 'VULCAN',
      key: '1',
      price: 0,
      sell: 0,
      cooldown: 0.085,
      damage: 4,
      speed: 700,
      radius: 3,
      spread: 0.07,
      pierce: 0,
      life: 1.3,
      sfx: 'mg',
      blurb: 'Fast rounds with a little scatter. Issued to every pilot.',
    },
    twin: {
      name: 'Twin Lance',
      short: 'TWIN LANCE',
      key: '2',
      price: 300,
      sell: 150,
      cooldown: 0.12,
      damage: 4,
      speed: 840,
      radius: 3,
      pierce: 1,
      life: 1.15,
      sfx: 'laser',
      blurb: 'Paired beams. Each shot can cut a second target behind the first.',
    },
    missile: {
      name: 'Seeker Rack',
      short: 'SEEKER',
      key: '3',
      price: 560,
      sell: 280,
      cooldown: 0.46,
      damage: 22,
      speed: 310,
      radius: 5,
      pierce: 0,
      splash: 36,
      splashDamage: 11,
      turn: 3.6,
      life: 2.8,
      sfx: 'missile',
      blurb: 'A missile that turns toward air targets. Small blast on arrival.',
    },
    plasma: {
      name: 'Plasma Bore',
      short: 'PLASMA',
      key: '4',
      price: 860,
      sell: 430,
      cooldown: 0.27,
      damage: 16,
      speed: 490,
      radius: 7,
      pierce: 0,
      splash: 28,
      splashDamage: 8,
      life: 1.6,
      sfx: 'plasma',
      blurb: 'Heavy orbs. Slow to cycle, ugly to stand in front of.',
    },
  },

  shop: {
    bombPackPrice: 160,
    bombPackAmount: 2,
    shieldPrice: 260,
    shieldAmount: 25,
    shieldRanks: 3,
  },

  /**
   * Enemy stat blocks. Motion and firing patterns are selected in
   * entities.js / bosses.js; these numbers are what those patterns read.
   *
   * `speed` is along the behavior's main axis (usually downward).
   * `fireEvery` is seconds between shots. `shotWindup` is the telegraph.
   */
  enemies: {
    fighter: {
      name: 'Fighter',
      hp: 30,
      speed: 76,
      radius: 12,
      score: 120,
      money: 35,
      fireEvery: 1.55,
      shotWindup: 0.28,
      bulletSpeed: 155,
      bulletDamage: 11,
      touch: 16,
      freq: 2.1,
    },
    interceptor: {
      name: 'Interceptor',
      hp: 22,
      speed: 175,
      drift: 32,
      radius: 11,
      score: 140,
      money: 40,
      fireEvery: 1.2,
      shotWindup: 0.16,
      bulletSpeed: 165,
      bulletDamage: 11,
      touch: 14,
    },
    bomber: {
      name: 'Bomber',
      hp: 78,
      speed: 46,
      radius: 16,
      score: 240,
      money: 75,
      fireEvery: 1.75,
      shotWindup: 0.34,
      bulletSpeed: 100,
      bulletDamage: 16,
      touch: 20,
      freq: 1.2,
    },
    gunship: {
      name: 'Gunship',
      hp: 96,
      speed: 62,
      radius: 16,
      score: 300,
      money: 90,
      fireEvery: 1.25,
      shotWindup: 0.22,
      bulletSpeed: 160,
      bulletDamage: 12,
      touch: 20,
    },
    tank: {
      name: 'Tank',
      hp: 84,
      speed: 0,
      radius: 16,
      score: 180,
      money: 55,
      fireEvery: 1.85,
      shotWindup: 0.32,
      bulletSpeed: 145,
      bulletDamage: 12,
      touch: 14,
    },
    turret: {
      name: 'Turret',
      hp: 64,
      speed: 0,
      radius: 14,
      score: 160,
      money: 50,
      fireEvery: 1.4,
      shotWindup: 0.3,
      bulletSpeed: 180,
      bulletDamage: 12,
      touch: 10,
    },
    depot: {
      name: 'Depot',
      hp: 56,
      speed: 0,
      radius: 22,
      score: 100,
      money: 45,
      touch: 8,
    },
    // Roadside clutter. These don't shoot; the fuel tank is the one that cooks off.
    car: {
      name: 'Car',
      hp: 16,
      speed: 0,
      radius: 9,
      score: 50,
      money: 18,
      touch: 6,
    },
    truck: {
      name: 'Truck',
      hp: 34,
      speed: 0,
      radius: 12,
      score: 110,
      money: 42,
      touch: 10,
    },
    fuelpump: {
      name: 'Fuel Pump',
      hp: 24,
      speed: 0,
      radius: 10,
      score: 80,
      money: 32,
      touch: 8,
    },
    fueltank: {
      name: 'Fuel Tank',
      hp: 46,
      speed: 0,
      radius: 14,
      score: 260,
      money: 100,
      touch: 16,
    },
    boat: {
      name: 'Gunboat',
      hp: 70,
      speed: 0,
      radius: 14,
      score: 180,
      money: 60,
      fireEvery: 1.5,
      shotWindup: 0.28,
      bulletSpeed: 150,
      bulletDamage: 12,
      touch: 14,
    },
    train: {
      name: 'Rail Car',
      hp: 120,
      speed: 0,
      radius: 16,
      score: 220,
      money: 80,
      touch: 16,
    },
    sam: {
      name: 'SAM Site',
      hp: 90,
      speed: 0,
      radius: 14,
      score: 260,
      money: 90,
      fireEvery: 1.7,
      shotWindup: 0.4,
      bulletSpeed: 120,
      bulletDamage: 16,
      touch: 12,
    },
    heli: {
      name: 'Helicopter',
      hp: 64,
      speed: 54,
      radius: 14,
      score: 240,
      money: 80,
      fireEvery: 1.15,
      shotWindup: 0.2,
      bulletSpeed: 165,
      bulletDamage: 12,
      touch: 16,
    },
    aa: {
      name: 'AA Gun',
      hp: 72,
      speed: 0,
      radius: 13,
      score: 200,
      money: 70,
      fireEvery: 0.85,
      shotWindup: 0.16,
      bulletSpeed: 200,
      bulletDamage: 11,
      touch: 10,
    },
    armor: {
      name: 'Armor',
      hp: 110,
      speed: 0,
      radius: 15,
      score: 240,
      money: 85,
      fireEvery: 1.55,
      shotWindup: 0.3,
      bulletSpeed: 150,
      bulletDamage: 13,
      touch: 16,
    },
    duneWarden: {
      name: 'Dune Warden',
      hp: 640,
      speed: 0,
      radius: 34,
      score: 2500,
      money: 420,
      touch: 22,
      homeY: 150,
    },
    tidebreaker: {
      name: 'Tidebreaker',
      hp: 880,
      speed: 0,
      radius: 38,
      score: 4000,
      money: 520,
      touch: 24,
      homeY: 158,
    },
    frostWarden: { name: 'Frost Warden', hp: 760, speed: 0, radius: 34, score: 3200, money: 480, touch: 22, homeY: 148 },
    floeBreaker: { name: 'Floe Breaker', hp: 900, speed: 0, radius: 36, score: 3600, money: 520, touch: 22, homeY: 154 },
    canopyKing: { name: 'Canopy King', hp: 980, speed: 0, radius: 34, score: 4000, money: 560, touch: 22, homeY: 142 },
    ashTyrant: { name: 'Ash Tyrant', hp: 1100, speed: 0, radius: 36, score: 4400, money: 620, touch: 24, homeY: 150 },
    slotWarden: { name: 'Slot Warden', hp: 1200, speed: 0, radius: 34, score: 4800, money: 660, touch: 22, homeY: 146 },
    peakGuard: { name: 'Peak Guard', hp: 1100, speed: 0, radius: 34, score: 4600, money: 640, touch: 22, homeY: 140 },
    harvester: { name: 'Harvester', hp: 1240, speed: 0, radius: 38, score: 5000, money: 700, touch: 24, homeY: 156 },
    millwright: { name: 'Millwright', hp: 1320, speed: 0, radius: 36, score: 5400, money: 740, touch: 24, homeY: 148 },
    blackout: { name: 'Blackout', hp: 1400, speed: 0, radius: 34, score: 5800, money: 780, touch: 22, homeY: 144 },
    bogQueen: { name: 'Bog Queen', hp: 1360, speed: 0, radius: 36, score: 5600, money: 760, touch: 24, homeY: 160 },
    atoll: { name: 'Atoll', hp: 1500, speed: 0, radius: 38, score: 6200, money: 820, touch: 24, homeY: 152 },
    derrick: { name: 'Derrick', hp: 1560, speed: 0, radius: 38, score: 6600, money: 860, touch: 24, homeY: 150 },
    mirage: { name: 'Mirage', hp: 1500, speed: 0, radius: 34, score: 6400, money: 840, touch: 22, homeY: 146 },
    runway: { name: 'Runway', hp: 1680, speed: 0, radius: 36, score: 7000, money: 920, touch: 24, homeY: 142 },
    ironConsist: { name: 'Iron Consist', hp: 1760, speed: 0, radius: 40, score: 7400, money: 980, touch: 26, homeY: 154 },
    sluice: { name: 'Sluice', hp: 1800, speed: 0, radius: 38, score: 7600, money: 1000, touch: 24, homeY: 152 },
    stratus: { name: 'Stratus', hp: 1900, speed: 0, radius: 36, score: 8200, money: 1080, touch: 22, homeY: 136 },
    ironKeep: { name: 'Iron Keep', hp: 2200, speed: 0, radius: 40, score: 10000, money: 1400, touch: 26, homeY: 148 },
  },

  /** Hard cap so a bug can't fill the screen with enemy rounds. */
  maxEnemyBullets: 80,
  particleCap: 360,
  /**
   * Ground generation. Per-sector layout (where the road sits, which
   * biome) lives on the level `map` in levels.js. These are the knobs
   * that apply to every sector.
   */
  terrain: {
    /** Pixels of travel baked into one offscreen canvas. */
    chunkHeight: 256,
    /** How far above the screen to build, so a chunk exists before it enters. */
    lookahead: 480,
    /** How often a fuel stop, lot, town, strip, or pier is placed, in pixels of travel. */
    featureEvery: 176,
    /** Blast marks kept for chunks that haven't been built yet. Painted ones stay anyway. */
    maxCraters: 160,
    /** Smallest explosion scale that scars the ground. */
    scorchMinScale: 0.65,
    cloudParallax: 0.33,
    scudParallax: 0.56,
    cloudAlpha: 0.38,
    scudAlpha: 0.2,
    dustParallax: 1.35,
  },
  shakeDecay: 5.5,
};

/** Playable rectangle inside the HUD chrome. */
export function getPlayfield() {
  return {
    left: 18,
    right: CONFIG.width - 18,
    top: CONFIG.hudTop + 12,
    bottom: CONFIG.height - CONFIG.hudBottom - 14,
  };
}
