/**
 * Neon Guitar Hero Rhythm Notation Renderer:
 * - Glowing cyan SNARE (top) & crimson KICK (bottom) neon pills and horizontal strings
 * - Dynamic PX_PER_BEAT for wide desktop sight-reading & mobile readability
 * - Translucent glowing neon music notation with sustain guides, safe cross-lane beams,
 *   non-clipping triplet brackets & bright glowing rests
 * - Top-right EARLY | —●— | LATE timing bar (zero overlap with HIT_X judgement popups)
 * - Stable sight-reading canvas (no staff jitter) + Star Power lightning rail overdrive
 */

export class NotationRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 440;
    this.height = 205;
    this.hitEffects = [];
    this.flames = [];
    this.sparks = [];
    this.judgePopups = [];
    this.donFlash = 0;
    this.kaFlash = 0;
    this.frameTick = 0;
    this.lastOffsetMs = 0;
    this.hasTimingData = false;
    this.resize();
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.width = rect && rect.width > 0 ? rect.width : 440;
    this.height = rect && rect.height > 0 ? rect.height : 205;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _getHitX() {
    if (this.width >= 900) return 188;
    return this.width < 520 ? 112 : 132;
  }

  _isDesktopWide() {
    return this.width >= 900;
  }

  _getLaneGeometry() {
    const h = this.height;
    if (this._isDesktopWide()) {
      const trackBottomY = h - 32;
      const splitY = trackBottomY * 0.5;
      const kaY = this.singleMode ? trackBottomY * 0.52 : splitY * 0.54;
      const donY = this.singleMode ? trackBottomY * 0.52 : splitY + (trackBottomY - splitY) * 0.54;
      const midY = this.singleMode ? trackBottomY * 0.52 : splitY;
      return { kaY, donY, midY, splitY, trackBottomY };
    }
    const kaY = this.singleMode ? h * 0.52 : h * 0.34;
    const donY = this.singleMode ? h * 0.52 : h * 0.70;
    const midY = this.singleMode ? h * 0.52 : (kaY + donY) / 2;
    return { kaY, donY, midY, splitY: midY, trackBottomY: h - 22 };
  }

  _getPxPerBeat(timeSignature) {
    const [beatsPerMeasure, beatUnit] = timeSignature || [4, 4];
    const hitX = this._getHitX();
    const previewW = Math.max(180, this.width - hitX - 24);
    const isDesktopWide = this.width >= 900;
    const isWide = this.width >= 600;

    let targetBeatsAhead;
    if (beatUnit === 8 && beatsPerMeasure === 6) {
      targetBeatsAhead = isDesktopWide ? 9.6 : isWide ? 6.4 : 4.2;
    } else {
      targetBeatsAhead = isDesktopWide ? 8.2 : isWide ? 4.3 : 2.8;
    }

    const computed = previewW / targetBeatsAhead;
    return Math.max(68, Math.min(165, computed));
  }

  /**
   * Trigger visual hit flash on lane string & receptor (no staff shake for crisp sight-reading).
   * @param {'don'|'ka'} voice
   */
  flashPad(voice) {
    if (voice === 'don') {
      this.donFlash = 1;
    } else {
      this.kaFlash = 1;
    }
  }

  /**
   * Add radial spark burst, flame streaks, and inline judgement feedback.
   * @param {'perfect'|'good'|'miss'|'rest'} judgement
   * @param {'don'|'ka'|null} voice
   * @param {number|null} offsetMs
   * @param {boolean} [isStarPower]
   * @param {string} [reason]
   */
  addJudgement(judgement, voice, offsetMs, isStarPower = false, reason = '') {
    const hitX = this._getHitX();
    const isDesktop = this._isDesktopWide();
    const { kaY, donY, midY } = this._getLaneGeometry();
    const y = this.singleMode ? midY : voice === 'ka' ? kaY : voice === 'don' ? donY : midY;

    if (typeof offsetMs === 'number') {
      this.lastOffsetMs = offsetMs;
      this.hasTimingData = true;
    }

    let label = 'MISS';
    let color = '#fb7185';
    let sub = '';

    if (judgement === 'roll') {
      label = reason || '🔥 ROLL!';
      color = '#ffd84d';
      sub = 'CRESCENDO < !';
    } else if (judgement === 'rest') {
      label = reason || '噓！休止符';
      color = '#fbbf24';
      sub = '保持安靜 SHH!';
    } else if (judgement === 'perfect') {
      label = isStarPower ? '⚡ PERFECT 2X!' : 'PERFECT!';
      color = isStarPower ? '#35e8ff' : '#ffd84d';
      if (typeof offsetMs === 'number') {
        const absMs = Math.round(Math.abs(offsetMs));
        sub = absMs <= 10 ? 'EXACT!' : offsetMs < 0 ? `-${absMs}ms EARLY` : `+${absMs}ms LATE`;
      }
    } else if (judgement === 'good') {
      label = 'GOOD';
      color = '#38bdf8';
      if (typeof offsetMs === 'number') {
        const absMs = Math.round(Math.abs(offsetMs));
        sub = offsetMs < 0 ? `-${absMs}ms EARLY` : `+${absMs}ms LATE`;
      } else if (reason) {
        sub = reason;
      }
    } else {
      label = 'MISS';
      color = '#fb7185';
      if (reason === 'WRONG DRUM!') {
        sub = 'WRONG DRUM!';
      } else if (typeof offsetMs === 'number') {
        const absMs = Math.round(Math.abs(offsetMs));
        sub = offsetMs < 0 ? `-${absMs}ms EARLY` : `+${absMs}ms LATE`;
      } else if (reason) {
        sub = reason;
      }
    }

    this.judgePopups = [
      {
        x: isDesktop ? hitX + 68 : hitX,
        y: this.singleMode ? midY - (isDesktop ? 48 : 38) : midY - 4,
        label,
        sub,
        color,
        life: 1.0,
      },
    ];

    if (judgement === 'roll') {
      label = reason || '🔥 ROLL!';
      color = '#ffd84d';
      sub = 'CRESCENDO < !';
    } else if (judgement === 'rest') {
      this.hitEffects.push({ x: hitX, y: midY, color: '#fbbf24', life: 0.9 });
      return;
    }

    if (judgement !== 'miss') {
      const baseColor = isStarPower
        ? '#35e8ff'
        : voice === 'ka'
        ? '#35e8ff'
        : '#ff3868';

      this.hitEffects.push({ x: hitX, y, color: baseColor, life: 1.0 });

      const flameCount = judgement === 'perfect' ? (isDesktop ? 13 : 10) : 5;
      for (let i = 0; i < flameCount; i++) {
        this.flames.push({
          x: hitX + (Math.random() - 0.5) * (isDesktop ? 22 : 16),
          y: y + (Math.random() - 0.5) * (isDesktop ? 12 : 8),
          vx: 1.2 + Math.random() * 2.8,
          vy: (Math.random() - 0.5) * 2.4,
          radius: (judgement === 'perfect' ? (isDesktop ? 14 : 11) : 7) + Math.random() * 5,
          isCyan: isStarPower || voice === 'ka',
          life: 1.0,
        });
      }

      const sparkCount = judgement === 'perfect' ? (isDesktop ? 20 : 16) : 8;
      for (let i = 0; i < sparkCount; i++) {
        const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35;
        const speed = (judgement === 'perfect' ? 3.5 : 2.1) + Math.random() * 2.6;
        this.sparks.push({
          x: hitX,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: judgement === 'perfect' ? (isDesktop ? 3.4 : 2.8) + Math.random() * 1.8 : 2,
          color: i % 2 === 0 ? '#ffd84d' : baseColor,
          life: 1.0,
        });
      }
    }
  }

  /**
   * Render one frame of the Neon Rhythm Notation Track.
   */
  render({
    currentBeat,
    notes,
    timeSignature,
    totalMeasures,
    showCounting,
    combo = 0,
    isStarPower = false,
    singleDrumMode = false,
  }) {
    this.singleMode = Boolean(singleDrumMode);
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const isDesktop = this._isDesktopWide();
    const hitX = this._getHitX();
    const pxPerBeat = this._getPxPerBeat(timeSignature);
    const { kaY, donY, midY, splitY, trackBottomY } = this._getLaneGeometry();
    const laneStartX = isDesktop ? 148 : 0;
    this.frameTick++;

    this.donFlash = Math.max(0, this.donFlash - 0.08);
    this.kaFlash = Math.max(0, this.kaFlash - 0.08);

    ctx.save();

    // 1. Dark Neon Arena Track Background
    ctx.clearRect(0, 0, w, h);
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (isStarPower) {
      bgGrad.addColorStop(0, '#091f38');
      bgGrad.addColorStop(0.5, '#12294a');
      bgGrad.addColorStop(1, '#091529');
    } else {
      bgGrad.addColorStop(0, '#091326');
      bgGrad.addColorStop(0.5, '#0e152b');
      bgGrad.addColorStop(1, '#080c19');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 1b. Desktop Widescreen Lane Backdrops, Subtle 5-Line Musical Staff & Bottom Counting Strip
    if (isDesktop) {
      this._drawDesktopHighwayBackdrop(ctx, w, h, kaY, donY, midY, splitY, trackBottomY, isStarPower);
    }

    // Subtle Star Power Rail Lightning
    if (isStarPower) {
      this._drawRailLightning(ctx, w, 4, '#35e8ff');
      this._drawRailLightning(ctx, w, h - 4, '#ffd84d');
    }

    // 2. Measure Dividers & Bottom Beat Markers
    const [beatsPerMeasure, beatUnit] = timeSignature;
    const visibleStartBeat = currentBeat - (isDesktop ? 0.35 : 1.2);
    const visibleEndBeat = currentBeat + (w - hitX) / pxPerBeat + 1.2;

    for (let m = 0; m <= totalMeasures; m++) {
      const mBeat = m * beatsPerMeasure;
      const x = hitX + (mBeat - currentBeat) * pxPerBeat;

      if (mBeat >= visibleStartBeat && mBeat <= visibleEndBeat && x >= laneStartX) {
        ctx.strokeStyle =
          m === 0 || m === totalMeasures
            ? 'rgba(255, 255, 255, 0.72)'
            : isDesktop
            ? 'rgba(148, 163, 184, 0.42)'
            : 'rgba(148, 163, 184, 0.36)';
        ctx.lineWidth = m === 0 || m === totalMeasures ? 2.5 : isDesktop ? 1.8 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x, isDesktop ? 6 : 12);
        ctx.lineTo(x, trackBottomY);
        ctx.stroke();

        if (m === 0) {
          this._drawTimeSignature(ctx, x + (isDesktop ? 20 : 15), midY, beatsPerMeasure, beatUnit);
        }
      }

      if (m < totalMeasures) {
        for (let b = 0; b < beatsPerMeasure; b++) {
          const bBeat = m * beatsPerMeasure + b;
          if (bBeat < visibleStartBeat || bBeat > visibleEndBeat) continue;
          const bx = hitX + (bBeat - currentBeat) * pxPerBeat;
          const isSixEightSecondary = beatsPerMeasure === 6 && b === 3;

          if (b > 0 && bx >= laneStartX) {
            ctx.strokeStyle = isSixEightSecondary
              ? 'rgba(53, 232, 255, 0.28)'
              : 'rgba(148, 163, 184, 0.14)';
            ctx.lineWidth = isSixEightSecondary ? 1.5 : 1;
            ctx.beginPath();
            ctx.moveTo(bx, isDesktop ? 10 : 18);
            ctx.lineTo(bx, trackBottomY - 2);
            ctx.stroke();
          }

          if (showCounting && bx >= laneStartX + 8) {
            if (b === 0) {
              ctx.fillStyle = isDesktop ? '#fef08a' : '#ffd84d';
            } else if (isSixEightSecondary) {
              ctx.fillStyle = '#35e8ff';
            } else {
              ctx.fillStyle = isDesktop ? '#f1f5f9' : 'rgba(226, 232, 240, 0.85)';
            }
            ctx.font = isDesktop
              ? '900 16px system-ui, sans-serif'
              : b === 0 || isSixEightSecondary
              ? '900 13px system-ui, sans-serif'
              : '800 12px system-ui, sans-serif';
            ctx.textAlign = 'center';
            const countY = isDesktop ? h - 10 : h - 7;
            ctx.fillText(String(b + 1), bx, countY);

            if (beatUnit === 4) {
              const halfX = bx + pxPerBeat * 0.5;
              if (halfX >= laneStartX + 8) {
                ctx.fillStyle = isDesktop ? 'rgba(148, 163, 184, 0.78)' : 'rgba(148, 163, 184, 0.6)';
                ctx.font = isDesktop ? '800 15px system-ui, sans-serif' : '700 11px system-ui, sans-serif';
                ctx.fillText('&', halfX, countY);
              }
            }
          }
        }
      }
    }

    // 2b. Finale Drum Roll Zone + Musical Crescendo (<) Notation
    const rollStartBeat = totalMeasures * beatsPerMeasure;
    const rollEndBeat = rollStartBeat + beatsPerMeasure;
    if (rollEndBeat >= visibleStartBeat && rollStartBeat <= visibleEndBeat) {
      const rx1 = Math.max(laneStartX, hitX + (rollStartBeat - currentBeat) * pxPerBeat);
      const rx2 = hitX + (rollEndBeat - currentBeat) * pxPerBeat;
      const rw = Math.max(20, rx2 - rx1);

      if (rx2 > laneStartX + 20) {
        ctx.save();
        const rollGrad = ctx.createLinearGradient(rx1, 0, rx2, 0);
        rollGrad.addColorStop(0, 'rgba(255, 184, 0, 0.22)');
        rollGrad.addColorStop(0.5, 'rgba(255, 122, 24, 0.45)');
        rollGrad.addColorStop(1, 'rgba(255, 56, 104, 0.65)');
        ctx.fillStyle = rollGrad;
        ctx.strokeStyle = '#ffd84d';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(rx1, kaY - 22, rw, donY - kaY + 44, 12);
        ctx.fill();
        ctx.stroke();

        // Label inside roll zone
        ctx.fillStyle = '#fff9c4';
        ctx.font = isDesktop ? '900 italic 17px system-ui, sans-serif' : '900 italic 14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = '#ff7a18';
        ctx.shadowBlur = 10;
        ctx.fillText('🔥 FREE DRUM ROLL 瘋狂連打! 🔥', rx1 + rw / 2, midY + 5);
        ctx.shadowBlur = 0;

        // Musical Crescendo Hairpin (<) from p -> ff underneath
        const cy = isDesktop ? trackBottomY + 16 : h - 13;
        const hx1 = rx1 + 24;
        const hx2 = rx2 - 26;
        if (hx2 > hx1 + 24) {
          ctx.font = isDesktop ? 'italic 900 14px Georgia, serif' : 'italic 900 12px Georgia, serif';
          ctx.fillStyle = '#35e8ff';
          ctx.textAlign = 'right';
          ctx.fillText('p', hx1 - 6, cy + 4);
          ctx.fillStyle = '#ff3868';
          ctx.textAlign = 'left';
          ctx.fillText('ff', hx2 + 6, cy + 4);

          ctx.strokeStyle = '#ffd84d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(hx2, cy - 6);
          ctx.lineTo(hx1, cy);
          ctx.lineTo(hx2, cy + 6);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 3. Glowing Horizontal Neon Strings (and Mobile Left Pill Labels)
    if (this.singleMode) {
      this._drawNeonString(ctx, laneStartX, w, midY, '#ffd84d', Math.max(this.kaFlash, this.donFlash));
      if (!isDesktop) {
        this._drawLanePill(ctx, 10, midY, 'RHYTHM', '#ffd84d', Math.max(this.kaFlash, this.donFlash));
        this._drawHitZoneSingle(ctx, hitX, midY, isStarPower);
      }
    } else {
      this._drawNeonString(ctx, laneStartX, w, kaY, '#35e8ff', this.kaFlash);
      this._drawNeonString(ctx, laneStartX, w, donY, '#ff3868', this.donFlash);
      if (!isDesktop) {
        this._drawLanePill(ctx, 10, kaY, 'SNARE', '#35e8ff', this.kaFlash);
        this._drawLanePill(ctx, 10, donY, 'KICK', '#ff3868', this.donFlash);
        this._drawHitZone(ctx, hitX, kaY, donY, isStarPower);
      }
    }

    // 4. Visible Notes & Sustain Guides (clipped to x >= laneStartX on desktop so left blocks stay clean)
    ctx.save();
    if (isDesktop) {
      ctx.beginPath();
      ctx.rect(laneStartX, 0, w - laneStartX, trackBottomY + 2);
      ctx.clip();
    }

    const visibleNotes = notes.filter(
      (n) => n.beat >= visibleStartBeat - 0.5 && n.beat <= visibleEndBeat + 0.5
    );

    const beamGroups = new Map();
    const tripletGroups = new Map();

    for (const n of visibleNotes) {
      if (n.beamGroupId) {
        if (!beamGroups.has(n.beamGroupId)) beamGroups.set(n.beamGroupId, []);
        beamGroups.get(n.beamGroupId).push(n);
      }
      if (n.tripletGroupId) {
        if (!tripletGroups.has(n.tripletGroupId)) tripletGroups.set(n.tripletGroupId, []);
        tripletGroups.get(n.tripletGroupId).push(n);
      }
    }

    const stemTopMap = new Map();
    const stemOffset = isDesktop ? 11.5 : 9;
    const stemLen = isDesktop ? 37 : 30;

    for (const n of visibleNotes) {
      const x = hitX + (n.beat - currentBeat) * pxPerBeat;
      if (n.voice === 'rest') {
        if (isDesktop && !this.singleMode) {
          this._drawRest(ctx, x, kaY, n.subdiv, '#67e8f9');
          this._drawRest(ctx, x, donY, n.subdiv, '#fda4af');
        } else {
          this._drawRest(ctx, x, midY, n.subdiv);
        }
        continue;
      }

      const y = this.singleMode ? midY : n.voice === 'ka' ? kaY : donY;
      const stemTopY = y - stemLen;
      const drawVoice = this.singleMode ? 'single' : n.voice;
      stemTopMap.set(n.id, { x, y, stemTopY, note: n });

      const isHit = n.hitState === 'perfect' || n.hitState === 'good';
      const isMiss = n.hitState === 'miss';
      const neonColor = isStarPower
        ? '#35e8ff'
        : this.singleMode
        ? '#ffd84d'
        : n.voice === 'ka'
        ? '#35e8ff'
        : '#ff4d79';

      // Sustain Guide tail bar for dotted_quarter, dotted_eighth, and quarter notes
      if (
        !isHit &&
        !isMiss &&
        (n.subdiv === 'dotted_quarter' || n.subdiv === 'dotted_eighth' || n.subdiv === 'quarter')
      ) {
        const sustainLen = Math.max(18, n.durationBeats * pxPerBeat - (isDesktop ? 18 : 14));
        const isDotted = n.subdiv === 'dotted_quarter' || n.subdiv === 'dotted_eighth';
        const tailGrad = ctx.createLinearGradient(x + 12, y, x + 12 + sustainLen, y);
        if (isDotted) {
          tailGrad.addColorStop(0, n.voice === 'ka' ? 'rgba(53,232,255,0.44)' : 'rgba(255,56,104,0.44)');
          tailGrad.addColorStop(0.7, 'rgba(255,216,77,0.24)');
          tailGrad.addColorStop(1, 'rgba(255,216,77,0.04)');
        } else {
          tailGrad.addColorStop(0, n.voice === 'ka' ? 'rgba(53,232,255,0.28)' : 'rgba(255,56,104,0.28)');
          tailGrad.addColorStop(1, 'rgba(0,0,0,0)');
        }
        ctx.save();
        ctx.fillStyle = tailGrad;
        const barH = isDesktop ? 10 : 8;
        ctx.beginPath();
        ctx.roundRect(x + 12, y - barH / 2, sustainLen, barH, barH / 2);
        ctx.fill();
        if (isDotted) {
          ctx.strokeStyle = 'rgba(255, 216, 77, 0.38)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();
      } else if (!isHit && !isMiss) {
        // Short neon motion trail behind fast notes
        const trailW = isDesktop ? 44 : 36;
        const trail = ctx.createLinearGradient(x, y, x + trailW, y);
        trail.addColorStop(0, n.voice === 'ka' ? 'rgba(53,232,255,0.34)' : 'rgba(255,56,104,0.34)');
        trail.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = trail;
        ctx.fillRect(x + 4, y - 4, trailW, 8);
      }

      // Glowing Neon Stem
      ctx.save();
      ctx.strokeStyle = isMiss
        ? 'rgba(100,116,139,0.4)'
        : isHit
        ? 'rgba(255,255,255,0.22)'
        : isDesktop
        ? neonColor
        : '#e0f7ff';
      if (!isHit && !isMiss) {
        ctx.shadowColor = neonColor;
        ctx.shadowBlur = isDesktop ? 12 : 10;
      }
      ctx.lineWidth = isDesktop ? 3.4 : 2.6;
      ctx.beginPath();
      ctx.moveTo(x + stemOffset, y - 2);
      ctx.lineTo(x + stemOffset, stemTopY);
      ctx.stroke();
      ctx.restore();

      // Translucent Neon Notehead
      this._drawNeonNotehead(ctx, x, y, drawVoice, n.hitState, isStarPower);

      // Augmentation Dot
      if (n.subdiv === 'dotted_quarter' || n.subdiv === 'dotted_eighth') {
        ctx.fillStyle = isMiss ? '#64748b' : '#ffd84d';
        ctx.beginPath();
        ctx.arc(x + (isDesktop ? 22 : 18), y - 2, isDesktop ? 4.4 : 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Single ungrouped flag
      const group = n.beamGroupId ? beamGroups.get(n.beamGroupId) : null;
      if (
        (!group || group.length === 1) &&
        (n.subdiv === 'eighth' || n.subdiv === 'dotted_eighth' || n.subdiv === 'sixteenth')
      ) {
        this._drawFlag(ctx, x + stemOffset, stemTopY, n.subdiv === 'sixteenth' ? 2 : 1, isMiss, neonColor);
      }
    }

    // 5. Neon Beams (safe cross-lane beamY above highest note in entire group)
    for (const group of beamGroups.values()) {
      if (group.length < 2) continue;
      const entries = group.map((gn) => stemTopMap.get(gn.id)).filter(Boolean);
      if (entries.length < 2) continue;

      const first = entries[0];
      const last = entries[entries.length - 1];
      const minStemTopY = Math.min(...entries.map((e) => e.stemTopY));
      const beamY = Math.max(isDesktop ? 12 : 16, minStemTopY);
      const beamColor = this.singleMode
        ? '#ffd84d'
        : group[0].voice === 'ka'
        ? '#35e8ff'
        : '#ff4d79';

      // Extend all shorter stems cleanly up to the shared beamY
      ctx.save();
      ctx.strokeStyle = isDesktop ? beamColor : '#e0f7ff';
      ctx.lineWidth = isDesktop ? 3.3 : 2.5;
      for (const st of entries) {
        if (st.stemTopY > beamY) {
          ctx.beginPath();
          ctx.moveTo(st.x + stemOffset, st.stemTopY);
          ctx.lineTo(st.x + stemOffset, beamY);
          ctx.stroke();
        }
      }

      ctx.shadowColor = beamColor;
      ctx.shadowBlur = isDesktop ? 13 : 10;
      ctx.fillStyle = isDesktop ? beamColor : '#e0f7ff';
      const beamH = isDesktop ? 6.2 : 4.8;
      ctx.fillRect(first.x + stemOffset - 1.5, beamY, last.x - first.x + 3.5, beamH);

      // Subtle bright top highlight on desktop beams
      if (isDesktop) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.fillRect(first.x + stemOffset - 1.5, beamY, last.x - first.x + 3.5, 1.8);
        ctx.fillStyle = beamColor;
      }

      for (let i = 0; i < group.length; i++) {
        if (group[i].subdiv === 'sixteenth') {
          const cur = stemTopMap.get(group[i].id);
          const next =
            i + 1 < group.length && group[i + 1].subdiv === 'sixteenth'
              ? stemTopMap.get(group[i + 1].id)
              : null;
          const secY = beamY + (isDesktop ? 9.5 : 7.5);
          const secH = isDesktop ? 5 : 4;
          if (cur && next) {
            ctx.fillRect(cur.x + stemOffset - 1.5, secY, next.x - cur.x + 3.5, secH);
          } else if (cur && (i === 0 || group[i - 1].subdiv !== 'sixteenth')) {
            ctx.fillRect(cur.x + stemOffset - 14, secY, 16, secH);
          }
        }
      }
      ctx.restore();
    }

    // 6. Triplet Brackets ("3") with guaranteed safe top padding
    for (const tGroup of tripletGroups.values()) {
      if (tGroup.length < 2) continue;
      const entries = tGroup.map((gn) => stemTopMap.get(gn.id)).filter(Boolean);
      if (entries.length < 2) continue;

      const first = entries[0];
      const last = entries[entries.length - 1];
      const minStemTopY = Math.min(...entries.map((e) => e.stemTopY));
      const by = Math.max(16, minStemTopY - (isDesktop ? 14 : 12));
      const x1 = first.x + 4;
      const x2 = last.x + (isDesktop ? 15 : 12);
      const midX = (x1 + x2) / 2;

      ctx.save();
      ctx.strokeStyle = '#ffd84d';
      ctx.lineWidth = isDesktop ? 2.2 : 1.8;
      ctx.beginPath();
      ctx.moveTo(x1, by + 5);
      ctx.lineTo(x1, by);
      ctx.lineTo(midX - 10, by);
      ctx.moveTo(midX + 10, by);
      ctx.lineTo(x2, by);
      ctx.lineTo(x2, by + 5);
      ctx.stroke();

      ctx.fillStyle = '#ffd84d';
      ctx.font = isDesktop ? '900 13px system-ui, sans-serif' : '900 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('3', midX, by + 4);
      ctx.restore();
    }
    ctx.restore(); // End desktop lane note clip

    // 7. Desktop Left Lane Header Blocks (x: 0..148) + Golden Judgement Beam & Dual Target Rings at hitX=188
    if (isDesktop) {
      this._drawDesktopLaneHeaders(ctx, kaY, donY, midY, splitY, trackBottomY);
      this._drawDesktopJudgementBeam(ctx, hitX, h);
      if (this.singleMode) {
        this._drawHitZoneSingle(ctx, hitX, midY, isStarPower);
      } else {
        this._drawHitZone(ctx, hitX, kaY, donY, isStarPower);
      }
    }

    // 8. Sparks, Flames & Judgement Popups
    this._drawEffects(ctx);

    // 9. Top-Right EARLY | —●— | LATE Timing Bar (zero overlap with HIT_X popups)
    this._drawInlineTimingBar(ctx, w - (isDesktop ? 86 : 76), isDesktop ? 20 : 17);

    ctx.restore();
  }

  _drawDesktopHighwayBackdrop(ctx, w, h, kaY, donY, midY, splitY, trackBottomY, isStarPower) {
    ctx.save();
    const laneStartX = 148;

    if (this.singleMode) {
      const g = ctx.createLinearGradient(laneStartX, 0, laneStartX, trackBottomY);
      g.addColorStop(0, 'rgba(255, 200, 55, 0.08)');
      g.addColorStop(0.5, 'rgba(255, 200, 55, 0.16)');
      g.addColorStop(1, 'rgba(255, 200, 55, 0.06)');
      ctx.fillStyle = g;
      ctx.fillRect(laneStartX, 0, w - laneStartX, trackBottomY);
      this._drawMusicalStaffLines(ctx, laneStartX, w, midY, 'rgba(255, 216, 77, 0.16)');
    } else {
      // Top SNARE Highway Band (dark teal glow)
      const topGrad = ctx.createLinearGradient(laneStartX, 0, laneStartX, splitY);
      topGrad.addColorStop(0, isStarPower ? 'rgba(53, 232, 255, 0.18)' : 'rgba(14, 116, 144, 0.22)');
      topGrad.addColorStop(1, 'rgba(8, 47, 73, 0.14)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(laneStartX, 0, w - laneStartX, splitY);

      // Bottom KICK Highway Band (dark crimson glow)
      const botGrad = ctx.createLinearGradient(laneStartX, splitY, laneStartX, trackBottomY);
      botGrad.addColorStop(0, 'rgba(136, 19, 55, 0.16)');
      botGrad.addColorStop(1, 'rgba(76, 5, 25, 0.24)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(laneStartX, splitY, w - laneStartX, trackBottomY - splitY);

      // Subtle center lane divider
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, splitY);
      ctx.lineTo(w, splitY);
      ctx.stroke();

      // 5-line subtle musical staff guides per drum lane
      this._drawMusicalStaffLines(ctx, laneStartX, w, kaY, 'rgba(53, 232, 255, 0.17)');
      this._drawMusicalStaffLines(ctx, laneStartX, w, donY, 'rgba(255, 77, 121, 0.17)');
    }

    // Bottom dark counting bar strip (1 & 2 & 3 & 4 &)
    ctx.fillStyle = 'rgba(5, 9, 20, 0.92)';
    ctx.fillRect(0, trackBottomY, w, h - trackBottomY);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, trackBottomY);
    ctx.lineTo(w, trackBottomY);
    ctx.stroke();

    ctx.restore();
  }

  _drawMusicalStaffLines(ctx, x1, x2, centerY, strokeColor) {
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1;
    for (const offset of [-18, -9, 0, 9, 18]) {
      ctx.beginPath();
      ctx.moveTo(x1, centerY + offset);
      ctx.lineTo(x2, centerY + offset);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawDesktopLaneHeaders(ctx, kaY, donY, midY, splitY, trackBottomY) {
    const headerW = 148;
    ctx.save();

    if (this.singleMode) {
      const flash = Math.max(this.kaFlash, this.donFlash);
      const grad = ctx.createLinearGradient(0, 0, headerW, 0);
      grad.addColorStop(0, 'rgba(42, 28, 8, 0.94)');
      grad.addColorStop(1, `rgba(92, 60, 12, ${0.72 + flash * 0.2})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 1, headerW, trackBottomY - 2);

      ctx.strokeStyle = 'rgba(255, 216, 77, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(headerW, 1);
      ctx.lineTo(headerW, trackBottomY - 1);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.shadowColor = '#ffd84d';
      ctx.shadowBlur = 10 + flash * 10;
      ctx.fillStyle = '#fef3c7';
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.fillText('RHYTHM', headerW * 0.5, midY - 4);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fcd34d';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.fillText('純節奏', headerW * 0.5, midY + 19);
    } else {
      // Top Left Header Panel: SNARE / 小鼓 (dark-teal)
      const snareGrad = ctx.createLinearGradient(0, 0, headerW, 0);
      snareGrad.addColorStop(0, 'rgba(7, 36, 56, 0.95)');
      snareGrad.addColorStop(1, `rgba(12, 74, 102, ${0.76 + this.kaFlash * 0.2})`);
      ctx.fillStyle = snareGrad;
      ctx.fillRect(0, 1, headerW, splitY - 1.5);

      ctx.strokeStyle = 'rgba(53, 232, 255, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, splitY - 1);
      ctx.lineTo(headerW, splitY - 1);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.shadowColor = '#35e8ff';
      ctx.shadowBlur = 10 + this.kaFlash * 12;
      ctx.fillStyle = '#e0faff';
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.fillText('SNARE', headerW * 0.5, kaY - 3);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.fillText('小鼓', headerW * 0.5, kaY + 19);

      // Bottom Left Header Panel: KICK / 大鼓 (dark-crimson)
      const kickGrad = ctx.createLinearGradient(0, 0, headerW, 0);
      kickGrad.addColorStop(0, 'rgba(48, 10, 28, 0.95)');
      kickGrad.addColorStop(1, `rgba(96, 18, 48, ${0.76 + this.donFlash * 0.2})`);
      ctx.fillStyle = kickGrad;
      ctx.fillRect(0, splitY + 1, headerW, trackBottomY - splitY - 2);

      ctx.textAlign = 'center';
      ctx.shadowColor = '#ff4d79';
      ctx.shadowBlur = 10 + this.donFlash * 12;
      ctx.fillStyle = '#ffe4e8';
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.fillText('KICK', headerW * 0.5, donY - 3);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fda4af';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.fillText('大鼓', headerW * 0.5, donY + 19);

      // Right vertical border of left header panels
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(headerW, 0);
      ctx.lineTo(headerW, trackBottomY);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawDesktopJudgementBeam(ctx, hitX, h) {
    ctx.save();
    const flash = Math.max(this.kaFlash, this.donFlash);
    // Warm golden ambient glow around hitX = 188
    const aura = ctx.createLinearGradient(hitX - 24, 0, hitX + 36, 0);
    aura.addColorStop(0, 'rgba(255, 200, 60, 0)');
    aura.addColorStop(0.42, `rgba(255, 208, 72, ${0.22 + flash * 0.18})`);
    aura.addColorStop(1, 'rgba(255, 200, 60, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(hitX - 24, 0, 60, h);

    // Bright vertical golden judgement beam
    ctx.shadowColor = '#ffd84d';
    ctx.shadowBlur = 14 + flash * 10;
    ctx.strokeStyle = '#ffe58f';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(hitX, 2);
    ctx.lineTo(hitX, h - 2);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(hitX, 2);
    ctx.lineTo(hitX, h - 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawNeonString(ctx, startX, w, y, color, flash) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.3 + flash * 0.55;
    ctx.lineWidth = (this._isDesktopWide() ? 3.5 : 3) + flash * 4;
    ctx.beginPath();
    ctx.moveTo(startX, y);
    ctx.lineTo(w, y);
    ctx.stroke();

    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = flash > 0.15 ? '#ffffff' : color;
    ctx.lineWidth = this._isDesktopWide() ? 1.7 : 1.4;
    ctx.beginPath();
    ctx.moveTo(startX, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    ctx.restore();
  }

  _drawLanePill(ctx, x, y, text, color, flash) {
    ctx.save();
    const pw = 58;
    const ph = 24;
    const py = y - ph / 2;
    ctx.fillStyle = 'rgba(8, 14, 30, 0.88)';
    ctx.strokeStyle = flash > 0.15 ? '#ffffff' : color;
    ctx.lineWidth = 1.8;
    ctx.shadowColor = color;
    ctx.shadowBlur = flash > 0.1 ? 14 : 7;

    ctx.beginPath();
    ctx.roundRect(x, py, pw, ph, 6);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + pw / 2, y + 4);
    ctx.restore();
  }

  _drawHitZoneSingle(ctx, hitX, y, isStarPower) {
    const isDesktop = this._isDesktopWide();
    const flash = Math.max(this.kaFlash, this.donFlash);
    const color = isStarPower ? '#35e8ff' : '#ffd84d';
    const r = (isDesktop ? 26 : 20) + flash * 3.5;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = (isDesktop ? 18 : 14) + flash * 16;

    ctx.beginPath();
    ctx.arc(hitX, y, r, 0, Math.PI * 2);
    ctx.fillStyle = flash > 0.1 ? color : 'rgba(10, 16, 36, 0.78)';
    ctx.globalAlpha = flash > 0.1 ? 0.55 : 0.88;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = isDesktop ? 3.4 : 2.8;
    ctx.strokeStyle = flash > 0.1 ? '#ffffff' : color;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(hitX, y, r - (isDesktop ? 8 : 6), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.lineWidth = isDesktop ? 2 : 1.6;
    ctx.stroke();

    if (isDesktop) {
      ctx.beginPath();
      ctx.arc(hitX, y, r - 13, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.48 + flash * 0.4;
      ctx.fill();
    }
    ctx.restore();
  }

  _drawHitZone(ctx, hitX, kaY, donY, isStarPower) {
    const isDesktop = this._isDesktopWide();
    const baseRadius = isDesktop ? 24 : 17;
    [
      { y: kaY, flash: this.kaFlash, color: '#35e8ff' },
      { y: donY, flash: this.donFlash, color: isDesktop ? '#ff5c8a' : '#ff3868' },
    ].forEach(({ y, flash, color }) => {
      const r = baseRadius + flash * (isDesktop ? 4 : 3);
      ctx.save();
      ctx.shadowColor = isStarPower ? '#ffd84d' : color;
      ctx.shadowBlur = (isDesktop ? 18 : 10) + flash * 14;

      ctx.beginPath();
      ctx.arc(hitX, y, r, 0, Math.PI * 2);
      ctx.fillStyle = flash > 0.1 ? color : 'rgba(10, 18, 38, 0.78)';
      ctx.globalAlpha = flash > 0.1 ? 0.58 : 0.88;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = isDesktop ? 3.5 : 2.4;
      ctx.strokeStyle = flash > 0.1 ? '#ffffff' : color;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(hitX, y, r - (isDesktop ? 7 : 5), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = isDesktop ? 2 : 1.4;
      ctx.stroke();

      if (isDesktop) {
        ctx.beginPath();
        ctx.arc(hitX, y, r - 11.5, 0, Math.PI * 2);
        ctx.fillStyle = flash > 0.1 ? '#ffffff' : color;
        ctx.globalAlpha = 0.52 + flash * 0.35;
        ctx.fill();
      }
      ctx.restore();
    });
  }

  _drawInlineTimingBar(ctx, cx, cy) {
    const isDesktop = this._isDesktopWide();
    const barW = isDesktop ? 64 : 54;
    const x1 = cx - barW / 2;
    ctx.save();

    // Subtle dark pill backdrop so top-right bar stays readable over notes
    ctx.fillStyle = 'rgba(7, 12, 26, 0.84)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = 1;
    const pillW = isDesktop ? 152 : 132;
    const pillH = isDesktop ? 24 : 22;
    ctx.beginPath();
    ctx.roundRect(cx - pillW / 2, cy - pillH / 2, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = isDesktop ? '800 9.5px system-ui, sans-serif' : '800 8px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#35e8ff';
    ctx.fillText('EARLY', x1 - 6, cy + 3.5);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ff5c8a';
    ctx.fillText('LATE', x1 + barW + 6, cy + 3.5);

    // Track line
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.48)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, cy);
    ctx.lineTo(x1 + barW, cy);
    ctx.stroke();

    // Center tick
    ctx.strokeStyle = '#ffd84d';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx, cy + 5);
    ctx.stroke();

    // Moving dot
    const clamped = Math.max(-120, Math.min(120, this.lastOffsetMs));
    const dotX = cx + (clamped / 120) * (barW / 2 - 2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#35e8ff';
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(dotX, cy, isDesktop ? 3.8 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawNeonNotehead(ctx, x, y, voice, hitState, isStarPower) {
    const isDesktop = this._isDesktopWide();
    const rx = isDesktop ? 14.5 : 11.5;
    const ry = isDesktop ? 10.8 : 8.6;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.24);

    const isHit = hitState === 'perfect' || hitState === 'good';
    const isMiss = hitState === 'miss';
    const color = isStarPower
      ? '#35e8ff'
      : voice === 'single'
      ? '#ffd84d'
      : voice === 'ka'
      ? '#35e8ff'
      : isDesktop
      ? '#ff4d79'
      : '#ff3868';

    if (!isHit && !isMiss) {
      ctx.shadowColor = color;
      ctx.shadowBlur = isDesktop ? 16 : 14;
    }

    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    if (isMiss) {
      ctx.fillStyle = 'rgba(71, 85, 105, 0.5)';
    } else if (isHit) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    } else {
      const grad = ctx.createRadialGradient(-2, -2, 1, 0, 0, rx + 1);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, color);
      grad.addColorStop(1, voice === 'single' ? '#d97706' : voice === 'ka' ? '#0284c7' : '#be123c');
      ctx.fillStyle = grad;
    }
    ctx.fill();

    ctx.lineWidth = isDesktop ? 2.4 : 2;
    ctx.strokeStyle = isHit || isMiss ? 'rgba(148,163,184,0.35)' : '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  _drawFlag(ctx, stemX, topY, count, isMissed, neonColor) {
    const isDesktop = this._isDesktopWide();
    const s = isDesktop ? 1.25 : 1;
    ctx.save();
    ctx.strokeStyle = isMissed ? 'rgba(100,116,139,0.4)' : isDesktop ? neonColor : '#e0f7ff';
    if (!isMissed) {
      ctx.shadowColor = neonColor;
      ctx.shadowBlur = isDesktop ? 10 : 8;
    }
    ctx.lineWidth = isDesktop ? 3.3 : 2.8;
    for (let i = 0; i < count; i++) {
      const yOff = i * 8 * s;
      ctx.beginPath();
      ctx.moveTo(stemX, topY + yOff);
      ctx.quadraticCurveTo(stemX + 13 * s, topY + 5 * s + yOff, stemX + 9 * s, topY + 16 * s + yOff);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawRest(ctx, x, midY, subdiv, customColor = null) {
    const isDesktop = this._isDesktopWide();
    const s = isDesktop ? 1.28 : 1;
    const color = customColor || '#cbd5e1';
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.shadowColor = customColor || 'rgba(203, 213, 225, 0.65)';
    ctx.shadowBlur = isDesktop ? 11 : 9;
    ctx.lineWidth = isDesktop ? 3.4 : 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (subdiv === 'quarter') {
      ctx.beginPath();
      ctx.moveTo(x - 3 * s, midY - 13 * s);
      ctx.lineTo(x + 4 * s, midY - 5 * s);
      ctx.lineTo(x - 4 * s, midY + 2 * s);
      ctx.lineTo(x + 4 * s, midY + 9 * s);
      ctx.quadraticCurveTo(x - 3 * s, midY + 11 * s, x - 2 * s, midY + 16 * s);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x - 3 * s, midY - 6 * s, 3.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 1 * s, midY - 5 * s);
      ctx.quadraticCurveTo(x + 5 * s, midY - 5 * s, x + 5 * s, midY - 9 * s);
      ctx.lineTo(x - 1 * s, midY + 10 * s);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawTimeSignature(ctx, x, midY, top, bottom) {
    const isDesktop = this._isDesktopWide();
    ctx.fillStyle = '#ffd84d';
    ctx.font = isDesktop ? '900 22px system-ui, sans-serif' : '900 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(top), x, midY - (isDesktop ? 6 : 5));
    ctx.fillText(String(bottom), x, midY + (isDesktop ? 20 : 16));
  }

  _drawRailLightning(ctx, w, y, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let lx = 18; lx <= w; lx += 22) {
      ctx.lineTo(lx, y + (Math.random() - 0.5) * 8);
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawEffects(ctx) {
    const isDesktop = this._isDesktopWide();
    for (let i = this.flames.length - 1; i >= 0; i--) {
      const f = this.flames[i];
      ctx.save();
      ctx.globalAlpha = f.life * 0.85;
      const r = Math.max(1, f.radius * f.life);
      const fg = ctx.createRadialGradient(f.x, f.y, 0.5, f.x, f.y, r);
      if (f.isCyan) {
        fg.addColorStop(0, '#ffffff');
        fg.addColorStop(0.5, '#35e8ff');
        fg.addColorStop(1, 'rgba(0,0,0,0)');
      } else {
        fg.addColorStop(0, '#ffffff');
        fg.addColorStop(0.45, '#ffd84d');
        fg.addColorStop(0.8, '#ff3868');
        fg.addColorStop(1, 'rgba(0,0,0,0)');
      }
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      f.x += f.vx;
      f.y += f.vy;
      f.life -= 0.06;
      if (f.life <= 0) this.flames.splice(i, 1);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      ctx.save();
      ctx.globalAlpha = s.life;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      s.x += s.vx;
      s.y += s.vy;
      s.life -= 0.05;
      if (s.life <= 0) this.sparks.splice(i, 1);
    }

    for (let i = this.hitEffects.length - 1; i >= 0; i--) {
      const fx = this.hitEffects[i];
      const radius = (isDesktop ? 22 : 16) + (1 - fx.life) * (isDesktop ? 36 : 28);
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = fx.color;
      ctx.globalAlpha = fx.life * 0.85;
      ctx.lineWidth = isDesktop ? 3.4 : 2.8;
      ctx.stroke();
      ctx.globalAlpha = 1;
      fx.life -= 0.07;
      if (fx.life <= 0) this.hitEffects.splice(i, 1);
    }

    for (let i = this.judgePopups.length - 1; i >= 0; i--) {
      const p = this.judgePopups[i];
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 1.5);
      ctx.textAlign = 'center';
      if (isDesktop) {
        ctx.translate(p.x, p.y);
        ctx.rotate(-0.12);
        ctx.font = '900 italic 24px system-ui, sans-serif';
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 14;
        ctx.strokeStyle = 'rgba(10, 12, 28, 0.85)';
        ctx.lineWidth = 4;
        ctx.strokeText(p.label, 0, 0);
        ctx.fillStyle = p.color;
        ctx.fillText(p.label, 0, 0);
        ctx.shadowBlur = 0;
        if (p.sub) {
          ctx.font = '900 13px system-ui, sans-serif';
          ctx.lineWidth = 3;
          ctx.strokeText(p.sub, 0, 17);
          ctx.fillStyle = '#fff9c4';
          ctx.fillText(p.sub, 0, 17);
        }
      } else {
        ctx.font = '900 italic 18px system-ui, sans-serif';
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.fillStyle = p.color;
        ctx.fillText(p.label, p.x, p.y);
        ctx.shadowBlur = 0;
        if (p.sub) {
          ctx.font = '800 10px system-ui, sans-serif';
          ctx.fillStyle = '#f1f5f9';
          ctx.fillText(p.sub, p.x, p.y + 13);
        }
      }
      ctx.restore();
      p.life -= 0.024;
      if (p.life <= 0) this.judgePopups.splice(i, 1);
    }
  }
}
