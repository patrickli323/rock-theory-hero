import { STAGES } from './charts/stages.js';
import { progressStore } from './storage/progressStore.js';
import { leaderboardClient } from './storage/leaderboardClient.js';
import { soundEngine } from './audio/soundEngine.js';
import { NotationRenderer } from './game/notationRenderer.js';
import { GameEngine } from './game/gameEngine.js';
import { MascotController } from './ui/mascot.js';

const OFFSET_STORAGE_KEY = 'rock_theory_hero_audio_offset_v1';

function loadAudioOffset() {
  try {
    const raw = localStorage.getItem(OFFSET_STORAGE_KEY);
    const val = Number(raw);
    if (Number.isFinite(val)) return Math.max(-150, Math.min(150, Math.round(val)));
  } catch {
    // Ignore storage errors
  }
  return 0;
}

function saveAudioOffset(ms) {
  try {
    localStorage.setItem(OFFSET_STORAGE_KEY, String(ms));
  } catch {
    // Ignore storage errors
  }
}

const settings = {
  speed: 1,
  metronomeEnabled: true,
  showCounting: true,
  audioOffsetMs: loadAudioOffset(),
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
const lbInputClass = document.getElementById('lb-input-class');
const btnLbSubmit = document.getElementById('btn-lb-submit');
const lbFormMsg = document.getElementById('lb-form-msg');
const resultLbList = document.getElementById('result-lb-list');
const resultLbBadge = document.getElementById('result-lb-badge');

// Modals
const pauseModal = document.getElementById('pause-modal');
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

function formatOffsetLabel(ms) {
  return ms > 0 ? `+${ms}ms` : `${ms}ms`;
}

function initAudioOffsetControl() {
  if (!inputAudioOffset || !audioOffsetVal) return;
  inputAudioOffset.value = String(settings.audioOffsetMs);
  audioOffsetVal.textContent = formatOffsetLabel(settings.audioOffsetMs);

  inputAudioOffset.addEventListener('input', (e) => {
    const val = Math.max(-150, Math.min(150, Number(e.target.value) || 0));
    settings.audioOffsetMs = val;
    audioOffsetVal.textContent = formatOffsetLabel(val);
    saveAudioOffset(val);
  });
}

function showScreen(target) {
  if (target === splashScreen) {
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
  statPlays.textContent = String(plays);
  statTotalScore.textContent = totalScore.toLocaleString();
}

function renderStageCarousel() {
  renderTopStats();
  const stage = STAGES[activeStageIndex];
  const nextStage = STAGES[(activeStageIndex + 1) % STAGES.length];
  const rec = progressStore.getStage(stage.id);
  const [top, bottom] = stage.timeSignature;
  const stageNumStr = String(stage.number).padStart(2, '0');
  const nextNumStr = String(nextStage.number).padStart(2, '0');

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

  pagerCurrent.textContent = `Stage ${stageNumStr}`;
  pagerNext.textContent = `Stage ${nextNumStr}`;
}

function startStage(index) {
  activeStageIndex = index;
  const stage = STAGES[index];
  const [top, bottom] = stage.timeSignature;

  hudStageMeta.textContent = `${stage.title} · ${top}/${bottom} 拍 · BPM ${Math.round(stage.bpm * settings.speed)} (${settings.speed}x)`;
  hudTheoryTip.textContent = `💡 本關重點：${stage.theoryTip}`;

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
function renderLeaderboardList(container, entries, highlightName = '') {
  container.innerHTML = '';
  if (!entries || entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'lb-empty';
    empty.textContent = '目前尚無上榜紀錄，快用 1.0x 原速搶下第一名吧！';
    container.appendChild(empty);
    return;
  }

  const normHighlight = highlightName ? highlightName.trim().toLowerCase() : '';

  entries.forEach((item, idx) => {
    const name = item.playerName || item.player_name || 'Anonymous';
    const classCode = item.classCode || item.class_code || '';
    const score = Number(item.score) || 0;
    const rank = item.rank || 'C';

    const row = document.createElement('div');
    row.className = 'lb-row';
    if (normHighlight && name.toLowerCase() === normHighlight) {
      row.classList.add('is-me');
    }

    const posEl = document.createElement('span');
    posEl.className = 'lb-pos';
    posEl.textContent = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;

    const playerEl = document.createElement('div');
    playerEl.className = 'lb-player';

    const nameEl = document.createElement('span');
    nameEl.className = 'lb-name';
    nameEl.textContent = name;
    playerEl.appendChild(nameEl);

    if (classCode) {
      const clsEl = document.createElement('span');
      clsEl.className = 'lb-class';
      clsEl.textContent = classCode;
      playerEl.appendChild(clsEl);
    }

    const scoreEl = document.createElement('span');
    scoreEl.className = 'lb-score';
    scoreEl.textContent = score.toLocaleString();

    const rankEl = document.createElement('span');
    rankEl.className = 'lb-rank-pill';
    rankEl.textContent = rank;

    row.appendChild(posEl);
    row.appendChild(playerEl);
    row.appendChild(scoreEl);
    row.appendChild(rankEl);
    container.appendChild(row);
  });
}

async function showResultScreen(res, isNewBest = false) {
  lastResult = res;

  const rankEl = document.getElementById('result-rank');
  rankEl.textContent = res.rank;
  rankEl.className = `result-rank-mega rank-${res.rank}`;
  document.getElementById('result-stage-title').textContent = res.stage.title;
  document.getElementById('res-score').textContent = res.score.toLocaleString();
  document.getElementById('res-accuracy').textContent = `${res.accuracy}%`;
  document.getElementById('res-combo').textContent = String(res.maxCombo);
  document.getElementById('res-judgements').textContent = `${res.perfectCount} / ${res.goodCount} / ${res.missCount}`;

  // Badges: NEW BEST! & FULL COMBO!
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

  let timingAdvice = '節奏感超穩，已經有搖滾英雄的實力！';
  if (res.avgOffsetMs < -18) {
    timingAdvice = `平均偏快 ${Math.abs(res.avgOffsetMs)}ms（搶拍），試著跟著節拍器穩住拍點。`;
  } else if (res.avgOffsetMs > 18) {
    timingAdvice = `平均偏慢 +${res.avgOffsetMs}ms（拖拍），可以提前一點預備下一個音符！`;
  }

  document.getElementById('res-feedback-box').innerHTML = `
    <strong>⚡ 搖滾節奏與樂理分析：</strong>${timingAdvice}<br/>
    <span style="color:#35e8ff; font-weight:800;">⏱ 偏移分布：搶拍 ${res.earlyCount} 次 / 拖拍 ${res.lateCount} 次</span><br/>
    <span style="color:#9eb3d0;">💡 重點複習：${res.stage.theoryTip}</span>
  `;

  const nextBtn = document.getElementById('btn-next-stage');
  nextBtn.style.display = activeStageIndex < STAGES.length - 1 ? 'block' : 'none';

  // Reset inline leaderboard UI before fetching
  lbSpeedNotice.classList.add('hidden');
  lbEntryForm.classList.add('hidden');
  lbFormMsg.textContent = '';
  lbFormMsg.classList.remove('err');
  btnLbSubmit.disabled = false;
  btnLbSubmit.textContent = '🏆 登錄英雄榜 SUBMIT';
  resultLbList.innerHTML = '<div class="lb-empty">載入英雄榜中...</div>';
  resultLbBadge.textContent = '';

  showScreen(resultScreen);

  // Load live Top-10 for this stage
  const board = await leaderboardClient.fetchTop10(res.stage.id);
  resultLbBadge.textContent = board.isLocalFallback ? '本機模擬榜' : '全球英雄榜';
  renderLeaderboardList(resultLbList, board.top10);

  if (res.speed !== 1) {
    lbSpeedNotice.classList.remove('hidden');
  } else {
    const qualifies =
      res.score > 0 && (board.top10.length < 10 || res.score > (board.cutoffScore || 0));
    if (qualifies) {
      const saved = leaderboardClient.getSavedPlayerProfile();
      lbInputName.value = saved.playerName || '';
      lbInputClass.value = saved.classCode || '';
      lbEntryForm.classList.remove('hidden');
    }
  }
}

// Inline Result Leaderboard Form Submission
lbEntryForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!lastResult) return;

  const playerName = lbInputName.value.trim();
  const classCode = lbInputClass.value.trim();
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
    stageId: lastResult.stage.id,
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
    resultLbBadge.textContent = resp.isLocalFallback ? '本機模擬榜' : '全球英雄榜';
    renderLeaderboardList(resultLbList, resp.top10, playerName);
  }
});

// Menu Top-10 Leaderboard Modal
async function loadModalLeaderboard(stageId) {
  document.querySelectorAll('#lb-stage-tabs .lb-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.lbStage === stageId);
  });
  modalLbList.innerHTML = '<div class="lb-empty">載入英雄榜中...</div>';
  const board = await leaderboardClient.fetchTop10(stageId);
  modalLbBadge.textContent = board.isLocalFallback ? '本機模擬榜' : '全球英雄榜';
  const saved = leaderboardClient.getSavedPlayerProfile();
  renderLeaderboardList(modalLbList, board.top10, saved.playerName);
}

document.getElementById('btn-open-leaderboard').addEventListener('click', () => {
  leaderboardModal.classList.remove('hidden');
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

// Splash Screen -> Enter Menu
function enterMenuFromSplash() {
  soundEngine.ensureContext();
  soundEngine.playKa();
  renderStageCarousel();
  showScreen(menuScreen);
}

document.getElementById('btn-play-now').addEventListener('click', (e) => {
  e.stopPropagation();
  enterMenuFromSplash();
});
document.querySelector('.splash-stage').addEventListener('click', enterMenuFromSplash);
document.getElementById('btn-back-splash').addEventListener('click', () => showScreen(splashScreen));

// Carousel Navigation
document.getElementById('btn-prev-stage').addEventListener('click', () => {
  activeStageIndex = (activeStageIndex - 1 + STAGES.length) % STAGES.length;
  renderStageCarousel();
});

document.getElementById('btn-next-stage-nav').addEventListener('click', () => {
  activeStageIndex = (activeStageIndex + 1) % STAGES.length;
  renderStageCarousel();
});

document.getElementById('btn-rock-on').addEventListener('click', () => {
  startStage(activeStageIndex);
});

// Practice Controls
document.querySelectorAll('.speed-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.speed-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    settings.speed = parseFloat(btn.dataset.speed);
  });
});

document.getElementById('toggle-metronome').addEventListener('change', (e) => {
  settings.metronomeEnabled = e.target.checked;
});

document.getElementById('toggle-counting').addEventListener('change', (e) => {
  settings.showCounting = e.target.checked;
});

// Guide & Pause Modals
const openGuide = () => guideModal.classList.remove('hidden');
document.getElementById('btn-guide').addEventListener('click', openGuide);
document.getElementById('btn-guide-top').addEventListener('click', openGuide);
document.getElementById('btn-close-guide').addEventListener('click', () => guideModal.classList.add('hidden'));

document.getElementById('btn-pause').addEventListener('click', () => {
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

// Keyboard & Drum Pad Controls
const KEY_MAP = {
  KeyD: { voice: 'ka', padId: 'pad-ka-left' },
  KeyK: { voice: 'ka', padId: 'pad-ka-right' },
  KeyF: { voice: 'don', padId: 'pad-don-left' },
  KeyJ: { voice: 'don', padId: 'pad-don-right' },
};

function triggerPadVisual(padId, active) {
  const el = document.getElementById(padId);
  if (el) el.classList.toggle('pressed', active);
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  // Do not hijack keys while typing in leaderboard input fields
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.code === 'Escape') {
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
    leaderboardModal.classList.contains('hidden')
  ) {
    if (e.code === 'ArrowLeft') {
      activeStageIndex = (activeStageIndex - 1 + STAGES.length) % STAGES.length;
      renderStageCarousel();
    } else if (e.code === 'ArrowRight') {
      activeStageIndex = (activeStageIndex + 1) % STAGES.length;
      renderStageCarousel();
    }
    return;
  }

  const mapping = KEY_MAP[e.code];
  if (mapping && gameScreen.classList.contains('active') && pauseModal.classList.contains('hidden')) {
    triggerPadVisual(mapping.padId, true);
    engine.handleHit(mapping.voice);
  }
});

window.addEventListener('keyup', (e) => {
  const mapping = KEY_MAP[e.code];
  if (mapping) triggerPadVisual(mapping.padId, false);
});

document.querySelectorAll('.taiko-zone').forEach((pad) => {
  const voice = pad.dataset.voice;
  const press = (e) => {
    e.preventDefault();
    pad.classList.add('pressed');
    engine.handleHit(voice);
  };
  const release = () => pad.classList.remove('pressed');

  pad.addEventListener('pointerdown', press);
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointerleave', release);
});

window.addEventListener('resize', () => {
  if (gameScreen.classList.contains('active')) {
    renderer.resize();
  }
});

// Initialize controls & menu carousel
initAudioOffsetControl();
renderStageCarousel();
