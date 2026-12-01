// Synthesised sound for EMBERVALE: every effect is built from WebAudio oscillators and
// filtered noise at run time. No audio files, no network — the game stays fully offline.
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let rainGain = null;
  let fireGain = null;
  let rainSrc = null;
  let fireSrc = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      startLoops();
      return true;
    } catch {
      return false;
    }
  }

  function noiseBuffer(seconds = 2) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function startLoops() {
    // Rain: looped white noise through a high-pass, quiet until it rains.
    const rainBuf = noiseBuffer(2);
    rainSrc = ctx.createBufferSource();
    rainSrc.buffer = rainBuf; rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass'; rainFilter.frequency.value = 1200;
    rainGain = ctx.createGain(); rainGain.gain.value = 0;
    rainSrc.connect(rainFilter); rainFilter.connect(rainGain); rainGain.connect(master);
    rainSrc.start();
    // Fire: looped brown-ish noise through a low-pass, quiet until near a campfire.
    fireSrc = ctx.createBufferSource();
    fireSrc.buffer = rainBuf; fireSrc.loop = true; fireSrc.playbackRate.value = 0.4;
    const fireFilter = ctx.createBiquadFilter();
    fireFilter.type = 'lowpass'; fireFilter.frequency.value = 420;
    fireGain = ctx.createGain(); fireGain.gain.value = 0;
    fireSrc.connect(fireFilter); fireFilter.connect(fireGain); fireGain.connect(master);
    fireSrc.start();
  }

  function tone(freq, dur, type = 'sine', vol = 0.25, slideTo = null, delay = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, vol, filterFreq, type = 'lowpass', delay = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(Math.max(0.1, dur));
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  return {
    ensure,
    get muted() { return muted; },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
    },
    chop() { noiseBurst(0.09, 0.5, 900); tone(140, 0.08, 'triangle', 0.3, 70); },
    rockHit() { noiseBurst(0.07, 0.45, 2400, 'bandpass'); tone(320, 0.06, 'square', 0.12, 180); },
    pickup() { tone(660, 0.09, 'sine', 0.22); tone(990, 0.12, 'sine', 0.2, null, 0.07); },
    eat() { tone(300, 0.08, 'triangle', 0.25, 180); tone(260, 0.1, 'triangle', 0.22, 150, 0.1); },
    drink() { tone(500, 0.12, 'sine', 0.18, 700); tone(700, 0.14, 'sine', 0.15, 900, 0.12); },
    hurt() { tone(220, 0.18, 'sawtooth', 0.3, 90); noiseBurst(0.12, 0.3, 500); },
    wolfHit() { noiseBurst(0.1, 0.4, 1400, 'bandpass'); tone(180, 0.12, 'square', 0.2, 90); },
    wolfDie() { tone(320, 0.5, 'sawtooth', 0.25, 60); },
    growl() { tone(70, 0.7, 'sawtooth', 0.22, 45); noiseBurst(0.6, 0.14, 300); },
    craft() { tone(520, 0.08, 'triangle', 0.22); tone(660, 0.08, 'triangle', 0.22, null, 0.08); tone(880, 0.16, 'triangle', 0.22, null, 0.16); },
    build() { noiseBurst(0.15, 0.4, 700); tone(180, 0.12, 'triangle', 0.25, 120); tone(240, 0.14, 'triangle', 0.22, null, 0.1); },
    uiClick() { tone(800, 0.05, 'sine', 0.15); },
    daySting() { tone(392, 0.25, 'triangle', 0.2); tone(523, 0.3, 'triangle', 0.2, null, 0.18); tone(659, 0.4, 'triangle', 0.18, null, 0.36); },
    nightSting() { tone(220, 0.4, 'triangle', 0.2); tone(174, 0.5, 'triangle', 0.2, 110, 0.2); },
    thunder() { noiseBurst(1.8, 0.5, 120); noiseBurst(1.2, 0.35, 90, 'lowpass', 0.25); },
    gameOver() { tone(330, 0.4, 'triangle', 0.22, 220); tone(262, 0.5, 'triangle', 0.22, 175, 0.35); tone(196, 0.9, 'triangle', 0.2, 130, 0.7); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.2, null, i * 0.16)); },
    setRain(level) { if (rainGain) rainGain.gain.setTargetAtTime(muted ? 0 : level * 0.16, ctx.currentTime, 0.4); },
    setFire(level) { if (fireGain) fireGain.gain.setTargetAtTime(muted ? 0 : level * 0.22, ctx.currentTime, 0.3); },
  };
}
