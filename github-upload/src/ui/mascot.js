/**
 * 4-State Concert Stage Shiba Rocker Controller:
 * - idle: Happy playing electric guitar (assets/stage-shiba.jpg)
 * - sad: Disappointed droopy ears on miss / wrong voice / slow hit (assets/stage-shiba-sad.jpg)
 * - combo: 10+ streak fiery pumped-up smile (assets/stage-shiba-combo.jpg)
 * - star: 100% ROCK HEAT sunglasses super-excited rockstar (assets/stage-shiba-star.jpg)
 */

const STATE_IMAGES = {
  idle: 'assets/stage-shiba.jpg',
  sad: 'assets/stage-shiba-sad.jpg',
  combo: 'assets/stage-shiba-combo.jpg',
  star: 'assets/stage-shiba-star.jpg',
};

export class MascotController {
  /**
   * @param {HTMLElement} container
   */
  constructor(container) {
    this.container = container;
    this.sadTimer = null;
    this.pulseTimer = null;
    this.lastCombo = 0;
    this.lastStar = false;

    // Preload all 4 layered stage images for instant 0ms expression switching
    this.layers = {};
    this.container.innerHTML = '';
    Object.entries(STATE_IMAGES).forEach(([key, src]) => {
      const img = document.createElement('img');
      img.src = src;
      img.alt = `搖滾柴犬-${key}`;
      img.className = 'stage-shiba-img';
      if (key === 'idle') img.classList.add('active');
      this.container.appendChild(img);
      this.layers[key] = img;
    });

    this.activeKey = 'idle';
  }

  _showLayer(key) {
    if (this.activeKey === key) return;
    Object.entries(this.layers).forEach(([k, img]) => {
      img.classList.toggle('active', k === key);
    });
    this.activeKey = key;
  }

  _persistentState(combo, isStarPower) {
    if (isStarPower) return 'star';
    if (combo >= 10) return 'combo';
    return 'idle';
  }

  /**
   * @param {'idle'|'hit'|'miss'|'slow'} mood
   * @param {number} combo
   * @param {boolean} [isStarPower]
   */
  setState(mood, combo, isStarPower = false) {
    this.lastCombo = combo;
    this.lastStar = isStarPower;

    if (this.pulseTimer) {
      clearTimeout(this.pulseTimer);
      this.pulseTimer = null;
    }

    if (mood === 'miss' || mood === 'slow') {
      if (this.sadTimer) clearTimeout(this.sadTimer);
      this._showLayer('sad');
      this.container.classList.remove('mood-hit', 'mood-hype');
      this.container.classList.add('mood-miss');

      this.sadTimer = window.setTimeout(() => {
        this.container.classList.remove('mood-miss');
        this._showLayer(this._persistentState(this.lastCombo, this.lastStar));
      }, 650);
      return;
    }

    if (mood === 'idle') {
      if (this.sadTimer) {
        clearTimeout(this.sadTimer);
        this.sadTimer = null;
      }
      this.container.classList.remove('mood-hit', 'mood-hype', 'mood-miss');
      this._showLayer('idle');
      return;
    }

    // Normal or hyped hit
    if (this.sadTimer) {
      clearTimeout(this.sadTimer);
      this.sadTimer = null;
      this.container.classList.remove('mood-miss');
    }

    const targetKey = this._persistentState(combo, isStarPower);
    this._showLayer(targetKey);

    this.container.classList.remove('mood-hit', 'mood-hype');
    const pulseCls = targetKey === 'star' || targetKey === 'combo' ? 'mood-hype' : 'mood-hit';
    this.container.classList.add(pulseCls);
    this.pulseTimer = window.setTimeout(() => {
      this.container.classList.remove('mood-hit', 'mood-hype');
    }, 140);
  }
}
