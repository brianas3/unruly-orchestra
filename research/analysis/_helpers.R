# _helpers.R ── 三支分析腳本共用的工具（字型、讀檔、存圖、效果量）
# 由 00/01/02 腳本 source()，不需要單獨執行。

suppressPackageStartupMessages({
  library(dplyr)
  library(tidyr)
  library(ggplot2)
})

# ---- 路徑 -------------------------------------------------------------------
# ANALYSIS_DIR 由呼叫的腳本先設定好
FIG_DIR <- file.path(ANALYSIS_DIR, "figures")
TAB_DIR <- file.path(ANALYSIS_DIR, "tables")
dir.create(FIG_DIR, showWarnings = FALSE, recursive = TRUE)
dir.create(TAB_DIR, showWarnings = FALSE, recursive = TRUE)

# ---- 中文字型 ---------------------------------------------------------------
# 用 systemfonts 找系統裡有的 CJK 字型；PNG 走 ragg、PDF 走 cairo_pdf。
# 「Heiti TC」排第一：實測在這台 macOS 上 ragg 與 cairo_pdf 都能正確嵌入；
# 「PingFang TC」在 ragg 正常，但 cairo_pdf 會悄悄換成別的字型，所以排第二。
pick_cjk_family <- function() {
  cands <- c("Heiti TC", "PingFang TC", "Noto Sans CJK TC", "Microsoft JhengHei")
  avail <- unique(systemfonts::system_fonts()$family)
  hit <- cands[cands %in% avail]
  if (length(hit) == 0) {
    warning("找不到 CJK 字型，圖中的中文可能變成方框。")
    return("sans")
  }
  hit[1]
}
CJK_FAMILY <- pick_cjk_family()

# ---- 配色（與遊戲舞台風格一致：金色 = 意圖可見） -----------------------------
COL_A    <- "#d99a1c"   # 條件 A：意圖可見
COL_B    <- "#35507a"   # 條件 B：只有叛逆值條
COL_INK  <- "#1b2233"
COL_PLAYER  <- c(violin = "#c8553d", cello = "#3d7ea6", trumpet = "#d99a1c", none = "#b8bcc6")
COL_OUTCOME <- c(tamed = "#3a9d6b", late = "#e0a526", timeout = "#c8553d", ignored = "#8a8f9c")
LAB_PLAYER  <- c(violin = "小提琴「阿急」", cello = "大提琴「慢慢」", trumpet = "小號「Solo 王」")
LAB_OUTCOME <- c(tamed = "5 秒內管回", late = "超過 5 秒才管回", timeout = "來不及管回", ignored = "沒有理他")
LAB_COND    <- c(A = "A：意圖可見", B = "B：只有叛逆值條")

theme_poster <- function(base_size = 14) {
  theme_minimal(base_size = base_size, base_family = CJK_FAMILY) +
    theme(
      text = element_text(colour = COL_INK),
      plot.title = element_text(face = "bold", size = rel(1.15)),
      plot.subtitle = element_text(colour = "#4a5266"),
      plot.caption = element_text(colour = "#6b7285", size = rel(0.7), hjust = 0),
      plot.title.position = "plot",
      plot.caption.position = "plot",
      panel.grid.minor = element_blank(),
      panel.grid.major.x = element_blank(),
      legend.position = "bottom",
      plot.background = element_rect(fill = "white", colour = NA)
    )
}
update_geom_defaults("text",  list(family = CJK_FAMILY, colour = COL_INK))
update_geom_defaults("label", list(family = CJK_FAMILY, colour = COL_INK))

# ---- 存圖：PDF（向量）＋ PNG（300 dpi） --------------------------------------
save_fig <- function(p, name, width = 7, height = 5) {
  png_path <- file.path(FIG_DIR, paste0(name, ".png"))
  pdf_path <- file.path(FIG_DIR, paste0(name, ".pdf"))
  ragg::agg_png(png_path, width = width, height = height, units = "in", res = 300)
  print(p); dev.off()
  grDevices::cairo_pdf(pdf_path, width = width, height = height, family = CJK_FAMILY)
  print(p); dev.off()
  message("  圖：", png_path, "（另有 .pdf）")
  invisible(png_path)
}

save_tab <- function(df, name) {
  path <- file.path(TAB_DIR, paste0(name, ".csv"))
  con <- file(path, open = "wb")
  writeBin(as.raw(c(0xEF, 0xBB, 0xBF)), con)          # UTF-8 BOM，Excel 才不會亂碼
  close(con)
  suppressWarnings(write.table(df, path, sep = ",", row.names = FALSE, na = "",
                               append = TRUE, fileEncoding = "UTF-8", qmethod = "double"))
  message("  表：", path)
  invisible(path)
}

# ---- 讀檔：把資料夾內檔名含 keyword 的 CSV 全部接起來 ------------------------
# 例如 keyword = "summary" 會讀到 P01_o1_A_summary.csv、pilot_summary.csv …
read_all_csv <- function(dir, keyword, required = TRUE) {
  files <- list.files(dir, pattern = paste0(keyword, ".*\\.csv$"),
                      full.names = TRUE, ignore.case = TRUE, recursive = TRUE)
  files <- files[!grepl("(^|/)_void(/|$)", files)]      # _void/ 子資料夾放作廢場次，一律不讀
  if (length(files) == 0) {
    if (required) stop("在 ", dir, " 找不到檔名含「", keyword, "」的 CSV。")
    return(NULL)
  }
  lst <- lapply(files, function(f) {
    d <- read.csv(f, fileEncoding = "UTF-8-BOM", stringsAsFactors = FALSE,
                  colClasses = "character", na.strings = c("", "NA"), check.names = FALSE)
    if (nrow(d) > 0) d$source_file <- basename(f)
    d
  })
  out <- dplyr::bind_rows(lst)
  message("讀入 ", keyword, "：", length(files), " 個檔、", nrow(out), " 列")
  out
}

to_num <- function(df, cols) {
  for (cc in intersect(cols, names(df))) df[[cc]] <- suppressWarnings(as.numeric(df[[cc]]))
  df
}

SUMMARY_NUM <- c("order_index", "difficulty", "seed", "duration_s", "n_events", "n_tamed_5s",
                 "control_rate", "mean_rt_s", "rt_violin", "rt_cello", "rt_trumpet",
                 "mis_select_rate", "mean_confidence", "mean_fps", "beat_cv", "assist_used")
SURVEY_NUM  <- c("q_control", "q_predict", "q_fun", "q_confidence", "q_frustration")
EVENTS_NUM  <- c("difficulty", "seed", "t_ms", "value")

# ---- 排除標準（與 research/先導測試流程.md 第 7 節一致；要改請兩邊一起改） ----
EXCL <- list(min_confidence = 0.50, min_fps = 15, min_duration_s = 45)

flag_exclusions <- function(s) {
  s %>% mutate(
    excl_reason = case_when(
      !is.na(assist_used) & assist_used == 1          ~ "assist_used=1",
      !is.na(input_mode) & input_mode != "camera"     ~ "input_mode≠camera",
      !is.na(mean_confidence) & mean_confidence < EXCL$min_confidence ~ "mean_confidence 過低",
      !is.na(mean_fps) & mean_fps < EXCL$min_fps      ~ "mean_fps 過低",
      !is.na(duration_s) & duration_s < EXCL$min_duration_s ~ "場次未完成",
      TRUE ~ NA_character_
    ),
    excluded = !is.na(excl_reason)
  )
}

# ---- 效果量：Cohen's dz 與以非中心 t 分布求的 95% CI --------------------------
cohen_dz <- function(d, conf = 0.95) {
  d <- d[!is.na(d)]
  n <- length(d)
  if (n < 3 || sd(d) == 0) return(c(dz = NA_real_, lo = NA_real_, hi = NA_real_))
  dz <- mean(d) / sd(d)
  tval <- dz * sqrt(n)
  a <- (1 - conf) / 2
  f <- function(ncp, p) suppressWarnings(pt(tval, df = n - 1, ncp = ncp)) - p
  lo <- tryCatch(uniroot(f, c(tval - 15, tval + 15), p = 1 - a)$root, error = function(e) NA_real_)
  hi <- tryCatch(uniroot(f, c(tval - 15, tval + 15), p = a)$root,     error = function(e) NA_real_)
  c(dz = dz, lo = lo / sqrt(n), hi = hi / sqrt(n))
}

# 配對比較：a、b 為同一批受試者在條件 A、B 的值（順序對齊），差值 = A − B
paired_test <- function(a, b, label) {
  ok <- !is.na(a) & !is.na(b)
  a <- a[ok]; b <- b[ok]; d <- a - b; n <- length(d)
  if (n < 3) {
    return(data.frame(outcome = label, n_pairs = n, stringsAsFactors = FALSE))
  }
  tt <- t.test(a, b, paired = TRUE)
  ww <- suppressWarnings(wilcox.test(a, b, paired = TRUE, exact = FALSE, correct = TRUE))
  es <- cohen_dz(d)
  data.frame(
    outcome = label, n_pairs = n,
    mean_A = mean(a), sd_A = sd(a), mean_B = mean(b), sd_B = sd(b),
    median_A = median(a), median_B = median(b),
    mean_diff_A_minus_B = mean(d), sd_diff = sd(d),
    diff_ci_lo = tt$conf.int[1], diff_ci_hi = tt$conf.int[2],
    t = unname(tt$statistic), df = unname(tt$parameter), p_t = tt$p.value,
    wilcoxon_V = unname(ww$statistic), p_wilcoxon = ww$p.value,
    dz = es[["dz"]], dz_ci_lo = es[["lo"]], dz_ci_hi = es[["hi"]],
    stringsAsFactors = FALSE
  )
}

is_simulated <- function(dir) grepl("simulated", normalizePath(dir, mustWork = FALSE), fixed = TRUE)
SIM_CAPTION <- "⚠ 模擬資料（00_simulate_data.R 產生），僅供測試管線，不是研究結果。"
