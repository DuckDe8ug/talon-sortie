/**
 * input.js
 *
 * Keyboard, mouse, and touch into one small state object the sim reads
 * once per frame. Keys the game cares about are preventDefault'd so the
 * page doesn't scroll under the canvas.
 *
 * Mouse position is converted from CSS pixels back to the 480×720
 * playfield. The ship chases that point; it is not a 1:1 teleport,
 * which keeps a fast flick from skipping through bullets.
 */

const BLOCK = new Set([
  'arrowleft', 'arrowright', 'arrowup', 'arrowdown',
  'a', 'w', 's', 'd', 'space', 'b', 'shift', 'f', 'm', 'q', 'e',
  'p', 'escape', '1', '2', '3', '4', '`',
]);

function normalize(e) {
  if (e.key === ' ' || e.code === 'Space') return 'space';
  if (e.key === 'Shift') return 'shift';
  if (e.key === 'Escape') return 'escape';
  if (e.key === 'Enter') return 'enter';
  return (e.key || '').toLowerCase();
}

export function createInput(canvas) {
  const down = new Set();
  const queued = new Set();
  const mouse = {
    x: canvas.width / 2,
    y: canvas.height * 0.78,
    down: false,
    rightQueued: false,
    over: false,
    moved: false,
  };
  let blurred = false;

  function pos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  function pointAt(e) {
    const p = pos(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.over = true;
    mouse.moved = true;
  }

  window.addEventListener('keydown', (e) => {
    const key = normalize(e);
    if (BLOCK.has(key)) e.preventDefault();
    if (!down.has(key)) queued.add(key);
    down.add(key);
  });

  window.addEventListener('keyup', (e) => {
    down.delete(normalize(e));
  });

  window.addEventListener('blur', () => {
    down.clear();
    mouse.down = false;
    blurred = true;
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('mousemove', (e) => pointAt(e));
  canvas.addEventListener('mouseleave', () => {
    mouse.over = false;
  });
  canvas.addEventListener('mousedown', (e) => {
    pointAt(e);
    if (e.button === 0) mouse.down = true;
    if (e.button === 2) mouse.rightQueued = true;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.down = false;
  });

  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    pointAt(e.changedTouches[0]);
    mouse.down = true;
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    pointAt(e.changedTouches[0]);
    mouse.down = true;
  }, { passive: false });

  canvas.addEventListener('touchend', (e) => {
    if (e.touches.length === 0) mouse.down = false;
  });

  return {
    mouse,
    isDown(key) {
      return down.has(key);
    },
    justPressed(key) {
      return queued.has(key);
    },
    /** Buttons outside the canvas (the mobile bomb key) inject a press. */
    pressVirtual(key) {
      queued.add(key);
    },
    consumeRight() {
      const had = mouse.rightQueued;
      mouse.rightQueued = false;
      return had;
    },
    consumeBlur() {
      const had = blurred;
      blurred = false;
      return had;
    },
    endFrame() {
      queued.clear();
      mouse.moved = false;
    },
    releasePointer() {
      mouse.down = false;
    },
    movementDown() {
      return down.has('arrowleft') || down.has('a')
        || down.has('arrowright') || down.has('d')
        || down.has('arrowup') || down.has('w')
        || down.has('arrowdown') || down.has('s');
    },
  };
}
