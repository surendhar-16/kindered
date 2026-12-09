// Procedural Web Audio API soundscape & multi-channel relaxation mixer for Stillwater

export type SoundScaleId = 'dawn' | 'lotus' | 'zen' | 'night';

export const SOUND_SCALES: { id: SoundScaleId; label: string; freqs: number[] }[] = [
  {
    id: 'dawn',
    label: 'Morning Dew',
    freqs: [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0, 987.77],
  },
  {
    id: 'lotus',
    label: 'Warm Lotus',
    freqs: [220.0, 246.94, 293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99],
  },
  {
    id: 'zen',
    label: 'Bamboo Zen',
    freqs: [220.0, 246.94, 261.63, 329.63, 349.23, 440.0, 493.88, 523.25, 659.25, 698.46],
  },
  {
    id: 'night',
    label: 'Evening Rest',
    freqs: [196.0, 220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25],
  },
];

export interface SoundMixerState {
  chimes: number; // 0..1
  rain: number;   // 0..1
  breeze: number; // 0..1
  bowl: number;   // 0..1
  scale: SoundScaleId;
}

class PondAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private chimesGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private breezeGain: GainNode | null = null;
  private bowlGain: GainNode | null = null;

  private muted = false;
  private initialized = false;
  private mixer: SoundMixerState = {
    chimes: 0.78,
    rain: 0.0,
    breeze: 0.35,
    bowl: 0.12,
    scale: 'dawn',
  };

  public isMuted(): boolean {
    return this.muted;
  }

  public getMixer(): SoundMixerState {
    return { ...this.mixer };
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(nextMuted ? 0 : 0.76, now, 0.1);
    }
  }

  public updateMixer(patch: Partial<SoundMixerState>): void {
    this.mixer = { ...this.mixer, ...patch };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.chimesGain && patch.chimes !== undefined) {
      this.chimesGain.gain.setTargetAtTime(patch.chimes, now, 0.08);
    }
    if (this.rainGain && patch.rain !== undefined) {
      this.rainGain.gain.setTargetAtTime(patch.rain * 0.11, now, 0.15);
    }
    if (this.breezeGain && patch.breeze !== undefined) {
      this.breezeGain.gain.setTargetAtTime(patch.breeze * 0.09, now, 0.15);
    }
    if (this.bowlGain && patch.bowl !== undefined) {
      this.bowlGain.gain.setTargetAtTime(patch.bowl * 0.06, now, 0.2);
    }
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.76;
      this.masterGain.connect(this.ctx.destination);

      this.chimesGain = this.ctx.createGain();
      this.chimesGain.gain.value = this.mixer.chimes;
      this.chimesGain.connect(this.masterGain);

      // Soft stereo-feel feedback delay for musical water reflections
      this.delayNode = this.ctx.createDelay(1.0);
      this.delayNode.delayTime.value = 0.36;
      const delayFeedback = this.ctx.createGain();
      delayFeedback.gain.value = 0.3;
      const delayFilter = this.ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 1050;

      this.delayNode.connect(delayFilter);
      delayFilter.connect(delayFeedback);
      delayFeedback.connect(this.delayNode);
      delayFilter.connect(this.chimesGain);

      this.startAmbientLayers();
      this.initialized = true;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private startAmbientLayers(): void {
    if (!this.ctx || !this.masterGain) return;

    // Generate 4-second soft brown/pink noise buffer for breeze & rain
    const bufferSize = this.ctx.sampleRate * 4;
    const brownBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const brownData = brownBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      brownData[i] = lastOut * 2.1;
    }

    const pinkBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const pinkData = pinkBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pinkData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
      b6 = white * 0.115926;
    }

    // 1. Breeze layer with slow swaying LFO
    const breezeSrc = this.ctx.createBufferSource();
    breezeSrc.buffer = brownBuffer;
    breezeSrc.loop = true;

    const breezeFilter = this.ctx.createBiquadFilter();
    breezeFilter.type = 'lowpass';
    breezeFilter.frequency.value = 320;

    const breezeLfo = this.ctx.createOscillator();
    breezeLfo.frequency.value = 0.09; // ~11s slow swell
    const breezeLfoGain = this.ctx.createGain();
    breezeLfoGain.gain.value = 110;
    breezeLfo.connect(breezeLfoGain);
    breezeLfoGain.connect(breezeFilter.frequency);

    this.breezeGain = this.ctx.createGain();
    this.breezeGain.gain.value = this.mixer.breeze * 0.09;

    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(this.breezeGain);
    this.breezeGain.connect(this.masterGain);
    breezeSrc.start();
    breezeLfo.start();

    // 2. Rain-on-water layer
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = pinkBuffer;
    rainSrc.loop = true;

    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1350;
    rainFilter.Q.value = 0.45;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = this.mixer.rain * 0.11;

    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSrc.start();

    // 3. Warm Singing Bowl Drone layer (D3 + A3 soft harmonic shimmer)
    const droneOsc1 = this.ctx.createOscillator();
    const droneOsc2 = this.ctx.createOscillator();
    droneOsc1.type = 'sine';
    droneOsc1.frequency.value = 146.83; // D3
    droneOsc2.type = 'sine';
    droneOsc2.frequency.value = 220.0; // A3

    const droneMix1 = this.ctx.createGain();
    droneMix1.gain.value = 0.65;
    const droneMix2 = this.ctx.createGain();
    droneMix2.gain.value = 0.35;

    this.bowlGain = this.ctx.createGain();
    this.bowlGain.gain.value = this.mixer.bowl * 0.06;

    droneOsc1.connect(droneMix1);
    droneOsc2.connect(droneMix2);
    droneMix1.connect(this.bowlGain);
    droneMix2.connect(this.bowlGain);
    this.bowlGain.connect(this.masterGain);
    droneOsc1.start();
    droneOsc2.start();
  }

  private getScaleFreqs(): number[] {
    return SOUND_SCALES.find((s) => s.id === this.mixer.scale)?.freqs ?? SOUND_SCALES[0].freqs;
  }

  public playRippleNote(noteIndex: number, isLocal = true, strength = 1): void {
    if (this.muted || !this.initialized || !this.ctx || !this.chimesGain || !this.delayNode) return;
    const scale = this.getScaleFreqs();
    const now = this.ctx.currentTime;
    const freq = scale[((noteIndex % scale.length) + scale.length) % scale.length];

    const osc = this.ctx.createOscillator();
    const subOsc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(freq * 0.5, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1500, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 1.5);

    const peak = (isLocal ? 0.14 : 0.085) * Math.min(1.2, Math.max(0.5, strength));
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.024);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.24;

    osc.connect(filter);
    subOsc.connect(subGain);
    subGain.connect(filter);

    filter.connect(env);
    env.connect(this.chimesGain);
    env.connect(this.delayNode);

    osc.start(now);
    subOsc.start(now);
    osc.stop(now + 1.9);
    subOsc.stop(now + 1.9);
  }

  public playRaindropPlink(): void {
    if (this.muted || !this.initialized || !this.ctx || !this.chimesGain) return;
    if (this.mixer.rain < 0.05) return;
    const scale = this.getScaleFreqs();
    const freq = scale[5 + Math.floor(Math.random() * 5)] * 1.5;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.15, now + 0.08);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.018 * this.mixer.rain, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(env);
    env.connect(this.chimesGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playResonanceChord(): void {
    if (this.muted || !this.initialized || !this.ctx || !this.chimesGain || !this.delayNode) return;
    const scale = this.getScaleFreqs();
    const now = this.ctx.currentTime;
    const freqs = [scale[0], scale[3], scale[5], scale[6]];

    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.chimesGain || !this.delayNode) return;
      const start = now + idx * 0.06;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.075, start + 0.06);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 2.5);

      osc.connect(env);
      env.connect(this.chimesGain);
      env.connect(this.delayNode);
      osc.start(start);
      osc.stop(start + 2.6);
    });
  }

  public playLanternLit(): void {
    if (this.muted || !this.initialized || !this.ctx || !this.chimesGain || !this.delayNode) return;
    const scale = this.getScaleFreqs();
    const now = this.ctx.currentTime;
    const freqs = [scale[5], scale[7], scale[8]];

    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.chimesGain || !this.delayNode) return;
      const start = now + idx * 0.07;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1350;

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.065, start + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 2.2);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.chimesGain);
      env.connect(this.delayNode);
      osc.start(start);
      osc.stop(start + 2.3);
    });
  }

  public playWishLantern(): void {
    if (this.muted || !this.initialized || !this.ctx || !this.chimesGain || !this.delayNode) return;
    const scale = this.getScaleFreqs();
    const now = this.ctx.currentTime;
    const freqs = [scale[0], scale[2], scale[4], scale[5], scale[8]];

    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.chimesGain || !this.delayNode) return;
      const start = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.06, start + 0.05);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 2.8);

      osc.connect(env);
      env.connect(this.chimesGain);
      env.connect(this.delayNode);
      osc.start(start);
      osc.stop(start + 2.9);
    });
  }

  public playChime(): void {
    if (this.muted || !this.initialized || !this.ctx || !this.chimesGain || !this.delayNode) return;
    const scale = this.getScaleFreqs();
    const now = this.ctx.currentTime;
    const freqs = [scale[7], scale[9]];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.chimesGain || !this.delayNode) return;
      const start = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.055, start + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 1.9);

      osc.connect(env);
      env.connect(this.chimesGain);
      env.connect(this.delayNode);
      osc.start(start);
      osc.stop(start + 2.0);
    });
  }

  public playSessionBell(): void {
    if (this.muted || !this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const partials = [
      { freq: 293.66, amp: 0.16, dur: 4.5 },
      { freq: 587.33, amp: 0.07, dur: 3.4 },
      { freq: 880.0, amp: 0.035, dur: 2.5 },
    ];
    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.amp, now + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + p.dur + 0.1);
    }
  }
}

export const pondAudio = new PondAudioEngine();
