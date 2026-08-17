import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";
import { normalize } from "./wordFilter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedDir = path.join(__dirname, "..", "shared");

const wordBanks = {
  ar: JSON.parse(readFileSync(path.join(sharedDir, "words.ar.json"), "utf-8")),
  en: JSON.parse(readFileSync(path.join(sharedDir, "words.en.json"), "utf-8")),
};

function flatWords(language) {
  const bank = wordBanks[language] || wordBanks.ar;
  const entries = [];
  for (const category of Object.keys(bank)) {
    for (const word of bank[category]) entries.push({ word, category });
  }
  return entries;
}

/** Picks up to `count` unused words, preferring distinct categories. */
export function pickWordChoices(language, usedWords, count = 3) {
  const pool = flatWords(language).filter((e) => !usedWords.has(e.word));
  const source = pool.length >= count ? pool : flatWords(language); // reshuffle if exhausted
  const shuffled = [...source].sort(() => Math.random() - 0.5);
  const seenCategories = new Set();
  const picks = [];
  for (const entry of shuffled) {
    if (picks.length >= count) break;
    if (seenCategories.has(entry.category) && picks.length < count - 1) continue;
    seenCategories.add(entry.category);
    picks.push(entry.word);
  }
  while (picks.length < count && shuffled.length) {
    const candidate = shuffled[picks.length % shuffled.length].word;
    if (!picks.includes(candidate)) picks.push(candidate);
    else break;
  }
  return picks;
}

/** Returns a masked-progress pattern: array of {char, revealed} per visible slot (spaces auto-revealed). */
export function buildMask(word, revealedIndexes) {
  return word.split("").map((ch, i) => ({
    char: ch === " " ? " " : revealedIndexes.has(i) || ch === " " ? ch : null,
    isSpace: ch === " ",
  }));
}

export function pickHintIndex(word, revealedIndexes) {
  const candidates = [];
  for (let i = 0; i < word.length; i++) {
    if (word[i] !== " " && !revealedIndexes.has(i)) candidates.push(i);
  }
  if (!candidates.length) return -1;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function isCorrectGuess(guessText, word) {
  return normalize(guessText) === normalize(word);
}

/**
 * Points per correct guess scale DOWN as the room gets bigger (more guessers means
 * more scoring opportunities per rotation), so reaching the target score takes a
 * comparable number of rotations regardless of player count (~3-4 draws per player).
 * remainingRatio in [0,1].
 */
export function calcGuesserPoints(remainingRatio, isFirst, guessersCount = 1) {
  const perGuesserBudget = 20 / Math.max(1, guessersCount);
  const ratio = Math.max(0, Math.min(1, remainingRatio));
  const raw = perGuesserBudget * (0.5 + ratio) + (isFirst ? perGuesserBudget * 0.25 : 0);
  return Math.max(3, Math.round(raw));
}

export function calcDrawerPointsForGuess(guesserPoints) {
  return Math.max(1, Math.round(guesserPoints * 0.4));
}
