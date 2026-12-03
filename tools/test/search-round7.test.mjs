// Round 7 properties of the search engine, for EVERY configured pack (expectations come from each pack's own data; nothing names a pack except in the explicit, reasoned lists).
//   1. ACCENTS ARE INFORMATION: a word typed WITH diacritics reaches a plain Vietnamese key only through one of the key's accented spellings (vi-spellings.json): "trả" is not the "trà" of the key "tra";
//      every spelling answers what its key names; every tone / vowel-mark sibling of a spelling that is no word of its own never answers through the key;
//   2. "active X" and "X active" are read the same way: the word is set aside, the answer is the noun's, and the note says the icon does not draw the state (and how the pack shows a selected state);
//   3. waiting for a thing ("chờ X", "waiting for X", "awaiting X") is the pending state, never the bare success mark; a done form ("tải xong", "downloaded") answers the pack's done icon where it exists;
//   4. a device turned off (the camera crossed out) is not a prohibition sign;
//   5. a bare brand name no searched pack ships the logo of is a brand request, with or without the word "logo";
//   6. near-twin icons (differs.json) carry a note naming each other; each twin leads for its own meaning, in English and Vietnamese;
//   7. the bare ambiguous word leads with the pack's own pick of the word (`pin` leads with the pushpin, the PIN pad row carries its note);
//   8. the data files: vi-spellings.json, differs.json, the tag overrides and the sweep entries of misleading.json are checked by their loaders and by the drawings' own rules.
// The engine under test is the generated skill, or the copy named by ICONKIT_SKILL_DIR (the mutation runs change a copy of the engine and run this file against it).
// Run with: node --test tools/test/search-round7.test.mjs

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../lib/pack.mjs'
import { tempDir } from './helpers/tmp.mjs'
import { loadDiffers } from '../emit/skill/differs.mjs'
import { lintSpellings, loadSpellings } from '../emit/skill/spellings.mjs'
import { lintViSpellings } from '../emit/skill/lint-search.mjs'
import * as materialMeta from '../packs/material-metadata.mjs'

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
const keep = (s) => s.toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')
const baseOf = (c) => c.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
const fnv = (s) => { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0 } return h }
const listOf = (p, key) => (pref[p.id][key] ?? []).filter((n) => p.byName.has(n))

// ------------------------------------------------------------------------------------------------------------------------------ 1. accents

const LETTERS = [...'aàáảãạăằắẳẵặâầấẩẫậeèéẻẽẹêềếểễệiìíỉĩịoòóỏõọôồốổỗộơờớởỡợuùúủũụưừứửữựyỳýỷỹỵdđ']
const GROUP = new Map()
for (const c of LETTERS) { const b = baseOf(c); if (!GROUP.has(b)) GROUP.set(b, []); GROUP.get(b).push(c) }
/** Every word that differs from `word` in ONE letter, the new letter carrying a diacritic (another tone, another vowel mark, d -> đ): the tone-minimal siblings. */
const siblingsOf = (word) => {
  const out = new Set()
  ;[...word].forEach((c, i) => { for (const c2 of GROUP.get(baseOf(c)) ?? []) if (c2 !== c && baseOf(c2) !== c2) out.add(word.slice(0, i) + c2 + word.slice(i + 1)) })
  return [...out]
}
const glossPhrases = new Set()
const glossOwners = new Map() // word -> Set("pack:icon") of the icons that have it as a word of a glossary phrase
for (const f of fs.readdirSync(path.join(ROOT, ...SK, 'glossary')).filter((x) => x.endsWith('.json'))) {
  const pack = f.split('.')[0]
  for (const [icon, list] of Object.entries(readJson(...SK, 'glossary', f))) for (const ph of list) {
    glossPhrases.add(keep(ph))
    for (const w of keep(ph).split(' ')) { if (!glossOwners.has(w)) glossOwners.set(w, new Set()); glossOwners.get(w).add(`${pack}:${icon}`) }
  }
}
const spellings = Object.entries(spellData.spellings)
const allSpelled = new Set(spellings.flatMap(([, l]) => l).map(keep))
const tableDia = new Set(Object.keys(synonyms).filter((k) => keep(k) !== baseOf(k.toLowerCase())).map(keep))

test('vi-spellings: the file is read by its loader, lint-search finds no problem, every spelling strips to its key', () => {
  const loaded = loadSpellings(path.join(ROOT, ...SK, 'vi-spellings.json'), synonyms)
  assert.ok(Object.keys(loaded).length > 700, `${Object.keys(loaded).length} keys spelled`)
  const lint = lintViSpellings(packs)
  assert.deepEqual(lint.problems, [])
  assert.ok(lint.spelled > 700)
})

test('vi-spellings: the loader refuses a key that is not in the table, a spelling that does not strip to its key, an empty list and a key written with diacritics', (t) => {
  const dir = tempDir(t, 'iconkit-spellings-')
  {
    const bad = (spellingsObj) => { const f = path.join(dir, 'x.json'); fs.writeFileSync(f, JSON.stringify({ spellings: spellingsObj })); return () => loadSpellings(f, synonyms) }
    assert.throws(bad({ 'no such key': ['x'] }), /not a key of synonyms.json/)
    assert.throws(bad({ tra: ['trả hàng'] }), /does not strip to the key/)
    assert.throws(bad({ tra: [] }), /non-empty list/)
    assert.throws(bad({ 'tìm': ['tìm'] }), /written with diacritics/)
    assert.deepEqual(bad({ tra: ['trà', 'trả'] })(), { tra: ['trà', 'trả'] })
  }
})

test('vi-spellings: lint fails on a Vietnamese-looking key without a spelling, on an unstated derived spelling and on an excluded spelling that is also a spelling', (t) => {
  const dir = tempDir(t, 'iconkit-spellings-')
  {
    const f = path.join(dir, 'v.json')
    const syn = path.join(dir, 's.json')
    const gl = path.join(dir, 'g')
    fs.mkdirSync(gl)
    fs.writeFileSync(path.join(gl, 'x.vi.json'), JSON.stringify({ cup: ['cúp'] }))
    fs.writeFileSync(syn, JSON.stringify({ cup: [], cuoc: [], zzzq: [] }))
    const fake = [{ icons: [{ name: 'cup', tags: [], aliases: [], useCases: [], formerNames: [] }] }]
    const run = (data) => { fs.writeFileSync(f, JSON.stringify(data)); return lintSpellings(fake, { file: f, synonymsFile: syn, glossaryDir: gl }).problems }
    assert.deepEqual(run({ spellings: { cup: ['cúp'] }, authored: [], english: ['zzzq'] }).filter((p) => /cuoc/.test(p)).length, 1, 'cuoc is Vietnamese-looking and has no spelling')
    assert.ok(run({ spellings: { cup: ['cúp', 'cùp'] }, authored: [], english: ['cuoc', 'zzzq'] }).some((p) => /"cùp" is not authored/.test(p)))
    assert.ok(run({ spellings: { cup: ['cúp'] }, authored: [], english: ['cuoc', 'zzzq'], excluded: { cup: ['cúp'] } }).some((p) => /excluded/.test(p)))
    assert.deepEqual(run({ spellings: { cup: ['cúp'] }, authored: [], english: ['cuoc', 'zzzq'] }), [])
  }
})

test('accents: "trả" never answers as the "trà" of the key tra (tea), in every pack; "trà" still does; unaccented "tra" answers as before', () => {
  for (const p of packs) {
    const tea = listOf(p, 'tra')
    if (!tea.length) continue // (the pack has no tea icon: "trả" still never answers as one, nothing to compare)
    const typed = search('trả', p.id)
    assert.ok(!tea.includes(typed.results[0]?.name) || !CONFIDENT.has(typed.confidence), `${p.id}: "trả" -> ${typed.results[0]?.name} [${typed.confidence}] (tea: ${tea})`)
    const tra = search('trà', p.id)
    assert.equal(tra.results[0]?.name, tea[0], `${p.id}: "trà"`)
    assert.equal(tra.confidence, 'high', `${p.id}: "trà"`)
    assert.equal(search('tra', p.id).results[0]?.name, tea[0], `${p.id}: "tra"`)
  }
})

test('accents: tone placement is not a spelling ("hoà" and "hòa", "xoá" and "xóa" are one word), and the other tone / vowel-mark siblings of a key word are not the key ("tím" is not "tìm" or "tim")', () => {
  for (const p of packs) {
    for (const [a, b] of [['xoá', 'xóa'], ['huỷ', 'hủy']]) {
      const ra = search(a, p.id), rb = search(b, p.id)
      assert.equal(ra.results[0]?.name, rb.results[0]?.name, `${p.id}: ${a} / ${b}`)
      assert.equal(ra.confidence, rb.confidence, `${p.id}: ${a} / ${b}`)
    }
    const search1 = listOf(p, 'tim kiem')
    const purple = search('tím', p.id)
    assert.ok(!CONFIDENT.has(purple.confidence) || !search1.includes(purple.results[0]?.name), `${p.id}: "tím" -> ${purple.results[0]?.name}`)
  }
})

test('accents: every accented spelling of a key answers what the key names or what its own glossary phrases name, in every pack (never an icon neither of them names)', () => {
  const failures = []
  let cells = 0
  for (const [key, list] of spellings) {
    for (const s of list) {
      if (s === key) continue
      for (const p of packs) {
        const names = listOf(p, key)
        if (!names.length) continue
        cells += 1
        const r = search(s, p.id)
        const top = r.results[0]?.name
        if (!top) continue
        const allowed = new Set([...names, ...search(key, p.id).results.map((x) => x.name), ...[...(glossOwners.get(s.split(' ')[0]) ?? [])].filter((o) => o.startsWith(`${p.id}:`)).map((o) => o.split(':')[1])])
        const owned = [...glossOwners.get(s.split(' ')[0]) ?? []].some((o) => o === `${p.id}:${top}`)
        if (CONFIDENT.has(r.confidence) && !allowed.has(top) && !owned) failures.push(`${p.id} "${s}" (${key}) -> ${top} [${r.confidence}]`)
      }
    }
  }
  assert.ok(cells > 4000, `${cells} cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells}`)
})

test('accents: a tone / vowel-mark sibling of a single-word spelling that is no word of its own never answers through the key (generated over every spelling and every pack; a sample of siblings per spelling by hash)', () => {
  const failures = []
  let cells = 0
  const legit = (t) => allSpelled.has(t) || tableDia.has(t) || glossPhrases.has(t)
  for (const [key, list] of spellings) {
    for (const s of list) {
      if (s.includes(' ')) continue
      const sibs = siblingsOf(s).filter((t) => !legit(t)).sort((a, b) => fnv(`${s}|${a}`) - fnv(`${s}|${b}`)).slice(0, 3)
      for (const t of sibs) {
        for (const p of packs) {
          const names = listOf(p, key)
          if (!names.length) continue
          cells += 1
          const r = search(t, p.id)
          const top = r.results[0]?.name
          // (an icon that has the sibling as a word of its own glossary phrase answers it through that phrase, not through the key)
          const owned = (glossOwners.get(t) ?? new Set()).has(`${p.id}:${top}`)
          if (CONFIDENT.has(r.confidence) && names.includes(top) && !owned) failures.push(`${p.id} "${t}" (sibling of "${s}", key ${key}) -> ${top} [${r.confidence}]`)
        }
      }
    }
  }
  assert.ok(cells > 1500, `${cells} cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells}`)
})

test('accents: a word typed without diacritics keeps answering ("cai dat", "gio hang", "xoa" and a half-accented phrase "tra hàng")', () => {
  for (const p of packs) {
    for (const k of ['cai dat', 'gio hang', 'xoa']) assert.equal(search(k, p.id).results[0]?.name, listOf(p, k)[0], `${p.id}: ${k}`)
    const half = search('tra hàng', p.id), full = search('trả hàng', p.id)
    assert.equal(half.results[0]?.name, full.results[0]?.name, `${p.id}: tra hàng`)
  }
})

test('accents: a function or container word typed with other diacritics is no function word ("khủng" of "khủng long", a dinosaur, is not the container "khung": reported unmatched, never set aside)', () => {
  for (const p of packs) {
    const r = search('icon con khủng long cho game', p.id)
    assert.ok(!r.ignored.includes('khủng'), `${p.id}: khủng is set aside`)
    assert.ok(r.unmatched.includes('khủng') || r.unmatched.includes('long') || r.confidence === 'medium', `${p.id}: ${r.unmatched} [${r.confidence}]`)
    // typed right, the container word is still set aside
    assert.ok(search('khung thông báo', p.id).ignored.includes('khung'), `${p.id}: khung is the container`)
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 2. active

const OBJECTS = ['bookmark', 'star', 'heart', 'account', 'user', 'member', 'notification', 'bell', 'camera', 'cart', 'lock', 'filter', 'tab', 'home', 'message', 'profile']

test('active: "X active", "active X" and "X is active" give the same answer in every pack, with the note state_not_drawn (the word set aside, never read as the filled look); after the object the confidence is capped at medium', () => {
  let cells = 0
  const failures = []
  for (const p of packs) {
    for (const o of OBJECTS) {
      const a = search(`active ${o}`, p.id)
      if (a.unmatched.length || !a.results.length) continue
      for (const q of [`${o} active`, `${o} is active`]) {
        const b = search(q, p.id)
        cells += 1
        // (the same answer in either order; a status AFTER the object is never above medium: "account active" is a status the icon does not draw, "active users" a modifier that keeps the noun's confidence)
        const capped = a.confidence === 'high' ? 'medium' : a.confidence
        if (b.results[0]?.name !== a.results[0].name || b.confidence !== capped) failures.push(`${p.id} "${q}" -> ${b.results[0]?.name} [${b.confidence}] vs "active ${o}" -> ${a.results[0].name} [${a.confidence}]`)
        if (!hasNote(b, 'state_not_drawn') || !hasNote(a, 'state_not_drawn')) failures.push(`${p.id} "${q}" / "active ${o}": no state_not_drawn note`)
        if (hasNote(b, 'status_not_shown') && !hasNote(a, 'status_not_shown')) failures.push(`${p.id} "${q}": status_not_shown only in one order`)
        if (!b.ignored.includes('active') || !a.ignored.includes('active')) failures.push(`${p.id} "${q}": active is not in ignored`)
      }
    }
  }
  assert.ok(cells > 150, `${cells} cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells}`)
})

test('active: the note says what is true for the pack (its filled style or twin from its looks data, a colour where it has none) and never recommends toggle-on for a bookmark', () => {
  for (const p of packs) {
    const r = search('bookmark active', p.id)
    const note = r.notes.find((n) => n.code === 'state_not_drawn')
    assert.ok(note, `${p.id}: no note`)
    assert.ok(!/toggle-(on|off)/.test(note.text), `${p.id}: ${note.text}`)
    assert.match(note.text, /does not draw it/, p.id)
    const f = p.looks?.filled
    if (!f) assert.match(note.text, /no filled form: show the selected state with colour/, p.id)
    else if (f.twin) assert.match(note.text, /filled twin bookmark-fill|no filled twin/, p.id)
    else {
      const style = f.style ?? f.default
      assert.ok(note.text.includes(`--style ${style}`), `${p.id}: ${note.text}`)
    }
    // the answer itself is the noun's icon, as without the word
    assert.equal(r.results[0]?.name, search('bookmark', p.id).results[0]?.name, p.id)
  }
  const skill = fs.readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8')
  assert.ok(/`active` is not one of them/.test(skill), 'SKILL.md says what the tool does with active')
  assert.ok(!/\(`selected`, `active`/.test(skill), 'SKILL.md no longer lists active among the look words')
})

// ------------------------------------------------------------------------------------------------------------------------------ 3. pending and done

const WAIT_LEADS = ['chờ', 'đang chờ', 'waiting for', 'awaiting', 'waiting on']
const WAIT_THINGS = ['xác nhận', 'duyệt', 'thanh toán', 'approval', 'payment', 'confirmation', 'phản hồi', 'review']
const PENDING_TOKENS = new Set(['pending', 'hourglass', 'clock', 'timer', 'wait', 'waiting', 'ellipsis', 'loader', 'dots', 'history', 'progress', 'sand', 'watch', 'schedule', 'dashed'])
const SUCCESS = new Set(['check', 'checks', 'checkmark', 'tick', 'verified', 'done', 'all'])
const isSuccessMark = (name) => { const t = name.split('-'); return t.some((x) => SUCCESS.has(x)) && !t.some((x) => PENDING_TOKENS.has(x)) && t.length <= 3 && t.every((x) => SUCCESS.has(x) || ['circle', 'square', 'fill', 'lg', '2', 'all', 'outline', 'rounded', 'small', 'simple', 'badge', 'big', 'broken', 'line'].includes(x)) }

test('pending: "chờ X", "đang chờ X", "waiting for X", "awaiting X" is the pending family like "chưa X": never the bare success mark, in every pack; the pending mark leads or the answer is not high', () => {
  const failures = []
  let cells = 0
  for (const p of packs) {
    const pend = new Set(pref[p.id].pending ?? [])
    for (const lead of WAIT_LEADS) {
      for (const thing of WAIT_THINGS) {
        const r = search(`${lead} ${thing}`, p.id)
        const top = r.results[0]?.name
        if (!top) continue
        cells += 1
        const shows = pend.has(top) || top.split('-').some((t) => PENDING_TOKENS.has(t))
        if (isSuccessMark(top)) failures.push(`${p.id} "${lead} ${thing}" -> ${top} [${r.confidence}]: the bare success mark`)
        else if (r.confidence === 'high' && !shows) failures.push(`${p.id} "${lead} ${thing}" -> ${top} [high] is no pending mark`)
      }
    }
    // (the bare lead is a key of the tables and keeps its answer)
    assert.ok(pend.has(search('đang chờ', p.id).results[0]?.name) || pend.size === 0, `${p.id}: "đang chờ"`)
  }
  assert.ok(cells > 200, `${cells} cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells}`)
})

test('done forms: "tải xong", "đã tải xuống", "downloaded", "download complete" answer the pack\'s download-done icon where it has one; upload, sync and send forms never lead with the bare check of a pack that has its own icon', () => {
  let found = 0
  for (const p of packs) {
    const done = p.icons.map((i) => i.name).filter((n) => { const t = n.split('-'); return t.includes('download') && t.some((x) => ['done', 'check', 'complete', 'completed'].includes(x)) })
    if (!done.length) continue
    found += 1
    for (const q of ['tải xong', 'đã tải xuống', 'downloaded', 'download complete', 'download completed', 'tải xuống hoàn tất']) {
      const r = search(q, p.id)
      assert.ok(done.includes(r.results[0]?.name), `${p.id}: "${q}" -> ${r.results[0]?.name} (${done})`)
      assert.ok(CONFIDENT.has(r.confidence), `${p.id}: "${q}" [${r.confidence}]`)
    }
  }
  assert.ok(found >= 1, 'at least one pack has a download-done icon')
  // upload: a pack that has a cloud-with-a-check icon lists it among the first three rows of the done forms
  for (const p of packs) {
    const cloudDone = p.icons.map((i) => i.name).filter((n) => { const t = n.split('-'); return t[0] === 'cloud' && t.some((x) => ['done', 'check'].includes(x)) && t.length <= 3 })
    for (const q of ['uploaded', 'upload complete', 'tải lên xong', 'đã tải lên']) {
      const r = search(q, p.id)
      if (cloudDone.length && CONFIDENT.has(r.confidence)) assert.ok(r.results.slice(0, 3).some((x) => cloudDone.includes(x.name)), `${p.id}: "${q}" -> ${r.results.slice(0, 3).map((x) => x.name)} (${cloudDone})`)
    }
    // sync and send: the success of a sync is the success mark by the rule of the status table (never a cloud: search-short), a sent message is the send glyph: neither is a mark the other family would show
    for (const q of ['synced', 'sync complete', 'đồng bộ xong', 'message sent', 'đã gửi tin nhắn']) {
      const r = search(q, p.id)
      if (!r.results.length) continue
      assert.ok(!isSuccessMark(r.results[0].name) || !CONFIDENT.has(r.confidence) || /đồng bộ|sync/.test(q), `${p.id}: "${q}" -> ${r.results[0].name} [${r.confidence}]: the bare success mark`)
    }
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 4. camera off

test('camera off: a camera turned off is the device\'s own off icon in every pack that has one; a prohibition sign for photography is never the answer of "camera off" and answers "no photography"', () => {
  const sign = (n) => /(^|-)no-photograph|photography-(off|forbidden)|(^|-)forbidden-photo/.test(n)
  for (const p of packs) {
    const off = p.icons.map((i) => i.name).filter((n) => /(camera|cam|video).*(off|slash)|(off|slash).*(camera|video)/.test(n) && !sign(n) && !/videogame|hangout|front|webcam|^cctv|device|exclam|rotate|flip/.test(n))
    const signs = p.icons.map((i) => i.name).filter(sign)
    for (const q of ['camera off', 'security camera off', 'camera disabled', 'tắt camera', 'video camera off']) {
      const r = search(q, p.id)
      const top = r.results[0]?.name
      assert.ok(!signs.includes(top), `${p.id}: "${q}" -> ${top} (a sign)`)
      if (off.length && CONFIDENT.has(r.confidence)) assert.ok(r.results.slice(0, 2).some((x) => /(camera|cam|video|cctv).*(off|slash)|(off|slash).*(camera|video|cctv)/.test(x.name)), `${p.id}: "${q}" -> ${r.results.slice(0, 2).map((x) => x.name)} (no off device among the first two)`)
    }
    // (round 8: "no photos", "no photo", "no pictures", "no camera", "không chụp ảnh" ask for the same sign, not for a video camera turned off; a pack without the sign answers them with no video camera)
    for (const sg of signs) for (const q of ['no photography', 'cấm chụp ảnh', 'no photos', 'no photo', 'no pictures', 'no camera', 'không chụp ảnh']) assert.equal(search(q, p.id).results[0]?.name, sg, `${p.id}: "${q}"`)
    if (!signs.length) for (const q of ['no photos', 'no photo', 'no pictures', 'không chụp ảnh']) { const r = search(q, p.id); assert.ok(!CONFIDENT.has(r.confidence) || !/video|webcam|cctv|camcorder|reel/.test(r.results[0]?.name ?? ''), `${p.id}: "${q}" -> ${r.results[0]?.name} [${r.confidence}]`) }
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 5. brands

const BRAND_NAMES = readJson(...SK, 'brand-words.json').names
test('brand names: a bare name of brand-words.json "names" that no searched pack ships a logo of is a brand request with or without "logo": the message says so and no object stands above medium without the note', () => {
  for (const name of Object.keys(BRAND_NAMES)) {
    for (const p of packs) {
      const has = p.byName.has(name) || p.icons.some((i) => i.name === `${name}-logo` || i.name === `brand-${name}` || i.name.startsWith(`${name}-logo`))
      if (has) continue
      const bare = search(name, p.id)
      const marked = search(`${name} logo`, p.id)
      for (const [label, r] of [[name, bare], [`${name} logo`, marked]]) {
        assert.ok(r.confidence !== 'high', `${p.id}: "${label}" [high] ${r.results[0]?.name}`)
        if (r.results.length) {
          assert.ok(hasNote(r, 'brand_lookalike') || r.brandNote, `${p.id}: "${label}" -> ${r.results[0].name} [${r.confidence}] without a brand note`)
          if (r.confidence !== 'low' && r.confidence !== 'none') assert.ok(hasNote(r, 'brand_lookalike'), `${p.id}: "${label}" [${r.confidence}] without the note`)
        } else assert.ok(r.brandNote, `${p.id}: "${label}": nothing found and no brand message`)
      }
      // (the same message with or without the marker: a brand request that finds nothing says it is a brand request both ways)
      if (!bare.results.length) assert.ok(bare.brandNote && marked.brandNote, `${p.id}: "${name}"`)
    }
  }
})

test('brand names: the Vietnamese app names developers ask for are in the brand words data', () => {
  for (const w of ['momo', 'zalo', 'shopee', 'tiki', 'grab', 'vnpay', 'zalopay']) assert.ok(w in BRAND_NAMES, w)
})

// ------------------------------------------------------------------------------------------------------------------------------ 6. near-twins

const DIFFERS = readJson(...SK, 'differs.json')
const differsEntries = Object.entries(DIFFERS).filter(([k]) => !k.startsWith('_')).flatMap(([pack, table]) => Object.entries(table).map(([icon, e]) => ({ pack, icon, ...e })))

test('differs: the file is read by its loader (symmetric, every icon and twin in the pack, the note names the twin) and the loader refuses the bad shapes', (t) => {
  const loaded = loadDiffers(packs.map((p) => ({ id: p.id, names: p.icons.map((i) => i.name) })), path.join(ROOT, ...SK, 'differs.json'), { configured: config.packs })
  assert.ok(Object.keys(loaded.material).length >= 10)
  assert.ok(differsEntries.length >= 10, `${differsEntries.length} entries`)
  const dir = tempDir(t, 'iconkit-differs-')
  {
    const fake = [{ id: 'm', names: ['a-x', 'a-y', 'b'] }]
    const run = (data) => { const f = path.join(dir, 'd.json'); fs.writeFileSync(f, JSON.stringify(data)); return () => loadDiffers(fake, f) }
    assert.throws(run({ m: { 'a-x': { from: ['a-y'], note: 'this is x; a-y is y' } } }), /has no entry naming a-x/)
    assert.throws(run({ m: { 'a-x': { from: ['a-y'], note: 'this is x' }, 'a-y': { from: ['a-x'], note: 'y, not a-x' } } }), /must name the twin "a-y"/)
    assert.throws(run({ m: { 'a-x': { from: ['zzz'], note: 'zzz' } } }), /not an icon name/)
    assert.throws(run({ m: { 'nope': { from: ['a-x'], note: 'a-x' } } }), /not an icon name/)
    assert.throws(run({ m: { 'a-x': { from: ['a-x'], note: 'a-x' } } }), /the icon itself/)
    assert.throws(run({ m: { 'a-x': { from: ['a-y'], note: 'a-y\nb' } } }), /one line/)
    assert.throws(run({ q: {} }), /not a configured pack/)
    assert.deepEqual(run({ m: { 'a-x': { from: ['a-y'], note: 'a-y differs' }, 'a-y': { from: ['a-x'], note: 'a-x differs' } } })().m['a-x'].from, ['a-y'])
  }
})

test('differs: a near-twin row carries the note that names its twin whichever twin the search puts first, and get / info print it; the note does not lower the confidence', () => {
  for (const e of differsEntries) {
    const p = packs.find((x) => x.id === e.pack)
    for (const q of [e.icon, ...e.from]) {
      const r = search(q, p.id)
      const row = r.results.find((x) => x.name === e.icon)
      if (!row) continue
      assert.ok(row.note && e.from.every((f) => row.note.includes(f)), `${e.pack}: "${q}": the row ${e.icon} has no note naming ${e.from}`)
    }
  }
  // an exact-name search of a twin stays confident (the note is information)
  for (const e of differsEntries) assert.ok(CONFIDENT.has(search(e.icon, e.pack).confidence), `${e.pack}: "${e.icon}"`)
})

test('differs: each twin leads for its own meaning (the `asks` of differs.json: English and Vietnamese queries, first row and a confident answer)', () => {
  const asks = Object.entries(DIFFERS).filter(([k]) => !k.startsWith('_')).flatMap(([pack, table]) => Object.entries(table).map(([icon, e]) => ({ pack, icon, asks: e.asks ?? [] })))
  let cells = 0
  for (const a of asks) {
    assert.ok(a.asks.length >= 2, `${a.pack}/${a.icon}: at least two asks (one English, one Vietnamese)`)
    assert.ok(a.asks.some((q) => /[^\x00-\x7f]/.test(q)) && a.asks.some((q) => !/[^\x00-\x7f]/.test(q)), `${a.pack}/${a.icon}: an English and a Vietnamese ask`)
    for (const q of a.asks) {
      cells += 1
      const r = search(q, a.pack)
      assert.equal(r.results[0]?.name, a.icon, `${a.pack}: "${q}" -> ${r.results.slice(0, 3).map((x) => x.name)}`)
      assert.ok(CONFIDENT.has(r.confidence), `${a.pack}: "${q}" [${r.confidence}]`)
    }
  }
  assert.ok(cells >= 30, `${cells} asks`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 7. ambiguous words

const AMBIGUOUS = readJson(...SK, 'ambiguous.json')
test('ambiguous words: the bare word leads with the pack\'s own pick for it when that pick is the icon of one of its senses (`pin` leads with the pushpin), in every pack, and an icon of one of the senses always leads', () => {
  const failures = []
  let cells = 0
  for (const [word, entry] of Object.entries(AMBIGUOUS)) {
    if (word.startsWith('_')) continue
    for (const p of packs) {
      const senseIcons = entry.senses.flatMap((s) => listOf(p, s.key))
      if (!senseIcons.length) continue
      const r = search(entry.words[0], p.id)
      cells += 1
      const own = listOf(p, normalizeKey(entry.words[0]))[0]
      const top = r.results[0]?.name
      if (own && senseIcons.includes(own) && !(p.byName.has(entry.words[0]) && !senseIcons.includes(top)) && top !== own) failures.push(`${p.id} "${entry.words[0]}": ${top}, the pack's own pick is ${own}`)
      if (!senseIcons.includes(top) && !p.byName.has(entry.words[0])) failures.push(`${p.id} "${entry.words[0]}": ${top} is the icon of no sense`)
      assert.ok(hasNote(r, 'ambiguous') || !CONFIDENT.has(r.confidence) || r.results.length === 1, `${p.id} "${entry.words[0]}": the open word says it has several meanings`)
    }
  }
  assert.ok(cells > 30, `${cells} cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells}`)
})
const normalizeKey = (s) => baseOf(s).toLowerCase()

test('pin: the bare word leads with the pushpin; the PIN pad row carries its note; "pin code" is the pad', () => {
  for (const p of packs) {
    const own = listOf(p, 'pin')[0]
    if (!own) continue
    const r = search('pin', p.id)
    assert.equal(r.results[0]?.name, own, `${p.id}: "pin"`)
    assert.ok(!CONFIDENT.has(r.confidence) || r.confidence === 'medium', `${p.id}: "pin" is never high`)
    assert.ok(hasNote(r, 'ambiguous'), p.id)
    const pad = r.results.find((x) => x.note && /PIN pad/.test(x.note))
    if (p.byName.has('pin') && listOf(p, 'pin')[0] !== 'pin' && readJson(...SK, 'misleading.json')[p.id]?.pin) assert.ok(pad, `${p.id}: the PIN pad row carries its note`)
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 8. the data of the sweep

test('tag overrides: every override fits the vendored tags and says why; the adapter applies it to volume_mute, schedule and assignment_return only', () => {
  const vendored = readJson('packs', 'material', 'metadata.json').upstream.icons
  assert.deepEqual(materialMeta.tagOverrideProblems(vendored), [])
  for (const [u, over] of Object.entries(materialMeta.TAG_OVERRIDES)) {
    assert.ok(over.reason.length > 40, `${u}: reason`)
    const { tags, overridden } = materialMeta.tagsOf(vendored[u].tags, u)
    for (const t of over.drop) assert.ok(!tags.includes(t), `${u}: still carries "${t}"`)
    for (const t of over.add) assert.ok(tags.includes(t), `${u}: lacks "${t}"`)
    assert.ok(overridden.dropped > 0, u)
    // every tag an override drops is named by its reason (the reason is the review: a dropped tag the reason does not cover is a clock word lost without a word said)
    const said = over.reason.toLowerCase()
    for (const t of over.drop) assert.ok(said.includes(t), `${u}: the reason does not cover the dropped tag "${t}"`)
  }
  // the clock words of schedule and the "audio off" of volume_mute (round 5)
  for (const t of ['alarm', 'countdown', 'delay', 'history', 'past', 'pending', 'recent', 'waiting', 'period']) assert.ok(materialMeta.tagsOf(vendored.schedule.tags, 'schedule').tags.includes(t), `schedule keeps its clock word "${t}"`)
  assert.ok(!materialMeta.tagsOf(vendored.volume_mute.tags, 'volume_mute').tags.includes('audio off'), 'volume_mute: audio off')
  const mute = materialMeta.tagsOf(vendored.volume_mute.tags, 'volume_mute').tags
  for (const t of ['slash', 'x mark', 'no sound', 'silence']) assert.ok(!mute.includes(t), `volume_mute: ${t}`)
  const sched = materialMeta.tagsOf(vendored.schedule.tags, 'schedule').tags
  for (const t of ['calendar', 'date', 'event']) assert.ok(!sched.includes(t), `schedule: ${t}`)
  const ret = materialMeta.tagsOf(vendored.assignment_return.tags, 'assignment_return').tags
  for (const t of ['tick', 'checkmark', 'success']) assert.ok(!ret.includes(t), `assignment_return: ${t}`)
  assert.equal(materialMeta.tagsOf(vendored.home.tags, 'home').overridden, undefined)
  // the catalog the skill ships carries the tags the adapter makes
  const cat = packs.find((p) => p.id === 'material')
  assert.ok(!cat.byName.get('volume-mute').tags.includes('slash'))
  assert.ok(!cat.byName.get('schedule').tags.includes('calendar'))
})

test('sweep: "schedule" leads with a calendar icon and carries its note (the clock is the second row); a bare "graph" answers a chart and the node graphs answer "node graph"; the sweep entries are listed with their drawing', () => {
  const r = search('schedule', 'material')
  assert.equal(r.results[0].name, 'calendar-month')
  assert.match(r.results.find((x) => x.name === 'schedule')?.note ?? '', /draws a clock/)
  assert.equal(search('calendar', 'material').results[0].name, 'calendar-month')
  assert.ok(!/^graph-\d$/.test(search('graph', 'material').results[0].name), 'a bare graph is a chart')
  assert.ok(search('node graph', 'material').results.slice(0, 3).some((x) => /^graph-\d$/.test(x.name)), 'node graph answers the node graphs')
  const mis = readJson(...SK, 'misleading.json').material
  for (const n of ['browse-gallery', 'planner-review', 'score', 'bubbles', 'psychiatry', 'distance', 'script', 'account-balance', 'communities', 'schedule', 'whatshot', 'clear-all', 'track-changes', 'weekend', 'deceased']) assert.ok(mis[n], `misleading.json: ${n}`)
  for (let i = 1; i <= 8; i += 1) assert.ok(mis[`graph-${i}`].asks.includes('node graph'), `graph-${i}`)
})

test('glossary gaps: "việc làm", "đã xem", "đã đọc", "read receipt", "message seen", "quá hạn", "overdue", "deadline" answer their icon in every pack that has one', () => {
  for (const p of packs) {
    for (const [q, key] of [['việc làm', 'job'], ['đã xem', 'da doc'], ['đã đọc', 'da doc'], ['read receipt', 'da doc'], ['message seen', 'da doc'], ['quá hạn', 'overdue'], ['overdue', 'overdue'], ['deadline', 'deadline'], ['hạn chót', 'deadline']]) {
      const l = listOf(p, key)
      if (!l.length) continue
      const r = search(q, p.id)
      assert.ok(l.includes(r.results[0]?.name), `${p.id}: "${q}" -> ${r.results[0]?.name} (${l})`)
      assert.ok(CONFIDENT.has(r.confidence), `${p.id}: "${q}" [${r.confidence}]`)
    }
  }
})
