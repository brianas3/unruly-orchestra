// 好友挑戰：沒有後端，挑戰資料直接編進網址（?ch=曲目.難度.種子.分數.代號）。
// 好友開連結後會自動套用同一首曲子、難度與種子，打完直接跟連結裡的分數比。
// 只含系統隨機代號與分數，不含任何個資。
import { songById } from './songs.js';

const MAX_NAME = 30;

export function encodeChallenge({ song, difficulty, seed, score, name }) {
  return [song, difficulty, seed, Math.round(score), encodeURIComponent(String(name).slice(0, MAX_NAME))].join('.');
}

/** 解析 ?ch= 的值；格式不對、曲目不存在、數字不合理一律回傳 null */
export function parseChallenge(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw.split('.');
  if (parts.length !== 5) return null;
  const [song, diff, seed, score, nameEnc] = parts;
  const difficulty = Number(diff);
  const seedN = Number(seed);
  const scoreN = Number(score);
  if (songById(song).id !== song) return null;
  if (![1, 2, 3].includes(difficulty)) return null;
  if (!Number.isInteger(seedN) || seedN < 0 || !Number.isInteger(scoreN) || scoreN < 0) return null;
  let name;
  try {
    name = decodeURIComponent(nameEnc).slice(0, MAX_NAME);
  } catch {
    return null;
  }
  return { song, difficulty, seed: seedN, score: scoreN, name: name || '神祕指揮' };
}

export function challengeUrl(href, c) {
  const u = new URL(href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('ch', encodeChallenge(c));
  return u.toString();
}

/** 這場有沒有跟挑戰條件相同？不同曲目／難度／種子就不比較 */
export const sameSetup = (c, { song, difficulty, seed }) => !!c && c.song === song && c.difficulty === difficulty && c.seed === seed;

/** @returns {'win'|'tie'|'lose'} */
export const judge = (c, score) => (Math.round(score) > c.score ? 'win' : Math.round(score) === c.score ? 'tie' : 'lose');
