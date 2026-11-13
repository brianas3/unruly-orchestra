#!/usr/bin/env Rscript
# 01_analyze_pilot.R ── 先導測試（組內設計 A vs B）配對分析
#
# 用法：
#   Rscript 01_analyze_pilot.R                         # 預設讀 research/data/simulated/pilot（假資料）
#   Rscript 01_analyze_pilot.R ../data/pilot           # 換成真實資料
#   Rscript 01_analyze_pilot.R ../data/pilot <session_id>   # 指定時間軸圖要畫哪一場
#
# 分析計畫寫在 research/先導測試流程.md 第 8 節；這支腳本照該計畫執行，請勿看了結果再改。

args_all <- commandArgs(FALSE)
f <- sub("^--file=", "", args_all[grep("^--file=", args_all)])
ANALYSIS_DIR <- if (length(f)) dirname(normalizePath(f)) else getwd()
source(file.path(ANALYSIS_DIR, "_helpers.R"))

# ======================= 可改的參數 =========================================
args <- commandArgs(trailingOnly = TRUE)
DATA_DIR <- if (length(args) >= 1) args[1] else file.path(dirname(ANALYSIS_DIR), "data", "simulated", "pilot")
TIMELINE_SESSION <- if (length(args) >= 2) args[2] else NA   # NA = 自動挑一場「事件最豐富」的 A 場（見第 7 段）
# ============================================================================

SIM <- is_simulated(DATA_DIR)
TAG <- if (SIM) "_SIM" else ""
CAP <- if (SIM) SIM_CAPTION else NULL
message("資料夾：", normalizePath(DATA_DIR), if (SIM) "  ← 模擬資料，結果不可引用" else "")

# ---- 1. 讀檔與整理 ----------------------------------------------------------
summ <- read_all_csv(DATA_DIR, "summary") %>% to_num(SUMMARY_NUM)
srv  <- read_all_csv(DATA_DIR, "survey")  %>% to_num(SURVEY_NUM)
evt  <- read_all_csv(DATA_DIR, "events", required = FALSE)
if (!is.null(evt)) evt <- to_num(evt, EVENTS_NUM)

summ <- summ %>% filter(condition %in% c("A", "B"))
srv  <- srv  %>% filter(condition %in% c("A", "B"), is.na(mode) | mode == "pilot")

# 同一人同一條件若有多列：summary 取最早一場、問卷取最後一筆，並提醒
dup_s <- summ %>% count(participant_id, condition) %>% filter(n > 1)
if (nrow(dup_s) > 0) warning("summary 有重複的 受試者×條件：", paste(dup_s$participant_id, dup_s$condition, collapse = ", "), "（取最早一場）")
summ <- summ %>% arrange(started_at) %>% distinct(participant_id, condition, .keep_all = TRUE)
dup_q <- srv %>% count(participant_id, condition) %>% filter(n > 1)
if (nrow(dup_q) > 0) warning("問卷有重複的 受試者×條件：", paste(dup_q$participant_id, dup_q$condition, collapse = ", "), "（取最後一筆）")
srv <- srv %>% arrange(desc(timestamp)) %>% distinct(participant_id, condition, .keep_all = TRUE)

# 每場的 log 糾正反應時間 = 各聲部 log(rt) 的平均（即幾何平均的 log）；rt_* 全空才退回 log(mean_rt_s)
rt_cols <- intersect(c("rt_violin", "rt_cello", "rt_trumpet"), names(summ))
log_rt <- rowMeans(log(as.matrix(summ[, rt_cols, drop = FALSE])), na.rm = TRUE)
log_rt[is.nan(log_rt)] <- NA
summ$log_rt <- ifelse(is.na(log_rt), log(summ$mean_rt_s), log_rt)
summ$n_rt_obs <- rowSums(!is.na(summ[, rt_cols, drop = FALSE]))

# ---- 2. 排除標準 ------------------------------------------------------------
summ <- flag_exclusions(summ)
seq_tab <- summ %>% filter(order_index == 1) %>%
  transmute(participant_id, sequence = ifelse(condition == "A", "AB", "BA"))
per_pid <- summ %>% group_by(participant_id) %>%
  summarise(n_sessions = n(), has_A = any(condition == "A"), has_B = any(condition == "B"),
            session_excl = paste(na.omit(paste0(condition, ":", excl_reason)[excluded]), collapse = "; "),
            .groups = "drop") %>%
  left_join(seq_tab, by = "participant_id") %>%
  mutate(pid_excl_reason = case_when(
    !(has_A & has_B)   ~ "缺少其中一個條件",
    session_excl != "" ~ session_excl,
    TRUE ~ NA_character_),
    included = is.na(pid_excl_reason))
save_tab(per_pid, paste0("pilot_exclusions", TAG))
keep <- per_pid$participant_id[per_pid$included]
message("受試者：", nrow(per_pid), " 人；納入分析：", length(keep), " 人；排除：",
        paste(per_pid$participant_id[!per_pid$included], collapse = ", "))

dat <- summ %>% filter(participant_id %in% keep) %>%
  left_join(srv %>% select(participant_id, condition, all_of(SURVEY_NUM), comment),
            by = c("participant_id", "condition")) %>%
  left_join(seq_tab, by = "participant_id")

# ---- 3. 配對檢定 ------------------------------------------------------------
OUTCOMES <- tibble::tribble(
  ~var,              ~label,                         ~role,
  "q_control",       "掌控感（1–7）",                "驗證性 H1a（主要）",
  "q_predict",       "可預測性（1–7）",              "驗證性 H1a",
  "log_rt",          "log 糾正反應時間（log 秒）",   "驗證性 H1b（主要）",
  "control_rate",    "管控率（0–1）",                "驗證性 H1b",
  "q_fun",           "樂趣（1–7）",                  "探索性 RQ2",
  "q_confidence",    "糾正自信（1–7）",              "探索性 RQ2",
  "q_frustration",   "挫折感（1–7）",                "探索性 RQ2",
  "mis_select_rate", "誤選率（0–1）",                "探索性"
)
wide <- function(var) {
  dat %>% select(participant_id, sequence, condition, v = all_of(var)) %>%
    pivot_wider(names_from = condition, values_from = v) %>% arrange(participant_id)
}
res <- bind_rows(lapply(seq_len(nrow(OUTCOMES)), function(i) {
  w <- wide(OUTCOMES$var[i])
  cbind(role = OUTCOMES$role[i], variable = OUTCOMES$var[i], paired_test(w$A, w$B, OUTCOMES$label[i]))
}))
conf <- grepl("^驗證性", res$role) & !is.na(res$p_t)
res$p_t_holm <- NA_real_
res$p_t_holm[conf] <- p.adjust(res$p_t[conf], method = "holm")     # 4 個驗證性檢定做 Holm 校正
# 反應時間另外換算成比值（A / B），比 log 差值好讀
i_rt <- which(res$variable == "log_rt")
res$ratio_A_over_B <- NA_real_; res$ratio_ci_lo <- NA_real_; res$ratio_ci_hi <- NA_real_
if (length(i_rt) == 1 && !is.na(res$mean_diff_A_minus_B[i_rt])) {
  res$ratio_A_over_B[i_rt] <- exp(res$mean_diff_A_minus_B[i_rt])
  res$ratio_ci_lo[i_rt] <- exp(res$diff_ci_lo[i_rt]); res$ratio_ci_hi[i_rt] <- exp(res$diff_ci_hi[i_rt])
}
res$data_source <- if (SIM) "SIMULATED（假資料，不可引用）" else "real"
save_tab(res, paste0("pilot_paired_tests", TAG))

# 各條件描述統計（含反應時間缺漏數與各聲部結果）
desc <- dat %>% group_by(condition) %>%
  summarise(n = n(),
            across(c(q_control, q_predict, q_fun, q_confidence, q_frustration, control_rate, mean_rt_s, mis_select_rate),
                   list(mean = ~mean(.x, na.rm = TRUE), sd = ~sd(.x, na.rm = TRUE))),
            geo_mean_rt_s = exp(mean(log_rt, na.rm = TRUE)),
            n_sessions_no_rt = sum(n_rt_obs == 0),
            n_rebel_events_without_rt = sum(3 - n_rt_obs),
            .groups = "drop") %>%
  mutate(data_source = if (SIM) "SIMULATED" else "real")
save_tab(desc, paste0("pilot_descriptives", TAG))

# ---- 4. 順序效應檢查（2×2 交叉設計） ----------------------------------------
# 期別效應：比較 AB 與 BA 兩組的 (A − B)；殘留效應：比較兩組的 (A + B)。皆為 Welch t 檢定。
ord <- bind_rows(lapply(OUTCOMES$var[1:4], function(v) {
  w <- wide(v) %>% mutate(d = A - B, s = A + B) %>% filter(!is.na(d))
  nAB <- sum(w$sequence == "AB"); nBA <- sum(w$sequence == "BA")
  out <- data.frame(variable = v, n_AB = nAB, n_BA = nBA,
                    mean_diff_AB = mean(w$d[w$sequence == "AB"]), mean_diff_BA = mean(w$d[w$sequence == "BA"]),
                    stringsAsFactors = FALSE)
  if (nAB >= 2 && nBA >= 2) {
    tp <- t.test(d ~ sequence, data = w); tc <- t.test(s ~ sequence, data = w)
    out$period_effect_est <- unname(diff(rev(tp$estimate))) / 2   # 第一場 − 第二場 的平均差
    out$period_t <- unname(tp$statistic); out$period_p <- tp$p.value
    out$carryover_t <- unname(tc$statistic); out$carryover_p <- tc$p.value
  }
  out
}))
ord$note <- "n 很小，這些檢定的檢定力很低；p 大不代表沒有順序效應，請同時看 mean_diff_AB 與 mean_diff_BA 是否同方向。"
save_tab(ord, paste0("pilot_order_effects", TAG))

# 只看每人第一場（組間、不受殘留效應影響）的描述統計，作為敏感度參考
p1 <- dat %>% filter(order_index == 1) %>% group_by(condition) %>%
  summarise(n = n(), across(c(q_control, q_predict, control_rate), ~mean(.x, na.rm = TRUE), .names = "mean_{.col}"),
            geo_mean_rt_s = exp(mean(log_rt, na.rm = TRUE)), .groups = "drop")
save_tab(p1, paste0("pilot_period1_only", TAG))

fmt_p <- function(p) ifelse(is.na(p), "NA", ifelse(p < .001, "< .001", sub("^0", "", sprintf("%.3f", p))))
p_txt <- function(p) ifelse(!is.na(p) & p < .001, "< .001", paste("=", fmt_p(p)))
cat("\n===== 配對檢定結果", if (SIM) "（模擬資料，不是真結果）" else "", "=====\n")
print(res %>% transmute(role, outcome, n = n_pairs, mean_A = round(mean_A, 2), mean_B = round(mean_B, 2),
                        diff = round(mean_diff_A_minus_B, 2), dz = round(dz, 2),
                        dz_CI = sprintf("[%.2f, %.2f]", dz_ci_lo, dz_ci_hi),
                        p_t = fmt_p(p_t), p_holm = fmt_p(p_t_holm), p_wilcoxon = fmt_p(p_wilcoxon)),
      row.names = FALSE)

# ---- 5. 圖①：配對斜線圖（掌控感） -------------------------------------------
r1 <- res[res$variable == "q_control", ]
w1 <- wide("q_control") %>% filter(!is.na(A), !is.na(B)) %>%
  mutate(dir = case_when(A > B ~ "A 較高", A < B ~ "B 較高", TRUE ~ "相同"))
# 同分的人稍微錯開，避免線疊在一起
long1 <- w1 %>% pivot_longer(c(A, B), names_to = "condition", values_to = "score") %>%
  group_by(condition, score) %>% mutate(off = (row_number() - (n() + 1) / 2) * 0.07) %>% ungroup() %>%
  mutate(y = score + off)
mean1 <- long1 %>% group_by(condition) %>%
  summarise(m = mean(score), se = sd(score) / sqrt(n()), .groups = "drop")
p1fig <- ggplot(long1, aes(condition, y)) +
  geom_line(aes(group = participant_id, colour = dir), linewidth = 0.7, alpha = 0.75) +
  geom_point(aes(colour = dir), size = 2.2, alpha = 0.85) +
  geom_errorbar(data = mean1, aes(y = m, ymin = m - 1.96 * se, ymax = m + 1.96 * se),
                width = 0.06, linewidth = 0.9, colour = COL_INK, position = position_nudge(x = c(-0.13, 0.13))) +
  geom_point(data = mean1, aes(y = m), size = 4.5, shape = 23, fill = "white", colour = COL_INK, stroke = 1.3,
             position = position_nudge(x = c(-0.13, 0.13))) +
  scale_colour_manual(values = c("A 較高" = COL_A, "B 較高" = COL_B, "相同" = "#9aa0ad"), name = "每一條線是一位受試者") +
  scale_x_discrete(labels = LAB_COND, expand = expansion(add = 0.35)) +
  scale_y_continuous(breaks = 1:7, limits = c(0.7, 7.3)) +
  labs(title = "看得到樂手的意圖，掌控感有沒有比較高？",
       subtitle = sprintf("「我覺得樂團的演奏是由我在控制的」\nn = %d，A − B = %.2f，dz = %.2f [%.2f, %.2f]，配對 t 檢定 p %s",
                          r1$n_pairs, r1$mean_diff_A_minus_B, r1$dz, r1$dz_ci_lo, r1$dz_ci_hi, p_txt(r1$p_t)),
       x = NULL, y = "掌控感（1 非常不同意 – 7 非常同意）",
       caption = paste(c("菱形與誤差線：平均數 ± 95% CI。", CAP), collapse = "\n")) +
  theme_poster() + theme(plot.subtitle = element_text(size = rel(0.78), lineheight = 1.15), legend.title = element_text(size = rel(0.85)))
save_fig(p1fig, paste0("fig1_slope_control", TAG), 7, 5.6)

# ---- 6. 圖②：兩條件糾正反應時間箱形圖 ---------------------------------------
r2 <- res[res$variable == "log_rt", ]
d2 <- dat %>% filter(!is.na(log_rt)) %>% mutate(rt_geo = exp(log_rt))
p2fig <- ggplot(d2, aes(condition, rt_geo)) +
  geom_boxplot(aes(fill = condition), width = 0.45, alpha = 0.55, outlier.shape = NA, colour = COL_INK) +
  geom_line(aes(group = participant_id), colour = "#9aa0ad", alpha = 0.5, linewidth = 0.4) +
  geom_point(aes(colour = condition), size = 2.2, alpha = 0.9) +
  scale_fill_manual(values = c(A = COL_A, B = COL_B), guide = "none") +
  scale_colour_manual(values = c(A = COL_A, B = COL_B), guide = "none") +
  scale_x_discrete(labels = LAB_COND) +
  scale_y_log10(breaks = c(0.5, 1, 1.5, 2, 3, 4, 6, 8)) +
  labs(title = "看得到意圖，糾正得比較快嗎？",
       subtitle = sprintf("糾正反應時間：偏離開始 → 選對聲部並穩定揮拍\nn = %d，A/B 比值 = %.2f [%.2f, %.2f]，dz = %.2f，配對 t 檢定 p %s",
                          r2$n_pairs, r2$ratio_A_over_B, r2$ratio_ci_lo, r2$ratio_ci_hi, r2$dz, p_txt(r2$p_t)),
       x = NULL, y = "每場幾何平均反應時間（秒，對數刻度）",
       caption = paste(c("每個點是一位受試者的一場；灰線連接同一人。沒有成功開始糾正的事件不計入反應時間。", CAP), collapse = "\n")) +
  theme_poster() + theme(plot.subtitle = element_text(size = rel(0.78), lineheight = 1.15), legend.title = element_text(size = rel(0.85)))
save_fig(p2fig, paste0("fig2_box_rt", TAG), 7, 5.6)

# ---- 7. 圖③：單場時間軸（上排 AI 偏離、下排指揮糾正） ------------------------
plot_timeline <- function(evt, sid) {
  e <- evt %>% filter(session_id == sid) %>% mutate(t = t_ms / 1000) %>% arrange(t)
  if (nrow(e) == 0) stop("events 裡找不到 session_id = ", sid)
  t_end <- max(e$t)
  players <- c("violin", "cello", "trumpet")
  lane <- function(p) factor(LAB_PLAYER[p], levels = rev(LAB_PLAYER))
  PAN <- c("AI 樂手：誰在不聽話", "指揮：手移去管誰")
  # 上排：叛亂區段（rebel_start → rebel_end），顏色 = 結果
  st <- e %>% filter(event == "rebel_start") %>% select(player, x0 = t)
  en <- e %>% filter(event == "rebel_end")   %>% select(player, x1 = t, outcome = extra)
  seg_ai <- inner_join(st, en, by = "player") %>%
    mutate(panel = factor(PAN[1], PAN), y = lane(player), outcome = factor(outcome, names(LAB_OUTCOME)))
  # 下排：focus 區段（focus_change → 下一次 focus_change）
  fc <- e %>% filter(event == "focus_change") %>% mutate(x1 = lead(t, default = t_end)) %>%
    filter(player %in% players) %>%
    transmute(player, x0 = t, x1, panel = factor(PAN[2], PAN), y = lane(player))
  mk_def <- c(announce = "預告泡泡", deviation_onset = "開始偏離（>5%）", mis_select = "選錯聲部",
              correct_start = "開始正確糾正", tamed = "管回來了")
  mk <- e %>% filter(event %in% names(mk_def), player %in% players) %>%
    mutate(panel = factor(ifelse(event %in% c("announce", "deviation_onset"), PAN[1], PAN[2]), PAN),
           y = lane(player), what = factor(mk_def[event], mk_def))
  tut <- e$t[e$event == "tutorial_done"][1]; fin <- e$t[e$event == "finale"][1]
  info <- e[1, ]
  ggplot() +
    annotate("rect", xmin = 0, xmax = ifelse(is.na(tut), 0, tut), ymin = -Inf, ymax = Inf, fill = "#eef0f4") +
    annotate("rect", xmin = ifelse(is.na(fin), t_end, fin), xmax = t_end, ymin = -Inf, ymax = Inf, fill = "#eef0f4") +
    geom_segment(data = seg_ai, aes(x = x0, xend = x1, y = y, yend = y, colour = outcome), linewidth = 9, alpha = 0.85) +
    geom_segment(data = fc, aes(x = x0, xend = x1, y = y, yend = y), linewidth = 9, colour = COL_B, alpha = 0.8) +
    geom_point(data = mk, aes(t, y, shape = what), size = 3.2, stroke = 1.2, colour = COL_INK, fill = "white") +
    facet_grid(panel ~ ., switch = "y") +
    scale_colour_manual(values = COL_OUTCOME, labels = LAB_OUTCOME, name = "叛亂結果", drop = TRUE) +
    scale_shape_manual(values = c("預告泡泡" = 25, "開始偏離（>5%）" = 21, "選錯聲部" = 4,
                                  "開始正確糾正" = 23, "管回來了" = 8), name = NULL, drop = TRUE) +
    scale_x_continuous(breaks = seq(0, 60, 5), limits = c(0, max(60, t_end)), expand = expansion(mult = 0.01)) +
    scale_y_discrete(drop = FALSE) +
    guides(colour = guide_legend(order = 1, override.aes = list(linewidth = 5)), shape = guide_legend(order = 2)) +
    labs(title = "一場演奏裡的人機拉扯（示意場次）",
         subtitle = sprintf("受試者 %s｜條件 %s｜難度 %s｜上排色塊：樂手叛亂區段；下排藍色塊：指揮的手停在哪個聲部",
                            info$participant_id, info$condition, info$difficulty),
         x = "場次開始後秒數（灰底：教學與終曲）", y = NULL, caption = CAP) +
    theme_poster(13) +
    theme(strip.placement = "outside", strip.text.y.left = element_text(angle = 90, face = "bold"),
          panel.grid.major.y = element_blank(), panel.grid.major.x = element_line(colour = "#e3e6ec"),
          legend.box = "vertical", legend.margin = margin(0, 0, 0, 0),
          plot.subtitle = element_text(size = rel(0.75)), panel.spacing = unit(0.9, "lines"))
}
if (!is.null(evt)) {
  sid <- TIMELINE_SESSION
  if (is.na(sid)) {
    # 自動挑選：納入分析的 A 場中，「結果種類數 + 誤選次數」最多的一場（同分取編號最前）。
    # 這是為了說明互動過程而「刻意挑」的例子，不代表典型場次；海報圖說要寫「示意場次」。
    rich <- evt %>% filter(session_id %in% dat$session_id[dat$condition == "A"]) %>% group_by(session_id) %>%
      summarise(score = n_distinct(extra[event == "rebel_end"]) + sum(event == "mis_select"), .groups = "drop") %>%
      arrange(desc(score), session_id)
    sid <- rich$session_id[1]
  }
  if (!is.na(sid)) {
    message("時間軸圖使用場次：", sid)
    save_fig(plot_timeline(evt, sid), paste0("fig3_timeline", TAG), 10, 5.4)
  } else message("找不到可用的 A 場次，略過時間軸圖。")
} else message("資料夾內沒有 events CSV，略過時間軸圖。")

message("完成。", if (SIM) "（以上全部來自模擬資料，不是研究結果。）" else "")
