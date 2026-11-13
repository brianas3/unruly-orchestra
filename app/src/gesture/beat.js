import { OneEuro } from './oneEuro.js';
import { KalmanTempo } from './kalman.js';
import { CFG } from '../config.js';
import { clamp } from '../core/rng.js';

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// 揮拍偵測：指尖 y（影像座標，向下為正）的局部最低點（y 的局部最大值）= 一拍。
export class BeatDetector {
  constructor(cfg = CFG) {
    this.cfg = cfg;
    this.filter = new OneEuro({ minCutoff: 2.5, beta: 0.08 });
    this.kalman = new KalmanTempo();
    this.reset();
  }

  reset() {
    this.filter.reset();
    this.kalman.reset();
    this.prevY = null;
    this.dir = 0; // +1 往下、-1 往上
    this.topY = null; // 這一拍揮到的最高點
    this.lastBeatT = null;
    this.intervals = [];
    this.pendingOutlier = null;
    this.bpm = null;
    this.amp = 0;
    this.cv = 1;
  }

  // 直接輸入一拍（滑鼠救場模式的空白鍵）
  tap(t, amp = 1) {
    return this._registerBeat(t, amp);
  }

  // y、handSize 都是正規化座標；回傳這一幀是否為拍點
  update(t, yRaw, handSize) {
    const y = this.filter.filter(yRaw, t);
    let beat = false;
    if (this.prevY !== null) {
      const dy = y - this.prevY;
      const eps = handSize * 0.01;
      const dir = dy > eps ? 1 : dy < -eps ? -1 : this.dir;
      if (this.topY === null || y < this.topY) this.topY = y;
      if (this.dir === 1 && dir === -1) {
        // 由下轉上：局部最低點
        const amp = (this.prevY - this.topY) / handSize;
        const sinceLast = this.lastBeatT === null ? Infinity : t - this.lastBeatT;
        if (amp >= this.cfg.beatMinAmp && sinceLast >= this.cfg.beatRefractory) {
          beat = this._registerBeat(t, amp);
          this.topY = y;
        }
      }
      this.dir = dir;
    }
    this.prevY = y;
    return beat;
  }

  _registerBeat(t, amp) {
    const { cfg } = this;
    this.amp = this.amp ? this.amp + 0.5 * (amp - this.amp) : amp;
    if (this.lastBeatT !== null) {
      const iv = t - this.lastBeatT;
      if (iv > 60 / cfg.bpmMin * 1.5) {
        // 停太久：視為重新起拍
        this.intervals = [];
        this.pendingOutlier = null;
      } else {
        this._pushInterval(iv);
      }
    }
    this.lastBeatT = t;
    return true;
  }

  _pushInterval(iv) {
    const { cfg } = this;
    if (this.intervals.length >= 2) {
      const med = median(this.intervals);
      if (Math.abs(iv - med) / med > cfg.beatOutlier) {
        // 離群值先丟掉；但連續兩個互相一致的「離群值」代表指揮真的換速度了
        const p = this.pendingOutlier;
        if (p !== null && Math.abs(iv - p) / p <= cfg.beatOutlier) {
          this.intervals = [p, iv];
          this.pendingOutlier = null;
          this.kalman.reset(); // 指揮換速度：個人模型重新起算
          this.kalman.update(p);
          this.kalman.update(iv);
        } else {
          this.pendingOutlier = iv;
          return;
        }
      } else {
        this.pendingOutlier = null;
        this.intervals.push(iv);
        this.kalman.update(iv);
      }
    } else {
      this.intervals.push(iv);
      this.kalman.update(iv);
    }
    if (this.intervals.length > 4) this.intervals.shift();
    const med = median(this.intervals);
    const target = clamp(60 / med, cfg.bpmMin, cfg.bpmMax);
    this.bpm = this.bpm === null ? target : this.bpm + cfg.beatSmooth * (target - this.bpm);
    const n = this.intervals.length;
    if (n >= 3) {
      const mean = this.intervals.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(this.intervals.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
      this.cv = sd / mean;
    } else {
      this.cv = 1;
    }
  }

  // 目前是否在「穩定揮拍」
  isSteady(t, cvMax = this.cfg.steadyCv) {
    if (this.lastBeatT === null || this.intervals.length < 3) return false;
    const med = median(this.intervals);
    return this.cv < cvMax && t - this.lastBeatT < med * 1.8;
  }

  // 最近是否還在揮（不要求穩定）
  isBeating(t) {
    if (this.lastBeatT === null) return false;
    const ref = this.intervals.length ? median(this.intervals) : 0.6;
    return t - this.lastBeatT < Math.max(1.2, ref * 2.5);
  }
}
