/**
 * audio.js
 *
 * All sound is synthesized. Nothing is sampled from another game.
 * A compressor keeps a volley of explosions from clipping the music,
 * which is a short square-wave ostinato — shareware-spare on purpose.
 *
 * Call unlock() from a click or key before expecting to hear anything.
 * Browsers suspend AudioContext until that gesture.
 */

const BASS = [110, 0, 110, 165, 0, 146, 0, 130, 110, 0, 98, 130, 0, 146, 110, 0];
const MEL = [0, 0, 330, 0, 392, 0, 330, 0, 0, 294, 0, 392, 0, 440, 0, 330];
const STEP = 60 / 104 / 2;

export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let muted = false;
  let bed = true;
  let nextNote = 0;
  let stepIndex = 0;
  let lastBoom = 0;
  let drone = null;
  let droneGain = null;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 8;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.12;
    master.connect(comp);
    comp.connect(ctx.destination);

    const seconds = 1;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;

    drone = ctx.createOscillator();
    drone.type = 'triangle';
    drone.frequency.value = 46;
    droneGain = ctx.createGain();
    droneGain.gain.value = 0;
    drone.connect(droneGain);
    droneGain.connect(master);
    drone.start();
    return ctx;
  }

  function tone(freq, dur, type, gain, delay = 0, slideTo = 0) {
    if (!ctx || muted || !freq) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp);
    amp.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, gain, delay = 0, freq = 900) {
    if (!ctx || muted || !noiseBuf) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function applyDrone() {
    if (!droneGain || !ctx) return;
    const level = !muted && bed ? 0.012 : 0;
    droneGain.gain.setTargetAtTime(level, ctx.currentTime, 0.05);
  }

  return {
    unlock() {
      try {
        ensure();
        if (ctx && ctx.state === 'suspended') ctx.resume();
        applyDrone();
      } catch (err) {
        console.warn('Audio unavailable', err);
      }
    },
    toggle() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.9;
      applyDrone();
      return muted;
    },
    isMuted() {
      return muted;
    },
    /** Music and engine drone. Off for pause and the wreck screen. */
    setBed(on) {
      bed = on;
      if (on && ctx) nextNote = ctx.currentTime + 0.05;
      applyDrone();
    },
    pump() {
      if (!ctx || !bed || muted) return;
      const now = ctx.currentTime;
      if (nextNote < now) nextNote = now + 0.04;
      while (nextNote < now + 0.28) {
        const i = stepIndex % BASS.length;
        if (BASS[i]) tone(BASS[i], STEP * 0.9, 'square', 0.016, nextNote - now);
        if (MEL[i]) tone(MEL[i], STEP * 0.7, 'triangle', 0.011, nextNote - now);
        if (stepIndex % 2 === 1) noise(0.03, 0.01, nextNote - now, 4800);
        stepIndex += 1;
        nextNote += STEP;
      }
    },
    shoot(kind) {
      if (kind === 'laser') tone(1480, 0.07, 'square', 0.035, 0, 520);
      else if (kind === 'missile') tone(240, 0.16, 'sawtooth', 0.04, 0, 70);
      else if (kind === 'plasma') {
        tone(160, 0.1, 'sine', 0.05, 0, 70);
        noise(0.09, 0.04, 0, 400);
      } else {
        noise(0.03, 0.035, 0, 2200);
        tone(720, 0.035, 'square', 0.02);
      }
    },
    explosion(scale = 1) {
      if (!ctx || muted) return;
      const now = ctx.currentTime;
      if (scale < 2 && now - lastBoom < 0.05) return;
      lastBoom = now;
      noise(0.16 + scale * 0.08, 0.07 + scale * 0.02, 0, 780 - scale * 90);
      tone(80, 0.18 + scale * 0.08, 'sine', 0.04 + scale * 0.01, 0, 40);
    },
    playerHit() {
      tone(180, 0.12, 'square', 0.06, 0, 50);
      noise(0.08, 0.04, 0, 400);
    },
    pickup() {
      tone(660, 0.07, 'square', 0.04);
      tone(880, 0.07, 'square', 0.04, 0.07);
      tone(1180, 0.1, 'square', 0.04, 0.14);
    },
    ui() {
      tone(620, 0.04, 'square', 0.03);
    },
    deny() {
      tone(140, 0.1, 'square', 0.04);
    },
    alarm() {
      tone(494, 0.16, 'square', 0.045);
      tone(330, 0.16, 'square', 0.045, 0.2);
      tone(494, 0.16, 'square', 0.045, 0.4);
      tone(330, 0.2, 'square', 0.045, 0.6);
    },
    bomb() {
      noise(0.45, 0.12, 0, 500);
      tone(120, 0.4, 'sine', 0.08, 0, 32);
    },
    fanfare() {
      tone(523, 0.1, 'square', 0.04);
      tone(659, 0.1, 'square', 0.04, 0.1);
      tone(784, 0.1, 'square', 0.04, 0.2);
      tone(1046, 0.18, 'square', 0.045, 0.3);
    },
  };
}
