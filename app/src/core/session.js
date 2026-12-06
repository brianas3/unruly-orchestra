import { CFG, TITLES, LINES, PLAYERS, lineupDefs, normLineup } from '../config.js';
import { mulberry32, clamp } from './rng.js';
import { Musician } from './musician.js';
import { songById, DEFAULT_SONG } from './songs.js';

// 固定叛亂腳本：順序與時間點不隨機；seed 只決定偏離幅度與回復速率。
export function buildScript({ seed, trumpet = true, lineup, cfg = CFG }) {
  const rng = mulberry32(seed);
  const [left, mid, right] = normLineup(lineup);
  // 教學結束時手停在左邊，所以第一起由右邊的樂手發難、再換左邊、最後中間：
  // 每一起叛亂都需要指揮「移動手」才能管，避免手剛好停在原地就自動過關。
  // trumpet=0（除錯用）：中間是小號時，第三起改由右邊再叛亂一次。
  const order = trumpet || mid !== 'trumpet' ? [right, left, mid] : [right, left, right];
  return order.map((player, i) => ({
    index: i,
    player,
    t0: cfg.warmup + i * cfg.eventLen,
    devMax: 0.15 + 0.08 * rng(), // 15–23%
    kJitter: 0.85 + 0.3 * rng(),
  }));
}

// 一場 60 秒的遊戲。純邏輯：不碰 DOM、不碰音訊，方便用模擬指揮做單元測試。
export class Session {
  constructor({ seed = 42, difficulty = 2, trumpet = true, lineup, inputMode = 'camera', tutorial = 'short', feedback = 'rich', social = false, song = DEFAULT_SONG, tutorialOnly = false, cfg = CFG } = {}) {
    // 曲目只決定目標速度（與音訊引擎播哪份樂譜）；叛亂腳本的時間點、計分都不看曲目。
    // 預設曲的速度就是 CFG.scoreBpm，所以 cfg 原封不動；其他曲子用一份覆寫 scoreBpm 的副本。
    const sg = songById(song);
    this.song = sg.id;
    cfg = cfg.scoreBpm === sg.bpm ? cfg : { ...cfg, scoreBpm: sg.bpm };
    this.cfg = cfg;
    lineup = normLineup(lineup);
    this.lineup = lineup;
    this.opts = { seed, difficulty, trumpet, lineup, inputMode, tutorial, feedback, social, song: sg.id, tutorialOnly };
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    this.id = `S${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${Math.floor(Math.random() * 46656).toString(36).padStart(3, '0')}`;
    this.startedAt = d.toISOString();
    this.players = this._newPlayers();
    this.script = buildScript({ seed, trumpet, lineup, cfg }).map((e) => ({
      ...e,
      state: 'pending', // pending → announced → active → done
      onsetT: null,
      correctT: null,
      tamedT: null,
      focused: false,
      outcome: null,
      wrong: 0,
    }));
    this.phase = 'tutorial1';
    this.phaseT = 0;
    this.t = 0;
    this.playT0 = null;
    this.focus = -1;
    this.bpm = cfg.scoreBpm;
    this.gain = 0;
    this.playing = false; // 樂團是否在演奏
    this.assist = false;
    this.absentFor = 0;
    this.tutBeats = 0;
    // 教學：short = 大綱原訂 2 步驟；full = 揮拍 4 下 → 點名右／中／左 → 練習管一次
    this.tutNeed = tutorial === 'full' ? cfg.tutorialBeats : 2;
    this.tutTargets = tutorial === 'full' ? [2, 1, 0] : [0]; // 最後一定停在左邊（見 buildScript 註解）
    this.tutIdx = 0;
    this.tutStepT = 0;
    this.tutHold = 0;
    this.tutorialS = null;
    this.practice = null; // {player, onsetT, endT, outcome}
    // 分數
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.events = []; // 本場事件，用來算結算畫面的統計
    this.fx = []; // 給 UI／音效的一次性事件
    this.bubble = null;
    this.result = null;
    this.stat = { beats: [], conf: 0, confN: 0, fps: 0, fpsN: 0, focusChanges: 0, wrongFocus: 0 };
    this.log('session_start');
  }

  // 種子依位置（左中右）而定：預設陣容與 v1.5 以前逐筆相同
  _newPlayers() {
    return lineupDefs(this.lineup).map((p, i) => new Musician(p, mulberry32(this.opts.seed * 7919 + i + 1), this.cfg));
  }

  player(id) {
    return this.players.find((p) => p.id === id);
  }
  get activeEvent() {
    return this.script.find((e) => e.state === 'active') || null;
  }
  // 目前要管的對象：正式叛亂或教學練習（給 UI 用）
  get challenge() {
    const ev = this.activeEvent;
    if (ev) return { player: ev.player, onsetT: ev.onsetT, practice: false };
    const pr = this.practice;
    if (pr && pr.endT === null) return { player: pr.player, onsetT: pr.onsetT, practice: true };
    return null;
  }
  get tutTarget() {
    return this.phase === 'tutorial2' ? this.tutTargets[this.tutIdx] : -1;
  }
  get playTime() {
    return this.playT0 === null ? -1 : this.t - this.playT0;
  }
  // 正式演奏的進度 0..1（暖身＋各起叛亂＋終曲）；教學期間為 0
  get progress() {
    if (this.playT0 === null) return 0;
    const { warmup, eventLen, finaleLen } = this.cfg;
    return this.phase === 'result' ? 1 : clamp(this.playTime / (warmup + this.script.length * eventLen + finaleLen), 0, 1);
  }

  log(event, player = '', value = '', extra = '') {
    this.events.push({ t_ms: Math.round(this.t * 1000), event, player, value, extra });
  }
  emit(type, data = {}) {
    this.fx.push({ type, ...data });
  }
  setPhase(p) {
    this.phase = p;
    this.phaseT = this.t;
  }

  /**
   * @param t 場次開始後的秒數
   * @param inp {present, beat, bpm, amp, steady, beating, zone, raised, fist, confidence, fps}
   */
  update(t, inp) {
    if (this.phase === 'done') return; // 只玩教學的場次已結束
    const dt = clamp(t - this.t, 0, 0.1);
    this.t = t;
    const { cfg } = this;

    // --- 偵測品質與輔助模式 ---
    this.absentFor = inp.present ? 0 : this.absentFor + dt;
    if (inp.present) {
      this.stat.conf += inp.confidence ?? 1;
      this.stat.confN++;
    }
    if (inp.fps) {
      this.stat.fps += inp.fps;
      this.stat.fpsN++;
    }
    if (!this.assist && this.absentFor >= cfg.assistAfter && this.phase !== 'result') {
      this.assist = true;
      this.log('assist_on');
      this.emit('assist');
    }
    if (this.absentFor >= cfg.abortAfter && this.phase !== 'result') {
      this.log('session_abort');
      this.emit('abort');
      this.phase = 'aborted';
      return;
    }

    // --- 聲部焦點 ---
    const zone = inp.present ? inp.zone : -1;
    if (zone !== this.focus) {
      this.focus = zone;
      const id = zone >= 0 ? this.players.find((p) => p.zone === zone).id : 'none';
      this.log('focus_change', id);
      this.emit('focus', { zone });
      const ev = this.activeEvent;
      if (ev && zone >= 0) {
        this.stat.focusChanges++;
        if (id !== ev.player) {
          this.stat.wrongFocus++;
          ev.wrong++;
          this.log('mis_select', id);
        }
      }
    }

    // --- 拍子 → 速度與音量 ---
    if (inp.beat) {
      this.log('beat', '', inp.bpm ? inp.bpm.toFixed(1) : '');
      this.emit('beat');
      if (!this.phase.startsWith('tutorial') && inp.bpm) this.stat.beats.push(inp.bpm); // 教學與練習不計入 beat_cv
    }
    const following = inp.present && inp.beating && inp.bpm && !this.assist;
    const targetBpm = following ? inp.bpm : this.assist ? cfg.scoreBpm : this.bpm;
    this.bpm += (targetBpm - this.bpm) * Math.min(1, dt * 6);
    let targetGain = 0;
    if (this.playing) {
      if (this.assist) targetGain = 0.8;
      else if (following) targetGain = clamp(0.45 + 0.35 * (inp.amp || 1), 0.5, 1);
      else targetGain = 0.3; // 沒人揮：樂團小聲等你
      if (this.phase === 'finale') targetGain = clamp(targetGain + 0.2, 0, 1.05);
      if (inp.hold) targetGain = 0; // 彩蛋：握拳 1 秒，全團停止
    }
    this.gain += (targetGain - this.gain) * Math.min(1, dt * 4);

    // --- 分數與連擊（只在正式演奏計分；輔助模式不計）---
    const scoring = (this.phase === 'play' || this.phase === 'finale') && inp.present && !this.assist;
    if (scoring && inp.beat) {
      if (inp.steady) {
        this.combo++;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        if (this.combo === 8 || this.combo === cfg.comboCap) this.emit('combo', { combo: this.combo });
      } else this.combo = 0;
    }
    // 鏡頭偶爾漏一格不該斷連擊；真的離開（0.4 秒）或停止揮拍才歸零
    if (this.absentFor > 0.4 || !inp.beating) this.combo = 0;
    // 有人在叛亂而你沒在管他時不累積分數：光是穩穩揮拍、放著叛亂不管，不能刷分
    const ev0 = this.activeEvent;
    const ignoring = !!ev0 && !this.player(ev0.player).correcting;
    if (scoring && inp.steady && !ignoring && !inp.hold) this.score += cfg.scoreRate * this.mult * dt * (this.phase === 'finale' ? 2 : 1);

    // --- 階段 ---
    const inPhase = t - this.phaseT;
    const full = this.opts.tutorial === 'full';
    if (this.phase === 'tutorial1') {
      if (inp.beat) this.tutBeats++;
      if (this.tutBeats >= this.tutNeed || inPhase > cfg.tutorialStepTimeout) {
        this.emit('chord');
        this.tutStepT = t;
        this.setPhase('tutorial2');
      }
    } else if (this.phase === 'tutorial2' && !full) {
      if ((zone === 0 && inPhase > 0.6) || inPhase > cfg.tutorialStepTimeout) this._startPlay();
    } else if (this.phase === 'tutorial2') {
      const target = this.tutTargets[this.tutIdx];
      this.tutHold = zone === target ? this.tutHold + dt : 0;
      const hit = this.tutHold >= cfg.tutorialPointHold;
      if (hit || t - this.tutStepT > cfg.tutorialStepTimeout) {
        const p = this.players.find((q) => q.zone === target);
        this.log('tutorial_point', p.id, (t - this.tutStepT).toFixed(2), hit ? 1 : 0);
        if (hit) {
          this.emit('hello', { player: p.id });
          this.bubble = { player: p.id, text: LINES[p.id].hello, until: t + 1.2, good: true };
        }
        this.tutIdx++;
        this.tutStepT = t;
        this.tutHold = 0;
        if (this.tutIdx >= this.tutTargets.length) this._startPractice();
      }
    } else if (this.phase === 'tutorial3') {
      const pr = this.practice;
      const p = this.player(pr.player);
      const el = t - pr.onsetT;
      if (pr.endT === null) {
        const tamed = p.deviation <= cfg.devThreshold && el > 0.2;
        if (tamed || el >= cfg.practiceTimeout) {
          pr.endT = t;
          pr.outcome = tamed ? 'tamed' : 'timeout';
          p.settle(t, tamed); // 練習不呼叫 learn()：服從度不受練習影響
          this.log('practice_end', p.id, el.toFixed(3), pr.outcome);
          this.bubble = tamed ? { player: p.id, text: LINES[p.id].tamed, until: t + 2, good: true } : null;
          this.emit(tamed ? 'tamed' : 'missed', { player: p.id, practice: true, points: 0 });
        }
      } else if (t - pr.endT >= cfg.practiceHold) this._startPlay();
    } else if (this.phase === 'play') {
      this._runScript(inp);
      const end = cfg.warmup + this.script.length * cfg.eventLen;
      if (this.playTime >= end) {
        this.log('finale');
        this.emit('finale');
        this.setPhase('finale');
      }
    } else if (this.phase === 'finale') {
      if (inPhase >= cfg.finaleLen) this._finish();
    }

    // --- 樂手更新 ---
    const ch = this.challenge;
    for (const p of this.players) {
      const correcting = !!ch && ch.player === p.id && this._isCorrecting(p, inp);
      p.update(dt, t, { correcting, difficulty: this.opts.difficulty, assist: this.assist, beatSec: 60 / this.bpm });
    }
    if (this.bubble && t > this.bubble.until) this.bubble = null;
  }

  get mult() {
    return 1 + Math.min(this.combo, this.cfg.comboCap) / 8;
  }

  // 教學練習：左邊的樂手假叛亂一次，讓玩家在正式計分前體驗「移過去＋照他的毛病管他」。
  // 不寫 rebel_start／tamed 事件（改用 practice_*），分析腳本不會把它算進指標。
  _startPractice() {
    const p = this.players.find((q) => q.zone === 0);
    this.practice = { player: p.id, onsetT: this.t, endT: null, outcome: null };
    p.startRebellion({ devMax: this.cfg.practiceDev, kJitter: 1 });
    this.playing = true;
    this.log('practice_start', p.id);
    this.emit('start');
    this.emit('rebel', { player: p.id, practice: true });
    this.setPhase('tutorial3');
  }

  // 只玩教學（大廳的「新手教學」）：教學做完就結束，不進正式演奏。
  // 不產生 result／summary，所以不會進排行榜。
  _exitTutorial() {
    const outcome = this.practice ? this.practice.outcome : 'done';
    this.bubble = null;
    this.tutorialS = this.t;
    this.log('tutorial_only_end', '', '', outcome);
    this.emit('tutorial_exit', { outcome });
    this.playing = false;
    this.setPhase('done');
  }

  _startPlay() {
    if (this.opts.tutorialOnly) return this._exitTutorial();
    // 練習後換一組全新的樂手（同 seed）：r、c、OU 雜訊都與沒練習時一致
    if (this.practice) {
      this.players = this._newPlayers();
      // 完整教學較長：教學中手離開過而進了輔助模式，不該拖累整場正式演奏。手若還是不在，3 秒後會再進一次。
      if (this.assist) {
        this.assist = false;
        this.absentFor = 0;
        this.log('assist_off', '', '', 'tutorial_end');
      }
    }
    this.bubble = null;
    this.tutorialS = this.t;
    this.log('tutorial_done');
    this.emit('start');
    this.playing = true;
    this.playT0 = this.t;
    this.setPhase('play');
  }

  // 「正確地在管這位樂手」的定義
  _isCorrecting(p, inp) {
    if (!inp.present) return this.assist; // 輔助模式：偵測不到也會慢慢自己回來
    if (this.focus !== p.zone) return false;
    if (this.assist) return true; // 輔助模式：選對聲部就算
    const big = inp.beating && (inp.amp || 0) >= this.cfg.cueAmp;
    if (p.tame === 'wake') return inp.raised || big; // 抬手或大動作把它叫醒
    if (p.tame === 'cue') return big; // 揮大一點，提示他該進來了
    if (p.tame === 'still') return !inp.beating && (inp.stillFor ?? Infinity) >= this.cfg.stillAfter; // 手停住，讓他聽清楚
    return inp.steady;
  }

  _runScript(inp) {
    const { cfg } = this;
    const pt = this.playTime;
    for (const ev of this.script) {
      const p = this.player(ev.player);
      if (ev.state === 'pending' && pt >= ev.t0 - cfg.announceLead) {
        ev.state = 'announced';
        this.log('announce', ev.player);
        // 叛亂前先用意圖泡泡預告＋說理由
        this.bubble = { player: ev.player, text: LINES[ev.player].announce, until: this.t + cfg.announceLead + 3 };
        this.emit('announce', { player: ev.player });
      }
      if (ev.state === 'announced' && pt >= ev.t0) {
        ev.state = 'active';
        ev.onsetT = this.t;
        p.startRebellion(ev);
        this.log('rebel_start', ev.player, ev.devMax.toFixed(3));
        this.log('deviation_onset', ev.player);
        this.emit('rebel', { player: ev.player });
      }
      if (ev.state === 'active') {
        const el = this.t - ev.onsetT;
        if (this.focus === p.zone) ev.focused = true;
        if (ev.correctT === null && this._isCorrecting(p, inp) && (inp.present || !this.assist)) {
          ev.correctT = el;
          this.log('correct_start', ev.player, el.toFixed(3));
        }
        if (p.deviation <= cfg.devThreshold && el > 0.2) {
          ev.tamedT = el;
          ev.outcome = el <= cfg.tameWindow ? 'tamed' : 'late';
          this.log('tamed', ev.player, el.toFixed(3), el <= cfg.tameWindow ? 1 : 0);
          this._endEvent(ev, p, true);
        } else if (el >= cfg.eventActive) {
          ev.outcome = ev.focused ? 'timeout' : 'ignored';
          this._endEvent(ev, p, false);
        }
      }
    }
  }

  _endEvent(ev, p, tamed) {
    ev.state = 'done';
    p.settle(this.t, tamed);
    this.log('rebel_end', ev.player, '', ev.outcome);
    // 學習：越快被管回來 reward 越高；被放著不管 reward = 0
    const reward = tamed ? clamp(1 - ev.tamedT / (2 * this.cfg.tameWindow), 0, 1) : 0;
    for (const q of this.players) q.learn(reward, q === p ? this.cfg.learnSelf : this.cfg.learnObserve);
    this.bubble = tamed ? { player: ev.player, text: LINES[ev.player].tamed, until: this.t + 2, good: true } : null;
    if (!tamed) this.combo = 0;
    const { tameBase, tameSpeed, tameWindow, lateBonus } = this.cfg;
    let points = 0;
    if (!this.assist && tamed) points = ev.outcome === 'tamed' ? tameBase + Math.round(tameSpeed * (1 - ev.tamedT / tameWindow)) : lateBonus;
    this.score += points;
    this.emit(tamed ? 'tamed' : 'missed', { player: ev.player, outcome: ev.outcome, points });
  }

  _finish() {
    const evs = this.script;
    const n = evs.length;
    const tamed5 = evs.filter((e) => e.outcome === 'tamed').length;
    const controlRate = n ? tamed5 / n : 0;
    const rts = evs.filter((e) => e.correctT !== null).map((e) => e.correctT);
    const trumpetEv = evs.find((e) => e.player === 'trumpet');
    const others = evs.filter((e) => e.player !== 'trumpet');
    let title;
    if (trumpetEv && trumpetEv.outcome === 'ignored' && others.every((e) => e.outcome === 'tamed')) title = 'kind';
    else if (controlRate >= 0.999) title = 'iron';
    else if (controlRate >= 0.6) title = 'tamer';
    else if (controlRate > 0) title = 'rookie';
    else title = 'ruled';
    if (title === 'kind' && !this.assist) this.score += this.cfg.kindBonus;
    const best = evs.filter((e) => e.tamedT !== null).sort((a, b) => a.tamedT - b.tamedT)[0] || null;
    const by = (id, f) => {
      const e = evs.filter((x) => x.player === id);
      return e.length ? f(e[e.length - 1]) : '';
    };
    const b = this.stat.beats;
    const bm = b.length ? b.reduce((x, y) => x + y, 0) / b.length : 0;
    const bsd = b.length > 1 ? Math.sqrt(b.reduce((x, y) => x + (y - bm) ** 2, 0) / (b.length - 1)) : 0;
    const f = (x, d = 3) => (x === null || x === '' || Number.isNaN(x) ? '' : Number(x).toFixed(d));
    this.result = {
      score: Math.round(this.score),
      maxCombo: this.maxCombo,
      controlRate,
      title,
      titleInfo: TITLES[title],
      best,
      comments: this.players
        .map((p) => {
          const e = evs.filter((x) => x.player === p.id).pop();
          return e ? { player: p.id, name: p.name, text: LINES[p.id].result[e.outcome], outcome: e.outcome } : null;
        })
        .filter(Boolean),
    };
    this.summary = {
      session_id: this.id,
      difficulty: this.opts.difficulty,
      seed: this.opts.seed,
      started_at: this.startedAt,
      duration_s: f(this.t, 1),
      n_events: n,
      n_tamed_5s: tamed5,
      control_rate: f(controlRate),
      mean_rt_s: rts.length ? f(rts.reduce((x, y) => x + y, 0) / rts.length) : '',
      ...Object.fromEntries(PLAYERS.map((p) => [`rt_${p.id}`, by(p.id, (e) => f(e.correctT))])),
      ...Object.fromEntries(PLAYERS.map((p) => [`outcome_${p.id}`, by(p.id, (e) => e.outcome)])),
      mis_select_rate: this.stat.focusChanges ? f(this.stat.wrongFocus / this.stat.focusChanges) : '',
      mean_confidence: this.stat.confN ? f(this.stat.conf / this.stat.confN) : '',
      mean_fps: this.stat.fpsN ? f(this.stat.fps / this.stat.fpsN, 1) : '',
      beat_cv: bm ? f(bsd / bm) : '',
      assist_used: this.assist ? 1 : 0,
      input_mode: this.opts.inputMode,
      title: TITLES[title].name,
      score: Math.round(this.score),
      max_combo: this.maxCombo,
      tutorial_mode: this.opts.tutorial,
      tutorial_s: f(this.tutorialS, 1),
      practice_outcome: this.practice ? this.practice.outcome || '' : '',
      feedback_level: this.opts.feedback,
      score_shown: this.opts.social ? 1 : 0,
      song: this.song, // v1.2
      lineup: this.lineup.join('-'), // v1.6：左-中-右，一律排在最後一欄
    };
    this.log('session_end', '', f(controlRate));
    this.playing = false;
    this.emit('result');
    this.setPhase('result');
  }
}
