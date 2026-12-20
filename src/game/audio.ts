export class Soundscape {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;
  private wind: AudioBufferSourceNode | null = null;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.master || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(muted ? 0 : 0.9, now, 0.03);
  }

  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.9;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.startWind();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  close(): void {
    try {
      this.wind?.stop();
    } catch {
      // Already stopped.
    }
    this.wind = null;
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
    this.master = null;
    this.noise = null;
  }

  plip(skipIndex: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const start = 900 + Math.min(18, skipIndex) * 38;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.42, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    gain.connect(master);
    for (const [type, level] of [
      ['sine', 1],
      ['triangle', 0.35],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(start, t);
      osc.frequency.exponentialRampToValueAtTime(type === 'sine' ? 400 : 360, t + 0.09);
      const voice = ctx.createGain();
      voice.gain.value = level;
      osc.connect(voice);
      voice.connect(gain);
      osc.start(t);
      osc.stop(t + 0.13);
    }
  }

  plunk(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, t);
    filter.frequency.exponentialRampToValueAtTime(80, t + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(t);
    source.stop(t + 0.3);

    const pop = ctx.createOscillator();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(180, t + 0.02);
    pop.frequency.exponentialRampToValueAtTime(70, t + 0.16);
    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.0001, t + 0.02);
    popGain.gain.exponentialRampToValueAtTime(0.28, t + 0.04);
    popGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    pop.connect(popGain);
    popGain.connect(master);
    pop.start(t + 0.02);
    pop.stop(t + 0.22);
  }

  whoosh(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280, t);
    filter.frequency.exponentialRampToValueAtTime(980, t + 0.12);
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.22, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(t);
    source.stop(t + 0.2);
  }

  chime(multiplier: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const root = 520 + multiplier * 40;
    this.tone(root, t, 0.28, 0.16, 'sine');
    this.tone(root * 1.25, t + 0.03, 0.24, 0.1, 'triangle');
  }

  target(kind: 'duck' | 'buoy' | 'lily'): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (kind === 'duck') {
      this.quack(t);
      this.quack(t + 0.09);
      return;
    }
    if (kind === 'lily') {
      this.tone(740, t, 0.22, 0.12, 'sine');
      this.tone(988, t + 0.05, 0.2, 0.08, 'sine');
      return;
    }
    this.tone(420, t, 0.16, 0.14, 'triangle');
    this.tone(640, t + 0.06, 0.18, 0.1, 'triangle');
  }

  private quack(time: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(560, time);
    osc.frequency.exponentialRampToValueAtTime(280, time + 0.08);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.16, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + 0.1);
  }

  private tone(
    freq: number,
    time: number,
    duration: number,
    level: number,
    type: OscillatorType,
  ): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(level, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  private noiseBuffer(): AudioBuffer {
    if (this.noise && this.ctx) return this.noise;
    const ctx = this.ctx;
    if (!ctx) throw new Error('audio');
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return buffer;
  }

  private startWind(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer();
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.035;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
    this.wind = source;
  }
}
