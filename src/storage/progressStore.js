/**
 * Progress persistence layer using localStorage.
 * Designed with an async-style interface so it can be swapped for a backend API later.
 */

const STORAGE_KEY = 'taiko_theory_festival_progress_v1';

/**
 * @typedef {Object} StageRecord
 * @property {number} bestScore
 * @property {number} bestAccuracy
 * @property {'S'|'A'|'B'|'C'} bestRank
 * @property {number} maxCombo
 * @property {number} playCount
 * @property {string} updatedAt
 */

const RANK_ORDER = { S: 4, A: 3, B: 2, C: 1 };

export const progressStore = {
  /**
   * @returns {Record<string, StageRecord>}
   */
  getAll() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  },

  /**
   * @param {string} stageId
   * @returns {StageRecord | null}
   */
  getStage(stageId) {
    const all = this.getAll();
    return all[stageId] || null;
  },

  /**
   * @param {string} stageId
   * @param {{ score: number, accuracy: number, rank: 'S'|'A'|'B'|'C', maxCombo: number }} result
   * @returns {StageRecord}
   */
  saveResult(stageId, result) {
    const all = this.getAll();
    const prev = all[stageId];
    const bestRank =
      prev && RANK_ORDER[prev.bestRank] > RANK_ORDER[result.rank]
        ? prev.bestRank
        : result.rank;

    const updated = {
      bestScore: Math.max(prev?.bestScore || 0, result.score),
      bestAccuracy: Math.max(prev?.bestAccuracy || 0, result.accuracy),
      bestRank,
      maxCombo: Math.max(prev?.maxCombo || 0, result.maxCombo),
      playCount: (prev?.playCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    };

    all[stageId] = updated;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Ignore storage quota errors
    }
    return updated;
  },
};
