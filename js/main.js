/**
 * main.js
 *
 * Screen machine around the canvas sim: title, pause, debrief, hangar,
 * wreck. The sim reports mode changes; this file decides which placard
 * covers the playfield. Enter confirms the placard that's up.
 */

import { createGame } from './game.js';
import { createShop } from './shop.js';
import { LEVELS } from './levels.js';
import { formatNum } from './util.js';

const canvas = document.getElementById('game');
const stage = document.getElementById('stage');
const overlay = document.getElementById('overlay');
const bootError = document.getElementById('boot-error');
const bestLine = document.getElementById('best-line');
const progressLine = document.getElementById('progress-line');
const sectorList = document.getElementById('sector-list');
const muteButton = document.getElementById('btn-mute');

const screens = {
  title: document.getElementById('screen-title'),
  pause: document.getElementById('screen-pause'),
  complete: document.getElementById('screen-complete'),
  shop: document.getElementById('screen-shop'),
  over: document.getElementById('screen-over'),
};

let active = 'title';
let finalSector = false;

function showBoot(message) {
  bootError.hidden = false;
  bootError.textContent = message;
}

window.addEventListener('error', (event) => {
  showBoot(event.message || 'The sortie failed to boot.');
});
window.addEventListener('unhandledrejection', (event) => {
  showBoot(String(event.reason?.message || event.reason || 'The sortie failed to boot.'));
});

let game;
try {
  game = createGame(canvas, {
    onMode(mode) {
      stage.classList.toggle('is-playing', mode === 'playing');
      if (mode === 'paused') show('pause');
      else if (mode === 'playing') show(null);
      else if (mode === 'attract') show('title');
      else syncBed();
    },
    onLevelComplete(summary) {
      finalSector = summary.isFinal;
      fillComplete(summary);
      show('complete');
      game.fanfare();
    },
    onGameOver(summary) {
      fillOver(summary);
      show('over');
    },
  });
} catch (err) {
  showBoot(err.message);
  throw err;
}

const shop = createShop(screens.shop, {
  audio: {
    ui: () => game.playUi(),
    deny: () => game.playDeny(),
  },
  onLaunch() {
    const next = game.getLevelIndex() + 1;
    game.unlockAudio();
    game.startLevel(next);
  },
});

function show(name) {
  active = name;
  overlay.hidden = !name;
  overlay.dataset.screen = name || '';
  for (const [id, node] of Object.entries(screens)) {
    node.hidden = id !== name;
  }
  const live = document.getElementById('live');
  if (name === 'title') live.textContent = 'Talon Sortie. Scramble when ready.';
  else if (name === 'pause') live.textContent = 'Paused.';
  else if (name === 'complete') live.textContent = finalSector ? 'Campaign clear.' : 'Sector clear.';
  else if (name === 'shop') live.textContent = 'Hangar bay.';
  else if (name === 'over') live.textContent = 'Ship down.';
  else live.textContent = '';
  syncBed();
  if (name === 'title') {
    refreshBest();
    renderSectors();
  }
}

function syncBed() {
  const mode = game.getMode();
  const quiet = active === 'pause' || active === 'over' || mode === 'paused' || mode === 'dead';
  game.setMusic(!quiet);
}

function refreshBest() {
  const best = game.getBest();
  bestLine.textContent = best > 0
    ? `Best score ${formatNum(best)}`
    : 'No sorties logged yet.';
}

function statRows(pairs) {
  return pairs.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('');
}

function fillComplete(summary) {
  document.getElementById('complete-kicker').textContent = summary.isFinal ? 'Campaign clear' : 'Sector clear';
  document.getElementById('complete-title').textContent = summary.levelName;
  document.getElementById('complete-brief').textContent = summary.brief;
  document.getElementById('complete-stats').innerHTML = statRows([
    ['Kills', formatNum(summary.kills)],
    ['Earned', `$${formatNum(summary.earned)}`],
    ['Score', formatNum(summary.score)],
    ['Best', formatNum(summary.best)],
  ]);
  const button = document.getElementById('btn-advance');
  button.textContent = summary.isFinal ? 'Return to base' : 'Enter hangar';
}

function fillOver(summary) {
  document.getElementById('over-stats').innerHTML = statRows([
    ['Sector', summary.levelName || '—'],
    ['Score', formatNum(summary.score)],
    ['Cash', `$${formatNum(summary.money)}`],
    ['Best', formatNum(summary.best)],
  ]);
}

function renderSectors() {
  const cleared = game.getProgress();
  progressLine.textContent = cleared <= 0
    ? 'No sectors cleared. Dust Channel is open.'
    : `${cleared} of ${LEVELS.length} cleared. Open sectors can be flown from here.`;
  sectorList.replaceChildren();
  LEVELS.forEach((level, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    const open = index <= cleared;
    button.disabled = !open;
    button.textContent = open
      ? `${level.code}  ${level.name}`
      : `${level.code}  ${level.name}  — locked`;
    button.addEventListener('click', () => launch(index));
    sectorList.appendChild(button);
  });
}

function launch(index) {
  game.unlockAudio();
  game.newRun();
  game.startLevel(index, { stipend: index > 0 });
}

function scramble() {
  launch(0);
}

function advance() {
  if (finalSector) {
    game.abandon();
    return;
  }
  const next = LEVELS[game.getLevelIndex() + 1];
  game.setMode('hangar');
  shop.show(game.getRun(), next);
  show('shop');
}

function retry() {
  game.unlockAudio();
  game.startLevel(game.getLevelIndex());
}

function resume() {
  if (game.getMode() === 'paused') game.setMode('playing');
}

function updateMuteLabel() {
  muteButton.textContent = game.isMuted() ? 'Sound off' : 'Sound on';
}

document.getElementById('btn-start').addEventListener('click', scramble);
document.getElementById('btn-resume').addEventListener('click', resume);
document.getElementById('btn-quit').addEventListener('click', () => game.abandon());
document.getElementById('btn-advance').addEventListener('click', advance);
document.getElementById('btn-retry').addEventListener('click', retry);
document.getElementById('btn-over-title').addEventListener('click', () => game.abandon());
muteButton.addEventListener('click', () => {
  game.unlockAudio();
  game.toggleMute();
  updateMuteLabel();
});
document.getElementById('btn-touch-pause').addEventListener('click', () => game.requestPause());
document.getElementById('btn-touch-bomb').addEventListener('click', () => game.requestBomb());

overlay.addEventListener('click', (event) => {
  if (event.target !== overlay) return;
  if (active === 'pause') resume();
});

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (event.key !== 'Enter' && !(event.code === 'Space' && active === 'title')) return;
  if (active === 'title') {
    event.preventDefault();
    scramble();
  } else if (active === 'pause') {
    event.preventDefault();
    resume();
  } else if (active === 'complete') {
    event.preventDefault();
    advance();
  } else if (active === 'shop') {
    event.preventDefault();
    const next = game.getLevelIndex() + 1;
    if (LEVELS[next]) {
      game.unlockAudio();
      game.startLevel(next);
    }
  } else if (active === 'over') {
    event.preventDefault();
    retry();
  }
});

window.addEventListener('pointerdown', () => game.unlockAudio(), { passive: true });

show('title');
updateMuteLabel();

if (new URLSearchParams(location.search).has('debug')) {
  window.__debugSkip = () => game.debugSkip();
  window.__startSector = (index) => launch(index);
}
