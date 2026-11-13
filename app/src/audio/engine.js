import * as Tone from 'tone';
import { Midi } from '@tonejs/midi';
import { CFG, PLAYERS } from '../config.js';
import { mulberry32 } from '../core/rng.js';
import { Scheduler } from './scheduler.js';

const BASE = import.meta.env.BASE_URL;

// 音訊引擎。
// 大綱原訂 Tone.Transport + Tone.Part；但「某一位樂手搶拍／拖拍」需要每個聲部有自己的速度，
// 單一 Transport 做不到，所以改成「每聲部一個拍位時鐘 + lookAhead 排程」（見 scheduler.js），仍用 Tone 的音訊時鐘與 Sampler。
export class AudioEngine {
  constructor() {
    this.ready = false;
    this.voices = {};
    this.usingSamples = false;
    this.rng = mulberry32(99);
  }

  async init() {
    await Tone.start();
    const ctx = Tone.getContext();
    ctx.lookAhead = 0.03;
    this.master = new Tone.Gain(0).toDestination();
    this.limiter = new Tone.Limiter(-2).connect(this.master);
    this.reverb = new Tone.Freeverb({ roomSize: 0.6, dampening: 3500, wet: 0.16 }).connect(this.limiter);
    this.sfxGain = new Tone.Gain(0.5).toDestination();

    const [meta, midiBuf, phrases, manifest] = await Promise.all([
      fetch(`${BASE}score/ode.meta.json`).then((r) => r.json()),
      fetch(`${BASE}score/ode.mid`).then((r) => r.arrayBuffer()),
      fetch(`${BASE}score/phrases.json`).then((r) => r.json()).catch(() => null),
      fetch(`${BASE}samples/manifest.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    this.meta = meta;
    this.phrases = phrases;
    this.length = meta.bars * meta.beatsPerBar;

    // @tonejs/midi 解析自編 MIDI → 以「拍」為單位的音符
    const midi = new Midi(midiBuf);
    const ppq = midi.header.ppq;
    this.score = {};
    for (const tr of midi.tracks) {
      this.score[tr.name] = tr.notes.map((n) => ({ b: n.ticks / ppq, d: n.durationTicks / ppq, m: n.midi, v: n.velocity }));
    }

    const mix = { violin: 0.5, trumpet: 0.45, cello: 0.55 }; // 離線算繪實測：三聲部疊加峰值需留餘裕，否則爆音
    const pan = { violin: -0.45, trumpet: 0, cello: 0.45 };
    await Promise.all(
      PLAYERS.map(async (p) => {
        const gain = new Tone.Gain(mix[p.id]);
        const panner = new Tone.Panner(pan[p.id]).connect(this.reverb);
        gain.connect(panner);
        let inst = null;
        if (manifest && manifest[p.id]) {
          inst = await new Promise((resolve) => {
            const s = new Tone.Sampler({
              urls: manifest[p.id],
              baseUrl: `${BASE}samples/`,
              attack: 0.01,
              release: p.id === 'cello' ? 0.5 : 0.3,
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
            oscillator: { type: p.id === 'trumpet' ? 'square8' : 'sawtooth8' },
            envelope: { attack: 0.03, decay: 0.2, sustain: 0.6, release: 0.3 },
            volume: -10,
          });
        }
        inst.connect(gain);
        this.voices[p.id] = { inst, gain, mix: mix[p.id] };
      }),
    );

    this.bell = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 0.002, decay: 0.35, sustain: 0, release: 0.3 } }).connect(this.sfxGain);
    // 音效失敗不該影響遊戲：全部包起來
    // 拍點回饋：玩家自己被偵測到的那一拍（不是節拍器）。很短、很小聲，樂團大聲時再壓低。
    this.click = new Tone.MembraneSynth({ pitchDecay: 0.008, octaves: 2.5, envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.04 }, volume: -14 }).connect(this.sfxGain);
    this.lastClick = 0;
    for (const k of ['chord', 'ding', 'blip', 'fanfare', 'stray', 'tick', 'select', 'fail', 'combo', 'hello']) {
      const fn = this[k].bind(this);
      this[k] = (...a) => {
        try {
          return fn(...a);
        } catch (e) {
          console.warn('sfx', k, e.message);
        }
      };
    }
    this.sched = new Scheduler({ score: this.score, meta, phrases, rng: this.rng });
    this.ready = true;
  }

  // 從頭開始演奏
  restart() {
    this.sched.restart(Tone.now());
  }

  silence() {
    if (this.ready) this.master.gain.rampTo(0, 0.3);
  }

  // 每幀呼叫：依場次狀態推進各聲部時鐘並排程音符
  update(session) {
    if (!this.ready) return;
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
      this.voices[n.id].inst.triggerAttackRelease(Tone.Frequency(n.midi, 'midi').toNote(), n.dur, n.when, n.vel);
    }
  }

  // 各聲部目前的拍位（給角色動畫用）
  beatPhase(id) {
    return this.sched ? this.sched.voices[id].pos : 0;
  }

  // ---- 音效 ----
  chord() {
    if (!this.ready) return;
    this.master.gain.rampTo(0.9, 0.05);
    const t = Tone.now() + 0.02;
    this.chordUntil = t + 1.5;
    for (const [id, notes] of Object.entries(this.meta.tutorialChord)) this.voices[id].inst.triggerAttackRelease(notes, 1.4, t, 0.8);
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
  // 教學點名：被點到的樂手自己應一聲
  hello(id) {
    if (!this.ready || !this.voices[id]) return;
    const t = Tone.now() + 0.02;
    this.master.gain.rampTo(0.8, 0.05);
    this.chordUntil = Math.max(this.chordUntil || 0, t + 0.9);
    this.voices[id].inst.triggerAttackRelease(this.meta.tutorialChord[id], 0.6, t, 0.8);
  }
  // 待機時偶爾失控亂奏
  stray() {
    if (!this.ready) return;
    const ids = Object.keys(this.voices);
    const id = ids[Math.floor(Math.random() * ids.length)];
    const base = { violin: 76, trumpet: 69, cello: 50 }[id];
    const t = Tone.now() + 0.05;
    this.master.gain.rampTo(0.25, 0.05);
    this.chordUntil = t + 0.9;
    for (let i = 0; i < 3; i++) this.voices[id].inst.triggerAttackRelease(Tone.Frequency(base + [0, 2, 4, 5, 7, 9][Math.floor(Math.random() * 6)], 'midi').toNote(), 0.2, t + i * 0.16, 0.5);
    return id;
  }
}
