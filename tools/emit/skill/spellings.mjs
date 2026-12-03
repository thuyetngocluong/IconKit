// The accented spelling of every Vietnamese key of synonyms.json that is written without diacritics: tools/emit/skill/vi-spellings.json
//   { "words": { word: [spellings] } (function and container words that are no key), "excluded": { key: [glossary spellings that mean something else] }, "authored": [keys whose spelling was written by hand],
//     "english": [keys that are no Vietnamese word], "spellings": { "tra": ["trà"], "tra hang": ["trả hàng"], ... } }
// ACCENTS ARE INFORMATION: a word typed with diacritics reaches a plain key only through one of its spellings ("trả" is not the "trà" of the key "tra"); the engine reads the table generated from this file.
//
// Generation fails on: a key that is not a key of synonyms.json or is written with diacritics, a spelling that does not strip to its key or has more than the key's words,
// and an empty list. lint-search (lintSpellings) fails on a Vietnamese-looking key without a spelling, and on a derived spelling no glossary phrase or table key states.

import fs from 'node:fs'
import path from 'node:path'
import { normalize } from './glossary.mjs'

/**
 * The ONE normaliser of the Vietnamese spellings that are the same word: the old and the new tone placement ("xoá" = "xóa", "huỷ" = "hủy", "khoẻ" = "khỏe") and the i / y of the syllables that Vietnamese
 * writes both ways ("kì" = "kỳ", "kí" = "ký", "lí" = "lý", "tỉ" = "tỷ", "mĩ" = "mỹ", "sĩ" = "sỹ", "hỉ" = "hỷ": the toned i of the consonants k l m s t h standing alone folds to the toned y).
 * Self-contained on purpose: the engine template embeds the source of this very function (icons.mjs.tpl `foldTone`), and lint-search folds a key's spellings with it, so there is one definition.
 * @param {string} s  lowercase NFC text
 */
export function foldTone(s) {
  const OA = { à: 'ò', á: 'ó', ả: 'ỏ', ã: 'õ', ạ: 'ọ' }
  const OE = { è: 'ò', é: 'ó', ẻ: 'ỏ', ẽ: 'õ', ẹ: 'ọ' }
  const UY = { ỳ: 'ù', ý: 'ú', ỷ: 'ủ', ỹ: 'ũ', ỵ: 'ụ' }
  const IY = { ì: 'ỳ', í: 'ý', ỉ: 'ỷ', ĩ: 'ỹ', ị: 'ỵ' }
  return s
    .replace(/o([àáảãạ])(?![\p{L}])/gu, (_, t) => `${OA[t]}a`)
    .replace(/o([èéẻẽẹ])(?![\p{L}])/gu, (_, t) => `${OE[t]}e`)
    .replace(/(?<![\p{L}])([klmsth])([ìíỉĩị])(?![\p{L}])/gu, (_, c, t) => c + IY[t])
    .replace(/(?<![\p{L}])gởi(?![\p{L}])/gu, 'gửi') // (the southern spelling of "gửi")
    .replace(/(?<!q)u([ỳýỷỹỵ])(?![\p{L}])/gu, (_, t) => `${UY[t]}y`)
}
/** Characters foldTone can change: the engine skips the fold for a phrase without any of them. */
export const FOLD_LETTERS = /[àáảãạèéẻẽẹỳýỷỹỵìíỉĩịở]/

/** lowercase NFC, one space between words: the engine's `keep` without the tone fold (foldTone is applied where the table is read, see icons.mjs.tpl). */
export const spell = (s) => String(s).toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')

/** @returns {{spellings: Record<string, string[]>, authored: Set<string>, english: Set<string>, excluded: Record<string, string[]>}} */
export function readSpellings(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  return { spellings: data.spellings ?? {}, words: data.words ?? {}, authored: new Set(data.authored ?? []), english: new Set(data.english ?? []), excluded: data.excluded ?? {} }
}

/**
 * @param {string} file         tools/emit/skill/vi-spellings.json
 * @param {Record<string, unknown>} synonyms   the shared intent table
 * @returns {Record<string, string[]>} key -> spellings (sorted by key)
 */
export function loadSpellings(file, synonyms) {
  if (!file || !fs.existsSync(file)) return {}
  const { spellings } = readSpellings(file)
  const out = {}
  for (const key of Object.keys(spellings).sort()) {
    const list = spellings[key]
    const where = `vi-spellings.json: "${key}"`
    if (!Object.hasOwn(synonyms, key)) throw new Error(`[skill] ${where} is not a key of synonyms.json`)
    if (spell(key) !== normalize(key)) throw new Error(`[skill] ${where}: the key is written with diacritics; only plain keys have spellings`)
    if (!Array.isArray(list) || !list.length || list.some((s) => typeof s !== 'string' || !s.trim())) throw new Error(`[skill] ${where}: needs a non-empty list of spellings`)
    for (const s of list) {
      if (normalize(s) !== key) throw new Error(`[skill] ${where}: the spelling "${s}" does not strip to the key`)
      if (s !== spell(s)) throw new Error(`[skill] ${where}: the spelling "${s}" must be lower-case words separated by single spaces`)
    }
    out[key] = [...new Set(list)]
  }
  // `words`: Vietnamese function / container words of the engine that are no key of the table ("khung", "hộp thoại"): the spelling a typed word must have to be them
  for (const [w, list] of Object.entries(readSpellings(file).words)) {
    if (!Array.isArray(list) || !list.length || list.some((x) => typeof x !== 'string' || normalize(x) !== w || x !== spell(x))) throw new Error(`[skill] vi-spellings.json: words "${w}": needs spellings that strip to the word`)
    if (Object.hasOwn(out, w)) throw new Error(`[skill] vi-spellings.json: words "${w}" is also a key of "spellings"`)
    out[w] = [...new Set(list)]
  }
  return out
}

/**
 * Review checks (lint-search): the problems found, as lines.
 * @param {{icons?: {name:string, tags?:string[], aliases?:string[], useCases?:string[], formerNames?:string[]}[]}[]} packs
 */
export function lintSpellings(packs, { file, synonymsFile, glossaryDir }) {
  const problems = []
  if (!fs.existsSync(file)) return { problems: [`vi-spellings.json is missing`], keys: 0, spelled: 0 }
  const { spellings, authored, english, excluded } = readSpellings(file)
  const synonyms = JSON.parse(fs.readFileSync(synonymsFile, 'utf8'))
  const keys = Object.keys(synonyms).filter((k) => !k.startsWith('_'))
  const plain = keys.filter((k) => spell(k) === normalize(k))
  // every spelling a glossary phrase or a diacritic key of the table states
  const stated = new Set(keys.filter((k) => spell(k) !== normalize(k)).map(spell))
  for (const f of fs.readdirSync(glossaryDir).filter((x) => x.endsWith('.json'))) for (const list of Object.values(JSON.parse(fs.readFileSync(path.join(glossaryDir, f), 'utf8')))) for (const ph of list) stated.add(spell(ph))
  const eng = new Set()
  const addWords = (t) => { for (const w of normalize(t).split(' ')) if (w) eng.add(w) }
  for (const p of packs) for (const icon of p.icons ?? []) { for (const t of icon.name.split('-')) eng.add(t); for (const l of [icon.tags, icon.aliases, icon.useCases, icon.formerNames]) for (const t of l ?? []) addWords(t) }
  for (const key of plain) {
    if (spellings[key]) continue
    if (english.has(key)) continue
    if (key.split(' ').every((w) => eng.has(w))) continue
    problems.push(`${JSON.stringify(key)}: a Vietnamese-looking key (some word is no word of any icon name, tag or alias) has no spelling: add it to vi-spellings.json (authored) or list it as english`)
  }
  for (const [key, list] of Object.entries(spellings)) {
    // ONE KEY, ONE WORD: the spellings of a key may differ only by tone placement and the i / y of foldTone; "khoa học" (science) and "khóa học" (course) are two words, two keys
    const words = new Set(list.map((s) => foldTone(spell(s))))
    if (words.size > 1) problems.push(`${JSON.stringify(key)}: the spellings ${list.map((s) => `"${s}"`).join(', ')} are ${words.size} different words (they may differ only by tone placement and i / y): give each its own key (a key written with diacritics, "khoa học", is the more specific one) with its own preferred lists`)
    for (const s of list) if (!authored.has(key) && !stated.has(s)) problems.push(`${JSON.stringify(key)}: the spelling "${s}" is not authored and no glossary phrase or table key states it any more`)
    if (english.has(key)) problems.push(`${JSON.stringify(key)} is listed as english and has a spelling`)
  }
  for (const k of authored) if (!spellings[k]) problems.push(`${JSON.stringify(k)} is listed as authored and has no spelling`)
  for (const [k, list] of Object.entries(excluded)) for (const s of list) if (!stated.has(s) || (spellings[k] ?? []).includes(s)) problems.push(`excluded ${JSON.stringify(k)}/"${s}": no glossary phrase states it, or it is also a spelling`)
  return { problems, keys: plain.length, spelled: Object.keys(spellings).length }
}
