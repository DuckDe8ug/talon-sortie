/**
 * shop.js
 *
 * Hangar between sectors. Mutates the run object the sim already owns:
 * money, owned weapons, equipped id, bomb count, shield cap.
 * Rendering is DOM so a button is a button — the canvas stays the sortie.
 *
 * Prices live in config.js. This file decides the rules around them:
 * the issued machine gun cannot be sold, the last copy of a gun you
 * sell reverts the rack to it, and shield lattice has a rank cap.
 */

import { CONFIG } from './config.js';
import { formatNum } from './util.js';
import { paintShipPreview } from './ship.js';

function shieldPrice(run) {
  return Math.round(CONFIG.shop.shieldPrice * (1 + run.shieldRanks * 0.55));
}

function el(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content;
}

export function createShop(root, { onLaunch, audio }) {
  let run = null;
  let nextLevel = null;

  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !run) return;
    const { action, id } = button.dataset;
    if (action === 'launch') {
      onLaunch();
      return;
    }
    const changed = action === 'sell' ? sell(id) : acquire(id);
    if (changed) {
      audio?.ui();
      render();
    } else {
      audio?.deny();
    }
  });

  function acquire(id) {
    if (id === 'bombs') {
      const price = CONFIG.shop.bombPackPrice;
      if (run.money < price || run.bombs >= CONFIG.bomb.max) return false;
      run.money -= price;
      run.bombs = Math.min(CONFIG.bomb.max, run.bombs + CONFIG.shop.bombPackAmount);
      return true;
    }
    if (id === 'shield') {
      if (run.shieldRanks >= CONFIG.shop.shieldRanks) return false;
      const price = shieldPrice(run);
      if (run.money < price) return false;
      run.money -= price;
      run.shieldRanks += 1;
      run.maxShield += CONFIG.shop.shieldAmount;
      return true;
    }
    const spec = CONFIG.weapons[id];
    if (!spec) return false;
    if (run.owned.includes(id)) {
      run.weapon = id;
      return true;
    }
    if (run.money < spec.price) return false;
    run.money -= spec.price;
    run.owned.push(id);
    run.weapon = id;
    return true;
  }

  function sell(id) {
    const spec = CONFIG.weapons[id];
    if (!spec || spec.sell <= 0 || !run.owned.includes(id)) return false;
    run.owned = run.owned.filter((owned) => owned !== id);
    run.money += spec.sell;
    if (run.weapon === id) run.weapon = 'mg';
    return true;
  }

  function weaponRow(id) {
    const spec = CONFIG.weapons[id];
    const owned = run.owned.includes(id);
    const equipped = run.weapon === id;
    let action = '';
    if (equipped) {
      action = '<span class="tag">Equipped</span>';
    } else if (owned) {
      action = `<button type="button" data-action="buy" data-id="${id}">Equip</button>`;
    } else {
      const broke = run.money < spec.price;
      action = `<button type="button" data-action="buy" data-id="${id}" ${broke ? 'disabled' : ''}>Buy $${formatNum(spec.price)}</button>`;
    }
    const sellBtn = spec.sell > 0 && owned
      ? `<button type="button" class="ghost" data-action="sell" data-id="${id}">Sell $${formatNum(spec.sell)}</button>`
      : '';
    return `
      <article class="wep ${equipped ? 'is-equipped' : ''}">
        <h3><kbd>${spec.key}</kbd> ${spec.name}</h3>
        <div class="actions">${action}${sellBtn}</div>
        <p>${spec.blurb}</p>
      </article>
    `;
  }

  function render() {
    const price = shieldPrice(run);
    const shieldMaxed = run.shieldRanks >= CONFIG.shop.shieldRanks;
    const bombsFull = run.bombs >= CONFIG.bomb.max;
    const nextName = nextLevel ? nextLevel.name : 'the next sector';
    root.replaceChildren(el(`
      <div class="shop-scroll">
      <p class="kicker">Hangar bay</p>
      <h2>Refit before ${nextName}</h2>
      <p class="cash">Cash on hand <strong>$${formatNum(run.money)}</strong></p>
      <div class="preview">
        <canvas id="ship-preview" width="440" height="540" aria-label="Current jet loadout"></canvas>
        <p class="fine" id="ship-loadout"></p>
      </div>
      <p class="fine">Lives are reissued on launch. Shield fills to the new cap. Bombs you kept stay racked. Keys 1–4 swap guns in the air.</p>
      <div class="wep-list">
        ${CONFIG.weaponOrder.map(weaponRow).join('')}
      </div>
      <article class="wep">
        <h3>Quake bombs ×${CONFIG.shop.bombPackAmount}</h3>
        <div class="actions">
          <button type="button" data-action="buy" data-id="bombs" ${bombsFull || run.money < CONFIG.shop.bombPackPrice ? 'disabled' : ''}>
            ${bombsFull ? 'Rack full' : `Buy $${formatNum(CONFIG.shop.bombPackPrice)}`}
          </button>
        </div>
        <p>Clears the screen of trash and incoming fire. Bosses lose a chunk, not the fight. You carry ${run.bombs}.</p>
      </article>
      <article class="wep">
        <h3>Shield lattice +${CONFIG.shop.shieldAmount}</h3>
        <div class="actions">
          <button type="button" data-action="buy" data-id="shield" ${shieldMaxed || run.money < price ? 'disabled' : ''}>
            ${shieldMaxed ? 'Maxed' : `Buy $${formatNum(price)}`}
          </button>
        </div>
        <p>Cap is ${run.maxShield}${shieldMaxed ? '' : `, next cap ${run.maxShield + CONFIG.shop.shieldAmount}`}. Rank ${run.shieldRanks}/${CONFIG.shop.shieldRanks}.</p>
      </article>
      </div>
      <button type="button" class="primary launch" data-action="launch" id="btn-launch">Launch ${nextName}</button>
    `));
    const preview = root.querySelector('#ship-preview');
    const caption = root.querySelector('#ship-loadout');
    if (preview) {
      paintShipPreview(preview, run);
      // The panel may still be hidden on the first paint. Redo once it has a size.
      requestAnimationFrame(() => {
        if (root.querySelector('#ship-preview') === preview) paintShipPreview(preview, run);
      });
    }
    if (caption) {
      const names = run.owned.map((id) => CONFIG.weapons[id]?.short || id).join(' · ');
      const lattice = run.shieldRanks ? ` · lattice ${run.shieldRanks}` : '';
      caption.textContent = `${names} · ${run.bombs} bomb${run.bombs === 1 ? '' : 's'}${lattice}`;
    }
  }

  return {
    show(nextRun, level) {
      run = nextRun;
      nextLevel = level;
      render();
    },
  };
}
