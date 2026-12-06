// 排行榜：
// - 存在這台電腦瀏覽器的 localStorage；
// - 不含 session_id，無法對回個別場次；
// - 暱稱由系統隨機產生（不開放輸入），不記錄姓名；
// - 「今日」榜只看當天；v1.5 起紀錄保留 KEEP_DAYS 天，另提供跨日的「歷史」榜（history）。
// v1.2：每筆多一個 song（曲目 id），各曲分開排名。預設曲不寫這個欄位——
// 與 v1.1 的舊紀錄格式相同，所以沒有 song 的一律視為 'ode'。
import { DEFAULT_SONG } from './songs.js';

export const BOARD_KEY = 'uo_leaderboard_v1';
export const KEEP_DAYS = 30; // 跨日榜保留天數
const MAX_ROWS = 500; // 容量上限，避免 localStorage 爆掉

const ADJ = ['暴走的', '淡定的', '熱血的', '優雅的', '沒睡飽的', '霸氣的', '傲嬌的', '迷路的', '害羞的', '狂野的', '佛系的', '認真的'];
const NOUN = ['小提琴', '大提琴', '小號', '長笛', '定音鼓', '豎琴', '低音管', '三角鐵', '指揮棒', '節拍器', '法國號', '木琴'];

export const dayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const nickname = (rng = Math.random) => ADJ[Math.floor(rng() * ADJ.length)] + NOUN[Math.floor(rng() * NOUN.length)];

export const songOf = (r) => r.song || DEFAULT_SONG;

const sorted = (rows) => [...rows].sort((a, b) => b.score - a.score || (a.day || '').localeCompare(b.day || '') || a.n - b.n);

export class Leaderboard {
  constructor(storage = globalThis.localStorage, now = () => new Date()) {
    this.storage = storage;
    this.now = now;
  }

  // 所有保留中的紀錄（含過去幾天），未排序；壞資料回傳空陣列
  _rows() {
    let rows = [];
    try {
      rows = JSON.parse(this.storage.getItem(BOARD_KEY) || '[]');
    } catch {
      rows = [];
    }
    return Array.isArray(rows) ? rows.filter((r) => r && typeof r.day === 'string' && Number.isFinite(r.score)) : [];
  }

  // 當天的紀錄（依分數高到低；同分先到先贏）。給 song 就只看那一首。
  all(song) {
    const day = dayOf(this.now());
    const rows = sorted(this._rows().filter((r) => r.day === day));
    return song ? rows.filter((r) => songOf(r) === song) : rows;
  }

  // 跨日的歷史紀錄（最近 KEEP_DAYS 天，含今天），依分數高到低。給 song 就只看那一首。
  history(song) {
    const rows = sorted(this._rows());
    return song ? rows.filter((r) => songOf(r) === song) : rows;
  }

  // 今天所有場次（不分曲目）的管控率，給結算畫面算「勝過今天 X% 的指揮」
  rates() {
    return this.all()
      .map((r) => Number(r.rate))
      .filter((x) => Number.isFinite(x));
  }

  top(n = 5, song) {
    return this.all(song).slice(0, n);
  }

  // 這首曲子今天的最高分（沒有就 null）
  best(song = DEFAULT_SONG) {
    return this.all(song)[0] || null;
  }

  /** @returns {{entry, rank, total}} rank 從 1 起算；rank／total 只在同一首曲子內比 */
  add({ score, rate = 0, title = '', mouse = false, song = DEFAULT_SONG }, rng = Math.random) {
    const today = this.all();
    const n = today.reduce((m, r) => Math.max(m, r.n || 0), 0) + 1; // 流水號跨曲目共用，暱稱後的 #nn 才不會重複
    const entry = { n, name: `${nickname(rng)} #${String(n).padStart(2, '0')}`, score: Math.round(score), rate, title, mouse: !!mouse, day: dayOf(this.now()) };
    if (song !== DEFAULT_SONG) entry.song = song;
    const cutoff = dayOf(new Date(this.now().getTime() - (KEEP_DAYS - 1) * 86400000));
    const kept = this._rows().filter((r) => r.day >= cutoff);
    kept.push(entry);
    // 超過上限就丟掉最舊的（陣列本來就依寫入順序）
    const rows = kept.slice(-MAX_ROWS);
    try {
      this.storage.setItem(BOARD_KEY, JSON.stringify(rows));
    } catch (e) {
      console.warn('排行榜寫入失敗', e);
    }
    const order = sorted(rows.filter((r) => r.day === entry.day && songOf(r) === song));
    return { entry, rank: order.findIndex((r) => r.n === n) + 1, total: order.length };
  }

  clear() {
    this.storage.removeItem(BOARD_KEY);
  }
}
