import { soundEngine } from '../audio/soundEngine.js';
import { trackPlayer } from '../audio/trackPlayer.js';

const PERFECT_MS = 55;
const GOOD_MS = 115;
const MISS_MS = 165;
const STAR_DRAIN_PER_BEAT = 10; // ~10 beats timed 2X burst

export class GameEngine {
  /**
   * @param {Object} opts
   * @param {import('./notationRenderer.js').NotationRenderer} opts.renderer
   * @param {Function} opts.onHudUpdate
   * @param {Function} opts.onTimingFeedback
   * @param {Function} opts.onMascotState
   * @param {Function} opts.onCountIn
   * @param {Function} opts.onFinish
   * @param {Function} [opts.onFramePulse]
   */
  constructor(opts) {
    this.renderer = opts.renderer;
    this.onHudUpdate = opts.onHudUpdate;
    this.onTimingFeedback = opts.onTimingFeedback;
    this.onMascotState = opts.onMascotState;
    this.onCountIn = opts.onCountIn;
    this.onFinish = opts.onFinish;
    this.onFramePulse = opts.onFramePulse || null;

    this.stage = null;
    this.notes = [];
    this.speed = 1;
    this.metronomeEnabled = true;
    this.showCounting = true;
    this.audioOffsetMs = 0;
    this.micMode = false;
    this.singleDrumMode = false;
    this.useMp3Track = false;

    this.state = 'idle'; // 'idle' | 'playing' | 'paused' | 'finished'
    this.isResuming = false;
    this.songStartTime = 0;
    this.secPerBeat = 0.6;
    this.pausedBeat = 0;
    this.lastLoopBeat = 0;
    this.hudFrameCounter = 0;

    this.rafId = null;
    this.schedulerId = null;
    this.resumeTimeouts = [];
    this.scheduledMetronomeBeat = -999;
    this.scheduledBackingIdx = 0;

    // Score stats
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.gauge = 0;
    this.starPowerActive = false;
    this.perfectCount = 0;
    this.goodCount = 0;
    this.missCount = 0;
    this.earlyCount = 0;
    this.lateCount = 0;
    this.offsets = [];
    this.rollHits = 0;
    this.finaleClimaxPlayed = false;
  }

  /**
   * Start a stage with current practice settings.
   */
  async start(stage, { speed, metronomeEnabled, showCounting, audioOffsetMs = 0, micMode = false, singleDrumMode = false }) {
    this.stop();
    const ctx = soundEngine.ensureContext();

    this.stage = stage;
    this.speed = speed;
    this.metronomeEnabled = metronomeEnabled;
    this.showCounting = showCounting;
    this.audioOffsetMs = Number(audioOffsetMs) || 0;
    this.micMode = Boolean(micMode);
    this.singleDrumMode = Boolean(singleDrumMode);

    // Check if real MP3 track exists in assets/music/ (falls back silently to Web Audio synth)
    this.useMp3Track = stage.audioTrack?.src
      ? await trackPlayer.prepareStageTrack(stage.audioTrack.src, {
          playbackRate: speed,
          firstBeatSec: stage.audioTrack.firstBeatSec || 0,
          gain: stage.audioTrack.gain ?? 1.0,
        })
      : false;

    // Deep-clone notes so hitState resets cleanly
    this.notes = stage.notes.map((n) => ({ ...n, hitState: 'pending', timingOffsetMs: null }));

    const effectiveBpm = stage.bpm * speed;
    this.secPerBeat = 60 / effectiveBpm;

    const [beatsPerMeasure] = stage.timeSignature;
    const countInBeats = beatsPerMeasure;
    this.songStartTime = ctx.currentTime + countInBeats * this.secPerBeat + 0.15;

    this.scheduledMetronomeBeat = -countInBeats;
    this.scheduledBackingIdx = 0;
    this.lastLoopBeat = -countInBeats;
    this.hudFrameCounter = 0;

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.gauge = 0;
    this.starPowerActive = false;
    this.perfectCount = 0;
    this.goodCount = 0;
    this.missCount = 0;
    this.earlyCount = 0;
    this.lateCount = 0;
    this.offsets = [];
    this.rollHits = 0;
    this.finaleClimaxPlayed = false;

    this.state = 'playing';
    this.isResuming = false;
    this.onHudUpdate(this._getHudSnapshot(0));
    this.onMascotState('idle', 0, false);

    this.schedulerId = window.setInterval(() => this._scheduleAudio(), 25);
    this._loop();
  }

  pause() {
    if (this.state !== 'playing' && !this.isResuming) return;
    if (this.isResuming) {
      this._clearResumeTimers();
      this.isResuming = false;
      this.onCountIn(null);
      this.state = 'paused';
      return;
    }
    this.pausedBeat = this._getCurrentBeat();
    this.state = 'paused';
    trackPlayer.pauseStageTrack();
    this._clearTimers();
  }

  resume() {
    if (this.state !== 'paused' || this.isResuming) return;
    this.isResuming = true;
    this._clearResumeTimers();

    // 1.5s visual 3-2-1 buffer so players never eat an instant Miss
    this.onCountIn('3');
    this.resumeTimeouts.push(
      window.setTimeout(() => {
        if (!this.isResuming) return;
        this.onCountIn('2');
      }, 500),
      window.setTimeout(() => {
        if (!this.isResuming) return;
        this.onCountIn('1');
      }, 1000),
      window.setTimeout(() => {
        if (!this.isResuming) return;
        this.isResuming = false;
        this.onCountIn(null);

        const ctx = soundEngine.ensureContext();
        this.songStartTime =
          ctx.currentTime - this.audioOffsetMs / 1000 - this.pausedBeat * this.secPerBeat;
        this.lastLoopBeat = this.pausedBeat;
        this.scheduledMetronomeBeat = Math.ceil(this.pausedBeat);
        this.scheduledBackingIdx = this.stage.backing.findIndex((b) => b.beat >= this.pausedBeat);
        if (this.scheduledBackingIdx === -1) this.scheduledBackingIdx = this.stage.backing.length;

        this.state = 'playing';
        trackPlayer.resumeStageTrack();
        this.schedulerId = window.setInterval(() => this._scheduleAudio(), 25);
        this._loop();
      }, 1500)
    );
  }

  stop() {
    this.state = 'idle';
    this.isResuming = false;
    this.useMp3Track = false;
    trackPlayer.stopStageTrack();
    this._clearTimers();
    this._clearResumeTimers();
    this.onCountIn(null);
  }

  _clearTimers() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  _clearResumeTimers() {
    for (const id of this.resumeTimeouts) {
      clearTimeout(id);
    }
    this.resumeTimeouts = [];
  }

  _getCurrentBeat() {
    // When real MP3 is playing past Beat 0, lock directly to audio.currentTime for zero drift
    if (this.useMp3Track && trackPlayer.stageActive && this.stage) {
      const elapsedSec = trackPlayer.getStageElapsedSec();
      if (elapsedSec !== null) {
        const baseSecPerBeat = 60 / this.stage.bpm;
        return (elapsedSec - (this.audioOffsetMs / 1000) * this.speed) / baseSecPerBeat;
      }
    }
    // Positive audioOffsetMs = audio delayed (e.g. Bluetooth), so player reacts later
    return (soundEngine.currentTime - this.audioOffsetMs / 1000 - this.songStartTime) / this.secPerBeat;
  }

  /**
   * Handle player drum hit ('don' or 'ka').
   * @param {'don'|'ka'} voice
   */
  handleHit(voice) {
    if (this.state !== 'playing' || this.isResuming) return;

    const effectiveVoice = this.singleDrumMode ? 'ka' : voice;
    if (effectiveVoice === 'don') soundEngine.playDon();
    else soundEngine.playKa();
    this.renderer.flashPad(effectiveVoice);
    if (this.onFramePulse) this.onFramePulse(effectiveVoice);

    const currentBeat = this._getCurrentBeat();
    const [beatsPerMeasure] = this.stage.timeSignature;
    const totalBeats = this.stage.totalMeasures * beatsPerMeasure;

    // Trigger prepared MP3 right as Beat 0 arrives after count-in
    if (this.useMp3Track && !trackPlayer.stageActive && currentBeat >= 0) {
      trackPlayer.playStageTrack();
    }

    // Finale Drum Roll Zone: free rapid alternating hits with crescendo bonus!
    if (currentBeat >= totalBeats - 0.15 && currentBeat <= totalBeats + beatsPerMeasure + 0.15) {
      this.rollHits++;
      if (this.rollHits <= 30) {
        const rollPts = this.speed >= 1.25 ? 144 : 120;
        this.score += rollPts;
      }
      this.renderer.addJudgement('roll', voice, null, true, `🔥 ${this.rollHits} ROLL!`);
      this.onMascotState('hit', Math.max(this.combo, 12), true);
      this.onHudUpdate(this._getHudSnapshot(currentBeat));
      return;
    }

    const micBonusMs = this.micMode ? 25 : 0;
    const missWindowBeats = (MISS_MS + micBonusMs) / 1000 / this.secPerBeat;

    // Find closest pending non-rest note within hit window
    let target = null;
    let bestDiffBeats = Infinity;

    for (const n of this.notes) {
      if (n.voice === 'rest' || n.hitState !== 'pending') continue;
      const diff = Math.abs(currentBeat - n.beat);
      if (diff <= missWindowBeats && diff < bestDiffBeats) {
        bestDiffBeats = diff;
        target = n;
      }
      if (n.beat - currentBeat > missWindowBeats) break;
    }

    if (!target) {
      // Check if player hit during a Rest event -> gentle visual warning without harsh combo break
      const activeRest = this.notes.find(
        (n) =>
          n.voice === 'rest' &&
          currentBeat >= n.beat - 0.12 &&
          currentBeat <= n.beat + n.durationBeats - 0.08
      );
      if (activeRest) {
        this.renderer.addJudgement('rest', voice, null, false, '噓！休止符');
        this.onTimingFeedback(null, '噓！休止符');
      }
      return;
    }

    const offsetMs = (currentBeat - target.beat) * this.secPerBeat * 1000;
    const absMs = Math.abs(offsetMs);

    if (!this.singleDrumMode && target.voice !== voice) {
      // Wrong voice (Don vs Ka) in 2-Drum Mode
      target.hitState = 'miss';
      this.missCount++;
      this.combo = 0;
      this._penalizeGauge();
      this.renderer.addJudgement('miss', target.voice, null, false, 'WRONG DRUM!');
      this.onTimingFeedback(offsetMs, 'WRONG DRUM!');
      this.onMascotState('miss', 0, this.starPowerActive);
      this.onHudUpdate(this._getHudSnapshot(currentBeat));
      return;
    }

    if (offsetMs < -15) this.earlyCount++;
    else if (offsetMs > 15) this.lateCount++;

    const perfectWindow = PERFECT_MS + micBonusMs;
    const goodWindow = GOOD_MS + micBonusMs;

    if (absMs <= perfectWindow) {
      target.hitState = 'perfect';
      target.timingOffsetMs = offsetMs;
      this.perfectCount++;
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);

      if (!this.starPowerActive) {
        this.gauge = Math.min(100, this.gauge + 6.5);
        if (this.gauge >= 100) {
          this.starPowerActive = true;
          this.gauge = 100;
          soundEngine.playPickSlide();
          soundEngine.playCrowdCheer(1.0);
        }
      }
      if (this.combo === 15 || this.combo === 30 || this.combo === 50) {
        soundEngine.playCrowdCheer(0.85);
      }

      const mult = (this.starPowerActive ? 2 : 1) * (this.speed >= 1.25 ? 1.2 : 1);
      this.score += Math.round((300 + Math.min(this.combo, 30) * 10) * mult);
      this.offsets.push(offsetMs);
      this.renderer.addJudgement('perfect', voice, offsetMs, this.starPowerActive, '');
      this.onTimingFeedback(offsetMs, this.starPowerActive ? '⚡ PERFECT 2X!' : 'PERFECT!');
      this.onMascotState('hit', this.combo, this.starPowerActive);
    } else if (absMs <= goodWindow) {
      target.hitState = 'good';
      target.timingOffsetMs = offsetMs;
      this.goodCount++;
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);

      if (!this.starPowerActive) {
        this.gauge = Math.min(100, this.gauge + 3.5);
        if (this.gauge >= 100) {
          this.starPowerActive = true;
          this.gauge = 100;
          soundEngine.playPickSlide();
          soundEngine.playCrowdCheer(1.0);
        }
      }
      if (this.combo === 15 || this.combo === 30 || this.combo === 50) {
        soundEngine.playCrowdCheer(0.85);
      }

      const mult = (this.starPowerActive ? 2 : 1) * (this.speed >= 1.25 ? 1.2 : 1);
      this.score += Math.round((150 + Math.min(this.combo, 30) * 5) * mult);
      this.offsets.push(offsetMs);
      const reason = offsetMs < 0 ? 'EARLY' : 'LATE';
      this.renderer.addJudgement('good', voice, offsetMs, this.starPowerActive, reason);
      this.onTimingFeedback(offsetMs, offsetMs < 0 ? 'GOOD（偏快）' : 'GOOD（偏慢）');
      this.onMascotState(offsetMs > 75 ? 'slow' : 'hit', this.combo, this.starPowerActive);
    } else {
      target.hitState = 'miss';
      this.missCount++;
      this.combo = 0;
      this._penalizeGauge();
      const reason = offsetMs < 0 ? 'EARLY' : 'LATE';
      this.renderer.addJudgement('miss', voice, offsetMs, false, reason);
      this.onTimingFeedback(offsetMs, offsetMs < 0 ? '搶拍太多' : '拖拍太多');
      this.onMascotState('miss', 0, this.starPowerActive);
    }

    this.onHudUpdate(this._getHudSnapshot(currentBeat));
  }

  _penalizeGauge() {
    if (this.starPowerActive) {
      // During timed Star Power burst, a miss drains slightly faster rather than killing it instantly
      this.gauge = Math.max(0, this.gauge - 6);
      if (this.gauge <= 0) this.starPowerActive = false;
    } else {
      this.gauge = Math.max(0, this.gauge - 4);
    }
  }

  _scheduleAudio() {
    if (this.state !== 'playing' || !this.stage) return;
    const ctx = soundEngine.ensureContext();
    const lookaheadSec = 0.18;
    const [beatsPerMeasure] = this.stage.timeSignature;
    const totalBeats = this.stage.totalMeasures * beatsPerMeasure;

    // 1. Schedule metronome (with 6/8 secondary accent on beat 4 -> mod === 3)
    while (this.scheduledMetronomeBeat < totalBeats) {
      const beatTime = this.songStartTime + this.scheduledMetronomeBeat * this.secPerBeat;
      if (beatTime > ctx.currentTime + lookaheadSec) break;

      if (beatTime >= ctx.currentTime - 0.05) {
        const isCountIn = this.scheduledMetronomeBeat < 0;
        if (isCountIn || this.metronomeEnabled) {
          const mod = ((this.scheduledMetronomeBeat % beatsPerMeasure) + beatsPerMeasure) % beatsPerMeasure;
          const isDownbeat = mod === 0;
          const isSecondaryAccent = beatsPerMeasure === 6 && mod === 3;
          soundEngine.playMetronome(isDownbeat, Math.max(ctx.currentTime, beatTime), isSecondaryAccent);
        }
      }
      this.scheduledMetronomeBeat++;
    }

    // 2. Schedule synth backing track ONLY when no real MP3 track is loaded
    if (this.useMp3Track) return;
    while (this.scheduledBackingIdx < this.stage.backing.length) {
      const bNote = this.stage.backing[this.scheduledBackingIdx];
      const noteTime = this.songStartTime + bNote.beat * this.secPerBeat;
      if (noteTime > ctx.currentTime + lookaheadSec) break;

      if (noteTime >= ctx.currentTime - 0.05) {
        if (!bNote.starOnly || this.starPowerActive) {
          soundEngine.playBackingNote(
            bNote.midi,
            Math.max(ctx.currentTime, noteTime),
            bNote.durationBeats * this.secPerBeat,
            bNote.role,
            bNote.style,
            bNote.velocity
          );
        }
      }
      this.scheduledBackingIdx++;
    }
  }

  _loop() {
    if (this.state !== 'playing' || !this.stage) return;

    const currentBeat = this._getCurrentBeat();
    const [beatsPerMeasure] = this.stage.timeSignature;
    const totalBeats = this.stage.totalMeasures * beatsPerMeasure;

    // Trigger prepared MP3 right as Beat 0 arrives after count-in
    if (this.useMp3Track && !trackPlayer.stageActive && currentBeat >= 0) {
      trackPlayer.playStageTrack();
    }

    // Timed Star Power smooth drain (~10 beats)
    const deltaBeats = Math.max(0, currentBeat - this.lastLoopBeat);
    this.lastLoopBeat = currentBeat;
    let hudDirty = false;

    if (this.starPowerActive && currentBeat >= 0) {
      this.gauge = Math.max(0, this.gauge - deltaBeats * STAR_DRAIN_PER_BEAT);
      if (this.gauge <= 0) {
        this.gauge = 0;
        this.starPowerActive = false;
      }
      hudDirty = true;
    }

    // Count-in display (transparent floating text so students can pre-read Measure 1)
    if (currentBeat < 0) {
      const remaining = Math.ceil(-currentBeat);
      this.onCountIn(remaining > 0 ? String(remaining) : 'ROCK!');
    } else if (currentBeat < 0.45) {
      this.onCountIn('ROCK ON! ⚡');
    } else {
      this.onCountIn(null);
    }

    // Auto-miss notes that passed the hit window
    const missBeats = MISS_MS / 1000 / this.secPerBeat;
    for (const n of this.notes) {
      if (n.voice !== 'rest' && n.hitState === 'pending' && currentBeat - n.beat > missBeats) {
        n.hitState = 'miss';
        this.missCount++;
        this.combo = 0;
        this._penalizeGauge();
        this.renderer.addJudgement('miss', n.voice, null, false, '');
        this.onMascotState('miss', 0, this.starPowerActive);
        hudDirty = true;
      }
    }

    // Periodic HUD update for smooth song progress bar & Star Power gauge drain
    this.hudFrameCounter++;
    if (hudDirty || this.hudFrameCounter % 4 === 0) {
      this.onHudUpdate(this._getHudSnapshot(currentBeat));
    }

    // Finale Drum Roll Climax Crash + Crowd Roar + Smooth MP3 Fade-Out
    const rollEndBeat = totalBeats + beatsPerMeasure;
    if (!this.finaleClimaxPlayed && currentBeat >= rollEndBeat) {
      this.finaleClimaxPlayed = true;
      soundEngine.playCrash(undefined, 1.25);
      soundEngine.playCrowdCheer(1.3);
      if (this.useMp3Track) {
        trackPlayer.fadeOutStageTrack(850);
      }
    }

    // Render canvas
    this.renderer.render({
      currentBeat,
      notes: this.notes,
      timeSignature: this.stage.timeSignature,
      totalMeasures: this.stage.totalMeasures,
      showCounting: this.showCounting,
      combo: this.combo,
      isStarPower: this.starPowerActive,
      rollHits: this.rollHits,
      singleDrumMode: this.singleDrumMode,
    });

    // Finish check (after Finale Drum Roll measure)
    if (currentBeat >= rollEndBeat + 1.0) {
      this._finishStage();
      return;
    }

    this.rafId = requestAnimationFrame(() => this._loop());
  }

  _getHudSnapshot(currentBeat = 0) {
    const [beatsPerMeasure] = this.stage ? this.stage.timeSignature : [4];
    const totalBeats = this.stage ? (this.stage.totalMeasures + 1) * beatsPerMeasure : 1;
    const progressPct = Math.max(0, Math.min(100, (currentBeat / totalBeats) * 100));
    return {
      score: this.score,
      combo: this.combo,
      gauge: Math.round(this.gauge),
      isStarPower: this.starPowerActive,
      progressPct,
    };
  }

  _finishStage() {
    this.stop();
    this.state = 'finished';

    const totalHits = this.perfectCount + this.goodCount + this.missCount;
    const accuracy =
      totalHits > 0
        ? Math.round(((this.perfectCount * 1 + this.goodCount * 0.6) / totalHits) * 100)
        : 0;

    let rank = 'C';
    if (accuracy >= 92) rank = 'S';
    else if (accuracy >= 80) rank = 'A';
    else if (accuracy >= 65) rank = 'B';

    const avgOffsetMs =
      this.offsets.length > 0
        ? Math.round(this.offsets.reduce((a, b) => a + b, 0) / this.offsets.length)
        : 0;

    soundEngine.playFanfare(rank);

    this.onFinish({
      stage: this.stage,
      score: this.score,
      accuracy,
      rank,
      maxCombo: this.maxCombo,
      perfectCount: this.perfectCount,
      goodCount: this.goodCount,
      missCount: this.missCount,
      earlyCount: this.earlyCount,
      lateCount: this.lateCount,
      avgOffsetMs,
      speed: this.speed,
      singleDrumMode: this.singleDrumMode,
      isFullCombo: this.missCount === 0 && totalHits > 0,
    });
  }
}
