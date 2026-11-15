import { CFG } from '../config.js';
import { clamp } from '../core/rng.js';

// 排程器（純邏輯，不碰 Web Audio）：
// 每個聲部有自己的拍位時鐘 pos；叛亂時依 tempoDev 自己加速／減速，
// 沒在叛亂時用相位修正慢慢拉回指揮的拍位。回傳這一幀該排進音訊時鐘的音符。
export class Scheduler {
  constructor({ score, meta, phrases, rng, cfg = CFG }) {
    Object.assign(this, { score, meta, phrases, rng, cfg });
    this.voices = {};
    for (const id of Object.keys(score)) this.voices[id] = { pos: 0, sched: 0, bars: new Map() };
    this.masterPos = 0;
    this.last = null;
    this.paused = false;
  }

  // 暫停：update() 不推進也不排音。resume 時把 last 設成現在，
  // 下一幀 dt 從 0 起算——拍位不會跳，也不會把暫停期間的音一次補排出來。
  pause() {
    this.paused = true;
  }
  resume(now) {
    this.paused = false;
    this.last = now;
  }

  restart(now) {
    for (const v of Object.values(this.voices)) {
      v.pos = 0;
      v.sched = 0;
      v.bars.clear();
    }
    this.masterPos = 0;
    this.last = now;
    this.paused = false;
  }

  /** @returns {{id, midi, when, dur, vel}[]} */
  update(now, bpm, players) {
    if (this.paused) return [];
    if (this.last === null) this.last = now;
    const dt = clamp(now - this.last, 0, 0.2);
    this.last = now;
    const bps = bpm / 60;
    this.masterPos += dt * bps;
    const out = [];
    for (const p of players) {
      const v = this.voices[p.id];
      const sync = p.rebelling ? 0 : clamp(0.9 * (this.masterPos - v.pos), -0.2, 0.2);
      const rate = bps * (1 + p.tempoDev + sync);
      v.pos += dt * rate;
      const horizon = v.pos + this.cfg.lookAhead * rate;
      const bpb = this.meta.beatsPerBar;
      for (let bar = Math.floor(v.sched / bpb); bar * bpb < horizon; bar++) {
        for (const n of this._bar(p, v, bar)) {
          const b = bar * bpb + n.b;
          if (b < v.sched || b >= horizon) continue;
          out.push({
            id: p.id,
            midi: n.m,
            when: Math.max(now + 0.005, now + (b - v.pos) / rate + p.o / 1000), // OU 時間偏移（ms）
            dur: Math.max(0.08, n.d / rate),
            vel: n.v,
          });
        }
      }
      v.sched = horizon;
    }
    return out;
  }

  // 以小節為單位決定音符來源：照譜，或（小號即興時）依當下和弦從樂句庫抽一段
  _bar(p, v, bar) {
    if (!v.bars.has(bar)) {
      const { bars, beatsPerBar, chords } = this.meta;
      const local = ((bar % bars) + bars) % bars;
      let notes;
      if (p.improvising && this.phrases) {
        const lib = this.phrases[chords[local]] || this.phrases.D;
        notes = lib[Math.floor(this.rng() * lib.length)].map((n) => ({ ...n, v: 0.8 }));
      } else {
        const b0 = local * beatsPerBar;
        notes = this.score[p.id].filter((n) => n.b >= b0 - 1e-6 && n.b < b0 + beatsPerBar - 1e-6).map((n) => ({ ...n, b: n.b - b0 }));
      }
      v.bars.set(bar, notes);
      v.bars.delete(bar - 3);
    }
    return v.bars.get(bar);
  }
}
