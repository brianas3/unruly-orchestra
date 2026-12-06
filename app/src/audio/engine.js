import * as Tone from 'tone';
import { Midi } from '@tonejs/midi';
import { CFG, PLAYERS, lineupDefs } from '../config.js';
import { mulberry32, clamp } from '../core/rng.js';
import { SONGS, DEFAULT_SONG, songById } from '../core/songs.js';
import { Scheduler } from './scheduler.js';

const BASE = import.meta.env.BASE_URL;
const PREVIEW_GAIN = 0.7; // 大廳試聽音量（正式演奏約 0.5–1）
const clamp01 = (x) => clamp(Number(x) || 0, 0, 1);
const PAN = [-0.45, 0, 0.45]; // 左／中／右
// 音符 → 頻率（Hz）。用頻率而不是音名：音癡走音的小數半音才不會被四捨五入掉
const hz = (midi) => Tone.Frequency(midi, 'midi').toFrequency();
const shift = (note, semi) => (semi ? Tone.Frequency(note).transpose(semi).toFrequency() : note);

// 音訊引擎。
// 大綱原訂 Tone.Transport + Tone.Part；但「某一位樂手搶拍／拖拍」需要每個聲部有自己的速度，
// 單一 Transport 做不到，所以改成「每聲部一個拍位時鐘 + lookAhead 排程」（見 scheduler.js），仍用 Tone 的音訊時鐘與 Sampler。
export class AudioEngine {
  constructor() {
    this.ready = false;
    this.voices = {};
    this.usingSamples = false;
    this.rng = mulberry32(99);
    this.songs = new Map(); // id → Promise<{meta, score}>（解析過的樂譜快取）
    this.songId = null;
    this.volumes = { master: 1, music: 1, sfx: 1 };
    this.paused = false;
    this.pv = null; // 大廳試聽：{id, sched, players, timer}
    this.pvReq = 0;
    this.lineup = lineupDefs(); // 目前台上的三位（含 zone）
  }

  /** @param onProgress (fraction 0..1, label) 資源載入進度，給開機畫面的進度條 */
  async init({ onProgress } = {}) {
    const total = 2 + SONGS.length + PLAYERS.length;
    let done = 0;
    const step = (label) => {
      done++;
      try {
        if (onProgress) onProgress(Math.min(1, done / total), label);
      } catch (e) {
        console.warn('onProgress', e.message);
      }
    };
    const tick = (promise, label) => promise.finally(() => step(label));

    await Tone.start();
    const ctx = Tone.getContext();
    ctx.lookAhead = 0.03;
    // 輸出級：使用者音量（設定頁）獨立一級，放在場次控制的 master.gain 之後，兩者各自 ramp、互不干擾。
    //   各聲部 → reverb → limiter ─┬→ master（場次音量）─┬→ musicBus ─┐
    //                              └→ pvGain（大廳試聽）─┘            ├→ out（總音量）→ 喇叭
    //   音效 → sfxGain ─────────────────────────────────→ sfxBus ───┘
    // 三個音量預設 1（unity），聲音與 v1.1 相同。
    this.out = new Tone.Gain(this.volumes.master).toDestination();
    this.musicBus = new Tone.Gain(this.volumes.music).connect(this.out);
    this.sfxBus = new Tone.Gain(this.volumes.sfx).connect(this.out);
    this.master = new Tone.Gain(0).connect(this.musicBus);
    this.pvGain = new Tone.Gain(0).connect(this.musicBus);
    this.limiter = new Tone.Limiter(-2).connect(this.master);
    this.limiter.connect(this.pvGain);
    this.reverb = new Tone.Freeverb({ roomSize: 0.6, dampening: 3500, wet: 0.16 }).connect(this.limiter);
    this.sfxGain = new Tone.Gain(0.5).connect(this.sfxBus);

    // 所有曲子開機時一次載完（檔案很小）：之後換曲、試聽不用等，也確保都進了離線快取。
    // 預設曲載入失敗就整個失敗（與 v1.1 相同）；其他曲子失敗只是選不到。
    const others = SONGS.filter((s) => s.id !== DEFAULT_SONG).map((s) =>
      tick(this._load(s.id), s.title).catch((e) => console.warn('樂譜載入失敗', s.id, e.message)),
    );
    const [, phrases, manifest] = await Promise.all([
      tick(this._load(DEFAULT_SONG), songById(DEFAULT_SONG).title),
      tick(fetch(`${BASE}score/phrases.json`).then((r) => r.json()).catch(() => null), '小號樂句庫'),
      tick(fetch(`${BASE}samples/manifest.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null), '取樣清單'),
    ]);
    this.phrases = phrases;

    const mix = { violin: 0.5, trumpet: 0.45, cello: 0.55, sax: 0.45, piano: 0.5 }; // 離線算繪實測：三聲部疊加峰值需留餘裕，否則爆音（薩克斯風、鋼琴未算繪實測）
    await Promise.all(
      PLAYERS.map(async (p) => {
        const loaded = () => step(`${p.inst}音色`);
        const gain = new Tone.Gain(mix[p.id]);
        const panner = new Tone.Panner(0).connect(this.reverb);
        gain.connect(panner);
        let inst = null;
        if (manifest && manifest[p.sound]) {
          inst = await new Promise((resolve) => {
            const s = new Tone.Sampler({
              urls: manifest[p.sound],
              baseUrl: `${BASE}samples/`,
              attack: 0.01,
              release: p.sound === 'piano' ? 0.8 : p.sound === 'cello' ? 0.5 : 0.3,
              onload: () => resolve(s),
              onerror: () => resolve(null),
            });
            setTimeout(() => resolve(s.loaded ? s : null), 8000);
          });
        }
        if (inst) this.usingSamples = true;
        else {
          // 取樣載入失敗的備援：合成器
          inst = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: p.sound === 'trumpet' || p.sound === 'sax' ? 'square8' : p.sound === 'piano' ? 'triangle8' : 'sawtooth8' },
            envelope: { attack: 0.03, decay: 0.2, sustain: 0.6, release: 0.3 },
            volume: -10,
          });
        }
        inst.connect(gain);
        this.voices[p.id] = { inst, gain, panner, mix: mix[p.id] ?? 0.45 };
        loaded();
      }),
    );
    await Promise.all(others);
    this.setLineup(this.lineup.map((p) => p.id));

    this.bell = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 0.002, decay: 0.35, sustain: 0, release: 0.3 } }).connect(this.sfxGain);
    // 音效失敗不該影響遊戲：全部包起來
    // 拍點回饋：玩家自己被偵測到的那一拍（不是節拍器）。很短、很小聲，樂團大聲時再壓低。
    this.click = new Tone.MembraneSynth({ pitchDecay: 0.008, octaves: 2.5, envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.04 }, volume: -14 }).connect(this.sfxGain);
    this.lastClick = 0;
    for (const k of ['chord', 'ding', 'blip', 'fanfare', 'stray', 'tick', 'select', 'fail', 'combo', 'hello', 'ui']) {
      const fn = this[k].bind(this);
      this[k] = (...a) => {
        try {
          return fn(...a);
        } catch (e) {
          console.warn('sfx', k, e.message);
        }
      };
    }
    await this._activate(DEFAULT_SONG);
    this.ready = true;
  }

  // 讀一首曲子的 meta 與 MIDI（有快取；失敗不留在快取裡，下次可重試）
  _load(id) {
    if (!this.songs.has(id)) {
      const p = Promise.all([fetch(`${BASE}score/${id}.meta.json`).then((r) => r.json()), fetch(`${BASE}score/${id}.mid`).then((r) => r.arrayBuffer())]).then(([meta, buf]) => {
        // @tonejs/midi 解析自編 MIDI → 以「拍」為單位的音符
        const midi = new Midi(buf);
        const ppq = midi.header.ppq;
        const score = {};
        for (const tr of midi.tracks) score[tr.name] = tr.notes.map((n) => ({ b: n.ticks / ppq, d: n.durationTicks / ppq, m: n.midi, v: n.velocity }));
        for (const p of PLAYERS) if (!score[p.part]) throw new Error(`${id}.mid 缺少音軌 ${p.part}`);
        return { meta, score };
      });
      p.catch(() => this.songs.delete(id));
      this.songs.set(id, p);
    }
    return this.songs.get(id);
  }

  async _activate(id) {
    const { meta, score } = await this._load(id);
    this.meta = meta;
    this.score = score;
    this.length = meta.bars * meta.beatsPerBar;
    this.bpm = meta.bpm; // 這首曲子的目標速度（Session 用 songs.js 的同一個值）
    this.sched = new Scheduler({ score, meta, phrases: this.phrases, rng: this.rng });
    this.songId = id;
  }

  /**
   * 換曲：切換正式演奏用的樂譜與排程器。要在 new Session({song}) 之前 await 完成。
   * 已是這首就不做事；不認得的 id 退回預設曲。場次進行中不要呼叫（排程器會從頭來）。
   */
  async loadSong(id) {
    if (!this.ready) return this.songId; // 要先 init()
    id = songById(id).id;
    const req = (this.loadReq = (this.loadReq || 0) + 1);
    if (id === this.songId) return id;
    await this._load(id);
    if (req === this.loadReq) await this._activate(id); // 連按換曲：只有最後一次生效
    return this.songId;
  }

  /** 換陣容：決定台上是哪三位、各自的左右聲像。開場前、大廳換人時呼叫。 */
  setLineup(ids) {
    this.lineup = lineupDefs(ids);
    for (const p of this.lineup) {
      const v = this.voices[p.id];
      if (v) v.panner.pan.rampTo(PAN[p.zone], 0.05);
    }
    if (this.pv) this.pv.players = this._pvPlayers();
  }
  _pvPlayers() {
    return this.lineup.map((p) => ({ id: p.id, part: p.part, transpose: p.transpose, rebelling: false, tempoDev: 0, o: 0, improvising: false, sour: 0 }));
  }

  /** 使用者音量（設定頁）。各 0..1，可只給其中幾個；與場次控制的音量相乘。 */
  setVolumes(v = {}) {
    for (const k of ['master', 'music', 'sfx']) if (v[k] !== undefined && v[k] !== null) this.volumes[k] = clamp01(v[k]);
    if (this.out) {
      this.out.gain.rampTo(this.volumes.master, 0.05);
      this.musicBus.gain.rampTo(this.volumes.music, 0.05);
      this.sfxBus.gain.rampTo(this.volumes.sfx, 0.05);
    }
    return { ...this.volumes };
  }

  // ---- 大廳試聽 ----
  // 不經過 Session：用自己的排程器照譜、照該曲速度循環播放，走 pvGain（不碰場次用的 master.gain）。
  // 可重複呼叫；換另一首會先收掉前一首。不改變 songId（正式演奏用哪首仍由 loadSong 決定）。
  async preview(id) {
    if (!this.ready) return;
    id = songById(id).id;
    const req = ++this.pvReq;
    if (this.pv && this.pv.id === id) return;
    let song;
    try {
      song = await this._load(id);
    } catch (e) {
      console.warn('試聽載入失敗', id, e.message);
      return;
    }
    if (req !== this.pvReq) return; // 等載入時又換了一首或已停止
    try {
      const now = Tone.now();
      const switching = !!this.pv;
      this._pvHalt(now);
      // Sampler 已觸發的音收不回來：換曲時先淡出、空 0.3 秒讓前一首的尾音過去，再淡入新的
      const t0 = now + (switching ? 0.3 : 0.02);
      const g = this.pvGain.gain;
      if (switching) g.rampTo(0, 0.1, now);
      g.rampTo(PREVIEW_GAIN, 0.5, t0);
      for (const v of Object.values(this.voices)) v.gain.gain.rampTo(v.mix, 0.1);
      // 計時器的間隔不如畫面幀穩定，lookAhead 放寬一點
      const sched = new Scheduler({ score: song.score, meta: song.meta, phrases: null, rng: this.rng, cfg: { ...CFG, lookAhead: 0.2 } });
      sched.restart(t0);
      const players = this._pvPlayers();
      const pv = { id, sched, players, bpm: song.meta.bpm, t0, timer: null };
      pv.timer = setInterval(() => this._pvTick(pv), 25);
      this.pv = pv;
    } catch (e) {
      console.warn('試聽', e.message);
    }
  }

  _pvTick(pv) {
    if (this.pv !== pv) return;
    try {
      const now = Tone.now();
      if (now < pv.t0) return;
      for (const n of pv.sched.update(now, pv.bpm, pv.players)) {
        this.voices[n.id].inst.triggerAttackRelease(hz(n.midi), n.dur, n.when, n.vel);
      }
    } catch (e) {
      console.warn('試聽', e.message);
    }
  }

  // 停掉試聽的排程（不動音量）。releaseAll 只對合成器備援有效；取樣的尾音靠 pvGain 淡出蓋掉。
  _pvHalt(time) {
    if (!this.pv) return;
    clearInterval(this.pv.timer);
    this.pv = null;
    for (const v of Object.values(this.voices)) v.inst.releaseAll(time);
  }

  /** 停止試聽（淡出）。沒在試聽時呼叫也安全。 */
  stopPreview(fade = 0.3) {
    this.pvReq++; // 還在載入中的 preview() 作廢
    if (!this.ready || !this.pv) return;
    try {
      const now = Tone.now();
      this._pvHalt(now + fade);
      this.pvGain.gain.rampTo(0, fade, now);
    } catch (e) {
      console.warn('試聽', e.message);
    }
  }

  // 從頭開始演奏
  restart() {
    this.stopPreview(0.05);
    this.paused = false;
    this.sched.restart(Tone.now());
  }

  silence() {
    if (!this.ready) return;
    this.stopPreview();
    this.paused = false;
    this.sched.resume(Tone.now());
    this.master.gain.rampTo(0, 0.3);
  }

  // ---- 暫停／繼續 ----
  // 只凍結樂團（排程器與音量）；音效照常，暫停選單才有聲音。
  // Session 的時間由呼叫端負責凍結：暫停期間不要呼叫 session.update()，繼續後傳入的 t 要扣掉暫停的時間。
  pause() {
    if (!this.ready || this.paused) return;
    this.paused = true;
    this.sched.pause();
    this.chordUntil = 0;
    this.master.gain.rampTo(0, 0.08);
  }
  resume() {
    if (!this.ready || !this.paused) return;
    this.paused = false;
    this.sched.resume(Tone.now()); // 音量由下一幀的 update() 拉回來
  }

  // 每幀呼叫：依場次狀態推進各聲部時鐘並排程音符
  update(session) {
    if (!this.ready || this.paused) return;
    if (session && this.pv) this.stopPreview(0.15); // 進了場次還在試聽：收掉
    if (!session || !session.playing) {
      if (!this.chordUntil || Tone.now() > this.chordUntil) this.master.gain.rampTo(0, 0.4);
      return;
    }
    // 剛發出的和弦／點名應答還沒響完時，不要馬上被拉回小聲
    const held = this.chordUntil && Tone.now() < this.chordUntil;
    this.master.gain.rampTo(held ? Math.max(session.gain, 0.8) : session.gain, 0.08);
    for (const p of session.players) {
      const v = this.voices[p.id];
      v.gain.gain.rampTo(v.mix * p.gain * (session.focus === p.zone ? 1.15 : 0.9), 0.1);
    }
    for (const n of this.sched.update(Tone.now(), session.bpm, session.players)) {
      this.voices[n.id].inst.triggerAttackRelease(hz(n.midi), n.dur, n.when, n.vel);
    }
  }

  // 各聲部目前的拍位（給角色動畫用）
  beatPhase(id) {
    const s = this.pv ? this.pv.sched : this.sched; // 試聽時回傳試聽的拍位，大廳的角色可以跟著動
    return s && s.voices[id] ? s.voices[id].pos : 0;
  }

  // ---- 音效 ----
  chord() {
    if (!this.ready) return;
    this.master.gain.rampTo(0.9, 0.05);
    const t = Tone.now() + 0.02;
    this.chordUntil = t + 1.5;
    for (const p of this.lineup) this.voices[p.id].inst.triggerAttackRelease(this._chordOf(p), 1.4, t, 0.8);
  }
  ding() {
    if (!this.ready) return;
    const t = Tone.now();
    this.bell.triggerAttackRelease('A6', 0.3, t, 0.5);
    this.bell.triggerAttackRelease('D7', 0.4, t + 0.09, 0.5);
  }
  blip() {
    if (!this.ready) return;
    const t = Tone.now();
    this.bell.triggerAttackRelease('E5', 0.12, t, 0.5);
    this.bell.triggerAttackRelease('B5', 0.12, t + 0.07, 0.4);
  }
  fanfare() {
    if (!this.ready) return;
    const t = Tone.now();
    ['D6', 'F#6', 'A6', 'D7'].forEach((n, i) => this.bell.triggerAttackRelease(n, 0.5, t + i * 0.11, 0.5));
  }
  tick(steady = false, bandGain = 0) {
    if (!this.ready) return;
    const t = Math.max(Tone.now(), this.lastClick + 0.05);
    this.lastClick = t;
    this.click.triggerAttackRelease(steady ? 'G4' : 'D4', 0.05, t, 0.75 - 0.35 * Math.min(1, bandGain));
  }
  // 選到聲部：左低右高的一個輕音
  select(zone) {
    if (!this.ready) return;
    this.bell.triggerAttackRelease(['E5', 'A5', 'C#6'][zone] || 'A5', 0.08, Tone.now(), 0.22);
  }
  fail() {
    if (!this.ready) return;
    const t = Tone.now();
    this.bell.triggerAttackRelease('F4', 0.25, t, 0.45);
    this.bell.triggerAttackRelease('B3', 0.45, t + 0.16, 0.45);
  }
  combo() {
    if (!this.ready) return;
    const t = Tone.now();
    ['A5', 'C#6', 'E6'].forEach((n, i) => this.bell.triggerAttackRelease(n, 0.12, t + i * 0.06, 0.35));
  }
  // 選單音效：'move'（移動游標）｜'ok'（確定）｜'back'（返回）｜'start'（開始演奏）。短、小聲。
  ui(kind) {
    if (!this.ready) return;
    const t = Tone.now();
    const seq = { move: [['E6', 0.04, 0.1]], ok: [['A5', 0.08, 0.16], ['E6', 0.12, 0.16]], back: [['E6', 0.08, 0.14], ['A5', 0.12, 0.14]], start: [['A5', 0.1, 0.2], ['C#6', 0.1, 0.2], ['E6', 0.1, 0.2], ['A6', 0.3, 0.22]] }[kind];
    if (!seq) return;
    seq.forEach(([n, d, v], i) => this.bell.triggerAttackRelease(n, d, t + i * 0.07, v));
  }
  // 這位樂手在教學和弦裡的音（借用聲部的音再移調）
  _chordOf(p) {
    return (this.meta.tutorialChord[p.part] || []).map((n) => shift(n, p.transpose));
  }
  // 教學點名：被點到的樂手自己應一聲
  hello(id) {
    const p = this.lineup.find((q) => q.id === id);
    if (!this.ready || !this.voices[id] || !p) return;
    const t = Tone.now() + 0.02;
    this.master.gain.rampTo(0.8, 0.05);
    this.chordUntil = Math.max(this.chordUntil || 0, t + 0.9);
    this.voices[id].inst.triggerAttackRelease(this._chordOf(p), 0.6, t, 0.8);
  }
  // 待機時偶爾失控亂奏
  stray() {
    if (!this.ready || this.pv) return; // 試聽中不亂奏
    const p = this.lineup[Math.floor(Math.random() * this.lineup.length)];
    const id = p.id;
    const base = { violin: 76, trumpet: 69, cello: 50 }[p.part] + p.transpose;
    const t = Tone.now() + 0.05;
    this.master.gain.rampTo(0.25, 0.05);
    this.chordUntil = t + 0.9;
    for (let i = 0; i < 3; i++) this.voices[id].inst.triggerAttackRelease(hz(base + [0, 2, 4, 5, 7, 9][Math.floor(Math.random() * 6)]), 0.2, t + i * 0.16, 0.5);
    return id;
  }
}
