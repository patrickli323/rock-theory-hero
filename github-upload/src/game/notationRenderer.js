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
    return this.width < 520 ? 112 : 132;
  }

  _getPxPerBeat(timeSignature) {
    const [beatsPerMeasure, beatUnit] = timeSignature || [4, 4];
    const hitX = this._getHitX();
    const previewW = Math.max(180, this.width - hitX - 20);
    const isWide = this.width >= 600;

    let targetBeatsAhead;
    if (beatUnit === 8 && beatsPerMeasure === 6) {
      targetBeatsAhead = isWide ? 6.4 : 4.2;
    } else {
      targetBeatsAhead = isWide ? 4.3 : 2.8;
    }

    const computed = previewW / targetBeatsAhead;
    return Math.max(68, Math.min(160, computed));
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
    const kaY = this.singleMode ? this.height * 0.52 : this.height * 0.34;
    const donY = this.singleMode ? this.height * 0.52 : this.height * 0.70;
    const midY = this.singleMode ? this.height * 0.52 : (kaY + donY) / 2;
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
        x: hitX,
        y: this.singleMode ? midY - 38 : midY - 4,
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

      const flameCount = judgement === 'perfect' ? 10 : 5;
      for (let i = 0; i < flameCount; i++) {
        this.flames.push({
          x: hitX + (Math.random() - 0.5) * 16,
          y: y + (Math.random() - 0.5) * 8,
          vx: 1.2 + Math.random() * 2.5,
          vy: (Math.random() - 0.5) * 2.2,
          radius: (judgement === 'perfect' ? 11 : 7) + Math.random() * 5,
          isCyan: isStarPower || voice === 'ka',
          life: 1.0,
        });
      }

      const sparkCount = judgement === 'perfect' ? 16 : 8;
      for (let i = 0; i < sparkCount; i++) {
        const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35;
        const speed = (judgement === 'perfect' ? 3.2 : 2.0) + Math.random() * 2.4;
        this.sparks.push({
          x: hitX,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: judgement === 'perfect' ? 2.8 + Math.random() * 1.8 : 2,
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
    const hitX = this._getHitX();
    const pxPerBeat = this._getPxPerBeat(timeSignature);
    const kaY = this.singleMode ? h * 0.52 : h * 0.34;
    const donY = this.singleMode ? h * 0.52 : h * 0.70;
    const midY = this.singleMode ? h * 0.52 : (kaY + donY) / 2;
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
      bgGrad.addColorStop(0, '#0a1024');
      bgGrad.addColorStop(0.5, '#10162c');
      bgGrad.addColorStop(1, '#090d1c');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle Star Power Rail Lightning
    if (isStarPower) {
      this._drawRailLightning(ctx, w, 4, '#35e8ff');
      this._drawRailLightning(ctx, w, h - 4, '#ffd84d');
    }

    // 2. Measure Dividers & Bottom Beat Markers
    const [beatsPerMeasure, beatUnit] = timeSignature;
    const visibleStartBeat = currentBeat - 1.2;
    const visibleEndBeat = currentBeat + (w - hitX) / pxPerBeat + 1.2;

    for (let m = 0; m <= totalMeasures; m++) {
      const mBeat = m * beatsPerMeasure;
      const x = hitX + (mBeat - currentBeat) * pxPerBeat;

      if (mBeat >= visibleStartBeat && mBeat <= visibleEndBeat) {
        ctx.strokeStyle =
          m === 0 || m === totalMeasures
            ? 'rgba(255, 255, 255, 0.72)'
            : 'rgba(148, 163, 184, 0.36)';
        ctx.lineWidth = m === 0 || m === totalMeasures ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, h - 22);
        ctx.stroke();

        if (m === 0) {
          this._drawTimeSignature(ctx, x + 15, midY, beatsPerMeasure, beatUnit);
        }
      }

      if (m < totalMeasures) {
        for (let b = 0; b < beatsPerMeasure; b++) {
          const bBeat = m * beatsPerMeasure + b;
          if (bBeat < visibleStartBeat || bBeat > visibleEndBeat) continue;
          const bx = hitX + (bBeat - currentBeat) * pxPerBeat;
          const isSixEightSecondary = beatsPerMeasure === 6 && b === 3;

          if (b > 0) {
            ctx.strokeStyle = isSixEightSecondary
              ? 'rgba(53, 232, 255, 0.28)'
              : 'rgba(148, 163, 184, 0.14)';
            ctx.lineWidth = isSixEightSecondary ? 1.5 : 1;
            ctx.beginPath();
            ctx.moveTo(bx, 18);
            ctx.lineTo(bx, h - 24);
            ctx.stroke();
          }

          if (showCounting) {
            if (b === 0) {
              ctx.fillStyle = '#ffd84d';
            } else if (isSixEightSecondary) {
              ctx.fillStyle = '#35e8ff';
            } else {
              ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
            }
            ctx.font = b === 0 || isSixEightSecondary ? '900 13px system-ui, sans-serif' : '800 12px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(String(b + 1), bx, h - 7);

            if (beatUnit === 4) {
              const halfX = bx + pxPerBeat * 0.5;
              ctx.fillStyle = 'rgba(148, 163, 184, 0.6)';
              ctx.font = '700 11px system-ui, sans-serif';
              ctx.fillText('&', halfX, h - 7);
            }
          }
        }
      }
    }

    // 2b. Finale Drum Roll Zone + Musical Crescendo (<) Notation
    const rollStartBeat = totalMeasures * beatsPerMeasure;
    const rollEndBeat = rollStartBeat + beatsPerMeasure;
    if (rollEndBeat >= visibleStartBeat && rollStartBeat <= visibleEndBeat) {
      const rx1 = hitX + (rollStartBeat - currentBeat) * pxPerBeat;
      const rx2 = hitX + (rollEndBeat - currentBeat) * pxPerBeat;
      const rw = Math.max(20, rx2 - rx1);

      ctx.save();
      const rollGrad = ctx.createLinearGradient(rx1, 0, rx2, 0);
      rollGrad.addColorStop(0, 'rgba(255, 184, 0, 0.22)');
      rollGrad.addColorStop(0.5, 'rgba(255, 122, 24, 0.45)');
      rollGrad.addColorStop(1, 'rgba(255, 56, 104, 0.65)');
      ctx.fillStyle = rollGrad;
      ctx.strokeStyle = '#ffd84d';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(rx1, kaY - 18, rw, donY - kaY + 36, 12);
      ctx.fill();
      ctx.stroke();

      // Label inside roll zone
      ctx.fillStyle = '#fff9c4';
      ctx.font = '900 italic 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#ff7a18';
      ctx.shadowBlur = 10;
      ctx.fillText('🔥 FREE DRUM ROLL 瘋狂連打! 🔥', rx1 + rw / 2, midY + 4);
      ctx.shadowBlur = 0;

      // Musical Crescendo Hairpin (<) from p -> ff underneath
      const cy = h - 13;
      const hx1 = rx1 + 24;
      const hx2 = rx2 - 26;
      if (hx2 > hx1 + 24) {
        ctx.font = 'italic 900 12px Georgia, serif';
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

    // 3. Glowing Horizontal Neon Strings & Left Pill Labels
    if (this.singleMode) {
      this._drawNeonString(ctx, w, midY, '#ffd84d', Math.max(this.kaFlash, this.donFlash));
      this._drawLanePill(ctx, 10, midY, 'RHYTHM', '#ffd84d', Math.max(this.kaFlash, this.donFlash));
      this._drawHitZoneSingle(ctx, hitX, midY, isStarPower);
    } else {
      this._drawNeonString(ctx, w, kaY, '#35e8ff', this.kaFlash);
      this._drawNeonString(ctx, w, donY, '#ff3868', this.donFlash);
      this._drawLanePill(ctx, 10, kaY, 'SNARE', '#35e8ff', this.kaFlash);
      this._drawLanePill(ctx, 10, donY, 'KICK', '#ff3868', this.donFlash);
      this._drawHitZone(ctx, hitX, kaY, donY, isStarPower);
    }

    // 6. Visible Notes & Sustain Guides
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

    for (const n of visibleNotes) {
      const x = hitX + (n.beat - currentBeat) * pxPerBeat;
      if (n.voice === 'rest') {
        this._drawRest(ctx, x, midY, n.subdiv);
        continue;
      }

      const y = this.singleMode ? midY : n.voice === 'ka' ? kaY : donY;
      const stemTopY = y - 30;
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
        : '#ff3868';

      // Sustain Guide tail bar for dotted_quarter, dotted_eighth, and quarter notes
      if (
        !isHit &&
        !isMiss &&
        (n.subdiv === 'dotted_quarter' || n.subdiv === 'dotted_eighth' || n.subdiv === 'quarter')
      ) {
        const sustainLen = Math.max(18, n.durationBeats * pxPerBeat - 14);
        const isDotted = n.subdiv === 'dotted_quarter' || n.subdiv === 'dotted_eighth';
        const tailGrad = ctx.createLinearGradient(x + 10, y, x + 10 + sustainLen, y);
        if (isDotted) {
          tailGrad.addColorStop(0, n.voice === 'ka' ? 'rgba(53,232,255,0.42)' : 'rgba(255,56,104,0.42)');
          tailGrad.addColorStop(0.7, 'rgba(255,216,77,0.22)');
          tailGrad.addColorStop(1, 'rgba(255,216,77,0.04)');
        } else {
          tailGrad.addColorStop(0, n.voice === 'ka' ? 'rgba(53,232,255,0.26)' : 'rgba(255,56,104,0.26)');
          tailGrad.addColorStop(1, 'rgba(0,0,0,0)');
        }
        ctx.save();
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.roundRect(x + 10, y - 4, sustainLen, 8, 4);
        ctx.fill();
        if (isDotted) {
          ctx.strokeStyle = 'rgba(255, 216, 77, 0.35)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();
      } else if (!isHit && !isMiss) {
        // Short neon motion trail behind fast notes
        const trail = ctx.createLinearGradient(x, y, x + 36, y);
        trail.addColorStop(0, n.voice === 'ka' ? 'rgba(53,232,255,0.34)' : 'rgba(255,56,104,0.34)');
        trail.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = trail;
        ctx.fillRect(x + 4, y - 4, 36, 8);
      }

      // Glowing Neon Stem
      ctx.save();
      ctx.strokeStyle = isMiss
        ? 'rgba(100,116,139,0.4)'
        : isHit
        ? 'rgba(255,255,255,0.22)'
        : '#e0f7ff';
      if (!isHit && !isMiss) {
        ctx.shadowColor = neonColor;
        ctx.shadowBlur = 10;
      }
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x + 9, y - 2);
      ctx.lineTo(x + 9, stemTopY);
      ctx.stroke();
      ctx.restore();

      // Translucent Neon Notehead
      this._drawNeonNotehead(ctx, x, y, drawVoice, n.hitState, isStarPower);

      // Augmentation Dot
      if (n.subdiv === 'dotted_quarter' || n.subdiv === 'dotted_eighth') {
        ctx.fillStyle = isMiss ? '#64748b' : '#ffd84d';
        ctx.beginPath();
        ctx.arc(x + 18, y - 2, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Single ungrouped flag
      const group = n.beamGroupId ? beamGroups.get(n.beamGroupId) : null;
      if (
        (!group || group.length === 1) &&
        (n.subdiv === 'eighth' || n.subdiv === 'dotted_eighth' || n.subdiv === 'sixteenth')
      ) {
        this._drawFlag(ctx, x + 9, stemTopY, n.subdiv === 'sixteenth' ? 2 : 1, isMiss, neonColor);
      }
    }

    // 7. Neon Beams (safe cross-lane beamY above highest note in entire group)
    for (const group of beamGroups.values()) {
      if (group.length < 2) continue;
      const entries = group.map((gn) => stemTopMap.get(gn.id)).filter(Boolean);
      if (entries.length < 2) continue;

      const first = entries[0];
      const last = entries[entries.length - 1];
      const minStemTopY = Math.min(...entries.map((e) => e.stemTopY));
      const beamY = Math.max(16, minStemTopY);
      const beamColor = group[0].voice === 'ka' ? '#35e8ff' : '#ff3868';

      // Extend all shorter stems cleanly up to the shared beamY
      ctx.save();
      ctx.strokeStyle = '#e0f7ff';
      ctx.lineWidth = 2.5;
      for (const st of entries) {
        if (st.stemTopY > beamY) {
          ctx.beginPath();
          ctx.moveTo(st.x + 9, st.stemTopY);
          ctx.lineTo(st.x + 9, beamY);
          ctx.stroke();
        }
      }

      ctx.shadowColor = beamColor;
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#e0f7ff';
      ctx.fillRect(first.x + 8, beamY, last.x - first.x + 3, 4.8);

      for (let i = 0; i < group.length; i++) {
        if (group[i].subdiv === 'sixteenth') {
          const cur = stemTopMap.get(group[i].id);
          const next =
            i + 1 < group.length && group[i + 1].subdiv === 'sixteenth'
              ? stemTopMap.get(group[i + 1].id)
              : null;
          if (cur && next) {
            ctx.fillRect(cur.x + 8, beamY + 7.5, next.x - cur.x + 3, 4);
          } else if (cur && (i === 0 || group[i - 1].subdiv !== 'sixteenth')) {
            ctx.fillRect(cur.x - 4, beamY + 7.5, 14, 4);
          }
        }
      }
      ctx.restore();
    }

    // 8. Triplet Brackets ("3") with guaranteed safe top padding (>= 18px)
    for (const tGroup of tripletGroups.values()) {
      if (tGroup.length < 2) continue;
      const entries = tGroup.map((gn) => stemTopMap.get(gn.id)).filter(Boolean);
      if (entries.length < 2) continue;

      const first = entries[0];
      const last = entries[entries.length - 1];
      const minStemTopY = Math.min(...entries.map((e) => e.stemTopY));
      const by = Math.max(18, minStemTopY - 12);
      const x1 = first.x + 4;
      const x2 = last.x + 12;
      const midX = (x1 + x2) / 2;

      ctx.save();
      ctx.strokeStyle = '#ffd84d';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x1, by + 5);
      ctx.lineTo(x1, by);
      ctx.lineTo(midX - 8, by);
      ctx.moveTo(midX + 8, by);
      ctx.lineTo(x2, by);
      ctx.lineTo(x2, by + 5);
      ctx.stroke();

      ctx.fillStyle = '#ffd84d';
      ctx.font = '900 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('3', midX, by + 4);
      ctx.restore();
    }

    // 9. Sparks, Flames & Judgement Popups
    this._drawEffects(ctx);

    // 10. Top-Right EARLY | —●— | LATE Timing Bar (zero overlap with HIT_X popups)
    this._drawInlineTimingBar(ctx, w - 76, 17);

    ctx.restore();
  }

  _drawNeonString(ctx, w, y, color, flash) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.28 + flash * 0.55;
    ctx.lineWidth = 3 + flash * 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();

    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = flash > 0.15 ? '#ffffff' : color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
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
    const flash = Math.max(this.kaFlash, this.donFlash);
    const color = isStarPower ? '#35e8ff' : '#ffd84d';
    const r = 20 + flash * 3.5;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 14 + flash * 16;

    ctx.beginPath();
    ctx.arc(hitX, y, r, 0, Math.PI * 2);
    ctx.fillStyle = flash > 0.1 ? color : 'rgba(10, 16, 36, 0.72)';
    ctx.globalAlpha = flash > 0.1 ? 0.55 : 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = flash > 0.1 ? '#ffffff' : color;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(hitX, y, r - 6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  _drawHitZone(ctx, hitX, kaY, donY, isStarPower) {
    [
      { y: kaY, flash: this.kaFlash, color: '#35e8ff' },
      { y: donY, flash: this.donFlash, color: '#ff3868' },
    ].forEach(({ y, flash, color }) => {
      const r = 17 + flash * 3;
      ctx.save();
      ctx.shadowColor = isStarPower ? '#ffd84d' : color;
      ctx.shadowBlur = 10 + flash * 14;

      ctx.beginPath();
      ctx.arc(hitX, y, r, 0, Math.PI * 2);
      ctx.fillStyle = flash > 0.1 ? color : 'rgba(10, 16, 36, 0.65)';
      ctx.globalAlpha = flash > 0.1 ? 0.55 : 0.8;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = flash > 0.1 ? '#ffffff' : color;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(hitX, y, r - 5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    });
  }

  _drawInlineTimingBar(ctx, cx, cy) {
    const barW = 54;
    const x1 = cx - barW / 2;
    ctx.save();

    // Subtle dark pill backdrop so top-right bar stays readable over notes
    ctx.fillStyle = 'rgba(7, 12, 26, 0.82)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - 66, cy - 11, 132, 22, 11);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 8px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#35e8ff';
    ctx.fillText('EARLY', x1 - 5, cy + 3);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ff3868';
    ctx.fillText('LATE', x1 + barW + 5, cy + 3);

    // Track line
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, cy);
    ctx.lineTo(x1 + barW, cy);
    ctx.stroke();

    // Center tick
    ctx.strokeStyle = '#ffd84d';
    ctx.lineWidth = 1.5;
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
    ctx.arc(dotX, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawNeonNotehead(ctx, x, y, voice, hitState, isStarPower) {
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
      : '#ff3868';

    if (!isHit && !isMiss) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
    }

    ctx.beginPath();
    ctx.ellipse(0, 0, 11.5, 8.6, 0, 0, Math.PI * 2);
    if (isMiss) {
      ctx.fillStyle = 'rgba(71, 85, 105, 0.5)';
    } else if (isHit) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    } else {
      const grad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 12);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, color);
      grad.addColorStop(1, voice === 'single' ? '#d97706' : voice === 'ka' ? '#0284c7' : '#be123c');
      ctx.fillStyle = grad;
    }
    ctx.fill();

    ctx.lineWidth = 2;
    ctx.strokeStyle = isHit || isMiss ? 'rgba(148,163,184,0.35)' : '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  _drawFlag(ctx, stemX, topY, count, isMissed, neonColor) {
    ctx.save();
    ctx.strokeStyle = isMissed ? 'rgba(100,116,139,0.4)' : '#e0f7ff';
    if (!isMissed) {
      ctx.shadowColor = neonColor;
      ctx.shadowBlur = 8;
    }
    ctx.lineWidth = 2.8;
    for (let i = 0; i < count; i++) {
      const yOff = i * 8;
      ctx.beginPath();
      ctx.moveTo(stemX, topY + yOff);
      ctx.quadraticCurveTo(stemX + 13, topY + 5 + yOff, stemX + 9, topY + 16 + yOff);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawRest(ctx, x, midY, subdiv) {
    ctx.save();
    ctx.strokeStyle = '#cbd5e1';
    ctx.fillStyle = '#cbd5e1';
    ctx.shadowColor = 'rgba(203, 213, 225, 0.65)';
    ctx.shadowBlur = 9;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (subdiv === 'quarter') {
      ctx.beginPath();
      ctx.moveTo(x - 3, midY - 13);
      ctx.lineTo(x + 4, midY - 5);
      ctx.lineTo(x - 4, midY + 2);
      ctx.lineTo(x + 4, midY + 9);
      ctx.quadraticCurveTo(x - 3, midY + 11, x - 2, midY + 16);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x - 3, midY - 6, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 1, midY - 5);
      ctx.quadraticCurveTo(x + 5, midY - 5, x + 5, midY - 9);
      ctx.lineTo(x - 1, midY + 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawTimeSignature(ctx, x, midY, top, bottom) {
    ctx.fillStyle = '#ffd84d';
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(top), x, midY - 5);
    ctx.fillText(String(bottom), x, midY + 16);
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
      const radius = 16 + (1 - fx.life) * 28;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = fx.color;
      ctx.globalAlpha = fx.life * 0.85;
      ctx.lineWidth = 2.8;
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
      ctx.restore();
      p.life -= 0.024;
      if (p.life <= 0) this.judgePopups.splice(i, 1);
    }
  }
}
