// 新增曲目的主題簡編。只轉寫公有領域旋律；伴奏由本專案另寫。
// 來源、移調與節奏簡化見 public/score/SOURCES.md；不匯入外部 MIDI 或錄音。
import { SONGS } from '../src/core/songs.js';

const pitches = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const semitones = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function transpose(src, amount) {
  return src.replace(/([A-G])([#b]?)(\d)(?=:)/g, (_, name, acc, oct) => {
    const m = 12 * (Number(oct) + 1) + semitones[name] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + amount;
    return pitches[m % 12] + (Math.floor(m / 12) - 1);
  });
}
// 根音、三音、五音。每小節一個和弦；原曲中的經過和聲簡化為功能和弦。
export const HARMONY = {
  D: ['D3', 'F#4', 'A4'], A: ['A2', 'C#4', 'E4'], G: ['G2', 'B3', 'D4'],
  Bm: ['B2', 'D4', 'F#4'], Em: ['E3', 'G4', 'B4'], 'F#m': ['F#2', 'A3', 'C#4'],
  Am: ['A2', 'C4', 'E4'], E: ['E3', 'G#4', 'B4'], B: ['B2', 'D#4', 'F#4'],
  C: ['C3', 'E4', 'G4'], Dm: ['D3', 'F4', 'A4'],
};
const added = [];
function add(id, melody, chords, { shift = 0, key = 'D' } = {}) {
  const sg = SONGS.find((s) => s.id === id);
  const bpb = sg.beatsPerBar;
  if (melody.length !== sg.bars || chords.length !== sg.bars) throw new Error(`${id}: 編曲與清單小節數不符`);
  added.push({
    id, title: `${sg.title}（主題選段・本專案簡編）`, key, bpm: sg.bpm, beatsPerBar: bpb,
    violin: transpose(melody.join(' | '), shift),
    trumpet: chords.map((ch) => `${HARMONY[ch][1]}:${bpb / 2} ${HARMONY[ch][2]}:${bpb / 2}`).join(' | '),
    cello: chords.map((ch) => `${HARMONY[ch][0]}:${bpb}`).join(' | '),
    chords,
    tutorialChord: { violin: [key === 'Am' ? 'E5' : 'F#5'], trumpet: [key === 'Am' ? 'C5' : 'A4'], cello: [key === 'Am' ? 'A2' : 'D3'] },
  });
}
const repeat = (bars) => [...bars, ...bars];

add('frere', repeat([
  'D5:1 E5:1 F#5:1 D5:1', 'D5:1 E5:1 F#5:1 D5:1',
  'F#5:1 G5:1 A5:2', 'F#5:1 G5:1 A5:2',
  'A5:.5 B5:.5 A5:.5 G5:.5 F#5:1 D5:1', 'A5:.5 B5:.5 A5:.5 G5:.5 F#5:1 D5:1',
  'D5:1 A4:1 D5:2', 'D5:1 A4:1 D5:2',
]), repeat(['D', 'D', 'D', 'D', 'G', 'D', 'A', 'D']));

// 第一輪長音，第二輪二分音符：節奏增值的慢速主題，不是完整卡農。
add('canon', [
  ...['F#5', 'E5', 'D5', 'C#5', 'B4', 'A4', 'B4', 'C#5'].map((n) => `${n}:4`),
  'D5:2 F#5:2', 'A5:2 G5:2', 'F#5:2 D5:2', 'F#5:2 E5:2',
  'D5:2 B4:2', 'D5:2 A4:2', 'G4:2 B4:2', 'A4:2 C#5:2',
], repeat(['D', 'A', 'Bm', 'F#m', 'G', 'D', 'G', 'A']));

const minuetA = [
  'D5:1 G4:.5 A4:.5 B4:.5 C5:.5', 'D5:1 G4:1 G4:1',
  'E5:1 C5:.5 D5:.5 E5:.5 F#5:.5', 'G5:1 G4:1 G4:1',
  'C5:1 D5:.5 C5:.5 B4:.5 A4:.5', 'B4:1 C5:.5 B4:.5 A4:.5 G4:.5',
];
add('minuet', [...minuetA, 'F#4:1 G4:.5 A4:.5 B4:.5 G4:.5', 'A4:3', ...minuetA, 'A4:1 B4:.5 A4:.5 G4:.5 F#4:.5', 'G4:3'],
  ['D', 'D', 'G', 'D', 'A', 'D', 'A', 'A', 'D', 'D', 'G', 'D', 'A', 'D', 'A', 'D'], { shift: 7 });

const springA = 'G#5:.5 G#5:.5 G#5:.5 F#5:.25 E5:.25 B5:1.5 B5:.25 A5:.25';
add('spring', [
  'r:3.5 E5:.5', springA, springA, 'G#5:.5 A5:.25 B5:.25 A5:.5 G#5:.5 F#5:.5 D#5:.5 B4:.5 E5:.5',
  springA, springA, 'G#5:.5 A5:.25 B5:.25 A5:.5 G#5:.5 F#5:1 r:.5 E5:.5',
  'B5:.5 A5:.25 G#5:.25 A5:.5 B5:.5 C#6:.5 B5:1 E5:.5',
  'B5:.5 A5:.25 G#5:.25 A5:.5 B5:.5 C#6:.5 B5:1 E5:.5',
  'C#6:.5 B5:1 A5:.5 G#5:.5 F#5:.25 E5:.25 F#5:1',
  'E5:1 r:.5 E5:.5 B5:.5 A5:.25 G#5:.25 A5:.5 B5:.5',
  'C#6:.5 B5:1 E5:.5 B5:.5 A5:.25 G#5:.25 A5:.5 B5:.5',
  'C#6:.5 B5:1 E5:.5 C#6:.5 B5:1 A5:.5',
  'G#5:.5 F#5:.25 E5:.25 F#5:1 E5:2',
  'F#5:1 G#5:1 F#5:1 B4:1', 'E5:4',
], ['D', 'D', 'D', 'A', 'D', 'D', 'A', 'D', 'D', 'A', 'D', 'D', 'A', 'D', 'A', 'D'], { shift: -2 });

// 開頭主題去除裝飾、將連音群簡化；末四小節為自寫的回接。
add('thais', [
  'F#5:2 D5:1 A4:.5 D5:.5', 'B5:2 C#6:1 D6:1',
  'D5:1.5 E5:.5 F#5:.25 G5:.25 F#5:.25 E5:.25 A5:.5 A4:.5',
  'B4:3 C#5:.5 D5:.5', 'F#5:.5 E5:.5 A5:2 D#5:.5 E5:.5',
  'F#5:.5 G5:.5 A5:.5 B5:.5 B5:1 B4:1',
  'C#5:2 D5:.5 E5:.5 D5:.25 C#5:.25 D5:.5', 'E5:2 F5:2',
  'F#5:2 E5:1 D5:1', 'B4:2 D5:1 F#5:1', 'E5:2 C#5:1 A4:1', 'D5:4',
], ['D', 'D', 'D', 'G', 'A', 'Bm', 'A', 'Dm', 'D', 'G', 'A', 'D']);

add('turkish', repeat([
  'r:1 B4:.25 A4:.25 G#4:.25 A4:.25',
  'C5:.5 r:.5 D5:.25 C5:.25 B4:.25 C5:.25',
  'E5:.5 r:.5 F5:.25 E5:.25 D#5:.25 E5:.25',
  'B5:.25 A5:.25 G#5:.25 A5:.25 B5:.25 A5:.25 G#5:.25 A5:.25',
  'C6:1 A5:.5 C6:.5', 'B5:.5 A5:.5 G5:.5 A5:.5',
  'B5:.5 A5:.5 G5:.5 A5:.5', 'B5:.5 A5:.5 G5:.5 F#5:.5', 'E5:2',
]), repeat(['Am', 'Am', 'Am', 'Am', 'Am', 'Em', 'Em', 'B', 'Em']), { key: 'Am' });

const waltz = 'G4:.5 Ab4:.5 C5:.5 Bb4:.5 G4:.5 Ab4:.5';
const waltz2 = 'C5:.5 Bb4:.5 G4:.5 Ab4:.5 C5:.5 Bb4:.5';
add('minute', [
  'Ab4:1 G4:.5 Ab4:.5 C5:.5 Bb4:.5',
  'G4:.5 Ab4:.5 Bb4:.5 Ab4:.5 C5:.5 Bb4:.5', waltz, waltz2, waltz, waltz2, waltz,
  'Bb4:.5 C5:.5 Db5:.5 Eb5:.5 F5:.5 Gb5:.5',
  'Bb5:1.5 Ab5:.5 Gb5:.5 F5:.5', 'F5:.5 Eb5:.5 Eb5:.5 D5:.5 Eb5:1',
  'Bb5:1.5 Ab5:.5 Gb5:.5 F5:.5', 'F5:.5 Eb5:.5 D5:.5 Eb5:.5 F5:.5 Bb4:.5',
  waltz, waltz2, waltz, 'Bb4:.5 C5:.5 Db5:.5 Eb5:.5 F5:.5 Gb5:.5',
  'Bb5:1.5 Ab5:.5 Gb5:.5 F5:.5', 'F5:.5 Eb5:.5 Eb5:.5 D5:.5 Eb5:1',
  'Bb5:1.5 Ab5:.5 Gb5:.5 F5:.5', 'Db6:1 Ab5:1 Db5:1',
], ['A', 'A', 'A', 'A', 'A', 'A', 'A', 'D', 'G', 'Em', 'G', 'A', 'A', 'A', 'A', 'D', 'G', 'Em', 'A', 'D'], { shift: 1 });

add('elise', repeat([
  'r:2 E5:.5 D#5:.5', 'E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5',
  'A4:1 C4:.5 E4:.5 A4:.5 B4:.5', 'C5:1 E4:.5 G#4:.5 B4:.5 C5:.5',
  'D5:1 E4:.5 E5:.5 D#5:.5 E5:.5', 'D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 A4:.5',
  'B4:1 E4:.5 C5:.5 B4:.5 G#4:.5', 'A4:3',
]), repeat(['E', 'E', 'Am', 'E', 'E', 'Am', 'E', 'Am']), { key: 'Am' });

add('nachtmusik', repeat([
  'G5:1 r:.5 D5:.5 G5:1 r:.5 D5:.5', 'G5:.5 D5:.5 G5:.5 B5:.5 D6:1 r:1',
  'C6:1 r:.5 A5:.5 C6:1 r:.5 A5:.5', 'C6:.5 A5:.5 F#5:.5 A5:.5 D5:1 r:1',
  'G5:.5 r:.5 G5:1.5 B5:.5 A5:.5 G5:.5', 'G5:.5 F#5:.5 F#5:1.5 A5:.5 C6:.5 F#5:.5',
  'A5:.5 G5:.5 G5:1.5 B5:.5 A5:.5 G5:.5', 'F#5:1 A5:1 G5:2',
]), repeat(['D', 'D', 'A', 'A', 'D', 'A', 'D', 'D']), { shift: -5 });

export const LIBRARY_ARRANGEMENTS = added;
