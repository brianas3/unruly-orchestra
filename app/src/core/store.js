// 研究 log：只存匿名編號、事件與統計，不存任何影像。
// 存在瀏覽器 localStorage，由工作人員在除錯層匯出成 CSV。
const K_SUM = 'uo_summary_v1';
const K_EVT = 'uo_events_v1';

export const SUMMARY_COLS =
  'session_id,participant_id,condition,order_index,difficulty,seed,started_at,duration_s,n_events,n_tamed_5s,control_rate,mean_rt_s,rt_violin,rt_cello,rt_trumpet,outcome_violin,outcome_cello,outcome_trumpet,mis_select_rate,mean_confidence,mean_fps,beat_cv,assist_used,input_mode,title,score,max_combo,tutorial_mode,tutorial_s,practice_outcome,feedback_level,score_shown,build_version,song'.split(',');
export const EVENT_COLS = 'session_id,participant_id,condition,difficulty,seed,t_ms,event,player,value,extra'.split(',');

const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k) || '[]');
  } catch {
    return [];
  }
};

const esc = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (cols, rows) => [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n';

export function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const stamp = () => new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);

export const Store = {
  summaries: () => read(K_SUM),
  events: () => read(K_EVT),
  count: () => read(K_SUM).length,
  controlRates: () => read(K_SUM).map((s) => Number(s.control_rate)).filter((x) => !Number.isNaN(x)),

  saveSession(session) {
    const o = session.opts;
    const rows = session.events.map((e) => ({ session_id: session.id, participant_id: o.pid, condition: o.condition, difficulty: o.difficulty, seed: o.seed, ...e }));
    const sums = read(K_SUM);
    sums.push(session.summary);
    try {
      localStorage.setItem(K_SUM, JSON.stringify(sums));
      localStorage.setItem(K_EVT, JSON.stringify(read(K_EVT).concat(rows)));
    } catch (e) {
      // 容量滿了：先把事件自動匯出再清空，確保資料不遺失
      console.warn('localStorage 已滿，自動匯出 events', e);
      download(`events_autosave_${stamp()}.csv`, toCsv(EVENT_COLS, read(K_EVT).concat(rows)));
      localStorage.setItem(K_EVT, '[]');
      localStorage.setItem(K_SUM, JSON.stringify(sums));
    }
  },

  exportAll() {
    const s = stamp();
    download(`summary_${s}.csv`, toCsv(SUMMARY_COLS, read(K_SUM)));
    setTimeout(() => download(`events_${s}.csv`, toCsv(EVENT_COLS, read(K_EVT))), 400);
  },

  clear() {
    localStorage.removeItem(K_SUM);
    localStorage.removeItem(K_EVT);
  },
};
