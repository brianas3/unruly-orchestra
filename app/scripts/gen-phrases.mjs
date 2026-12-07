// 小號即興樂句庫：2 階 Markov 鏈離線預生成（大綱 4.3 的備案方案）。
// 訓練語料：公有領域旋律（自行以音級＋時值編碼）。
// 輸出 public/score/phrases.json：每個和弦 100 段四拍母句，短拍號由排程器裁至小節末。
// 先生成原有 D／A／G，再映射新和弦，保留舊曲的亂數序列。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HARMONY } from './library-arrangements.mjs';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/score/phrases.json');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261112);

// 語料：音級（0 = 主音，7 = 高八度主音，可為負）：時值（拍）
const corpus = [
  // 歡樂頌
  '2:1 2:1 3:1 4:1 4:1 3:1 2:1 1:1 0:1 0:1 1:1 2:1 2:1.5 1:.5 1:2 1:1 1:1 2:1 0:1 1:1 2:.5 3:.5 2:1 0:1 1:1 2:.5 3:.5 2:1 1:1 0:1 1:1 -3:2',
  // 小星星
  '0:1 0:1 4:1 4:1 5:1 5:1 4:2 3:1 3:1 2:1 2:1 1:1 1:1 0:2 4:1 4:1 3:1 3:1 2:1 2:1 1:2',
  // 兩隻老虎（Frère Jacques）
  '0:1 1:1 2:1 0:1 0:1 1:1 2:1 0:1 2:1 3:1 4:2 2:1 3:1 4:2 4:.5 5:.5 4:.5 3:.5 2:1 0:1 4:.5 5:.5 4:.5 3:.5 2:1 0:1 0:1 -3:1 0:2',
  // Yankee Doodle
  '0:.5 0:.5 1:.5 2:.5 0:.5 2:.5 1:1 0:.5 0:.5 1:.5 2:.5 0:1 -1:1 0:.5 0:.5 1:.5 2:.5 3:.5 2:.5 1:.5 0:.5 -1:.5 -3:.5 -2:.5 -1:.5 0:1 0:1',
  // Camptown Races
  '4:.5 4:.5 2:.5 4:.5 5:.5 4:.5 2:1 2:.5 1:1.5 2:.5 1:1.5 4:.5 4:.5 2:.5 4:.5 5:.5 4:.5 2:1 1:1 2:.5 1:.5 0:2',
  // Oh! Susanna
  '0:.5 1:.5 2:1 4:1 4:1 5:1 4:1 2:1 0:1 1:1 2:1 2:1 1:1 0:1 1:2 0:.5 1:.5 2:1 4:1 4:1 5:1 4:1 2:1 0:1 1:1 2:1 2:1 1:1 1:1 0:2',
  // 號角式琶音（自寫，讓語料有小號風格的跳進與附點）
  '0:.5 2:.5 4:.5 7:.5 4:1 7:1 7:.5 4:.5 2:.5 0:.5 4:2 0:.5 0:.5 2:.5 4:.5 7:1.5 4:.5 7:1 4:.5 2:.5 0:2 4:.5 4:.5 7:.5 4:.5 9:1 7:1 4:.5 5:.5 6:.5 7:.5 8:1 7:1',
].map((s) => s.split(' ').map((t) => t.split(':').map(Number)));

// 2 階轉移表：state = 前兩個 token「音級移動量:時值」
const tok = ([deg, dur], prevDeg) => `${deg - prevDeg}:${dur}`;
const table = new Map();
const starts = [];
for (const mel of corpus) {
  const toks = mel.slice(1).map((n, i) => tok(n, mel[i][0]));
  for (let i = 0; i + 2 < toks.length; i++) {
    const key = toks[i] + '|' + toks[i + 1];
    if (!table.has(key)) table.set(key, []);
    table.get(key).push(toks[i + 2]);
    starts.push(key);
  }
}
const pick = (a) => a[Math.floor(rng() * a.length)];

const SCALE = [0, 2, 4, 5, 7, 9, 11]; // 大調
const TONIC = 62; // D4
const degToMidi = (d) => TONIC + 12 * Math.floor(d / 7) + SCALE[((d % 7) + 7) % 7];
const CHORD_TONES = { D: [0, 2, 4], A: [4, 6, 1], G: [3, 5, 0] }; // 以音級 mod 7 表示
const START_EXTRA = { D: [7, 9], A: [8, 11], G: [5, 10] }; // 起音多放幾個該和弦的音，提高抽中機率
const isChordTone = (deg, chord) => CHORD_TONES[chord].includes(((deg % 7) + 7) % 7);

function generate(chord) {
  // 起音：和弦音，在小號舒服的音域（A4–A5 一帶）
  let deg = pick([4, 7, 9, 11].filter((d) => isChordTone(d, chord)).concat(START_EXTRA[chord]));
  let key = pick(starts);
  const notes = [];
  let beat = 0;
  let first = true;
  while (beat < 4 - 1e-9) {
    let dur;
    if (first) {
      dur = pick([0.5, 0.5, 1]);
      first = false;
    } else {
      const next = table.has(key) ? pick(table.get(key)) : pick(starts).split('|')[0];
      const [move, d] = next.split(':').map(Number);
      deg += move;
      dur = d;
      key = key.split('|')[1] + '|' + next;
    }
    dur = Math.min(dur, 4 - beat, 1.5);
    notes.push({ b: beat, d: dur, deg });
    beat += dur;
  }
  return notes;
}

function accept(notes, chord) {
  if (notes.length < 4) return false; // 即興要比樂譜「花」
  const midis = notes.map((n) => degToMidi(n.deg));
  if (Math.min(...midis) < 64 || Math.max(...midis) > 86) return false; // E4–D6
  if (new Set(midis).size < 3) return false;
  // 強拍（第 1、3 拍）必須是和弦音
  return notes.every((n) => (n.b === 0 || n.b === 2 ? isChordTone(n.deg, chord) : true));
}

const lib = {};
for (const chord of ['D', 'A', 'G']) {
  const seen = new Set();
  lib[chord] = [];
  let tries = 0;
  while (lib[chord].length < 100 && tries++ < 400000) {
    const ph = generate(chord);
    if (!accept(ph, chord)) continue;
    const sig = ph.map((n) => `${n.deg}:${n.d}`).join(' ');
    if (seen.has(sig)) continue;
    seen.add(sig);
    lib[chord].push(ph.map((n) => ({ b: n.b, d: n.d, m: degToMidi(n.deg) })));
  }
  if (lib[chord].length < 100) throw new Error(`和弦 ${chord} 只生成 ${lib[chord].length} 段`);
}
// 保留舊三和弦及亂數順序；新增和聲沿用 Markov 節奏，音高吸附到該和弦。
const pitchClass = (name) => {
  const match = /^([A-G])([#b]?)/.exec(name);
  return ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0) + 12) % 12;
};
for (const [chord, tones] of Object.entries(HARMONY)) {
  if (lib[chord]) continue;
  const pcs = tones.map(pitchClass);
  const allowed = Array.from({ length: 23 }, (_, i) => i + 64).filter((m) => pcs.includes(m % 12));
  lib[chord] = lib.D.map((phrase) => phrase.map((n) => ({ ...n, m: allowed.reduce((a, b) => Math.abs(b - n.m) < Math.abs(a - n.m) ? b : a) })));
}
fs.writeFileSync(out, JSON.stringify(lib));
console.log(`phrases.json：${Object.keys(lib).join(' / ')}，每個和弦 100 段（4 拍母句）`);
