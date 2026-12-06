import { CFG } from '../config.js';
import { gaussian, clamp } from './rng.js';

// AI 樂手代理人。
// 內部狀態：目標（個性偏差 mu / devSign）、叛逆值 r、服從度 c、時間偏移 o（OU 過程）。
export class Musician {
  constructor(def, noiseRng, cfg = CFG) {
    Object.assign(this, def); // id, name, zone, quirk, tame, mu, sigma, devSign...
    this.cfg = cfg;
    this.noise = noiseRng;
    this.r = 0; // 叛逆值 0–1
    this.c = 0.5; // 服從度 0–1（對「這位指揮」的線上估計）
    this.o = 0; // 時間偏移（ms）
    this.rebelling = false;
    this.correcting = false;
    this.devMax = 0;
    this.kJitter = 1;
    this.mood = 'calm'; // calm | rebel | tamed | sleepy
    this.moodUntil = 0;
  }

  // 叛亂「何時」發生由腳本決定；這裡只接收幅度與回復速率（由固定 seed 抽出）
  startRebellion({ devMax, kJitter }) {
    this.rebelling = true;
    this.devMax = devMax;
    this.kJitter = kJitter;
    this.r = Math.max(this.r, this.cfg.rJump);
    this.mood = 'rebel';
  }

  settle(t, tamed) {
    this.rebelling = false;
    this.correcting = false;
    this.mood = tamed ? 'tamed' : 'calm';
    this.moodUntil = t + 2.5;
  }

  // 速度偏差比例（+ 搶拍、− 拖拍）；小號／音癡／停下來的「偏離」是離譜程度，不改速度
  get deviation() {
    return this.devMax * this.r;
  }
  get tempoDev() {
    return this.devSign * this.deviation;
  }
  // 大提琴越叛逆越小聲；停下來的樂手叛逆值一過門檻就整個不出聲
  get gain() {
    if (this.quirk === 'drag') return 1 - 0.65 * this.r;
    if (this.quirk === 'stop') return this.resting ? 0 : 1;
    return 1;
  }
  get improvising() {
    return this.quirk === 'solo' && this.r > 0.25;
  }
  get resting() {
    return this.quirk === 'stop' && this.r > this.cfg.stopAt;
  }
  // 音癡走音的程度（0–1）：排程器依此把每個音隨機拉偏、偶爾整個吹錯音
  get sour() {
    return this.quirk === 'sour' ? this.r : 0;
  }

  growthRate(difficulty) {
    // 服從度高 → 下次叛逆長得慢；被冷落（c 低）→ 長得快
    return this.cfg.growth * this.cfg.difficultyMult[difficulty] * (1.3 - 0.6 * this.c);
  }
  decayRate(assist) {
    return this.cfg.decay * (0.7 + 0.6 * this.c) * this.kJitter * (assist ? 2 : 1);
  }

  // correcting：指揮此刻是否正確地在管這位樂手
  update(dt, t, { correcting, difficulty = 2, assist = false, beatSec = 0.55 }) {
    this.correcting = correcting && this.rebelling;
    if (this.rebelling) {
      if (this.correcting) this.r *= Math.exp(-this.decayRate(assist) * dt);
      else this.r += this.growthRate(difficulty) * (1 - this.r) * dt;
    } else {
      this.r *= Math.exp(-2.5 * dt); // 事件結束後自然冷靜
    }
    this.r = clamp(this.r, 0, 1);

    // OU / AR(1)：o ← m + φ(o − m) + ε，m = μ·r；φ 換算到實際 dt（精確離散化）
    const m = this.mu * this.r;
    const phi = Math.pow(this.cfg.ouPhi, dt / beatSec);
    const sd = this.sigma * (0.3 + 0.7 * this.r) * Math.sqrt(Math.max(0, 1 - phi * phi));
    this.o = m + phi * (this.o - m) + sd * gaussian(this.noise);

    if (!this.rebelling && this.mood !== 'calm' && t > this.moodUntil) this.mood = 'calm';
  }

  // 從互動中學習（bandit 式線上更新）：reward ∈ [0,1]，被越快管回來越高
  learn(reward, rate = this.cfg.learnSelf) {
    this.c = clamp(this.c + rate * (reward - this.c), 0, 1);
  }
}
