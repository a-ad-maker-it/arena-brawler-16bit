class RetroAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone({ freq = 220, endFreq = 110, dur = 0.08, type = 'square', gain = 0.08, delay = 0 }) {
    const ctx = this.unlock();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  hit() { this._tone({ freq: 260, endFreq: 75, dur: 0.09, type: 'square', gain: 0.09 }); }
  block() { this._tone({ freq: 520, endFreq: 680, dur: 0.07, type: 'triangle', gain: 0.08 }); }
  clash() {
    this._tone({ freq: 740, endFreq: 980, dur: 0.08, type: 'square', gain: 0.07 });
    this._tone({ freq: 980, endFreq: 520, dur: 0.1, type: 'square', gain: 0.06, delay: 0.06 });
  }
  pickup() { this._tone({ freq: 440, endFreq: 880, dur: 0.11, type: 'square', gain: 0.07 }); }
  heal() {
    this._tone({ freq: 523, endFreq: 659, dur: 0.09, type: 'triangle', gain: 0.08 });
    this._tone({ freq: 659, endFreq: 784, dur: 0.12, type: 'triangle', gain: 0.08, delay: 0.08 });
  }
  special() { this._tone({ freq: 180, endFreq: 920, dur: 0.24, type: 'sawtooth', gain: 0.08 }); }
  ko() { this._tone({ freq: 320, endFreq: 55, dur: 0.35, type: 'sawtooth', gain: 0.1 }); }
}

export const sfx = new RetroAudio();