// 個人化節奏模型（加分項）：一維 Kalman 濾波，線上估計「這位指揮」的拍距與穩定度。
// 狀態 x = 拍距（秒）。量測雜訊 R 由創新值（innovation）線上調整，
// 所以 sqrt(R)/x 就是這個人揮拍的個人抖動程度（個人 CV）。
export class KalmanTempo {
  constructor({ q = 0.0004, r0 = 0.003 } = {}) {
    this.q = q; // 過程雜訊：允許速度慢慢漂移
    this.r0 = r0;
    this.reset();
  }
  reset() {
    this.x = null;
    this.P = 0;
    this.R = this.r0;
    this.n = 0;
  }
  update(z) {
    if (this.x === null) {
      this.x = z;
      this.P = this.r0;
      this.n = 1;
      return this.x;
    }
    this.P += this.q;
    const innov = z - this.x;
    // 先用創新值更新 R（扣掉狀態不確定性），再做 Kalman 更新
    this.R = Math.min(0.03, Math.max(1e-5, this.R + 0.25 * (Math.max(0, innov * innov - this.P) - this.R)));
    const K = this.P / (this.P + this.R);
    this.x += K * innov;
    this.P *= 1 - K;
    this.n++;
    return this.x;
  }
  get bpm() {
    return this.x ? 60 / this.x : null;
  }
  // 個人抖動程度（相當於拍距變異係數）；資料不足時回傳 null
  get jitter() {
    return this.n >= 5 ? Math.sqrt(this.R) / this.x : null;
  }
}
