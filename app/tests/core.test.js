import { describe, it, expect } from 'vitest';
import { BeatDetector } from '../src/gesture/beat.js';
import { ZoneSelector } from '../src/gesture/zone.js';
import { KalmanTempo } from '../src/gesture/kalman.js';
import { Session, buildScript } from '../src/core/session.js';
import { Musician } from '../src/core/musician.js';
import { mulberry32 } from '../src/core/rng.js';
import { PLAYERS, CFG } from '../src/config.js';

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
  const ev = s.activeEvent;
  if (ev && s.t - ev.onsetT >= reaction) return { beating: true, zone: s.player(ev.player).zone, raised: true };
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

  it('A／B 條件：事件時間點相同，只有 B 沒有泡泡', () => {
    const a = runSession({ seed: 42, condition: 'A' }, perfect());
    const b = runSession({ seed: 42, condition: 'B' }, perfect());
    const starts = (s) => s.events.filter((e) => e.event === 'rebel_start').map((e) => [e.t_ms, e.player, e.value]);
    expect(starts(a)).toEqual(starts(b));
    const bubblesB = [];
    runSession({ seed: 42, condition: 'B' }, (s, t) => {
      if (s.bubble && !s.bubble.good) bubblesB.push(s.bubble);
      return perfect()(s, t);
    });
    expect(bubblesB.length).toBe(0);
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
    const s = runSession({ seed: 42, pid: 'P01' }, perfect());
    expect(Object.keys(s.summary)).toEqual(
      'session_id,participant_id,condition,order_index,difficulty,seed,started_at,duration_s,n_events,n_tamed_5s,control_rate,mean_rt_s,rt_violin,rt_cello,rt_trumpet,outcome_violin,outcome_cello,outcome_trumpet,mis_select_rate,mean_confidence,mean_fps,beat_cv,assist_used,input_mode,title,score,max_combo,tutorial_mode,tutorial_s,practice_outcome,feedback_level,score_shown,build_version,song'.split(','),
    );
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
  it('A／B 的 fx 只差 announce，分數相同（新回饋不讀 condition）', () => {
    const fxOf = (condition) => {
      const out = [];
      const s = runSession({ seed: 42, condition, tutorial: 'full' }, (s, t) => {
        for (const fx of s.fx.splice(0)) if (fx.type !== 'beat') out.push(fx.type + ':' + (fx.player || ''));
        return fullBot(s, t);
      });
      return { out, score: s.result.score };
    };
    const a = fxOf('A');
    const b = fxOf('B');
    expect(a.out.filter((x) => !x.startsWith('announce'))).toEqual(b.out);
    expect(b.out.some((x) => x.startsWith('announce'))).toBe(false);
    expect(a.score).toBe(b.score);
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
    expect(back).toEqual({ ...c, score: 12346 });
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
    expect(judge(p, 20000)).toBe('win');
    expect(judge(p, 12346)).toBe('tie');
    expect(judge(p, 100)).toBe('lose');
  });
});
