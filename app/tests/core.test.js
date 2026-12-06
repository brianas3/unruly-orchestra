import { describe, it, expect } from 'vitest';
import { BeatDetector } from '../src/gesture/beat.js';
import { ZoneSelector } from '../src/gesture/zone.js';
import { KalmanTempo } from '../src/gesture/kalman.js';
import { Session, buildScript } from '../src/core/session.js';
import { Musician } from '../src/core/musician.js';
import { mulberry32 } from '../src/core/rng.js';
import { PLAYERS, CFG, normLineup, lineupDefs, DEFAULT_LINEUP } from '../src/config.js';

const FPS = 30;

function wave(det, { hz, seconds, amp = 0.1, hand = 0.1, t0 = 0, jitter = () => 0 }) {
  const beats = [];
  for (let i = 0; i < seconds * FPS; i++) {
    const t = t0 + i / FPS;
    const y = 0.5 + amp * Math.sin(2 * Math.PI * hz * t) + jitter();
    if (det.update(t, y, hand)) beats.push(t);
  }
  return beats;
}

describe('BeatDetector', () => {
  it('2 Hz 正弦揮拍 ≈ 120 BPM 且判定為穩定', () => {
    const det = new BeatDetector();
    const beats = wave(det, { hz: 2, seconds: 5 });
    expect(beats.length).toBeGreaterThanOrEqual(8);
    expect(det.bpm).toBeGreaterThan(112);
    expect(det.bpm).toBeLessThan(128);
    expect(det.isSteady(5)).toBe(true);
  });

  it('小抖動不算拍', () => {
    const det = new BeatDetector();
    const beats = wave(det, { hz: 3, seconds: 4, amp: 0.008 });
    expect(beats.length).toBe(0);
  });

  it('不應期內不會重複觸發', () => {
    const det = new BeatDetector();
    const beats = wave(det, { hz: 8, seconds: 3, amp: 0.1 });
    for (let i = 1; i < beats.length; i++) expect(beats[i] - beats[i - 1]).toBeGreaterThanOrEqual(CFG.beatRefractory - 1e-6);
  });

  it('換速度後會跟上（連續一致的離群值被接受）', () => {
    const det = new BeatDetector();
    wave(det, { hz: 1.5, seconds: 5 });
    expect(det.bpm).toBeGreaterThan(82);
    expect(det.bpm).toBeLessThan(98);
    wave(det, { hz: 2.5, seconds: 5, t0: 5 });
    expect(det.bpm).toBeGreaterThan(135);
  });

  it('BPM 夾在 40–180', () => {
    const det = new BeatDetector();
    for (let i = 0; i < 8; i++) det.tap(i * 0.26);
    expect(det.bpm).toBeLessThanOrEqual(180);
  });

  it('亂揮不算穩定', () => {
    const det = new BeatDetector();
    let t = 0;
    for (const iv of [0.4, 0.75, 0.45, 0.8, 0.42, 0.7, 0.5]) det.tap((t += iv));
    expect(det.isSteady(t)).toBe(false);
  });
});

describe('ZoneSelector', () => {
  it('停留 300 ms 才確認', () => {
    const z = new ZoneSelector();
    expect(z.update(0, 0.1)).toBe(-1);
    expect(z.update(0.2, 0.1)).toBe(-1);
    expect(z.update(0.31, 0.1)).toBe(0);
  });
  it('邊界有遲滯，不會來回跳', () => {
    const z = new ZoneSelector();
    z.update(0, 0.2);
    z.update(0.4, 0.2);
    expect(z.zone).toBe(0);
    for (let i = 0; i < 20; i++) z.update(0.5 + i * 0.1, i % 2 ? 0.35 : 0.32); // 在 1/3 邊界附近抖
    expect(z.zone).toBe(0);
    z.update(3, 0.45);
    z.update(3.4, 0.45);
    expect(z.zone).toBe(1);
  });
  it('手消失時保留上一個選擇', () => {
    const z = new ZoneSelector();
    z.update(0, 0.9);
    z.update(0.4, 0.9);
    expect(z.update(0.5, 0, false)).toBe(2);
  });
});

describe('Musician', () => {
  const mk = (i = 0) => new Musician(PLAYERS[i], mulberry32(1));
  it('叛亂時叛逆值上升，被糾正時指數下降', () => {
    const m = mk();
    m.startRebellion({ devMax: 0.2, kJitter: 1 });
    for (let i = 0; i < 60; i++) m.update(1 / 30, i / 30, { correcting: false });
    const high = m.r;
    expect(high).toBeGreaterThan(0.8);
    expect(m.tempoDev).toBeGreaterThan(0.05); // 小提琴搶拍
    for (let i = 0; i < 90; i++) m.update(1 / 30, 2 + i / 30, { correcting: true });
    expect(m.r).toBeLessThan(high * 0.1);
  });
  it('大提琴拖拍且變小聲；OU 偏移趨向 μ·r', () => {
    const m = mk(2);
    m.startRebellion({ devMax: 0.2, kJitter: 1 });
    let sum = 0;
    for (let i = 0; i < 300; i++) {
      m.update(1 / 30, i / 30, { correcting: false });
      if (i >= 150) sum += m.o;
    }
    expect(m.tempoDev).toBeLessThan(-0.05);
    expect(m.gain).toBeLessThan(0.6);
    expect(sum / 150).toBeGreaterThan(40); // μ = +70 ms
  });
  it('服從度高 → 叛逆長得慢、回復得快', () => {
    const a = mk();
    const b = mk();
    a.learn(1);
    a.learn(1);
    b.learn(0);
    b.learn(0);
    expect(a.c).toBeGreaterThan(b.c);
    expect(a.growthRate(2)).toBeLessThan(b.growthRate(2));
    expect(a.decayRate(false)).toBeGreaterThan(b.decayRate(false));
  });
});

// ---- 模擬指揮跑完整場 ----
function runSession(opts, bot, maxT = 120) {
  const s = new Session(opts);
  const dt = 1 / FPS;
  let lastBeat = -1;
  for (let t = 0; t < maxT; t += dt) {
    const want = bot(s, t);
    const beat = want.beating && t - lastBeat >= 0.5;
    if (beat) lastBeat = t;
    s.update(t, { present: true, confidence: 0.9, fps: 30, bpm: 120, amp: 1, steady: want.beating, raised: false, zone: 1, ...want, beat });
    if (s.phase === 'result' || s.phase === 'aborted') break;
  }
  return s;
}

const perfect = (reaction = 0.8) => (s) => {
  if (s.phase === 'tutorial1') return { beating: true, zone: 1 };
  if (s.phase === 'tutorial2') return { beating: true, zone: 0 };
  const ev = s.activeEvent || (s.phase === 'tutorial3' && s.practice.endT === null ? s.practice : null);
  const onset = ev ? ev.onsetT : 0;
  if (ev && s.t - onset >= reaction) {
    const p = s.player(ev.player);
    if (p.tame === 'still') return { beating: false, steady: false, zone: p.zone }; // 音癡：手停住
    return { beating: true, zone: p.zone, raised: true, amp: p.tame === 'cue' ? 2 : 1 };
  }
  return { beating: true, zone: s.focus < 0 ? 1 : s.focus };
};

describe('Session', () => {
  it('腳本固定：同 seed 完全相同，時間點不受 seed 影響', () => {
    const a = buildScript({ seed: 42 });
    const b = buildScript({ seed: 42 });
    const c = buildScript({ seed: 7 });
    expect(a).toEqual(b);
    expect(a.map((e) => [e.player, e.t0])).toEqual(c.map((e) => [e.player, e.t0]));
    expect(a.map((e) => e.devMax)).not.toEqual(c.map((e) => e.devMax));
    expect(a.map((e) => e.t0)).toEqual([5, 17, 29]);
  });

  it('完美指揮：管控率 100%、鐵腕指揮家、全程約 60 秒內', () => {
    const s = runSession({ seed: 42 }, perfect());
    expect(s.phase).toBe('result');
    expect(s.result.controlRate).toBe(1);
    expect(s.result.title).toBe('iron');
    expect(s.t).toBeLessThan(60);
    expect(Number(s.summary.mean_rt_s)).toBeCloseTo(0.8, 1);
    expect(s.summary.assist_used).toBe(0);
  });

  it('只會揮拍、手一直放中間：小號被管回來，其餘被忽略', () => {
    const s = runSession({ seed: 42 }, (s) => ({ beating: true, zone: s.phase === 'tutorial2' ? 0 : 1 }));
    expect(s.summary.outcome_violin).toBe('ignored');
    expect(s.summary.outcome_cello).toBe('ignored');
    expect(s.summary.outcome_trumpet).toBe('tamed');
    expect(s.result.controlRate).toBeCloseTo(1 / 3);
    expect(s.result.title).toBe('rookie');
  });

  it('放任分支：管好弦樂、不管小號 → 慈父型指揮家', () => {
    const p = perfect();
    const s = runSession({ seed: 42 }, (s, t) => {
      const ev = s.activeEvent;
      if (ev && ev.player === 'trumpet') return { beating: true, zone: 0 };
      // 小號預告期間就先把手移開中間
      if (s.playTime > 27 && s.phase === 'play') return { beating: true, zone: 0 };
      return p(s, t);
    });
    expect(s.summary.outcome_trumpet).toBe('ignored');
    expect(s.result.title).toBe('kind');
  });

  it('反應太慢（6 秒才動）：算 late，不計入管控率', () => {
    const s = runSession({ seed: 42 }, perfect(6));
    expect(s.result.controlRate).toBe(0);
    expect(['late', 'timeout']).toContain(s.summary.outcome_violin);
    expect(s.result.title).toBe('ruled');
  });

  it('每起叛亂之前都先用意圖泡泡預告', () => {
    const bubbled = new Set();
    const s = runSession({ seed: 42 }, (s, t) => {
      if (s.bubble && !s.bubble.good) bubbled.add(s.bubble.player);
      return perfect()(s, t);
    });
    const announced = s.events.filter((e) => e.event === 'announce').map((e) => e.player);
    expect(announced).toEqual(s.script.map((e) => e.player));
    for (const p of announced) expect(bubbled.has(p)).toBe(true);
  });

  it('從互動中學習：被快速管好後服從度上升；被放任後下降', () => {
    const good = runSession({ seed: 42 }, perfect(0.3));
    const bad = runSession({ seed: 42 }, (s) => ({ beating: false, zone: s.phase === 'tutorial2' ? 0 : 1 }));
    expect(good.player('violin').c).toBeGreaterThan(0.5);
    expect(bad.player('violin').c).toBeLessThan(0.5);
  });

  it('沒有小號時第三起由小提琴再叛亂一次', () => {
    const s = runSession({ seed: 42, trumpet: false }, perfect());
    expect(s.script.map((e) => e.player)).toEqual(['cello', 'violin', 'cello']);
    expect(s.summary.outcome_trumpet).toBe('');
  });

  it('偵測失敗 3 秒進輔助模式、10 秒回待機', () => {
    const s = new Session({ seed: 1 });
    let t = 0;
    for (; t < 4; t += 1 / 30) s.update(t, { present: false });
    expect(s.assist).toBe(true);
    for (; t < 11; t += 1 / 30) s.update(t, { present: false });
    expect(s.phase).toBe('aborted');
  });

  it('summary 欄位齊全', () => {
    const s = runSession({ seed: 42 }, perfect());
    expect(Object.keys(s.summary)).toEqual(
      'session_id,difficulty,seed,started_at,duration_s,n_events,n_tamed_5s,control_rate,mean_rt_s,rt_violin,rt_trumpet,rt_cello,rt_sax,rt_piano,outcome_violin,outcome_trumpet,outcome_cello,outcome_sax,outcome_piano,mis_select_rate,mean_confidence,mean_fps,beat_cv,assist_used,input_mode,title,score,max_combo,tutorial_mode,tutorial_s,practice_outcome,feedback_level,score_shown,song,lineup'.split(','),
    );
  });
});

describe('選樂手（五選三）', () => {
  const evPlayers = (s) => s.events.filter((e) => e.event !== 'beat').map((e) => [e.t_ms, e.event, e.player, e.value]);

  it('陣容檢查：剛好三位、不重複、都認得，否則退回預設', () => {
    expect(normLineup(['sax', 'piano', 'cello'])).toEqual(['sax', 'piano', 'cello']);
    expect(normLineup('sax-violin-piano')).toEqual(['sax', 'violin', 'piano']);
    for (const bad of [null, [], ['violin', 'violin', 'cello'], ['violin', 'cello'], ['violin', 'cello', 'guitar'], ['violin', 'cello', 'sax', 'trumpet']]) expect(normLineup(bad)).toEqual(DEFAULT_LINEUP);
    expect(lineupDefs(['piano', 'violin', 'sax']).map((p) => [p.id, p.zone])).toEqual([['piano', 0], ['violin', 1], ['sax', 2]]);
  });

  it('預設陣容與不給陣容逐筆相同（舊紀錄、舊挑戰連結不受影響）', () => {
    const a = runSession({ seed: 42 }, perfect());
    const b = runSession({ seed: 42, lineup: ['violin', 'trumpet', 'cello'] }, perfect());
    expect(evPlayers(b)).toEqual(evPlayers(a));
    expect(b.result.score).toBe(a.result.score);
  });

  it('叛亂順序跟著位置走：右 → 左 → 中；位置就是點選的順序', () => {
    const s = new Session({ seed: 42, lineup: ['sax', 'piano', 'violin'] });
    expect(s.players.map((p) => [p.id, p.zone])).toEqual([['sax', 0], ['piano', 1], ['violin', 2]]);
    expect(s.script.map((e) => e.player)).toEqual(['violin', 'sax', 'piano']);
  });

  it('五位都能被完美指揮管好：每種陣容管控率 100%', () => {
    for (const lineup of [['sax', 'piano', 'cello'], ['piano', 'violin', 'sax'], ['cello', 'sax', 'trumpet']]) {
      const s = runSession({ seed: 42, lineup }, perfect());
      expect(s.result.controlRate, lineup.join('-')).toBe(1);
      expect(s.summary.lineup).toBe(lineup.join('-'));
    }
  });

  it('音癡：一直穩穩揮拍管不住，手停住不動才管得住', () => {
    const lineup = ['violin', 'trumpet', 'sax']; // 音癡在右邊，第一個發難
    const beatAtHim = runSession({ seed: 42, lineup }, (s, t) => {
      const ev = s.activeEvent;
      return ev ? { beating: true, zone: s.player(ev.player).zone } : perfect()(s, t);
    });
    expect(beatAtHim.summary.outcome_sax).toBe('timeout');
    const still = runSession({ seed: 42, lineup }, perfect());
    expect(still.summary.outcome_sax).toBe('tamed');
  });

  it('音癡走音時 sour 跟著叛逆值上升，不改速度', () => {
    const m = new Musician(PLAYERS.find((p) => p.id === 'sax'), mulberry32(1));
    m.startRebellion({ devMax: 0.2, kJitter: 1 });
    for (let i = 0; i < 60; i++) m.update(1 / 30, i / 30, { correcting: false });
    expect(m.sour).toBeGreaterThan(0.8);
    expect(m.tempoDev).toBe(0);
    expect(m.gain).toBe(1);
  });

  it('停下來的樂手：叛逆值過門檻就不出聲；小幅度揮拍叫不回來，揮大才行', () => {
    const m = new Musician(PLAYERS.find((p) => p.id === 'piano'), mulberry32(1));
    expect(m.gain).toBe(1);
    m.startRebellion({ devMax: 0.2, kJitter: 1 });
    expect(m.resting).toBe(true);
    expect(m.gain).toBe(0);
    const lineup = ['violin', 'cello', 'piano'];
    const small = runSession({ seed: 42, lineup }, (s, t) => {
      const ev = s.activeEvent;
      return ev ? { beating: true, amp: 1, zone: s.player(ev.player).zone } : perfect()(s, t);
    });
    expect(small.summary.outcome_piano).toBe('timeout');
    expect(runSession({ seed: 42, lineup }, perfect()).summary.outcome_piano).toBe('tamed');
  });

  it('教學練習由左邊的樂手示範；沒有小號就沒有慈父型稱號', () => {
    const s = runSession({ seed: 42, lineup: ['sax', 'cello', 'violin'], tutorial: 'full' }, perfect());
    expect(s.practice.player).toBe('sax');
    expect(s.practice.outcome).toBe('tamed');
    expect(s.result.controlRate).toBe(1);
  });
});

describe('KalmanTempo（個人化節奏模型）', () => {
  const feed = (sd, n = 40, period = 0.5, seed = 3) => {
    const k = new KalmanTempo();
    const rng = mulberry32(seed);
    for (let i = 0; i < n; i++) k.update(period + sd * (rng() + rng() + rng() - 1.5) * 2);
    return k;
  };
  it('收斂到真實拍距', () => {
    const k = feed(0.01);
    expect(k.bpm).toBeGreaterThan(115);
    expect(k.bpm).toBeLessThan(125);
  });
  it('抖動大的指揮估出較大的個人抖動', () => {
    const steady = feed(0.005).jitter;
    const shaky = feed(0.06).jitter;
    expect(steady).toBeLessThan(0.06);
    expect(shaky).toBeGreaterThan(steady * 2);
  });
  it('資料不足時不給估計', () => {
    expect(feed(0.01, 3).jitter).toBeNull();
  });
  it('BeatDetector 會餵資料給個人模型，換速度時重新起算', () => {
    const det = new BeatDetector();
    for (let i = 0; i < 10; i++) det.tap(i * 0.5);
    expect(det.kalman.bpm).toBeCloseTo(120, 0);
    for (let i = 1; i <= 6; i++) det.tap(4.5 + i * 0.3);
    expect(det.kalman.bpm).toBeGreaterThan(180);
  });
});

// ---- v1.1：完整教學、分數、排行榜 ----
import { Leaderboard, BOARD_KEY } from '../src/core/leaderboard.js';
import { encodeChallenge, parseChallenge, challengeUrl, sameSetup, judge } from '../src/core/challenge.js';

const fullBot = (s, t) => {
  if (s.phase === 'tutorial1') return { beating: true, zone: 1 };
  if (s.phase === 'tutorial2') return { beating: true, zone: s.tutTarget };
  if (s.phase === 'tutorial3') return { beating: true, zone: 0 };
  return perfect()(s, t);
};

describe('完整新手教學（tut=full）', () => {
  it('揮拍 4 下 → 點名右中左 → 練習 → 正式開始；正式段與 short 完全一致', () => {
    const phases = [];
    const hello = [];
    const s = runSession({ seed: 42, tutorial: 'full' }, (s, t) => {
      if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
      for (const fx of s.fx) if (fx.type === 'hello') hello.push(fx.player);
      s.fx.length = 0;
      return fullBot(s, t);
    });
    expect(phases).toEqual(['tutorial1', 'tutorial2', 'tutorial3', 'play', 'finale']);
    expect(hello).toEqual(['cello', 'trumpet', 'violin']);
    expect(s.summary.practice_outcome).toBe('tamed');
    expect(s.result.controlRate).toBe(1);
    // 練習不影響正式段：叛亂相對於 tutorial_done 的時間點、幅度與 short 相同
    const rel = (x) => {
      const t0 = x.events.find((e) => e.event === 'tutorial_done').t_ms;
      return x.events.filter((e) => e.event === 'rebel_start').map((e) => [Math.round((e.t_ms - t0) / 100), e.player, e.value]);
    };
    expect(rel(s)).toEqual(rel(runSession({ seed: 42 }, perfect())));
    // 練習不寫正式事件名
    const t0 = s.events.find((e) => e.event === 'tutorial_done').t_ms;
    expect(s.events.filter((e) => e.t_ms < t0 && ['rebel_start', 'tamed', 'rebel_end'].includes(e.event)).length).toBe(0);
    expect(Number(s.summary.tutorial_s)).toBeLessThan(20);
  });

  it('完全不動也會逾時前進，不會卡住', () => {
    const s = new Session({ seed: 1, tutorial: 'full' });
    let t = 0;
    for (; t < 70 && s.phase.startsWith('tutorial'); t += 1 / 30) s.update(t, { present: true, zone: 1, confidence: 1 });
    expect(s.phase).toBe('play');
    expect(s.practice.outcome).toBe('timeout');
    expect(s.players.every((p) => p.r === 0 && p.c === 0.5)).toBe(true);
  });
});

describe('分數', () => {
  it('完美指揮高於只揮拍不管人；教學期間不計分', () => {
    const good = runSession({ seed: 42 }, perfect());
    const lazy = runSession({ seed: 42 }, (s) => ({ beating: true, zone: s.phase === 'tutorial2' ? 0 : 1 }));
    expect(good.result.score).toBeGreaterThan(lazy.result.score + 1000);
    expect(good.summary.max_combo).toBeGreaterThan(16);
    const s = new Session({ seed: 1 });
    s.update(0.1, { present: true, beat: true, steady: true, beating: true, bpm: 120, zone: 1 });
    expect(s.score).toBe(0);
  });
  it('放著叛亂不管時不累積分數、連擊歸零；鏡頭漏一格不斷連擊', () => {
    const lazy = runSession({ seed: 42 }, (s) => ({ beating: true, zone: s.phase === 'tutorial2' ? 0 : 0 }));
    // 手一直在左邊：只管得到小提琴，其餘兩起（各 10 秒）不得分
    const good = runSession({ seed: 42 }, perfect());
    expect(lazy.result.score).toBeLessThan(good.result.score * 0.6);
    const s = new Session({ seed: 1 });
    let t = 0;
    const step = (inp) => s.update((t += 1 / 30), { present: true, steady: true, beating: true, bpm: 120, zone: 0, confidence: 1, ...inp });
    while (s.phase !== 'play') step({ beat: true });
    for (let i = 0; i < 5; i++) step({ beat: true });
    const c = s.combo;
    expect(c).toBeGreaterThanOrEqual(5);
    step({ present: false });
    expect(s.combo).toBe(c);
    for (let i = 0; i < 15; i++) step({ present: false });
    expect(s.combo).toBe(0);
  });
});

describe('Leaderboard', () => {
  const mem = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  };
  it('依分數排名、同分先到先贏、回傳名次', () => {
    const lb = new Leaderboard(mem(), () => new Date(2026, 10, 13, 10));
    lb.add({ score: 3000 });
    const r = lb.add({ score: 5000 });
    const tie = lb.add({ score: 5000 });
    expect(r.rank).toBe(1);
    expect(tie.rank).toBe(2);
    expect(tie.total).toBe(3);
    expect(lb.top(2).map((e) => e.score)).toEqual([5000, 5000]);
    expect(r.entry.name).toMatch(/#02$/);
  });
  it('rates()：今天各曲目的管控率都算，昨天的不算', () => {
    let day = 13;
    const lb = new Leaderboard(mem(), () => new Date(2026, 10, day, 10));
    lb.add({ score: 1, rate: 0.9 });
    day = 14;
    lb.add({ score: 1, rate: 0.33 });
    lb.add({ score: 1, rate: 1, song: 'jingle' });
    expect(lb.rates().sort()).toEqual([0.33, 1]);
  });
  it('今日榜只看當天，但紀錄跨日保留，history 看得到過去的分數', () => {
    const st = mem();
    let day = 13;
    const lb = new Leaderboard(st, () => new Date(2026, 10, day, 10));
    lb.add({ score: 9000 });
    day = 14;
    const r = lb.add({ score: 4000 });
    expect(lb.all().map((e) => e.score)).toEqual([4000]);
    expect(r.rank).toBe(1);
    expect(r.entry.n).toBe(1); // 流水號每天重新起算
    expect(lb.history().map((e) => e.score)).toEqual([9000, 4000]);
  });
  it('超過保留天數的紀錄會被丟掉', () => {
    const st = mem();
    let d = new Date(2026, 9, 1, 10);
    const lb = new Leaderboard(st, () => d);
    lb.add({ score: 7000 });
    d = new Date(2026, 10, 15, 10); // 45 天後
    lb.add({ score: 100 });
    expect(lb.history().map((e) => e.score)).toEqual([100]);
  });
  it('換日後今日榜清空；不含 session_id／pid；壞資料不會丟例外', () => {
    const st = mem();
    let day = 13;
    const lb = new Leaderboard(st, () => new Date(2026, 10, day, 10));
    const { entry } = lb.add({ score: 100 });
    expect(Object.keys(entry).sort()).toEqual(['day', 'mouse', 'n', 'name', 'rate', 'score', 'title']);
    day = 14;
    expect(lb.all().length).toBe(0);
    st.setItem(BOARD_KEY, '{oops');
    expect(lb.top().length).toBe(0);
  });
});

describe('好友挑戰', () => {
  const c = { song: 'ode', difficulty: 2, seed: 42, score: 12345.6, name: '暴走的小提琴 #03' };
  it('編碼後可還原，分數取整、代號含中文與 # 也沒問題', () => {
    const back = parseChallenge(encodeChallenge(c));
    expect(back).toEqual({ ...c, score: 12346, lineup: DEFAULT_LINEUP });
  });
  it('陣容編進第 6 段；舊的 5 段連結當作預設陣容；陣容不合法就整個不認', () => {
    const lineup = ['sax', 'violin', 'piano'];
    const enc = encodeChallenge({ ...c, lineup });
    expect(enc.endsWith('.sax-violin-piano')).toBe(true);
    expect(parseChallenge(enc).lineup).toEqual(lineup);
    expect(parseChallenge('ode.2.42.100.x').lineup).toEqual(DEFAULT_LINEUP);
    for (const bad of ['ode.2.42.100.x.sax-sax-cello', 'ode.2.42.100.x.sax-cello', 'ode.2.42.100.x.guitar-violin-cello', 'ode.2.42.100.x.']) expect(parseChallenge(bad)).toBeNull();
  });
  it('網址往返：產生 ?ch= 並可解析', () => {
    const url = challengeUrl('http://127.0.0.1:4173/?mode=x&pid=P01#top', c);
    const u = new URL(url);
    expect([...u.searchParams.keys()]).toEqual(['ch']);
    expect(parseChallenge(u.searchParams.get('ch')).score).toBe(12346);
  });
  it('壞資料一律回傳 null', () => {
    for (const bad of [null, '', 'ode.2.42.100', 'nope.2.42.100.x', 'ode.9.42.100.x', 'ode.2.-1.100.x', 'ode.2.42.1e9x.x', 'ode.2.42.100.%E0%A4%A']) expect(parseChallenge(bad)).toBeNull();
  });
  it('只在曲目／難度／種子都相同時才比較；勝負判定', () => {
    const p = parseChallenge(encodeChallenge(c));
    expect(sameSetup(p, { song: 'ode', difficulty: 2, seed: 42 })).toBe(true);
    expect(sameSetup(p, { song: 'twinkle', difficulty: 2, seed: 42 })).toBe(false);
    expect(sameSetup(null, { song: 'ode', difficulty: 2, seed: 42 })).toBe(false);
    expect(sameSetup(p, { song: 'ode', difficulty: 2, seed: 42, lineup: ['violin', 'trumpet', 'cello'] })).toBe(true);
    expect(sameSetup(p, { song: 'ode', difficulty: 2, seed: 42, lineup: ['cello', 'trumpet', 'violin'] })).toBe(false);
    expect(judge(p, 20000)).toBe('win');
    expect(judge(p, 12346)).toBe('tie');
    expect(judge(p, 100)).toBe('lose');
  });
});
