// 全域參數。所有可調閾值集中在這裡，方便先導測試後調整。
export const PLAYERS = [
  { id: 'violin', name: '阿急', inst: '小提琴', zone: 0, color: '#e4572e', mu: -50, sigma: 8, devSign: +1 },
  { id: 'trumpet', name: 'Solo 王', inst: '小號', zone: 1, color: '#f2c14e', mu: 0, sigma: 6, devSign: 0 },
  { id: 'cello', name: '慢慢', inst: '大提琴', zone: 2, color: '#4c9be8', mu: +70, sigma: 10, devSign: -1 },
];

export const BUILD = '1.2.0'; // 寫進 summary，跨版本資料才分得開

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

  // 分數（只是次要顯示與排行榜用；研究主指標仍是管控率）
  scoreRate: 40, // 穩定揮拍每秒得分
  comboCap: 16, // 連擊加成上限（×3）
  tameBase: 500,
  tameSpeed: 500, // 越快管回來加越多
  lateBonus: 150,
  kindBonus: 200, // 「放任小號」是合法玩法，給一點分；但不高於認真去管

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
    hint: '手移到左邊，穩穩揮拍',
    result: { tamed: '你的拍子很穩，我服了。', late: '差一點就讓我衝出去了。', timeout: '沒人攔我，我就自己衝完啦！', ignored: '你根本沒在看我嘛！' },
  },
  cello: {
    announce: '都沒人理我……',
    hello: '……到。',
    short: '好睏……',
    tamed: '我醒了！',
    hint: '手移到右邊，抬高或揮大一點',
    result: { tamed: '被你點到名，精神都來了。', late: '下次早點叫我……', timeout: '我睡得很好，謝謝。', ignored: '果然沒人理我……' },
  },
  trumpet: {
    announce: '換我表演了！',
    hello: '在這！',
    short: '看我的 Solo！',
    tamed: '好啦，照譜吹。',
    hint: '手移到中間，穩穩揮拍',
    result: { tamed: '好吧，樂譜也不錯。', late: '至少讓我秀了一段。', timeout: '這段 Solo 你攔不住的！', ignored: '謝謝你讓我自由發揮，懂音樂！' },
  },
};
