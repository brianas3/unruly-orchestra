// 曲目清單（大廳選曲用）。樂譜檔在 public/score/<id>.mid 與 <id>.meta.json，由 scripts/build-midi.mjs 產生；
// bpm／bars／beatsPerBar 必須與 meta 一致（有單元測試檢查）。
// 研究用場次一律用預設曲 'ode'：換曲只換樂譜與目標速度，叛亂腳本的時間點與計分不變。
export const SONGS = [
  { id: 'twinkle', title: '小星星', titleEn: 'Twinkle, Twinkle, Little Star', composer: '法國民謠', bpm: 88, bars: 12, beatsPerBar: 4, level: 1, blurb: '慢慢來，適合第一次拿指揮棒的你' },
  { id: 'ode', title: '歡樂頌', titleEn: 'Ode to Joy', composer: '貝多芬', bpm: 108, bars: 16, beatsPerBar: 4, level: 2, blurb: '經典曲目，樂手們最熟也最愛搗蛋' },
  { id: 'jingle', title: '聖誕鈴聲', titleEn: 'Jingle Bells', composer: 'J. L. Pierpont', bpm: 126, bars: 16, beatsPerBar: 4, level: 3, blurb: '速度飛快，手一慢樂團就跑掉了' },
];

export const DEFAULT_SONG = 'ode';

const byId = new Map(SONGS.map((s) => [s.id, s]));
// 找不到（舊資料、打錯的 URL 參數）就退回預設曲
export const songById = (id) => byId.get(id) || byId.get(DEFAULT_SONG);
