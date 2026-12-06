// Lobby screens: menu / songs / board / settings / howto.
// Owns DOM wiring for #lobby; game loop stays in main.js.
import { SONGS, DEFAULT_SONG, songById } from '../core/songs.js';
import { BUILD } from '../config.js';

const SETTINGS_KEY = 'uo_settings_v1';
const LEVEL_LABEL = { 1: '簡單', 2: '標準', 3: '困難' };
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const fill = (root, map) => {
  for (const [k, v] of Object.entries(map)) {
    const el = root.querySelector(`[data-f="${k}"]`);
    if (el) el.textContent = v;
  }
};

const loadSettings = () => {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

const saveSettings = (s) => {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch (e) {
    console.warn('設定寫入失敗', e);
  }
};

/**
 * @param {{
 *   audio: import('../audio/engine.js').AudioEngine,
 *   board: import('../core/leaderboard.js').Leaderboard,
 *   opts: object,
 *   getMouse: () => boolean,
 *   setMouse: (on: boolean) => void,
 *   isPilot: () => boolean,
 *   onStart: () => void,
 *   onTutorial: () => void,
 *   onSongChange: (id: string) => void,
 *   toast: (text: string, tone?: string) => void,
 *   confirm: (title: string, text: string, tone?: string) => Promise<boolean>,
 * }} api
 */
export function createLobby(api) {
  const state = {
    screen: 'title',
    song: songById(api.opts.song || DEFAULT_SONG).id,
    lbSong: songById(api.opts.song || DEFAULT_SONG).id,
    lbScope: 'today', // 'today' 今日榜｜'all' 跨日歷史榜
    previewId: null,
    settings: {
      master: 80,
      music: 80,
      sfx: 70,
      click: true,
      flash: false,
      ...loadSettings(),
    },
  };

  // Apply URL / saved difficulty & tutorial into opts once
  const saved = state.settings;
  if ([1, 2, 3].includes(Number(saved.difficulty))) api.opts.difficulty = Number(saved.difficulty);
  if (['full', 'short'].includes(saved.tutorial)) {
    api.opts.tutorial = saved.tutorial;
    api.opts._tutLocked = true;
  }
  api.opts.click = saved.click !== false;
  api.opts.reduceFlash = !!saved.flash;

  const setMode = (mode) => {
    document.body.dataset.mode = mode;
  };

  const showScreen = (name) => {
    state.screen = name;
    for (const el of document.querySelectorAll('#lobby .screen')) {
      el.classList.toggle('active', el.dataset.screen === name || (name === 'title' && el.id === 'boot'));
    }
    if (name !== 'songs') stopPreview();
    if (name === 'songs') renderSongs();
    if (name === 'board') renderBoard();
    if (name === 'settings') syncSettingsUI();
    if (name === 'menu') refreshMenuMeta();
  };

  const songMetaLine = (sg) => `${sg.bpm} BPM · ${LEVEL_LABEL[sg.level] || ''} · ${sg.composer}`;

  const refreshMenuMeta = () => {
    const sg = songById(state.song);
    $('menuSong').textContent = sg.title;
    $('menuSongMeta').textContent = ` · ${songMetaLine(sg)}`;
    $('versionMenu').textContent = `v${BUILD}`;
    document.body.dataset.input = api.getMouse() ? 'mouse' : 'camera';
  };

  const refreshStandbyMeta = () => {
    const sg = songById(state.song);
    $('standbySong').textContent = sg.title;
    $('standbySongMeta').textContent = songMetaLine(sg);
    $('songTitle').textContent = sg.title;
    $('songSub').textContent = `${sg.bpm} BPM`;
  };

  const stopPreview = () => {
    api.audio.stopPreview();
    state.previewId = null;
    for (const btn of document.querySelectorAll('.song-preview.playing')) {
      btn.classList.remove('playing');
      btn.setAttribute('aria-pressed', 'false');
    }
  };

  const renderSongs = () => {
    const list = $('songList');
    const tpl = $('tplSong');
    list.replaceChildren();
    SONGS.forEach((sg, i) => {
      const node = tpl.content.firstElementChild.cloneNode(true);
      node.dataset.song = sg.id;
      node.classList.toggle('selected', sg.id === state.song);
      const secs = Math.round((sg.bars * sg.beatsPerBar * 60) / sg.bpm);
      const best = api.board.best(sg.id);
      fill(node, {
        no: String(i + 1).padStart(2, '0'),
        title: sg.title,
        titleEn: sg.titleEn,
        composer: sg.composer,
        bpm: String(sg.bpm),
        length: `${sg.bars} 小節 · 約 ${secs} 秒`,
        difficultyLabel: LEVEL_LABEL[sg.level],
        blurb: sg.blurb,
        best: best ? best.score.toLocaleString() : '—',
        pickLabel: `選擇 ${sg.title}`,
      });
      node.querySelector('.pips').dataset.level = String(sg.level);
      node.querySelector('.song-pick').setAttribute('aria-checked', sg.id === state.song ? 'true' : 'false');
      list.append(node);
    });
    $('songPicked').textContent = songById(state.song).title;
  };

  const renderBoard = () => {
    const tabs = $('lbTabs');
    const tplTab = $('tplTab');
    tabs.replaceChildren();
    for (const sg of SONGS) {
      const btn = tplTab.content.firstElementChild.cloneNode(true);
      btn.dataset.song = sg.id;
      btn.classList.toggle('selected', sg.id === state.lbSong);
      btn.setAttribute('aria-selected', sg.id === state.lbSong ? 'true' : 'false');
      fill(btn, { label: sg.title });
      tabs.append(btn);
    }
    const all = state.lbScope === 'all';
    const rows = all ? api.board.history(state.lbSong).slice(0, 10) : api.board.top(10, state.lbSong);
    $('boardH').textContent = all ? '歷史排行榜' : '今日排行榜';
    const scopeBtn = $('lbScopeBtn');
    if (scopeBtn) {
      scopeBtn.setAttribute('aria-pressed', all ? 'true' : 'false');
      scopeBtn.querySelector('span').textContent = all ? '看今日榜' : '看歷史榜';
    }
    const list = $('lbList');
    const tpl = $('tplRank');
    list.replaceChildren();
    rows.forEach((r, i) => {
      const li = tpl.content.firstElementChild.cloneNode(true);
      li.dataset.rank = String(i + 1);
      li.classList.toggle('is-mouse', !!r.mouse);
      fill(li, {
        rank: String(i + 1),
        name: r.name,
        title: r.title || '—',
        rate: `${Math.round((r.rate || 0) * 100)}%`,
        score: r.score.toLocaleString(),
      });
      list.append(li);
    });
    $('lbEmpty').classList.toggle('hidden', rows.length > 0);
    $('lbCount').textContent = rows.length ? `${all ? '近 30 天' : '今日'} ${rows.length} 位` : '';
  };

  const applyVolumes = () => {
    const s = state.settings;
    api.audio.setVolumes({ master: s.master / 100, music: s.music / 100, sfx: s.sfx / 100 });
  };

  const setSlider = (id, value) => {
    const el = $(id);
    if (!el) return;
    el.value = String(value);
    el.style.setProperty('--p', String(value / 100));
    const out = el.parentElement?.querySelector(`output[for="${id}"]`);
    if (out) out.textContent = String(value);
  };

  const syncSettingsUI = () => {
    const s = state.settings;
    setSlider('volMaster', s.master);
    setSlider('volMusic', s.music);
    setSlider('volSfx', s.sfx);
    $('optClick').checked = s.click !== false;
    $('optFlash').checked = !!s.flash;
    $('optFullscreen').checked = !!document.fullscreenElement;
    const diff = document.querySelector(`input[name="difficulty"][value="${api.opts.difficulty}"]`);
    if (diff) diff.checked = true;
    const inp = document.querySelector(`input[name="input"][value="${api.getMouse() ? 'mouse' : 'camera'}"]`);
    if (inp) inp.checked = true;
    const tut = document.querySelector(`input[name="tutorial"][value="${api.opts.tutorial}"]`);
    if (tut) tut.checked = true;
    $('version').textContent = `版本 ${BUILD}`;
  };

  const persistSettings = () => {
    saveSettings({
      ...state.settings,
      difficulty: api.opts.difficulty,
      tutorial: api.opts.tutorial,
    });
  };

  // ---- public API ----
  const lobby = {
    state,
    get song() {
      return state.song;
    },
    setSong(id) {
      state.song = songById(id).id;
      state.lbSong = state.song;
      api.opts.song = state.song;
      refreshMenuMeta();
      refreshStandbyMeta();
      api.onSongChange(state.song);
    },
    show(screen = 'menu') {
      stopPreview();
      setMode(screen === 'title' ? 'boot' : 'lobby');
      showScreen(screen);
      refreshMenuMeta();
      refreshStandbyMeta();
    },
    refreshStandbyMeta,
    refreshMenuMeta,
    applyVolumes,
    stopPreview,
    renderBoard,
    /** Call once after DOM ready */
    bind() {
      // Navigation
      document.addEventListener('click', (e) => {
        const nav = e.target.closest?.('[data-nav]');
        if (nav && (document.body.dataset.mode === 'lobby' || document.body.dataset.mode === 'boot' || document.body.dataset.mode === 'result' || document.body.dataset.mode === 'idle')) {
          const to = nav.dataset.nav;
          if (to === 'menu' || to === 'songs' || to === 'board' || to === 'settings' || to === 'howto') {
            e.preventDefault();
            if (document.body.dataset.mode === 'result' || document.body.dataset.mode === 'idle') {
              // Handled by main via callbacks on specific buttons; still allow standby back
            }
            if (document.body.dataset.mode === 'lobby' || document.body.dataset.mode === 'boot') {
              api.audio.ui(to === 'menu' ? 'back' : 'move');
              lobby.show(to === 'menu' ? 'menu' : to);
            }
          }
        }
        const act = e.target.closest?.('[data-action]');
        if (act && document.body.dataset.mode === 'lobby') {
          const a = act.dataset.action;
          if (a === 'start') {
            e.preventDefault();
            api.audio.ui('start');
            stopPreview();
            api.onStart();
          } else if (a === 'tutorial') {
            e.preventDefault();
            api.audio.ui('ok');
            stopPreview();
            api.onTutorial();
          }
        }
      });

      // Song pick / preview / confirm (menuStart uses data-action="start" above)
      $('songList')?.addEventListener('click', async (e) => {
        const card = e.target.closest?.('.song-card');
        if (!card) return;
        const id = card.dataset.song;
        const previewBtn = e.target.closest?.('.song-preview');
        if (previewBtn) {
          e.preventDefault();
          if (state.previewId === id) {
            stopPreview();
            api.audio.ui('back');
          } else {
            stopPreview();
            state.previewId = id;
            previewBtn.classList.add('playing');
            previewBtn.setAttribute('aria-pressed', 'true');
            api.audio.ui('ok');
            await api.audio.preview(id);
          }
          return;
        }
        lobby.setSong(id);
        api.audio.ui('move');
        renderSongs();
      });

      $('songConfirmBtn')?.addEventListener('click', () => {
        api.audio.ui('ok');
        stopPreview();
        lobby.show('menu');
        api.toast(`已選《${songById(state.song).title}》`, 'ok');
      });

      $('lbScopeBtn')?.addEventListener('click', () => {
        state.lbScope = state.lbScope === 'all' ? 'today' : 'all';
        api.audio.ui('move');
        renderBoard();
      });

      // Leaderboard tabs
      $('lbTabs')?.addEventListener('click', (e) => {
        const tab = e.target.closest?.('.tab');
        if (!tab) return;
        state.lbSong = tab.dataset.song;
        api.audio.ui('move');
        renderBoard();
      });

      // Settings
      for (const id of ['volMaster', 'volMusic', 'volSfx']) {
        $(id)?.addEventListener('input', (e) => {
          const v = Number(e.target.value);
          const key = id === 'volMaster' ? 'master' : id === 'volMusic' ? 'music' : 'sfx';
          state.settings[key] = v;
          setSlider(id, v);
          applyVolumes();
          persistSettings();
        });
      }
      document.querySelectorAll('[data-step][data-for]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.for;
          const step = Number(btn.dataset.step);
          const el = $(id);
          if (!el) return;
          const v = clamp(Number(el.value) + step, 0, 100);
          el.value = String(v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          api.audio.ui('move');
        });
      });
      $('optClick')?.addEventListener('change', () => {
        state.settings.click = $('optClick').checked;
        api.opts.click = state.settings.click;
        persistSettings();
        api.audio.ui('ok');
      });
      $('optFlash')?.addEventListener('change', () => {
        state.settings.flash = $('optFlash').checked;
        api.opts.reduceFlash = state.settings.flash;
        document.body.dataset.flash = state.settings.flash ? 'reduced' : '';
        persistSettings();
      });
      $('optFullscreen')?.addEventListener('change', async () => {
        try {
          if ($('optFullscreen').checked) await document.documentElement.requestFullscreen?.();
          else if (document.fullscreenElement) await document.exitFullscreen();
        } catch (e) {
          api.toast('無法切換全螢幕', 'warn');
          $('optFullscreen').checked = !!document.fullscreenElement;
        }
      });
      document.addEventListener('fullscreenchange', () => {
        if ($('optFullscreen')) $('optFullscreen').checked = !!document.fullscreenElement;
      });

      document.querySelectorAll('input[name="difficulty"]').forEach((el) => {
        el.addEventListener('change', () => {
          if (!el.checked) return;
          api.opts.difficulty = Number(el.value);
          persistSettings();
          api.audio.ui('ok');
        });
      });
      document.querySelectorAll('input[name="input"]').forEach((el) => {
        el.addEventListener('change', () => {
          if (!el.checked) return;
          api.setMouse(el.value === 'mouse');
          refreshMenuMeta();
          api.audio.ui('ok');
        });
      });
      document.querySelectorAll('input[name="tutorial"]').forEach((el) => {
        el.addEventListener('change', () => {
          if (!el.checked) return;
          api.opts.tutorial = el.value;
          api.opts._tutLocked = true;
          persistSettings();
          api.audio.ui('ok');
        });
      });

      $('clearBoardBtn')?.addEventListener('click', async () => {
        const ok = await api.confirm('清除排行榜？', '會清掉這台電腦上今日與歷史的所有排行紀錄，研究 CSV 不會被刪除。', 'danger');
        if (!ok) return;
        api.board.clear();
        renderBoard();
        api.toast('已清除排行榜', 'ok');
        api.audio.ui('ok');
      });

      // Initial volumes (after audio.init, main will call applyVolumes again)
      applyVolumes();
      document.body.dataset.flash = api.opts.reduceFlash ? 'reduced' : '';
      $('version').textContent = `版本 ${BUILD}`;
      $('versionMenu').textContent = `v${BUILD}`;
    },
  };

  return lobby;
}

/** Toast helper shared with main */
export function toast(text, tone = 'ok') {
  const host = $('toasts');
  const node = $('tplToast').content.firstElementChild.cloneNode(true);
  node.dataset.tone = tone;
  fill(node, { text });
  host.append(node);
  setTimeout(() => {
    node.classList.add('leaving');
    setTimeout(() => node.remove(), 280);
  }, 2600);
}

/** Promise-based confirm dialog */
export function confirmDialog(title, text, tone = '') {
  return new Promise((resolve) => {
    const box = $('confirm');
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    box.dataset.tone = tone || '';
    box.classList.add('open');
    const done = (ok) => {
      box.classList.remove('open');
      $('confirmOk').onclick = null;
      $('confirmCancel').onclick = null;
      resolve(ok);
    };
    $('confirmOk').onclick = () => done(true);
    $('confirmCancel').onclick = () => done(false);
  });
}

/** Curtain transition helper */
export function withCurtain(fn) {
  return new Promise((resolve) => {
    const body = document.body;
    const curtain = $('curtain');
    const finish = async () => {
      try {
        await fn();
      } finally {
        body.dataset.curtain = 'open';
        resolve();
      }
    };
    if (!curtain || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    body.dataset.curtain = 'closed';
    const onEnd = (e) => {
      if (e.target !== curtain && e.target?.parentElement !== curtain) return;
      curtain.removeEventListener('transitionend', onEnd);
      finish();
    };
    curtain.addEventListener('transitionend', onEnd);
    setTimeout(() => {
      curtain.removeEventListener('transitionend', onEnd);
      finish();
    }, 700);
  });
}

/** Hand-dwell selection for lobby buttons */
export function createDwell(cursorEl) {
  let target = null;
  let progress = 0;
  let fired = null;
  const NEED = 0.85; // ~0.85s at 60fps with +1/60

  return {
    reset() {
      if (target) {
        target.classList.remove('dwell-on', 'dwell-done');
        target.style.removeProperty('--dwell');
      }
      target = null;
      progress = 0;
      fired = null;
      cursorEl.classList.remove('on', 'dwelling', 'done');
      cursorEl.style.setProperty('--dwell', '0');
    },
    update(present, x, y, enabled) {
      if (!enabled || !present) {
        this.reset();
        return;
      }
      cursorEl.classList.add('on');
      cursorEl.style.setProperty('--x', `${x * innerWidth}px`);
      cursorEl.style.setProperty('--y', `${y * innerHeight}px`);
      const hit = document.elementFromPoint(x * innerWidth, y * innerHeight)?.closest?.('.dwell');
      if (!hit || hit.disabled || hit.getAttribute('aria-disabled') === 'true') {
        if (target) {
          target.classList.remove('dwell-on', 'dwell-done');
          target.style.removeProperty('--dwell');
        }
        target = null;
        progress = 0;
        fired = null;
        cursorEl.classList.remove('dwelling', 'done');
        cursorEl.style.setProperty('--dwell', '0');
        return;
      }
      if (hit !== target) {
        if (target) {
          target.classList.remove('dwell-on', 'dwell-done');
          target.style.removeProperty('--dwell');
        }
        target = hit;
        progress = 0;
        fired = null;
      }
      if (fired === target) return;
      progress = Math.min(1, progress + 1 / 60 / NEED);
      target.classList.add('dwell-on');
      target.style.setProperty('--dwell', String(progress));
      cursorEl.classList.add('dwelling');
      cursorEl.style.setProperty('--dwell', String(progress));
      if (progress >= 1) {
        fired = target;
        target.classList.add('dwell-done');
        cursorEl.classList.add('done');
        target.click();
        setTimeout(() => {
          cursorEl.classList.remove('done');
          if (target) {
            target.classList.remove('dwell-done', 'dwell-on');
            target.style.removeProperty('--dwell');
          }
          progress = 0;
        }, 320);
      }
    },
  };
}
