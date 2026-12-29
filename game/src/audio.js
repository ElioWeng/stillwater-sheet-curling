// Synthesised rink sound: the rumble of a sliding stone, the clack of granite,
// brush strokes, and a small crowd that reacts to the score. No audio files.
export function createAudio() {
  let ctx = null;
  let master = null;
  let slideGain = null;
  let slideFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return false; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
    // Looping filtered noise = stone on pebbled ice, gain follows stone speed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer; source.loop = true;
    slideFilter = ctx.createBiquadFilter();
    slideFilter.type = 'bandpass'; slideFilter.frequency.value = 420; slideFilter.Q.value = 0.7;
    slideGain = ctx.createGain(); slideGain.gain.value = 0;
    source.connect(slideFilter).connect(slideGain).connect(master);
    source.start();
    return true;
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (!ensure()) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(g).connect(master);
    osc.start(); osc.stop(ctx.currentTime + dur + 0.02);
  }

  function noiseBurst(dur, freq, gain, q = 1) {
    if (!ensure()) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const source = ctx.createBufferSource(); source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    source.connect(filter).connect(g).connect(master);
    source.start();
  }

  return {
    unlock: ensure,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.85;
      return muted;
    },
    /** speed 0..~450 px/s of the fastest stone; sweeping brightens the rumble. */
    setSlide(speed, sweeping) {
      if (!ctx || !slideGain) return;
      const target = Math.min(0.32, speed / 1400) * (sweeping ? 1.35 : 1);
      slideGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      slideFilter.frequency.setTargetAtTime(340 + speed * 1.1 + (sweeping ? 260 : 0), ctx.currentTime, 0.1);
    },
    clack(strength) {
      const s = Math.min(1, strength / 260);
      noiseBurst(0.09, 2400, 0.12 + s * 0.5, 2.2);
      tone(1180 + s * 700, 0.07, 'triangle', 0.05 + s * 0.16);
    },
    sweepStroke() { noiseBurst(0.13, 1500, 0.07, 0.8); },
    release() { tone(520, 0.16, 'sine', 0.08, 340); noiseBurst(0.2, 700, 0.05, 0.7); },
    ui() { tone(760, 0.06, 'sine', 0.05); },
    score(points) {
      const notes = [523, 659, 784, 1047];
      notes.slice(0, 2 + Math.min(2, points)).forEach((f, i) => {
        setTimeout(() => tone(f, 0.34, 'triangle', 0.12), i * 130);
      });
      noiseBurst(0.9, 900, 0.1 + points * 0.03, 0.4); // crowd swell
    },
    concede() { tone(392, 0.4, 'triangle', 0.1, 262); },
  };
}
