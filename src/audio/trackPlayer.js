/**
 * Real MP3 / OGG Studio Track Player:
 * - Plays real studio/AI-generated MP3 tracks from assets/music/
 * - Enforces preservesPitch = true across Chrome/Safari/Firefox so Easy (0.75x) and Hard (1.25x)
 *   never shift musical pitch
 * - Automatically detects whether a track file exists (cached HEAD check) so missing MP3s
 *   silently fall back to the built-in Web Audio synthesizer with zero errors
 */

class TrackPlayer {
  constructor() {
    /** @type {Map<string, boolean>} */
    this.availabilityCache = new Map();
    /** @type {HTMLAudioElement | null} */
    this.stageAudio = null;
    /** @type {HTMLAudioElement | null} */
    this.menuAudio = null;

    this.bgmVolume = 1.0; // 0.0 .. 1.5 (clamped to 0..1 on HTMLAudioElement)
    this.stageGain = 1.0;
    this.stageActive = false;
    this.stageFirstBeatSec = 0;
    this.fadeTimer = null;
  }

  /**
   * Check whether a local/hosted MP3 exists (returns false on file:// or 404).
   * @param {string} url
   * @returns {Promise<boolean>}
   */
  async checkAvailable(url) {
    if (!url) return false;
    if (window.location.protocol === 'file:') return false;
    if (this.availabilityCache.has(url)) {
      return this.availabilityCache.get(url);
    }

    try {
      const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const ok = res.ok && (contentType.includes('audio') || contentType.includes('octet-stream'));
      this.availabilityCache.set(url, ok);
      return ok;
    } catch {
      this.availabilityCache.set(url, false);
      return false;
    }
  }

  _applyPitchPreserve(audio) {
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = true;
    if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
  }

  _effectiveAudioVol(gain = 1.0) {
    return Math.max(0, Math.min(1, this.bgmVolume * 0.78 * gain));
  }

  /**
   * Sync volume with Settings BGM slider (0.0 .. 1.5).
   * @param {number} level
   */
  setVolume(level) {
    this.bgmVolume = Math.max(0, Math.min(1.5, Number(level) || 0));
    if (this.stageAudio && !this.fadeTimer) {
      this.stageAudio.volume = this._effectiveAudioVol(this.stageGain);
    }
    if (this.menuAudio) this.menuAudio.volume = Math.min(1, this._effectiveAudioVol(1.15) * 0.72);
  }

  /**
   * Prepare and preload a stage MP3 track (called before count-in finishes).
   * @param {string} url
   * @param {{ playbackRate?: number, firstBeatSec?: number, gain?: number }} opts
   * @returns {Promise<boolean>}
   */
  async prepareStageTrack(url, { playbackRate = 1, firstBeatSec = 0, gain = 1.0 } = {}) {
    this.stopStageTrack();
    const available = await this.checkAvailable(url);
    if (!available) return false;

    this.stageGain = Math.max(0.2, Math.min(1.8, Number(gain) || 1.0));
    const audio = new Audio(url);
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audio.playbackRate = playbackRate;
    this._applyPitchPreserve(audio);
    audio.volume = this._effectiveAudioVol(this.stageGain);

    this.stageAudio = audio;
    this.stageFirstBeatSec = Math.max(0, Number(firstBeatSec) || 0);
    this.stageActive = false;

    // Wait briefly for metadata so currentTime seeking works cleanly
    await new Promise((resolve) => {
      if (audio.readyState >= 1) {
        resolve();
        return;
      }
      const done = () => {
        audio.removeEventListener('loadedmetadata', done);
        audio.removeEventListener('error', done);
        resolve();
      };
      audio.addEventListener('loadedmetadata', done);
      audio.addEventListener('error', done);
      window.setTimeout(done, 1200);
    });

    try {
      audio.currentTime = this.stageFirstBeatSec;
    } catch {
      // Ignore seek error before playback
    }
    return true;
  }

  /**
   * Start playing the prepared stage MP3 right at Beat 0.
   */
  playStageTrack() {
    if (!this.stageAudio || this.stageActive) return;
    this.stageActive = true;
    this.stageAudio.volume = this._effectiveAudioVol(this.stageGain);
    this._applyPitchPreserve(this.stageAudio);
    this.stageAudio.play().catch(() => {
      this.stageActive = false;
    });
  }

  /**
   * Smoothly fade out the stage MP3 at the end of a highlight cut.
   * @param {number} durationMs
   */
  fadeOutStageTrack(durationMs = 850) {
    if (!this.stageAudio || this.fadeTimer) return;
    const audio = this.stageAudio;
    const startVol = audio.volume;
    const steps = 18;
    const interval = Math.max(20, Math.round(durationMs / steps));
    let step = 0;
    this.fadeTimer = window.setInterval(() => {
      step++;
      const ratio = Math.max(0, 1 - step / steps);
      try {
        audio.volume = Math.max(0, Math.min(1, startVol * ratio));
      } catch {
        // ignore
      }
      if (step >= steps) {
        clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
    }, interval);
  }

  pauseStageTrack() {
    if (this.stageAudio && !this.stageAudio.paused) {
      this.stageAudio.pause();
    }
  }

  resumeStageTrack() {
    if (this.stageAudio && this.stageActive && this.stageAudio.paused) {
      this.stageAudio.play().catch(() => {});
    }
  }

  stopStageTrack() {
    if (this.fadeTimer) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    this.stageActive = false;
    if (this.stageAudio) {
      this.stageAudio.pause();
      this.stageAudio.currentTime = 0;
      this.stageAudio = null;
    }
  }

  /**
   * Returns elapsed playback seconds since firstBeatSec (or null if MP3 not active/playing).
   * @returns {number | null}
   */
  getStageElapsedSec() {
    if (!this.stageAudio || !this.stageActive) return null;
    if (this.stageAudio.paused || this.stageAudio.readyState < 2) return null;
    return this.stageAudio.currentTime - this.stageFirstBeatSec;
  }

  /**
   * Play looping Menu BGM MP3 (shares stage-2 funky rock track by default).
   * @param {string} url
   * @returns {Promise<boolean>}
   */
  async startMenuTrack(url = 'assets/music/stage-2.mp3') {
    const available = await this.checkAvailable(url);
    if (!available) return false;

    if (!this.menuAudio) {
      const audio = new Audio(url);
      audio.loop = true;
      audio.preload = 'auto';
      this.menuAudio = audio;
    }

    this.menuAudio.volume = Math.min(1, this._effectiveAudioVol(1.15) * 0.72);
    try {
      await this.menuAudio.play();
      return true;
    } catch {
      return false;
    }
  }

  stopMenuTrack() {
    if (this.menuAudio) {
      this.menuAudio.pause();
      this.menuAudio.currentTime = 0;
    }
  }
}

export const trackPlayer = new TrackPlayer();
