// 《歡樂頌》三聲部自編曲 → public/score/ode.mid ＋ ode.meta.json
// 曲子為公有領域；此編曲為本專案自製。之後若改用 MuseScore 編曲，
// 只要輸出同樣三個音軌名稱（violin / trumpet / cello）的 MIDI 覆蓋 ode.mid 即可。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pkg from '@tonejs/midi';
const { Midi } = pkg;

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/score');
fs.mkdirSync(out, { recursive: true });

const BPM = 108;
// 每小節 4 拍，D 大調。記法：'音名:拍數'，r = 休止
const A1 = 'F#5:1 F#5:1 G5:1 A5:1 | A5:1 G5:1 F#5:1 E5:1 | D5:1 D5:1 E5:1 F#5:1';
const violin = [
  `${A1} | F#5:1.5 E5:.5 E5:2`,
  `${A1} | E5:1.5 D5:.5 D5:2`,
  'E5:1 E5:1 F#5:1 D5:1 | E5:1 F#5:.5 G5:.5 F#5:1 D5:1 | E5:1 F#5:.5 G5:.5 F#5:1 E5:1 | D5:1 E5:1 A4:2',
  `${A1} | E5:1.5 D5:.5 D5:2`,
].join(' | ');

const B1 = 'D3:1 A2:1 D3:1 F#3:1 | A2:1 E3:1 A2:1 C#3:1 | D3:1 A2:1 D3:1 F#3:1';
const cello = [
  `${B1} | A2:1 E3:1 A2:2`,
  `${B1} | A2:1 A2:1 D3:2`,
  'A2:1 C#3:1 E3:1 A2:1 | D3:1 F#3:1 D3:1 A2:1 | A2:1 C#3:1 E3:1 C#3:1 | B2:1 E3:1 A2:2',
  `${B1} | A2:1 A2:1 D3:2`,
].join(' | ');

const T1 = 'A4:2 D5:2 | C#5:2 A4:2 | F#4:2 A4:2';
const trumpet = [
  `${T1} | A4:1.5 A4:.5 A4:2`,
  `${T1} | G4:1.5 F#4:.5 F#4:2`,
  'E4:2 A4:2 | A4:2 F#4:2 | E4:2 A4:2 | F#4:1 G#4:1 A4:2',
  `${T1} | G4:1.5 F#4:.5 F#4:2`,
].join(' | ');

// 每小節和弦（小號即興樂句以此為條件）
const chords = ['D', 'A', 'D', 'A', 'D', 'A', 'D', 'D', 'A', 'D', 'A', 'A', 'D', 'A', 'D', 'D'];

const midi = new Midi();
midi.header.setTempo(BPM);
midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] });
const secPerBeat = 60 / BPM;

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
    if (Math.abs(beat - start - 4) > 1e-9) throw new Error(`${name}: 小節長度不是 4 拍：「${bar}」`);
  }
  return beat;
}

const lens = [addTrack('violin', violin, 0.85), addTrack('trumpet', trumpet, 0.6), addTrack('cello', cello, 0.8)];
if (new Set(lens).size !== 1) throw new Error('三聲部長度不一致: ' + lens);

fs.writeFileSync(path.join(out, 'ode.mid'), Buffer.from(midi.toArray()));
fs.writeFileSync(
  path.join(out, 'ode.meta.json'),
  JSON.stringify({ title: '歡樂頌（貝多芬第九號交響曲主題）', key: 'D', bpm: BPM, beatsPerBar: 4, bars: chords.length, chords, tutorialChord: { violin: ['F#5'], trumpet: ['A4'], cello: ['D3'] } }, null, 2),
);
console.log(`ode.mid：${lens[0]} 拍（${lens[0] / 4} 小節），${BPM} BPM`);
