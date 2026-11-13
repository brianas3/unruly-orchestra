#!/usr/bin/env Rscript
# 02_analyze_exhibit.R ── 展覽現場（只有條件 A）的描述統計與圖
#
# 用法：
#   Rscript 02_analyze_exhibit.R                    # 預設讀 research/data/simulated/exhibit（假資料）
#   Rscript 02_analyze_exhibit.R ../data/exhibit    # 換成真實資料（展覽中可重複執行來更新海報旁的圖）
#
# 展覽資料只做描述，不做任何假設檢定（見計畫大綱 6.3）。

args_all <- commandArgs(FALSE)
f <- sub("^--file=", "", args_all[grep("^--file=", args_all)])
ANALYSIS_DIR <- if (length(f)) dirname(normalizePath(f)) else getwd()
source(file.path(ANALYSIS_DIR, "_helpers.R"))

# ======================= 可改的參數 =========================================
args <- commandArgs(trailingOnly = TRUE)
DATA_DIR <- if (length(args) >= 1) args[1] else file.path(dirname(ANALYSIS_DIR), "data", "simulated", "exhibit")
# ============================================================================

SIM <- is_simulated(DATA_DIR)
TAG <- if (SIM) "_SIM" else ""
CAP <- if (SIM) SIM_CAPTION else NULL
message("資料夾：", normalizePath(DATA_DIR), if (SIM) "  ← 模擬資料，結果不可引用" else "")

summ <- read_all_csv(DATA_DIR, "summary") %>% to_num(SUMMARY_NUM)
srv  <- read_all_csv(DATA_DIR, "survey", required = FALSE)
if (!is.null(srv)) srv <- srv %>% to_num(SURVEY_NUM) %>% filter(is.na(mode) | mode == "exhibit")

# ---- 1. 場次分類 ------------------------------------------------------------
# 展覽不排除輔助模式或滑鼠救場的場次（那也是真實體驗），但管控率分布只用「完整、鏡頭輸入、未啟動輔助」的場次，
# 並另外報告各類場次數。
summ <- flag_exclusions(summ) %>%
  mutate(complete = !is.na(duration_s) & duration_s >= EXCL$min_duration_s & !is.na(control_rate),
         clean = complete & !excluded)
ok <- summ %>% filter(clean)

q <- function(x, p) unname(quantile(x, p, na.rm = TRUE))
overall <- data.frame(
  n_sessions_total      = nrow(summ),
  n_complete            = sum(summ$complete),
  n_assist_used         = sum(summ$assist_used == 1, na.rm = TRUE),
  n_mouse_mode          = sum(summ$input_mode == "mouse", na.rm = TRUE),
  n_clean_for_analysis  = nrow(ok),
  control_rate_mean     = mean(ok$control_rate), control_rate_sd = sd(ok$control_rate),
  control_rate_median   = median(ok$control_rate),
  pct_perfect_control   = mean(ok$control_rate >= 0.999),
  pct_zero_control      = mean(ok$control_rate <= 0.001),
  mean_rt_s_median      = median(ok$mean_rt_s, na.rm = TRUE),
  mean_rt_s_q25         = q(ok$mean_rt_s, .25), mean_rt_s_q75 = q(ok$mean_rt_s, .75),
  mis_select_rate_mean  = mean(ok$mis_select_rate, na.rm = TRUE),
  mean_confidence_mean  = mean(ok$mean_confidence, na.rm = TRUE),
  mean_fps_mean         = mean(ok$mean_fps, na.rm = TRUE),
  n_survey_responses    = if (is.null(srv)) 0 else nrow(srv),
  data_source           = if (SIM) "SIMULATED（假資料，不可引用）" else "real"
)
save_tab(overall, paste0("exhibit_overall", TAG))

# 各聲部的叛亂結果比例
by_player <- ok %>% select(session_id, starts_with("outcome_")) %>%
  pivot_longer(-session_id, names_to = "player", values_to = "outcome", names_prefix = "outcome_") %>%
  filter(!is.na(outcome)) %>% count(player, outcome) %>%
  group_by(player) %>% mutate(prop = n / sum(n)) %>% ungroup()
save_tab(by_player, paste0("exhibit_outcome_by_player", TAG))

# 各難度
by_diff <- ok %>% group_by(difficulty) %>%
  summarise(n = n(), control_rate_mean = mean(control_rate), control_rate_sd = sd(control_rate),
            mean_rt_s_median = median(mean_rt_s, na.rm = TRUE), .groups = "drop")
save_tab(by_diff, paste0("exhibit_by_difficulty", TAG))

cat("\n===== 展覽描述統計", if (SIM) "（模擬資料，不是真結果）" else "", "=====\n")
print(t(overall))

# ---- 2. 圖④：全場管控率分布 --------------------------------------------------
# 每場只有 3 起叛亂時，管控率只會是 0、33、67、100% 四個值，所以用長條；值的種類多於 8 種才改用直方圖。
n_levels <- length(unique(round(ok$control_rate, 3)))
base4 <- ggplot(ok) +
  labs(title = "全場指揮家的管控率分布",
       subtitle = sprintf("管控率 = 樂手偏離後 5 秒內被管回來的比例｜%d 場（完整、鏡頭輸入、未啟動輔助），平均 %.0f%%",
                          nrow(ok), 100 * mean(ok$control_rate)),
       x = "管控率", y = "場次數", caption = CAP) +
  theme_poster() + theme(plot.subtitle = element_text(size = rel(0.75)))
if (n_levels <= 8) {
  cnt <- ok %>% mutate(lv = round(control_rate * 100)) %>% count(lv)
  p4 <- base4 + geom_col(data = cnt, aes(factor(lv), n), fill = COL_A, colour = COL_INK, width = 0.7) +
    geom_text(data = cnt, aes(factor(lv), n, label = sprintf("%d 場\n(%.0f%%)", n, 100 * n / sum(n))),
              vjust = -0.25, size = 4.2, lineheight = 0.95) +
    scale_x_discrete(labels = function(x) paste0(x, "%")) +
    scale_y_continuous(expand = expansion(mult = c(0, 0.22)))
} else {
  p4 <- base4 + geom_histogram(aes(control_rate), binwidth = 0.1, boundary = 0, fill = COL_A, colour = COL_INK) +
    geom_vline(xintercept = mean(ok$control_rate), linetype = "dashed", colour = COL_INK) +
    scale_x_continuous(labels = scales::percent, limits = c(0, 1))
}
save_fig(p4, paste0("fig4_exhibit_control_rate", TAG), 7, 5)

# ---- 3. 圖⑤：三題量表分布 ----------------------------------------------------
if (!is.null(srv) && nrow(srv) > 0) {
  QLAB <- c(q_control = "掌控感\n「演奏是由我在控制的」", q_predict = "可預測性\n「我看得懂樂手為什麼不聽話」", q_fun = "樂趣\n「這次指揮的過程很好玩」")
  lik <- srv %>% select(all_of(names(QLAB))) %>% pivot_longer(everything(), names_to = "item", values_to = "score") %>%
    filter(!is.na(score)) %>% mutate(item = factor(QLAB[item], QLAB), score = factor(score, 1:7))
  lik_n <- lik %>% count(item, score, .drop = FALSE) %>% group_by(item) %>% mutate(prop = n / sum(n)) %>% ungroup()
  lik_m <- lik %>% group_by(item) %>%
    summarise(lab = sprintf("平均 %.2f（SD %.2f）\n中位數 %g，n = %d", mean(as.integer(as.character(score))),
                            sd(as.integer(as.character(score))), median(as.integer(as.character(score))), n()), .groups = "drop")
  survey_desc <- lik %>% mutate(s = as.integer(as.character(score))) %>% group_by(item) %>%
    summarise(n = n(), mean = mean(s), sd = sd(s), median = median(s),
              pct_agree_5to7 = mean(s >= 5), .groups = "drop") %>%
    mutate(item = gsub("\n", " ", item), data_source = if (SIM) "SIMULATED" else "real")
  save_tab(survey_desc, paste0("exhibit_survey_descriptives", TAG))
  p5 <- ggplot(lik_n, aes(score, prop)) +
    geom_col(aes(fill = as.integer(score)), colour = COL_INK, width = 0.75, show.legend = FALSE) +
    geom_text(data = lik_m, aes(x = 0.6, y = Inf, label = lab), hjust = 0, vjust = 1.2, size = 3.6, lineheight = 1) +
    facet_wrap(~item, nrow = 1) +
    scale_fill_gradient(low = "#dfe4ee", high = COL_A) +
    scale_y_continuous(labels = scales::percent, expand = expansion(mult = c(0, 0.45))) +
    labs(title = "路人怎麼評價這次指揮體驗？",
         subtitle = "7 點量表：1 = 非常不同意，7 = 非常同意", x = NULL, y = "作答比例", caption = CAP) +
    theme_poster(13) + theme(strip.text = element_text(face = "bold", size = rel(0.95), lineheight = 1.05))
  save_fig(p5, paste0("fig5_exhibit_likert", TAG), 10, 4.8)
} else message("沒有展覽問卷資料，略過量表圖。")

# ---- 4. 圖⑥：稱號比例 --------------------------------------------------------
tt <- summ %>% filter(complete, !is.na(title)) %>% count(title) %>% mutate(prop = n / sum(n)) %>% arrange(n)
save_tab(tt %>% arrange(desc(n)) %>% mutate(data_source = if (SIM) "SIMULATED" else "real"), paste0("exhibit_titles", TAG))
if (nrow(tt) > 0) {
  tt$title <- factor(tt$title, tt$title)
  p6 <- ggplot(tt, aes(prop, title)) +
    geom_col(fill = COL_A, colour = COL_INK, width = 0.7) +
    geom_text(aes(label = sprintf("%.0f%%（%d 場）", 100 * prop, n)), hjust = -0.08, size = 4.2) +
    scale_x_continuous(labels = scales::percent, expand = expansion(mult = c(0, 0.3))) +
    labs(title = "大家拿到什麼稱號？", subtitle = sprintf("所有完整場次，n = %d", sum(tt$n)), x = "比例", y = NULL, caption = CAP) +
    theme_poster() + theme(panel.grid.major.y = element_blank(), panel.grid.major.x = element_line(colour = "#e3e6ec"))
  save_fig(p6, paste0("fig6_exhibit_titles", TAG), 7, 4.2)
}
message("完成。", if (SIM) "（以上全部來自模擬資料，不是研究結果。）" else "")
