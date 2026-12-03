// Property tests of the supported way to search: a SHORT intent of one to three words, in English and in Vietnamese (with diacritics), for EVERY configured pack.
// Nothing here names an icon: the vocabulary is pack-neutral (tools/test/fixtures/*), the expectations are read from each pack's own data (preferred lists, catalog),
// so a pack added to icons.config.json is covered by the same tests without editing them. The engine is called in-process, not through a process per query.
// Run with: node --test tools/test/search-short.test.mjs

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../lib/pack.mjs'
import { AMBIGUOUS, NON_CLOUD_OBJECTS, OBJECTS, OFF_OBJECTS, STATUS_WORDS, STATUS_WORD_OBJECTS, VERBS } from './fixtures/short-matrix.mjs'
import { buildCells, buildVocabCells, misleadingOf, preferredOf, runCells } from './helpers/short-matrix.mjs'

const config = loadConfig()
const CLI = path.join(ROOT, 'skills', config.skillName, 'scripts', 'icons.mjs')
const lib = await import(pathToFileURL(CLI).href)
const packs = lib.loadPacks()
const SKILL = path.join(ROOT, 'tools', 'emit', 'skill')
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const synonyms = readJson(path.join(SKILL, 'synonyms.json'))
const ambiguous = readJson(path.join(SKILL, 'ambiguous.json'))

const show = (failures, n = 25) => failures.slice(0, n).map((f) => `  [${f.cell.kind}] ${JSON.stringify(f.cell.query)} (${f.cell.note}): ${f.reason}`).join('\n') + (failures.length > n ? `\n  ... and ${failures.length - n} more` : '')

test('short intents: every configured pack is searched (the matrix runs for the packs of icons.config.json, not a fixed list)', () => {
  assert.deepEqual(packs.map((p) => p.id).sort(), [...config.packs].sort())
})

test('short intents: the matrix is as large as the fixture says (a smaller matrix would hide failures)', () => {
  for (const pack of packs) {
    const cells = buildCells(pack)
    const count = (kind) => cells.filter((c) => c.kind === kind).length
    assert.equal(count('verb-object'), VERBS.length * OBJECTS.length * 2, pack.id)
    assert.ok(count('status') >= 90, `${pack.id}: ${count('status')} status cells`)
    // (a status word crossed with the object nouns: a pack that has no list for a word or an object skips that cell, no pack skips more than a quarter)
    const swMax = STATUS_WORD_OBJECTS.length * STATUS_WORDS.reduce((n, s) => n + s.en.length + s.vi.length, 0)
    assert.ok(count('status-word') >= swMax * 0.75, `${pack.id}: ${count('status-word')} of ${swMax} status-word cells`)
    assert.equal(count('off-state'), OFF_OBJECTS.reduce((n, o) => n + o.en.length + o.vi.length, 0), pack.id)
    assert.ok(count('ambiguous') >= AMBIGUOUS.length * 3, pack.id)
    // "sync" is an object of the status cells, in both languages and for success, failure and warning
    for (const note of ['sync+success', 'sync+error', 'sync+warning']) for (const lang of ['en', 'vi']) assert.ok(cells.some((c) => c.kind === 'status' && c.note === note && c.lang === lang), `${pack.id}: no ${lang} cell ${note}`)
    assert.ok(cells.length >= 900, `${pack.id}: ${cells.length} cells`)
  }
  assert.ok(VERBS.length >= 30 && OBJECTS.length >= 10 && OFF_OBJECTS.length >= 8)
})

for (const kind of ['verb-object', 'status', 'status-word', 'off-state', 'ambiguous']) {
  test(`short intents (${kind}): the right icon first, in every pack, in English and Vietnamese${kind === 'status-word' ? ' (a status word next to an object: the top row shows the status, or the answer is not high, and the opposite mark is never first)' : ''}`, () => {
    const lines = []
    for (const pack of packs) {
      const cells = buildCells(pack).filter((c) => c.kind === kind)
      const { failures } = runCells(lib, packs, pack, cells)
      if (failures.length) lines.push(`${pack.id}: ${failures.length} of ${cells.length} cells fail\n${show(failures)}`)
    }
    assert.deepEqual(lines, [])
  })
}

test('short intents: a status icon of a pack is never a misleading name (judged by the drawing, not the category) (the data behind the status cells)', () => {
  const statusKey = /\b(success|successful|successfully|succeeded|fail|failed|fails|failing|failure|error|errors|warning|warnings|caution|info|information|loading|empty|loi|that bai|thanh cong|canh bao|thong tin|dang tai|trong)\b/
  for (const pack of packs) {
    const cat = new Map(pack.icons.map((i) => [i.name, i.category]))
    const bad = []
    for (const [key, list] of Object.entries(preferredOf(pack.id))) {
      // (the words that only contain a status word: "bơi lội" swimming, "lỗi bài hát" a mistake in a song, "lỗi phần mềm" a software bug)
      if (!statusKey.test(key) || ['boi loi', 'loi bai hat', 'loi phan mem'].includes(key)) continue
      for (const n of list) if (misleadingOf(pack.id)[n]) bad.push(`${key}: ${n} (${cat.get(n)})`)
    }
    assert.deepEqual(bad, [], `${pack.id}: status intents that list an icon of another meaning`)
  }
})

test('ambiguous words: every pack answers every sense (a list, or [] when it has none), and the shipped table is the one the fixture expects', () => {
  for (const [word, entry] of Object.entries(ambiguous)) {
    if (word.startsWith('_')) continue
    assert.ok(entry.senses.length >= 2, word)
    for (const pack of packs) for (const s of entry.senses) assert.ok(Array.isArray(preferredOf(pack.id)[s.key]), `${pack.id}: no list for the sense "${s.say}" (${s.key}) of "${word}"`)
    for (const s of entry.senses) assert.ok(Object.hasOwn(synonyms, s.key), s.key)
  }
  // the fixture's words are the ones the shipped table lists
  assert.deepEqual(AMBIGUOUS.map((a) => a.word).sort(), Object.keys(ambiguous).filter((k) => !k.startsWith('_')).sort())
})

test('ambiguous words: the bare word returns every sense in the top results, never high, with one note that names how to ask', () => {
  for (const pack of packs) {
    for (const a of AMBIGUOUS) {
      const r = lib.searchWithConfidence(a.word, { packs, pack: pack.id, limit: 8 })
      assert.notEqual(r.confidence, 'high', `${pack.id}: "${a.word}"`)
      // (a pack that has no icon for any sense of the word has nothing to open: no row, no note)
      if (a.senses.every((s) => !(preferredOf(pack.id)[s.key] ?? []).length) && !r.results.length) continue
      const note = r.notes.find((n) => n.code === 'ambiguous')
      assert.ok(note, `${pack.id}: "${a.word}" has no note`)
      for (const s of a.senses) assert.ok(note.text.includes(`"${s.say}"`), `${pack.id}: the note of "${a.word}" does not say how to ask for "${s.say}"`)
    }
  }
  const text = spawnSync(process.execPath, [CLI, 'search', 'report', '--pack', 'lucide'], { encoding: 'utf8' }).stdout
  assert.match(text, /note: "report" has 2 meanings: .*report abuse.*report document/)
  const json = JSON.parse(spawnSync(process.execPath, [CLI, 'search', 'block', '--pack', 'solar', '--json'], { encoding: 'utf8' }).stdout)
  assert.equal(json.notes[0].code, 'ambiguous')
})

test('core UI vocabulary: at least 300 everyday intents in English and Vietnamese with diacritics, each with an intent key that exists', () => {
  const rows = readJson(path.join(ROOT, 'tools', 'test', 'fixtures', 'ui-vocabulary.json'))
  assert.ok(rows.length >= 300, `${rows.length} rows`)
  assert.ok(new Set(rows.map((r) => r[0])).size === rows.length, 'duplicate English words')
  for (const [en, vi, key, type] of rows) {
    assert.ok(['verb', 'state', 'object', 'instruction'].includes(type), en)
    assert.ok(en.trim() && vi.trim(), en)
    if (key) assert.ok(Object.hasOwn(synonyms, key), `${en}: unknown intent key "${key}"`)
  }
  // Vietnamese with diacritics: most entries carry at least one accented letter
  assert.ok(rows.filter((r) => /[^\x00-\x7f]/.test(r[1])).length >= rows.length * 0.8)
  for (const k of ['verb', 'state', 'object']) assert.ok(rows.filter((r) => r[3] === k).length >= 40, k)
})

test('core UI vocabulary: no word, alone or in a two-word phrase, is dropped silently on any pack (it finds its icon, is not confident, or is reported in unmatched)', () => {
  const lines = []
  for (const pack of packs) {
    const cells = buildVocabCells(pack)
    const { failures } = runCells(lib, packs, pack, cells)
    if (failures.length) lines.push(`${pack.id}: ${failures.length} of ${cells.length} cells fail\n${show(failures)}`)
  }
  assert.deepEqual(lines, [])
})

test('core UI vocabulary: the Vietnamese verbs "ẩn" and "in" alone are the verbs (hide, print); no word is answered with nothing and an empty `unmatched`', () => {
  for (const pack of packs) {
    for (const [q, key] of [['ẩn', 'hide'], ['in', 'print'], ['hiện', 'hien'], ['đóng', 'close'], ['lá', null], ['não', null], ['dừng', 'stop'], ['đăng ký', 'register']]) {
      const r = lib.searchWithConfidence(q, { packs, pack: pack.id })
      assert.ok(r.confidence !== 'none' || r.unmatched.length > 0, `${pack.id}: "${q}" is dropped silently`)
      const list = key ? preferredOf(pack.id)[key] ?? [] : []
      if (list.length) assert.ok(list.includes(r.results[0]?.name) || r.confidence === 'low', `${pack.id}: "${q}" -> ${r.results[0]?.name}`)
    }
    // a function word of the sentence stays a function word: "in the cart" is not "print", "an" is not "hide"
    for (const q of ['an icon for the cart', 'in the chat box']) assert.ok(!(lib.searchWithConfidence(q, { packs, pack: pack.id }).results[0]?.name ?? '').includes('print'), `${pack.id}: ${q}`)
  }
})

test('honest output: `ignored` only holds words of the shared modifier / container lists, never the head: an unknown head goes to `unmatched` and the answer is not confident', () => {
  for (const pack of packs) {
    const r = lib.searchWithConfidence('a durian fruit for the tropical fruit category', { packs, pack: pack.id })
    assert.ok(r.unmatched.includes('durian'), `${pack.id}: ${JSON.stringify(r.unmatched)}`)
    assert.ok(!r.ignored.includes('durian'), pack.id)
    assert.equal(r.confident, false, pack.id)
    // a modifier of the shared list is set aside and reported; the head stays
    const m = lib.searchWithConfidence('monthly report', { packs, pack: pack.id })
    assert.ok(m.ignored.includes('monthly') && m.unmatched.length === 0, `${pack.id}: ${JSON.stringify(m)}`)
    // the probe is a word this pack really has no concept for (read from its own catalog, not from the engine): Tabler's `affiliate` carries the tag "referral", so there the next word is used
    const knows = (w) => pack.icons.some((i) => [i.name, ...i.tags, ...i.aliases, ...i.formerNames, ...i.useCases, ...Object.values(i.glossary).flat()].join(' ').toLowerCase().includes(w))
    const probe = ['referral', 'chargeback', 'upsell'].find((w) => !knows(w))
    assert.ok(probe, `${pack.id}: every probe word is in its catalog`)
    const c = lib.searchWithConfidence(`copy the ${probe} code to clipboard`, { packs, pack: pack.id })
    assert.ok(c.unmatched.includes(probe) && !c.ignored.includes(probe), pack.id)
  }
})

test('honest output: two Vietnamese syllables answered by different icons are not evidence ("cá heo" is not fish + pig), and known phrases are not affected', () => {
  for (const pack of packs) {
    for (const q of ['con cá heo', 'biểu tượng con cá heo cho mục thủy cung']) {
      const r = lib.searchWithConfidence(q, { packs, pack: pack.id })
      assert.equal(r.confident, false, `${pack.id}: ${q}`)
      assert.ok(r.unmatched.includes('cá heo') || r.unmatched.some((w) => w.includes('heo')) || r.unmatched.includes('con cá'), `${pack.id}: ${q} ${JSON.stringify(r.unmatched)}`)
    }
    assert.equal(lib.searchWithConfidence('sầu riêng', { packs, pack: pack.id }).confident, false, pack.id)
    for (const q of ['tàu điện ngầm', 'giỏ hàng', 'thẻ tín dụng', 'mã qr', 'xem ảnh']) {
      const r = lib.searchWithConfidence(q, { packs, pack: pack.id })
      assert.ok(r.unmatched.every((w) => !/cá heo/.test(w)), `${pack.id}: ${q}`)
    }
    assert.ok(lib.searchWithConfidence('giỏ hàng', { packs, pack: pack.id }).confidence === 'high', pack.id)
  }
  // "mở thư mục" is the folder: the longer phrase "thư mục" wins over "mở thư"
  for (const pack of packs) assert.ok(/folder/.test(lib.searchWithConfidence('mở thư mục', { packs, pack: pack.id }).results[0].name), pack.id)
})

test('honest output: `unmatched` and `ignored` print the words as typed (diacritics kept), a dropped verb is not silent', () => {
  for (const pack of packs) {
    const r = lib.searchWithConfidence('in hóa đơn cho khách tại quầy', { packs, pack: pack.id })
    // (the printer is an icon named for it, or the pack's FIRST pick for "print": Material Symbols calls it `print`)
    assert.ok(/printer/.test(r.results[0].name) || r.results[0].name === preferredOf(pack.id).print[0], `${pack.id}: ${r.results[0].name}`)
    // the words are printed as typed: "khách", "quầy", never "khach", "quay"
    for (const w of r.unmatched) assert.ok(!['khach', 'quay', 'tai'].includes(w), `${pack.id}: unmatched "${w}" lost its diacritics`)
    const d = lib.searchWithConfidence('con cá heo', { packs, pack: pack.id })
    assert.ok(d.unmatched.every((w) => !/^(ca heo|con ca|con)$/.test(w)), pack.id)
  }
})

test('honest output: a long request (6 words or more) carries a field and a note that say to search again with the short intent, and is "high" only on strong evidence', () => {
  for (const pack of packs) {
    const q = 'toast saying the cloud backup completed successfully'
    const r = lib.searchWithConfidence(q, { packs, pack: pack.id })
    assert.ok(r.longRequest && r.longRequest.words >= 6 && Array.isArray(r.longRequest.heads), pack.id)
    assert.ok(r.notes.some((n) => n.code === 'long_request' && /short intent/.test(n.text)), pack.id)
    // 5 words is still a short form: no note
    assert.equal(lib.searchWithConfidence('tải ảnh lên thất bại', { packs, pack: pack.id }).longRequest, undefined, pack.id)
    assert.equal(lib.searchWithConfidence('upload failed', { packs, pack: pack.id }).longRequest, undefined, pack.id)
    const top = r.results[0]?.name
    if (r.confidence === 'high') assert.ok(Object.values(preferredOf(pack.id)).some((l) => l[0] === top), `${pack.id}: high on ${top} without the pack's own pick`)
  }
  const text = spawnSync(process.execPath, [CLI, 'search', 'ẩn bài viết này khỏi bảng tin', '--pack', 'phosphor'], { encoding: 'utf8' }).stdout
  assert.match(text, /note: Long request \(7 words\).*Search again with the short intent/)
  const json = JSON.parse(spawnSync(process.execPath, [CLI, 'search', 'ẩn bài viết này khỏi bảng tin', '--pack', 'phosphor', '--json'], { encoding: 'utf8' }).stdout)
  assert.equal(json.longRequest.words, 7)
  assert.ok(json.longRequest.heads.length > 0)
})

test('short intents (status): a cloud icon answers only the cloud operations: the success or failure of sync, download, payment, ... is never a cloud, in every pack', () => {
  const lines = []
  for (const pack of packs) {
    const cells = buildCells(pack).filter((c) => c.kind === 'status' && NON_CLOUD_OBJECTS.includes(c.note.split('+')[0]) && /^(success|error)$/.test(c.note.split('+')[1]))
    assert.ok(cells.length >= 30, `${pack.id}: ${cells.length} cells`)
    for (const c of cells) {
      const top = lib.searchWithConfidence(c.query, { packs, pack: pack.id, limit: 8 }).results[0]?.name
      if (top?.split('-').includes('cloud')) lines.push(`${pack.id}: ${JSON.stringify(c.query)} -> ${top}`)
    }
  }
  assert.deepEqual(lines, [])
})
