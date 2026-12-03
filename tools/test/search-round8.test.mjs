// Round 8 properties of the search engine, for EVERY configured pack (expectations come from each pack's own data; nothing names a pack except in the explicit, reasoned lists).
//   1. switched off / deactivated / disabled is never an accessibility icon, and "disabled person" / "người khuyết tật" / accessibility is (both directions, every pack);
//   2. "blind" is an ambiguous word (window blind, blind person), not a misleading name: the data says so and both readings answer their own words;
//   3. a word with two readings typed without diacritics ("tim") keeps its accent_ambiguous note and is never "high" once a look word, a style word or a listed modifier is read around it;
//   4. one key, one word: the spellings of a key differ only by tone placement and i / y (lint-search fails otherwise); "khoa học" is science, "khóa học" is a course;
//   5. "no photos" / "no camera" / "không chụp ảnh" answer the pack's no-photography icon, never a video camera turned off (the camera-off test of search-round7 holds the rest);
//   6. an accented Vietnamese word never answers through the icon-name token its stripped form spells (hộp is not the hop of hops), unless a glossary phrase or a key says so;
//   7. the i / y variants and the regional / spaced spellings answer like the stored spelling ("kì thi" = "kỳ thi", "gởi" = "gửi", "ba lô" = "balo");
//   8. every glossary phrase typed as it is finds its icon in the top rows and reports no syllable as unmatched (frozen: fixtures/phrase-exceptions.json lists the few that do not);
//   9. the Material keys of the round, "chưa thanh toán" / "not yet paid", and the claims of SKILL.md about the behaviours of this round.
// The engine under test is the generated skill, or the copy named by ICONKIT_SKILL_DIR (the mutation runs change a copy of the engine and run this file against it).
// Run with: node --test tools/test/search-round8.test.mjs

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../lib/pack.mjs'
import { tempDir } from './helpers/tmp.mjs'
import { FOLD_LETTERS, foldTone, lintSpellings } from '../emit/skill/spellings.mjs'
import { phraseFailures } from './helpers/phrase-property.mjs'

const config = loadConfig()
const SKILL_DIR = process.env.ICONKIT_SKILL_DIR ?? path.join(ROOT, 'skills', config.skillName)
const lib = await import(pathToFileURL(path.join(SKILL_DIR, 'scripts', 'icons.mjs')).href)
const packs = lib.loadPacks()
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'))
const SK = ['tools', 'emit', 'skill']
const synonyms = readJson(...SK, 'synonyms.json')
const pref = Object.fromEntries(packs.map((p) => [p.id, readJson(...SK, 'preferred', `${p.id}.json`)]))
const spellData = readJson(...SK, 'vi-spellings.json')
const search = (q, pack, extra = {}) => lib.searchWithConfidence(q, { packs, pack, limit: 8, ...extra })
const CONFIDENT = new Set(['high', 'medium'])
const hasNote = (r, code) => r.notes.some((n) => n.code === code)
const baseOf = (c) => c.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
const keep = (s) => s.toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')
const listOf = (p, key) => (pref[p.id][key] ?? []).filter((n) => p.byName.has(n))
const tokens = (n) => n.split('-')

// ------------------------------------------------------------------------------------------------------------------------------ 1. switched off is not accessibility

/** The accessibility pictograms of a pack, by name (Tabler's own `disabled` icon draws a person in a wheelchair). */
const ACCESS = /(^|-)(accessib\w*|wheelchair|handicap\w*)(-|$)|^universal-access|^disabled(-\d)?(-off)?$/
const OFF_TOKENS = new Set(['disabled', 'disable', 'deactivated', 'deactivate'])
const PERSON_TOKENS = new Set(['person', 'people', 'nguoi', 'khuyet', 'user'])
const meansOff = (key) => { const w = baseOf(key).split(' '); return !w.some((t) => PERSON_TOKENS.has(t)) && (w.some((t) => OFF_TOKENS.has(t)) || key.includes('vo hieu') || key.startsWith('da tat') || key === 'tat') }

test('switched off: no intent key that means disabled / deactivated / switched off lists an accessibility or wheelchair icon, in any pack', () => {
  const keys = Object.keys(synonyms).filter((k) => !k.startsWith('_') && meansOff(k))
  assert.ok(keys.length >= 4, `${keys.length} keys: ${keys}`)
  const bad = []
  for (const p of packs) for (const k of keys) for (const n of listOf(p, k)) if (ACCESS.test(n)) bad.push(`${p.id}: "${k}" lists ${n}`)
  assert.deepEqual(bad, [])
})

test('switched off: "disabled", "deactivated", "vô hiệu", "vô hiệu hóa", "bị vô hiệu", "tắt", "đã tắt" never answer an accessibility icon first, in any pack; the key lists the pack\'s off icons', () => {
  const failures = []
  let cells = 0
  for (const p of packs) {
    for (const q of ['disabled', 'deactivated', 'vô hiệu', 'vô hiệu hóa', 'bị vô hiệu', 'bi vo hieu', 'tắt', 'đã tắt']) {
      const r = search(q, p.id)
      cells += 1
      if (r.results[0] && ACCESS.test(r.results[0].name)) failures.push(`${p.id} "${q}" -> ${r.results[0].name} [${r.confidence}]`)
    }
    const own = listOf(p, 'bi vo hieu')
    assert.ok(own.length, `${p.id}: "bi vo hieu" lists no icon`)
    assert.equal(search('bị vô hiệu', p.id).results[0]?.name, own[0], `${p.id}: "bị vô hiệu"`)
  }
  assert.ok(cells >= 50)
  assert.deepEqual(failures, [])
})

test('accessibility: "disabled person", "disabled people", "người khuyết tật", "khuyết tật", accessibility and wheelchair answer the pack\'s accessibility icon first (a pack with none is not made to invent one)', () => {
  let packsWith = 0
  for (const p of packs) {
    if (!p.icons.some((i) => ACCESS.test(i.name))) continue
    packsWith += 1
    for (const q of ['disabled person', 'disabled people', 'người khuyết tật', 'khuyết tật', 'accessibility', 'wheelchair']) {
      const r = search(q, p.id)
      assert.ok(ACCESS.test(r.results[0]?.name ?? ''), `${p.id}: "${q}" -> ${r.results[0]?.name} [${r.confidence}]`)
      assert.ok(CONFIDENT.has(r.confidence), `${p.id}: "${q}" [${r.confidence}]`)
    }
  }
  assert.ok(packsWith >= 5, `${packsWith} packs with an accessibility icon`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 2. blind

test('blind: the data calls it an ambiguous word with two readings and no pack lists it as a misleading name; "window blind" leads with the blinds, "blind person" with the person, the bare word is never high', () => {
  const ambiguous = readJson(...SK, 'ambiguous.json')
  assert.ok(ambiguous.blind, 'ambiguous.json has "blind"')
  assert.deepEqual(ambiguous.blind.senses.map((s) => s.key), ['window blind', 'blind person'])
  assert.ok(ambiguous.blind.senses.every((s) => s.cues.length > 3))
  const misleading = readJson(...SK, 'misleading.json')
  for (const [id, table] of Object.entries(misleading)) if (!id.startsWith('_')) assert.ok(!table.blind, `${id}: "blind" is an honest name (a blind person), not a misleading one`)
  let both = 0
  for (const p of packs) {
    const win = listOf(p, 'window blind')
    const person = listOf(p, 'blind person')
    if (win.length) assert.equal(search('window blind', p.id).results[0]?.name, win[0], `${p.id}: "window blind"`)
    if (person.length) assert.equal(search('blind person', p.id).results[0]?.name, person[0], `${p.id}: "blind person"`)
    if (win.length && person.length) { both += 1; assert.ok(search('blind', p.id).confidence !== 'high', `${p.id}: bare "blind"`) }
    // (the plural of the word is the word: `blinds` stays the first row, and is as open as "blind" is, like "blocks" of "block")
    if (p.byName.has('blinds')) { assert.equal(search('blinds', p.id).results[0]?.name, 'blinds', `${p.id}: "blinds"`); assert.ok(hasNote(search('blinds', p.id), 'ambiguous'), `${p.id}: "blinds"`) }
  }
  assert.ok(both >= 1)
})

// ------------------------------------------------------------------------------------------------------------------------------ 3. two readings around a look word

/** Words typed without diacritics that stand for two accented words (the glossaries' own single words and the table's keys that fold to the same letters). */
const byBase = new Map()
{
  const singles = new Set()
  for (const f of fs.readdirSync(path.join(ROOT, ...SK, 'glossary')).filter((x) => x.endsWith('.json'))) for (const list of Object.values(readJson(...SK, 'glossary', f))) for (const ph of list) { const k = keep(ph); if (!k.includes(' ')) singles.add(k) }
  for (const k of Object.keys(synonyms)) { const w = keep(k); if (!w.includes(' ')) singles.add(w) }
  // (a base that has an accented spelling; its other spelling may be the base itself: "tim" the heart and "tìm" search)
  for (const w of singles) if (baseOf(w) !== w) { const b = baseOf(w); if (!byBase.has(b)) byBase.set(b, new Set()); byBase.get(b).add(w) }
  for (const w of singles) if (byBase.has(w)) byBase.get(w).add(w)
}
const readingWords = (p) => [...byBase.entries()].filter(([, set]) => set.size >= 2).map(([b]) => b).filter((b) => {
  const r = search(b, p.id)
  if ((r.accentReadings?.length ?? 0) < 2) return false
  // (a word the engine sets aside as a function word beside another thing, "dung" of "dùng", is no reading to ask about: "dung wifi" is "wifi")
  const beside = search(`${b} wifi`, p.id)
  const alone = search('wifi', p.id)
  return !(beside.results[0]?.name === alone.results[0]?.name && beside.confidence === alone.confidence)
})
const LOOKS = ['filled', 'outline', 'outlined', 'viền', 'tô đặc', 'selected', 'đã chọn']
const READ_NOTES = ['look_read', 'style_read', 'twin_read', 'no_filled_form']

test('two readings: a word with two readings keeps accent_ambiguous and is never high with a look word, a style word or a listed modifier read around it ("tim viền", "tim tô đặc", "nút tim"), in every pack', () => {
  const failures = []
  let cells = 0
  let withLook = 0
  const seen = new Set()
  for (const p of packs) {
    const ws = readingWords(p)
    assert.ok(ws.length >= 3, `${p.id}: ${ws.length} two-reading words`)
    for (const w of ws) {
      seen.add(w)
      const qs = [...LOOKS.flatMap((l) => [`${w} ${l}`, `${l} ${w}`]), `nút ${w}`, `${w} button`, `button ${w}`]
      for (const q of qs) {
        const r = search(q, p.id)
        cells += 1
        if (r.confidence === 'high') { failures.push(`${p.id} "${q}" -> ${r.results[0]?.name} [high]`); continue }
        const read = r.notes.some((n) => READ_NOTES.includes(n.code)) || /^(nút|button) | button$/.test(q)
        if (read) withLook += 1
        if (read && CONFIDENT.has(r.confidence) && !hasNote(r, 'accent_ambiguous')) failures.push(`${p.id} "${q}" -> ${r.results[0]?.name} [${r.confidence}] without accent_ambiguous`)
      }
    }
  }
  assert.ok(seen.has("tim") && seen.size >= 10, `${seen.size} two-reading words`)
  assert.ok(cells > 800 && withLook > 600, `${cells} cells, ${withLook} with a read look`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells} cells`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 4. one key, one word

test('spellings: lint-search fails on a key whose spellings are two different words and accepts tone placement and i / y variants', (t) => {
  const dir = tempDir(t, 'iconkit-spellings-')
  const syn = path.join(dir, 's.json')
  const gl = path.join(dir, 'g')
  const f = path.join(dir, 'v.json')
  fs.mkdirSync(gl)
  fs.writeFileSync(path.join(gl, 'x.vi.json'), JSON.stringify({ cup: ['khóa học', 'khoa học', 'kỳ thi', 'kì thi', 'xoá', 'xóa'] }))
  fs.writeFileSync(syn, JSON.stringify({ 'khoa hoc': [], 'ky thi': [], xoa: [] }))
  const fake = [{ icons: [{ name: 'cup', tags: [], aliases: [], useCases: [], formerNames: [] }] }]
  const run = (spellings) => { fs.writeFileSync(f, JSON.stringify({ spellings, authored: ['khoa hoc'], english: [] })); return lintSpellings(fake, { file: f, synonymsFile: syn, glossaryDir: gl }).problems }
  assert.ok(run({ 'khoa hoc': ['khoa học', 'khóa học'], 'ky thi': ['kỳ thi'], xoa: ['xóa'] }).some((p) => /"khoa hoc".*2 different words/.test(p)), 'science and course on one key')
  assert.deepEqual(run({ 'khoa hoc': ['khóa học'], 'ky thi': ['kỳ thi', 'kì thi'], xoa: ['xóa', 'xoá'] }), [])
})

test('spellings: the real data holds the rule (every key one word), and "khoa học" is science where "khóa học" / "khoá học" / "khoa hoc" is a course, in every pack', () => {
  for (const [key, list] of Object.entries(spellData.spellings)) assert.equal(new Set(list.map((s) => foldTone(keep(s)))).size, 1, `${key}: ${list}`)
  for (const p of packs) {
    const science = listOf(p, 'khoa học')
    const course = listOf(p, 'khoa hoc')
    assert.ok(science.length && course.length, p.id)
    for (const q of ['khoa học']) { const r = search(q, p.id); assert.equal(r.results[0]?.name, science[0], `${p.id}: "${q}"`); assert.equal(r.confidence, 'high') }
    for (const q of ['khóa học', 'khoá học', 'khoa hoc']) { const r = search(q, p.id); assert.equal(r.results[0]?.name, course[0], `${p.id}: "${q}"`); assert.equal(r.confidence, 'high') }
    assert.ok(!science.some((n) => course.includes(n)), `${p.id}: the two keys share an icon`)
  }
})

test('spellings: the fold the engine embeds is the one lint-search uses (one source), and it folds exactly tone placement, the toned i of k l m s t h and "gởi"', () => {
  const source = fs.readFileSync(path.join(SKILL_DIR, 'scripts', 'icons.mjs'), 'utf8')
  assert.ok(source.includes(foldTone.toString()), 'the engine embeds foldTone')
  assert.ok(source.includes(FOLD_LETTERS.toString()))
  for (const [a, b] of [['kì', 'kỳ'], ['kí', 'ký'], ['lí', 'lý'], ['tỉ', 'tỷ'], ['mĩ', 'mỹ'], ['sĩ', 'sỹ'], ['hỉ', 'hỷ'], ['gởi', 'gửi'], ['hoà', 'hòa'], ['xoá', 'xóa'], ['khoẻ', 'khỏe'], ['thuỷ', 'thủy'], ['uỷ', 'ủy']]) assert.equal(foldTone(a), foldTone(b), `${a} / ${b}`)
  // (not a word of its own that merely looks alike: "nghỉ", "khỉ" and "phí" keep their letters, as do the English "hi" and "ski")
  for (const w of ['nghỉ', 'khỉ', 'phí', 'hi', 'ski', 'đĩa', 'chữ']) assert.equal(foldTone(w), w, w)
})

// ------------------------------------------------------------------------------------------------------------------------------ 5. no photos

test('no photos: "no photos", "no photo", "no pictures", "no camera" and "không chụp ảnh" answer the pack\'s no-photography icon where it has one, never a video camera turned off (and its note says what it draws)', () => {
  const sign = (n) => /(^|-)no-photograph|photography-(off|forbidden)|(^|-)forbidden-photo/.test(n)
  let withSign = 0
  for (const p of packs) {
    const signs = p.icons.map((i) => i.name).filter(sign)
    for (const q of ['no photos', 'no photo', 'no pictures', 'no camera', 'không chụp ảnh', 'no photography', 'cấm chụp ảnh']) {
      const r = search(q, p.id)
      const top = r.results[0]?.name
      if (signs.length) { assert.equal(top, signs[0], `${p.id}: "${q}"`); assert.equal(r.confidence, 'high', `${p.id}: "${q}"`) } else if (q !== 'no camera') assert.ok(!/video|webcam|cctv|camcorder|reel/.test(top ?? '') || !CONFIDENT.has(r.confidence), `${p.id}: "${q}" -> ${top} [${r.confidence}] (a video camera)`)
    }
    if (signs.length) {
      withSign += 1
      const note = search('no photography', p.id).results[0].note ?? ''
      assert.match(note, /photo camera crossed out/, p.id)
      assert.doesNotMatch(note, /prohibition sign/, p.id)
    }
  }
  assert.ok(withSign >= 1)
})

// ------------------------------------------------------------------------------------------------------------------------------ 6. accents never strip into an icon name

const fnv = (s) => { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0 } return h }
const glossPhrases = new Set()
const accentedWords = new Set()
const glossOf = {}
for (const f of fs.readdirSync(path.join(ROOT, ...SK, 'glossary')).filter((x) => x.endsWith('.json'))) {
  const id = f.split('.')[0]
  glossOf[id] = readJson(...SK, 'glossary', f)
  for (const list of Object.values(glossOf[id])) for (const ph of list) { glossPhrases.add(keep(ph)); for (const w of keep(ph).split(' ')) if (baseOf(w) !== w && !/\d/.test(w)) accentedWords.add(w) }
}

test('accents never strip into an icon name: no accented Vietnamese word of the glossaries is answered, confidently, by the icon whose name token its stripped form spells ("hộp" is not the hop of hops), unless a glossary phrase of that icon or a key says so', () => {
  const failures = []
  let cells = 0
  for (const p of packs) {
    const nameTokens = new Set(p.icons.flatMap((i) => tokens(i.name)))
    for (const w of accentedWords) {
      const t = baseOf(w)
      if (!nameTokens.has(t)) continue
      cells += 1
      const r = search(w, p.id)
      const top = r.results[0]
      if (!top || !tokens(top.name).includes(t) || !CONFIDENT.has(r.confidence)) continue
      const own = (glossOf[p.id][top.name] ?? []).some((ph) => keep(ph).split(' ').includes(w))
      const keys = Object.keys(synonyms).filter((k) => keep(k).split(' ').includes(w) || (spellData.spellings[k] ?? []).some((s) => keep(s).split(' ').includes(w)))
      if (!own && !keys.some((k) => (pref[p.id][k] ?? []).includes(top.name))) failures.push(`${p.id} "${w}" -> ${top.name} [${r.confidence}]`)
    }
    // two accented words side by side that no key or glossary phrase knows ("hộp bàn" is not "hop" plus "ban"): the stripped forms never answer through the names either
    const ws = [...accentedWords].filter((w) => nameTokens.has(baseOf(w))).sort((a, b) => fnv(`${p.id}|${a}`) - fnv(`${p.id}|${b}`)).slice(0, 80)
    for (let i = 0; i + 1 < ws.length; i += 2) {
      const q = `${ws[i]} ${ws[i + 1]}`
      if (glossPhrases.has(q) || Object.keys(synonyms).some((k) => keep(k) === q)) continue
      cells += 1
      const r = search(q, p.id)
      const top = r.results[0]
      if (top && CONFIDENT.has(r.confidence) && [ws[i], ws[i + 1]].some((w) => tokens(top.name).includes(baseOf(w)) && !(glossOf[p.id][top.name] ?? []).some((ph) => keep(ph).split(' ').includes(w)))) failures.push(`${p.id} "${q}" -> ${top.name} [${r.confidence}]`)
    }
    // a phrase of the tables that this pack answers with no icon (an empty list: "hộp thoại" typed to a pack with no dialog) never answers through the name tokens its stripped words spell
    for (const [key, list] of Object.entries(pref[p.id])) {
      if (key.startsWith('_') || list.length) continue
      for (const sp of spellData.spellings[key] ?? []) {
        if (!sp.includes(' ')) continue
        cells += 1
        const r = search(sp, p.id)
        const top = r.results[0]
        const ws = keep(sp).split(' ').filter((w) => baseOf(w) !== w)
        if (top && CONFIDENT.has(r.confidence) && ws.some((w) => tokens(top.name).includes(baseOf(w)) && !(glossOf[p.id][top.name] ?? []).some((ph) => keep(ph).split(' ').includes(w)))) failures.push(`${p.id} "${sp}" (empty key ${key}) -> ${top.name} [${r.confidence}]`)
      }
    }
    // the case that was found: a container phrase typed with diacritics, "hộp thoại", is the dialog, never a name token
    const dialog = search('hộp thoại', p.id)
    assert.ok(!tokens(dialog.results[0]?.name ?? '').includes('hop'), `${p.id}: "hộp thoại" -> ${dialog.results[0]?.name}`)
    const own = listOf(p, 'hop thoai')
    assert.ok(own.length, `${p.id}: "hop thoai" has a list`)
    assert.equal(dialog.results[0]?.name, own[0], `${p.id}: "hộp thoại"`)
    assert.equal(dialog.confidence, 'high', `${p.id}: "hộp thoại"`)
  }
  assert.ok(cells > 300, `${cells} cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells}`)
})

test('accents never strip into an icon name: "hộp thoại" typed to a pack whose list for the phrase is EMPTY (a copy of the engine with the lists emptied) is not the "hop" of hops', async (t) => {
  const dir = tempDir(t, 'iconkit-hop-')
  fs.cpSync(SKILL_DIR, dir, { recursive: true })
  const file = path.join(dir, 'scripts', 'icons.mjs')
  const src = fs.readFileSync(file, 'utf8')
  const emptied = src.replace(/"hop thoai": \[[^\]]*\]/g, '"hop thoai": []')
  assert.notEqual(emptied, src, 'the engine has lists for "hop thoai"')
  fs.writeFileSync(file, emptied)
  const copy = await import(`${pathToFileURL(file).href}?hop=${Date.now()}`)
  const cp = copy.loadPacks(path.join(dir, 'catalog'))
  let checked = 0
  for (const p of cp.filter((x) => x.byName.has('hop'))) {
    checked += 1
    const r = copy.searchWithConfidence('hộp thoại', { packs: cp, pack: p.id, limit: 8 })
    assert.notEqual(r.results[0]?.name, 'hop', `${p.id}: "hộp thoại" -> ${r.results[0]?.name} [${r.confidence}]: the name token is not the row the accented phrase is answered with, at any confidence`)
  }
  assert.ok(checked >= 1, 'a pack with an icon named hop')
})

// ------------------------------------------------------------------------------------------------------------------------------ 7. i / y and spaced spellings

const IY = { ì: 'ỳ', í: 'ý', ỉ: 'ỷ', ĩ: 'ỹ', ị: 'ỵ', ỳ: 'ì', ý: 'í', ỷ: 'ỉ', ỹ: 'ĩ', ỵ: 'ị' }
const SYLLABLE = /(?<![\p{L}])([klmsth])([ìíỉĩịỳýỷỹỵ])(?![\p{L}])/gu
const swapIY = (s) => s.replace(SYLLABLE, (_, c, t) => c + IY[t])
const same = (a, b, label) => { assert.deepEqual(b.results.slice(0, 5).map((r) => r.name), a.results.slice(0, 5).map((r) => r.name), label); assert.equal(b.confidence, a.confidence, label); assert.deepEqual(b.unmatched, a.unmatched, label) }

test('i / y: "kì thi", "đăng kí", "chữ kí", "tâm lí", "quản lí", "tỉ giá", "mĩ" answer like "kỳ thi", "đăng ký", ... in every pack, and the key of each answers first', () => {
  for (const p of packs) {
    // (the intent key the spelling belongs to answers whichever way the i / y is typed)
    for (const [typed, key] of [['kì thi', 'ky thi'], ['đăng kí', 'dang ky'], ['chữ kí', 'chu ky'], ['tâm lí', 'tam ly'], ['tỉ giá', 'ty gia'], ['bác sĩ', 'bac si'], ['bác sỹ', 'bac si']]) {
      const own = listOf(p, key)
      if (own.length) assert.equal(search(typed, p.id).results[0]?.name, own[0], `${p.id}: "${typed}" (${key})`)
    }
    for (const [a, b] of [['kì thi', 'kỳ thi'], ['đăng kí', 'đăng ký'], ['chữ kí', 'chữ ký'], ['tâm lí', 'tâm lý'], ['quản lí', 'quản lý'], ['tỉ giá', 'tỷ giá'], ['mĩ', 'mỹ'], ['bác sỹ', 'bác sĩ'], ['lí do', 'lý do']]) {
      const ra = search(a, p.id), rb = search(b, p.id)
      same(rb, ra, `${p.id}: "${a}" / "${b}"`)
      assert.ok(!ra.unmatched.includes(a.split(' ').find((w) => baseOf(w) !== w && /[ìíỉĩị]/.test(w)) ?? '\0'), `${p.id}: "${a}" unmatched ${ra.unmatched}`)
    }
  }
})

test('i / y: every stored spelling and every glossary phrase that has a k l m s t h syllable typed in its other i / y form answers exactly like the stored one, in every pack', () => {
  const stored = [...new Set([...Object.values(spellData.spellings).flat(), ...Object.values(spellData.words).flat()])].filter((s) => swapIY(s) !== s)
  const phrases = new Set()
  for (const id of Object.keys(glossOf)) for (const list of Object.values(glossOf[id])) for (const ph of list) if (swapIY(keep(ph)) !== keep(ph)) phrases.add(keep(ph))
  assert.ok(stored.length >= 8, `${stored.length} stored spellings`)
  assert.ok(phrases.size >= 40, `${phrases.size} phrases`)
  let cells = 0
  for (const p of packs) {
    for (const s of [...stored, ...[...phrases].filter((_, i) => i % 3 === 0)]) { cells += 1; same(search(s, p.id), search(swapIY(s), p.id), `${p.id}: "${s}" / "${swapIY(s)}"`) }
  }
  assert.ok(cells > 1000, `${cells} cells`)
})

test('regional and spaced spellings: "gởi" is "gửi" wherever it is spelled; "ba lô", "va li", "ti vi" answer like "balo", "vali", "tivi"', () => {
  const withGui = [...new Set(Object.values(spellData.spellings).flat().filter((s) => /(^| )gửi( |$)/.test(s)))]
  assert.ok(withGui.length >= 6, `${withGui.length} spellings with gửi`)
  for (const p of packs) {
    for (const s of withGui) same(search(s, p.id), search(s.replace(/gửi/g, 'gởi'), p.id), `${p.id}: "${s}" / gởi`)
    for (const [a, b] of [['ba lô', 'balo'], ['va li', 'vali'], ['ti vi', 'tivi']]) {
      const ra = search(a, p.id), rb = search(b, p.id)
      assert.equal(ra.results[0]?.name, rb.results[0]?.name, `${p.id}: "${a}" / "${b}"`)
      assert.equal(ra.confidence, rb.confidence, `${p.id}: "${a}" / "${b}"`)
      assert.equal(ra.unmatched.length, rb.unmatched.length, `${p.id}: "${a}" / "${b}"`)
    }
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 8. the glossary phrases

test('glossary phrases: every phrase of every pack typed as it is finds its icon (or the plain icon whose twin it is) in the top rows and reports no syllable as unmatched; the ones that do not are frozen in fixtures/phrase-exceptions.json (and a frozen one that now passes is removed)', () => {
  const exceptions = readJson('tools', 'test', 'fixtures', 'phrase-exceptions.json')
  const misleading = readJson(...SK, 'misleading.json')
  const { failures, checked } = phraseFailures({ packs, search, misleading })
  assert.ok(checked > 30000, `${checked} phrases checked`)
  const frozen = new Set(Object.entries(exceptions).filter(([k]) => !k.startsWith('_')).flatMap(([pack, list]) => list.map((x) => `${pack}|${x}`)))
  const found = new Set(failures.map((f) => `${f.pack}|${f.icon}|${f.phrase}`))
  const fresh = [...found].filter((k) => !frozen.has(k))
  const stale = [...frozen].filter((k) => !found.has(k))
  assert.deepEqual(fresh.slice(0, 10), [], `${fresh.length} glossary phrases do not find their icon (fix them with a key or a spelling; do not add them to the fixture)`)
  assert.deepEqual(stale.slice(0, 10), [], `${stale.length} frozen phrases now pass: remove them from the fixture`)
})

test('glossary phrases with a look: "<phrase> tô đặc" of a pack with fill twins, where the phrase itself is a phrase of the pack, is read as that thing and its filled look: the icon (or its twin) is found and the answer is not low', () => {
  let checked = 0
  const failures = []
  for (const p of packs.filter((x) => x.twins)) {
    const all = new Set(p.icons.flatMap((i) => Object.values(i.glossary ?? {}).flat().map(keep)))
    for (const i of p.icons) for (const ph of Object.values(i.glossary ?? {}).flat()) {
      const k = keep(ph)
      if (!k.endsWith(' tô đặc') || !all.has(k.slice(0, -' tô đặc'.length)) || k.split(' ').length > 4) continue
      // (only where the thing alone is answered with this icon's plain form at a confident level: "lưu tệp" is itself no confident answer, so its filled look is not either)
      const base = search(k.slice(0, -' tô đặc'.length), p.id)
      const plain = lib.outlineTwinOf?.(p, i.name) ?? i.name
      if (!CONFIDENT.has(base.confidence) || !base.results.slice(0, 8).some((x) => x.name === plain)) continue
      checked += 1
      const r = search(ph, p.id)
      if (!r.results.slice(0, 8).some((x) => x.name === i.name || x.filledTwin === i.name) || r.confidence === 'low' || r.confidence === 'none') failures.push(`${p.id} "${ph}" -> ${r.results.slice(0, 2).map((x) => x.name)} [${r.confidence}]`)
    }
  }
  assert.ok(checked >= 60, `${checked} phrases`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${checked}`)
})

test('glossary phrases inside a request: "icon <phrase>" with a phrase that holds the waiting word "chờ" ("màn hình chờ", "tệp chờ xử lý") finds the phrase\'s icon, the waiting lead inside a phrase is no "pending" of the rest', () => {
  let checked = 0
  const failures = []
  for (const p of packs) {
    const owners = new Map()
    for (const i of p.icons) for (const ph of Object.values(i.glossary ?? {}).flat()) { const k = keep(ph); if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(i.name) }
    const rows = [...owners].filter(([ph, set]) => /(^| )chờ( |$)/.test(ph) && ph.split(' ').length >= 3 && set.size <= 3).sort(([a], [b]) => (a < b ? -1 : 1))
    for (const [ph, set] of rows.slice(0, 25)) {
      checked += 1
      const r = search(`icon ${ph}`, p.id)
      if (!r.results.slice(0, 8).some((x) => set.has(x.name) || set.has(x.filledTwin))) failures.push(`${p.id} "icon ${ph}" -> ${r.results.slice(0, 3).map((x) => x.name)} (${[...set]})`)
    }
  }
  assert.ok(checked >= 15, `${checked} phrases`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${checked}`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 9. the keys of the round

const top1 = (q, p) => search(q, p.id).results[0]?.name

test('Material keys of the round: a timetable is a calendar (never the clock first), "seen" is the read receipt, "trả lại" is the returned assignment, "tắt máy ảnh" the camera off, "no smoking" the no-smoking sign, "unlink" the broken link, in every pack that has the icon', () => {
  let cells = 0
  for (const p of packs) {
    const cal = listOf(p, 'lich')[0]
    for (const q of ['course schedule', 'timetable', 'thời khóa biểu']) { cells += 1; assert.equal(top1(q, p), cal, `${p.id}: "${q}"`); assert.ok(!/clock|watch|alarm|timer/.test(top1(q, p)), `${p.id}: "${q}"`) }
    for (const q of ['seen', 'message seen']) { const own = listOf(p, 'message seen'); if (own.length) { cells += 1; assert.equal(top1(q, p), own[0], `${p.id}: "${q}"`) } }
    if (p.byName.has('done-all')) for (const q of ['seen', 'message seen', 'đã xem']) { cells += 1; assert.equal(top1(q, p), 'done-all', `${p.id}: "${q}"`) }
    if (p.byName.has('assignment-return')) for (const q of ['trả lại', 'bài tập trả lại', 'trả lại bài tập']) { cells += 1; assert.equal(top1(q, p), 'assignment-return', `${p.id}: "${q}"`) }
    const off = listOf(p, 'tat camera')
    if (off.length) { cells += 1; assert.ok(search('tắt máy ảnh', p.id).results.slice(0, 2).some((r) => off.includes(r.name)), `${p.id}: "tắt máy ảnh"`) }
    if (p.byName.has('smoke-free')) for (const q of ['no smoking', 'cấm hút thuốc']) { cells += 1; assert.equal(top1(q, p), 'smoke-free', `${p.id}: "${q}"`) }
    const unlink = listOf(p, 'unlink')
    if (unlink.length) { cells += 1; assert.equal(top1('unlink', p), unlink[0], `${p.id}: "unlink"`) }
    if (p.byName.has('link-off') && !p.byName.has('unlink')) { cells += 1; assert.equal(top1('unlink', p), 'link-off', `${p.id}: "unlink"`) }
  }
  assert.ok(cells > 30, `${cells} cells`)
})

test('family words: "home rounded" and "home sharp" are read as the style of that family (note style_read) in a pack whose style ids are words, and stay search words where the other words are in an icon\'s name ("rounded corner", "sharp turn")', () => {
  let families = 0
  for (const p of packs) {
    const fam = p.looks?.filled?.family
    if (!fam) continue
    families += 1
    for (const f of Object.keys(fam)) {
      if (f === 'outlined') continue
      const r = search(`home ${f}`, p.id)
      assert.equal(r.styleRead?.style, f, `${p.id}: "home ${f}"`)
      assert.ok(hasNote(r, 'style_read'), `${p.id}: "home ${f}"`)
      assert.equal(r.results[0]?.name, search('home', p.id).results[0]?.name, `${p.id}: "home ${f}"`)
      // an icon whose name has the family word and another word is that icon
      for (const i of p.icons.filter((x) => tokens(x.name).length === 2 && tokens(x.name)[0] === f)) {
        const q = i.name.replace(/-/g, ' ')
        const rr = search(q, p.id)
        assert.ok(!rr.styleRead, `${p.id}: "${q}" is read as a style`)
        assert.equal(rr.results[0]?.name, i.name, `${p.id}: "${q}"`)
      }
    }
  }
  assert.ok(families >= 1)
})

test('"chưa thanh toán" and "not yet paid" answer the same family (the same first icon and confidence) in every pack', () => {
  for (const p of packs) {
    const a = search('chưa thanh toán', p.id), b = search('not yet paid', p.id)
    assert.equal(b.results[0]?.name, a.results[0]?.name, `${p.id}`)
    assert.equal(b.confidence, a.confidence, `${p.id}`)
    assert.equal(top1('unpaid', p), a.results[0]?.name, `${p.id}: unpaid`)
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ SKILL.md

test('SKILL.md says what the tool does for this round: `outline` is no search word (the look exists), the Material section documents the outline look and the family words, the unmatched examples are unmatched, `active` has its two orders', () => {
  const skill = fs.readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8')
  const wordsList = skill.match(/a style id that is also a word of icons \(([^)]*)\)/)?.[1] ?? ''
  assert.ok(wordsList && !/outline/.test(wordsList), `step 4 lists ${wordsList}`)
  assert.match(skill, /outline` is read|The outline look is read the same way/)
  assert.match(skill, /`viền`/)
  const styles = fs.readFileSync(path.join(SKILL_DIR, 'references', 'styles.md'), 'utf8')
  if (packs.some((p) => p.id === 'material')) {
    assert.match(styles, /outline look/)
    assert.match(styles, /viền/)
    assert.match(styles, /home rounded/)
  }
  // the examples of "a Vietnamese word for an ordinary thing in `unmatched`" are unmatched in some pack
  const ex = skill.match(/A Vietnamese word for an ordinary thing or action in `unmatched` \(([^)]*)\)/)?.[1] ?? ''
  const words = [...ex.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((w) => baseOf(w) !== w)
  assert.ok(words.length >= 2, ex)
  for (const w of words) assert.ok(packs.some((p) => search(w, p.id).unmatched.includes(w)), `"${w}" is unmatched in no pack`)
  assert.ok(!words.includes('hủy'), 'hủy is a word the packs answer')
  // `active`: in front of a noun it keeps the noun's confidence, after it the answer is never high
  assert.match(skill, /`active` after the noun[^.]*never `high`/)
  for (const p of packs) {
    assert.notEqual(search('wifi active', p.id).confidence, 'high', p.id)
    assert.equal(search('active wifi', p.id).confidence, search('wifi', p.id).confidence, p.id)
  }
})
