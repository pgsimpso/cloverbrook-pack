import { TimePhase, WeatherType } from '../data/types';

export type BarkStyle = 'woof' | 'yip' | 'playful_double' | 'boof';

/**
 * Cozy Web Audio API soundscape & SFX synthesizer.
 * Zero external audio file failures; plays warm pentatonic Rhodes/guitar chords,
 * soft rain ambience, crackling bonfire, and expressive per-dog barks & chimes.
 */
class CozyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private muted = false;
  private started = false;
  private musicTimer: number | null = null;
  private stepIndex = 0;
  private currentWeather: WeatherType = 'sunny';
  private currentPhase: TimePhase = 'morning';
  private barkNoiseBuffer: AudioBuffer | null = null;
  private barkClipCurve: Float32Array<ArrayBuffer> | null = null;
  private lastHoverTickAt = 0;

  // Warm F-major / D-minor pentatonic frequencies for Fields of Mistria storybook feel
  private readonly chords: Record<TimePhase, number[][]> = {
    morning: [
      [349.23, 440.0, 523.25, 659.25], // Fmaj7
      [293.66, 349.23, 440.0, 523.25], // Dm7
      [233.08, 293.66, 349.23, 440.0], // Bbmaj7
      [261.63, 329.63, 392.0, 523.25]  // C6
    ],
    afternoon: [
      [349.23, 440.0, 523.25, 587.33],
      [392.0, 493.88, 587.33, 659.25],
      [329.63, 392.0, 493.88, 587.33],
      [261.63, 349.23, 440.0, 523.25]
    ],
    golden: [
      [293.66, 349.23, 440.0, 523.25], // Warm nostalgic Dm7 -> Bbmaj7 -> Fmaj7 -> Csus4
      [233.08, 293.66, 349.23, 440.0],
      [349.23, 440.0, 523.25, 659.25],
      [261.63, 349.23, 392.0, 523.25]
    ],
    twilight: [
      [220.0, 261.63, 329.63, 392.0], // Gentle Am7 -> Fmaj7 -> Dm7 -> Gsus4
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
      [261.63, 329.63, 392.0, 440.0]
    ]
  };

  public unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.48;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.24;
    this.musicGain.connect(this.masterGain);

    this.setupRainAmbience();
    this.started = true;
    this.startMusicLoop();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.48, this.ctx.currentTime, 0.08);
    }
    return this.muted;
  }

  public setAtmosphere(weather: WeatherType, phase: TimePhase): void {
    this.currentWeather = weather;
    this.currentPhase = phase;
    if (this.rainGain && this.ctx) {
      const target = weather === 'rain' ? 0.14 : 0.0;
      this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.5);
    }
  }

  private setupRainAmbience(): void {
    if (!this.ctx || !this.masterGain) return;
    const sampleRate = this.ctx.sampleRate;
    const bufferSize = sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.55;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1350;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = this.currentWeather === 'rain' ? 0.14 : 0;

    noise.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    noise.start();
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    const tick = () => {
      if (!this.ctx || !this.musicGain || this.muted || this.ctx.state !== 'running') return;
      const chordSet = this.chords[this.currentPhase];
      const chord = chordSet[Math.floor(this.stepIndex / 4) % chordSet.length];
      const beat = this.stepIndex % 4;
      const now = this.ctx.currentTime;

      // Soft plucked acoustic harp/guitar arpeggio
      const freq = chord[beat % chord.length];
      this.playPluck(freq, now, 0.14, 1.35);

      // Gentle warm bass root on beat 0
      if (beat === 0) {
        this.playPluck(chord[0] * 0.5, now, 0.16, 2.2);
      }
      // Occasional high music-box twinkle
      if (beat === 2 && Math.random() > 0.35) {
        const twinkle = chord[(beat + 1) % chord.length] * 2;
        this.playBell(twinkle, now + 0.18, 0.055, 1.1);
      }

      this.stepIndex++;
    };

    tick();
    this.musicTimer = window.setInterval(tick, 680);
  }

  private playPluck(freq: number, startTime: number, volume: number, duration: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, startTime);
    filter.frequency.exponentialRampToValueAtTime(420, startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);
  }

  private playBell(freq: number, startTime: number, volume: number, duration: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }

  private ensureBarkResources(): void {
    if (!this.ctx) return;
    if (!this.barkNoiseBuffer) {
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        prev = prev * 0.62 + white * 0.38;
        data[i] = prev;
      }
      this.barkNoiseBuffer = buf;
    }
    if (!this.barkClipCurve) {
      const n = 256;
      const curve = new Float32Array(new ArrayBuffer(n * 4));
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = Math.tanh(x * 2.1);
      }
      this.barkClipCurve = curve;
    }
  }

  private triggerSingleBark(startTime: number, pitch: number, style: 'woof' | 'yip' | 'boof', volumeScale: number): void {
    if (!this.ctx || !this.masterGain) return;
    this.ensureBarkResources();

    const jitter = 0.96 + Math.random() * 0.08;
    const effPitch = pitch * jitter * (style === 'yip' ? 1.13 : style === 'boof' ? 0.86 : 1.0);
    const dur = style === 'yip' ? 0.115 : style === 'boof' ? 0.13 : 0.155;
    const vol = (style === 'boof' ? 0.135 : style === 'yip' ? 0.21 : 0.225) * volumeScale;

    // 1. Vocal-fold glottal pulse (fundamental sawtooth + warm harmonic triangle -> soft vocal rasp)
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';

    const baseFreq = 192 * effPitch;
    const peakMult = style === 'yip' ? 1.52 : style === 'boof' ? 1.16 : 1.38;
    const attackPeak = startTime + (style === 'yip' ? 0.022 : 0.032);
    const endT = startTime + dur;

    osc1.frequency.setValueAtTime(baseFreq * 0.78, startTime);
    osc1.frequency.exponentialRampToValueAtTime(baseFreq * peakMult, attackPeak);
    osc1.frequency.exponentialRampToValueAtTime(baseFreq * 0.58, endT);

    osc2.frequency.setValueAtTime(baseFreq * 1.56, startTime);
    osc2.frequency.exponentialRampToValueAtTime(baseFreq * peakMult * 1.96, attackPeak);
    osc2.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, endT);

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = style === 'boof' ? 0.18 : 0.34;

    const voiceBus = this.ctx.createGain();
    voiceBus.gain.value = 1.0;

    const shaper = this.ctx.createWaveShaper();
    if (this.barkClipCurve) shaper.curve = this.barkClipCurve;

    osc1.connect(voiceBus);
    osc2.connect(osc2Gain);
    osc2Gain.connect(voiceBus);
    voiceBus.connect(shaper);

    // 2. Parallel canine vocal-tract formant filters (F1 jaw/throat + F2 snout opening)
    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.Q.value = style === 'boof' ? 2.2 : 3.0;
    f1.frequency.setValueAtTime(460 * effPitch, startTime);
    f1.frequency.exponentialRampToValueAtTime((style === 'boof' ? 620 : 840) * effPitch, attackPeak);
    f1.frequency.exponentialRampToValueAtTime(340 * effPitch, endT);

    const f2 = this.ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.Q.value = 4.0;
    f2.frequency.setValueAtTime(1020 * effPitch, startTime);
    f2.frequency.exponentialRampToValueAtTime((style === 'yip' ? 1820 : 1540) * effPitch, attackPeak);
    f2.frequency.exponentialRampToValueAtTime(780 * effPitch, endT);

    const f1Gain = this.ctx.createGain();
    f1Gain.gain.value = style === 'boof' ? 1.15 : 1.0;
    const f2Gain = this.ctx.createGain();
    f2Gain.gain.value = style === 'boof' ? 0.25 : style === 'yip' ? 0.72 : 0.56;

    const barkEnv = this.ctx.createGain();
    barkEnv.gain.setValueAtTime(0.001, startTime);
    barkEnv.gain.linearRampToValueAtTime(vol, startTime + 0.016);
    barkEnv.gain.setValueAtTime(vol * 0.92, attackPeak);
    barkEnv.gain.exponentialRampToValueAtTime(0.001, endT + 0.012);

    shaper.connect(f1);
    shaper.connect(f2);
    f1.connect(f1Gain);
    f2.connect(f2Gain);
    f1Gain.connect(barkEnv);
    f2Gain.connect(barkEnv);
    barkEnv.connect(this.masterGain);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(endT + 0.02);
    osc2.stop(endT + 0.02);

    // 3. Breathy snout air-chuff burst right at the bark onset ("w-huff!")
    if (this.barkNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.barkNoiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime((style === 'boof' ? 780 : 1480) * effPitch, startTime);
      nFilter.Q.value = 1.5;

      const nGain = this.ctx.createGain();
      const chuffVol = vol * (style === 'boof' ? 0.52 : 0.34);
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(chuffVol, startTime + 0.01);
      nGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.055);

      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(startTime);
      noise.stop(startTime + 0.065);
    }
  }

  public playBark(pitch = 1.0, style: BarkStyle = 'woof', volumeScale = 1.0): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (style === 'playful_double') {
      const sub = pitch >= 1.25 ? 'yip' : 'woof';
      this.triggerSingleBark(now, pitch, sub, volumeScale * 0.94);
      this.triggerSingleBark(now + 0.155, pitch * 1.08, sub, volumeScale);
    } else {
      this.triggerSingleBark(now, pitch, style, volumeScale);
    }
  }

  public playPorchBell(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [784, 1174.66, 1567.98].forEach((f, i) => {
      this.playTone(f, now + i * 0.02, 0.14 / (i + 1), 1.4, 'sine');
    });
  }

  public playWhistle(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(1420, now + 0.11);
    osc.frequency.setValueAtTime(1180, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(1640, now + 0.28);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.13, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playHeartChime(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.playTone(f, now + idx * 0.07, 0.11, 0.5, 'triangle');
    });
  }

  public playRescueFanfare(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [349.23, 440.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone(f, now + idx * 0.085, 0.13, 0.7, 'triangle');
    });
  }

  public playBrush(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(460 + Math.random() * 160, now, 0.06, 0.09, 'sine');
  }

  public playDig(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(170, now, 0.12, 0.09, 'triangle');
    this.playTone(130, now + 0.08, 0.1, 0.09, 'triangle');
  }

  public playSplash(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(540, now, 0.09, 0.12, 'sine');
    this.playTone(760, now + 0.06, 0.08, 0.14, 'sine');
  }

  public playClick(): void {
    // Crisp, hollow Stardew-inspired wooden click tick!
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.036);
    filter.type = 'bandpass';
    filter.frequency.value = 880;
    filter.Q.value = 2.6;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.048);
  }

  public playTabFlip(): void {
    // Brisk wooden folder-tab click & crisp parchment rustle!
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(440, now, 0.09, 0.032, 'triangle');
    this.playTone(690, now + 0.022, 0.075, 0.038, 'triangle');
  }

  public playHoverTick(): void {
    // Ultra-subtle woody tick when moving across inventory slots
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastHoverTickAt < 0.03) return;
    this.lastHoverTickAt = now;
    this.playTone(760, now, 0.032, 0.018, 'triangle');
  }

  public playSeasonChime(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.playTone(f, now + i * 0.055, 0.09, 0.42, 'sine');
    });
  }

  public playShutter(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(1240, now, 0.09, 0.04, 'square');
    this.playTone(880, now + 0.05, 0.08, 0.06, 'triangle');
  }

  public playDoorEnter(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(220, now, 0.09, 0.08, 'triangle');
    this.playTone(330, now + 0.06, 0.08, 0.11, 'sine');
    this.playTone(494, now + 0.12, 0.07, 0.22, 'sine');
  }

  public playDoorExit(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(392, now, 0.08, 0.09, 'sine');
    this.playTone(293.66, now + 0.07, 0.09, 0.14, 'triangle');
  }

  public playGearClick(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(260, now, 0.12, 0.045, 'square');
    this.playTone(520, now + 0.03, 0.09, 0.06, 'triangle');
  }

  public playValveTurn(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(340, now, 0.09, 0.08, 'sine');
    this.playTone(510, now + 0.05, 0.09, 0.12, 'triangle');
    this.playTone(680, now + 0.1, 0.07, 0.14, 'sine');
  }

  public playStoneSlab(down: boolean): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(down ? 145 : 195, now, 0.14, 0.12, 'triangle');
    this.playTone(down ? 105 : 240, now + 0.05, 0.11, 0.14, 'sine');
  }

  public playQuack(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.11);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.Q.value = 3.2;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playBoing(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.13);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playConstellationChime(step: number): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const f = notes[Math.max(0, Math.min(3, step))];
    this.playTone(f, now, 0.12, 0.45, 'sine');
    this.playTone(f * 1.5, now + 0.04, 0.06, 0.38, 'triangle');
  }

  public playSoftStep(indoor = false): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const base = indoor ? 185 + Math.random() * 25 : 130 + Math.random() * 25;
    this.playTone(base, now, 0.032, 0.04, 'triangle');
  }

  public playCampfireCrackle(loud = false): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const pops = loud ? 4 : 2;
    for (let i = 0; i < pops; i++) {
      const t = now + i * (0.045 + Math.random() * 0.04);
      const freq = 620 + Math.random() * 980;
      this.playTone(freq, t, loud ? 0.055 : 0.022, 0.024, 'square');
      this.playTone(170 + Math.random() * 90, t + 0.008, loud ? 0.045 : 0.018, 0.045, 'triangle');
    }
  }

  public playCoinSlot(stepIndex = 0): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const scale = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98];
    const f = scale[Math.max(0, Math.min(scale.length - 1, stepIndex))];
    this.playTone(f, now, 0.095, 0.16, 'sine');
    this.playTone(f * 2, now + 0.014, 0.042, 0.11, 'triangle');
  }

  public playCrunch(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.ensureBarkResources();
    const now = this.ctx.currentTime;
    for (let bite = 0; bite < 2; bite++) {
      const t = now + bite * 0.135;
      if (this.barkNoiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.barkNoiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1650 + bite * 240, t);
        bp.Q.value = 1.9;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.masterGain);
        src.start(t);
        src.stop(t + 0.095);
      }
      this.playTone(420 + bite * 90, t, 0.06, 0.05, 'triangle');
    }
  }

  public playBallBounce(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.25, Math.min(1, intensity));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220 + amp * 90, now);
    osc.frequency.exponentialRampToValueAtTime(105, now + 0.085);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11 * amp, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.105);
  }

  public playTreasureSparkle(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [659.25, 880.0, 1046.5, 1318.5, 1760.0].forEach((f, idx) => {
      this.playTone(f, now + idx * 0.055, 0.1, 0.36, 'sine');
    });
  }

  public playRankFanfare(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const melody = [392.0, 523.25, 659.25, 783.99, 1046.5, 1318.5];
    melody.forEach((f, idx) => {
      this.playTone(f, now + idx * 0.09, 0.13, 0.85, 'triangle');
      if (idx >= 3) this.playTone(f * 0.5, now + idx * 0.09, 0.08, 0.9, 'sine');
    });
  }

  private playTone(
    freq: number,
    startTime: number,
    volume: number,
    duration: number,
    type: OscillatorType
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.03);
  }
}

export const cozyAudio = new CozyAudioEngine();
