// 全域參數。所有可調閾值集中在這裡，方便試玩後調整。

// 樂手名單：玩家在大廳從五位裡選三位，依選的順序排在左／中／右（zone 在開場時才指定）。
//   quirk：叛亂時的毛病。rush 搶拍｜solo 即興｜drag 拖拍變小聲｜sour 走音｜stop 演到一半停下來
//   tame：怎樣算「在管他」。steady 穩穩揮拍｜wake 抬手或揮大｜still 手停住不動｜cue 揮大一點
//   part／sound／transpose：演奏哪一份樂譜、用哪一組取樣、移調幾個半音（薩克斯風吹小提琴聲部低八度、鋼琴彈大提琴聲部高八度，不用另編 MIDI）
export const PLAYERS = [
  { id: 'violin', name: '阿急', inst: '小提琴', quirk: 'rush', tame: 'steady', color: '#e4572e', mu: -50, sigma: 8, devSign: +1, part: 'violin', sound: 'violin', transpose: 0 },
  { id: 'trumpet', name: 'Solo 王', inst: '小號', quirk: 'solo', tame: 'steady', color: '#f2c14e', mu: 0, sigma: 6, devSign: 0, part: 'trumpet', sound: 'trumpet', transpose: 0 },
  { id: 'cello', name: '慢慢', inst: '大提琴', quirk: 'drag', tame: 'wake', color: '#4c9be8', mu: +70, sigma: 10, devSign: -1, part: 'cello', sound: 'cello', transpose: 0 },
  { id: 'sax', name: '胖虎', inst: '薩克斯風', quirk: 'sour', tame: 'still', color: '#a77bdb', mu: 0, sigma: 8, devSign: 0, part: 'violin', sound: 'sax', transpose: -12 },
  { id: 'piano', name: '憨憨', inst: '鋼琴', quirk: 'stop', tame: 'cue', color: '#e07bb5', mu: 0, sigma: 6, devSign: 0, part: 'cello', sound: 'piano', transpose: 12 },
];
export const DEFAULT_LINEUP = ['violin', 'trumpet', 'cello'];
export const SIDES = ['左邊', '中間', '右邊'];

const byId = new Map(PLAYERS.map((p) => [p.id, p]));
export const playerDef = (id) => byId.get(id) || null;

/** 檢查陣容：剛好三位、不重複、都認得；不合法就回傳預設陣容 */
export function normLineup(ids) {
  const a = Array.isArray(ids) ? ids : typeof ids === 'string' ? ids.split(/[,-]/) : [];
  return a.length === 3 && new Set(a).size === 3 && a.every((id) => byId.has(id)) ? [...a] : [...DEFAULT_LINEUP];
}

/** 陣容 → 三位樂手的定義（加上 zone：0 左、1 中、2 右） */
export const lineupDefs = (ids) => normLineup(ids).map((id, zone) => ({ ...byId.get(id), zone }));

/** 叛亂時的提示：手移到哪邊＋要做什麼 */
export const hintFor = (p) => `手移到${SIDES[p.zone]}，${LINES[p.id].hint}`;

export const BUILD = '1.7.0'; // 顯示在選單與待機畫面

export const CFG = {
  scoreBpm: 108, // 樂譜目標速度（預設曲《歡樂頌》；其他曲子由 Session 依 songs.js 覆寫在 session.cfg）
  bpmMin: 40,
  bpmMax: 180,

  // 揮拍偵測
  beatRefractory: 0.25, // 不應期（秒）
  beatMinAmp: 0.35, // 最小峰谷差（以手掌大小為單位）
  beatOutlier: 0.35, // 拍距離群值門檻 ±35%
  beatSmooth: 0.5, // BPM 指數平滑係數
  steadyCv: 0.15, // 「穩定揮拍」的拍距變異係數上限（大綱原訂 0.10，見 README）
  steadyCvHard: 0.1,
  personalize: true, // 個人化節奏模型：依暖身時量到的個人抖動放寬「穩定」門檻
  personalFactor: 1.6,
  steadyCvMax: 0.25,

  // 聲部選擇
  zoneHyst: 0.05,
  zoneDwell: 0.3,
  minHandSize: 0.035, // 手太小（太遠的路人）就忽略

  // 樂手代理人
  ouPhi: 0.8, // 每拍 AR(1) 係數
  growth: 0.9, // 叛逆值基礎增長率（/秒）
  decay: 1.3, // 被糾正時的基礎衰減率 k（/秒）
  rJump: 0.45, // 叛亂開始時叛逆值的起跳值
  devThreshold: 0.05, // 速度偏差 ±5% 內算「管回來」
  tameWindow: 5, // 管控率視窗（秒）
  learnSelf: 0.5, // 自身事件的學習率
  learnObserve: 0.2, // 觀察別人被管的學習率
  difficultyMult: { 1: 0.6, 2: 1.0, 3: 1.6 },

  // 時間軸（秒，從暖身開始算）
  warmup: 5,
  eventLen: 12,
  eventActive: 10, // 每起叛亂最多持續 10 秒，留 2 秒喘息
  announceLead: 1,
  finaleLen: 4,
  resultHold: 14, // 結算畫面含排行榜，停留久一點
  tutorialStepTimeout: 8,

  // 完整新手教學（tut=full）：揮拍 → 點名三位 → 練習管一次
  tutorialBeats: 4,
  tutorialPointHold: 0.35, // 點名：手在該區停留幾秒算數
  practiceDev: 0.2,
  practiceTimeout: 12,
  practiceHold: 1.6, // 練習結束到正式開始的停頓
  hintAfter: 3.5, // 叛亂幾秒後出現 👉 提示泡泡（兩條件相同）

  // 分數（排行榜用；結算主指標是管控率）
  scoreRate: 40, // 穩定揮拍每秒得分
  comboCap: 16, // 連擊加成上限（×3）
  tameBase: 500,
  tameSpeed: 500, // 越快管回來加越多
  lateBonus: 150,
  kindBonus: 200, // 「放任小號」是合法玩法，給一點分；但不高於認真去管

  // 新角色
  stillAfter: 0.4, // 音癡：手停止揮拍（偵測不到拍子）多久才算「停住」（秒）；isBeating 本身已有約 1.2 秒的尾巴
  cueAmp: 1.6, // 停下來的樂手：揮動幅度要多大才算「叫他回來」
  stopAt: 0.3, // 叛逆值超過這個就整個停下來不演奏

  // 穩定性
  assistAfter: 3, // 偵測失敗幾秒進入輔助模式
  abortAfter: 10, // 沒人幾秒回到待機
  lookAhead: 0.06,
};

export const TITLES = {
  iron: { name: '鐵腕指揮家', en: 'Iron-Fist Maestro', desc: '樂團在你手下服服貼貼。' },
  kind: { name: '慈父型指揮家', en: 'Benevolent Maestro', desc: '你讓 Solo 王盡情表演——放手也是一種指揮。' },
  tamer: { name: '馴獸師指揮家', en: 'Orchestra Tamer', desc: '大部分的叛亂都被你管回來了。' },
  rookie: { name: '見習指揮', en: 'Apprentice Conductor', desc: '樂手們還在試探你，再來一次！' },
  ruled: { name: '被樂團指揮的人', en: 'Conducted by the Orchestra', desc: '今天是樂團在指揮你。' },
};

export const LINES = {
  violin: {
    announce: '拍子太無聊了，我要衝！',
    hello: '到！',
    short: '我想快一點～',
    tamed: '收到！',
    hint: '穩穩揮拍',
    trouble: '搶拍了！',
    result: { tamed: '你的拍子很穩，我服了。', late: '差一點就讓我衝出去了。', timeout: '沒人攔我，我就自己衝完啦！', ignored: '你根本沒在看我嘛！' },
  },
  cello: {
    announce: '都沒人理我……',
    hello: '……到。',
    short: '好睏……',
    tamed: '我醒了！',
    hint: '抬高或揮大一點',
    trouble: '睡著了！',
    result: { tamed: '被你點到名，精神都來了。', late: '下次早點叫我……', timeout: '我睡得很好，謝謝。', ignored: '果然沒人理我……' },
  },
  trumpet: {
    announce: '換我表演了！',
    hello: '在這！',
    short: '看我的 Solo！',
    tamed: '好啦，照譜吹。',
    hint: '穩穩揮拍',
    trouble: '開始即興了！',
    result: { tamed: '好吧，樂譜也不錯。', late: '至少讓我秀了一段。', timeout: '這段 Solo 你攔不住的！', ignored: '謝謝你讓我自由發揮，懂音樂！' },
  },
  sax: {
    announce: '我覺得我音很準啊～',
    hello: '到～～（走音）',
    short: '啦～啦～',
    tamed: '喔！原來是這個音。',
    hint: '停住不動，讓他聽清楚',
    trouble: '走音了！',
    result: { tamed: '你一停下來，我就聽到正確的音了。', late: '我好像有點跑調……一點點而已。', timeout: '我覺得我吹得很好聽啊！', ignored: '沒人糾正我，那我就照自己的調了。' },
  },
  piano: {
    announce: '我先休息一下……',
    hello: '欸？到！',
    short: '……',
    tamed: '喔！換我彈了嗎？',
    hint: '揮大一點，把他叫回來',
    trouble: '停下來了！',
    result: { tamed: '你一揮我就醒了，馬上歸隊！', late: '抱歉，剛剛在數休止符。', timeout: '我以為後面都是休止符……', ignored: '反正沒人發現我沒在彈。' },
  },
};
