import { STAGES } from './charts/stages.js';
import { progressStore } from './storage/progressStore.js';
import { leaderboardClient } from './storage/leaderboardClient.js';
import { soundEngine } from './audio/soundEngine.js';
import { trackPlayer } from './audio/trackPlayer.js';
import { micDetector } from './audio/micDetector.js';
import { NotationRenderer } from './game/notationRenderer.js';
import { GameEngine } from './game/gameEngine.js';
import { MascotController } from './ui/mascot.js';

const PREFS_STORAGE_KEY = 'rock_theory_hero_prefs_v3';
const isDesktop = document.body.classList.contains('desktop-edition');

const DEMO_LEADERBOARD_BY_STAGE = {
  'stage-1': [
    { playerName: '搖滾柴柴', score: 35200, accuracy: 95, rank: 'S', speed: 1.25, isDemo: true },
    { playerName: '節奏大師', score: 33100, accuracy: 91, rank: 'A', speed: 1, isDemo: true },
    { playerName: '吉他之魂', score: 31895, accuracy: 89, rank: 'A', speed: 1, isDemo: true },
    { playerName: '電音小美', score: 29400, accuracy: 86, rank: 'A', speed: 1, isDemo: true },
    { playerName: '鼓手K', score: 26210, accuracy: 82, rank: 'B', speed: 1, isDemo: true },
  ],
  'stage-2': [
    { playerName: '放克小柴', score: 44800, accuracy: 96, rank: 'S', speed: 1.25, isDemo: true },
    { playerName: '切分大師', score: 41250, accuracy: 92, rank: 'A', speed: 1, isDemo: true },
    { playerName: '貝斯阿翔', score: 38600, accuracy: 90, rank: 'A', speed: 1, isDemo: true },
    { playerName: '吉他之魂', score: 35100, accuracy: 86, rank: 'A', speed: 1, isDemo: true },
    { playerName: '藍調鼓手', score: 31900, accuracy: 83, rank: 'B', speed: 1, isDemo: true },
  ],
  'stage-3': [
    { playerName: '搖滾小柴', score: 48920, accuracy: 98, rank: 'S', speed: 1.25, isDemo: true },
    { playerName: '吉他手阿翔', score: 45100, accuracy: 96, rank: 'S', speed: 1.25, isDemo: true },
    { playerName: '節奏大師', score: 42850, accuracy: 94, rank: 'A', speed: 1, isDemo: true },
    { playerName: '電音小美', score: 39400, accuracy: 91, rank: 'A', speed: 1, isDemo: true },
    { playerName: '雙踏鼓王', score: 36210, accuracy: 88, rank: 'A', speed: 1, isDemo: true },
  ],
};

function getDemoChallengers(stageKey) {
  const baseStageId = String(stageKey || 'stage-1').replace(/-1d$/, '');
  return (DEMO_LEADERBOARD_BY_STAGE[baseStageId] || DEMO_LEADERBOARD_BY_STAGE['stage-1']).map((d) => ({
    ...d,
  }));
}

function mergeWithDemoChallengers(realEntries, stageKey, shouldPad = true) {
  const cleanReal = Array.isArray(realEntries) ? [...realEntries] : [];
  if (!shouldPad && cleanReal.length >= 3) {
    return cleanReal;
  }
  const realNames = new Set(
    cleanReal.map((e) => String(e.playerName || e.player_name || '').trim().toLowerCase())
  );
  const demos = getDemoChallengers(stageKey).filter(
    (d) => !realNames.has(d.playerName.toLowerCase())
  );
  return [...cleanReal, ...demos]
    .sort(
      (a, b) =>
        (Number(b.score) || 0) - (Number(a.score) || 0) ||
        (Number(b.accuracy) || 0) - (Number(a.accuracy) || 0)
    )
    .slice(0, 10);
}

function loadPrefs() {
  const defaults = {
    audioOffsetMs: 0,
    bgmVolume: 100,
    drumVolume: 100,
    swapPads: false,
  };
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      audioOffsetMs: Math.max(-150, Math.min(150, Math.round(Number(parsed.audioOffsetMs) || 0))),
      bgmVolume: Math.max(0, Math.min(150, Math.round(Number(parsed.bgmVolume ?? 100)))),
      drumVolume: Math.max(0, Math.min(150, Math.round(Number(parsed.drumVolume ?? 100)))),
      swapPads: Boolean(parsed.swapPads),
    };
  } catch {
    return defaults;
  }
}

function savePrefs() {
  try {
    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        audioOffsetMs: settings.audioOffsetMs,
        bgmVolume: settings.bgmVolume,
        drumVolume: settings.drumVolume,
        swapPads: settings.swapPads,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

const savedPrefs = loadPrefs();
const settings = {
  speed: 1,
  mode: 'normal', // 'easy' | 'normal' | 'hard'
  metronomeEnabled: true,
  showCounting: true,
  audioOffsetMs: savedPrefs.audioOffsetMs,
  bgmVolume: savedPrefs.bgmVolume,
  drumVolume: savedPrefs.drumVolume,
  swapPads: savedPrefs.swapPads,
  micMode: false,
  singleDrumMode: false,
};

function getLeaderboardStageKey(stageId, isSingleDrum) {
  return isSingleDrum ? `${stageId}-1d` : stageId;
}

const MODE_LABELS = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
};

let activeStageIndex = 0;
let lastResult = null;
let framePulseTimer = null;

// Screens & Shell
const splashScreen = document.getElementById('splash-screen');
const appShell = document.getElementById('app');
const menuScreen = document.getElementById('menu-screen');
const gameScreen = document.getElementById('game-screen');
const resultScreen = document.getElementById('result-screen');

// Menu elements
const stageCarouselCard = document.getElementById('stage-carousel-card');
const pagerCurrent = document.getElementById('pager-current');
const pagerNext = document.getElementById('pager-next');
const statPlays = document.getElementById('stat-plays');
const statTotalScore = document.getElementById('stat-total-score');
const inputAudioOffset = document.getElementById('input-audio-offset');
const audioOffsetVal = document.getElementById('audio-offset-val');
const inputBgmVol = document.getElementById('input-bgm-vol');
const bgmVolVal = document.getElementById('bgm-vol-val');
const inputDrumVol = document.getElementById('input-drum-vol');
const drumVolVal = document.getElementById('drum-vol-val');
const toggleSwapPads = document.getElementById('toggle-swap-pads');
const swapPadsDesc = document.getElementById('swap-pads-desc');
const toggleMicMode = document.getElementById('toggle-mic-mode');
const btnOpenMicCal = document.getElementById('btn-open-mic-cal');
const gameMicStrip = document.getElementById('game-mic-strip');
const gameMicLevel = document.getElementById('game-mic-level');
const gameMicDetected = document.getElementById('game-mic-detected');
const padGrid = document.getElementById('pad-grid');
const padSingleWrap = document.getElementById('pad-single-wrap');
const padLeft = document.getElementById('pad-left');
const padRight = document.getElementById('pad-right');
const padSingle = document.getElementById('pad-single');

// Gameplay HUD elements
const hudStageMeta = document.getElementById('hud-stage-meta');
const hudTheoryTip = document.getElementById('hud-theory-tip');
const hudScore = document.getElementById('hud-score');
const hudCombo = document.getElementById('hud-combo');
const hudGaugeFill = document.getElementById('hud-gauge-fill');
const hudGaugePct = document.getElementById('hud-gauge-pct');
const hudProgressFill = document.getElementById('hud-progress-fill');
const rockMeterWrap = document.getElementById('rock-meter-wrap');
const stageComboBanner = document.getElementById('stage-combo-banner');
const stageComboNum = document.getElementById('stage-combo-num');
const countInOverlay = document.getElementById('count-in-overlay');
const canvasStageFrame = document.getElementById('canvas-stage-frame');

// Result & Leaderboard elements
const resBadges = document.getElementById('res-badges');
const lbSpeedNotice = document.getElementById('lb-speed-notice');
const lbEntryForm = document.getElementById('lb-entry-form');
const lbInputName = document.getElementById('lb-input-name');
const btnLbSubmit = document.getElementById('btn-lb-submit');
const btnShareScore = document.getElementById('btn-share-score');
const lbFormMsg = document.getElementById('lb-form-msg');
const resultLbList = document.getElementById('result-lb-list');
const resultLbBadge = document.getElementById('result-lb-badge');

// Modals
const pauseModal = document.getElementById('pause-modal');
const settingsModal = document.getElementById('settings-modal');
const micCalModal = document.getElementById('mic-cal-modal');
const guideModal = document.getElementById('guide-modal');
const leaderboardModal = document.getElementById('leaderboard-modal');
const modalLbList = document.getElementById('modal-lb-list');
const modalLbBadge = document.getElementById('modal-lb-badge');

const canvas = document.getElementById('game-canvas');
const renderer = new NotationRenderer(canvas);
const mascot = new MascotController(document.getElementById('mascot-container'));

const engine = new GameEngine({
  renderer,
  onHudUpdate: ({ score, combo, gauge, isStarPower, progressPct }) => {
    hudScore.textContent = String(score).padStart(6, '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    hudCombo.textContent = String(combo);
    hudGaugeFill.style.width = `${gauge}%`;
    hudGaugePct.textContent = `${gauge}%`;
    if (hudProgressFill && typeof progressPct === 'number') {
      hudProgressFill.style.width = `${progressPct.toFixed(1)}%`;
    }
    rockMeterWrap.classList.toggle('star-power-max', Boolean(isStarPower));
    document.body.classList.toggle('star-power-active', Boolean(isStarPower));

    if (combo >= 2) {
      stageComboNum.textContent = String(combo);
      stageComboBanner.classList.remove('hidden');
    } else {
      stageComboBanner.classList.add('hidden');
    }
  },
  onTimingFeedback: () => {
    // Detailed judgement & offset rendered directly inside the neon track canvas
  },
  onFramePulse: (voice) => {
    if (!canvasStageFrame) return;
    canvasStageFrame.classList.remove('frame-hit-don', 'frame-hit-ka');
    canvasStageFrame.classList.add(voice === 'don' ? 'frame-hit-don' : 'frame-hit-ka');
    if (framePulseTimer) clearTimeout(framePulseTimer);
    framePulseTimer = window.setTimeout(() => {
      canvasStageFrame.classList.remove('frame-hit-don', 'frame-hit-ka');
    }, 75);
  },
  onMascotState: (mood, combo, isStarPower) => {
    mascot.setState(mood, combo, isStarPower);
  },
  onCountIn: (text) => {
    if (text) {
      countInOverlay.textContent = text;
      countInOverlay.classList.remove('hidden');
    } else {
      countInOverlay.classList.add('hidden');
    }
  },
  onFinish: (result) => {
    const prevRec = progressStore.getStage(result.stage.id);
    const isNewBest = result.score > 0 && (!prevRec || result.score > prevRec.bestScore);

    progressStore.saveResult(result.stage.id, {
      score: result.score,
      accuracy: result.accuracy,
      rank: result.rank,
      maxCombo: result.maxCombo,
    });
    showResultScreen(result, isNewBest);
  },
});

const SNARE_SVG = `
  <svg class="pad-icon" viewBox="0 0 64 44" aria-hidden="true">
    <ellipse cx="32" cy="14" rx="22" ry="8" fill="none" stroke="currentColor" stroke-width="3"/>
    <path d="M10 14 V30 A22 8 0 0 0 54 30 V14" fill="none" stroke="currentColor" stroke-width="3"/>
    <line x1="20" y1="21" x2="20" y2="35" stroke="currentColor" stroke-width="2"/>
    <line x1="32" y1="22" x2="32" y2="37" stroke="currentColor" stroke-width="2"/>
    <line x1="44" y1="21" x2="44" y2="35" stroke="currentColor" stroke-width="2"/>
    <line x1="12" y1="6" x2="29" y2="15" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="52" y1="6" x2="35" y2="15" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
  </svg>
`;

const KICK_SVG = `
  <svg class="pad-icon" viewBox="0 0 64 44" aria-hidden="true">
    <circle cx="32" cy="21" r="15" fill="none" stroke="currentColor" stroke-width="3.2"/>
    <circle cx="32" cy="21" r="10.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 3"/>
    <line x1="17" y1="31" x2="11" y2="40" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="47" y1="31" x2="53" y2="40" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
  </svg>
`;

function applyPadLayout() {
  // Default (swapPads === false): Left D/F = ka (SNARE 小鼓, cyan), Right J/K = don (KICK 大鼓, red)
  const leftVoice = settings.swapPads ? 'don' : 'ka';
  const rightVoice = settings.swapPads ? 'ka' : 'don';

  const configurePad = (el, voice, side, keys) => {
    if (!el) return;
    el.dataset.voice = voice;
    el.classList.toggle('snare-pad', voice === 'ka');
    el.classList.toggle('kick-pad', voice === 'don');

    if (isDesktop) {
      const title = voice === 'ka' ? 'SNARE' : 'KICK';
      const sub = voice === 'ka' ? '小鼓' : '大鼓';
      const colorCls = voice === 'ka' ? 'cyan' : 'pink';
      const [k1, k2] = keys;
      const [code1, code2] = side === 'left' ? ['KeyD', 'KeyF'] : ['KeyJ', 'KeyK'];

      if (side === 'left') {
        el.innerHTML = `
          <div class="pad-wave" aria-hidden="true"></div>
          <div class="pad-title-stack">
            <strong>${title}</strong>
            <small>${sub}</small>
          </div>
          <span class="keycap-waves" aria-hidden="true">(((</span>
          <div class="keycap-group">
            <kbd class="keycap-3d ${colorCls}" data-key="${code1}">${k1}</kbd>
            <kbd class="keycap-3d ${colorCls}" data-key="${code2}">${k2}</kbd>
          </div>
          <span class="keycap-waves" aria-hidden="true">)))</span>
        `;
      } else {
        el.innerHTML = `
          <div class="pad-wave" aria-hidden="true"></div>
          <span class="keycap-waves" aria-hidden="true">(((</span>
          <div class="keycap-group">
            <kbd class="keycap-3d ${colorCls}" data-key="${code1}">${k1}</kbd>
            <kbd class="keycap-3d ${colorCls}" data-key="${code2}">${k2}</kbd>
          </div>
          <span class="keycap-waves" aria-hidden="true">)))</span>
          <div class="pad-title-stack">
            <strong>${title}</strong>
            <small>${sub}</small>
          </div>
        `;
      }
      return;
    }

    const keysText = `${keys[0]} / ${keys[1]}`;
    const iconSlot = el.querySelector('.pad-icon-slot');
    if (iconSlot) iconSlot.innerHTML = voice === 'ka' ? SNARE_SVG : KICK_SVG;
    const label = el.querySelector('.pad-label');
    if (label) {
      label.textContent =
        voice === 'ka' ? `${keysText} | SNARE 小鼓` : `${keysText} | KICK 大鼓`;
    }
  };

  configurePad(padLeft, leftVoice, 'left', ['D', 'F']);
  configurePad(padRight, rightVoice, 'right', ['J', 'K']);

  if (isDesktop && padSingle) {
    if (!padSingle.querySelector('.keycap-3d')) {
      padSingle.innerHTML = `
        <div class="pad-wave" aria-hidden="true"></div>
        <span class="keycap-waves" aria-hidden="true">(((</span>
        <div class="keycap-group">
          <kbd class="keycap-3d gold wide" data-key="Space">SPACE</kbd>
        </div>
        <span class="keycap-waves" aria-hidden="true">)))</span>
        <div class="pad-title-stack">
          <strong>RHYTHM 純節奏</strong>
          <small>SPACE / D / F / J / K</small>
        </div>
      `;
    } else {
      padSingle.querySelector('.keycap-3d')?.setAttribute('data-key', 'Space');
    }
  }

  if (swapPadsDesc) {
    swapPadsDesc.textContent = settings.swapPads
      ? '目前：左 KICK (紅 D/F) ｜ 右 SNARE (藍 J/K)'
      : '目前：左 SNARE (藍 D/F) ｜ 右 KICK (紅 J/K)';
  }
}

function formatOffsetLabel(ms) {
  return ms > 0 ? `+${ms}ms` : `${ms}ms`;
}

function initSettingsControls() {
  soundEngine.setBgmVolume(settings.bgmVolume / 100);
  trackPlayer.setVolume(settings.bgmVolume / 100);
  soundEngine.setDrumVolume(settings.drumVolume / 100);
  applyPadLayout();

  if (inputBgmVol && bgmVolVal) {
    inputBgmVol.value = String(settings.bgmVolume);
    bgmVolVal.textContent = `${settings.bgmVolume}%`;
    inputBgmVol.addEventListener('input', (e) => {
      const val = Math.max(0, Math.min(150, Number(e.target.value) || 0));
      settings.bgmVolume = val;
      bgmVolVal.textContent = `${val}%`;
      soundEngine.setBgmVolume(val / 100);
      trackPlayer.setVolume(val / 100);
      savePrefs();
    });
  }

  if (inputDrumVol && drumVolVal) {
    inputDrumVol.value = String(settings.drumVolume);
    drumVolVal.textContent = `${settings.drumVolume}%`;
    inputDrumVol.addEventListener('input', (e) => {
      const val = Math.max(0, Math.min(150, Number(e.target.value) || 0));
      settings.drumVolume = val;
      drumVolVal.textContent = `${val}%`;
      soundEngine.setDrumVolume(val / 100);
      savePrefs();
    });
  }

  if (inputAudioOffset && audioOffsetVal) {
    inputAudioOffset.value = String(settings.audioOffsetMs);
    audioOffsetVal.textContent = formatOffsetLabel(settings.audioOffsetMs);
    inputAudioOffset.addEventListener('input', (e) => {
      const val = Math.max(-150, Math.min(150, Number(e.target.value) || 0));
      settings.audioOffsetMs = val;
      audioOffsetVal.textContent = formatOffsetLabel(val);
      savePrefs();
    });
  }

  if (toggleSwapPads) {
    toggleSwapPads.checked = settings.swapPads;
    toggleSwapPads.addEventListener('change', (e) => {
      settings.swapPads = Boolean(e.target.checked);
      applyPadLayout();
      savePrefs();
    });
  }
}

async function startMenuMusic() {
  const usedMp3 = await trackPlayer.startMenuTrack('assets/music/stage-2.mp3');
  if (!usedMp3 && menuScreen.classList.contains('active')) {
    soundEngine.startMenuBgm();
  }
}

function stopMenuMusic() {
  trackPlayer.stopMenuTrack();
  soundEngine.stopMenuBgm();
}

function showScreen(target) {
  if (target === splashScreen) {
    stopMenuMusic();
    splashScreen.classList.add('active');
    appShell.classList.add('hidden');
    appShell.classList.remove('wide-game-mode');
    [menuScreen, gameScreen, resultScreen].forEach((s) => s.classList.remove('active'));
    document.body.classList.remove('star-power-active');
    return;
  }

  splashScreen.classList.remove('active');
  appShell.classList.remove('hidden');
  appShell.classList.toggle('wide-game-mode', target === gameScreen);
  [menuScreen, gameScreen, resultScreen].forEach((s) => s.classList.remove('active'));
  target.classList.add('active');
  if (target === menuScreen) {
    startMenuMusic();
  } else {
    stopMenuMusic();
  }
  if (target !== gameScreen) {
    document.body.classList.remove('star-power-active');
  }
}

function renderTopStats() {
  const all = progressStore.getAll();
  let plays = 0;
  let totalScore = 0;
  Object.values(all).forEach((r) => {
    plays += r.playCount || 0;
    totalScore += r.bestScore || 0;
  });
  if (statPlays) statPlays.textContent = String(plays);
  if (statTotalScore) statTotalScore.textContent = totalScore.toLocaleString();
}

function renderStageCarousel(direction = null) {
  renderTopStats();
  const stage = STAGES[activeStageIndex];
  const nextStage = STAGES[(activeStageIndex + 1) % STAGES.length];
  const rec = progressStore.getStage(stage.id);
  const [top, bottom] = stage.timeSignature;
  const stageNumStr = String(stage.number).padStart(2, '0');
  const nextNumStr = String(nextStage.number).padStart(2, '0');
  const totalNumStr = String(STAGES.length).padStart(2, '0');

  stageCarouselCard.classList.remove('slide-in-right', 'slide-in-left');
  if (direction) {
    void stageCarouselCard.offsetWidth; // Force reflow to replay animation cleanly
    stageCarouselCard.classList.add(direction === 'next' ? 'slide-in-right' : 'slide-in-left');
  }

  if (isDesktop) {
    const bestScoreStr = rec ? rec.bestScore.toLocaleString() : '0';
    const bestAccStr = rec ? `${rec.bestAccuracy}%` : '尚未挑戰';
    const bestRank = rec ? rec.bestRank : '-';
    const conciseTheory = stage.theoryFocus
      .replace(/[（(]\s*\d+\/\d+\s*拍[^）)]*[）)]\s*$/, '')
      .trim();
    stageCarouselCard.innerHTML = `
      <div class="desktop-stage-inner">
        <div class="stage-badge-row desktop-badge-row">
          <span class="desktop-badge-pill cyan">第 ${stage.number} 關 STAGE ${stageNumStr}</span>
          <span class="desktop-badge-pill pink">${top}/${bottom} 拍 • ${stage.bpm} BPM</span>
        </div>
        <h3 class="stage-card-title">${stage.title}</h3>
        <div class="desktop-theory-pill">🎵 樂理提示：${conciseTheory}</div>
        <div class="stage-record-bar desktop-record-bar">
          <span class="desktop-best-score">最高分: <strong>${bestScoreStr}</strong> (${bestAccStr})</span>
          <span class="rank-shield rank-${bestRank}">${bestRank}</span>
        </div>
      </div>
    `;
    if (pagerCurrent) pagerCurrent.textContent = `Stage ${stageNumStr} / ${totalNumStr}`;
    if (pagerNext) {
      pagerNext.textContent = '';
      pagerNext.style.display = 'none';
    }
    document.querySelectorAll('.pager-sep').forEach((sep) => {
      sep.style.display = 'none';
    });
    refreshDesktopMenuTop3(stage.id);
    return;
  }

  stageCarouselCard.innerHTML = `
    <div class="stage-badge-row">
      <span class="split-badge pink">
        <span class="sb-left">第 ${stage.number} 關</span>
        <span class="sb-right">STAGE ${stageNumStr}</span>
      </span>
      <span class="split-badge cyan">
        <span class="sb-left">${top}/${bottom} 拍</span>
        <span class="sb-right">TIME SIGNATURE</span>
      </span>
    </div>
    <h3 class="stage-card-title">${stage.title}</h3>
    <p class="stage-card-sub">${stage.theoryFocus}</p>
    <div class="stage-record-bar">
      ${
        rec
          ? `<span>最高分: <strong>${rec.bestScore.toLocaleString()}</strong> (${rec.bestAccuracy}%)</span>
             <span class="rank-shield">${rec.bestRank}</span>`
          : `<span>尚未挑戰 · BPM ${stage.bpm}</span>
             <span class="rank-shield">-</span>`
      }
    </div>
  `;

  if (pagerCurrent) pagerCurrent.textContent = `Stage ${stageNumStr}`;
  if (pagerNext) pagerNext.textContent = `Stage ${nextNumStr}`;
  refreshDesktopMenuTop3(stage.id);
}

async function refreshDesktopMenuTop3(stageId) {
  const listEl = document.getElementById('menu-top3-list');
  if (!listEl) return;
  const badgeEl = document.getElementById('menu-top3-badge');
  const boardId = getLeaderboardStageKey(stageId, settings.singleDrumMode);
  const modeLabel = settings.singleDrumMode ? '單鼓' : '雙鼓';

  let entries = [];
  let isLocalFallback = true;
  try {
    const board = await leaderboardClient.fetchTop10(boardId);
    entries = Array.isArray(board.top10) ? board.top10 : [];
    isLocalFallback = Boolean(board.isLocalFallback);
  } catch {
    entries = [];
    isLocalFallback = true;
  }

  const hasDemoPad = isLocalFallback || entries.length < 3;
  const merged = mergeWithDemoChallengers(entries, boardId, hasDemoPad);
  const top3 = merged.slice(0, 3);

  if (badgeEl) {
    const realCount = entries.length;
    badgeEl.textContent = !isLocalFallback
      ? `${modeLabel}·全球榜`
      : realCount > 0
      ? `${modeLabel}·本機榜`
      : `${modeLabel}·示範紀錄`;
  }

  listEl.innerHTML = '';
  top3.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = `desktop-top3-row rank-${idx + 1}`;

    const pos = document.createElement('span');
    pos.className = `desktop-top3-rank medal-${idx + 1}`;
    pos.textContent = String(idx + 1);

    const name = document.createElement('span');
    name.className = 'desktop-top3-name';
    name.textContent = item.playerName || item.player_name || 'Anonymous';
    if (item.isDemo) {
      const demoTag = document.createElement('small');
      demoTag.className = 'lb-demo-tag';
      demoTag.textContent = ' 示範紀錄';
      name.appendChild(demoTag);
    }

    const score = document.createElement('span');
    score.className = 'desktop-top3-score';
    score.textContent = (Number(item.score) || 0).toLocaleString();

    const acc = document.createElement('span');
    acc.className = 'desktop-top3-acc';
    acc.textContent = `${item.accuracy || 0}%`;

    const rnk = document.createElement('span');
    const rankCode = item.rank || 'A';
    rnk.className = `lb-rank-pill rank-${rankCode}`;
    rnk.textContent = rankCode;

    row.append(pos, name, score, acc, rnk);
    listEl.appendChild(row);
  });
}

function startStage(index) {
  activeStageIndex = index;
  const stage = STAGES[index];
  const [top, bottom] = stage.timeSignature;
  const stageNumStr = String(stage.number).padStart(2, '0');

  const modeText = MODE_LABELS[settings.mode] || 'Normal';
  const drumText = settings.singleDrumMode ? '單鼓純節奏' : '雙鼓';
  if (hudStageMeta) {
    hudStageMeta.textContent = `${stage.title} · ${top}/${bottom} 拍 · ${drumText} · ${modeText} (BPM ${Math.round(stage.bpm * settings.speed)})`;
  }
  if (hudTheoryTip) {
    hudTheoryTip.textContent = `💡 本關重點：${stage.theoryTip}`;
  }

  const desktopStageNum = document.getElementById('desktop-stage-num');
  const desktopStagePill = document.getElementById('desktop-stage-pill');
  const shortStageTitle = stage.title.split('：')[0];
  if (desktopStageNum) {
    desktopStageNum.textContent = `STAGE ${stageNumStr}`;
    if (desktopStagePill) {
      desktopStagePill.textContent = shortStageTitle;
    }
  } else if (desktopStagePill) {
    desktopStagePill.textContent = `STAGE ${stageNumStr} · ${shortStageTitle}`;
  }

  if (padGrid) padGrid.classList.toggle('hidden', settings.singleDrumMode);
  if (padSingleWrap) padSingleWrap.classList.toggle('hidden', !settings.singleDrumMode);

  rockMeterWrap.classList.remove('star-power-max');
  document.body.classList.remove('star-power-active');
  stageComboBanner.classList.add('hidden');
  pauseModal.classList.add('hidden');
  if (hudProgressFill) hudProgressFill.style.width = '0%';

  showScreen(gameScreen);
  renderer.resize();
  engine.start(stage, settings);
}

/**
 * Safely render Top-10 leaderboard rows using textContent (XSS-safe).
 */
function renderLeaderboardList(container, entries, highlightName = '', diffFilter = 'all') {
  if (!container) return;
  container.innerHTML = '';
  const filtered = (entries || []).filter((item) => {
    const spd = Number(item.speed) || 1;
    if (diffFilter === 'hard') return spd >= 1.2;
    if (diffFilter === 'normal') return spd < 1.2;
    return true;
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'lb-empty';
    empty.textContent =
      diffFilter === 'all'
        ? '目前尚無上榜紀錄，快用 Normal 或 Hard 難度搶下第一名吧！'
        : `此難度（${diffFilter.toUpperCase()}）尚無上榜紀錄，等你來破紀錄！`;
    container.appendChild(empty);
    return;
  }

  const normHighlight = highlightName ? highlightName.trim().toLowerCase() : '';
  const isDesktopResultTable = isDesktop && container === resultLbList;

  filtered.forEach((item, idx) => {
    const name = item.playerName || item.player_name || 'Anonymous';
    const score = Number(item.score) || 0;
    const accuracy = Number(item.accuracy) || 0;
    const rank = item.rank || 'C';
    const isHard = Number(item.speed) >= 1.2;

    const row = document.createElement('div');
    row.className = 'lb-row';
    if (!item.isDemo && normHighlight && name.toLowerCase() === normHighlight) {
      row.classList.add('is-me');
    }

    const posEl = document.createElement('span');
    posEl.className = 'lb-pos';
    posEl.textContent = isDesktopResultTable
      ? `#${idx + 1}`
      : idx === 0
      ? '🥇'
      : idx === 1
      ? '🥈'
      : idx === 2
      ? '🥉'
      : `#${idx + 1}`;

    const playerEl = document.createElement('div');
    playerEl.className = 'lb-player';

    const nameRow = document.createElement('span');
    nameRow.className = 'lb-name';

    const nameTextWrap = document.createElement('span');
    nameTextWrap.className = 'lb-name-text';
    nameTextWrap.textContent = name;
    if (item.isDemo) {
      const demoTag = document.createElement('small');
      demoTag.className = 'lb-demo-tag';
      demoTag.textContent = ' (示範)';
      nameTextWrap.appendChild(demoTag);
    }
    nameRow.appendChild(nameTextWrap);

    const diffBadge = document.createElement('span');
    diffBadge.className = `lb-diff-badge ${isHard ? 'hard' : 'normal'}`;
    diffBadge.textContent = isDesktopResultTable
      ? isHard
        ? 'Hard'
        : 'Normal'
      : isHard
      ? 'HARD'
      : 'NORMAL';

    const scoreEl = document.createElement('span');
    scoreEl.className = 'lb-score';
    scoreEl.textContent = score.toLocaleString();

    const rankEl = document.createElement('span');
    rankEl.className = `lb-rank-pill rank-${rank}`;
    rankEl.textContent = rank;

    if (isDesktopResultTable) {
      playerEl.appendChild(nameRow);
      const diffCell = document.createElement('span');
      diffCell.className = 'lb-diff-cell';
      diffCell.appendChild(diffBadge);
      const accEl = document.createElement('span');
      accEl.className = 'lb-acc';
      accEl.textContent = `${accuracy}%`;
      row.append(posEl, playerEl, diffCell, scoreEl, accEl, rankEl);
    } else {
      nameRow.appendChild(diffBadge);
      playerEl.appendChild(nameRow);
      row.append(posEl, playerEl, scoreEl, rankEl);
    }
    container.appendChild(row);
  });
}

async function showResultScreen(res, isNewBest = false) {
  lastResult = res;

  const rankEl = document.getElementById('result-rank');
  if (rankEl) {
    rankEl.textContent = res.rank;
    rankEl.className = `result-rank-mega rank-${res.rank}`;
  }

  const stageTitleEl = document.getElementById('result-stage-title');
  if (stageTitleEl) {
    const stageNumStr = String(res.stage.number).padStart(2, '0');
    stageTitleEl.textContent = isDesktop
      ? `STAGE ${stageNumStr} • ${res.stage.title}`
      : res.stage.title;
  }

  const resScoreEl = document.getElementById('res-score');
  const resAccEl = document.getElementById('res-accuracy');
  const resComboEl = document.getElementById('res-combo');
  const resJudgementsEl = document.getElementById('res-judgements');
  const resPerfectEl = document.getElementById('res-perfect');
  const resGoodEl = document.getElementById('res-good');
  const resMissEl = document.getElementById('res-miss');

  if (resScoreEl) resScoreEl.textContent = res.score.toLocaleString();
  if (resAccEl) resAccEl.textContent = `${res.accuracy}%`;
  if (resComboEl) resComboEl.textContent = String(res.maxCombo);
  if (resJudgementsEl) {
    resJudgementsEl.textContent = `${res.perfectCount} / ${res.goodCount} / ${res.missCount}`;
  }
  if (resPerfectEl) resPerfectEl.textContent = String(res.perfectCount ?? 0);
  if (resGoodEl) resGoodEl.textContent = String(res.goodCount ?? 0);
  if (resMissEl) resMissEl.textContent = String(res.missCount ?? 0);

  // Desktop Rainbow Timing Meter Dot
  const timingDot = document.getElementById('desktop-timing-dot');
  if (timingDot) {
    const avgMs = Number(res.avgOffsetMs) || 0;
    const pct = Math.max(8, Math.min(92, 50 + (avgMs / 80) * 42));
    timingDot.style.left = `${pct.toFixed(1)}%`;
  }

  // Badges: NEW BEST! & FULL COMBO!
  if (resBadges) {
    resBadges.innerHTML = '';
    if (isNewBest) {
      const b = document.createElement('span');
      b.className = 'res-badge new-best';
      b.textContent = '★ NEW BEST!';
      resBadges.appendChild(b);
    }
    if (res.isFullCombo) {
      const b = document.createElement('span');
      b.className = 'res-badge full-combo';
      b.textContent = '⚡ FULL COMBO!';
      resBadges.appendChild(b);
    }
  }

  let timingAdvice = '節奏感超穩，已經有搖滾英雄的實力！';
  if (res.avgOffsetMs < -18) {
    timingAdvice = `平均偏快 ${Math.abs(res.avgOffsetMs)}ms（搶拍），試著跟著節拍器穩住拍點。`;
  } else if (res.avgOffsetMs > 18) {
    timingAdvice = `平均偏慢 +${res.avgOffsetMs}ms（拖拍），可以提前一點預備下一個音符！`;
  }

  const feedbackBox = document.getElementById('res-feedback-box');
  if (feedbackBox) {
    feedbackBox.innerHTML = isDesktop
      ? `<strong>⚡ 節奏分析：</strong>${timingAdvice} <span style="color:#35e8ff; font-weight:800;">（搶拍 ${res.earlyCount} / 拖拍 ${res.lateCount}）</span>`
      : `
        <strong>⚡ 搖滾節奏與樂理分析：</strong>${timingAdvice}<br/>
        <span style="color:#35e8ff; font-weight:800;">⏱ 偏移分布：搶拍 ${res.earlyCount} 次 / 拖拍 ${res.lateCount} 次</span><br/>
        <span style="color:#9eb3d0;">💡 重點複習：${res.stage.theoryTip}</span>
      `;
  }

  const nextBtn = document.getElementById('btn-next-stage');
  if (nextBtn) {
    nextBtn.style.display = activeStageIndex < STAGES.length - 1 ? '' : 'none';
  }

  // Reset inline leaderboard UI before fetching
  lbSpeedNotice.classList.add('hidden');
  lbEntryForm.classList.add('hidden');
  lbFormMsg.textContent = '';
  lbFormMsg.classList.remove('err');
  btnLbSubmit.disabled = false;
  btnLbSubmit.textContent = isDesktop ? '登錄成績' : '🏆 登錄英雄榜 SUBMIT';
  resultLbList.innerHTML = '<div class="lb-empty">載入英雄榜中...</div>';
  resultLbBadge.textContent = '';

  showScreen(resultScreen);

  // Load live Top-10 for this stage & drum mode (2-drum vs 1-drum separate boards)
  const lbStageKey = getLeaderboardStageKey(res.stage.id, res.singleDrumMode);
  const board = await leaderboardClient.fetchTop10(lbStageKey);
  const modeTag = res.singleDrumMode ? '單鼓' : '雙鼓';
  const displayEntries = board.isLocalFallback
    ? mergeWithDemoChallengers(board.top10, lbStageKey, true)
    : board.top10;
  resultLbBadge.textContent = !board.isLocalFallback
    ? `${modeTag}·全球英雄榜`
    : board.top10.length > 0
    ? `${modeTag}·本機榜`
    : `${modeTag}·示範英雄榜`;
  renderLeaderboardList(resultLbList, displayEntries);

  if (res.speed < 1) {
    lbSpeedNotice.classList.remove('hidden');
  } else {
    const scoreEligible = isDesktop ? res.score >= 0 : res.score > 0;
    const qualifies =
      scoreEligible && (board.top10.length < 10 || res.score > (board.cutoffScore || 0));
    if (qualifies) {
      const saved = leaderboardClient.getSavedPlayerProfile();
      lbInputName.value = saved.playerName || '';
      lbEntryForm.classList.remove('hidden');
    }
  }
}

// Inline Result Leaderboard Form Submission
lbEntryForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!lastResult) return;

  const playerName = lbInputName.value.trim();
  const classCode = '';
  if (!playerName) {
    lbFormMsg.textContent = '請輸入暱稱（1–16字）';
    lbFormMsg.classList.add('err');
    return;
  }

  btnLbSubmit.disabled = true;
  btnLbSubmit.textContent = '提交中...';
  lbFormMsg.textContent = '';
  lbFormMsg.classList.remove('err');

  const resp = await leaderboardClient.submitScore({
    stageId: getLeaderboardStageKey(lastResult.stage.id, lastResult.singleDrumMode),
    playerName,
    classCode,
    score: lastResult.score,
    accuracy: lastResult.accuracy,
    rank: lastResult.rank,
    maxCombo: lastResult.maxCombo,
    speed: lastResult.speed,
    perfectCount: lastResult.perfectCount,
    goodCount: lastResult.goodCount,
    missCount: lastResult.missCount,
  });

  if (resp.error) {
    lbFormMsg.textContent = resp.error;
    lbFormMsg.classList.add('err');
    btnLbSubmit.disabled = false;
    btnLbSubmit.textContent = '🏆 登錄英雄榜 SUBMIT';
    return;
  }

  lbFormMsg.classList.remove('err');
  lbFormMsg.textContent =
    resp.message ||
    (resp.placement ? `🎉 成功登錄第 ${resp.placement} 名！` : '已更新英雄榜！');
  btnLbSubmit.textContent = '✓ 已登錄英雄榜';

  if (Array.isArray(resp.top10)) {
    const lbStageKey = getLeaderboardStageKey(lastResult.stage.id, lastResult.singleDrumMode);
    const displayEntries = resp.isLocalFallback
      ? mergeWithDemoChallengers(resp.top10, lbStageKey, true)
      : resp.top10;
    resultLbBadge.textContent = resp.isLocalFallback ? '本機榜' : '全球英雄榜';
    renderLeaderboardList(resultLbList, displayEntries, playerName);
    refreshDesktopMenuTop3(lastResult.stage.id);
  }
});

// One-Click Share Score Challenge Button
if (btnShareScore) {
  btnShareScore.addEventListener('click', async () => {
    if (!lastResult) return;
    const diffLabel = lastResult.speed >= 1.25 ? 'Hard' : lastResult.speed < 1 ? 'Easy' : 'Normal';
    const shareUrl = window.location.origin.startsWith('http')
      ? window.location.origin + '/'
      : 'https://dashing-bublanina-1a040e.netlify.app/';
    const text = `🎸 我在《搖滾節拍！樂理英雄》${lastResult.stage.title}（${diffLabel}）拿下 ${lastResult.rank} 級 ${lastResult.score.toLocaleString()} 分（準確率 ${lastResult.accuracy}%）！敢來挑戰我的紀錄嗎？⚡\n${shareUrl}`;
    try {
      await navigator.clipboard.writeText(text);
      btnShareScore.textContent = '✓ 已複製戰績！快貼給朋友挑戰';
      setTimeout(() => {
        btnShareScore.textContent = '📣 複製戰績挑戰好友 SHARE';
      }, 2400);
    } catch {
      window.prompt('複製以下戰績傳給朋友挑戰：', text);
    }
  });
}

// Menu Top-10 Leaderboard Modal (with 2-Drum / 1-Drum + Stage + Difficulty Filter)
let modalLbMode = 'dual'; // 'dual' | 'single'
let modalLbStage = 'stage-1';
let modalLbDiff = 'all';
let modalLbCache = [];

async function loadModalLeaderboard(stageId) {
  modalLbStage = stageId;
  document.querySelectorAll('#lb-mode-tabs .lb-mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lbMode === modalLbMode);
  });
  document.querySelectorAll('#lb-stage-tabs .lb-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.lbStage === stageId);
  });
  modalLbList.innerHTML = '<div class="lb-empty">載入英雄榜中...</div>';
  const lbKey = getLeaderboardStageKey(stageId, modalLbMode === 'single');
  const board = await leaderboardClient.fetchTop10(lbKey);
  const rawEntries = board.top10 || [];
  modalLbCache = board.isLocalFallback
    ? mergeWithDemoChallengers(rawEntries, lbKey, true)
    : rawEntries;
  const modeTag = modalLbMode === 'single' ? '單鼓' : '雙鼓';
  modalLbBadge.textContent = !board.isLocalFallback
    ? `${modeTag}·全球英雄榜`
    : rawEntries.length > 0
    ? `${modeTag}·本機榜`
    : `${modeTag}·示範英雄榜`;
  const saved = leaderboardClient.getSavedPlayerProfile();
  renderLeaderboardList(modalLbList, modalLbCache, saved.playerName, modalLbDiff);
}

document.querySelectorAll('#lb-mode-tabs .lb-mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    modalLbMode = btn.dataset.lbMode || 'dual';
    loadModalLeaderboard(modalLbStage);
  });
});

document.querySelectorAll('#lb-diff-tabs .lb-diff-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    modalLbDiff = btn.dataset.lbDiff || 'all';
    document.querySelectorAll('#lb-diff-tabs .lb-diff-btn').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    const saved = leaderboardClient.getSavedPlayerProfile();
    renderLeaderboardList(modalLbList, modalLbCache, saved.playerName, modalLbDiff);
  });
});

document.getElementById('btn-open-leaderboard').addEventListener('click', () => {
  leaderboardModal.classList.remove('hidden');
  modalLbMode = settings.singleDrumMode ? 'single' : 'dual';
  const stageId = STAGES[activeStageIndex]?.id || 'stage-1';
  loadModalLeaderboard(stageId);
});

document.getElementById('btn-close-leaderboard').addEventListener('click', () => {
  leaderboardModal.classList.add('hidden');
});

document.querySelectorAll('#lb-stage-tabs .lb-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    loadModalLeaderboard(tab.dataset.lbStage);
  });
});

// Splash Screen -> Play Exciting Stinger + Enter Menu with Rock BGM
function enterMenuFromSplash() {
  soundEngine.ensureContext();
  soundEngine.playStartStinger();
  renderStageCarousel();
  showScreen(menuScreen);
}

document.getElementById('btn-play-now').addEventListener('click', (e) => {
  e.stopPropagation();
  enterMenuFromSplash();
});
document.querySelector('.splash-stage')?.addEventListener('click', (e) => {
  if (e.target.closest('a')) return;
  enterMenuFromSplash();
});
document.getElementById('btn-back-splash').addEventListener('click', () => showScreen(splashScreen));

// Carousel Navigation (Buttons + Touch Swipe + Slide Animation)
function goPrevStage() {
  activeStageIndex = (activeStageIndex - 1 + STAGES.length) % STAGES.length;
  renderStageCarousel('prev');
}

function goNextStage() {
  activeStageIndex = (activeStageIndex + 1) % STAGES.length;
  renderStageCarousel('next');
}

document.getElementById('btn-prev-stage').addEventListener('click', goPrevStage);
document.getElementById('btn-next-stage-nav').addEventListener('click', goNextStage);

let carouselTouchStartX = null;
stageCarouselCard.addEventListener(
  'touchstart',
  (e) => {
    carouselTouchStartX = e.touches[0]?.clientX ?? null;
  },
  { passive: true }
);
stageCarouselCard.addEventListener(
  'touchend',
  (e) => {
    if (carouselTouchStartX === null) return;
    const endX = e.changedTouches[0]?.clientX ?? carouselTouchStartX;
    const dx = endX - carouselTouchStartX;
    carouselTouchStartX = null;
    if (Math.abs(dx) > 40) {
      if (dx < 0) goNextStage();
      else goPrevStage();
    }
  },
  { passive: true }
);

document.getElementById('btn-rock-on').addEventListener('click', () => {
  startStage(activeStageIndex);
});

// Drum Mode Toggle (Dual 2-Drum vs Single 1-Drum Pure Rhythm)
document.querySelectorAll('.drum-mode-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.drum-mode-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    settings.singleDrumMode = btn.dataset.drumMode === 'single';
    const curStage = STAGES[activeStageIndex];
    if (curStage) refreshDesktopMenuTop3(curStage.id);
  });
});

// Difficulty Mode Controls (Easy / Normal / Hard)
document.querySelectorAll('.speed-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.speed-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    settings.speed = parseFloat(btn.dataset.speed);
    settings.mode = btn.dataset.mode || 'normal';
  });
});

document.getElementById('toggle-metronome')?.addEventListener('change', (e) => {
  settings.metronomeEnabled = e.target.checked;
});

document.getElementById('toggle-counting')?.addEventListener('change', (e) => {
  settings.showCounting = e.target.checked;
});

// Settings, Guide & Pause Modals
const openSettings = () => settingsModal.classList.remove('hidden');
document.getElementById('btn-settings-top')?.addEventListener('click', openSettings);
document.getElementById('btn-open-settings')?.addEventListener('click', openSettings);
document.getElementById('btn-settings-pause')?.addEventListener('click', openSettings);
document.getElementById('btn-settings-game')?.addEventListener('click', () => {
  if (engine.state === 'playing') {
    engine.pause();
    pauseModal.classList.remove('hidden');
  }
  settingsModal.classList.remove('hidden');
});
document.getElementById('btn-close-settings')?.addEventListener('click', () => settingsModal.classList.add('hidden'));

const openGuide = () => guideModal.classList.remove('hidden');
document.getElementById('btn-guide')?.addEventListener('click', openGuide);
document.getElementById('btn-close-guide')?.addEventListener('click', () => guideModal.classList.add('hidden'));

document.getElementById('btn-pause')?.addEventListener('click', () => {
  engine.pause();
  pauseModal.classList.remove('hidden');
});

document.getElementById('btn-resume').addEventListener('click', () => {
  pauseModal.classList.add('hidden');
  engine.resume();
});

document.getElementById('btn-restart-pause').addEventListener('click', () => startStage(activeStageIndex));

document.getElementById('btn-quit-pause').addEventListener('click', () => {
  engine.stop();
  pauseModal.classList.add('hidden');
  renderStageCarousel();
  showScreen(menuScreen);
});

document.getElementById('btn-retry').addEventListener('click', () => startStage(activeStageIndex));
document.getElementById('btn-next-stage').addEventListener('click', () => {
  if (activeStageIndex < STAGES.length - 1) startStage(activeStageIndex + 1);
});
document.getElementById('btn-back-menu').addEventListener('click', () => {
  renderStageCarousel();
  showScreen(menuScreen);
});

// Keyboard & Drum Pad Controls (Supports 2-Drum Swap + 1-Drum Any-Key)
function getKeyMapping(code) {
  if (settings.singleDrumMode) {
    if (code === 'KeyD' || code === 'KeyF' || code === 'KeyJ' || code === 'KeyK' || code === 'Space') {
      return { voice: 'ka', padId: 'pad-single' };
    }
    return null;
  }
  const leftVoice = settings.swapPads ? 'don' : 'ka';
  const rightVoice = settings.swapPads ? 'ka' : 'don';
  if (code === 'KeyD' || code === 'KeyF') return { voice: leftVoice, padId: 'pad-left' };
  if (code === 'KeyJ' || code === 'KeyK') return { voice: rightVoice, padId: 'pad-right' };
  return null;
}

function triggerPadVisual(padId, active, keyCode = null) {
  const el = document.getElementById(padId);
  if (!el) return;
  el.classList.toggle('pressed', active);
  if (keyCode) {
    const keycap = el.querySelector(`[data-key="${keyCode}"]`);
    if (keycap) keycap.classList.toggle('pressed', active);
  }
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.code === 'Escape') {
    if (!settingsModal.classList.contains('hidden')) {
      settingsModal.classList.add('hidden');
      return;
    }
    if (!leaderboardModal.classList.contains('hidden')) {
      leaderboardModal.classList.add('hidden');
      return;
    }
    if (!guideModal.classList.contains('hidden')) {
      guideModal.classList.add('hidden');
      return;
    }
    if (gameScreen.classList.contains('active')) {
      if (pauseModal.classList.contains('hidden')) {
        engine.pause();
        pauseModal.classList.remove('hidden');
      } else {
        pauseModal.classList.add('hidden');
        engine.resume();
      }
      return;
    }
  }

  if (splashScreen.classList.contains('active') && (e.code === 'Enter' || e.code === 'Space')) {
    e.preventDefault();
    enterMenuFromSplash();
    return;
  }

  if (
    menuScreen.classList.contains('active') &&
    guideModal.classList.contains('hidden') &&
    settingsModal.classList.contains('hidden') &&
    leaderboardModal.classList.contains('hidden')
  ) {
    if (e.code === 'ArrowLeft') goPrevStage();
    else if (e.code === 'ArrowRight') goNextStage();
    else if (e.code === 'Enter') {
      e.preventDefault();
      startStage(activeStageIndex);
    }
    return;
  }

  const mapping = getKeyMapping(e.code);
  if (
    mapping &&
    gameScreen.classList.contains('active') &&
    pauseModal.classList.contains('hidden') &&
    settingsModal.classList.contains('hidden')
  ) {
    triggerPadVisual(mapping.padId, true, e.code);
    engine.handleHit(mapping.voice);
  }
});

window.addEventListener('keyup', (e) => {
  const mapping = getKeyMapping(e.code);
  if (mapping) triggerPadVisual(mapping.padId, false, e.code);
});

document.querySelectorAll('.taiko-zone').forEach((pad) => {
  const press = (e) => {
    e.preventDefault();
    pad.classList.add('pressed');
    engine.handleHit(pad.dataset.voice);
  };
  const release = (e) => {
    if (e && e.cancelable) e.preventDefault();
    pad.classList.remove('pressed');
  };

  pad.addEventListener('pointerdown', press);
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);
  pad.addEventListener('pointerleave', release);
});

// Prevent iOS Safari / Mobile double-tap & pinch zoom during rapid gameplay tapping
gameScreen.addEventListener('dblclick', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => {
  if (gameScreen.classList.contains('active')) e.preventDefault();
});

window.addEventListener('resize', () => {
  if (gameScreen.classList.contains('active')) {
    renderer.resize();
  }
});

// Initialize controls & menu carousel
initSettingsControls();
initMicModeControls();
renderStageCarousel();

function updateMicModeUI() {
  if (toggleMicMode) toggleMicMode.checked = settings.micMode;
  if (btnOpenMicCal) {
    btnOpenMicCal.classList.toggle('mic-on', settings.micMode);
    btnOpenMicCal.textContent = settings.micMode ? '🎙️ 收音中 ON' : '🎙️ 實體收音';
  }
  if (gameMicStrip) {
    gameMicStrip.classList.toggle('hidden', !settings.micMode);
  }
}

function initMicModeControls() {
  const micErrorBox = document.getElementById('mic-error-box');
  const micHzReadout = document.getElementById('mic-hz-readout');
  const micMeterFill = document.getElementById('mic-meter-fill');
  const micMeterThresh = document.getElementById('mic-meter-thresh');
  const micLightSnare = document.getElementById('mic-light-snare');
  const micLightKick = document.getElementById('mic-light-kick');
  const btnStep1 = document.getElementById('btn-mic-step1');
  const btnStep2 = document.getElementById('btn-mic-step2');
  const btnStep3 = document.getElementById('btn-mic-step3');
  const step1Status = document.getElementById('mic-step1-status');
  const step2Status = document.getElementById('mic-step2-status');
  const step3Status = document.getElementById('mic-step3-status');
  const inputMicSens = document.getElementById('input-mic-sens');
  const micSensVal = document.getElementById('mic-sens-val');

  if (inputMicSens && micSensVal) {
    const pct = Math.round((micDetector.cal.sensitivity || 1) * 100);
    inputMicSens.value = String(pct);
    micSensVal.textContent = `${pct}%`;
    inputMicSens.addEventListener('input', (e) => {
      const val = Number(e.target.value) || 100;
      micSensVal.textContent = `${val}%`;
      micDetector.setSensitivity(val / 100);
    });
  }

  // Live audio meter callback
  micDetector.onMeter = ({ rms, centroidHz, threshold }) => {
    const levelPct = Math.min(100, Math.round((rms / 0.28) * 100));
    const threshPct = Math.min(95, Math.round((threshold / 0.28) * 100));

    if (!micCalModal.classList.contains('hidden')) {
      if (micMeterFill) micMeterFill.style.width = `${levelPct}%`;
      if (micMeterThresh) micMeterThresh.style.left = `${threshPct}%`;
      if (micHzReadout) micHzReadout.textContent = `${Math.round(centroidHz)} Hz`;
    }

    if (settings.micMode && gameScreen.classList.contains('active') && gameMicLevel) {
      gameMicLevel.style.width = `${levelPct}%`;
    }
  };

  // Real-time acoustic hit callback
  micDetector.onHit = (voice, meta) => {
    // 1. Calibration modal live test lights
    if (!micCalModal.classList.contains('hidden')) {
      const el = voice === 'ka' ? micLightSnare : micLightKick;
      if (el) {
        el.classList.add('lit');
        window.setTimeout(() => el.classList.remove('lit'), 180);
      }
      return;
    }

    // 2. Active gameplay hit
    if (
      settings.micMode &&
      gameScreen.classList.contains('active') &&
      pauseModal.classList.contains('hidden') &&
      settingsModal.classList.contains('hidden')
    ) {
      const effectiveVoice = settings.singleDrumMode ? 'ka' : voice;
      const targetPadId = settings.singleDrumMode
        ? 'pad-single'
        : padLeft?.dataset.voice === effectiveVoice
        ? 'pad-left'
        : 'pad-right';
      triggerPadVisual(targetPadId, true);
      window.setTimeout(() => triggerPadVisual(targetPadId, false), 95);
      if (gameMicDetected) {
        gameMicDetected.textContent = settings.singleDrumMode
          ? `🥁 感應命中 (${Math.round(meta.centroidHz)}Hz)`
          : effectiveVoice === 'ka'
          ? `🔵 SNARE (${Math.round(meta.centroidHz)}Hz)`
          : `🔴 KICK (${Math.round(meta.centroidHz)}Hz)`;
      }
      engine.handleHit(effectiveVoice);
    }
  };

  async function openMicCalibration() {
    settingsModal.classList.add('hidden');
    micCalModal.classList.remove('hidden');
    micErrorBox.classList.add('hidden');
    stopMenuMusic();

    const res = await micDetector.start();
    if (!res.ok) {
      micErrorBox.textContent = res.error;
      micErrorBox.classList.remove('hidden');
    } else if (micDetector.cal.calibrated) {
      step2Status.textContent = `已校正：約 ${micDetector.cal.kickCentroid} Hz`;
      step3Status.textContent = `已校正：約 ${micDetector.cal.snareCentroid} Hz`;
    }
  }

  btnOpenMicCal?.addEventListener('click', openMicCalibration);
  document.getElementById('btn-cal-from-settings')?.addEventListener('click', openMicCalibration);

  toggleMicMode?.addEventListener('change', async (e) => {
    if (e.target.checked) {
      await openMicCalibration();
    } else {
      settings.micMode = false;
      micDetector.stop();
      updateMicModeUI();
    }
  });

  btnStep1?.addEventListener('click', () => {
    btnStep1.disabled = true;
    step1Status.textContent = '量度中... 請保持安靜 1 秒';
    micDetector.measureNoiseFloor((floor) => {
      btnStep1.disabled = false;
      step1Status.textContent = `✓ 底噪完成 (${(floor * 100).toFixed(1)}%)`;
    });
  });

  btnStep2?.addEventListener('click', () => {
    btnStep2.textContent = '請敲 3 下... (0/3)';
    step2Status.textContent = '請敲擊你的大鼓物件（如桌面/大腿）3 下';
    micDetector.startSampleCapture(
      'don',
      (cnt) => {
        btnStep2.textContent = `請敲 3 下... (${cnt}/3)`;
      },
      (avgHz) => {
        btnStep2.textContent = '重錄大鼓';
        step2Status.textContent = `✓ KICK 基準：${avgHz} Hz`;
      }
    );
  });

  btnStep3?.addEventListener('click', () => {
    btnStep3.textContent = '請敲 3 下... (0/3)';
    step3Status.textContent = '請敲擊你的小鼓物件（如拍手/敲筆）3 下';
    micDetector.startSampleCapture(
      'ka',
      (cnt) => {
        btnStep3.textContent = `請敲 3 下... (${cnt}/3)`;
      },
      (avgHz) => {
        btnStep3.textContent = '重錄小鼓';
        step3Status.textContent = `✓ SNARE 基準：${avgHz} Hz`;
      }
    );
  });

  document.getElementById('btn-mic-enable-close')?.addEventListener('click', async () => {
    micDetector.cancelCapture();
    const res = await micDetector.start();
    if (!res.ok) {
      micErrorBox.textContent = res.error;
      micErrorBox.classList.remove('hidden');
      return;
    }
    settings.micMode = true;
    updateMicModeUI();
    micCalModal.classList.add('hidden');
    if (menuScreen.classList.contains('active')) startMenuMusic();
  });

  document.getElementById('btn-mic-disable-close')?.addEventListener('click', () => {
    micDetector.cancelCapture();
    micDetector.stop();
    settings.micMode = false;
    updateMicModeUI();
    micCalModal.classList.add('hidden');
    if (menuScreen.classList.contains('active')) startMenuMusic();
  });

  updateMicModeUI();
}
