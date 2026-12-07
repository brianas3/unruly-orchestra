# 曲目來源與編曲說明

更新：2026-12-07。遊戲使用主題選段及自製三聲部伴奏，不是原曲全曲或正式演奏版。沒有下載第三方 MIDI 或商業錄音。

旋律、伴奏可由 `app/scripts/build-midi.mjs`、`library-arrangements.mjs` 重建。原有三首 MIDI 保持不變。分組表示本遊戲編曲的節奏挑戰，與設定頁的遊戲難度分開。

| 分組 | 曲目／作者 | 本遊戲處理 | 核對來源 |
|---|---|---|---|
| 入門 | 小星星／法國民謠 | 原有 D 大調三聲部 | [原旋律條目](https://en.wikipedia.org/wiki/Ah!_vous_dirai-je,_maman)；原有 build-midi.mjs |
| 入門 | 兩隻老虎／法國民謠 | D 大調、重複主題 | [原旋律條目](https://en.wikipedia.org/wiki/Fr%C3%A8re_Jacques)；亦為原有 Markov 語料 |
| 入門 | 歡樂頌／貝多芬 | 原有第九交響曲主題 | [原作與歷史樂譜](https://imslp.org/wiki/Symphony_No.9,_Op.125_(Beethoven,_Ludwig_van)) |
| 入門 | 卡農／帕海貝爾 | D 大調、旋律節奏增值；長音主題接二分音符變化，未實作完整卡農輪唱 | [原作與歷史樂譜](https://imslp.org/wiki/Canon_and_Gigue_in_D_major,_P.37_(Pachelbel,_Johann)) |
| 中等 | G 大調小步舞曲／佩措爾德 | BWV Anh.114 前 16 小節，移至 D 大調 | [Mutopia 樂譜原始檔](https://github.com/MutopiaProject/MutopiaProject/blob/master/ftp/BachJS/BWVAnh114/anna-magdalena-04/anna-magdalena-04.ly)，Allen Garvin，Public Domain；原檔亦註明 attributed to Christian Petzold |
| 中等 | 聖誕鈴聲／J. L. Pierpont | 原有 D 大調副歌 | [1857 年版](https://www.loc.gov/item/ihas.200000009/)；原有 build-midi.mjs |
| 中等 | 四季・春／韋瓦第 | 第一樂章開頭主題，E 大調降至 D 大調；補弱起、末兩小節自寫回接、略裝飾音 | [Mutopia 301](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=301)；[旋律原始檔](https://github.com/MutopiaProject/MutopiaProject/blob/master/ftp/VivaldiA/O8/spring/spring-lys/spring1a.ly)；Anonymous，2010，CC BY-SA 3.0 |
| 中等 | 泰綺思冥想曲／馬斯奈 | D 大調開頭主題簡編；連音與裝飾簡化，末四小節自寫回接 | [Cantorion 歷史掃描譜](https://cantorion.org/music/723/Tha%C3%AFs-M%C3%A9ditation)，Marsick 編訂，頁面標示 Public domain；以最後一頁獨奏部核對主題 |
| 進階 | 土耳其進行曲／莫札特 | K.331 開頭主題，上聲部單旋律、保留 2/4；弱起補休止後重複 | [Mutopia 原始檔](https://github.com/MutopiaProject/MutopiaProject/blob/master/ftp/MozartWA/KV331/KV331_3_RondoAllaTurca/KV331_3_RondoAllaTurca-lys/KV331_3_RondoAllaTurca.ly)，Rune Zedeler、Chris Sawer，Public Domain |
| 進階 | 小狗圓舞曲／蕭邦 | Op.64 No.1 開頭 20 小節簡編，D♭ 大調升至 D 大調、略裝飾音、結尾改自寫終止式，保留 3/4 | [Mutopia 原始檔與來源](https://github.com/MutopiaProject/MutopiaProject/tree/master/ftp/ChopinFF/O64/chopin_valse_op64_no1/chopin_valse_op64_no1-lys)，Magnus Lewis-Smith，Edition Peters，Public Domain |
| 進階 | 給愛麗絲／貝多芬 | A 小調主題簡編；原 3/8 時值增倍為 3/4，弱起補休止、段尾簡化 | [Mutopia 原始檔](https://github.com/MutopiaProject/MutopiaProject/blob/master/ftp/BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly)，Stelios Samelis，Breitkopf & Härtel 1888，Public Domain |
| 進階 | 小夜曲／莫札特 | K.525 第一樂章開頭主題，G 大調降至 D 大調，略裝飾、末小節自寫回接後重複 | [Mutopia 旋律](https://github.com/MutopiaProject/MutopiaProject/blob/master/ftp/MozartWA/KV525/eine-kleine-nachtmusik-mvt1/eine-kleine-nachtmusik-mvt1-lys/violin1.ly)，Anonymous；同目錄 mutopiaheaders.ly 標示 Public Domain |

## 《春》的來源標示與授權

參考來源：Antonio Vivaldi, *La Primavera / Spring*, Mutopia-2010/02/08-301，排譜者 Anonymous，2010。[原始授權標頭](https://github.com/MutopiaProject/MutopiaProject/blob/master/ftp/VivaldiA/O8/spring/spring-lys/spring-header.ly)。

此來源版本標示 [Creative Commons Attribution-ShareAlike 3.0 Unported](https://creativecommons.org/licenses/by-sa/3.0/)，不能把該版本統稱為 Public Domain。本專案基於該來源改寫的《春》編曲資料（`library-arrangements.mjs` 的 spring 項目）及產出的 `spring.mid`、`spring.meta.json` 依同一授權提供；改動如上表。此標示不變更其餘曲目、程式或取樣的既有授權。

## 即興與聲音

`gen-phrases.mjs` 保留原有 D／A／G 的二階 Markov 樂句；新增和弦沿用節奏並將音高映射至該和弦音。母句為四拍，播放二拍／三拍曲目時裁至小節末，不改變原曲拍號。語料為原有民謠主題與自寫號角式琶音，詳見該腳本。

實際發聲仍使用專案原有取樣／合成器，取樣授權另見 `../samples/SOURCES.md`。古典作品本身、現代編曲、排譜與錄音的權利須分別判斷；此清單沒有授權任何未列入的流行歌、現代改編或商業錄音。《新天堂樂園》未加入。
