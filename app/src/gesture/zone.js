import { CFG } from '../config.js';

// 手腕 x 分左／中／右三區：遲滯 ±5%、停留 300 ms 才確認，避免邊界抖動。
export class ZoneSelector {
  constructor(cfg = CFG) {
    this.cfg = cfg;
    this.reset();
  }
  reset() {
    this.zone = -1;
    this.cand = -1;
    this.candSince = 0;
  }
  _raw(x) {
    const h = this.cfg.zoneHyst;
    const z = this.zone;
    // 以目前所在區為準，邊界往外推 h，離開才算數
    const b1 = 1 / 3 + (z === 0 ? h : z === 1 ? -h : 0);
    const b2 = 2 / 3 + (z === 1 ? h : z === 2 ? -h : 0);
    return x < b1 ? 0 : x < b2 ? 1 : 2;
  }
  // x：鏡像後的螢幕座標 0–1；present=false 表示沒有手
  update(t, x, present = true) {
    if (!present) {
      this.cand = -1;
      return this.zone;
    }
    const raw = this._raw(x);
    if (raw === this.zone) {
      this.cand = -1;
    } else if (raw !== this.cand) {
      this.cand = raw;
      this.candSince = t;
    } else if (t - this.candSince >= this.cfg.zoneDwell) {
      this.zone = raw;
      this.cand = -1;
    }
    return this.zone;
  }
}
