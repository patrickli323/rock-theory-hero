/**
 * Real-Time Acoustic Drum & Body-Percussion Detector (Web Audio API):
 * - Captures microphone audio via getUserMedia + AnalyserNode (FFT 1024)
 * - Detects sharp percussive transients (Onset Detection) with anti-echo cooldown
 * - Classifies KICK (low spectral centroid, e.g., desk tap / thigh slap)
 *   vs SNARE (high spectral centroid, e.g., hand clap / pen tap)
 * - Includes a 3-step 10-second personal calibration routine persisted to localStorage
 */

const CAL_STORAGE_KEY = 'rock_theory_hero_mic_cal_v1';

function loadCalibration() {
  const defaults = {
    noiseFloor: 0.025,
    kickCentroid: 650,
    snareCentroid: 2400,
    sensitivity: 1.0, // 0.5 (less sensitive) .. 2.0 (more sensitive)
    calibrated: false,
  };
  try {
    const raw = localStorage.getItem(CAL_STORAGE_KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw);
    return {
      noiseFloor: Number.isFinite(p.noiseFloor) ? p.noiseFloor : defaults.noiseFloor,
      kickCentroid: Number.isFinite(p.kickCentroid) ? p.kickCentroid : defaults.kickCentroid,
      snareCentroid: Number.isFinite(p.snareCentroid) ? p.snareCentroid : defaults.snareCentroid,
      sensitivity: Number.isFinite(p.sensitivity) ? p.sensitivity : defaults.sensitivity,
      calibrated: Boolean(p.calibrated),
    };
  } catch {
    return defaults;
  }
}

export class MicDetector {
  constructor() {
    this.cal = loadCalibration();
    this.stream = null;
    this.ctx = null;
    this.analyser = null;
    this.timeData = null;
    this.freqData = null;
    this.rafId = null;
    this.running = false;

    this.prevRms = 0;
    this.lastHitMs = 0;
    this.cooldownMs = 85;

    // Callbacks
    this.onHit = null; // (voice: 'don'|'ka', meta) => void
    this.onMeter = null; // ({ rms, centroidHz, threshold }) => void

    // Calibration capture state
    this.captureMode = null; // null | 'noise' | 'don' | 'ka'
    this.captureSamples = [];
    this.captureTargetCount = 3;
    this.captureCallback = null;
    this.noiseFrames = [];
  }

  saveCalibration() {
    try {
      localStorage.setItem(CAL_STORAGE_KEY, JSON.stringify(this.cal));
    } catch {
      // Ignore storage quota errors
    }
  }

  setSensitivity(level) {
    this.cal.sensitivity = Math.max(0.4, Math.min(2.2, Number(level) || 1.0));
    this.saveCalibration();
  }

  getThreshold() {
    // Higher sensitivity = lower threshold
    const base = Math.max(this.cal.noiseFloor * 2.6, 0.032);
    return Math.max(0.018, base / this.cal.sensitivity);
  }

  /**
   * Request microphone permission and start real-time analysis loop.
   */
  async start() {
    if (this.running) return { ok: true };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: '此瀏覽器不支援麥克風收音，請使用最新版 Chrome 或 Safari（HTTPS）。' };
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (err) {
      const msg =
        err?.name === 'NotAllowedError'
          ? '未取得麥克風權限，請在瀏覽器設定允許使用麥克風。'
          : '無法開啟麥克風，請確認裝置有連接麥克風。';
      return { ok: false, error: msg };
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const source = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.15;
    source.connect(this.analyser);

    this.timeData = new Float32Array(this.analyser.fftSize);
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

    this.running = true;
    this.prevRms = 0;
    this.lastHitMs = 0;
    this._loop();
    return { ok: true };
  }

  stop() {
    this.running = false;
    this.captureMode = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.analyser = null;
  }

  /**
   * Step 1: Measure 1 second of room silence to establish noise floor.
   */
  measureNoiseFloor(onDone) {
    this.captureMode = 'noise';
    this.noiseFrames = [];
    window.setTimeout(() => {
      if (this.captureMode !== 'noise') return;
      this.captureMode = null;
      if (this.noiseFrames.length > 0) {
        const sorted = [...this.noiseFrames].sort((a, b) => a - b);
        const p85 = sorted[Math.floor(sorted.length * 0.85)] || 0.02;
        this.cal.noiseFloor = Math.max(0.01, Math.min(0.25, p85));
        this.saveCalibration();
      }
      if (onDone) onDone(this.cal.noiseFloor);
    }, 1000);
  }

  /**
   * Step 2/3: Capture 3 hits for either 'don' (KICK) or 'ka' (SNARE).
   */
  startSampleCapture(voice, onProgress, onDone) {
    this.captureMode = voice;
    this.captureSamples = [];
    this.captureTargetCount = 3;
    this.captureCallback = { onProgress, onDone };
  }

  cancelCapture() {
    this.captureMode = null;
    this.captureSamples = [];
    this.captureCallback = null;
  }

  _computeMetrics() {
    this.analyser.getFloatTimeDomainData(this.timeData);
    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = this.timeData[i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.timeData.length);

    this.analyser.getByteFrequencyData(this.freqData);
    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    let weightedSum = 0;
    let magSum = 0;
    // Ignore sub-60Hz DC rumble
    const startBin = Math.max(1, Math.floor(60 / binHz));
    const endBin = Math.min(this.freqData.length - 1, Math.floor(8000 / binHz));
    for (let b = startBin; b <= endBin; b++) {
      const mag = this.freqData[b];
      if (mag > 4) {
        weightedSum += b * binHz * mag;
        magSum += mag;
      }
    }
    const centroidHz = magSum > 0 ? weightedSum / magSum : 0;
    return { rms, centroidHz };
  }

  _classify(centroidHz) {
    const dKick = Math.abs(centroidHz - this.cal.kickCentroid);
    const dSnare = Math.abs(centroidHz - this.cal.snareCentroid);
    return dKick <= dSnare ? 'don' : 'ka';
  }

  _loop() {
    if (!this.running || !this.analyser) return;

    const { rms, centroidHz } = this._computeMetrics();
    const threshold = this.getThreshold();

    if (this.onMeter) {
      this.onMeter({ rms, centroidHz, threshold });
    }

    if (this.captureMode === 'noise') {
      this.noiseFrames.push(rms);
      this.prevRms = rms;
      this.rafId = requestAnimationFrame(() => this._loop());
      return;
    }

    const now = performance.now();
    const isSharpOnset =
      rms > threshold &&
      rms > this.prevRms * 1.38 &&
      now - this.lastHitMs > this.cooldownMs;

    if (isSharpOnset) {
      this.lastHitMs = now;

      if (this.captureMode === 'don' || this.captureMode === 'ka') {
        if (centroidHz > 50) {
          this.captureSamples.push(centroidHz);
          const count = this.captureSamples.length;
          if (this.captureCallback?.onProgress) {
            this.captureCallback.onProgress(count, centroidHz);
          }
          if (count >= this.captureTargetCount) {
            const avg =
              this.captureSamples.reduce((a, b) => a + b, 0) / this.captureSamples.length;
            if (this.captureMode === 'don') this.cal.kickCentroid = Math.round(avg);
            else this.cal.snareCentroid = Math.round(avg);
            this.cal.calibrated = true;
            this.saveCalibration();
            const doneCb = this.captureCallback?.onDone;
            this.captureMode = null;
            this.captureCallback = null;
            if (doneCb) doneCb(Math.round(avg));
          }
        }
      } else if (this.onHit) {
        const voice = this._classify(centroidHz);
        this.onHit(voice, { rms, centroidHz });
      }
    }

    this.prevRms = rms;
    this.rafId = requestAnimationFrame(() => this._loop());
  }
}

export const micDetector = new MicDetector();
