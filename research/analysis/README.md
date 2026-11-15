# 分析管線說明

《管不住的樂團｜Unruly Orchestra》研究部門的 R 分析腳本。分析計畫本身寫在 `research/先導測試流程.md` 第 7、8 節，這裡只講怎麼跑。

> **重要**：目前 `figures/` 與 `tables/` 裡檔名帶 **`_SIM`** 的檔案，全部是用 `00_simulate_data.R` 產生的**假資料**跑出來的。裡面的條件差異是腳本自己設定的假設值，那些 p 值、效果量、圖**不是研究結果**，不可放上海報或寫進報告。它們存在的唯一目的是確認管線跑得動、圖的版面沒問題。

## 檔案

| 檔案 | 用途 |
|---|---|
| `_helpers.R` | 共用工具：字型、配色、讀檔、存圖、排除標準（`EXCL`）、Cohen's dz。不單獨執行 |
| `00_simulate_data.R` | 產生假資料到 `research/data/simulated/`（固定 seed 20261112） |
| `01_analyze_pilot.R` | 先導測試配對分析＋海報圖 ①②③ |
| `02_analyze_exhibit.R` | 展覽描述統計＋圖 ④⑤⑥ |
| `figures/` | 圖，每張都有 `.pdf`（向量，印海報用）與 `.png`（300 dpi） |
| `tables/` | 結果表 CSV（UTF-8 with BOM，Excel 可直接開） |

用到的套件：`dplyr`、`tidyr`、`ggplot2`、`tibble`、`scales`、`ragg`、`systemfonts`（都已安裝，沒有另外裝任何東西）。R 4.5.2 測試通過。

## 怎麼跑

在專案根目錄（`Final Project/`）下：

```bash
# 用假資料測試整條管線
Rscript research/analysis/00_simulate_data.R
Rscript research/analysis/01_analyze_pilot.R
Rscript research/analysis/02_analyze_exhibit.R
```

## 換成真實資料

1. 把遊戲輸出的 events／summary CSV 和平板匯出的問卷 CSV 放進：
   - 先導：`research/data/pilot/`
   - 展覽：`research/data/exhibit/`
2. 把資料夾路徑當成第一個參數：

```bash
Rscript research/analysis/01_analyze_pilot.R   research/data/pilot
Rscript research/analysis/02_analyze_exhibit.R research/data/exhibit
```

（也可以直接改腳本開頭「可改的參數」區塊的 `DATA_DIR`。）

讀檔規則：資料夾（含子資料夾）內**檔名含 `summary`／`events`／`survey` 的 CSV 全部讀進來接在一起**。一場一檔或合併成一檔都可以；作廢的檔案搬進 `_void/` 子資料夾（會被略過）；問卷多次匯出只留最後一份。

路徑裡含有 `simulated` 時，輸出檔名會加 `_SIM`、圖下方會加警告字樣；用真實資料夾跑就不會有，兩者不會互相覆蓋。

**指定時間軸圖要畫哪一場**（第二個參數給 `session_id`）：

```bash
Rscript research/analysis/01_analyze_pilot.R research/data/pilot <session_id>
```

沒指定時，腳本會自動挑納入分析的 A 場次中「結果種類數＋誤選次數」最多的一場。這是刻意挑來說明互動過程的例子，不是典型場次，所以圖的標題寫了「示意場次」，海報圖說也請保留這幾個字。

## 每張圖對應海報哪一格

海報右欄「先導研究圖表」與「即時管控率分布」（計畫大綱 6.6、12.1）：

| 圖檔 | 內容 | 大綱 6.6 | 海報位置 |
|---|---|---|---|
| `fig1_slope_control` | 配對斜線圖：每人 A、B 的掌控感，附平均與 95% CI | 圖 1 | 右欄 · 先導研究圖表（H1a） |
| `fig2_box_rt` | 兩條件糾正反應時間箱形圖（對數刻度，灰線連同一人） | 圖 2 | 右欄 · 先導研究圖表（H1b） |
| `fig3_timeline` | 單場時間軸：上排 AI 偏離區段、下排指揮 focus 與糾正 | 圖 3 | 右欄 · 先導研究圖表，或中欄互動流程旁（說明「人機拉扯」） |
| `fig4_exhibit_control_rate` | 展覽全場管控率分布 | 圖 4 | 右欄 · 即時管控率分布（展覽中重跑更新，另外列印貼上或放在螢幕旁） |
| `fig5_exhibit_likert` | 展覽三題量表分布 | — | 海報印製時還沒有資料；用於展後報告 |
| `fig6_exhibit_titles` | 稱號比例 | — | 同上 |

展覽當天更新圖 ④：把最新的 summary CSV 放進 `research/data/exhibit/` 後重跑 `02_analyze_exhibit.R` 即可（幾秒鐘）。這是手動更新，不是自動即時；若要做到大綱寫的「現場更新」，需要有人定時重跑，或由技術部門在遊戲頁內另做即時圖。

## 結果表

| 表 | 內容 |
|---|---|
| `pilot_paired_tests` | **主表**。每個指標：n、兩條件平均／SD／中位數、A − B 差值與 95% CI、t、df、p、Holm 校正 p（僅 4 個驗證性指標）、Wilcoxon V 與 p、dz 與 95% CI、反應時間的 A／B 比值 |
| `pilot_descriptives` | 各條件描述統計、幾何平均反應時間、沒有反應時間的事件數 |
| `pilot_order_effects` | 期別效應與殘留效應檢查（AB vs BA） |
| `pilot_period1_only` | 只看每人第一場的組間描述統計（敏感度參考，不做檢定） |
| `pilot_exclusions` | 每位受試者是否納入與排除原因 |
| `exhibit_overall` | 展覽總表：場次數、完整／輔助／滑鼠場次數、管控率、反應時間、問卷份數 |
| `exhibit_outcome_by_player` | 各聲部叛亂結果比例 |
| `exhibit_by_difficulty` | 各難度的管控率 |
| `exhibit_survey_descriptives` | 三題量表的平均、SD、中位數、同意比例（5–7 分） |
| `exhibit_titles` | 稱號次數與比例 |

## 資料處理規則（腳本實際做的事）

- **排除**（先導）：`assist_used = 1`、`input_mode ≠ camera`、`mean_confidence < 0.50`、`mean_fps < 15`、`duration_s < 45`；任一場被排除則整位受試者不進配對分析。門檻在 `_helpers.R` 的 `EXCL`，要改請連同 `先導測試流程.md` 第 7.2 節一起改，而且要在收案前改。
- **問卷與遊戲紀錄的連結**（先導）：用 `participant_id` ＋ `condition`，不依賴 `session_id`。
- **重複資料**：同一人同一條件有多場 summary 時取 `started_at` 最早的一場；問卷取 `timestamp` 最後一筆；兩者都會發出警告。
- **log 糾正反應時間**：每場各聲部 `rt_*` 取 log 後平均；三個都空白才退回 `log(mean_rt_s)`。
- **展覽**：管控率分布只用「完整、鏡頭輸入、未啟動輔助」的場次，其他場次的數量另列在 `exhibit_overall`；稱號比例用所有完整場次。展覽的問卷和遊戲場次無法逐筆連結（問卷沒有 `session_id`），所以兩者分開描述。
- 每場只有 3 起叛亂時，管控率只有 0%、33%、67%、100% 四種值，圖 ④ 會自動畫成長條；值的種類超過 8 種（例如之後增加事件數）才改用直方圖。

## 中文字型

- 圖內文字是中文，沒有改成英文。字型用 **Heiti TC（黑體-繁）**：實測在這台 macOS 上 `ragg`（PNG）和 `cairo_pdf`（PDF）都能正確顯示並嵌入。
- PingFang TC 在 PNG 正常，但 `cairo_pdf` 會悄悄換成別的字型，所以沒有當首選。
- 在別台電腦跑時，`_helpers.R` 的 `pick_cjk_family()` 會依序找 Heiti TC → PingFang TC → Noto Sans CJK TC → Microsoft JhengHei；都沒有時會警告，圖中的中文可能變方框。非 macOS 上的 PDF 輸出沒有測過。
- 圖下方「⚠ 模擬資料」的警告符號在 PDF 裡用的是系統備援字型，真實資料的圖沒有這行字。

## 模擬資料與真實資料可能不一樣的地方

`00_simulate_data.R` 是在遊戲程式完成前，依約定的欄位寫的。下面幾項是研究部門自己的假設，真實 CSV 到位後請核對（只影響模擬，或已在分析腳本中做了容錯）：

1. `session_id` 的格式（模擬用 `日期-時間-pid-o順序-條件`）。分析不依賴格式。
2. `announce` 事件只在條件 A 出現。
3. 叛亂順序為大提琴 → 小提琴 → 小號，起始時間從 `tutorial_done` 起算 5、17、29 秒；終曲與結束時間是推估的。時間軸圖完全依 events 內容畫，不依賴這些數字。
4. `mis_select_rate` ＝ 誤選次數 ÷ 選中聲部的次數。真實定義以遊戲程式為準。
5. 除了大綱提到的「鐵腕指揮家」「慈父型指揮家」，其餘稱號名稱是模擬時自己編的。
6. events 的時間軸圖假設 `rebel_end` 的 `extra` 是 `tamed|late|timeout|ignored`，且每位樂手每場最多叛亂一次；同一樂手一場叛亂多次時，`plot_timeline()` 的配對方式需要修改。
7. 滑鼠模式下 `mean_confidence` 為空白。

## v1.1 新增的 summary 欄位（2026-11-13）

接在原有欄位之後，分析腳本以欄名取用，不受影響。

| 欄位 | 說明 |
|---|---|
| `score` | 遊戲分數（次要顯示用，不是研究指標） |
| `max_combo` | 最長連續穩定拍數 |
| `tutorial_mode` | `full`（揮拍→點名→練習）或 `short`（大綱原訂 2 步驟；先導模式預設） |
| `tutorial_s` | 教學花了幾秒（`duration_s` 仍含教學） |
| `practice_outcome` | 教學練習結果：`tamed`／`timeout`／空白（short 沒有練習） |
| `feedback_level` | `rich` 或 `basic` |
| `score_shown` | 這場是否顯示分數與排行榜（先導模式為 0） |
| `build_version` | 程式版本；不同版本的資料不要直接合併比較 |

events 新增 `tutorial_point`、`practice_start`、`practice_end`，都發生在 `tutorial_done` 之前，不計入任何指標。`beat_cv` 自 v1.1 起只計正式演奏的拍子。

## v1.2 新增的 summary 欄位（2026-11-14）

接在 `build_version` 之後（最後一欄），原有欄位順序不變。分析腳本以欄名取用，不受影響；`read_all_csv()` 用 `bind_rows` 合併，v1.1（沒有這一欄）與 v1.2 的檔案可以放在同一個資料夾，舊資料的 `song` 會是 `NA`（實測過）。

| 欄位 | 說明 |
|---|---|
| `song` | 這場演奏的曲目 id：`ode`（歡樂頌，預設）／`twinkle`（小星星）／`jingle`（Jingle Bells）。v1.1 的資料沒有這一欄，一律是 `ode` |

- 曲目只改變樂譜與目標速度（88／108／126 BPM）；叛亂的順序、時間點、幅度與計分都不看曲目（有單元測試）。但不同速度下「穩定揮拍」的難易可能不同，**先導測試請固定用 `ode`**；展覽資料若混了多首，比較管控率前先依 `song` 分組或只取 `ode`。目前三支腳本沒有依 `song` 篩選。
- events 新增 `tutorial_only_end`：只出現在大廳「只玩教學」的場次。這種場次沒有 `tutorial_done`、沒有 summary，也不會被存檔，正常情況下不會出現在匯出的 CSV 裡。
- `build_version` 為 `1.2.0`。

