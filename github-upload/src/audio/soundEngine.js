/**
 * Studio-Grade Web Audio Arrangement & Drum Engine:
 * - Separate SFX Bus (punchy player Kick/Snare + Metronome) & BGM Bus (EQ-carved backing band)
 * - Programmatic Stereo Concert-Hall Reverb (ConvolverNode) + Stereo Ping-Pong Delay + Panning
 * - Pre-rendered realistic multi-layer drum kit buffers (Acoustic Kick, Snare, Closed/Open Hat, Crash, Tom)
 * - Expressive style-aware pitched timbres (Dual-Detuned Overdrive Guitar, Picked Rock Bass,
 *   Neon Synth Lead, Warm FM Electric Piano, Lush Stereo Pad, Celtic Flute/Lead)
 * - 100% self-contained, instant startup, zero pitch artifacts at 0.5x / 0.75x / 1.0x / 1.25x
 */

class SoundEngine {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    /** @type {DynamicsCompressorNode | null} */
    this.masterComp = null;
    /** @type {GainNode | null} */
    this.sfxBus = null;
    /** @type {GainNode | null} */
    this.bgmBus = null;
    /** @type {GainNode | null} */
    this.reverbSend = null;
    /** @type {GainNode | null} */
    this.delaySend = null;

    /** @type {Float32Array | null} */
    this.driveCurve = null;
    /** @type {Float32Array | null} */
    this.warmCurve = null;
    /** @type {AudioBuffer | null} */
    this.noiseBuffer = null;

    this.bgmBaseGain = 1.45;
    this.drumBaseGain = 1.05;
    this.bgmVolume = 1.0;
    this.drumVolume = 1.0;

    // Menu BGM loop state
    this.menuTimer = null;
    this.menuStep = 0;
    this.menuNextTime = 0;

    // Pre-rendered studio drum kit buffers
    this.drums = {
      playerKick: null,
      playerSnare: null,
      backingKick: null,
      backingSnare: null,
      closedHat: null,
      openHat: null,
      crash: null,
      tom: null,
    };
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      this.driveCurve = this._makeDistortionCurve(34);
      this.warmCurve = this._makeDistortionCurve(10);
      this.noiseBuffer = this._createNoiseBuffer(this.ctx, 0.5);

      // Master bus compressor for loud, cohesive arena mix without clipping
      this.masterComp = this.ctx.createDynamicsCompressor();
      this.masterComp.threshold.setValueAtTime(-10, this.ctx.currentTime);
      this.masterComp.knee.setValueAtTime(14, this.ctx.currentTime);
      this.masterComp.ratio.setValueAtTime(4.5, this.ctx.currentTime);
      this.masterComp.attack.setValueAtTime(0.002, this.ctx.currentTime);
      this.masterComp.release.setValueAtTime(0.14, this.ctx.currentTime);
      this.masterComp.connect(this.ctx.destination);

      // SFX Bus: Player drums & metronome sit cleanly on top of the band
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.setValueAtTime(this.drumBaseGain * this.drumVolume, this.ctx.currentTime);
      this.sfxBus.connect(this.masterComp);

      // BGM Bus: Louder full-band mix with subtle low-mid carve so player hits stay crisp
      this.bgmBus = this.ctx.createGain();
      this.bgmBus.gain.setValueAtTime(this.bgmBaseGain * this.bgmVolume, this.ctx.currentTime);

      const bgmCarve = this.ctx.createBiquadFilter();
      bgmCarve.type = 'peaking';
      bgmCarve.frequency.setValueAtTime(180, this.ctx.currentTime);
      bgmCarve.Q.setValueAtTime(0.9, this.ctx.currentTime);
      bgmCarve.gain.setValueAtTime(-2.5, this.ctx.currentTime);

      this.bgmBus.connect(bgmCarve);
      bgmCarve.connect(this.masterComp);

      // Stereo Hall Reverb Send -> Convolver -> BGM Bus
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.setValueAtTime(1.0, this.ctx.currentTime);
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this._createStereoReverbIR(this.ctx, 1.35, 2.6);
      const reverbFilter = this.ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.setValueAtTime(4200, this.ctx.currentTime);
      const reverbReturn = this.ctx.createGain();
      reverbReturn.gain.setValueAtTime(0.24, this.ctx.currentTime);

      this.reverbSend.connect(convolver);
      convolver.connect(reverbFilter);
      reverbFilter.connect(reverbReturn);
      reverbReturn.connect(this.bgmBus);

      // Stereo Ping-Pong Style Delay Send -> BGM Bus
      this.delaySend = this.ctx.createGain();
      this.delaySend.gain.setValueAtTime(1.0, this.ctx.currentTime);

      const delayL = this.ctx.createDelay(1.0);
      delayL.delayTime.setValueAtTime(0.19, this.ctx.currentTime);
      const delayR = this.ctx.createDelay(1.0);
      delayR.delayTime.setValueAtTime(0.285, this.ctx.currentTime);

      const delayLp = this.ctx.createBiquadFilter();
      delayLp.type = 'lowpass';
      delayLp.frequency.setValueAtTime(2400, this.ctx.currentTime);

      const fbGain = this.ctx.createGain();
      fbGain.gain.setValueAtTime(0.22, this.ctx.currentTime);

      const delayReturn = this.ctx.createGain();
      delayReturn.gain.setValueAtTime(0.17, this.ctx.currentTime);

      const panL = this._createPanner(-0.65);
      const panR = this._createPanner(0.65);

      this.delaySend.connect(delayLp);
      delayLp.connect(delayL);
      delayLp.connect(delayR);
      delayL.connect(panL);
      delayR.connect(panR);
      panL.connect(delayReturn);
      panR.connect(delayReturn);
      delayR.connect(fbGain);
      fbGain.connect(delayLp);
      delayReturn.connect(this.bgmBus);

      // Pre-render studio drum buffers synchronously (takes < 5ms, zero async race conditions)
      this._buildDrumKitBuffers(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  get currentTime() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /**
   * Set BGM music volume multiplier (0.0 to 1.5, default 1.0).
   * @param {number} level
   */
  setBgmVolume(level) {
    this.bgmVolume = Math.max(0, Math.min(1.5, Number(level) || 0));
    if (this.bgmBus && this.ctx) {
      this.bgmBus.gain.setTargetAtTime(this.bgmBaseGain * this.bgmVolume, this.ctx.currentTime, 0.02);
    }
  }

  /**
   * Set player drum SFX volume multiplier (0.0 to 1.5, default 1.0).
   * @param {number} level
   */
  setDrumVolume(level) {
    this.drumVolume = Math.max(0, Math.min(1.5, Number(level) || 0));
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.drumBaseGain * this.drumVolume, this.ctx.currentTime, 0.02);
    }
  }

  _createPanner(panValue) {
    if (this.ctx && typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, panValue)), this.ctx.currentTime);
      return p;
    }
    return this.ctx.createGain();
  }

  _createNoiseBuffer(ctx, durationSec = 0.5) {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Generate a smooth stereo concert-hall impulse response with natural damping.
   */
  _createStereoReverbIR(ctx, durationSec = 1.35, decay = 2.6) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const ir = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Early reflection pre-delay + smooth exponential tail
        const env = i < sr * 0.012 ? (i / (sr * 0.012)) * 0.35 : Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        // Progressive high-frequency air damping
        const alpha = 0.25 + 0.55 * (1 - t);
        lp = lp + alpha * (white - lp);
        data[i] = lp * env;
      }
    }
    return ir;
  }

  _makeDistortionCurve(amount = 28) {
    const nSamples = 1024;
    const curve = new Float32Array(nSamples);
    const deg = Math.PI / 180;
    for (let i = 0; i < nSamples; ++i) {
      const x = (i * 2) / nSamples - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  /**
   * Pre-render studio-quality acoustic drum kit buffers in pure DSP.
   */
  _buildDrumKitBuffers(ctx) {
    const sr = ctx.sampleRate;

    const renderKick = (dur, startHz, endHz, clickAmt, drive) => {
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      let phase = 0;
      let clickPhase = 0;
      let lpNoise = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const freq = endHz + (startHz - endHz) * Math.exp(-t * 28);
        phase += (2 * Math.PI * freq) / sr;
        const bodyEnv = Math.exp(-t * 10.5);
        const body = Math.sin(phase) * bodyEnv;

        const clickFreq = 1600 * Math.exp(-t * 110) + 180;
        clickPhase += (2 * Math.PI * clickFreq) / sr;
        const click = Math.sin(clickPhase) * Math.exp(-t * 95) * clickAmt;

        const n = Math.random() * 2 - 1;
        lpNoise = lpNoise + 0.14 * (n - lpNoise);
        const thump = lpNoise * Math.exp(-t * 48) * 0.45;

        d[i] = Math.tanh((body + click + thump) * drive);
      }
      return buf;
    };

    const renderSnare = (dur, shellHz, wireAmt, rimAmt) => {
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      let p1 = 0;
      let p2 = 0;
      let prevN = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const f1 = shellHz + 115 * Math.exp(-t * 42);
        p1 += (2 * Math.PI * f1) / sr;
        p2 += (2 * Math.PI * (f1 * 1.54)) / sr;
        const shell = (Math.sin(p1) * 0.7 + Math.sin(p2) * 0.3) * Math.exp(-t * 22);

        const white = Math.random() * 2 - 1;
        const hpNoise = white - prevN * 0.82;
        prevN = white;
        const wires = hpNoise * Math.exp(-t * 14.5) * wireAmt;
        const rim = (Math.sin(2 * Math.PI * 1120 * t) + hpNoise * 0.5) * Math.exp(-t * 120) * rimAmt;

        d[i] = Math.tanh((shell + wires + rim) * 1.45);
      }
      return buf;
    };

    const renderHat = (dur, decayRate) => {
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      // Classic 6 inharmonic metallic cymbal ratios
      const freqs = [312, 468, 623, 811, 1086, 1492];
      let prev1 = 0;
      let prev2 = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        let metal = 0;
        for (let k = 0; k < freqs.length; k++) {
          metal += Math.sin(2 * Math.PI * freqs[k] * t) > 0 ? 0.14 : -0.14;
        }
        const raw = metal * 0.45 + (Math.random() * 2 - 1) * 0.85;
        // 2-stage highpass for crisp sizzle
        const hp1 = raw - prev1 * 0.92;
        prev1 = raw;
        const hp2 = hp1 - prev2 * 0.85;
        prev2 = hp1;
        const attack = Math.min(1, t / 0.002);
        d[i] = hp2 * attack * Math.exp(-t * decayRate) * 0.72;
      }
      return buf;
    };

    const renderCrash = (dur) => {
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      const freqs = [295, 437, 589, 773, 1043, 1387, 1891, 2410];
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        let shimmer = 0;
        for (let k = 0; k < freqs.length; k++) {
          shimmer += Math.sin(2 * Math.PI * freqs[k] * t + Math.sin(t * 17 + k)) * 0.12;
        }
        const white = Math.random() * 2 - 1;
        const hp = white - prev * 0.88;
        prev = white;
        const attack = Math.min(1, t / 0.006);
        const env = Math.exp(-t * 2.9) * 0.7 + Math.exp(-t * 14) * 0.3;
        d[i] = Math.tanh((shimmer * 0.45 + hp * 0.7) * attack * env * 1.1) * 0.65;
      }
      return buf;
    };

    const renderTom = (dur, baseHz) => {
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const freq = baseHz + baseHz * 0.75 * Math.exp(-t * 18);
        phase += (2 * Math.PI * freq) / sr;
        const body = Math.sin(phase) * Math.exp(-t * 7.5);
        const stick = (Math.random() * 2 - 1) * Math.exp(-t * 85) * 0.35;
        d[i] = Math.tanh((body + stick) * 1.35);
      }
      return buf;
    };

    this.drums.playerKick = renderKick(0.32, 185, 44, 0.55, 1.55);
    this.drums.playerSnare = renderSnare(0.24, 215, 0.92, 0.55);
    this.drums.backingKick = renderKick(0.26, 155, 46, 0.38, 1.3);
    this.drums.backingSnare = renderSnare(0.22, 198, 0.78, 0.32);
    this.drums.closedHat = renderHat(0.075, 62);
    this.drums.openHat = renderHat(0.32, 9.5);
    this.drums.crash = renderCrash(1.45);
    this.drums.tom = renderTom(0.36, 128);
  }

  _playBuffer(buf, when, gainVal, dest, { playbackRate = 1, pan = 0, reverbAmt = 0 } = {}) {
    if (!buf || !this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (playbackRate !== 1) {
      src.playbackRate.setValueAtTime(playbackRate, when);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, when);
    const p = this._createPanner(pan);

    src.connect(g);
    g.connect(p);
    p.connect(dest);

    if (reverbAmt > 0 && this.reverbSend) {
      const rSend = this.ctx.createGain();
      rSend.gain.setValueAtTime(reverbAmt, when);
      p.connect(rSend);
      rSend.connect(this.reverbSend);
    }

    src.start(when);
  }

  /**
   * Player Arena Rock Kick ("Don" / Red lane F & J).
   * @param {number} [when]
   */
  playDon(when) {
    const ctx = this.ensureContext();
    const t = when ?? ctx.currentTime;
    this._playBuffer(this.drums.playerKick, t, 1.05, this.sfxBus, { pan: 0 });
  }

  /**
   * Player Arena Rock Rimshot Snare ("Ka" / Cyan-Blue lane D & K).
   * @param {number} [when]
   */
  playKa(when) {
    const ctx = this.ensureContext();
    const t = when ?? ctx.currentTime;
    this._playBuffer(this.drums.playerSnare, t, 0.96, this.sfxBus, { pan: 0, reverbAmt: 0.1 });
  }

  /**
   * Crisp woodblock/cowbell rock metronome click with 6/8 secondary accent support.
   * @param {boolean} isDownbeat
   * @param {number} [when]
   * @param {boolean} [isSecondaryAccent]
   */
  playMetronome(isDownbeat, when, isSecondaryAccent = false) {
    const ctx = this.ensureContext();
    const t = when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const freq = isDownbeat ? 1320 : isSecondaryAccent ? 1040 : 820;
    const vol = isDownbeat ? 0.24 : isSecondaryAccent ? 0.17 : 0.11;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  /**
   * Play multi-track rock/pop/ballad/celtic backing instruments.
   * @param {number} midiNote
   * @param {number} when
   * @param {number} durationSec
   * @param {'melody'|'bass'|'chord'|'shaker'|'kick'|'snare'|'crash'|'tom'|'pad'} role
   * @param {string} [style]
   * @param {number} [velocity]
   */
  playBackingNote(midiNote, when, durationSec, role = 'melody', style = 'jrock', velocity = 1.0) {
    const ctx = this.ensureContext();
    const vel = Math.max(0.1, Math.min(1.5, velocity ?? 1.0));

    // --- Studio Drum Kit Roles ---
    if (role === 'kick') {
      this._playBuffer(this.drums.backingKick, when, 0.44 * vel, this.bgmBus, { pan: 0 });
      return;
    }

    if (role === 'snare') {
      this._playBuffer(this.drums.backingSnare, when, 0.36 * vel, this.bgmBus, {
        pan: -0.06,
        reverbAmt: 0.24,
      });
      return;
    }

    if (role === 'shaker') {
      const isOpen = midiNote === 46 || durationSec >= 0.24;
      const buf = isOpen ? this.drums.openHat : this.drums.closedHat;
      this._playBuffer(buf, when, (isOpen ? 0.2 : 0.15) * vel, this.bgmBus, {
        pan: 0.26,
        reverbAmt: isOpen ? 0.18 : 0.06,
      });
      return;
    }

    if (role === 'crash') {
      this._playBuffer(this.drums.crash, when, 0.34 * vel, this.bgmBus, {
        pan: midiNote % 2 === 0 ? -0.35 : 0.35,
        reverbAmt: 0.36,
      });
      return;
    }

    if (role === 'tom') {
      // Reference MIDI 47 (Mid Tom); 50 = High Tom (left), 43 = Floor Tom (right)
      const rate = Math.pow(2, (midiNote - 47) / 12);
      const pan = Math.max(-0.5, Math.min(0.5, (47 - midiNote) * 0.12));
      this._playBuffer(this.drums.tom, when, 0.46 * vel, this.bgmBus, {
        playbackRate: rate,
        pan,
        reverbAmt: 0.28,
      });
      return;
    }

    // --- Pitched Instrument Roles ---
    const freq = 440 * Math.pow(2, (midiNote - 69) / 12);
    const dur = Math.max(0.07, durationSec);

    if (role === 'bass') {
      this._playBass(ctx, freq, when, dur, style, vel);
      return;
    }

    if (role === 'chord') {
      this._playChord(ctx, freq, when, dur, style, vel);
      return;
    }

    if (role === 'pad') {
      this._playPad(ctx, freq, when, dur, style, vel);
      return;
    }

    // Default: 'melody' lead instrument
    this._playLead(ctx, freq, when, dur, style, vel);
  }

  _playBass(ctx, freq, when, dur, style, vel) {
    // Sub triangle + picked sawtooth harmonic for fat, defined rock bass
    const sub = ctx.createOscillator();
    const pick = ctx.createOscillator();
    sub.type = 'triangle';
    pick.type = 'sawtooth';
    sub.frequency.setValueAtTime(freq, when);
    pick.frequency.setValueAtTime(freq, when);

    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.65, when);
    const pickG = ctx.createGain();
    pickG.gain.setValueAtTime(style === 'ballad' || style === 'waltz' ? 0.28 : 0.48, when);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.6, when);
    const peakHz = style === 'synthrock' ? 1450 : style === 'ballad' ? 800 : 1200;
    lp.frequency.setValueAtTime(peakHz, when);
    lp.frequency.exponentialRampToValueAtTime(240, when + Math.min(0.22, dur * 0.8));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, when);
    env.gain.linearRampToValueAtTime(0.32 * vel, when + 0.008);
    env.gain.setValueAtTime(0.26 * vel, when + Math.min(0.08, dur * 0.4));
    env.gain.exponentialRampToValueAtTime(0.001, when + dur * 0.96);

    sub.connect(subG);
    pick.connect(pickG);
    subG.connect(lp);
    pickG.connect(lp);
    lp.connect(env);
    env.connect(this.bgmBus);

    sub.start(when);
    pick.start(when);
    sub.stop(when + dur + 0.02);
    pick.stop(when + dur + 0.02);
  }

  _playChord(ctx, freq, when, dur, style, vel) {
    const pan = this._createPanner(-0.32);

    if (style === 'waltz' || style === 'ballad') {
      // Warm FM Electric Piano / Acoustic Ballad Chord
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      carrier.type = 'sine';
      mod.type = 'sine';
      carrier.frequency.setValueAtTime(freq, when);
      mod.frequency.setValueAtTime(freq * 2, when);
      modGain.gain.setValueAtTime(freq * 1.4, when);
      modGain.gain.exponentialRampToValueAtTime(1, when + Math.min(0.35, dur));

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, when);
      env.gain.linearRampToValueAtTime(0.11 * vel, when + 0.012);
      env.gain.exponentialRampToValueAtTime(0.001, when + dur * 0.95);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(env);
      env.connect(pan);
      pan.connect(this.bgmBus);

      const rSend = ctx.createGain();
      rSend.gain.setValueAtTime(0.45, when);
      pan.connect(rSend);
      rSend.connect(this.reverbSend);

      carrier.start(when);
      mod.start(when);
      carrier.stop(when + dur + 0.03);
      mod.stop(when + dur + 0.03);
      return;
    }

    if (style === 'synthrock' || style === 'synthpop') {
      // Lush Detuned Analog Synth Stab
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(freq, when);
      osc2.frequency.setValueAtTime(freq * 1.004, when);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(2.2, when);
      lp.frequency.setValueAtTime(2900, when);
      lp.frequency.exponentialRampToValueAtTime(900, when + Math.min(0.28, dur));

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, when);
      env.gain.linearRampToValueAtTime(0.075 * vel, when + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, when + dur * 0.9);

      osc1.connect(lp);
      osc2.connect(lp);
      lp.connect(env);
      env.connect(pan);
      pan.connect(this.bgmBus);

      const rSend = ctx.createGain();
      rSend.gain.setValueAtTime(0.32, when);
      pan.connect(rSend);
      rSend.connect(this.reverbSend);

      osc1.start(when);
      osc2.start(when);
      osc1.stop(when + dur + 0.02);
      osc2.stop(when + dur + 0.02);
      return;
    }

    // Dual-Detuned Overdrive Electric Guitar Rhythm Chord (jrock / hardrock / celtic)
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq * 0.997, when);
    osc2.frequency.setValueAtTime(freq * 1.003, when);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.driveCurve;

    const cabHp = ctx.createBiquadFilter();
    cabHp.type = 'highpass';
    cabHp.frequency.setValueAtTime(160, when);

    const cabLp = ctx.createBiquadFilter();
    cabLp.type = 'lowpass';
    cabLp.Q.setValueAtTime(1.4, when);
    cabLp.frequency.setValueAtTime(2350, when);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, when);
    env.gain.linearRampToValueAtTime(0.055 * vel, when + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, when + dur * 0.9);

    osc1.connect(shaper);
    osc2.connect(shaper);
    shaper.connect(cabHp);
    cabHp.connect(cabLp);
    cabLp.connect(env);
    env.connect(pan);
    pan.connect(this.bgmBus);

    const rSend = ctx.createGain();
    rSend.gain.setValueAtTime(0.28, when);
    pan.connect(rSend);
    rSend.connect(this.reverbSend);

    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + dur + 0.02);
    osc2.stop(when + dur + 0.02);
  }

  _playPad(ctx, freq, when, dur, style, vel) {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = style === 'celtic' ? 'sawtooth' : 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq * 0.996, when);
    osc2.frequency.setValueAtTime(freq * 1.004, when);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(style === 'celtic' ? 1500 : 1250, when);

    const env = ctx.createGain();
    const attack = Math.min(0.14, dur * 0.25);
    env.gain.setValueAtTime(0.001, when);
    env.gain.linearRampToValueAtTime(0.052 * vel, when + attack);
    env.gain.setValueAtTime(0.048 * vel, when + Math.max(attack, dur * 0.72));
    env.gain.exponentialRampToValueAtTime(0.001, when + dur);

    const pan = this._createPanner(0.28);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(env);
    env.connect(pan);
    pan.connect(this.bgmBus);

    const rSend = ctx.createGain();
    rSend.gain.setValueAtTime(0.6, when);
    pan.connect(rSend);
    rSend.connect(this.reverbSend);

    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + dur + 0.03);
    osc2.stop(when + dur + 0.03);
  }

  _playLead(ctx, freq, when, dur, style, vel) {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const env = ctx.createGain();
    const pan = this._createPanner(0.16);

    // Subtle expressive vibrato on sustained notes
    let vib = null;
    if (dur >= 0.32) {
      vib = ctx.createOscillator();
      const vibG = ctx.createGain();
      vib.frequency.setValueAtTime(5.4, when);
      vibG.gain.setValueAtTime(0.01, when);
      vibG.gain.linearRampToValueAtTime(freq * 0.007, when + Math.min(0.24, dur * 0.55));
      vib.connect(vibG);
      vibG.connect(osc1.frequency);
      vibG.connect(osc2.frequency);
      vib.start(when);
      vib.stop(when + dur + 0.03);
    }

    osc1.frequency.setValueAtTime(freq * 0.998, when);
    osc2.frequency.setValueAtTime(freq * 1.002, when);

    if (style === 'synthrock' || style === 'synthpop') {
      osc1.type = 'square';
      osc2.type = 'sawtooth';
      lp.Q.setValueAtTime(2.4, when);
      lp.frequency.setValueAtTime(3600, when);
      lp.frequency.exponentialRampToValueAtTime(1600, when + Math.min(0.25, dur));
      env.gain.setValueAtTime(0.001, when);
      env.gain.linearRampToValueAtTime(0.105 * vel, when + 0.008);
      env.gain.exponentialRampToValueAtTime(0.001, when + dur * 0.94);

      osc1.connect(lp);
      osc2.connect(lp);
      lp.connect(env);
    } else if (style === 'waltz' || style === 'ballad') {
      // Singing lyrical rock ballad lead
      osc1.type = 'triangle';
      osc2.type = 'sawtooth';
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.warmCurve;
      lp.Q.setValueAtTime(1.2, when);
      lp.frequency.setValueAtTime(2400, when);
      lp.frequency.exponentialRampToValueAtTime(1200, when + Math.min(0.35, dur));
      env.gain.setValueAtTime(0.001, when);
      env.gain.linearRampToValueAtTime(0.125 * vel, when + 0.022);
      env.gain.exponentialRampToValueAtTime(0.001, when + dur * 0.96);

      osc1.connect(shaper);
      osc2.connect(shaper);
      shaper.connect(lp);
      lp.connect(env);
    } else if (style === 'celtic') {
      // Heroic Celtic Flute / Folk-Metal Lead with breathy attack chiff
      osc1.type = 'triangle';
      osc2.type = 'sawtooth';
      lp.Q.setValueAtTime(1.8, when);
      lp.frequency.setValueAtTime(3200, when);
      lp.frequency.exponentialRampToValueAtTime(1750, when + Math.min(0.3, dur));
      env.gain.setValueAtTime(0.001, when);
      env.gain.linearRampToValueAtTime(0.13 * vel, when + 0.015);
      env.gain.exponentialRampToValueAtTime(0.001, when + dur * 0.94);

      osc1.connect(lp);
      osc2.connect(lp);
      lp.connect(env);

      // Tiny breathy chiff transient
      if (this.noiseBuffer) {
        const chiff = ctx.createBufferSource();
        chiff.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(freq * 2.2, when);
        bp.Q.setValueAtTime(3.0, when);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.045 * vel, when);
        cg.gain.exponentialRampToValueAtTime(0.001, when + 0.045);
        chiff.connect(bp);
        bp.connect(cg);
        cg.connect(pan);
        chiff.start(when);
        chiff.stop(when + 0.05);
      }
    } else {
      // Screaming J-Rock / Hard Rock Dual-Detuned Lead Guitar
      osc1.type = 'sawtooth';
      osc2.type = 'sawtooth';
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.driveCurve;
      lp.Q.setValueAtTime(1.8, when);
      lp.frequency.setValueAtTime(3800, when);
      lp.frequency.exponentialRampToValueAtTime(1750, when + Math.min(0.28, dur));
      env.gain.setValueAtTime(0.001, when);
      env.gain.linearRampToValueAtTime(0.1 * vel, when + 0.009);
      env.gain.exponentialRampToValueAtTime(0.001, when + dur * 0.94);

      osc1.connect(shaper);
      osc2.connect(shaper);
      shaper.connect(lp);
      lp.connect(env);
    }

    env.connect(pan);
    pan.connect(this.bgmBus);

    // Send lead to stereo delay + concert reverb for epic arena width
    const dSend = ctx.createGain();
    dSend.gain.setValueAtTime(0.36, when);
    pan.connect(dSend);
    dSend.connect(this.delaySend);

    const rSend = ctx.createGain();
    rSend.gain.setValueAtTime(0.34, when);
    pan.connect(rSend);
    rSend.connect(this.reverbSend);

    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + dur + 0.03);
    osc2.stop(when + dur + 0.03);
  }

  /**
   * Play triumphant rock victory fanfare!
   * @param {'S'|'A'|'B'|'C'} rank
   */
  playFanfare(rank) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const isTop = rank === 'S' || rank === 'A';
    const notes = isTop ? [60, 64, 67, 72, 76] : [60, 64, 67, 72];
    notes.forEach((m, idx) => {
      const t = now + idx * 0.095;
      this.playBackingNote(m, t, idx === notes.length - 1 ? 0.75 : 0.3, 'melody', 'jrock', 1.1);
      if (idx === notes.length - 1) {
        this.playBackingNote(48, t, 0.85, 'bass', 'jrock', 1.0);
        this.playBackingNote(60, t, 0.8, 'chord', 'jrock', 1.0);
        this.playBackingNote(67, t, 0.8, 'chord', 'jrock', 1.0);
        this.playBackingNote(0, t, 1.0, 'crash', 'jrock', 0.9);
      }
    });
    if (isTop) this.playCrowdCheer(1.0);
  }

  /**
   * Exciting rock stinger when pressing PLAY NOW on the Splash Screen!
   */
  playStartStinger() {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    // Rising rock power-chord hit + crash + pick slide + cheer
    this.playBackingNote(0, now, 1.1, 'crash', 'jrock', 1.15);
    this.playBackingNote(40, now, 0.65, 'bass', 'jrock', 1.1);
    this.playBackingNote(64, now, 0.55, 'chord', 'jrock', 1.15);
    this.playBackingNote(71, now, 0.55, 'chord', 'jrock', 1.05);
    this.playBackingNote(76, now + 0.08, 0.45, 'melody', 'jrock', 1.15);
    this.playBackingNote(79, now + 0.18, 0.5, 'melody', 'jrock', 1.2);
    this.playPickSlide(now);
    this.playCrowdCheer(0.85, now + 0.06);
  }

  /**
   * Classic electric guitar pick-slide sweep (Star Power / Start Stinger).
   * @param {number} [when]
   */
  playPickSlide(when) {
    const ctx = this.ensureContext();
    const t = when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.driveCurve;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(3.2, t);
    bp.frequency.setValueAtTime(520, t);
    bp.frequency.exponentialRampToValueAtTime(3400, t + 0.34);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.34);

    osc.connect(shaper);
    shaper.connect(bp);
    bp.connect(g);
    g.connect(this.bgmBus);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  /**
   * Arena Crowd Cheer soundscape (Combo milestones, Star Power, Finale Roll climax).
   * @param {number} [intensity]
   * @param {number} [when]
   */
  playCrowdCheer(intensity = 1.0, when) {
    const ctx = this.ensureContext();
    const t = when ?? ctx.currentTime;
    const dur = 1.15;

    // Synthesize stereo crowd roar buffer
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const progress = i / len;
        const env = Math.sin(Math.pow(progress, 0.55) * Math.PI);
        // Subtle applause modulation
        const clap = 0.75 + 0.25 * Math.sin(i * 0.018 + ch * 1.7);
        data[i] = (Math.random() * 2 - 1) * env * clap;
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    // Formant-like bandpass filters give realistic "WOOOAAAH!" stadium roar
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(880, t);
    f1.frequency.linearRampToValueAtTime(1180, t + 0.35);
    f1.Q.setValueAtTime(1.4, t);

    const f2 = ctx.createBiquadFilter();
    f2.type = 'highshelf';
    f2.frequency.setValueAtTime(2600, t);
    f2.gain.setValueAtTime(-4, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32 * Math.min(1.4, intensity), t);

    src.connect(f1);
    f1.connect(f2);
    f2.connect(g);
    g.connect(this.bgmBus);
    g.connect(this.reverbSend);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /**
   * Play a dramatic Arena Crash Cymbal hit.
   * @param {number} [when]
   * @param {number} [velocity]
   */
  playCrash(when, velocity = 1.1) {
    const ctx = this.ensureContext();
    this.playBackingNote(0, when ?? ctx.currentTime, 1.1, 'crash', 'jrock', velocity);
  }

  /**
   * Start upbeat looping Arena Rock Menu BGM (124 BPM, 4-bar rock anthem loop).
   */
  startMenuBgm() {
    if (this.menuTimer !== null) return;
    const ctx = this.ensureContext();
    const stepSec = 60 / 124 / 2; // Eighth-note step at 124 BPM
    this.menuStep = 0;
    this.menuNextTime = ctx.currentTime + 0.28;

    // 32 eighth-note steps (4 bars): E5 -> C#5 -> A5 -> B5 upbeat J-Rock riff
    const bassRoots = [40, 40, 40, 40, 40, 40, 40, 40, 49, 49, 49, 49, 49, 49, 49, 49,
                       45, 45, 45, 45, 45, 45, 45, 45, 47, 47, 47, 47, 47, 47, 47, 47];
    const riffMidi = [
      76, 0, 76, 79, 81, 0, 79, 76,
      73, 0, 73, 76, 79, 0, 76, 73,
      69, 0, 73, 76, 81, 0, 79, 76,
      71, 0, 76, 79, 83, 0, 79, 76,
    ];

    this.menuTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      while (this.menuNextTime < this.ctx.currentTime + 0.16) {
        const s = this.menuStep % 32;
        const t = this.menuNextTime;
        const barStep = s % 8;

        // Driving rock drums
        if (barStep === 0 || barStep === 5) {
          this.playBackingNote(0, t, 0.2, 'kick', 'jrock', 0.85);
        }
        if (barStep === 2 || barStep === 6) {
          this.playBackingNote(0, t, 0.2, 'snare', 'jrock', 0.72);
        }
        this.playBackingNote(0, t, 0.1, 'shaker', 'jrock', barStep % 2 === 0 ? 0.55 : 0.35);
        if (s === 0) {
          this.playBackingNote(0, t, 0.9, 'crash', 'jrock', 0.55);
        }

        // Bass & Power Chords
        if (barStep === 0 || barStep === 3 || barStep === 6) {
          this.playBackingNote(bassRoots[s], t, stepSec * 1.8, 'bass', 'jrock', 0.72);
        }
        if (barStep === 0 || barStep === 4) {
          this.playBackingNote(bassRoots[s] + 24, t, stepSec * 3.2, 'chord', 'jrock', 0.58);
        }

        // Catchy upbeat guitar lead
        const lead = riffMidi[s];
        if (lead > 0) {
          this.playBackingNote(lead, t, stepSec * 1.4, 'melody', 'jrock', 0.62);
        }

        this.menuNextTime += stepSec;
        this.menuStep++;
      }
    }, 35);
  }

  /**
   * Stop Menu BGM cleanly (e.g. when entering gameplay).
   */
  stopMenuBgm() {
    if (this.menuTimer !== null) {
      clearInterval(this.menuTimer);
      this.menuTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
