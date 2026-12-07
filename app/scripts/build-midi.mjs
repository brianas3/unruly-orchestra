// 三聲部自編曲 → public/score/<id>.mid ＋ <id>.meta.json（曲目清單與 src/core/songs.js 對應）
// 原曲為公有領域；參考版本及《春》的 CC BY-SA 標示見 public/score/SOURCES.md。
// 之後若改用 MuseScore 編曲，
// 只要輸出同樣三個音軌名稱（violin / trumpet / cello）的 MIDI 覆蓋 <id>.mid 即可。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pkg from '@tonejs/midi';
import { LIBRARY_ARRANGEMENTS } from './library-arrangements.mjs';
const { Midi } = pkg;

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/score');
fs.mkdirSync(out, { recursive: true });

const join = (...bars) => bars.join(' | ');
// 以下保留原三首 D 大調、4/4 編曲；新增曲目由 library-arrangements.mjs 提供。
// 記法：'音名:拍數'，r = 休止，| = 小節線
const D_CHORD = { violin: ['F#5'], trumpet: ['A4'], cello: ['D3'] };
const SONGS = [];

// ---- 歡樂頌 ----
{
  const A1 = 'F#5:1 F#5:1 G5:1 A5:1 | A5:1 G5:1 F#5:1 E5:1 | D5:1 D5:1 E5:1 F#5:1';
  const B1 = 'D3:1 A2:1 D3:1 F#3:1 | A2:1 E3:1 A2:1 C#3:1 | D3:1 A2:1 D3:1 F#3:1';
  const T1 = 'A4:2 D5:2 | C#5:2 A4:2 | F#4:2 A4:2';
  SONGS.push({
    id: 'ode',
    title: '歡樂頌（貝多芬第九號交響曲主題）',
    key: 'D',
    bpm: 108,
    violin: join(
      `${A1} | F#5:1.5 E5:.5 E5:2`,
      `${A1} | E5:1.5 D5:.5 D5:2`,
      'E5:1 E5:1 F#5:1 D5:1 | E5:1 F#5:.5 G5:.5 F#5:1 D5:1 | E5:1 F#5:.5 G5:.5 F#5:1 E5:1 | D5:1 E5:1 A4:2',
      `${A1} | E5:1.5 D5:.5 D5:2`,
    ),
    trumpet: join(
      `${T1} | A4:1.5 A4:.5 A4:2`,
      `${T1} | G4:1.5 F#4:.5 F#4:2`,
      'E4:2 A4:2 | A4:2 F#4:2 | E4:2 A4:2 | F#4:1 G#4:1 A4:2',
      `${T1} | G4:1.5 F#4:.5 F#4:2`,
    ),
    cello: join(
      `${B1} | A2:1 E3:1 A2:2`,
      `${B1} | A2:1 A2:1 D3:2`,
      'A2:1 C#3:1 E3:1 A2:1 | D3:1 F#3:1 D3:1 A2:1 | A2:1 C#3:1 E3:1 C#3:1 | B2:1 E3:1 A2:2',
      `${B1} | A2:1 A2:1 D3:2`,
    ),
    // 每小節和弦（小號即興樂句以此為條件）
    chords: ['D', 'A', 'D', 'A', 'D', 'A', 'D', 'D', 'A', 'D', 'A', 'A', 'D', 'A', 'D', 'D'],
    tutorialChord: D_CHORD,
  });
}

// ---- 小星星（Ah! vous dirai-je, maman）：A–B–A 共 12 小節，慢、全是四分音符 ----
{
  const VA = 'D5:1 D5:1 A5:1 A5:1 | B5:1 B5:1 A5:2 | G5:1 G5:1 F#5:1 F#5:1 | E5:1 E5:1 D5:2';
  const VB = 'A5:1 A5:1 G5:1 G5:1 | F#5:1 F#5:1 E5:2';
  const TA = 'A4:2 F#4:2 | G4:2 F#4:2 | B4:2 A4:2 | G4:2 F#4:2';
  const TB = 'F#4:2 B4:2 | A4:2 C#5:2';
  const CA = 'D3:1 A2:1 D3:1 F#3:1 | G2:1 B2:1 D3:2 | G2:1 B2:1 D3:1 A2:1 | A2:1 C#3:1 D3:2';
  const CB = 'D3:1 F#3:1 G2:1 B2:1 | D3:1 F#3:1 A2:2';
  SONGS.push({
    id: 'twinkle',
    title: '小星星（Ah! vous dirai-je, maman）',
    key: 'D',
    bpm: 88,
    violin: join(VA, VB, VB, VA),
    trumpet: join(TA, TB, TB, TA),
    cello: join(CA, CB, CB, CA),
    // 半小節換一次和弦的小節，取前半的和弦
    chords: ['D', 'G', 'G', 'A', 'D', 'D', 'D', 'D', 'D', 'G', 'G', 'A'],
    tutorialChord: D_CHORD,
  });
}

// ---- Jingle Bells 副歌（J. L. Pierpont, 1857）：16 小節，快、有附點與八分音符 ----
{
  const V1 = 'F#5:1 F#5:1 F#5:2 | F#5:1 F#5:1 F#5:2 | F#5:1 A5:1 D5:1.5 E5:.5 | F#5:4';
  const V2 = 'G5:1 G5:1 G5:1.5 G5:.5 | G5:1 F#5:1 F#5:1 F#5:.5 F#5:.5';
  const T1 = 'D5:1 D5:1 D5:2 | D5:1 D5:1 D5:2 | D5:2 A4:2 | A4:1 D5:1 A4:2';
  const T2 = 'B4:1 B4:1 B4:2 | A4:2 A4:2';
  const C1 = 'D3:1 A2:1 D3:1 A2:1 | D3:1 A2:1 D3:1 A2:1 | D3:1 A2:1 D3:1 A2:1 | D3:1 A2:1 D3:1 F#3:1';
  const C2 = 'G2:1 D3:1 G2:1 D3:1 | D3:1 A2:1 D3:1 A2:1';
  SONGS.push({
    id: 'jingle',
    title: 'Jingle Bells（聖誕鈴聲）',
    key: 'D',
    bpm: 126,
    violin: join(V1, V2, 'F#5:1 E5:1 E5:1 F#5:1 | E5:2 A5:2', V1, V2, 'A5:1 A5:1 G5:1 E5:1 | D5:4'),
    trumpet: join(T1, T2, 'B4:2 B4:2 | A4:2 C#5:2', T1, T2, 'C#5:2 C#5:2 | A4:4'),
    // 第 7 小節是屬和弦的屬和弦（E）：低音只放根音與五音，不放三音，避開調外音 G#
    cello: join(C1, C2, 'E3:1 B2:1 E3:1 B2:1 | A2:1 E3:1 A2:1 C#3:1', C1, C2, 'A2:1 E3:1 A2:1 C#3:1 | D3:1 A2:1 D3:2'),
    chords: ['D', 'D', 'D', 'D', 'G', 'D', 'A', 'A', 'D', 'D', 'D', 'D', 'G', 'D', 'A', 'D'],
    tutorialChord: D_CHORD,
  });
}

function build(song) {
  const BPB = song.beatsPerBar || 4;
  const midi = new Midi();
  midi.header.setTempo(song.bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [BPB, 4] });
  const secPerBeat = 60 / song.bpm;

  function addTrack(name, src, velocity) {
    const tr = midi.addTrack();
    tr.name = name;
    let beat = 0;
    for (const bar of src.split('|')) {
      const start = beat;
      for (const tok of bar.trim().split(/\s+/)) {
        const [n, d] = tok.split(':');
        const dur = parseFloat(d);
        if (n !== 'r') tr.addNote({ name: n, time: beat * secPerBeat, duration: dur * secPerBeat * 0.92, velocity });
        beat += dur;
      }
      if (Math.abs(beat - start - BPB) > 1e-9) throw new Error(`${song.id}/${name}: 小節長度不是 ${BPB} 拍：「${bar}」`);
    }
    return beat;
  }

  const lens = [addTrack('violin', song.violin, 0.85), addTrack('trumpet', song.trumpet, 0.6), addTrack('cello', song.cello, 0.8)];
  if (new Set(lens).size !== 1) throw new Error(`${song.id}: 三聲部長度不一致: ${lens}`);
  if (lens[0] !== song.chords.length * BPB) throw new Error(`${song.id}: 和弦數（${song.chords.length}）與小節數（${lens[0] / BPB}）不符`);

  fs.writeFileSync(path.join(out, `${song.id}.mid`), Buffer.from(midi.toArray()));
  fs.writeFileSync(
    path.join(out, `${song.id}.meta.json`),
    JSON.stringify({ title: song.title, key: song.key, bpm: song.bpm, beatsPerBar: BPB, bars: song.chords.length, chords: song.chords, tutorialChord: song.tutorialChord }, null, 2),
  );
  console.log(`${song.id}.mid：${lens[0]} 拍（${lens[0] / BPB} 小節），${song.bpm} BPM`);
}

[...SONGS, ...LIBRARY_ARRANGEMENTS].forEach(build);
