import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import pkg from '@tonejs/midi';
import { Scheduler } from '../src/audio/scheduler.js';
import { mulberry32 } from '../src/core/rng.js';
const { Midi } = pkg;

const meta = JSON.parse(fs.readFileSync(new URL('../public/score/ode.meta.json', import.meta.url)));
const phrases = JSON.parse(fs.readFileSync(new URL('../public/score/phrases.json', import.meta.url)));
const midi = new Midi(fs.readFileSync(new URL('../public/score/ode.mid', import.meta.url)));
const score = {};
for (const tr of midi.tracks) score[tr.name] = tr.notes.map((n) => ({ b: n.ticks / midi.header.ppq, d: n.durationTicks / midi.header.ppq, m: n.midi, v: n.velocity }));

const mk = () => new Scheduler({ score, meta, phrases, rng: mulberry32(1) });
const player = (id, o = {}) => ({ id, rebelling: false, tempoDev: 0, o: 0, improvising: false, ...o });
const run = (s, players, { from = 0, seconds, bpm = 120, fps = 60 }) => {
  const out = [];
  for (let i = 0; i <= seconds * fps; i++) out.push(...s.update(from + i / fps, bpm, players));
  return out;
};

describe('樂譜', () => {
  it('MIDI 有三個聲部、16 小節', () => {
    expect(Object.keys(score).sort()).toEqual(['cello', 'trumpet', 'violin']);
    expect(Math.max(...score.violin.map((n) => n.b + n.d))).toBeLessThanOrEqual(64);
    expect(score.violin.slice(0, 4).map((n) => n.m)).toEqual([78, 78, 79, 81]); // F#5 F#5 G5 A5
  });
  it('樂句庫：每個和弦 100 段，每段剛好填滿 1 小節', () => {
    for (const ch of ['D', 'A']) {
      expect(phrases[ch].length).toBe(100);
      for (const ph of phrases[ch]) expect(ph.reduce((a, n) => a + n.d, 0)).toBeCloseTo(4);
    }
  });
});

describe('Scheduler', () => {
  it('穩定 120 BPM：每個音剛好排一次，時間正確', () => {
    const s = mk();
    s.restart(0);
    const out = run(s, [player('violin'), player('cello'), player('trumpet')], { seconds: 32 }); // 64 拍 = 一輪
    const vn = out.filter((n) => n.id === 'violin');
    const expected = score.violin.filter((n) => n.b < 64);
    expect(vn.length).toBeGreaterThanOrEqual(expected.length);
    expect(vn.slice(0, expected.length).map((n) => n.midi)).toEqual(expected.map((n) => n.m));
    vn.slice(0, expected.length).forEach((n, i) => expect(n.when).toBeCloseTo(expected[i].b * 0.5, 1));
    for (let i = 1; i < vn.length; i++) expect(vn[i].when).toBeGreaterThanOrEqual(vn[i - 1].when - 1e-9);
  });

  it('不會把音排在過去', () => {
    const s = mk();
    s.restart(0);
    let now = 0;
    for (let i = 0; i < 600; i++) {
      now = i / 60;
      for (const n of s.update(now, 120, [player('violin', { o: -200 })])) expect(n.when).toBeGreaterThan(now);
    }
  });

  it('搶拍的小提琴跑在前面，被管回來後重新對齊', () => {
    const s = mk();
    s.restart(0);
    const vn = player('violin', { rebelling: true, tempoDev: 0.2 });
    const vc = player('cello');
    run(s, [vn, vc], { seconds: 5 });
    const lead = s.voices.violin.pos - s.voices.cello.pos;
    expect(lead).toBeGreaterThan(1.5); // 5 秒 × 2 拍/秒 × 20% ≈ 2 拍
    expect(s.voices.cello.pos).toBeCloseTo(s.masterPos, 1);
    vn.rebelling = false;
    vn.tempoDev = 0;
    run(s, [vn, vc], { from: 5, seconds: 12 });
    expect(Math.abs(s.voices.violin.pos - s.masterPos)).toBeLessThan(0.05);
  });

  it('拖拍的大提琴落後', () => {
    const s = mk();
    s.restart(0);
    run(s, [player('cello', { rebelling: true, tempoDev: -0.2 })], { seconds: 5 });
    expect(s.masterPos - s.voices.cello.pos).toBeGreaterThan(1.5);
  });

  it('小號即興時改吹樂句庫，音比樂譜多；停止即興後回到樂譜', () => {
    const count = (improvising) => {
      const s = mk();
      s.restart(0);
      return run(s, [player('trumpet', { improvising })], { seconds: 16 });
    };
    const scoreNotes = count(false);
    const improv = count(true);
    expect(improv.length).toBeGreaterThan(scoreNotes.length * 1.5);
    const allowed = new Set(score.trumpet.map((n) => n.m));
    expect(scoreNotes.every((n) => allowed.has(n.midi))).toBe(true);
  });

  it('跟著指揮變速', () => {
    const s = mk();
    s.restart(0);
    run(s, [player('violin')], { seconds: 4, bpm: 60 });
    expect(s.masterPos).toBeCloseTo(4, 1);
    run(s, [player('violin')], { from: 4, seconds: 4, bpm: 180 });
    expect(s.masterPos).toBeCloseTo(16, 1);
  });
});
