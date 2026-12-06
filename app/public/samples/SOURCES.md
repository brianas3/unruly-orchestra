# Sample sources

小提琴、大提琴、小號、鋼琴取樣來自 **VSCO 2 Community Edition**（Versilian Studios），授權 **CC0 1.0（公眾領域貢獻）**。
來源 repo：https://github.com/sgossner/VSCO-2-CE （master 分支）。
薩克斯風取樣來自 **University of Iowa Musical Instrument Samples（MIS）**（Lawrence Fritts），官方聲明「may be downloaded and used for any projects, without restrictions」。
來源：https://theremin.music.uiowa.edu/MIS.html 。未使用任何備案來源。

## 處理步驟

1. 自 `raw.githubusercontent.com/sgossner/VSCO-2-CE/master/<原始檔路徑>` 下載 WAV（44.1 kHz 立體聲，16 或 24-bit）。
2. 以 python3 標準函式庫（wave / array）處理：左右聲道平均成單聲道；起音偵測（振幅首次達峰值 5% 處往前留 8 ms）裁掉開頭靜音；3 ms 淡入；保留最多 2.5 秒；結尾 150 ms 線性淡出；每檔 peak 正規化至 -3 dBFS；輸出 16-bit 單聲道 WAV。
3. `afconvert -f m4af -d aac -b 96000 in.wav out.m4a` 轉成 AAC（.m4a）。
4. 以 YIN 基頻偵測核對每個檔的實際音高；檔名與 manifest 的音名為**實際音高**（科學音高記號，A4 = 440 Hz），實測與標示音高的偏差皆在 ±0.3 半音內。
5. 檔名升記號寫成 `s`（例 `Ds4.m4a` = D#4）；`manifest.json` 的 key 用 `#`。

## violin

Solo Violin, Arco Vib, f 力度層；原檔音名即實際音高。

| 輸出檔 | 音高 | 原始檔（repo 內路徑） | 授權 |
|---|---|---|---|
| `violin/G3.m4a` | G3 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_G3_f.wav` | CC0 |
| `violin/A3.m4a` | A3 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A3_f.wav` | CC0 |
| `violin/C4.m4a` | C4 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C4_f.wav` | CC0 |
| `violin/E4.m4a` | E4 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_E4_f.wav` | CC0 |
| `violin/G4.m4a` | G4 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_G4_f.wav` | CC0 |
| `violin/A4.m4a` | A4 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A4_f.wav` | CC0 |
| `violin/C5.m4a` | C5 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C5_f.wav` | CC0 |
| `violin/E5.m4a` | E5 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_E5_f.wav` | CC0 |
| `violin/G5.m4a` | G5 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_G5_f.wav` | CC0 |
| `violin/A5.m4a` | A5 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A5_f.wav` | CC0 |
| `violin/C6.m4a` | C6 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C6_f.wav` | CC0 |
| `violin/E6.m4a` | E6 | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_E6_f.wav` | CC0 |

## cello

Cello Section, susvib, v3（最強力度層）；VSCO 2 CE 沒有獨奏大提琴，故用大提琴聲部。原檔音名比實際音高低一個八度（例：原檔 C1 = 實際 C2），已依實測基頻換算。

| 輸出檔 | 音高 | 原始檔（repo 內路徑） | 授權 |
|---|---|---|---|
| `cello/C2.m4a` | C2 | `Strings/Cello Section/susvib/susvib_C1_v3_1.wav` | CC0 |
| `cello/E2.m4a` | E2 | `Strings/Cello Section/susvib/susvib_E1_v3_1.wav` | CC0 |
| `cello/G2.m4a` | G2 | `Strings/Cello Section/susvib/susvib_G1_v3_1.wav` | CC0 |
| `cello/B2.m4a` | B2 | `Strings/Cello Section/susvib/susvib_B1_v3_1.wav` | CC0 |
| `cello/D3.m4a` | D3 | `Strings/Cello Section/susvib/susvib_D2_v3_1.wav` | CC0 |
| `cello/F3.m4a` | F3 | `Strings/Cello Section/susvib/susvib_F2_v3_1.wav` | CC0 |
| `cello/A3.m4a` | A3 | `Strings/Cello Section/susvib/susvib_A2_v3_1.wav` | CC0 |
| `cello/C4.m4a` | C4 | `Strings/Cello Section/susvib/susvib_C3_v3_1.wav` | CC0 |
| `cello/E4.m4a` | E4 | `Strings/Cello Section/susvib/susvib_E3_v3_1.wav` | CC0 |
| `cello/G4.m4a` | G4 | `Strings/Cello Section/susvib/susvib_G3_v3_1.wav` | CC0 |
| `cello/B4.m4a` | B4 | `Strings/Cello Section/susvib/susvib_B3_v3_1.wav` | CC0 |

## trumpet

Trumpet, sus（無弱音器、無 vibrato）, v3（最強力度層）；原檔音名比實際音高低一個八度（例：原檔 F2 = 實際 F3），已依實測基頻換算。

| 輸出檔 | 音高 | 原始檔（repo 內路徑） | 授權 |
|---|---|---|---|
| `trumpet/F3.m4a` | F3 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_F2_v3_rr1.wav` | CC0 |
| `trumpet/A3.m4a` | A3 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_A2_v3_rr1.wav` | CC0 |
| `trumpet/C4.m4a` | C4 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_C3_v3_rr1.wav` | CC0 |
| `trumpet/Ds4.m4a` | D#4 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_D#3_v3_rr1.wav` | CC0 |
| `trumpet/G4.m4a` | G4 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_G3_v3_rr1.wav` | CC0 |
| `trumpet/As4.m4a` | A#4 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_A#3_v3_rr1.wav` | CC0 |
| `trumpet/D5.m4a` | D5 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_D4_v3_rr1.wav` | CC0 |
| `trumpet/F5.m4a` | F5 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_F4_v3_rr1.wav` | CC0 |
| `trumpet/A5.m4a` | A5 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_A4_v3_rr1.wav` | CC0 |
| `trumpet/C6.m4a` | C6 | `Brass/Trumpet/sus/Sum_SHTrumpet_sus_C5_v3_rr1.wav` | CC0 |

## piano（v1.6）

VSCO 2 CE `Keys/Upright Piano`，dyn2（中力度層）、rr1。資料夾內 `Info.txt`：由 Ivy Audio 的 Simon Dalzell 取樣，Versilian Studios 授權散布，鼓勵標示原作者與 Versilian Studios。
原檔編號 `i` 的實際音高為 MIDI `21 + 2i`（每 4 個半音一檔），取 F2–A5 這段；以 YIN 基頻偵測核對，偏差皆在 ±0.1 半音內。

處理與上面相同（單聲道、裁頭、3 ms 淡入、最長 2.2 秒、150 ms 淡出、-3 dBFS），但因開發機沒有 AAC 編碼器，輸出為 **16-bit 單聲道 22.05 kHz WAV**（處理腳本以 numpy／scipy 寫成）。

| 輸出檔 | 音高 | 原始檔（repo 內路徑） | 授權 |
|---|---|---|---|
| `piano/F2.wav` | F2 | `Keys/Upright Piano/Player_dyn2_rr1_010.wav` | CC0（VSCO 2 CE） |
| `piano/A2.wav` | A2 | `Keys/Upright Piano/Player_dyn2_rr1_012.wav` | CC0（VSCO 2 CE） |
| `piano/Cs3.wav` | C#3 | `Keys/Upright Piano/Player_dyn2_rr1_014.wav` | CC0（VSCO 2 CE） |
| `piano/F3.wav` | F3 | `Keys/Upright Piano/Player_dyn2_rr1_016.wav` | CC0（VSCO 2 CE） |
| `piano/A3.wav` | A3 | `Keys/Upright Piano/Player_dyn2_rr1_018.wav` | CC0（VSCO 2 CE） |
| `piano/Cs4.wav` | C#4 | `Keys/Upright Piano/Player_dyn2_rr1_020.wav` | CC0（VSCO 2 CE） |
| `piano/F4.wav` | F4 | `Keys/Upright Piano/Player_dyn2_rr1_022.wav` | CC0（VSCO 2 CE） |
| `piano/A4.wav` | A4 | `Keys/Upright Piano/Player_dyn2_rr1_024.wav` | CC0（VSCO 2 CE） |
| `piano/Cs5.wav` | C#5 | `Keys/Upright Piano/Player_dyn2_rr1_026.wav` | CC0（VSCO 2 CE） |
| `piano/F5.wav` | F5 | `Keys/Upright Piano/Player_dyn2_rr1_028.wav` | CC0（VSCO 2 CE） |
| `piano/A5.wav` | A5 | `Keys/Upright Piano/Player_dyn2_rr1_030.wav` | CC0（VSCO 2 CE） |

## sax（v1.6）

Univ. of Iowa MIS（2014 錄音）Eb Alto Saxophone，vibrato、ff，原檔 24-bit／96 kHz 立體聲 AIFF；檔名音名即實際音高（以 YIN 核對，偏差皆在 ±0.2 半音內）。處理同 piano（最長 1.8 秒），輸出 16-bit 單聲道 22.05 kHz WAV。

| 輸出檔 | 音高 | 原始檔（MIS 網站路徑：`sound files/MIS Pitches - 2014/Woodwinds/Eb Alto Saxophone/`） | 授權 |
|---|---|---|---|
| `sax/Cs3.wav` | C#3 | `AltoSax.vib.ff.Db3.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/E3.wav` | E3 | `AltoSax.vib.ff.E3.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/G3.wav` | G3 | `AltoSax.vib.ff.G3.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/As3.wav` | A#3 | `AltoSax.vib.ff.Bb3.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/Cs4.wav` | C#4 | `AltoSax.vib.ff.Db4.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/E4.wav` | E4 | `AltoSax.vib.ff.E4.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/G4.wav` | G4 | `AltoSax.vib.ff.G4.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/As4.wav` | A#4 | `AltoSax.vib.ff.Bb4.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/Cs5.wav` | C#5 | `AltoSax.vib.ff.Db5.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/E5.wav` | E5 | `AltoSax.vib.ff.E5.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/G5.wav` | G5 | `AltoSax.vib.ff.G5.stereo.aif` | Iowa MIS（無使用限制） |
| `sax/Gs5.wav` | G#5 | `AltoSax.vib.ff.Ab5.stereo.aif` | Iowa MIS（無使用限制） |
