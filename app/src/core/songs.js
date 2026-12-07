// 曲目清單（大廳選曲用）。樂譜檔在 public/score/<id>.mid 與 <id>.meta.json，由 scripts/build-midi.mjs 產生；
// bpm／bars／beatsPerBar 必須與 meta 一致（有單元測試檢查）。
// 換曲只換樂譜與目標速度，叛亂腳本的時間點與計分不變。
export const SONGS = [
  { id: 'twinkle', title: '小星星', titleEn: 'Twinkle, Twinkle, Little Star', composer: '法國民謠', bpm: 88, bars: 12, beatsPerBar: 4, level: 1, blurb: '慢慢來，適合第一次拿指揮棒的你' },
  { id: 'frere', title: '兩隻老虎', titleEn: 'Frère Jacques', composer: '法國民謠', bpm: 96, bars: 16, beatsPerBar: 4, level: 1, blurb: '重複的短句，練習穩穩地帶領樂團' },
  { id: 'ode', title: '歡樂頌', titleEn: 'Ode to Joy', composer: '貝多芬', bpm: 108, bars: 16, beatsPerBar: 4, level: 1, blurb: '熟悉的主題，從規律的四分音符開始' },
  { id: 'canon', title: 'D 大調卡農', titleEn: 'Canon in D', composer: '帕海貝爾', bpm: 80, bars: 16, beatsPerBar: 4, level: 1, blurb: '慢速主題選段，長音也要持續保持拍點' },
  { id: 'minuet', title: 'G 大調小步舞曲', titleEn: 'Minuet in G · BWV Anh.114', composer: '佩措爾德', bpm: 112, bars: 16, beatsPerBar: 3, level: 2, blurb: '移調主題選段，用一、二、三感受舞步' },
  { id: 'jingle', title: '聖誕鈴聲', titleEn: 'Jingle Bells', composer: 'J. L. Pierpont', bpm: 126, bars: 16, beatsPerBar: 4, level: 2, blurb: '附點與八分音符，熟悉旋律中的小挑戰' },
  { id: 'spring', title: '四季・春', titleEn: 'The Four Seasons · Spring', composer: '韋瓦第', bpm: 116, bars: 16, beatsPerBar: 4, level: 2, blurb: '第一樂章主題選段，短音與休止交錯登場' },
  { id: 'thais', title: '泰綺思冥想曲', titleEn: 'Méditation from Thaïs', composer: '馬斯奈', bpm: 76, bars: 12, beatsPerBar: 4, level: 2, blurb: '抒情主題簡編，放慢速度也要穩住長樂句' },
  { id: 'turkish', title: '土耳其進行曲', titleEn: 'Rondo alla Turca · K.331', composer: '莫札特', bpm: 120, bars: 18, beatsPerBar: 2, level: 3, blurb: '開頭主題選段，十六分音符接連追著拍點' },
  { id: 'minute', title: '小狗圓舞曲', titleEn: 'Minute Waltz · Op.64 No.1', composer: '蕭邦', bpm: 156, bars: 20, beatsPerBar: 3, level: 3, blurb: '移調主題選段，快速三拍子不停旋轉' },
  { id: 'elise', title: '給愛麗絲', titleEn: 'Für Elise · WoO 59', composer: '貝多芬', bpm: 132, bars: 16, beatsPerBar: 3, level: 3, blurb: '主題簡編，半音與弱起考驗拍點的穩定' },
  { id: 'nachtmusik', title: '小夜曲', titleEn: 'Eine kleine Nachtmusik · K.525', composer: '莫札特', bpm: 132, bars: 16, beatsPerBar: 4, level: 3, blurb: '第一樂章主題選段，跳進與休止都要精準' },
];

// 分組描述此遊戲的編曲，不代表原曲的樂器演奏級數；不更改設定中的遊戲難度。
export const SONG_GROUPS = [
  { level: 1, label: '入門', description: '規律短句，先找到穩定拍點' },
  { level: 2, label: '中等', description: '加入三拍子、附點與長樂句' },
  { level: 3, label: '進階', description: '挑戰快速音群、半音與休止' },
];

export const DEFAULT_SONG = 'ode';

const byId = new Map(SONGS.map((s) => [s.id, s]));
// 找不到（舊資料、打錯的 URL 參數）就退回預設曲
export const songById = (id) => byId.get(id) || byId.get(DEFAULT_SONG);
