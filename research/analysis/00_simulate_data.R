#!/usr/bin/env Rscript
# 00_simulate_data.R ── 產生「假資料」來測試分析管線
#
# !!! 這裡的資料全部是亂數產生的，裡面的條件差異是我們自己寫進去的假設值，
# !!! 用它跑出來的任何 p 值、效果量、圖都「不是」研究結果，不可放上海報或報告。
#
# 用法：Rscript 00_simulate_data.R
# 輸出：research/data/simulated/pilot/   pilot_events.csv、pilot_summary.csv、pilot_survey.csv
#       research/data/simulated/exhibit/ exhibit_events.csv、exhibit_summary.csv、exhibit_survey.csv

args_all <- commandArgs(FALSE)
f <- sub("^--file=", "", args_all[grep("^--file=", args_all)])
ANALYSIS_DIR <- if (length(f)) dirname(normalizePath(f)) else getwd()
OUT_DIR <- file.path(dirname(ANALYSIS_DIR), "data", "simulated")
dir.create(file.path(OUT_DIR, "pilot"),   recursive = TRUE, showWarnings = FALSE)
dir.create(file.path(OUT_DIR, "exhibit"), recursive = TRUE, showWarnings = FALSE)

set.seed(20261112)

# ---- 模擬用的「假設真值」（隨便設的，僅為了讓管線有東西可以算） ----------------
SIM <- list(
  rt_median_B   = 2.6,    # B 條件糾正反應時間中位數（秒）
  rt_logdiff_A  = -0.22,  # A 相對 B 的 log RT 差（A 較快）
  rt_logdiff_o2 = -0.10,  # 第二場的練習效果
  rt_sd_person  = 0.25,
  rt_sd_event   = 0.35,
  settle_median = 1.4,    # correct_start → tamed 的秒數中位數
  q_shift_A     = c(q_control = 0.7, q_predict = 1.1, q_fun = 0.2, q_confidence = 0.5, q_frustration = -0.4)
)

# 固定叛亂腳本：大提琴 → 小提琴 → 小號，每起約 12 秒。
# start_ms 是「從暖身開始（= tutorial_done）起算」的毫秒數，不是從 session_start 起算；
# 教學結束時手停在左邊（小提琴），所以第一起排大提琴，避免小提琴自動過關。
REBELS <- data.frame(
  player   = c("cello", "violin", "trumpet"),
  start_ms = c(5000, 17000, 29000),
  max_dev  = c(0.15, 0.18, 0.22),
  stringsAsFactors = FALSE
)
WINDOW_MS <- 12000

title_for <- function(rate, outcome_trumpet) {
  if (rate >= 0.99) "鐵腕指揮家"
  else if (outcome_trumpet == "ignored") "慈父型指揮家"
  else if (rate >= 0.6) "馴獸師指揮家"
  else if (rate >= 0.3) "見習指揮家"
  else "被樂團帶著走"
}

ev_row <- function(t_ms, event, player = "", value = NA, extra = "") {
  data.frame(t_ms = round(t_ms), event = event, player = player,
             value = value, extra = as.character(extra), stringsAsFactors = FALSE)
}

# ---- 模擬一場 ---------------------------------------------------------------
sim_session <- function(session_id, pid, cond, order_index, difficulty, seed,
                        person_rt = 0, started_at, input_mode = "camera",
                        assist = FALSE, abort_at_ms = NA) {
  ev <- list(ev_row(0, "session_start"))
  t_tut <- runif(1, 7000, 11000)
  ev[[length(ev) + 1]] <- ev_row(t_tut, "tutorial_done")
  ev[[length(ev) + 1]] <- ev_row(t_tut - 1500, "focus_change", "violin")   # 教學第 2 步：手移到左邊

  n_focus <- 0; n_mis <- 0
  rt <- setNames(rep(NA_real_, 3), REBELS$player)
  outcome <- setNames(rep(NA_character_, 3), REBELS$player)
  diff_shift <- c(-0.10, 0, 0.12)[difficulty]

  for (i in seq_len(nrow(REBELS))) {
    p <- REBELS$player[i]; t0 <- t_tut + REBELS$start_ms[i]; t_end <- t0 + WINDOW_MS
    if (cond == "A") ev[[length(ev) + 1]] <- ev_row(t0 - 1000, "announce", p)
    ev[[length(ev) + 1]] <- ev_row(t0, "rebel_start", p, REBELS$max_dev[i] * c(0.8, 1, 1.25)[difficulty])
    t_on <- t0 + runif(1, 600, 1500)
    ev[[length(ev) + 1]] <- ev_row(t_on, "deviation_onset", p)

    # 小號有一定機率被「放任」
    p_ignore <- if (p == "trumpet") 0.15 else 0.04
    if (runif(1) < p_ignore) {
      outcome[p] <- "ignored"
      ev[[length(ev) + 1]] <- ev_row(t_end, "rebel_end", p, NA, "ignored")
      next
    }
    # 誤選
    p_mis <- if (cond == "A") 0.15 else 0.30
    if (runif(1) < p_mis) {
      wrong <- sample(setdiff(REBELS$player, p), 1)
      t_m <- t_on + runif(1, 300, 900)
      ev[[length(ev) + 1]] <- ev_row(t_m, "focus_change", wrong)
      ev[[length(ev) + 1]] <- ev_row(t_m + 50, "mis_select", wrong)
      n_focus <- n_focus + 1; n_mis <- n_mis + 1
    }
    this_rt <- exp(log(SIM$rt_median_B) + (cond == "A") * SIM$rt_logdiff_A +
                     (order_index == 2) * SIM$rt_logdiff_o2 + diff_shift + person_rt +
                     rnorm(1, 0, SIM$rt_sd_event))
    this_rt <- max(this_rt, 0.5)
    t_corr <- t_on + this_rt * 1000
    if (t_corr > t_end - 500) {          # 來不及開始糾正
      outcome[p] <- "ignored"
      ev[[length(ev) + 1]] <- ev_row(t_end, "rebel_end", p, NA, "ignored")
      next
    }
    ev[[length(ev) + 1]] <- ev_row(t_corr - runif(1, 350, 600), "focus_change", p)
    n_focus <- n_focus + 1
    ev[[length(ev) + 1]] <- ev_row(t_corr, "correct_start", p, round(this_rt, 3))
    rt[p] <- this_rt
    settle <- exp(log(SIM$settle_median) + rnorm(1, 0, 0.4))
    t_tamed <- t_corr + settle * 1000
    tamed_s <- (t_tamed - t_on) / 1000
    if (t_tamed > t_end) {
      outcome[p] <- "timeout"
      ev[[length(ev) + 1]] <- ev_row(t_end, "rebel_end", p, NA, "timeout")
    } else {
      in5 <- as.integer(tamed_s <= 5)
      outcome[p] <- if (in5 == 1) "tamed" else "late"
      ev[[length(ev) + 1]] <- ev_row(t_tamed, "tamed", p, round(tamed_s, 3), in5)
      ev[[length(ev) + 1]] <- ev_row(t_tamed + 30, "rebel_end", p, NA, outcome[p])
      if (runif(1) < 0.6) ev[[length(ev) + 1]] <- ev_row(t_tamed + runif(1, 800, 2000), "focus_change", "none")
    }
  }

  if (assist) ev[[length(ev) + 1]] <- ev_row(t_tut + runif(1, 6000, 30000), "assist_on")
  t_finale <- t_tut + 41000; t_stop <- t_tut + 50000
  ev[[length(ev) + 1]] <- ev_row(t_finale, "finale")
  n_tamed <- sum(outcome == "tamed")
  control_rate <- n_tamed / nrow(REBELS)
  ev[[length(ev) + 1]] <- ev_row(t_stop, "session_end", "", round(control_rate, 4))

  # 拍點：教學後開始，約 96 BPM 上下浮動
  beat_cv <- round(runif(1, 0.05, 0.20), 3)
  t <- t_tut + 300; beats <- list(); bpm <- rnorm(1, 96, 6)
  while (t < t_stop - 500) {
    bpm <- min(max(bpm + rnorm(1, 0, 2.5), 60), 150)
    beats[[length(beats) + 1]] <- ev_row(t, "beat", "", round(bpm, 1))
    t <- t + 60000 / bpm * exp(rnorm(1, 0, beat_cv))
  }
  events <- do.call(rbind, c(ev, beats))
  events <- events[order(events$t_ms), ]
  duration_s <- round(t_stop / 1000, 1)
  if (!is.na(abort_at_ms)) {                         # 中途離開的場次
    events <- events[events$t_ms <= abort_at_ms, ]
    duration_s <- round(abort_at_ms / 1000, 1)
  }
  events <- cbind(session_id = session_id, participant_id = pid, condition = cond,
                  difficulty = difficulty, seed = seed, events, stringsAsFactors = FALSE)

  summary <- data.frame(
    session_id = session_id, participant_id = pid, condition = cond, order_index = order_index,
    difficulty = difficulty, seed = seed, started_at = started_at, duration_s = duration_s,
    n_events = nrow(REBELS), n_tamed_5s = n_tamed, control_rate = round(control_rate, 4),
    mean_rt_s = if (all(is.na(rt))) NA else round(mean(rt, na.rm = TRUE), 3),
    rt_violin = round(rt[["violin"]], 3), rt_cello = round(rt[["cello"]], 3), rt_trumpet = round(rt[["trumpet"]], 3),
    outcome_violin = outcome[["violin"]], outcome_cello = outcome[["cello"]], outcome_trumpet = outcome[["trumpet"]],
    mis_select_rate = if (n_focus == 0) 0 else round(n_mis / n_focus, 3),
    mean_confidence = round(if (input_mode == "mouse") NA else min(0.99, max(0.3, rnorm(1, 0.86, 0.07))), 3),
    mean_fps = round(max(10, rnorm(1, 28, 2.5)), 1),
    beat_cv = beat_cv, assist_used = as.integer(assist), input_mode = input_mode,
    title = title_for(control_rate, outcome[["trumpet"]]),
    stringsAsFactors = FALSE
  )
  list(events = events, summary = summary)
}

likert <- function(x) pmin(7L, pmax(1L, as.integer(round(x))))

sim_survey_row <- function(s, mode, pid, sid, person = 0, ts) {
  a <- as.numeric(s$condition == "A"); perf <- s$control_rate - 0.6
  base <- c(q_control = 4.2, q_predict = 3.8, q_fun = 5.6, q_confidence = 4.3, q_frustration = 3.2)
  perf_w <- c(1.2, 0.5, 0.6, 1.4, -1.2)
  q <- likert(base + a * SIM$q_shift_A + perf * perf_w + person * c(1, 0.8, 0.6, 0.9, -0.7) + rnorm(5, 0, 0.8))
  names(q) <- names(base)
  if (mode == "exhibit") q[c("q_confidence", "q_frustration")] <- NA
  data.frame(timestamp = ts, participant_id = pid, session_id = sid, condition = s$condition, mode = mode,
             q_control = q[["q_control"]], q_predict = q[["q_predict"]], q_fun = q[["q_fun"]],
             q_confidence = q[["q_confidence"]], q_frustration = q[["q_frustration"]],
             comment = "", stringsAsFactors = FALSE)
}

iso <- function(t) format(t, "%Y-%m-%dT%H:%M:%S+08:00")

# ---- 先導：n = 14，每人 A、B 各一場，AB/BA 各 7 人 ---------------------------
n_pilot <- 14
pilot_ev <- list(); pilot_sum <- list(); pilot_srv <- list()
t_clock <- as.POSIXct("2026-12-03 13:00:00", tz = "Asia/Taipei")
comments <- c("泡泡很可愛", "小號好難管", "", "", "一開始不知道手要放哪", "", "想再玩一次", "", "",
              "沒有泡泡的時候會慌, 不知道誰在亂", "", "", "", "")
for (i in seq_len(n_pilot)) {
  pid <- sprintf("P%02d", i)
  seq_i <- if (i %% 2 == 1) c("A", "B") else c("B", "A")   # 奇數 AB、偶數 BA
  person_rt <- rnorm(1, 0, SIM$rt_sd_person); person_q <- rnorm(1, 0, 0.8)
  for (o in 1:2) {
    cond <- seq_i[o]
    sid <- sprintf("%s-%s-o%d-%s", format(t_clock, "%Y%m%d-%H%M%S"), pid, o, cond)
    # P09 的 B 場設成觸發輔助模式，用來測試排除邏輯
    res <- sim_session(sid, pid, cond, o, difficulty = 2, seed = 42, person_rt = person_rt,
                       started_at = iso(t_clock), assist = (pid == "P09" && cond == "B"))
    pilot_ev[[length(pilot_ev) + 1]] <- res$events
    pilot_sum[[length(pilot_sum) + 1]] <- res$summary
    srv <- sim_survey_row(res$summary, "pilot", pid, sid, person_q, iso(t_clock + 75))
    if (cond == "B") srv$comment <- comments[i]
    pilot_srv[[length(pilot_srv) + 1]] <- srv
    t_clock <- t_clock + 150
  }
  t_clock <- t_clock + 360
}

# ---- 展覽：約 80 場，全部條件 A；問卷不是每個人都填，且與遊戲場次無法連結 -----
n_exh <- 80
exh_ev <- list(); exh_sum <- list(); exh_srv <- list()
t_clock <- as.POSIXct("2026-12-17 10:00:00", tz = "Asia/Taipei")
k_srv <- 0
for (i in seq_len(n_exh)) {
  pid <- sprintf("X%03d", i)
  sid <- sprintf("%s-%s", format(t_clock, "%Y%m%d-%H%M%S"), pid)
  u <- runif(1)
  res <- sim_session(sid, pid, "A", 1, difficulty = sample(1:3, 1, prob = c(.3, .5, .2)), seed = 42,
                     person_rt = rnorm(1, 0.1, 0.35), started_at = iso(t_clock),
                     input_mode = if (u < 0.05) "mouse" else "camera",
                     assist = (u >= 0.05 && u < 0.17),
                     abort_at_ms = if (u > 0.95) runif(1, 12000, 40000) else NA)
  if (u > 0.95) {   # 中途離開：summary 以已發生的事件為準
    s <- res$summary; e <- res$events
    done <- e$player[e$event == "rebel_end"]
    for (p in REBELS$player) if (!(p %in% done)) { s[[paste0("outcome_", p)]] <- NA; s[[paste0("rt_", p)]] <- NA }
    s$n_events <- length(done)
    s$n_tamed_5s <- sum(e$event == "rebel_end" & e$extra == "tamed")
    s$control_rate <- if (s$n_events > 0) round(s$n_tamed_5s / s$n_events, 4) else NA
    rts <- unlist(s[paste0("rt_", REBELS$player)]); s$mean_rt_s <- if (all(is.na(rts))) NA else round(mean(rts, na.rm = TRUE), 3)
    s$title <- NA
    res$summary <- s
  }
  exh_ev[[length(exh_ev) + 1]] <- res$events
  exh_sum[[length(exh_sum) + 1]] <- res$summary
  if (u <= 0.95 && runif(1) < 0.8) {
    k_srv <- k_srv + 1
    exh_srv[[length(exh_srv) + 1]] <- sim_survey_row(res$summary, "exhibit", sprintf("E%04d", k_srv), "",
                                                     rnorm(1, 0, 0.8), iso(t_clock + 90))
  }
  t_clock <- t_clock + round(runif(1, 100, 400))
}

# ---- 寫檔 -------------------------------------------------------------------
w <- function(lst, path) {
  d <- do.call(rbind, lst)
  write.csv(d, path, row.names = FALSE, na = "", fileEncoding = "UTF-8")
  cat(sprintf("%-60s %5d 列\n", sub(dirname(OUT_DIR), "", path, fixed = TRUE), nrow(d)))
}
w(pilot_ev,  file.path(OUT_DIR, "pilot",   "pilot_events.csv"))
w(pilot_sum, file.path(OUT_DIR, "pilot",   "pilot_summary.csv"))
w(pilot_srv, file.path(OUT_DIR, "pilot",   "pilot_survey.csv"))
w(exh_ev,    file.path(OUT_DIR, "exhibit", "exhibit_events.csv"))
w(exh_sum,   file.path(OUT_DIR, "exhibit", "exhibit_summary.csv"))
w(exh_srv,   file.path(OUT_DIR, "exhibit", "exhibit_survey.csv"))
writeLines(c("這個資料夾的所有 CSV 都是 research/analysis/00_simulate_data.R 產生的假資料。",
             "條件差異是腳本裡自己設定的假設值，不是研究結果，不可引用。"),
           file.path(OUT_DIR, "這是模擬資料_不可引用.txt"))
cat("模擬資料完成（假資料，不可引用）。\n")
