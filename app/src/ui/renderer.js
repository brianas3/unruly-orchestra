import { PLAYERS, CFG } from '../config.js';
import { HAND_EDGES } from '../vision/hands.js';

const FONT = "'PingFang TC','Noto Sans TC','Microsoft JhengHei','Heiti TC',system-ui,sans-serif";
const RED = '#ff4d3d';
const GREEN = '#5fd38d';
const GOLD = '#f2c14e';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// 舞台繪圖：三位樂手、聚光燈、叛逆值條、意圖泡泡、拍點圓環。全部用 Canvas 程式繪製，沒有外部美術素材。
export class Renderer {
  constructor(canvas, camCanvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = camCanvas;
    this.camCtx = camCanvas.getContext('2d');
    this.pulse = 0; // 拍點脈衝
    this.flash = 0; // 管好時的全畫面閃光
    this.flashColor = GREEN;
    this.stray = { id: null, until: 0 };
    // 即時回饋用的暫態（全部有數量上限，不會越積越多）
    this.cpulse = 0; // 游標拍點脈衝
    this.ripples = [];
    this.popups = [];
    this.confetti = [];
    this.trail = [];
    this.pos = {}; // 各樂手的螢幕座標
    this.cursorXY = null;
    this.lastT = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.w = innerWidth;
    this.h = innerHeight;
    this.cv.width = this.w * dpr;
    this.cv.height = this.h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 叛亂時的紅色邊框：漸層只在改變視窗大小時建一次
    const m = Math.max(this.w, this.h);
    this.vig = this.ctx.createRadialGradient(this.w / 2, this.h / 2, m * 0.3, this.w / 2, this.h / 2, m * 0.62);
    this.vig.addColorStop(0, 'rgba(255,50,40,0)');
    this.vig.addColorStop(1, 'rgba(255,50,40,1)');
  }

  // amp：揮動幅度（約 0–2）；有游標時在游標位置放一圈衝擊波
  beat(amp = 1, steady = false) {
    this.pulse = 1;
    this.cpulse = 1;
    if (this.cursorXY) {
      this.ripples.push({ x: this.cursorXY.x, y: this.cursorXY.y, t0: this.lastT, amp: clamp(amp, 0.5, 2), color: steady ? GREEN : GOLD });
      if (this.ripples.length > 6) this.ripples.shift();
    }
  }
  popup(text, { player = null, color = '#fff', big = false } = {}) {
    const at = player && this.pos[player] ? { x: this.pos[player].x, y: this.pos[player].y - this.pos[player].R * 1.9 } : this.cursorXY ? { x: this.cursorXY.x, y: this.cursorXY.y - 50 } : { x: this.w / 2, y: this.h * 0.3 };
    this.popups.push({ ...at, text, color, big, t0: this.lastT });
    if (this.popups.length > 6) this.popups.shift();
  }
  celebrate(player) {
    const at = this.pos[player];
    if (!at) return;
    const colors = [GREEN, GOLD, '#fff', '#4c9be8', '#e4572e'];
    for (let i = 0; i < 36 && this.confetti.length < 80; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 180 + Math.random() * 320;
      this.confetti.push({ x: at.x, y: at.y - at.R * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 260, color: colors[i % colors.length], life: 1 });
    }
  }
  doFlash(color = GREEN) {
    if (this.reduceFlash) return;
    this.flash = 1;
    this.flashColor = color;
  }

  // Positions from #stageAnchor (CSS --st-* vars). Falls back to the old 20/50/80 layout.
  _stageLayout(v) {
    const { w, h } = this;
    const s = Math.min(w / 1280, h / 720);
    const anchor = document.getElementById('stageAnchor');
    let xs = [0.2 * w, 0.5 * w, 0.8 * w];
    let ys = [0.43 * h, 0.4 * h, 0.43 * h];
    let musScale = s * 1.05;
    let dim = 0;
    if (v.stageScale) musScale = v.stageScale * s;
    if (v.stageShift) {
      xs = xs.map((x) => x + v.stageShift.x * w);
      ys = ys.map((y) => y + v.stageShift.y * h);
    }
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) {
        xs = [r.left, r.left + r.width / 2, r.left + r.width];
        ys = [r.top, r.top - r.height * 0.05, r.top];
        musScale = r.height / 78;
      }
    }
    const cs = getComputedStyle(document.body);
    const d = parseFloat(cs.getPropertyValue('--st-dim'));
    if (Number.isFinite(d)) dim = clamp(d, 0, 1);
    if (v.dim != null) dim = clamp(v.dim, 0, 1);
    return { xs, ys, musScale, dim, s };
  }

  /**
   * @param v {mode, session, phases:{id:beatPos}, hand, tSec, ui, stageShift, stageScale, dim}
   */
  draw(v) {
    const { ctx, w, h } = this;
    const layout = this._stageLayout(v);
    const { xs, ys, musScale, dim, s } = layout;
    this.reduceFlash = !!(v.ui && v.ui.reduceFlash);
    // 背景：舞台
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0d1020');
    g.addColorStop(0.63, '#171b36');
    g.addColorStop(0.63, '#2a1d14');
    g.addColorStop(1, '#140d08');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 布幕
    ctx.fillStyle = 'rgba(120,20,30,0.55)';
    for (const side of [0, 1]) {
      ctx.beginPath();
      const x0 = side ? w : 0;
      const d = side ? -1 : 1;
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + d * 110 * s, 0);
      ctx.quadraticCurveTo(x0 + d * 60 * s, h * 0.4, x0 + d * 90 * s, h * 0.63);
      ctx.lineTo(x0, h * 0.63);
      ctx.fill();
    }

    const sess = v.session;
    const ui = v.ui || {};
    const rich = ui.rich !== false;
    const dt = clamp(v.tSec - this.lastT, 0, 0.1);
    this.lastT = v.tSec;
    const ch = sess ? sess.challenge : null;
    const inPlay = v.mode === 'idle' || v.mode === 'session' || v.mode === 'paused';
    const lobbyish = v.mode === 'boot' || v.mode === 'lobby';
    const hasHand = !!(v.hand && v.hand.present) && inPlay;
    this.cursorXY = hasHand && rich ? { x: clamp(v.hand.x, 0, 1) * w, y: clamp(v.hand.y, 0, 1) * h } : null;
    // 手所在的那一區：地板打亮（還沒停滿 0.3 秒也先亮，讓選區有立即回饋）
    if (rich && sess && hasHand && v.mode !== 'paused') {
      const zi = clamp(Math.floor(v.hand.wristX * 3), 0, 2);
      ctx.fillStyle = zi === sess.focus ? 'rgba(255,240,200,0.09)' : 'rgba(255,240,200,0.04)';
      ctx.fillRect((zi * w) / 3, h * 0.63, w / 3, h * 0.37);
    }
    // 三區分隔提示（選聲部用）
    if (!rich && sess && v.hand && v.hand.present && inPlay) {
      const hx = v.hand.wristX * w;
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.moveTo(hx, h * 0.72);
      ctx.lineTo(hx - 12 * s, h * 0.72 + 20 * s);
      ctx.lineTo(hx + 12 * s, h * 0.72 + 20 * s);
      ctx.fill();
    }

    PLAYERS.forEach((def, i) => {
      const p = sess ? sess.players[i] : null;
      const x = xs[i];
      const y = ys[i];
      const focused = !!sess && sess.focus === def.zone;
      const playing = lobbyish ? !!(v.phases && v.phases[def.id]) : !!sess && sess.playing;
      const st = {
        r: p ? p.r : 0,
        c: p ? p.c : 0.5,
        mood: p ? p.mood : 'sleepy',
        rebelling: p ? p.rebelling : false,
        correcting: p ? p.correcting : false,
        focused: lobbyish ? false : focused,
        phase: v.phases ? v.phases[def.id] : 0,
        playing,
        stray: this.stray.id === def.id && v.tSec < this.stray.until,
        showBar: !!sess && sess.phase !== 'tutorial1' && !lobbyish,
        bubble: !lobbyish && sess && sess.bubble && sess.bubble.player === def.id ? sess.bubble : null,
        hint: !lobbyish && p && p.rebelling && !p.correcting && ch && sess.t - ch.onsetT > CFG.hintAfter,
        window: !lobbyish && rich && p && p.rebelling && ch && ch.player === def.id && !ch.practice ? clamp(1 - (sess.t - ch.onsetT) / CFG.tameWindow, 0, 1) : null,
        tutTarget: !lobbyish && rich && !!sess && sess.tutTarget === def.zone,
        t: v.tSec + i * 1.7,
      };
      this.pos[def.id] = { x, y, R: 78 * musScale };
      this.musician(def, x, y, musScale, st);
    });

    // Dim overlay for compact lobby sheets
    if (dim > 0.01) {
      ctx.fillStyle = `rgba(5,6,13,${0.55 * dim})`;
      ctx.fillRect(0, 0, w, h);
    }

    if (sess && sess.phase !== 'result' && !lobbyish && v.mode !== 'result') {
      // Keep BPM ring clear of the top bar
      this.ring(w - 96 * s, 110 * s, 42 * s, sess, s);
    }

    if (rich && !lobbyish) {
      // 教學 ①：示範手上下揮＋已揮幾下
      if (sess && sess.phase === 'tutorial1') this.tutorialBeat(w / 2, h * 0.18, s, sess, v.tSec);
      // 「有沒有在管」：選對人但還沒達標＝黃色虛線；達標＝綠色光束流向樂手
      if (ch && this.cursorXY && v.mode !== 'paused') {
        const p = sess.player(ch.player);
        const at = this.pos[ch.player];
        if (sess.focus === p.zone) {
          ctx.save();
          ctx.strokeStyle = p.correcting ? GREEN : '#ffd24a';
          ctx.globalAlpha = p.correcting ? 0.85 : 0.5;
          ctx.lineWidth = (p.correcting ? 6 : 3) * s;
          ctx.lineCap = 'round';
          ctx.setLineDash(p.correcting ? [16 * s, 12 * s] : [3 * s, 13 * s]);
          ctx.lineDashOffset = -v.tSec * (p.correcting ? 160 : 24) * s;
          ctx.beginPath();
          ctx.moveTo(this.cursorXY.x, this.cursorXY.y);
          ctx.lineTo(at.x, at.y);
          ctx.stroke();
          ctx.restore();
        }
        // 還沒被管住：畫面邊緣紅色呼吸
        if (!p.correcting && !this.reduceFlash) {
          ctx.globalAlpha = 0.3 + 0.14 * Math.sin(v.tSec * 7);
          ctx.fillStyle = this.vig;
          ctx.fillRect(0, 0, w, h);
          ctx.globalAlpha = 1;
        }
      }
      this.particles(dt, s);
      if (this.cursorXY && v.mode !== 'paused') this.cursor(this.cursorXY.x, this.cursorXY.y, s, ui, v.tSec, !!ch && sess.player(ch.player).correcting);
      else this.trail.length = 0;
    }
    this.cpulse *= 0.85;

    // 閃光
    if (this.flash > 0.01 && !this.reduceFlash) {
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = this.flash * 0.35;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      this.flash *= 0.9;
    } else if (this.reduceFlash) this.flash = 0;
    this.pulse *= 0.88;
  }

  musician(def, x, y, s, st) {
    const { ctx } = this;
    const bob = st.playing ? Math.sin(st.phase * Math.PI * 2) * 7 * s : st.stray ? Math.sin(st.t * 30) * 5 * s : Math.sin(st.t * 1.2) * 2 * s;
    const R = 78 * s;

    // 聚光燈
    if (st.focused) {
      const g = ctx.createLinearGradient(x, 0, x, y + R * 1.6);
      g.addColorStop(0, 'rgba(255,240,200,0.0)');
      g.addColorStop(1, 'rgba(255,240,200,0.22)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - 30 * s, 0);
      ctx.lineTo(x + 30 * s, 0);
      ctx.lineTo(x + R * 1.9, y + R * 1.5);
      ctx.lineTo(x - R * 1.9, y + R * 1.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,0.18)';
      ctx.beginPath();
      ctx.ellipse(x, y + R * 1.42, R * 1.9, R * 0.3, 0, 0, 7);
      ctx.fill();
    }
    // 地上陰影
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(x, y + R * 1.42, R * 0.95, R * 0.16, 0, 0, 7);
    ctx.fill();

    // 叛亂：紅色殘影（搶拍往前、拖拍往後）；被管中轉綠
    if (st.r > 0.08) {
      const dir = def.devSign || (Math.sin(st.t * 9) > 0 ? 1 : -1);
      for (let k = 3; k >= 1; k--) {
        ctx.globalAlpha = 0.16 * st.r * (4 - k);
        ctx.fillStyle = st.correcting ? GREEN : RED;
        this.body(x + dir * k * 16 * s * st.r + Math.sin(st.t * 14 + k) * 4 * s * st.r, y + bob, R);
      }
      ctx.globalAlpha = 1;
    }
    if (st.mood === 'tamed') {
      ctx.strokeStyle = GREEN;
      ctx.lineWidth = 6 * s;
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.ellipse(x, y + bob + R * 0.25, R * 1.25, R * 1.45, 0, 0, 7);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const shake = st.rebelling && !st.correcting ? Math.sin(st.t * 40) * 3 * s * st.r : 0;
    const bx = x + shake;
    const by = y + bob + (st.mood === 'tamed' && def.id === 'violin' ? 10 * s : 0);
    ctx.fillStyle = def.color;
    this.body(bx, by, R);
    // 肚子高光
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.ellipse(bx - R * 0.3, by - R * 0.1, R * 0.28, R * 0.5, -0.3, 0, 7);
    ctx.fill();

    this.face(def, bx, by - R * 0.15, R, st);
    this.instrument(def, bx, by + R * 0.55, R, st);

    // 名牌
    ctx.font = `700 ${20 * s}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(`${def.inst}「${def.name}」`, x, y + R * 1.82);

    // 叛逆值條
    const topY = y - R * 1.25;
    if (st.showBar) {
      const bw = 150 * s;
      const bh = 14 * s;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      this.rr(x - bw / 2, topY, bw, bh, bh / 2);
      ctx.fill();
      if (st.r > 0.01) {
        ctx.fillStyle = st.correcting ? GREEN : st.r > 0.6 ? RED : '#ff9f43';
        this.rr(x - bw / 2, topY, Math.max(bh, bw * st.r), bh, bh / 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1.5 * s;
      this.rr(x - bw / 2, topY, bw, bh, bh / 2);
      ctx.stroke();
      ctx.font = `600 ${12 * s}px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText('叛逆值', x, topY - 5 * s);
      // 5 秒倒數：條越短越急；歸零後變灰（還是可以管，只是不算進管控率）
      if (st.window !== null) {
        const wy = topY + bh + 5 * s;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        this.rr(x - bw / 2, wy, bw, 6 * s, 3 * s);
        ctx.fill();
        if (st.window > 0) {
          ctx.fillStyle = st.window > 0.4 ? '#fff' : RED;
          this.rr(x - bw / 2, wy, Math.max(6 * s, bw * st.window), 6 * s, 3 * s);
          ctx.fill();
        }
        ctx.textAlign = 'left';
        ctx.font = `800 ${15 * s}px ${FONT}`;
        ctx.fillStyle = st.window > 0.4 ? '#fff' : st.window > 0 ? RED : 'rgba(255,255,255,0.45)';
        ctx.fillText(st.window > 0 ? (st.window * CFG.tameWindow).toFixed(1) : '超時', x + bw / 2 + 8 * s, wy + 7 * s);
        ctx.textAlign = 'center';
      }
    }
    // 教學 ②：點名目標——跳動的箭頭＋光圈
    if (st.tutTarget) {
      const k = Math.abs(Math.sin(st.t * 5));
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 5 * s;
      ctx.globalAlpha = 0.5 + 0.5 * k;
      ctx.beginPath();
      ctx.ellipse(x, y + bob + R * 0.25, R * (1.25 + 0.08 * k), R * (1.45 + 0.08 * k), 0, 0, 7);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.font = `${54 * s}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('👇', x, topY - 14 * s - k * 18 * s);
    }
    // 意圖泡泡
    if (st.bubble) this.bubble(x, topY - 26 * s, st.bubble.text, s, st.bubble.good ? GREEN : '#fff', def.name);
    else if (st.hint) this.bubble(x, topY - 26 * s, '👉 ' + hintOf(def.id), s, '#ffe9a8');
    else if (st.mood === 'sleepy' && !st.stray) {
      ctx.font = `700 ${26 * s}px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      const k = (st.t * 0.5) % 1;
      ctx.globalAlpha = 1 - k;
      ctx.fillText('z', x + R * 0.7 + k * 20 * s, y - R * 0.9 - k * 40 * s);
      ctx.globalAlpha = 1;
    }
  }

  body(x, y, R) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.ellipse(x, y + R * 0.25, R * 0.92, R * 1.15, 0, 0, 7);
    ctx.fill();
  }

  face(def, x, y, R, st) {
    const { ctx } = this;
    const ex = R * 0.32;
    const sleepy = st.mood === 'sleepy' || (def.id === 'cello' && st.rebelling && !st.correcting);
    const angry = def.id === 'violin' && st.rebelling && !st.correcting;
    const shades = def.id === 'trumpet' && (st.mood === 'tamed' || (st.rebelling && !st.correcting));
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1a1420';
    ctx.fillStyle = '#1a1420';
    ctx.lineWidth = R * 0.06;
    if (shades) {
      ctx.fillRect(x - ex - R * 0.2, y - R * 0.3, R * 0.4, R * 0.24);
      ctx.fillRect(x + ex - R * 0.2, y - R * 0.3, R * 0.4, R * 0.24);
      ctx.beginPath();
      ctx.moveTo(x - ex, y - R * 0.25);
      ctx.lineTo(x + ex, y - R * 0.25);
      ctx.stroke();
    } else if (sleepy && !st.stray) {
      for (const d of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(x + d * ex, y - R * 0.2, R * 0.12, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
    } else {
      const blink = Math.sin(st.t * 0.9) > 0.985;
      for (const d of [-1, 1]) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.ellipse(x + d * ex, y - R * 0.2, R * 0.15, blink ? R * 0.02 : R * 0.18, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#1a1420';
        ctx.beginPath();
        ctx.arc(x + d * ex + (st.stray ? Math.sin(st.t * 20) * R * 0.05 : 0), y - R * 0.18, blink ? 0 : R * 0.08, 0, 7);
        ctx.fill();
        if (angry) {
          ctx.beginPath();
          ctx.moveTo(x + d * (ex + R * 0.2), y - R * 0.48);
          ctx.lineTo(x + d * (ex - R * 0.14), y - R * 0.36);
          ctx.stroke();
        }
      }
    }
    // 嘴
    ctx.beginPath();
    if (st.mood === 'tamed') ctx.arc(x, y + R * 0.08, R * 0.2, 0.1 * Math.PI, 0.9 * Math.PI);
    else if (angry || st.stray) ctx.ellipse(x, y + R * 0.18, R * 0.1, R * 0.12, 0, 0, 7);
    else if (sleepy) ctx.ellipse(x, y + R * 0.18, R * 0.07, R * 0.05 + Math.abs(Math.sin(st.t)) * R * 0.05, 0, 0, 7);
    else ctx.arc(x, y + R * 0.1, R * 0.12, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    // 被管好：比讚
    if (st.mood === 'tamed') {
      ctx.font = `${R * 0.55}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('👍', x + R * 1.05, y + R * 0.3);
    }
  }

  instrument(def, x, y, R, st) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    const swing = st.playing || st.stray ? Math.sin(st.phase * Math.PI * 2 + (st.stray ? st.t * 30 : 0)) : 0;
    if (def.id === 'trumpet') {
      ctx.rotate(-0.12 - (st.rebelling ? 0.35 * st.r : 0));
      ctx.fillStyle = '#ffd866';
      ctx.strokeStyle = '#7a5a00';
      ctx.lineWidth = R * 0.03;
      this.rr(-R * 0.75, -R * 0.09, R * 1.2, R * 0.18, R * 0.09);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(R * 0.4, -R * 0.09);
      ctx.lineTo(R * 0.95, -R * 0.36);
      ctx.lineTo(R * 0.95, R * 0.36);
      ctx.lineTo(R * 0.4, R * 0.09);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      for (let k = 0; k < 3; k++) ctx.fillRect(-R * 0.35 + k * R * 0.2, -R * 0.26 + (swing > 0.3 && k === 1 ? R * 0.06 : 0), R * 0.1, R * 0.18);
    } else {
      const big = def.id === 'cello';
      const k = big ? 1.25 : 0.8;
      ctx.rotate(big ? 0.1 : -0.7);
      ctx.fillStyle = big ? '#8a4b22' : '#b5651d';
      ctx.strokeStyle = '#3d1f0a';
      ctx.lineWidth = R * 0.03;
      ctx.beginPath();
      ctx.ellipse(0, R * 0.22 * k, R * 0.34 * k, R * 0.36 * k, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, -R * 0.22 * k, R * 0.27 * k, R * 0.28 * k, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2b1608';
      ctx.fillRect(-R * 0.04 * k, -R * 1.0 * k, R * 0.08 * k, R * 0.75 * k);
      ctx.strokeStyle = '#f4f1e8';
      ctx.lineWidth = 1;
      for (const o of [-0.02, 0.02]) {
        ctx.beginPath();
        ctx.moveTo(R * o * k, -R * 0.9 * k);
        ctx.lineTo(R * o * k, R * 0.4 * k);
        ctx.stroke();
      }
      // 弓
      ctx.strokeStyle = '#f4e3c0';
      ctx.lineWidth = R * 0.04;
      ctx.beginPath();
      const off = swing * R * 0.35;
      ctx.moveTo(-R * 0.75 + off, R * 0.02);
      ctx.lineTo(R * 0.75 + off, -R * 0.1);
      ctx.stroke();
    }
    ctx.restore();
  }

  bubble(x, y, text, s, color, name) {
    const { ctx } = this;
    const label = name ? `${name}：${text}` : text;
    ctx.font = `800 ${24 * s}px ${FONT}`;
    const tw = ctx.measureText(label).width;
    const bw = tw + 36 * s;
    const bh = 48 * s;
    // 右上角有 BPM 圓環：泡泡夠高時右邊界往內縮，不要蓋住它
    const right = y - bh < 150 * s ? this.w - 160 * s : this.w - 8;
    const bx = Math.max(8, Math.min(x - bw / 2, right - bw));
    ctx.fillStyle = color;
    this.rr(bx, y - bh, bw, bh, 18 * s);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 12 * s, y - 2);
    ctx.lineTo(x, y + 14 * s);
    ctx.lineTo(x + 12 * s, y - 2);
    ctx.fill();
    ctx.fillStyle = '#1a1420';
    ctx.textAlign = 'center';
    ctx.fillText(label, bx + bw / 2, y - bh / 2 + 9 * s);
  }

  // 拍點圓環：目前 BPM vs 樂譜目標
  ring(x, y, r, sess, s) {
    const { ctx } = this;
    ctx.lineWidth = 8 * s;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.stroke();
    // 目標刻度在 12 點鐘；目前速度的弧
    const frac = (sess.bpm - CFG.bpmMin) / (CFG.bpmMax - CFG.bpmMin);
    const tgt = (CFG.scoreBpm - CFG.bpmMin) / (CFG.bpmMax - CFG.bpmMin);
    const a0 = -Math.PI * 1.25;
    const span = Math.PI * 1.5;
    const near = Math.abs(sess.bpm - CFG.scoreBpm) / CFG.scoreBpm < 0.1;
    ctx.strokeStyle = near ? GREEN : '#f2c14e';
    ctx.beginPath();
    ctx.arc(x, y, r, a0, a0 + span * Math.min(1, Math.max(0.02, frac)));
    ctx.stroke();
    const ta = a0 + span * tgt;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(ta) * (r - 9 * s), y + Math.sin(ta) * (r - 9 * s));
    ctx.lineTo(x + Math.cos(ta) * (r + 9 * s), y + Math.sin(ta) * (r + 9 * s));
    ctx.stroke();
    if (this.pulse > 0.02) {
      ctx.strokeStyle = `rgba(242,193,78,${this.pulse})`;
      ctx.lineWidth = 5 * s;
      ctx.beginPath();
      ctx.arc(x, y, r + (1 - this.pulse) * 34 * s, 0, 7);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = `800 ${26 * s}px ${FONT}`;
    ctx.fillText(Math.round(sess.bpm), x, y + 6 * s);
    ctx.font = `600 ${11 * s}px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('BPM', x, y + 22 * s);
    ctx.fillText(`樂譜 ${CFG.scoreBpm}`, x, y + r + 22 * s);
  }

  // 游標：指尖位置的指揮棒尖端。外圈弧＝穩定度（或待機時的舉手進度），拍點時脹一下。
  cursor(x, y, s, ui, t, correcting) {
    const { ctx } = this;
    const tr = this.trail;
    tr.push(x, y);
    if (tr.length > 20) tr.splice(0, 2);
    const col = correcting || ui.steady ? GREEN : GOLD;
    ctx.lineCap = 'round';
    ctx.strokeStyle = col;
    for (let i = 2; i < tr.length; i += 2) {
      ctx.globalAlpha = (i / tr.length) * 0.55;
      ctx.lineWidth = (i / tr.length) * 9 * s;
      ctx.beginPath();
      ctx.moveTo(tr[i - 2], tr[i - 1]);
      ctx.lineTo(tr[i], tr[i + 1]);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const r = 24 * s * (1 + 0.45 * this.cpulse);
    ctx.lineWidth = 5 * s;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.stroke();
    const q = ui.raise !== undefined && ui.raise !== null ? ui.raise : ui.meter || 0;
    if (q > 0.01) {
      ctx.strokeStyle = ui.raise !== undefined && ui.raise !== null ? '#fff' : col;
      ctx.beginPath();
      ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(q, 0, 1));
      ctx.stroke();
    }
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, 8 * s * (1 + 0.8 * this.cpulse), 0, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y, 3 * s, 0, 7);
    ctx.fill();
    if (ui.cursorLabel) {
      ctx.font = `800 ${18 * s}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4 * s;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(ui.cursorLabel, x, y - r - 10 * s);
      ctx.fillStyle = col;
      ctx.fillText(ui.cursorLabel, x, y - r - 10 * s);
    }
  }

  // 衝擊波、彩帶、飄字
  particles(dt, s) {
    const { ctx } = this;
    const now = this.lastT;
    this.ripples = this.ripples.filter((r) => now - r.t0 < 0.5);
    for (const r of this.ripples) {
      const k = (now - r.t0) / 0.5;
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = (1 - k) * 7 * s + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, (26 + 95 * k * r.amp) * s, 0, 7);
      ctx.stroke();
    }
    this.confetti = this.confetti.filter((c) => c.life > 0);
    for (const c of this.confetti) {
      c.vy += 900 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.life -= dt / 1.3;
      ctx.globalAlpha = clamp(c.life * 2, 0, 1);
      ctx.fillStyle = c.color;
      ctx.fillRect(c.x, c.y, 8 * s, 8 * s);
    }
    this.popups = this.popups.filter((p) => now - p.t0 < 1.4);
    ctx.textAlign = 'center';
    for (const p of this.popups) {
      const k = (now - p.t0) / 1.4;
      const pop = 1 + 0.4 * Math.max(0, 1 - k * 8);
      ctx.globalAlpha = clamp(2.2 - k * 2.2, 0, 1);
      ctx.font = `900 ${(p.big ? 46 : 30) * s * pop}px ${FONT}`;
      ctx.lineWidth = 6 * s;
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      const y = clamp(p.y - k * 70 * s, 40 * s, this.h);
      ctx.strokeText(p.text, p.x, y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, y);
    }
    ctx.globalAlpha = 1;
  }

  // 教學 ①：示範手＋進度點
  tutorialBeat(x, y, s, sess, t) {
    const { ctx } = this;
    const k = 0.5 - 0.5 * Math.cos(t * Math.PI * 2 * 1.5);
    ctx.textAlign = 'center';
    ctx.globalAlpha = 0.9;
    ctx.font = `${58 * s}px ${FONT}`;
    ctx.fillText('✋', x, y + k * 60 * s);
    ctx.font = `800 ${30 * s}px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('↕', x + 58 * s, y + 30 * s);
    ctx.globalAlpha = 1;
    const n = sess.tutNeed;
    for (let i = 0; i < n; i++) {
      const px = x + (i - (n - 1) / 2) * 30 * s;
      const on = i < sess.tutBeats;
      const just = on && i === sess.tutBeats - 1;
      ctx.beginPath();
      ctx.arc(px, y + 92 * s, (9 + (just ? 6 * this.cpulse : 0)) * s, 0, 7);
      ctx.fillStyle = on ? GOLD : 'rgba(255,255,255,0.18)';
      ctx.fill();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2 * s;
      ctx.stroke();
    }
  }

  rr(x, y, w, h, r) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  // 右下角鏡頭小窗：鏡像畫面＋骨架。只畫在畫面上，不儲存。
  drawCam(video, hand, zone, lost = false, rich = true) {
    const c = this.camCtx;
    const W = this.cam.width;
    const H = this.cam.height;
    c.save();
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    if (video && video.readyState >= 2) {
      c.translate(W, 0);
      c.scale(-1, 1);
      c.globalAlpha = 0.75;
      c.drawImage(video, 0, 0, W, H);
      c.globalAlpha = 1;
      if (hand && hand.present && hand.landmarks) {
        c.strokeStyle = '#5fd38d';
        c.lineWidth = 3;
        c.lineCap = 'round';
        for (const [a, b] of HAND_EDGES) {
          c.beginPath();
          c.moveTo(hand.landmarks[a].x * W, hand.landmarks[a].y * H);
          c.lineTo(hand.landmarks[b].x * W, hand.landmarks[b].y * H);
          c.stroke();
        }
        c.fillStyle = GOLD;
        c.beginPath();
        if (rich) c.arc(hand.landmarks[8].x * W, hand.landmarks[8].y * H, 7 + 6 * this.cpulse, 0, 7);
        c.fill();
      }
    }
    c.restore();
    if (hand && hand.present && !hand.landmarks) {
      c.fillStyle = '#5fd38d';
      c.beginPath();
      c.arc(hand.wristX * W, hand.wristY * H, 6, 0, 7);
      c.fill();
    }
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 1;
    for (const k of [1, 2]) {
      c.beginPath();
      c.moveTo((W * k) / 3, 0);
      c.lineTo((W * k) / 3, H);
      c.stroke();
    }
    if (zone >= 0) {
      c.fillStyle = 'rgba(242,193,78,0.22)';
      c.fillRect((W * zone) / 3, 0, W / 3, H);
    }
    // 三區各是誰
    c.font = `700 ${Math.round(H * 0.07)}px ${FONT}`;
    c.textAlign = 'center';
    PLAYERS.forEach((p) => {
      c.fillStyle = p.zone === zone ? GOLD : 'rgba(255,255,255,0.75)';
      c.fillText(p.name, (W * (p.zone + 0.5)) / 3, H * 0.1);
    });
    // 拍點：邊框閃一下；找不到手：紅框
    if (rich && (lost || this.cpulse > 0.05)) {
      c.strokeStyle = lost ? RED : GOLD;
      c.globalAlpha = lost ? 0.6 + 0.4 * Math.sin(this.lastT * 8) : this.cpulse;
      c.lineWidth = 10;
      c.strokeRect(0, 0, W, H);
      c.globalAlpha = 1;
    }
  }
}

import { LINES } from '../config.js';
const hintOf = (id) => LINES[id].hint;
