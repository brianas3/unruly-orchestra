// v1.2：多曲目、只玩教學、進度、暫停、排行榜分曲
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import pkg from '@tonejs/midi';
import { Scheduler } from '../src/audio/scheduler.js';
import { Session, buildScript } from '../src/core/session.js';
import { SONGS, SONG_GROUPS, DEFAULT_SONG, songById } from '../src/core/songs.js';
import { Leaderboard, BOARD_KEY, songOf } from '../src/core/leaderboard.js';
import { mulberry32 } from '../src/core/rng.js';
import { CFG, PLAYERS } from '../src/config.js';
const { Midi } = pkg;

const phrases = JSON.parse(fs.readFileSync(new URL('../public/score/phrases.json', import.meta.url)));
const load = (id) => {
  const meta = JSON.parse(fs.readFileSync(new URL(`../public/score/${id}.meta.json`, import.meta.url)));
  const midi = new Midi(fs.readFileSync(new URL(`../public/score/${id}.mid`, import.meta.url)));
  const score = {};
  for (const tr of midi.tracks) score[tr.name] = tr.notes.map((n) => ({ b: n.ticks / midi.header.ppq, d: n.durationTicks / midi.header.ppq, m: n.midi, v: n.velocity }));
  return { meta, score, midi };
};
const player = (id, o = {}) => ({ id, rebelling: false, tempoDev: 0, o: 0, improvising: false, ...o });
const trio = () => [player('violin'), player('trumpet'), player('cello')];
const mem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};

describe('曲目', () => {
  it('清單：十二首、每組四首、id 不重複、預設與舊資料相容', () => {
    expect(SONGS.length).toBe(12);
    expect(new Set(SONGS.map((s) => s.id)).size).toBe(12);
    expect(SONG_GROUPS.map((g) => [g.label, SONGS.filter((s) => s.level === g.level).length])).toEqual([['入門', 4], ['中等', 4], ['進階', 4]]);
    expect(DEFAULT_SONG).toBe('ode');
    expect(songById('ode').bpm).toBe(CFG.scoreBpm);
    expect(songById('nope').id).toBe('ode');
    expect(songById(undefined).id).toBe('ode');
    for (const s of SONGS) {
      expect([1, 2, 3]).toContain(s.level);
      for (const k of ['title', 'titleEn', 'composer', 'blurb']) expect(s[k].length).toBeGreaterThan(0);
    }
    expect(new Set(SONGS.map((s) => s.bpm)).size).toBeGreaterThanOrEqual(9);
    expect(SONGS.some((s) => /Paradiso|天堂/i.test(s.title + s.titleEn))).toBe(false);
  });

  for (const sg of SONGS) {
    it(`${sg.id}：三聲部等長、小節數與 meta／songs.js 一致、和弦都有樂句庫`, () => {
      const { meta, score, midi } = load(sg.id);
      expect(Object.keys(score).sort()).toEqual(['cello', 'trumpet', 'violin']);
      expect([meta.bpm, meta.bars, meta.beatsPerBar]).toEqual([sg.bpm, sg.bars, sg.beatsPerBar]);
      expect(Math.round(midi.header.tempos[0].bpm)).toBe(sg.bpm);
      expect(midi.header.timeSignatures[0].timeSignature).toEqual([sg.beatsPerBar, 4]);
      const total = meta.bars * meta.beatsPerBar;
      for (const id of ['violin', 'trumpet', 'cello']) {
        const notes = score[id];
        // 記譜時每個音只響 92%：還原成記譜時值後，最後一個音剛好結束在最後一小節的小節線上
        const end = Math.max(...notes.map((n) => n.b + n.d / 0.92));
        expect(end).toBeCloseTo(total, 1);
        // 每一小節都有音，而且音不會跨小節線
        for (let bar = 0; bar < meta.bars; bar++) {
          const b0 = bar * meta.beatsPerBar;
          const inBar = notes.filter((n) => n.b >= b0 - 1e-6 && n.b < b0 + meta.beatsPerBar - 1e-6);
          expect(inBar.length).toBeGreaterThan(0);
          // 允許弱起與休止；每個音都必須落在自己的小節內。
          expect(inBar.reduce((a, n) => a + n.d / 0.92, 0)).toBeLessThanOrEqual(meta.beatsPerBar + 0.02);
          for (const n of inBar) {
            expect(n.d).toBeGreaterThan(0);
            expect(n.b + n.d / 0.92).toBeLessThanOrEqual(b0 + meta.beatsPerBar + 0.01);
          }
        }
      }
      expect(meta.chords.length).toBe(meta.bars);
      for (const ch of meta.chords) expect(phrases[ch].length).toBe(100);
      for (const id of ['violin', 'trumpet', 'cello']) expect(meta.tutorialChord[id].length).toBeGreaterThan(0);
    });
  }

  it('旋律開頭（防止改譜時改錯音）', () => {
    const head = (id, n) => load(id).score.violin.slice(0, n).map((x) => x.m);
    expect(head('ode', 4)).toEqual([78, 78, 79, 81]);
    expect(head('twinkle', 14)).toEqual([74, 74, 81, 81, 83, 83, 81, 79, 79, 78, 78, 76, 76, 74]); // D D A A B B A | G G F# F# E E D
    expect(head('jingle', 11)).toEqual([78, 78, 78, 78, 78, 78, 78, 81, 74, 76, 78]); // F# F# F# | F# F# F# | F# A D E | F#
    // 全部在 D 大調音階內（歡樂頌小號有一個經過音 G#）
    const scale = new Set([2, 4, 6, 7, 9, 11, 1]);
    for (const id of ['twinkle', 'jingle']) for (const tr of Object.values(load(id).score)) expect(tr.every((n) => scale.has(n.m % 12))).toBe(true);
  });

  it('樂句庫新增 G 和弦：100 段、每段填滿 1 小節、強拍是和弦音', () => {
    expect(phrases.G.length).toBe(100);
    for (const ph of phrases.G) {
      expect(ph.reduce((a, n) => a + n.d, 0)).toBeCloseTo(4);
      for (const n of ph) if (n.b === 0 || n.b === 2) expect([7, 11, 2]).toContain(n.m % 12); // G B D
    }
  });

  it('新增曲目的主題音高與移調一致', () => {
    const head = (id, n) => load(id).score.violin.slice(0, n).map((x) => x.m);
    expect(head('canon', 8)).toEqual([78, 76, 74, 73, 71, 69, 71, 73]);
    expect(head('minuet', 6)).toEqual([81, 74, 76, 78, 79, 81]);
    expect(head('turkish', 4)).toEqual([71, 69, 68, 69]);
    expect(head('minute', 6)).toEqual([69, 68, 69, 73, 71, 68]);
    expect(head('thais', 7)).toEqual([78, 74, 69, 74, 83, 85, 86]);
    expect(head('elise', 7)).toEqual([76, 75, 76, 75, 76, 71, 74]);
    expect(head('spring', 5)).toEqual([74, 78, 78, 78, 76]);
  });
});

describe('Scheduler × 各曲目', () => {
  const run = (s, players, { from = 0, seconds, bpm, fps = 60 }) => {
    const out = [];
    for (let i = 0; i <= seconds * fps; i++) out.push(...s.update(from + i / fps, bpm, players));
    return out;
  };

  it('二／三／四拍的即興母句都不會超出小節；所有和弦均有有效音符', () => {
    for (const sg of SONGS) {
      const { meta, score } = load(sg.id);
      const s = new Scheduler({ score, meta, phrases, rng: mulberry32(5) });
      const p = player('trumpet', { improvising: true });
      for (let bar = 0; bar < meta.bars * 3; bar++) {
        const notes = s._bar(p, s.voices.trumpet, bar);
        expect(notes.length).toBeGreaterThan(0);
        for (const n of notes) {
          expect(n.b).toBeGreaterThanOrEqual(0);
          expect(n.b).toBeLessThan(meta.beatsPerBar);
          expect(n.b + n.d).toBeLessThanOrEqual(meta.beatsPerBar);
          expect(n.d).toBeGreaterThan(0);
        }
      }
    }
  });

  it('十二首皆支援五種樂手，薩克斯風與鋼琴依正確聲部移調', () => {
    for (const sg of SONGS) {
      const { meta, score } = load(sg.id);
      for (const def of PLAYERS) {
        const s = new Scheduler({ score, meta, phrases, rng: mulberry32(9) });
        s.restart(0);
        const out = run(s, [player(def.id, { part: def.part, transpose: def.transpose })], { seconds: 8, bpm: meta.bpm });
        const expected = score[def.part].slice(0, out.length).map((n) => n.m + (def.transpose || 0));
        expect(out.length).toBeGreaterThan(0);
        expect(out.map((n) => n.midi)).toEqual(expected);
        expect(out.every((n) => n.midi >= 21 && n.midi <= 108 && Number.isFinite(n.when) && n.dur > 0)).toBe(true);
      }
    }
  });

  for (const sg of SONGS) {
    it(`${sg.id}：照該曲速度播一輪，三聲部每個音剛好排一次、時間正確`, () => {
      const { meta, score } = load(sg.id);
      const s = new Scheduler({ score, meta, phrases, rng: mulberry32(1) });
      s.restart(0);
      const beats = meta.bars * meta.beatsPerBar;
      const spb = 60 / meta.bpm;
      // 排程器有前瞻與每幀的相位修正；停在循環點前，避免預先排入下一輪首音。
      const out = run(s, trio(), { seconds: beats * spb - CFG.lookAhead - 0.05, bpm: meta.bpm });
      for (const id of ['violin', 'trumpet', 'cello']) {
        const got = out.filter((n) => n.id === id);
        expect(got.map((n) => n.midi)).toEqual(score[id].map((n) => n.m));
        got.forEach((n, i) => expect(n.when).toBeCloseTo(score[id][i].b * spb, 1));
      }
      expect(s.masterPos).toBeCloseTo(beats, 0);
    });
  }

  it('播完會循環回第一小節', () => {
    const { meta, score } = load('twinkle');
    const s = new Scheduler({ score, meta, phrases, rng: mulberry32(1) });
    s.restart(0);
    const out = run(s, [player('violin')], { seconds: 36, bpm: 88 }).map((n) => n.midi); // 48 拍 ≈ 32.7 秒
    expect(out.slice(score.violin.length, score.violin.length + 4)).toEqual([74, 74, 81, 81]);
  });

  it('小號即興：每首曲子的每個和弦都抽得到樂句', () => {
    for (const sg of SONGS) {
      const { meta, score } = load(sg.id);
      const s = new Scheduler({ score, meta, phrases, rng: mulberry32(3) });
      s.restart(0);
      const out = run(s, [player('trumpet', { rebelling: true, improvising: true })], { seconds: 20, bpm: meta.bpm });
      expect(out.length).toBeGreaterThan(score.trumpet.length * (20 / ((meta.bars * meta.beatsPerBar * 60) / meta.bpm)) * 1.3);
      expect(out.every((n) => Number.isFinite(n.midi) && n.midi >= 64 && n.midi <= 86)).toBe(true);
    }
  });

  it('暫停／繼續：暫停期間不排音，繼續後拍位不跳、不會一次補排一堆音', () => {
    const { meta, score } = load('jingle');
    const mk = () => {
      const s = new Scheduler({ score, meta, phrases, rng: mulberry32(1) });
      s.restart(0);
      return s;
    };
    const ref = run(mk(), trio(), { seconds: 12, bpm: 126 });

    const s = mk();
    const a = run(s, trio(), { seconds: 4, bpm: 126 });
    const pos = s.masterPos;
    const vpos = s.voices.violin.pos;
    s.pause();
    const during = run(s, trio(), { from: 4, seconds: 30, bpm: 126 });
    expect(during.length).toBe(0);
    expect(s.masterPos).toBe(pos);
    s.resume(34);
    const first = s.update(34, 126, trio());
    expect(first.length).toBe(0); // 繼續的那一幀 dt = 0
    expect(s.masterPos).toBe(pos);
    expect(s.voices.violin.pos).toBe(vpos);
    const frames = [];
    for (let i = 1; i <= 8 * 60; i++) frames.push(s.update(34 + i / 60, 126, trio()));
    expect(Math.max(...frames.map((f) => f.length))).toBeLessThanOrEqual(3); // 每幀最多三聲部各一個音
    // 與沒暫停時比：同樣的音、同樣的順序，時間只是往後平移 30 秒
    const all = a.concat(frames.flat());
    expect(all.map((n) => `${n.id}:${n.midi}`)).toEqual(ref.slice(0, all.length).map((n) => `${n.id}:${n.midi}`));
    expect(all.length).toBeGreaterThan(ref.length - 4);
    all.forEach((n, i) => expect(n.when - (i < a.length ? 0 : 30)).toBeCloseTo(ref[i].when, 1));
    for (const n of frames.flat()) expect(n.when).toBeGreaterThan(34);
  });

  it('沒呼叫 resume 就直接 update（舊行為）：dt 夾在 0.2 秒，不會爆量', () => {
    const { meta, score } = load('ode');
    const s = new Scheduler({ score, meta, phrases, rng: mulberry32(1) });
    s.restart(0);
    run(s, trio(), { seconds: 2, bpm: 108 });
    expect(s.update(60, 108, trio()).length).toBeLessThanOrEqual(6);
  });
});

// ---- 模擬指揮（與 core.test.js 相同的寫法）----
const FPS = 30;
function runSession(opts, bot, maxT = 120, each = () => {}) {
  const s = new Session(opts);
  let lastBeat = -1;
  for (let t = 0; t < maxT; t += 1 / FPS) {
    const want = bot(s, t);
    const beat = want.beating && t - lastBeat >= 0.5;
    if (beat) lastBeat = t;
    s.update(t, { present: true, confidence: 0.9, fps: 30, bpm: 120, amp: 1, steady: want.beating, raised: false, zone: 1, ...want, beat });
    each(s, t);
    if (['result', 'aborted', 'done'].includes(s.phase)) break;
  }
  return s;
}
const perfect = (s) => {
  if (s.phase === 'tutorial1') return { beating: true, zone: 1 };
  if (s.phase === 'tutorial2') return { beating: true, zone: s.tutTarget };
  if (s.phase === 'tutorial3') return { beating: true, zone: 0 };
  const ev = s.activeEvent;
  if (ev && s.t - ev.onsetT >= 0.8) return { beating: true, zone: s.player(ev.player).zone, raised: true };
  return { beating: true, zone: s.focus < 0 ? 1 : s.focus };
};
const strip = (s) => s.events.map((e) => [e.t_ms, e.event, e.player, e.value, e.extra]);

describe('Session × 曲目', () => {
  it('預設就是歡樂頌：cfg 原封不動，和明確指定 ode 的結果逐筆相同', () => {
    const a = runSession({ seed: 42 }, perfect);
    const b = runSession({ seed: 42, song: 'ode' }, perfect);
    expect(a.song).toBe('ode');
    expect(a.cfg).toBe(CFG);
    expect(a.bpm).toBe(b.bpm);
    expect(strip(a)).toEqual(strip(b));
    expect(a.result.score).toBe(b.result.score);
    expect({ ...a.summary, session_id: '', started_at: '' }).toEqual({ ...b.summary, session_id: '', started_at: '' });
  });

  it('換曲只換目標速度：叛亂腳本、事件、分數都不變', () => {
    const ode = runSession({ seed: 42 }, perfect);
    for (const sg of SONGS) {
      const s = runSession({ seed: 42, song: sg.id }, perfect);
      expect(s.song).toBe(sg.id);
      expect(s.cfg.scoreBpm).toBe(sg.bpm);
      expect(CFG.scoreBpm).toBe(108); // 全域設定沒被改到
      expect(s.script.map((e) => [e.player, e.t0, e.devMax, e.kJitter])).toEqual(buildScript({ seed: 42 }).map((e) => [e.player, e.t0, e.devMax, e.kJitter]));
      expect(strip(s)).toEqual(strip(ode));
      expect(s.result.score).toBe(ode.result.score);
      expect(s.summary.song).toBe(sg.id);
    }
    expect(new Session({ song: 'jingle' }).bpm).toBe(126); // 還沒人揮拍時從該曲速度起跳
    expect(new Session({ song: 'nope' }).song).toBe('ode');
  });

  it('輔助模式的速度回到該曲的目標速度', () => {
    const s = new Session({ seed: 1, song: 'twinkle' });
    let t = 0;
    for (; t < 1; t += 1 / 30) s.update(t, { present: true, beating: true, bpm: 150, zone: 1 });
    expect(s.bpm).toBeGreaterThan(140);
    for (; t < 8; t += 1 / 30) s.update(t, { present: false });
    expect(s.assist).toBe(true);
    expect(s.bpm).toBeCloseTo(88, 0);
  });

  it('summary 的 song 記下這場的曲目，後面只接陣容', () => {
    const s = runSession({ seed: 42, song: 'jingle' }, perfect);
    const keys = Object.keys(s.summary);
    expect(keys.slice(-2)).toEqual(['song', 'lineup']);
    expect(s.summary.lineup).toBe('violin-trumpet-cello');
    expect(s.summary.song).toBe('jingle');
    expect(runSession({ seed: 42 }, perfect).summary.song).toBe('ode');
  });
});

describe('只玩教學（tutorialOnly）', () => {
  it('完整教學：做完練習就結束，發 tutorial_exit，沒有 result／summary', () => {
    const fx = [];
    const phases = [];
    const s = runSession({ seed: 42, tutorial: 'full', tutorialOnly: true }, (s) => {
      if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
      fx.push(...s.fx.splice(0));
      return perfect(s);
    });
    fx.push(...s.fx.splice(0));
    expect(phases).toEqual(['tutorial1', 'tutorial2', 'tutorial3']);
    expect(s.phase).toBe('done');
    expect(s.playing).toBe(false);
    expect(fx[fx.length - 1]).toEqual({ type: 'tutorial_exit', outcome: 'tamed' });
    expect(fx.filter((f) => f.type === 'tutorial_exit').length).toBe(1);
    expect(fx.some((f) => f.type === 'result')).toBe(false);
    expect(s.result).toBe(null);
    expect(s.summary).toBeUndefined();
    expect(s.playT0).toBe(null);
    expect(s.progress).toBe(0);
    expect(s.score).toBe(0);
    const names = s.events.map((e) => e.event);
    expect(names[names.length - 1]).toBe('tutorial_only_end');
    expect(s.events[s.events.length - 1].extra).toBe('tamed');
    for (const bad of ['tutorial_done', 'rebel_start', 'tamed', 'rebel_end', 'session_end', 'finale']) expect(names).not.toContain(bad);
    expect(s.t).toBeLessThan(20);
    // 結束後再 update 不會有任何事發生（不會進輔助模式、不會 abort）
    const n = s.events.length;
    for (let t = s.t; t < s.t + 15; t += 1 / 30) s.update(t, { present: false });
    expect(s.phase).toBe('done');
    expect(s.events.length).toBe(n);
    expect(s.fx.length).toBe(0);
  });

  it('完全不動：逾時後一樣結束，outcome = timeout', () => {
    const s = new Session({ seed: 1, tutorial: 'full', tutorialOnly: true });
    for (let t = 0; t < 70 && s.phase !== 'done'; t += 1 / 30) s.update(t, { present: true, zone: 1, confidence: 1 });
    expect(s.phase).toBe('done');
    expect(s.fx.find((f) => f.type === 'tutorial_exit').outcome).toBe('timeout');
    expect(s.summary).toBeUndefined();
  });

  it('精簡教學（沒有練習）：outcome = done', () => {
    const s = runSession({ seed: 42, tutorialOnly: true }, perfect);
    expect(s.phase).toBe('done');
    expect(s.fx.find((f) => f.type === 'tutorial_exit').outcome).toBe('done');
    expect(s.playing).toBe(false);
  });

  it('預設（tutorialOnly = false）不受影響：照常進正式演奏', () => {
    const s = runSession({ seed: 42, tutorial: 'full' }, perfect);
    expect(s.phase).toBe('result');
    expect(s.events.some((e) => e.event === 'tutorial_only_end')).toBe(false);
  });
});

describe('progress', () => {
  for (const tutorial of ['short', 'full']) {
    it(`${tutorial}：教學期間 0，之後單調遞增到 1`, () => {
      const seen = [];
      const s = runSession({ seed: 42, tutorial }, perfect, 120, (s) => seen.push([s.phase, s.progress]));
      expect(s.phase).toBe('result');
      for (const [ph, p] of seen) if (ph.startsWith('tutorial')) expect(p).toBe(0);
      for (let i = 1; i < seen.length; i++) expect(seen[i][1]).toBeGreaterThanOrEqual(seen[i - 1][1]);
      expect(seen.every(([, p]) => p >= 0 && p <= 1)).toBe(true);
      expect(seen[seen.length - 1][1]).toBe(1);
      expect(s.progress).toBe(1);
      const at = (ph) => seen.find(([p]) => p === ph)[1];
      expect(at('play')).toBeLessThan(0.02);
      expect(at('finale')).toBeCloseTo(41 / 45, 2); // 暖身 5 ＋ 3 起 × 12 ＝ 41 秒，終曲 4 秒
    });
  }
});

describe('Leaderboard × 曲目', () => {
  const at = (day = 13) => () => new Date(2026, 10, day, 10);
  it('各曲分開排名；不給曲目就是全部', () => {
    const lb = new Leaderboard(mem(), at());
    lb.add({ score: 3000, song: 'ode' });
    lb.add({ score: 9000, song: 'jingle' });
    const r = lb.add({ score: 5000, song: 'ode' });
    const j = lb.add({ score: 100, song: 'jingle' });
    expect([r.rank, r.total]).toEqual([1, 2]);
    expect([j.rank, j.total]).toEqual([2, 2]);
    expect(lb.all().map((e) => e.score)).toEqual([9000, 5000, 3000, 100]);
    expect(lb.all('ode').map((e) => e.score)).toEqual([5000, 3000]);
    expect(lb.top(1, 'jingle').map((e) => e.score)).toEqual([9000]);
    expect(lb.top(5, 'twinkle')).toEqual([]);
    expect(lb.top(2).map((e) => e.score)).toEqual([9000, 5000]);
    expect(lb.best('ode').score).toBe(5000);
    expect(lb.best('jingle').score).toBe(9000);
    expect(lb.best('twinkle')).toBe(null);
    expect(lb.best().score).toBe(5000); // 預設曲
    expect(lb.all().map((e) => e.n).sort()).toEqual([1, 2, 3, 4]); // 流水號跨曲目不重複
    expect(j.entry.name).toMatch(/#04$/);
    expect(lb.all().map(songOf)).toEqual(['jingle', 'ode', 'ode', 'jingle']);
  });

  it('v1.1 的舊紀錄（沒有 song）算歡樂頌', () => {
    const st = mem();
    st.setItem(BOARD_KEY, JSON.stringify([{ n: 1, name: '淡定的豎琴 #01', score: 4000, rate: 1, title: '', mouse: false, day: '2026-11-13' }]));
    const lb = new Leaderboard(st, at());
    expect(lb.all('ode').length).toBe(1);
    expect(lb.all('jingle').length).toBe(0);
    expect(lb.best('ode').score).toBe(4000);
    const r = lb.add({ score: 5000 }); // 不給 song ＝ 預設曲
    expect([r.rank, r.total]).toEqual([1, 2]);
    expect(lb.add({ score: 1, song: 'twinkle' }).total).toBe(1);
    expect(r.entry.name).toMatch(/#02$/);
  });

  it('隱私性質不變：只多一個曲目 id，沒有 session_id／pid；換日清空', () => {
    const st = mem();
    let day = 13;
    const lb = new Leaderboard(st, () => new Date(2026, 10, day, 10));
    const { entry } = lb.add({ score: 100, song: 'jingle', session_id: 'S1', pid: 'P01', participant_id: 'P01' });
    expect(Object.keys(entry).sort()).toEqual(['day', 'mouse', 'n', 'name', 'rate', 'score', 'song', 'title']);
    expect(st.getItem(BOARD_KEY)).not.toMatch(/S1|P01/);
    day = 14;
    expect(lb.all('jingle').length).toBe(0);
    expect(lb.best('jingle')).toBe(null);
  });
});
