/**
 * Stage definitions, 16-measure S1-S3 curriculum charts, and hand-composed
 * multi-track rock/pop/ballad/celtic-metal arrangements with Star Power harmony layers.
 */

/**
 * @typedef {'don'|'ka'|'rest'} VoiceType
 * @typedef {'quarter'|'eighth'|'sixteenth'|'dotted_quarter'|'dotted_eighth'|'triplet'} SubdivType
 *
 * @typedef {Object} NoteEvent
 * @property {string} id
 * @property {number} beat - Beat offset from start of song (measure 0 beat 0 = 0)
 * @property {number} durationBeats
 * @property {VoiceType} voice
 * @property {SubdivType} subdiv
 * @property {string | null} beamGroupId
 * @property {string | null} tripletGroupId
 * @property {'pending'|'perfect'|'good'|'miss'} hitState
 * @property {number | null} timingOffsetMs
 */

/**
 * Helper to build a measure of notes from compact tokens:
 * [voice, subdiv, durationBeats, tripletTag?]
 * @param {number} measureIndex
 * @param {number} beatsPerMeasure
 * @param {number} beatUnit
 * @param {Array<[VoiceType, SubdivType, number, string?]>} tokens
 * @returns {NoteEvent[]}
 */
function buildMeasure(measureIndex, beatsPerMeasure, beatUnit, tokens) {
  const startBeat = measureIndex * beatsPerMeasure;
  let cursor = 0;
  const events = [];

  for (let i = 0; i < tokens.length; i++) {
    const [voice, subdiv, dur, tripletTag] = tokens[i];
    const absBeat = startBeat + cursor;

    // Group beams by beat (in 4/4 or 3/4, group within integer beat; in 6/8, group within 3-beat compound pulse)
    const beamBucket =
      beatUnit === 8 ? Math.floor((cursor + 0.0001) / 3) : Math.floor(cursor + 0.0001);

    const isBeamable =
      voice !== 'rest' &&
      (subdiv === 'eighth' || subdiv === 'sixteenth' || subdiv === 'dotted_eighth' || subdiv === 'triplet');

    events.push({
      id: `m${measureIndex}_n${i}`,
      beat: absBeat,
      durationBeats: dur,
      voice,
      subdiv,
      beamGroupId: isBeamable ? `m${measureIndex}_b${beamBucket}_${subdiv === 'triplet' ? 'tri' : 'std'}` : null,
      tripletGroupId: tripletTag ? `m${measureIndex}_${tripletTag}` : null,
      hitState: 'pending',
      timingOffsetMs: null,
    });

    cursor += dur;
  }

  return events;
}

/**
 * Flatten measure patterns into a single chart.
 * @param {number} beatsPerMeasure
 * @param {number} beatUnit
 * @param {Array<Array<[VoiceType, SubdivType, number, string?]>>} measurePatterns
 * @returns {NoteEvent[]}
 */
function buildChart(beatsPerMeasure, beatUnit, measurePatterns) {
  const all = [];
  measurePatterns.forEach((tokens, mIdx) => {
    all.push(...buildMeasure(mIdx, beatsPerMeasure, beatUnit, tokens));
  });
  return all;
}

// --- Real Harmonic Chord Dictionary (Major & Minor triads, zero key clashes) ---
const CHORDS = {
  C: { bass: 48, notes: [60, 64, 67] },
  G: { bass: 43, notes: [55, 59, 62] },
  Am: { bass: 45, notes: [57, 60, 64] },
  F: { bass: 41, notes: [53, 57, 60] },
  Em: { bass: 40, notes: [52, 55, 59] },
  Dm: { bass: 50, notes: [62, 65, 69] },

  D: { bass: 50, notes: [62, 66, 69] },
  A: { bass: 45, notes: [57, 61, 64] },
  Bm: { bass: 47, notes: [59, 62, 66] },

  Cm: { bass: 48, notes: [60, 63, 67] },
  Bb: { bass: 46, notes: [58, 62, 65] },
  Ab: { bass: 44, notes: [56, 60, 63] },
  Eb: { bass: 51, notes: [63, 67, 70] },
  Gm: { bass: 43, notes: [55, 58, 62] },
};

/**
 * Build a full 16-measure multi-track arrangement from hand-composed chord progressions,
 * melodies, Star Power harmony lines, and section-aware drums/pads/fills.
 *
 * Song Form:
 * - Intro: M0..M1 (2m)
 * - Verse: M2..M7 (6m)
 * - Pre-Chorus / Build & Fill: M8..M9 (2m)
 * - Chorus / Climax: M10..M15 (6m)
 *
 * @param {Object} cfg
 * @param {number} cfg.beatsPerMeasure
 * @param {string} cfg.style - 'jrock' | 'synthrock' | 'ballad' | 'celtic'
 * @param {string[]} cfg.chords - 16 chord symbols from CHORDS
 * @param {Array<Array<[number, number, number, number?]>>} cfg.melody - 16 measures of [beatOffset, dur, midi, vel?]
 * @param {Array<Array<[number, number, number, number?]>>} [cfg.starHarmony] - Optional 16 measures of Star Power harmony notes
 */
function buildArrangement({ beatsPerMeasure, style, chords, melody, starHarmony = [] }) {
  const events = [];
  const push = (beat, durationBeats, midi, role, velocity = 1.0, starOnly = false) => {
    const ev = { beat, durationBeats, midi, role, style, velocity };
    if (starOnly) ev.starOnly = true;
    events.push(ev);
  };

  const totalMeasures = chords.length;

  for (let m = 0; m < totalMeasures; m++) {
    const mStart = m * beatsPerMeasure;
    const ch = CHORDS[chords[m]] || CHORDS.C;
    const isIntro = m < 2;
    const isVerse = m >= 2 && m < 8;
    const isPre = m >= 8 && m < 10;
    const isChorus = m >= 10;
    const isFinale = m === totalMeasures - 1;

    // 1. Section Entrance Crash Cymbals
    if (m === 0 || m === 2 || m === 10 || m === 14) {
      push(mStart, 1.5, m, 'crash', isChorus ? 1.05 : 0.82);
    }

    // 2. Warm Stereo Pad in Pre-Chorus & Chorus (and Ballad Verse)
    if (isPre || isChorus || (style === 'ballad' && m >= 4)) {
      const padVel = isChorus ? 0.95 : 0.7;
      push(mStart, beatsPerMeasure * 0.98, ch.notes[0], 'pad', padVel);
      push(mStart, beatsPerMeasure * 0.98, ch.notes[2], 'pad', padVel * 0.85);
      if (isChorus) {
        // Lush upper 3rd color in Chorus
        push(mStart, beatsPerMeasure * 0.98, ch.notes[1] + 12, 'pad', 0.55);
      }
    }

    // 3. Time-Signature-Specific Rhythm Section (Bass, Chords, Drums, Fills)
    if (beatsPerMeasure === 4) {
      // --- 4/4 J-Rock & Synth-Rock ---
      if (isFinale) {
        // Triumphant Rock Finale cadence
        push(mStart, 1.0, 0, 'kick', 1.15);
        push(mStart, 1.5, 0, 'crash', 1.15);
        push(mStart, 3.8, ch.bass, 'bass', 1.15);
        ch.notes.forEach((n) => push(mStart, 3.6, n, 'chord', 1.1));
        push(mStart + 2, 1.5, 1, 'crash', 0.95);
        push(mStart + 2, 0.8, 0, 'kick', 1.0);
        push(mStart + 2, 0.8, 0, 'snare', 0.95);
      } else {
        // Driving Bassline
        if (isIntro || isChorus || isPre) {
          // Energetic 8th-note rock bass drive
          for (let i = 0; i < 8; i++) {
            const b = mStart + i * 0.5;
            const note = i === 7 && !isPre ? ch.bass + 7 : ch.bass;
            push(b, 0.44, note, 'bass', i % 2 === 0 ? 1.0 : 0.78);
          }
        } else {
          // Tight Verse groove bass
          push(mStart + 0, 0.9, ch.bass, 'bass', 1.0);
          push(mStart + 1.5, 0.45, ch.bass, 'bass', 0.82);
          push(mStart + 2, 0.9, ch.bass + 7, 'bass', 0.92);
          push(mStart + 3.5, 0.45, ch.bass + 5, 'bass', 0.78);
        }

        // Rhythm Guitar / Synth Chords
        if (style === 'synthrock') {
          // Syncopated synth-rock stabs (reinforcing Stage 2's dotted/syncopated feel!)
          const stabBeats = isChorus ? [0, 1.5, 2.5, 3.5] : [0, 1.5, 3];
          stabBeats.forEach((sb) => {
            const dur = sb === 0 ? 1.2 : 0.75;
            ch.notes.forEach((n) => push(mStart + sb, dur, n, 'chord', isChorus ? 1.0 : 0.78));
          });
        } else {
          // J-Rock power-chord strum pattern
          const strumBeats = isChorus ? [0, 1, 2, 2.5, 3.5] : [0, 2, 3.5];
          strumBeats.forEach((sb) => {
            push(mStart + sb, 0.85, ch.notes[0], 'chord', isChorus ? 1.0 : 0.78);
            push(mStart + sb, 0.85, ch.notes[2], 'chord', isChorus ? 0.95 : 0.72);
          });
        }

        // Drums + Section Transition Fills
        if (m === 9) {
          // Big Pre-Chorus -> Chorus Tom/Snare Build Fill!
          for (let i = 0; i < 4; i++) {
            push(mStart + i * 0.5, 0.4, 0, 'snare', 0.75 + i * 0.1);
            push(mStart + i * 0.5, 0.4, 0, 'kick', 0.9);
          }
          push(mStart + 2.0, 0.4, 50, 'tom', 0.95); // High Tom
          push(mStart + 2.5, 0.4, 48, 'tom', 1.0);
          push(mStart + 3.0, 0.4, 45, 'tom', 1.05); // Mid Tom
          push(mStart + 3.5, 0.4, 43, 'tom', 1.15); // Floor Tom
        } else if (m === 1 || m === 7 || m === 13) {
          // Standard bar with crisp 1-beat transition fill on beat 3-4
          push(mStart + 0, 0.4, 0, 'kick', 1.0);
          push(mStart + 1, 0.4, 0, 'snare', 0.95);
          push(mStart + 2, 0.4, 0, 'kick', 0.95);
          push(mStart + 2.5, 0.4, 0, 'kick', 0.8);
          push(mStart + 3.0, 0.35, 0, 'snare', 0.9);
          push(mStart + 3.25, 0.25, 50, 'tom', 0.9);
          push(mStart + 3.5, 0.25, 47, 'tom', 0.95);
          push(mStart + 3.75, 0.25, 43, 'tom', 1.05);
          for (let i = 0; i < 6; i++) {
            push(mStart + i * 0.5, 0.1, 42, 'shaker', i % 2 === 0 ? 0.85 : 0.55);
          }
        } else {
          // Full rock drum groove
          push(mStart + 0, 0.4, 0, 'kick', 1.0);
          push(mStart + 1, 0.4, 0, 'snare', isVerse ? 0.88 : 1.0);
          push(mStart + 2, 0.4, 0, 'kick', 0.95);
          if (isChorus || isPre) {
            push(mStart + 2.5, 0.4, 0, 'kick', 0.82);
          }
          push(mStart + 3, 0.4, 0, 'snare', isVerse ? 0.9 : 1.05);

          for (let i = 0; i < 8; i++) {
            const isOpen = isChorus && (i === 3 || i === 7);
            push(
              mStart + i * 0.5,
              isOpen ? 0.28 : 0.1,
              isOpen ? 46 : 42,
              'shaker',
              i % 2 === 0 ? 0.85 : 0.55
            );
          }
        }
      }
    } else if (beatsPerMeasure === 3) {
      // --- 3/4 Lush Rock Ballad / Piano Waltz ---
      if (isFinale) {
        push(mStart, 1.5, 0, 'crash', 1.1);
        push(mStart, 0.6, 0, 'kick', 1.05);
        push(mStart, 2.9, ch.bass, 'bass', 1.1);
        ch.notes.forEach((n) => push(mStart, 2.8, n, 'chord', 1.05));
      } else {
        // Warm Ballad Bass (Beat 1 root, Beat 2.5 passing)
        push(mStart, 2.2, ch.bass, 'bass', 1.0);
        if (isChorus || isPre) {
          push(mStart + 2.5, 0.45, ch.bass + 7, 'bass', 0.78);
        }

        // Piano/EP Arpeggiated Waltz Accompaniment
        push(mStart + 0, 0.95, ch.notes[0], 'chord', 0.9);
        push(mStart + 1, 0.95, ch.notes[1], 'chord', 0.85);
        push(mStart + 1, 0.95, ch.notes[2], 'chord', 0.8);
        push(mStart + 2, 0.95, ch.notes[1], 'chord', 0.78);
        push(mStart + 2, 0.95, ch.notes[2], 'chord', 0.75);

        // 3/4 Rock Ballad Drums
        if (m === 9) {
          // Expressive Triplet Tom Fill into Chorus!
          push(mStart + 0, 0.5, 0, 'kick', 1.0);
          push(mStart + 1, 0.4, 0, 'snare', 0.95);
          push(mStart + 1 + 1 / 3, 0.3, 50, 'tom', 0.9);
          push(mStart + 1 + 2 / 3, 0.3, 48, 'tom', 0.95);
          push(mStart + 2, 0.3, 47, 'tom', 1.0);
          push(mStart + 2 + 1 / 3, 0.3, 45, 'tom', 1.05);
          push(mStart + 2 + 2 / 3, 0.3, 43, 'tom', 1.15);
        } else {
          push(mStart + 0, 0.5, 0, 'kick', 0.95);
          if (!isIntro) {
            push(mStart + 1, 0.4, 0, 'snare', isChorus ? 0.9 : 0.72);
            push(mStart + 2, 0.4, 0, 'snare', isChorus ? 0.65 : 0.5);
          }
          for (let b = 0; b < 3; b++) {
            push(mStart + b, 0.12, 42, 'shaker', b === 0 ? 0.8 : 0.52);
            if (isChorus) {
              push(mStart + b + 0.5, 0.1, 42, 'shaker', 0.45);
            }
          }
        }
      }
    } else if (beatsPerMeasure === 6) {
      // --- 6/8 Epic Minor Celtic-Metal Anthem (1 beat = 1 eighth-note) ---
      if (isFinale) {
        push(mStart, 2.5, 0, 'crash', 1.2);
        push(mStart, 1.0, 0, 'kick', 1.15);
        push(mStart, 5.8, ch.bass, 'bass', 1.15);
        ch.notes.forEach((n) => push(mStart, 5.5, n, 'chord', 1.1));
        push(mStart + 3, 2.0, 1, 'crash', 1.0);
        push(mStart + 3, 1.0, 0, 'kick', 1.05);
      } else {
        // Compound-time Bass (1-2-3 | 4-5-6 gallop!)
        if (isChorus || isPre) {
          for (let i = 0; i < 6; i++) {
            push(mStart + i, 0.88, ch.bass, 'bass', i === 0 || i === 3 ? 1.05 : 0.78);
          }
        } else {
          push(mStart + 0, 2.8, ch.bass, 'bass', 1.0);
          push(mStart + 3, 2.8, ch.bass + 7, 'bass', 0.92);
        }

        // Power Chords on compound pulses (1 & 4)
        push(mStart + 0, 2.6, ch.notes[0], 'chord', isChorus ? 1.05 : 0.82);
        push(mStart + 0, 2.6, ch.notes[2], 'chord', isChorus ? 1.0 : 0.78);
        push(mStart + 3, 2.6, ch.notes[0], 'chord', isChorus ? 1.0 : 0.78);
        push(mStart + 3, 2.6, ch.notes[2], 'chord', isChorus ? 0.95 : 0.74);

        // 6/8 Epic Metal Drums + Fills
        if (m === 9) {
          // Thunderous 6/8 Tom Fill into Chorus!
          push(mStart + 0, 0.8, 0, 'kick', 1.05);
          push(mStart + 1, 0.8, 0, 'snare', 0.95);
          push(mStart + 2, 0.8, 50, 'tom', 1.0);
          push(mStart + 3, 0.8, 47, 'tom', 1.05);
          push(mStart + 4, 0.8, 45, 'tom', 1.1);
          push(mStart + 5, 0.8, 43, 'tom', 1.15);
        } else if (m === 1 || m === 7) {
          push(mStart + 0, 0.8, 0, 'kick', 1.0);
          push(mStart + 3, 0.8, 0, 'snare', 1.0);
          push(mStart + 4, 0.8, 50, 'tom', 0.95);
          push(mStart + 5, 0.8, 45, 'tom', 1.05);
          for (let i = 0; i < 4; i++) {
            push(mStart + i, 0.14, 42, 'shaker', i % 3 === 0 ? 0.85 : 0.55);
          }
        } else {
          push(mStart + 0, 0.8, 0, 'kick', 1.05);
          if (isChorus) push(mStart + 2, 0.7, 0, 'kick', 0.82);
          push(mStart + 3, 0.8, 0, 'snare', 1.0);
          if (isChorus) push(mStart + 5, 0.7, 0, 'kick', 0.85);
          for (let i = 0; i < 6; i++) {
            const isOpen = isChorus && i === 5;
            push(mStart + i, isOpen ? 0.3 : 0.14, isOpen ? 46 : 42, 'shaker', i % 3 === 0 ? 0.85 : 0.55);
          }
        }
      }
    }

    // 4. Hand-Composed Main Melody for Measure m
    const mMelody = melody[m] || [];
    for (const [offset, dur, midi, vel = 1.0] of mMelody) {
      push(mStart + offset, dur, midi, 'melody', vel, false);
    }

    // 5. Optional Star Power 2X High-Energy Harmony Layer (starOnly: true)
    const mStar = starHarmony[m] || [];
    for (const [offset, dur, midi, vel = 0.88] of mStar) {
      push(mStart + offset, dur, midi, 'melody', vel, true);
    }
  }

  events.sort((a, b) => a.beat - b.beat);
  return events;
}

// Shorthand token helpers (4/4 & 3/4 where quarter = 1)
const Q = (v) => [v, 'quarter', 1];
const E = (v) => [v, 'eighth', 0.5];
const S = (v) => [v, 'sixteenth', 0.25];
const DQ = (v) => [v, 'dotted_quarter', 1.5];
const DE = (v) => [v, 'dotted_eighth', 0.75];
const T = (v, tag) => [v, 'triplet', 1 / 3, tag];
const R_Q = () => ['rest', 'quarter', 1];
const R_E = () => ['rest', 'eighth', 0.5];

// Shorthand for 6/8 (where eighth = 1)
const E6 = (v) => [v, 'eighth', 1];
const Q6 = (v) => [v, 'quarter', 2];
const DQ6 = (v) => [v, 'dotted_quarter', 3];
const S6 = (v) => [v, 'sixteenth', 0.5];
const R_E6 = () => ['rest', 'eighth', 1];

// =============================================================================
// STAGE 1: Upbeat J-Rock / Pop-Punk (C Major, 4/4, BPM 98, 16 Measures)
// =============================================================================
const stage1Melody = [
  // Intro (M0-M1): Catchy guitar riff hook
  [[0, 0.5, 76], [0.5, 0.5, 79], [1, 1, 84], [2, 0.5, 83], [2.5, 0.5, 79], [3, 0.8, 76]],
  [[0, 0.5, 74], [0.5, 0.5, 79], [1, 1, 83], [2, 1.5, 79]],
  // Verse (M2-M7): Call & response vocal-style phrasing with rests
  [[0, 0.5, 72], [0.5, 0.5, 74], [1, 1, 76], [2, 0.5, 79], [2.5, 0.5, 76], [3, 0.8, 74]],
  [[0, 1, 74], [1, 0.5, 76], [1.5, 0.5, 79], [2, 1.5, 74]],
  [[0, 0.5, 76], [0.5, 0.5, 79], [1, 1, 81], [2, 0.5, 79], [2.5, 0.5, 76], [3, 0.8, 72]],
  [[0, 1, 77], [1, 0.5, 76], [1.5, 0.5, 74], [2, 1.5, 72]],
  [[0, 0.5, 76], [0.5, 0.5, 79], [1, 1, 84], [2, 0.5, 81], [2.5, 0.5, 79], [3, 0.8, 76]],
  [[0, 1, 79], [1, 0.5, 77], [1.5, 0.5, 76], [2, 1.5, 74]],
  // Pre-Chorus (M8-M9): Rising energy
  [[0, 1, 77], [1, 0.5, 79], [1.5, 0.5, 81], [2, 1, 81], [3, 0.9, 79]],
  [[0, 1, 79], [1, 0.5, 81], [1.5, 0.5, 83], [2, 1.8, 83]],
  // Chorus (M10-M15): Soaring J-Rock Anthem Hook!
  [[0, 0.5, 84], [0.5, 0.5, 84], [1, 1, 79], [2, 0.5, 81], [2.5, 0.5, 83], [3, 0.9, 84]],
  [[0, 1, 83], [1, 0.5, 79], [1.5, 0.5, 76], [2, 1.5, 79]],
  [[0, 0.5, 81], [0.5, 0.5, 81], [1, 1, 76], [2, 0.5, 79], [2.5, 0.5, 81], [3, 0.9, 84]],
  [[0, 1, 81], [1, 0.5, 79], [1.5, 0.5, 77], [2, 1.5, 76]],
  [[0, 0.5, 79], [0.5, 0.5, 81], [1, 1, 83], [2, 0.5, 84], [2.5, 0.5, 83], [3, 0.9, 79]],
  [[0, 3.5, 84, 1.15]],
];

const stage1StarHarmony = [
  [], [], [], [], [], [], [], [],
  // Pre-Chorus & Chorus twin-guitar harmony (3rds/6ths above)
  [[0, 1, 81], [1, 0.5, 84], [1.5, 0.5, 84], [2, 1, 84], [3, 0.9, 83]],
  [[0, 1, 83], [1, 0.5, 84], [1.5, 0.5, 86], [2, 1.8, 86]],
  [[0, 0.5, 88], [0.5, 0.5, 88], [1, 1, 84], [2, 0.5, 84], [2.5, 0.5, 86], [3, 0.9, 88]],
  [[0, 1, 86], [1, 0.5, 83], [1.5, 0.5, 79], [2, 1.5, 83]],
  [[0, 0.5, 84], [0.5, 0.5, 84], [1, 1, 81], [2, 0.5, 83], [2.5, 0.5, 84], [3, 0.9, 88]],
  [[0, 1, 84], [1, 0.5, 81], [1.5, 0.5, 81], [2, 1.5, 79]],
  [[0, 0.5, 83], [0.5, 0.5, 84], [1, 1, 86], [2, 0.5, 88], [2.5, 0.5, 86], [3, 0.9, 83]],
  [[0, 3.5, 88, 1.1]],
];

// =============================================================================
// STAGE 2: Energetic Synth-Rock (D Major, 4/4, BPM 102, 16 Measures)
// =============================================================================
const stage2Melody = [
  // Intro (M0-M1): Dotted + Syncopated Neon Synth Riff
  [[0, 1.5, 74], [1.5, 0.5, 78], [2, 1, 81], [3, 0.8, 78]],
  [[0, 1.5, 76], [1.5, 0.5, 79], [2, 1.5, 81]],
  // Verse (M2-M7): Syncopated vocal phrases matching dotted & off-beat rhythm
  [[0, 1.5, 78], [1.5, 0.5, 76], [2, 1, 74], [3, 0.8, 78]],
  [[0, 0.5, 76], [0.5, 1, 79], [1.5, 0.5, 78], [2, 1.5, 76]],
  [[0, 1.5, 74], [1.5, 0.5, 78], [2, 1, 83], [3, 0.8, 81]],
  [[0, 0.5, 79], [0.5, 1, 81], [1.5, 0.5, 79], [2, 1.5, 78]],
  [[0, 1.5, 78], [1.5, 0.5, 81], [2, 1, 86], [3, 0.8, 83]],
  [[0, 0.5, 81], [0.5, 1, 79], [1.5, 0.5, 78], [2, 1.5, 76]],
  // Pre-Chorus (M8-M9)
  [[0, 1.5, 79], [1.5, 0.5, 81], [2, 1, 83], [3, 0.8, 81]],
  [[0, 1.5, 81], [1.5, 0.5, 83], [2, 1.8, 85]],
  // Chorus (M10-M15): Infectious Syncopated Synth-Rock Hook!
  [[0, 1.5, 86], [1.5, 0.5, 85], [2, 1, 81], [3, 0.8, 78]],
  [[0, 0.5, 81], [0.5, 1, 85], [1.5, 0.5, 83], [2, 1.5, 81]],
  [[0, 1.5, 83], [1.5, 0.5, 81], [2, 1, 78], [3, 0.8, 74]],
  [[0, 0.5, 79], [0.5, 1, 83], [1.5, 0.5, 81], [2, 1.5, 79]],
  [[0, 1.5, 81], [1.5, 0.5, 83], [2, 1, 85], [3, 0.9, 86]],
  [[0, 3.5, 86, 1.15]],
];

const stage2StarHarmony = [
  [], [], [], [], [], [], [], [],
  [[0, 1.5, 83], [1.5, 0.5, 86], [2, 1, 86], [3, 0.8, 85]],
  [[0, 1.5, 85], [1.5, 0.5, 86], [2, 1.8, 88]],
  [[0, 1.5, 90], [1.5, 0.5, 88], [2, 1, 86], [3, 0.8, 81]],
  [[0, 0.5, 85], [0.5, 1, 88], [1.5, 0.5, 86], [2, 1.5, 85]],
  [[0, 1.5, 86], [1.5, 0.5, 85], [2, 1, 83], [3, 0.8, 78]],
  [[0, 0.5, 83], [0.5, 1, 86], [1.5, 0.5, 85], [2, 1.5, 83]],
  [[0, 1.5, 85], [1.5, 0.5, 86], [2, 1, 88], [3, 0.9, 90]],
  [[0, 3.5, 90, 1.1]],
];

// =============================================================================
// STAGE 3: Lush 3/4 Rock Ballad & Triplets (G Major, 3/4, BPM 104, 16 Measures)
// =============================================================================
const stage3Melody = [
  // Intro (M0-M1): Sweeping waltz motif
  [[0, 1.5, 79], [1.5, 0.5, 81], [2, 0.9, 83]],
  [[0, 2.0, 81], [2, 0.9, 78]],
  // Verse (M2-M7): Lyrical 3/4 phrasing with graceful triplet turns
  [[0, 1, 79], [1, 1, 83], [2, 0.9, 81]],
  [[0, 1.5, 78], [1.5, 0.5, 76], [2, 0.9, 74]],
  [[0, 1, 76], [1, 1 / 3, 79], [1 + 1 / 3, 1 / 3, 81], [1 + 2 / 3, 1 / 3, 79], [2, 0.9, 76]],
  [[0, 2.0, 79], [2, 0.9, 76]],
  [[0, 1, 79], [1, 1, 83], [2, 0.9, 86]],
  [[0, 2.2, 81]],
  // Pre-Chorus (M8-M9)
  [[0, 1, 84], [1, 1, 83], [2, 0.9, 81]],
  [[0, 1, 81], [1, 1 / 3, 83], [1 + 1 / 3, 1 / 3, 84], [1 + 2 / 3, 1 / 3, 83], [2, 0.9, 81]],
  // Chorus (M10-M15): Soaring Ballad Climax!
  [[0, 1.5, 86], [1.5, 0.5, 84], [2, 0.9, 83]],
  [[0, 1.5, 81], [1.5, 0.5, 79], [2, 0.9, 78]],
  [[0, 1, 79], [1, 1 / 3, 81], [1 + 1 / 3, 1 / 3, 83], [1 + 2 / 3, 1 / 3, 81], [2, 0.9, 79]],
  [[0, 1.5, 84], [1.5, 0.5, 83], [2, 0.9, 79]],
  [[0, 1, 81], [1, 1, 83], [2, 0.9, 86]],
  [[0, 2.8, 83, 1.15]],
];

const stage3StarHarmony = [
  [], [], [], [], [], [], [], [],
  [[0, 1, 88], [1, 1, 86], [2, 0.9, 84]],
  [[0, 1, 86], [1, 1, 88], [2, 0.9, 86]],
  [[0, 1.5, 91], [1.5, 0.5, 88], [2, 0.9, 86]],
  [[0, 1.5, 86], [1.5, 0.5, 83], [2, 0.9, 81]],
  [[0, 1, 83], [1, 1, 86], [2, 0.9, 83]],
  [[0, 1.5, 88], [1.5, 0.5, 86], [2, 0.9, 84]],
  [[0, 1, 86], [1, 1, 88], [2, 0.9, 90]],
  [[0, 2.8, 91, 1.1]],
];

// =============================================================================
// STAGE 4: Epic Minor Celtic-Metal Anthem (C Minor, 6/8, BPM 152, 16 Measures)
// Pure C Natural Minor (C D Eb F G Ab Bb) - ZERO harmonic clashes!
// =============================================================================
const stage4Melody = [
  // Intro (M0-M1): Heroic 6/8 Celtic-Metal Gallop Riff
  [[0, 1, 72], [1, 1, 75], [2, 1, 79], [3, 2, 84], [5, 1, 82]],
  [[0, 2, 82], [2, 1, 79], [3, 2.8, 77]],
  // Verse (M2-M7): Driving compound-time folk-metal melody
  [[0, 2, 79], [2, 1, 75], [3, 2, 72], [5, 1, 75]],
  [[0, 2, 77], [2, 1, 74], [3, 2.6, 70]],
  [[0, 1, 72], [1, 1, 75], [2, 1, 77], [3, 2, 79], [5, 1, 75]],
  [[0, 2, 74], [2, 1, 77], [3, 2.6, 79]],
  [[0, 2, 84], [2, 1, 82], [3, 2, 79], [5, 1, 75]],
  [[0, 2, 77], [2, 1, 79], [3, 2.6, 82]],
  // Pre-Chorus (M8-M9): Epic rising battle march
  [[0, 2, 80], [2, 1, 79], [3, 2, 75], [5, 1, 80]],
  [[0, 2, 82], [2, 1, 84], [3, 2.8, 86]],
  // Chorus (M10-M15): Soaring Twin-Lead Celtic-Metal Anthem!
  [[0, 2, 84], [2, 1, 82], [3, 2, 79], [5, 1, 75]],
  [[0, 2, 80], [2, 1, 79], [3, 2.6, 75]],
  [[0, 2, 87], [2, 1, 86], [3, 2, 82], [5, 1, 79]],
  [[0, 2, 82], [2, 1, 84], [3, 2.6, 86]],
  [[0, 1, 82], [1, 1, 84], [2, 1, 86], [3, 2, 87], [5, 1, 86]],
  [[0, 5.5, 84, 1.18]],
];

const stage4StarHarmony = [
  [], [], [], [], [], [], [], [],
  [[0, 2, 84], [2, 1, 82], [3, 2, 80], [5, 1, 84]],
  [[0, 2, 86], [2, 1, 87], [3, 2.8, 89]],
  [[0, 2, 87], [2, 1, 86], [3, 2, 84], [5, 1, 79]],
  [[0, 2, 84], [2, 1, 82], [3, 2.6, 80]],
  [[0, 2, 91], [2, 1, 89], [3, 2, 87], [5, 1, 82]],
  [[0, 2, 86], [2, 1, 87], [3, 2.6, 89]],
  [[0, 1, 86], [1, 1, 87], [2, 1, 89], [3, 2, 91], [5, 1, 89]],
  [[0, 5.5, 87, 1.12]],
];

export const STAGES = [
  {
    id: 'stage-1',
    number: 1,
    title: '車庫熱身：基礎與休止符',
    theoryFocus: '四分、八分、十六分音符與休止符（4/4 拍）',
    theoryTip: '遇到「休止符」時要忍住不敲擊，心裡默數拍子，讓節奏呼吸！',
    timeSignature: [4, 4],
    bpm: 98,
    totalMeasures: 16,
    notes: buildChart(4, 4, [
      // Intro (M0-M1): Steady rock pulse
      [Q('don'), Q('ka'), Q('don'), Q('ka')],
      [Q('don'), E('ka'), E('ka'), Q('don'), R_Q()],
      // Verse (M2-M7): Quarters, 8th pairs, rests & first 16th bursts
      [Q('don'), Q('don'), Q('ka'), Q('don')],
      [Q('don'), E('ka'), E('ka'), Q('don'), R_Q()],
      [E('don'), E('don'), Q('ka'), E('don'), E('ka'), Q('don')],
      [Q('don'), R_Q(), E('ka'), E('ka'), Q('don')],
      [Q('don'), S('ka'), S('ka'), S('ka'), S('ka'), Q('don'), R_Q()],
      [E('don'), E('ka'), Q('don'), R_E(), E('ka'), Q('don')],
      // Pre-Chorus (M8-M9): Building energy into Chorus
      [E('don'), E('don'), E('ka'), E('ka'), Q('don'), Q('ka')],
      [Q('don'), S('don'), S('don'), S('ka'), S('ka'), E('ka'), E('ka'), Q('don')],
      // Chorus (M10-M15): Energetic J-Rock groove & finale
      [E('don'), E('don'), Q('ka'), E('don'), E('ka'), Q('ka')],
      [Q('don'), R_E(), E('ka'), E('don'), E('ka'), Q('don')],
      [E('don'), E('ka'), S('don'), S('don'), S('ka'), S('ka'), Q('don'), Q('ka')],
      [Q('don'), E('ka'), E('ka'), R_Q(), Q('don')],
      [S('don'), S('don'), S('don'), S('don'), E('ka'), E('ka'), E('don'), E('ka'), Q('ka')],
      [Q('don'), R_Q(), Q('don'), R_Q()],
    ]),
    backing: buildArrangement({
      beatsPerMeasure: 4,
      style: 'jrock',
      chords: ['C', 'G', 'C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G', 'C', 'G', 'Am', 'F', 'G', 'C'],
      melody: stage1Melody,
      starHarmony: stage1StarHarmony,
    }),
  },

  {
    id: 'stage-2',
    number: 2,
    title: '霓虹切分：附點與反拍律動',
    theoryFocus: '附點四分音符（1.5 拍）與切分音型（4/4 拍）',
    theoryTip: '附點會讓音符延長一半時值！切分音（八分＋四分＋八分）要把重心放在反拍上。',
    timeSignature: [4, 4],
    bpm: 102,
    totalMeasures: 16,
    notes: buildChart(4, 4, [
      // Intro (M0-M1): Classic dotted-quarter groove
      [DQ('don'), E('ka'), Q('don'), Q('ka')],
      [DQ('don'), E('ka'), Q('don'), R_Q()],
      // Verse (M2-M7): Syncopation & dotted rhythms
      [DQ('don'), E('ka'), Q('don'), Q('ka')],
      [E('don'), Q('ka'), E('don'), Q('don'), R_Q()],
      [DQ('don'), E('ka'), DQ('don'), E('ka')],
      [E('don'), Q('ka'), E('ka'), Q('don'), R_Q()],
      [DE('don'), S('ka'), Q('don'), DE('don'), S('ka'), Q('don')],
      [R_Q(), E('ka'), Q('don'), E('ka'), Q('don')],
      // Pre-Chorus (M8-M9): Driving syncopated build
      [DQ('don'), E('ka'), E('don'), Q('ka'), E('don')],
      [DQ('don'), E('ka'), S('don'), S('don'), S('ka'), S('ka'), Q('ka')],
      // Chorus (M10-M15): Neon Synth-Rock syncopation climax
      [DQ('don'), E('ka'), E('don'), E('ka'), Q('ka')],
      [E('don'), Q('ka'), E('don'), DQ('don'), E('ka')],
      [DQ('don'), E('ka'), DQ('ka'), E('don')],
      [E('don'), Q('ka'), E('ka'), E('don'), Q('don'), E('ka')],
      [DE('don'), S('ka'), E('don'), E('ka'), DQ('don'), E('ka')],
      [Q('don'), R_Q(), Q('don'), R_Q()],
    ]),
    backing: buildArrangement({
      beatsPerMeasure: 4,
      style: 'synthrock',
      chords: ['D', 'A', 'D', 'A', 'Bm', 'G', 'D', 'A', 'G', 'A', 'D', 'A', 'Bm', 'G', 'A', 'D'],
      melody: stage2Melody,
      starHarmony: stage2StarHarmony,
    }),
  },

  {
    id: 'stage-3',
    number: 3,
    title: '抒情搖滾：3/4 三連音獨奏',
    theoryFocus: '3/4 拍圓舞曲與「一拍三等分」的三連音',
    theoryTip: '三連音（標示 3）要均勻地把 1 拍分成 3 下，心裡可以默唸「Tri-p-let」或「1-2-3」！',
    timeSignature: [3, 4],
    bpm: 104,
    totalMeasures: 16,
    notes: buildChart(3, 4, [
      // Intro (M0-M1): Gentle 3/4 waltz pulse
      [Q('don'), Q('ka'), Q('ka')],
      [DQ('don'), E('ka'), Q('don')],
      // Verse (M2-M7): Waltz + introducing triplets
      [Q('don'), Q('ka'), Q('ka')],
      [Q('don'), E('ka'), E('ka'), Q('don')],
      [Q('don'), T('ka', 't1'), T('ka', 't1'), T('ka', 't1'), Q('don')],
      [DQ('don'), E('ka'), R_Q()],
      [Q('don'), E('ka'), E('ka'), Q('ka')],
      [T('don', 't1'), T('don', 't1'), T('don', 't1'), Q('ka'), R_Q()],
      // Pre-Chorus (M8-M9): Contrasting straight 8ths vs triplets
      [E('don'), E('don'), T('ka', 't2'), T('ka', 't2'), T('ka', 't2'), Q('don')],
      [T('don', 't1'), T('don', 't1'), T('don', 't1'), T('ka', 't2'), T('ka', 't2'), T('ka', 't2'), Q('ka')],
      // Chorus (M10-M15): Soaring 3/4 Rock Ballad with expressive triplets
      [DQ('don'), E('ka'), Q('ka')],
      [Q('don'), T('ka', 't1'), T('ka', 't1'), T('ka', 't1'), Q('don')],
      [E('don'), E('ka'), T('don', 't2'), T('ka', 't2'), T('don', 't2'), Q('ka')],
      [DQ('don'), E('ka'), Q('don')],
      [T('don', 't1'), T('don', 't1'), T('don', 't1'), T('ka', 't2'), T('ka', 't2'), T('ka', 't2'), Q('don')],
      [Q('don'), R_Q(), R_Q()],
    ]),
    backing: buildArrangement({
      beatsPerMeasure: 3,
      style: 'ballad',
      chords: ['G', 'D', 'G', 'D', 'Em', 'C', 'G', 'D', 'C', 'D', 'G', 'D', 'Em', 'C', 'D', 'G'],
      melody: stage3Melody,
      starHarmony: stage3StarHarmony,
    }),
  },

  {
    id: 'stage-4',
    number: 4,
    title: '壓軸安可：6/8 重金屬狂想',
    theoryFocus: '6/8 拍（以八分音符為一拍，每小節 6 拍、兩大拍律動）',
    theoryTip: '6/8 拍要把 6 個八分音符分成「1-2-3｜4-5-6」兩組強弱律動，附點四分音符佔滿半小節（3 拍）！',
    timeSignature: [6, 8],
    bpm: 152, // 152 eighth-notes per min (~50.7 dotted-quarter pulses/min)
    totalMeasures: 16,
    notes: buildChart(6, 8, [
      // Intro (M0-M1): Iconic 6/8 gallop
      [E6('don'), E6('ka'), E6('ka'), E6('don'), E6('ka'), E6('ka')],
      [Q6('don'), E6('ka'), DQ6('don')],
      // Verse (M2-M7): Mastering 1-2-3 | 4-5-6 compound feel
      [E6('don'), E6('ka'), E6('ka'), E6('don'), E6('ka'), E6('ka')],
      [Q6('don'), E6('ka'), Q6('don'), E6('ka')],
      [DQ6('don'), E6('ka'), E6('ka'), E6('ka')],
      [Q6('don'), E6('ka'), R_E6(), E6('don'), E6('ka')],
      [E6('don'), S6('ka'), S6('ka'), E6('ka'), Q6('don'), E6('ka')],
      [Q6('don'), E6('ka'), DQ6('ka')],
      // Pre-Chorus (M8-M9): Driving battle march build
      [E6('don'), E6('don'), E6('ka'), E6('don'), E6('don'), E6('ka')],
      [E6('don'), S6('ka'), S6('ka'), E6('ka'), E6('don'), S6('ka'), S6('ka'), E6('ka')],
      // Chorus (M10-M15): Epic 6/8 Celtic-Metal Anthem!
      [Q6('don'), E6('ka'), E6('don'), E6('ka'), E6('ka')],
      [DQ6('don'), Q6('ka'), E6('don')],
      [E6('don'), E6('ka'), E6('ka'), R_E6(), E6('don'), E6('ka')],
      [E6('don'), Q6('ka'), Q6('don'), E6('ka')],
      [E6('don'), S6('don'), S6('don'), E6('ka'), E6('don'), E6('ka'), E6('ka')],
      [DQ6('don'), DQ6('don')],
    ]),
    backing: buildArrangement({
      beatsPerMeasure: 6,
      style: 'celtic',
      chords: ['Cm', 'Bb', 'Cm', 'Bb', 'Ab', 'Gm', 'Cm', 'Bb', 'Ab', 'Bb', 'Cm', 'Ab', 'Eb', 'Bb', 'Bb', 'Cm'],
      melody: stage4Melody,
      starHarmony: stage4StarHarmony,
    }),
  },
];
