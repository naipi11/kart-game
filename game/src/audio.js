// audio.js — every sound is synthesized with WebAudio; no audio files.
// A tiny step-sequencer plays a bouncy candy-pop loop (bass + lead + hats)
// and one-shot effects cover countdown, items, collisions and fanfares.
// The context is created lazily on the first user gesture, per browser
// autoplay rules, and M toggles mute.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.musicTimer = null;
    this.step = 0;
    this.nextStepTime = 0;
    this.tempo = 132; // bpm, eighth notes
    this.engineOsc = null;
    this.engineGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone(freq, dur, { type = 'square', vol = 0.16, slide = 0, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, { vol = 0.12, freq = 1200, delay = 0, q = 0.8 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
  }

  click() { this.tone(880, 0.07, { type: 'triangle', vol: 0.14 }); }
  hover() { this.tone(1320, 0.04, { type: 'sine', vol: 0.05 }); }
  countBeep(final) {
    this.tone(final ? 1046 : 523, final ? 0.5 : 0.22, { type: 'square', vol: 0.18 });
    if (final) this.tone(1568, 0.5, { type: 'triangle', vol: 0.12, delay: 0.02 });
  }
  coin() {
    this.tone(1318, 0.08, { type: 'square', vol: 0.1 });
    this.tone(1760, 0.16, { type: 'square', vol: 0.1, delay: 0.07 });
  }
  pickup() {
    [659, 880, 1174].forEach((f, i) => this.tone(f, 0.12, { type: 'triangle', vol: 0.14, delay: i * 0.06 }));
  }
  rouletteTick() { this.tone(1560, 0.03, { type: 'square', vol: 0.05 }); }
  boost() {
    this.noise(0.5, { vol: 0.16, freq: 700 });
    this.tone(220, 0.45, { type: 'sawtooth', vol: 0.08, slide: 660 });
  }
  rocketLaunch() {
    this.noise(0.7, { vol: 0.14, freq: 1800 });
    this.tone(400, 0.6, { type: 'sawtooth', vol: 0.07, slide: 1200 });
  }
  explosion() {
    this.noise(0.45, { vol: 0.22, freq: 300, q: 0.5 });
    this.tone(120, 0.4, { type: 'sine', vol: 0.22, slide: -70 });
  }
  spin() {
    this.tone(900, 0.55, { type: 'square', vol: 0.1, slide: -650 });
  }
  slip() {
    this.tone(500, 0.3, { type: 'sine', vol: 0.12, slide: 700 });
  }
  bump() {
    this.noise(0.12, { vol: 0.14, freq: 500 });
    this.tone(180, 0.12, { type: 'triangle', vol: 0.14, slide: -60 });
  }
  shieldUp() {
    this.tone(784, 0.25, { type: 'sine', vol: 0.13, slide: 392 });
  }
  shieldPop() {
    this.tone(1174, 0.2, { type: 'sine', vol: 0.14, slide: -500 });
    this.noise(0.15, { vol: 0.08, freq: 2400 });
  }
  magnet() {
    this.tone(330, 0.4, { type: 'triangle', vol: 0.12, slide: 330 });
  }
  lapJingle(finalLap) {
    const notes = finalLap ? [784, 988, 1175, 1568] : [659, 880, 1046];
    notes.forEach((f, i) => this.tone(f, 0.18, { type: 'square', vol: 0.11, delay: i * 0.1 }));
  }
  fanfare() {
    const seq = [523, 659, 784, 1046, 784, 1046, 1318];
    seq.forEach((f, i) => {
      this.tone(f, 0.32, { type: 'square', vol: 0.13, delay: i * 0.16 });
      this.tone(f / 2, 0.32, { type: 'triangle', vol: 0.1, delay: i * 0.16 });
    });
  }
  wrongWay() { this.tone(392, 0.16, { type: 'square', vol: 0.08 }); }

  // ---- engine hum: one sawtooth whose pitch follows player speed ----
  engineStart() {
    if (!this.ctx || this.engineOsc) return;
    this.engineOsc = this.ctx.createOscillator();
    this.engineGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 70;
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
  }

  engineUpdate(speedRatio, racing) {
    if (!this.engineOsc) return;
    const t = this.ctx.currentTime;
    const target = racing ? 65 + Math.abs(speedRatio) * 165 : 55;
    this.engineOsc.frequency.setTargetAtTime(target, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.035 : 0.012, t, 0.1);
  }

  engineStop() {
    if (!this.engineOsc) return;
    try { this.engineOsc.stop(); } catch { /* already stopped */ }
    this.engineOsc = null;
    this.engineGain = null;
  }

  // ---- music: 32 eighth-note steps, I–V–vi–IV in C, candy-pop lead ----
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.step = 0;
    this.nextStepTime = this.ctx.currentTime + 0.06;
    const bassRoots = [130.81, 98.0, 110.0, 87.31]; // C3 G2 A2 F2
    const chords = [
      [261.63, 329.63, 392.0], [246.94, 293.66, 392.0],
      [220.0, 261.63, 329.63], [174.61, 220.0, 261.63],
    ];
    const leadPattern = [0, -1, 2, -1, 1, -1, 2, 0, 0, -1, 2, -1, 1, 2, -1, -1,
                         0, -1, 2, -1, 1, -1, 2, 0, 2, 1, 0, -1, 1, -1, -1, -1];
    const schedule = () => {
      if (!this.ctx) return;
      const stepDur = 60 / this.tempo / 2;
      while (this.nextStepTime < this.ctx.currentTime + 0.18) {
        const delay = Math.max(0, this.nextStepTime - this.ctx.currentTime);
        const bar = Math.floor(this.step / 8) % 4;
        const inBar = this.step % 8;
        if (inBar % 2 === 0) {
          this.tone(bassRoots[bar] * (inBar === 6 ? 1.5 : 1), stepDur * 1.8,
            { type: 'triangle', vol: 0.16, delay });
        }
        const leadIdx = leadPattern[this.step % 32];
        if (leadIdx >= 0) {
          this.tone(chords[bar][leadIdx] * 2, stepDur * 0.95,
            { type: 'square', vol: 0.045, delay });
        }
        if (inBar % 2 === 1) this.noise(0.03, { vol: 0.025, freq: 7000, delay });
        if (inBar === 0 || inBar === 4) this.noise(0.09, { vol: 0.05, freq: 180, q: 0.6, delay });
        this.step++;
        this.nextStepTime += stepDur;
      }
    };
    schedule();
    this.musicTimer = setInterval(schedule, 90);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
}
