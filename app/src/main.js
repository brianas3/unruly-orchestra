import { CFG, PLAYERS } from './config.js';
import { Session } from './core/session.js';
import { Store } from './core/store.js';
import { BeatDetector } from './gesture/beat.js';
import { ZoneSelector } from './gesture/zone.js';
import { AudioEngine } from './audio/engine.js';
import { HandTracker } from './vision/hands.js';
import { Renderer } from './ui/renderer.js';
import { Leaderboard } from './core/leaderboard.js';
import { parseChallenge, challengeUrl, sameSetup, judge } from './core/challenge.js';
import { DEFAULT_SONG, songById } from './core/songs.js';
import { createLobby, toast, confirmDialog, withCurtain, createDwell } from './ui/lobby.js';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);

// ---- 場次設定（URL 參數；先導測試用）----
const opts = {
  condition: (qs.get('cond') || 'A').toUpperCase() === 'B' ? 'B' : 'A',
  difficulty: [1, 2, 3].includes(Number(qs.get('diff'))) ? Number(qs.get('diff')) : 2,
  seed: Number(qs.get('seed')) || 42,
  trumpet: qs.get('trumpet') !== '0',
  pid: qs.get('pid') || '',
  order: Number(qs.get('order')) || 1,
  song: songById(qs.get('song') || DEFAULT_SONG).id,
  click: true,
  reduceFlash: false,
};
// 先導測試（?mode=pilot 或有帶 pid）：不顯示分數、排行榜、百分比排名，教學用大綱原訂的 2 步驟。
const isPilot = () => qs.get('mode') === 'pilot' || !!$('pidInput').value.trim();
let tutExplicit = ['full', 'short'].includes(qs.get('tut'));
opts.tutorial = tutExplicit ? qs.get('tut') : 'full';
opts.feedback = ['rich', 'basic'].includes(qs.get('fb')) ? qs.get('fb') : 'rich';
let social = true;
const board = new Leaderboard();
// 好友挑戰：?ch=曲目.難度.種子.分數.代號。先導測試場次不套用。
const challenge = qs.get('mode') === 'pilot' || qs.get('pid') ? null : parseChallenge(qs.get('ch'));
if (challenge) {
  opts.song = challenge.song;
  opts.difficulty = challenge.difficulty;
  opts.seed = challenge.seed;
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
$('pidInput').value = opts.pid;
$('orderInput').value = opts.order;

const audio = new AudioEngine();
const tracker = new HandTracker($('video'));
const renderer = new Renderer($('stage'), $('camCanvas'));
const beatDet = new BeatDetector();
const zoneSel = new ZoneSelector();
const dwell = createDwell($('handCursor'));

const app = {
  mode: 'boot', // boot | lobby | idle | session | paused | result
  session: null,
  sessionT0: 0,
  pauseAccum: 0,
  pauseStarted: 0,
  mouse: false,
  mousePos: { x: 0.5, y: 0.6, inside: false },
  hand: { present: false },
  pendingBeat: false,
  raiseT: 0,
  resultUntil: 0,
  lastRun: null,
  needClear: false,
  fistSince: null,
  baseY: null,
  fastY: null,
  lastHandT: 0,
  nextStray: 6,
  forceAssist: false,
  personalCv: null,
  cvMax: CFG.steadyCv,
  cameraOk: false,
  meter: 0,
  shownScore: -1,
  boardSig: '',
  tutorialOnly: false,
};
window.__app = app;

const lobby = createLobby({
  audio,
  board,
  opts,
  getMouse: () => app.mouse,
  setMouse: (on) => setMouse(on),
  isPilot,
  onStart: () => goIdle(),
  onTutorial: () => startSession({ tutorialOnly: true }),
  onSongChange: async (id) => {
    if (audio.ready) await audio.loadSong(id);
  },
  toast,
  confirm: confirmDialog,
});
lobby.bind();
lobby.setSong(opts.song);
if (challenge) toast(`${challenge.name} 向你挑戰《${songById(challenge.song).title}》：${challenge.score.toLocaleString()} 分，你超得過嗎？`, 'ok');

function setBodyMode(mode) {
  app.mode = mode;
  document.body.dataset.mode = mode;
  document.body.dataset.input = app.mouse ? 'mouse' : 'camera';
}

// ---- 啟動 ----
async function boot(useMouse) {
  $('startBtn').disabled = $('mouseBtn').disabled = true;
  $('boot').classList.add('is-loading');
  $('bootBar').classList.add('indeterminate');
  $('bootMsg').textContent = '載入樂器取樣與手勢模型中…';
  $('bootErr').textContent = '';
  try {
    await audio.init();
    lobby.applyVolumes();
    await audio.loadSong(lobby.song);
  } catch (e) {
    console.error(e);
    $('bootErr').textContent = '音訊啟動失敗：' + e.message;
    $('bootMsg').textContent = '';
    $('startBtn').disabled = $('mouseBtn').disabled = false;
    $('boot').classList.remove('is-loading');
    return;
  }
  if (!useMouse) {
    try {
      await tracker.init();
      app.cameraOk = true;
    } catch (e) {
      console.warn('鏡頭／模型啟動失敗，改用滑鼠模式', e);
      useMouse = true;
      toast('鏡頭無法使用，已改為滑鼠模式', 'warn');
    }
  }
  setMouse(useMouse);
  $('boot').classList.remove('is-loading');
  $('bootBar').classList.remove('indeterminate');
  $('bootMsg').textContent = '';
  // Title → main menu
  lobby.show('menu');
  setBodyMode('lobby');
  audio.ui('ok');
}
$('startBtn').onclick = () => boot(false);
$('mouseBtn').onclick = () => boot(true);

function setMouse(on) {
  if (app.mode === 'session' && app.session && on !== app.mouse) {
    app.session.log('input_switch', '', on ? 'mouse' : 'camera');
    app.session.opts.inputMode = 'mixed';
  }
  app.mouse = on;
  beatDet.reset();
  zoneSel.reset();
  document.body.dataset.input = on ? 'mouse' : 'camera';
  $('cam').classList.toggle('hidden', !app.cameraOk && !on);
  lobby.refreshMenuMeta?.();
}

addEventListener('pointermove', (e) => {
  app.mousePos = { x: e.clientX / innerWidth, y: e.clientY / innerHeight, inside: true };
});
document.addEventListener('pointerleave', () => (app.mousePos.inside = false));

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  const k = e.key.toLowerCase();
  if (k === 'd') $('debug').classList.toggle('hidden');
  else if (k === 'm' && app.mode !== 'boot') {
    setMouse(!app.mouse);
    toast(app.mouse ? '滑鼠模式' : '鏡頭模式', 'ok');
  } else if (k === 'r' && (app.mode === 'session' || app.mode === 'paused' || app.mode === 'idle' || app.mode === 'result')) {
    goLobby();
  } else if (k === 'f') {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  } else if (k === 'escape') {
    if (app.mode === 'session') pauseGame();
    else if (app.mode === 'paused') resumeGame();
    else if ($('confirm').classList.contains('open')) $('confirmCancel').click();
  } else if (e.code === 'Space' && app.mouse) {
    e.preventDefault();
    if (!e.repeat && (app.mode === 'session' || app.mode === 'idle')) {
      beatDet.tap(performance.now() / 1000, 2);
      app.pendingBeat = true;
    }
  }
});

$('debug').addEventListener('click', (e) => {
  const act = e.target.dataset && e.target.dataset.act;
  if (!act) return;
  if (act === 'reset') goLobby();
  else if (act === 'mouse') setMouse(!app.mouse);
  else if (act === 'assist') app.forceAssist = !app.forceAssist;
  else if (act === 'cond') opts.condition = opts.condition === 'A' ? 'B' : 'A';
  else if (act === 'diff') opts.difficulty = (opts.difficulty % 3) + 1;
  else if (act === 'trumpet') opts.trumpet = !opts.trumpet;
  else if (act === 'tut') {
    opts.tutorial = opts.tutorial === 'full' ? 'short' : 'full';
    tutExplicit = true;
  } else if (act === 'fb') opts.feedback = opts.feedback === 'rich' ? 'basic' : 'rich';
  else if (act === 'clearBoard' && confirm('確定清除今日排行榜？')) {
    board.clear();
    app.boardSig = '';
    lobby.renderBoard();
  } else if (act === 'export') Store.exportAll();
  else if (act === 'clear' && confirm(`確定清除本機 ${Store.count()} 場資料？請先匯出 CSV。`)) Store.clear();
});

// ---- 模式切換 ----
async function goLobby(screen = 'menu') {
  audio.silence();
  audio.stopPreview();
  app.session = null;
  app.tutorialOnly = false;
  app.pauseAccum = 0;
  dwell.reset();
  $('result').classList.add('hidden');
  $('dots').classList.add('hidden');
  $('banner').classList.add('hidden');
  $('side').classList.add('hidden');
  $('cam').classList.add('hidden');
  await withCurtain(async () => {
    lobby.show(screen);
    setBodyMode('lobby');
  });
}

async function goIdle() {
  audio.silence();
  audio.stopPreview();
  app.session = null;
  app.tutorialOnly = false;
  app.needClear = true;
  app.raiseT = 0;
  app.pauseAccum = 0;
  dwell.reset();
  social = !isPilot();
  $('result').classList.add('hidden');
  $('dots').classList.add('hidden');
  $('banner').classList.add('hidden');
  await withCurtain(async () => {
    setBodyMode('idle');
    lobby.refreshStandbyMeta();
    $('cam').classList.toggle('hidden', !app.cameraOk && !app.mouse);
    $('side').classList.toggle('hidden', !social);
    $('live').classList.add('hidden');
    $('board').classList.toggle('hidden', !social);
    renderBoard($('boardList'), board.top(5, lobby.song), null);
    $('boardEmpty').classList.toggle('hidden', board.all(lobby.song).length > 0);
    setText(app.mouse ? '按住滑鼠上下揮動，或按空白鍵打拍' : '站上腳印，舉起右手', app.mouse ? '滑鼠救場模式 · 移到畫面中任一處開始' : '用你的手，管住這群有脾氣的 AI 樂手');
  });
}

async function startSession({ tutorialOnly = false } = {}) {
  opts.pid = $('pidInput').value.trim();
  opts.order = Number($('orderInput').value) || 1;
  opts.song = lobby.song;
  // Research pilot stays on Ode to Joy so scripts stay comparable
  if (isPilot()) opts.song = DEFAULT_SONG;
  beatDet.reset();
  social = !isPilot() && !tutorialOnly;
  if (!tutExplicit && !opts._tutLocked) opts.tutorial = social ? 'full' : 'short';
  if (audio.ready) await audio.loadSong(opts.song);
  app.session = new Session({
    ...opts,
    social,
    inputMode: app.mouse ? 'mouse' : 'camera',
    song: opts.song,
    tutorialOnly,
  });
  app.sessionT0 = performance.now() / 1000;
  app.pauseAccum = 0;
  app.baseY = null;
  app.personalCv = null;
  app.shownScore = -1;
  app.tutorialOnly = tutorialOnly;
  dwell.reset();
  $('dots').replaceChildren(...Array.from({ length: app.session.opts.tutorial === 'full' ? 3 : 2 }, () => document.createElement('span')));
  $('dots').classList.remove('hidden');
  const rich = app.session.opts.feedback === 'rich';
  $('side').classList.toggle('hidden', (!rich && !social) || tutorialOnly);
  $('board').classList.add('hidden');
  $('live').classList.toggle('hidden', tutorialOnly);
  $('scoreBox').classList.toggle('hidden', !social);
  for (const id of ['meterLbl', 'meter', 'meterMsg']) $(id).classList.toggle('hidden', !rich);
  lobby.refreshStandbyMeta();
  await withCurtain(async () => {
    setBodyMode('session');
    $('cam').classList.toggle('hidden', !app.cameraOk && !app.mouse);
    $('result').classList.add('hidden');
  });
}

function pauseGame() {
  if (app.mode !== 'session' || !app.session) return;
  audio.pause();
  app.pauseStarted = performance.now() / 1000;
  setBodyMode('paused');
  audio.ui('back');
}

function resumeGame() {
  if (app.mode !== 'paused') return;
  app.pauseAccum += performance.now() / 1000 - app.pauseStarted;
  audio.resume();
  setBodyMode('session');
  audio.ui('ok');
}

$('pauseBtn')?.addEventListener('click', () => pauseGame());
$('resumeBtn')?.addEventListener('click', () => resumeGame());
$('restartBtn')?.addEventListener('click', () => {
  audio.ui('ok');
  startSession({ tutorialOnly: app.tutorialOnly });
});
$('quitBtn')?.addEventListener('click', () => {
  audio.ui('back');
  goLobby();
});
$('standbyBackBtn')?.addEventListener('click', () => {
  audio.ui('back');
  goLobby();
});
$('challengeBtn')?.addEventListener('click', async () => {
  if (!app.lastRun) return;
  const url = challengeUrl(location.href, app.lastRun);
  try {
    await navigator.clipboard.writeText(url);
    toast('挑戰連結已複製，傳給好友吧', 'ok');
  } catch {
    window.prompt('複製這個連結傳給好友：', url);
  }
});
$('againBtn')?.addEventListener('click', () => {
  audio.ui('start');
  goIdle();
});
$('resultSongsBtn')?.addEventListener('click', () => {
  audio.ui('move');
  goLobby('songs');
});
$('resultLobbyBtn')?.addEventListener('click', () => {
  audio.ui('back');
  goLobby();
});

// 排行榜列：名次、代號、分數。全部用 textContent。
function renderBoard(ol, rows, me, rank = 0) {
  const li = (a, b, c, cls) => {
    const el = document.createElement('li');
    if (cls) el.className = cls;
    for (const t of [a, b, c]) {
      const sp = document.createElement('span');
      sp.textContent = t;
      el.append(sp);
    }
    return el;
  };
  const items = rows.map((r, i) => li(['🥇', '🥈', '🥉'][i] || `${i + 1}.`, (r.mouse ? '🖱 ' : '') + r.name, r.score.toLocaleString(), me && r.n === me.n ? 'me' : ''));
  if (me && !rows.some((r) => r.n === me.n)) {
    const gap = document.createElement('li');
    gap.className = 'gap';
    gap.textContent = '⋯';
    items.push(gap, li(`${rank}.`, me.name, me.score.toLocaleString(), 'me'));
  }
  ol.replaceChildren(...items);
}

function setText(a, b = '') {
  if ($('prompt').textContent !== a) $('prompt').textContent = a;
  if ($('sub').textContent !== b) $('sub').textContent = b;
}

function updateTopbar() {
  const s = app.session;
  if (!s || (app.mode !== 'session' && app.mode !== 'paused')) return;
  const p = s.progress;
  const bar = $('progress');
  bar.style.setProperty('--p', String(p));
  bar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  const total = CFG.warmup + s.script.length * CFG.eventLen + CFG.finaleLen;
  const t = Math.max(0, s.playTime);
  const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  $('progressTime').textContent = s.playT0 === null ? '教學' : `${fmt(t)} / ${fmt(total)}`;
  const phase =
    s.phase.startsWith('tutorial') ? '教學' :
    s.phase === 'finale' ? '終曲' :
    s.phase === 'play' && s.challenge ? '叛亂！' :
    s.phase === 'play' ? '演奏中' : '';
  if ($('phaseTag').textContent !== phase) $('phaseTag').textContent = phase;
}

// ---- 手勢層 ----
function readInput(now) {
  let h = null;
  if (app.mouse) {
    const m = app.mousePos;
    h = { present: m.inside, x: m.x, y: m.y, wristX: m.x, wristY: m.y, size: 0.09, fist: false, confidence: 1, fps: 60 };
  } else {
    h = tracker.poll(now * 1000);
    if (h && h.present && h.size < CFG.minHandSize) h = { present: false, fps: h.fps };
  }
  let beat = app.pendingBeat;
  app.pendingBeat = false;
  if (h) {
    app.hand = h;
    app.lastHandT = now;
    if (h.present) {
      if (beatDet.update(now, h.y, h.size)) beat = true;
      zoneSel.update(now, h.wristX, true);
      app.fastY = app.fastY === null ? h.wristY : app.fastY + 0.2 * (h.wristY - app.fastY);
      if (app.baseY === null) app.baseY = h.wristY;
      const raisedNow = app.fastY < app.baseY - 0.9 * h.size;
      if (!raisedNow) app.baseY += 0.01 * (h.wristY - app.baseY);
      h.raised = raisedNow;
      app.fistSince = h.fist ? (app.fistSince ?? now) : null;
    } else {
      zoneSel.update(now, 0, false);
      app.fistSince = null;
    }
  } else if (!app.mouse && now - app.lastHandT > 0.5) {
    app.hand = { present: false };
  }
  const hand = app.hand;
  const s = app.session;
  if (s && app.personalCv === null && s.phase === 'play' && s.playTime >= CFG.warmup - CFG.announceLead - 0.2) app.personalCv = beatDet.kalman.jitter ?? CFG.steadyCv / CFG.personalFactor;
  let cv = opts.difficulty === 3 ? CFG.steadyCvHard : CFG.steadyCv;
  if (CFG.personalize && opts.difficulty !== 3 && app.personalCv) cv = Math.min(CFG.steadyCvMax, Math.max(cv, CFG.personalFactor * app.personalCv));
  app.cvMax = cv;
  const steady = beatDet.isSteady(now, cv);
  const beating = beatDet.isBeating(now);
  const ch = s ? s.challenge : null;
  app.meterKind = ch && ch.player === 'cello' ? 'amp' : 'steady';
  let q = 0;
  if (hand.present && app.meterKind === 'amp') q = hand.raised ? 1 : beating ? clamp((beatDet.amp / 2 / 1.6) * 0.5, 0, 1) : 0;
  else if (hand.present && beating) {
    const n = beatDet.intervals.length;
    q = n < 3 ? 0.12 * (n + 1) : clamp(1 - (0.5 * beatDet.cv) / cv, 0, 1);
    q = steady ? Math.max(q, 0.52) : Math.min(q, 0.48);
  }
  app.meter += (q - app.meter) * 0.25;
  return {
    present: !!hand.present && !app.forceAssistAbsent,
    beat,
    bpm: beatDet.bpm,
    amp: beatDet.amp / 2,
    steady,
    beating,
    zone: zoneSel.zone,
    raised: !!hand.raised,
    hold: app.fistSince !== null && now - app.fistSince >= 1,
    confidence: hand.confidence ?? 0,
    fps: hand.fps || 0,
  };
}

// ---- 主迴圈 ----
function frame() {
  try {
    frameBody();
  } catch (e) {
    if (!app.lastErr || app.lastErr !== e.message) console.error('frame error', e.stack || e);
    app.lastErr = e.message;
  }
  requestAnimationFrame(frame);
}

function frameBody() {
  const now = performance.now() / 1000;
  const phases = {};
  for (const p of PLAYERS) phases[p.id] = audio.beatPhase(p.id);

  if (app.mode === 'boot') {
    dwell.reset();
    renderer.draw({ mode: 'boot', session: null, phases, tSec: now, ui: { reduceFlash: opts.reduceFlash } });
    return;
  }

  if (app.mode === 'lobby') {
    const inp = readInput(now);
    // Dwell-select with camera; mouse uses normal clicks
    if (!app.mouse) dwell.update(inp.present, app.hand.x ?? 0.5, app.hand.y ?? 0.5, true);
    else dwell.reset();
    // Occasional stray while browsing menu (not during preview)
    if (!audio.pv) {
      app.nextStray -= 1 / 60;
      if (app.nextStray <= 0) {
        app.nextStray = 8 + Math.random() * 6;
        const id = audio.stray();
        if (id) renderer.stray = { id, until: now + 0.9 };
      }
    }
    audio.update(null);
    renderer.draw({ mode: 'lobby', session: null, phases, hand: app.hand, tSec: now, ui: { reduceFlash: opts.reduceFlash } });
    return;
  }

  const inp = readInput(now);
  dwell.reset();

  if (app.mode === 'idle') tickIdle(now, inp);
  else if (app.mode === 'session') tickSession(now, inp);
  else if (app.mode === 'paused') updateTopbar();
  else if (app.mode === 'result') {
    const left = Math.max(0, app.resultUntil - now);
    const hold = CFG.resultHold;
    const p = hold > 0 ? left / hold : 0;
    $('autoReturn')?.style.setProperty('--p', String(p));
    if ($('autoReturnSec')) $('autoReturnSec').textContent = String(Math.ceil(left));
    if (now > app.resultUntil) goIdle();
  }

  audio.update(app.mode === 'session' ? app.session : null);
  const idle = app.mode === 'idle';
  const ui = {
    rich: (app.session ? app.session.opts : opts).feedback === 'rich',
    steady: inp.steady,
    meter: idle ? 0 : app.meter,
    raise: idle && !app.needClear ? clamp(app.raiseT / raiseNeed(), 0, 1) : null,
    cursorLabel: idle ? (app.raiseT > 0 ? '保持…' : '') : app.meterKind === 'steady' && inp.steady ? '穩！' : '',
    reduceFlash: opts.reduceFlash,
  };
  renderer.draw({ mode: app.mode, session: app.mode === 'boot' ? null : app.session, phases, hand: app.hand, tSec: now, ui });
  if (!$('cam').classList.contains('hidden')) renderer.drawCam(app.mouse ? null : $('video'), app.hand, zoneSel.zone, !app.mouse && app.mode === 'session' && !inp.present, ui.rich);
  if (app.mode === 'session') {
    drawLive(inp);
    updateTopbar();
  }
  if (!$('debug').classList.contains('hidden')) drawDebug(inp);
}

const raiseNeed = () => (app.mouse ? 1.2 : 0.7);

function drawLive(inp) {
  const s = app.session;
  if (social) {
    const sc = Math.floor(s.score / 10) * 10;
    if (sc !== app.shownScore) {
      $('score').textContent = sc.toLocaleString();
      app.shownScore = sc;
    }
    const combo = s.opts.feedback === 'rich' && s.combo >= 2 ? `連擊 ${s.combo}　×${s.mult.toFixed(1)}` : '';
    if ($('combo').textContent !== combo) $('combo').textContent = combo;
  }
  if (s.opts.feedback !== 'rich') return;
  const amp = app.meterKind === 'amp';
  const lbl = amp ? '力道' : '穩定度';
  if ($('meterLbl').textContent !== lbl) $('meterLbl').textContent = lbl;
  $('meterFill').style.transform = `scaleX(${app.meter.toFixed(3)})`;
  const ok = app.meter >= 0.5;
  $('meter').classList.toggle('ok', ok);
  const msg = !inp.present ? '找不到手' : ok ? (amp ? '夠大！' : '很穩！') : inp.beating ? (amp ? '還不夠' : '還不夠穩') : '開始揮拍';
  if ($('meterMsg').textContent !== msg) $('meterMsg').textContent = msg;
}

function bumpScore() {
  const el = $('score');
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

function tickIdle(now, inp) {
  if (app.needClear) {
    if (!inp.present || app.mouse) app.needClear = false;
    return;
  }
  const up = inp.present && (app.mouse || app.hand.wristY < 0.8);
  app.raiseT = up ? app.raiseT + 1 / 60 : 0;
  if (app.raiseT > raiseNeed()) return startSession();
  app.nextStray -= 1 / 60;
  if (app.nextStray <= 0) {
    app.nextStray = 7 + Math.random() * 6;
    const id = audio.stray();
    if (id) renderer.stray = { id, until: now + 0.9 };
  }
}

function sessionTime(now) {
  return now - app.sessionT0 - app.pauseAccum;
}

function tickSession(now, inp) {
  const s = app.session;
  if (app.forceAssist && !s.assist) {
    s.assist = true;
    s.log('assist_on', '', '', 'manual');
  }
  s.update(sessionTime(now), inp);

  const rich = s.opts.feedback === 'rich';
  const clickOn = opts.click !== false;
  for (const fx of s.fx.splice(0)) {
    if (fx.type === 'beat') {
      renderer.beat(inp.amp, inp.steady);
      if (rich && clickOn) audio.tick(inp.steady, s.playing ? s.gain : 0);
    } else if (fx.type === 'chord') audio.chord();
    else if (fx.type === 'start') audio.restart();
    else if (fx.type === 'announce') audio.blip();
    else if (fx.type === 'hello') audio.hello(fx.player);
    else if (fx.type === 'focus') {
      if (rich && s.challenge && fx.zone >= 0) audio.select(fx.zone);
    } else if (fx.type === 'combo') {
      if (rich && social) {
        audio.combo();
        renderer.popup(`連擊 ${fx.combo}！`, { color: '#5fd38d' });
      }
    } else if (fx.type === 'tamed') {
      audio.ding();
      renderer.doFlash('#5fd38d');
      if (rich) {
        renderer.celebrate(fx.player);
        if (social && fx.points) {
          renderer.popup(`+${fx.points}`, { player: fx.player, color: '#f2c14e', big: true });
          bumpScore();
        } else renderer.popup('✓', { player: fx.player, color: '#5fd38d', big: true });
      }
    } else if (fx.type === 'missed') {
      if (rich) {
        audio.fail();
        renderer.popup('✗', { player: fx.player, color: '#ff4d3d', big: true });
      }
    } else if (fx.type === 'rebel') renderer.doFlash('#ff4d3d');
    else if (fx.type === 'assist') $('banner').classList.remove('hidden');
    else if (fx.type === 'abort') return goIdle();
    else if (fx.type === 'tutorial_exit') return afterTutorial();
    else if (fx.type === 'result') return showResult(now);
  }
  $('banner').textContent = '輔助模式：樂團會幫你穩住拍子';
  $('banner').classList.toggle('hidden', !s.assist);

  const dots = $('dots').children;
  const step = s.phase.startsWith('tutorial') ? Number(s.phase.slice(-1)) : 9;
  for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('on', step > i + 1);
  $('dots').classList.toggle('hidden', !s.phase.startsWith('tutorial') && s.playTime > 2);

  const ev = s.challenge;
  const full = s.opts.tutorial === 'full';
  if (rich && !inp.present && s.absentFor > 0.6 && !s.assist && !app.mouse) setText('👋 找不到你的手', '把手舉到鏡頭前，看右下角的畫面');
  else if (s.phase === 'tutorial1') setText('① 上下揮動你的手', app.mouse ? '上下移動滑鼠，或按空白鍵' : '像指揮一樣打拍子，樂團就會出聲');
  else if (s.phase === 'tutorial2' && full) {
    const p = s.players.find((q) => q.zone === s.tutTarget);
    setText(`② 把手移到${['左邊', '中間', '右邊'][p.zone]}`, `點名${p.inst}「${p.name}」——移到誰那邊，就是在管誰`);
  } else if (s.phase === 'tutorial2') setText('② 把手移到左邊', '點名小提琴「阿急」——移到誰那邊，就是在管誰');
  else if (s.phase === 'tutorial3') {
    const pr = s.practice;
    if (pr.endT !== null) setText(pr.outcome === 'tamed' ? '就是這樣！正式開始' : '沒關係，正式開始！', '誰的紅條冒出來，就移過去管他');
    else if (s.player(pr.player).correcting) setText('③ 很好，保持住！', '紅條正在下降');
    else setText('③ 練習：阿急搶拍了！', '手留在左邊穩穩揮拍，把紅條壓下去');
  } else if (s.phase === 'finale') setText('大動作，推向高潮！', '');
  else if (inp.hold) setText('全團停止！', '放開拳頭繼續');
  else if (ev) {
    const p = s.player(ev.player);
    if (p.correcting) setText(`${p.name} 正在聽你的！`, '保持住');
    else setText(`${p.name} 不聽話了！`, '誰亂跑，就把手移過去管他');
  } else if (s.playTime < CFG.warmup - CFG.announceLead) setText('很好！樂團跟著你的拍子', '揮快就快、揮慢就慢');
  else setText('穩穩地揮拍', '');
}

function afterTutorial() {
  audio.silence();
  toast('教學完成！可以開始演出了', 'ok');
  goLobby('menu');
}

function showResult(now) {
  const s = app.session;
  const prev = Store.controlRates();
  Store.saveSession(s);
  audio.fanfare();
  renderer.doFlash('#f2c14e');
  const r = s.result;
  $('rate').textContent = Math.round(r.controlRate * 100) + '%';
  $('title').textContent = r.titleInfo.name;
  $('titleEn').textContent = r.titleInfo.en;
  $('titleDesc').textContent = r.titleInfo.desc;
  $('comments').replaceChildren(
    ...r.comments.map((c) => {
      const li = document.createElement('li');
      li.style.setProperty('--c', PLAYERS.find((p) => p.id === c.player).color);
      const b = document.createElement('b');
      b.textContent = c.name;
      li.append(b, c.text);
      return li;
    }),
  );
  $('best').textContent = r.best ? `本場最佳瞬間：${r.best.tamedT.toFixed(1)} 秒就把「${s.player(r.best.player).name}」管回來` : '';
  $('code').textContent = `場次碼 ${s.id.slice(-3).toUpperCase()}`;
  $('rank').textContent = social && prev.length >= 5 ? `你的管控率勝過今天 ${Math.round((prev.filter((x) => x < r.controlRate).length / prev.length) * 100)}% 的指揮（共 ${prev.length + 1} 位）` : '';
  $('resultBoard').classList.toggle('hidden', !social);
  $('challengeBtn')?.classList.add('hidden');
  $('challengeResult').classList.add('hidden');
  app.lastRun = null;
  document.querySelector('#result .cols').classList.toggle('single', !social);
  if (social) {
    $('finalScore').textContent = r.score.toLocaleString();
    if (s.assist) {
      $('nick').textContent = '輔助模式的場次不列入排行榜';
      renderBoard($('resultList'), board.top(5, s.song), null);
    } else {
      const res = board.add({ score: r.score, rate: r.controlRate, title: r.titleInfo.name, mouse: s.opts.inputMode !== 'camera', song: s.song });
      const b = document.createElement('b');
      b.textContent = res.entry.name;
      $('nick').replaceChildren('你的代號 ', b, `　第 ${res.rank} 名／今日 ${res.total} 位`);
      renderBoard($('resultList'), board.top(5, s.song), res.entry, res.rank);
      app.lastRun = { song: s.song, difficulty: s.opts.difficulty, seed: s.opts.seed, score: r.score, name: res.entry.name };
      $('challengeBtn')?.classList.remove('hidden');
      if (sameSetup(challenge, app.lastRun)) {
        const v = judge(challenge, r.score);
        const gap = Math.abs(Math.round(r.score) - challenge.score).toLocaleString();
        $('challengeResult').textContent = v === 'win' ? `你贏了 ${challenge.name}！多 ${gap} 分` : v === 'tie' ? `和 ${challenge.name} 同分，平手！` : `差 ${gap} 分，輸給 ${challenge.name}，再挑戰一次？`;
        $('challengeResult').classList.remove('hidden');
      }
    }
  }
  $('side').classList.add('hidden');
  $('cam').classList.add('hidden');
  $('result').classList.remove('hidden');
  $('dots').classList.add('hidden');
  setText('', '');
  setBodyMode('result');
  app.resultUntil = now + CFG.resultHold;
  $('autoReturn')?.style.setProperty('--p', '1');
  if ($('autoReturnSec')) $('autoReturnSec').textContent = String(Math.ceil(CFG.resultHold));
}

function drawDebug(inp) {
  const s = app.session;
  const f = (x, d = 2) => (x === null || x === undefined ? '-' : Number(x).toFixed(d));
  const lines = [
    `mode ${app.mode}${s ? ' / ' + s.phase : ''}   input ${app.mouse ? 'mouse' : 'camera'} (${tracker.delegate})`,
    `song ${lobby.song}  cond ${opts.condition}  diff ${opts.difficulty}  seed ${opts.seed}  trumpet ${opts.trumpet ? 'on' : 'off'}`,
    `tut ${opts.tutorial}  fb ${opts.feedback}  ${social ? '展場' : 'PILOT（無分數／排行榜）'}  score ${s ? Math.round(s.score) : '-'}  combo ${s ? s.combo : '-'}`,
    `FPS ${f(inp.fps, 0)}  conf ${f(inp.confidence)}  present ${inp.present}  hand ${f(app.hand.size, 3)}`,
    `bpm ${f(inp.bpm, 0)}  cv ${f(beatDet.cv)}  amp ${f(inp.amp)}  steady ${inp.steady}  raised ${inp.raised}`,
    `zone ${inp.zone}  fist ${inp.hold}  samples ${audio.usingSamples ? 'VSCO' : 'synth 備援'}`,
    `Kalman bpm ${f(beatDet.kalman.bpm, 0)}  個人抖動 ${f(beatDet.kalman.jitter, 3)}  凍結 ${f(app.personalCv, 3)}  穩定門檻 ${f(app.cvMax)}`,
  ];
  if (s) {
    lines.push(`t ${f(s.t, 1)}  play ${f(s.playTime, 1)}  bpm ${f(s.bpm, 0)}  gain ${f(s.gain)}  assist ${s.assist}  progress ${f(s.progress)}`);
    for (const p of s.players) lines.push(`${p.id.padEnd(7)} r ${f(p.r)} c ${f(p.c)} o ${f(p.o, 0).padStart(4)}ms dev ${f(p.tempoDev * 100, 0)}% ${p.rebelling ? 'REBEL' : ''}${p.correcting ? ' ✔' : ''}`);
  }
  lines.push(`已存 ${Store.count()} 場`);
  $('dbgText').textContent = lines.join('\n');
}

if (qs.get('debug') === '1') $('debug').classList.remove('hidden');
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(() => {});
requestAnimationFrame(frame);
