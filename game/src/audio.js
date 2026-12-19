// Procedural WebAudio sound: a propeller engine hum that follows throttle
// and airspeed, wind rush, ring chimes, stall warning and landing thuds.
// Nothing is loaded; the context starts on the pilot's first interaction.

export function createFlightAudio() {
  let ctx = null;
  let engineOsc = null, engineGain = null, engineFilter = null;
  let windSource = null, windGain = null, windFilter = null;
  let lastWarningAt = 0;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    ctx = new AudioCtor();

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter).connect(windGain).connect(ctx.destination);
    windSource.start();
    return true;
  }

  function tone(freq, when, duration, volume, type) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(volume, when + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(when);
    osc.stop(when + duration + 0.05);
  }

  return {
    startOnGesture() { ensureStarted(); },
    updateEngine(plane, flying) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const rpm = flying ? 42 + plane.throttle * 78 + plane.speed * 0.28 : 0;
      engineOsc.frequency.setTargetAtTime(rpm, now, 0.08);
      engineFilter.frequency.setTargetAtTime(320 + plane.throttle * 760, now, 0.1);
      engineGain.gain.setTargetAtTime(flying ? 0.028 + plane.throttle * 0.05 : 0, now, 0.12);
      windFilter.frequency.setTargetAtTime(420 + plane.speed * 11, now, 0.15);
      windGain.gain.setTargetAtTime(
        flying && !plane.onGround ? Math.min(0.075, plane.speed * 0.00085) : 0, now, 0.2);
    },
    ringChime(combo) {
      if (!ctx) return;
      const base = 660 + Math.min(combo, 6) * 60;
      tone(base, ctx.currentTime, 0.32, 0.11);
      tone(base * 1.5, ctx.currentTime + 0.09, 0.42, 0.1);
    },
    checkpointBlip() {
      if (!ctx) return;
      tone(880, ctx.currentTime, 0.16, 0.09, 'triangle');
      tone(1174, ctx.currentTime + 0.08, 0.2, 0.08, 'triangle');
    },
    cargoAway() {
      if (!ctx) return;
      tone(520, ctx.currentTime, 0.14, 0.07, 'triangle');
      tone(390, ctx.currentTime + 0.1, 0.2, 0.06, 'triangle');
    },
    stallWarning() {
      if (!ctx) return;
      const now = performance.now();
      if (now - lastWarningAt < 620) return;
      lastWarningAt = now;
      tone(1180, ctx.currentTime, 0.13, 0.055, 'square');
    },
    touchdownThud(hard) {
      if (!ctx) return;
      tone(hard ? 58 : 74, ctx.currentTime, hard ? 0.5 : 0.3, hard ? 0.24 : 0.13, 'sine');
    },
    crashNoise() {
      if (!ctx) return;
      tone(46, ctx.currentTime, 0.9, 0.3, 'sawtooth');
      tone(92, ctx.currentTime + 0.05, 0.7, 0.18, 'square');
    },
    fanfare() {
      if (!ctx) return;
      const notes = [523, 659, 784, 1046];
      notes.forEach((freq, i) => tone(freq, ctx.currentTime + i * 0.13, 0.5, 0.1, 'triangle'));
    },
  };
}
