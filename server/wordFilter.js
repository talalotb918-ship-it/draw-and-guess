import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedDir = path.join(__dirname, "..", "shared");

function loadList(file) {
  const raw = readFileSync(path.join(sharedDir, file), "utf-8");
  return JSON.parse(raw);
}

const badWordsAr = loadList("badwords.ar.json");
const badWordsEn = loadList("badwords.en.json");
const ALL_BAD_WORDS = [...badWordsAr, ...badWordsEn].map(normalize);

// Strips Arabic diacritics/tatweel, normalizes alef/yeh variants, lowercases,
// and collapses repeated letters (so "لعععين" / "fuuuuck" still match).
export function normalize(text) {
  return text
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "") // diacritics + tatweel
    .replace(/[إأآا]/g, "ا")
    .replace(/[ىي]/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/(.)\1{2,}/g, "$1$1");
}

export function containsBadWords(text) {
  const normalized = normalize(text);
  if (!normalized) return false;
  return ALL_BAD_WORDS.some((bad) => bad && normalized.includes(bad));
}
