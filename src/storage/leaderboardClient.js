/**
 * Global Top-10 Leaderboard API client with seamless localStorage fallback
 * for local static testing (e.g. ruby serve.rb or offline single-file HTML).
 */

const PROFILE_STORAGE_KEY = 'rock_theory_hero_player_profile_v1';
const LOCAL_LB_STORAGE_KEY = 'rock_theory_hero_local_leaderboard_v1';
const VALID_STAGES = new Set([
  'stage-1', 'stage-2', 'stage-3', 'stage-4',
  'stage-1-1d', 'stage-2-1d', 'stage-3-1d', 'stage-4-1d',
]);

const PROFANITY_LIST = [
  'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'dick', 'pussy', 'whore', 'slut', 'nigger', 'faggot',
  '操你', '幹你', '靠北', '他媽', '他妈', '媽的', '妈的', '傻逼', '傻B', '垃圾', '白痴', '白癡',
  '智障', '去死', '死全家', '屌你', '撚', '柒', '鳩', '屄', '閪', '扑街', '仆街', '咸家鏟', '冚家剷',
];

function sanitizeText(raw, maxLen = 16) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function containsProfanity(text) {
  const lower = text.toLowerCase().replace(/[\s._\-*]/g, '');
  return PROFANITY_LIST.some((word) => lower.includes(word.toLowerCase()));
}

function readLocalBoard() {
  try {
    const raw = localStorage.getItem(LOCAL_LB_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeLocalBoard(data) {
  try {
    localStorage.setItem(LOCAL_LB_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function sortEntries(entries) {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

function localFetchTop10(stageId) {
  const board = readLocalBoard();
  const list = sortEntries(Array.isArray(board[stageId]) ? board[stageId] : []);
  const top10 = list.slice(0, 10);
  const cutoffScore = top10.length >= 10 ? top10[9].score : 0;
  return {
    stageId,
    top10,
    cutoffScore,
    totalPlayers: list.length,
    isLocalFallback: true,
  };
}

function localSubmitScore(payload) {
  const stageId = payload.stageId;
  if (!VALID_STAGES.has(stageId)) {
    return { qualified: false, error: '無效的關卡編號', isLocalFallback: true };
  }
  const speed = Number(payload.speed);
  if (speed !== 1 && speed !== 1.25) {
    return { qualified: false, error: '需使用 Normal 或 Hard 難度挑戰才可登錄排行榜', isLocalFallback: true };
  }

  const playerName = sanitizeText(payload.playerName, 16);
  const classCode = sanitizeText(payload.classCode || '', 16);
  if (!playerName) {
    return { qualified: false, error: '請輸入 1–16 字元的挑戰者名稱', isLocalFallback: true };
  }
  if (containsProfanity(playerName) || (classCode && containsProfanity(classCode))) {
    return { qualified: false, error: '名稱包含不當字詞，請重新輸入', isLocalFallback: true };
  }

  const score = Math.max(0, Math.round(Number(payload.score) || 0));
  const accuracy = Math.min(100, Math.max(0, Math.round(Number(payload.accuracy) || 0)));
  const maxCombo = Math.max(0, Math.round(Number(payload.maxCombo) || 0));
  const rank = ['S', 'A', 'B', 'C'].includes(payload.rank) ? payload.rank : 'C';

  const board = readLocalBoard();
  const list = Array.isArray(board[stageId]) ? [...board[stageId]] : [];
  const norm = playerName.toLowerCase();
  const nowIso = new Date().toISOString();

  const existingIdx = list.findIndex((e) => (e.playerName || '').toLowerCase() === norm);
  let entry;
  let improved = true;

  if (existingIdx >= 0) {
    const prev = list[existingIdx];
    if (score > prev.score || (score === prev.score && accuracy > prev.accuracy)) {
      entry = {
        ...prev,
        playerName,
        classCode,
        score,
        accuracy,
        rank,
        maxCombo,
        speed,
        updatedAt: nowIso,
      };
      list[existingIdx] = entry;
    } else {
      improved = false;
      entry = prev;
    }
  } else {
    entry = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      stageId,
      playerName,
      classCode,
      score,
      accuracy,
      rank,
      maxCombo,
      speed,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    list.push(entry);
  }

  const sorted = sortEntries(list);
  board[stageId] = sorted;
  writeLocalBoard(board);

  const placementIdx = sorted.findIndex((e) => (e.playerName || '').toLowerCase() === norm);
  const placement = placementIdx >= 0 ? placementIdx + 1 : null;
  const top10 = sorted.slice(0, 10);
  const cutoffScore = top10.length >= 10 ? top10[9].score : 0;
  const qualified = placement !== null && placement <= 10;

  return {
    qualified,
    improved,
    placement: qualified ? placement : null,
    entry,
    top10,
    cutoffScore,
    totalPlayers: sorted.length,
    isLocalFallback: true,
    message: improved
      ? qualified
        ? `成功登錄本機排行榜第 ${placement} 名！（部署至 Netlify 後將自動同步全球榜）`
        : '已記錄分數，尚未進入前十名'
      : '你在此關卡已有更高的紀錄，系統已保留你的最高分！',
  };
}

function canCallApi() {
  return typeof window !== 'undefined' && (window.location.protocol === 'http:' || window.location.protocol === 'https:');
}

export const leaderboardClient = {
  /**
   * @returns {{ playerName: string, classCode: string }}
   */
  getSavedPlayerProfile() {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (!raw) return { playerName: '', classCode: '' };
      const parsed = JSON.parse(raw);
      return {
        playerName: sanitizeText(parsed.playerName || '', 16),
        classCode: sanitizeText(parsed.classCode || '', 16),
      };
    } catch {
      return { playerName: '', classCode: '' };
    }
  },

  /**
   * @param {{ playerName: string, classCode?: string }} profile
   */
  savePlayerProfile({ playerName, classCode = '' }) {
    try {
      localStorage.setItem(
        PROFILE_STORAGE_KEY,
        JSON.stringify({
          playerName: sanitizeText(playerName || '', 16),
          classCode: sanitizeText(classCode || '', 16),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  },

  /**
   * Fetch Top 10 leaderboard for a stage.
   * Falls back seamlessly to localStorage if API is unavailable.
   * @param {string} stageId
   */
  async fetchTop10(stageId) {
    if (!canCallApi()) {
      return localFetchTop10(stageId);
    }

    try {
      const res = await fetch(`/api/leaderboard?stageId=${encodeURIComponent(stageId)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        return localFetchTop10(stageId);
      }

      const data = await res.json();
      return {
        stageId,
        top10: Array.isArray(data.top10) ? data.top10 : [],
        cutoffScore: Number(data.cutoffScore) || 0,
        totalPlayers: Number(data.totalPlayers) || 0,
        isLocalFallback: false,
      };
    } catch {
      return localFetchTop10(stageId);
    }
  },

  /**
   * Submit a score to the Top-10 leaderboard (keeps highest score per player per stage).
   * Falls back seamlessly to localStorage if API is unavailable.
   * @param {{
   *   stageId: string,
   *   playerName: string,
   *   classCode?: string,
   *   score: number,
   *   accuracy: number,
   *   rank: 'S'|'A'|'B'|'C',
   *   maxCombo: number,
   *   speed: number,
   *   perfectCount?: number,
   *   goodCount?: number,
   *   missCount?: number
   * }} payload
   */
  async submitScore(payload) {
    const cleanProfile = {
      playerName: sanitizeText(payload.playerName || '', 16),
      classCode: sanitizeText(payload.classCode || '', 16),
    };
    if (cleanProfile.playerName) {
      this.savePlayerProfile(cleanProfile);
    }

    if (!canCallApi()) {
      return localSubmitScore({ ...payload, ...cleanProfile });
    }

    try {
      const res = await fetch('/api/leaderboard', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          ...payload,
          playerName: cleanProfile.playerName,
          classCode: cleanProfile.classCode,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.status === 404 || !contentType.includes('application/json')) {
        return localSubmitScore({ ...payload, ...cleanProfile });
      }

      const data = await res.json();
      if (!res.ok) {
        return {
          qualified: false,
          error: data.error || `提交失敗 (${res.status})`,
          isLocalFallback: false,
        };
      }

      return {
        ...data,
        isLocalFallback: false,
      };
    } catch {
      return localSubmitScore({ ...payload, ...cleanProfile });
    }
  },
};
