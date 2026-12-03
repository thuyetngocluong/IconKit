// Round 3 properties of the search engine, for EVERY configured pack (expectations come from each pack's own data; nothing names a pack except in the explicit, reasoned lists):
//   1. a status word next to an object ("transfer completed", "đơn hàng bị hủy") is never silently absorbed (the matrix itself is in search-short.test.mjs; here the intent data and the rules behind it);
//   2. the ordinary words that were unknown are intent keys of every pack;
//   3. "save": the see-also note, the bookmark for "save for later", the filled bookmark for a saved state;
//   4. names that look right and mean something else: paper planes, brand names that are words, `hr`, brand names typed with a space;
//   5. calibration: modifier words, a muted thing, a compound of two things;
//   6. a spelling correction never turns a real word into another;
//   7. SKILL.md says what the tool does.
// Run with: node --test tools/test/search-round3.test.mjs

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../lib/pack.mjs'
import { wellKnownBrands } from '../emit/skill/brand.mjs'

const config = loadConfig()
const SKILL_DIR = path.join(ROOT, 'skills', config.skillName)
const lib = await import(pathToFileURL(path.join(SKILL_DIR, 'scripts', 'icons.mjs')).href)
const packs = lib.loadPacks()
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'))
const SK = ['tools', 'emit', 'skill']
const synonyms = readJson(...SK, 'synonyms.json')
const misleading = readJson(...SK, 'misleading.json')
const pref = (id) => readJson(...SK, 'preferred', `${id}.json`)
const search = (q, pack, extra = {}) => lib.searchWithConfidence(q, { packs, pack, limit: 8, ...extra })
const top = (q, pack) => search(q, pack).results[0]?.name
const CONFIDENT = new Set(['high', 'medium'])
const isBrand = (p, i) => i.categories.includes('brands') || i.name.split('-').includes('logo') || p.brandGlyphs.includes(i.name)

// ------------------------------------------------------------------------------------------------------------------------------ 1. status words

test('status words: the past and adjective forms that were unknown are intent keys, and the status head reads them like "success"', () => {
  const words = ['completed', 'finished', 'approved', 'cancelled', 'canceled', 'declined', 'rejected', 'denied', 'expired', 'pending', 'da hoan thanh', 'da duyet', 'bi huy', 'da huy', 'bi tu choi', 'het han', 'dang cho', 'xong']
  for (const w of words) {
    assert.ok(Object.hasOwn(synonyms, w), `no intent key "${w}"`)
    for (const p of packs) assert.ok(pref(p.id)[w]?.length > 0, `${p.id}: the key "${w}" lists no icon`)
  }
  for (const p of packs) {
    for (const w of ['completed', 'cancelled', 'expired']) {
      const r = search(w, p.id)
      assert.equal(r.confidence, 'high', `${p.id}: "${w}" alone`)
      assert.deepEqual(r.unmatched, [], `${p.id}: "${w}" alone`)
    }
  }
})

test('status words: an object with a status word is the status icon, or an icon that draws both; never the bare object at high, never the opposite mark first', () => {
  for (const p of packs) {
    const success = new Set(pref(p.id).completed)
    const failure = new Set(pref(p.id).cancelled)
    for (const [q, list] of [['transfer completed', success], ['upload completed', success], ['order cancelled', failure], ['đơn hàng bị hủy', failure], ['payment declined', failure]]) {
      const r = search(q, p.id)
      const first = r.results[0].name
      const marks = first.split('-')
      const shows = list.has(first) || (list === success ? marks.includes('check') : marks.some((t) => ['x', 'cancel', 'close', 'exclamation', 'warning', 'danger', 'alert'].includes(t))) || pref(p.id)[q]?.includes(first)
      assert.ok(shows || r.confidence !== 'high', `${p.id}: "${q}" -> ${first} [${r.confidence}] draws only the object`)
      assert.ok(!(list === success ? marks.some((t) => ['x', 'close', 'cross', 'danger'].includes(t)) : marks.includes('check')), `${p.id}: "${q}" -> ${first} carries the opposite mark`)
    }
  }
  // the order that was cancelled is not the order with a tick, and its crossed bag is in the answer where the pack has one
  assert.notEqual(top('order cancelled', 'bootstrap'), 'bag-check')
  assert.ok(search('order cancelled', 'bootstrap').results.slice(0, 5).some((r) => r.name === 'bag-x'))
  assert.ok(search('đơn hàng bị hủy', 'bootstrap').results.slice(0, 5).some((r) => r.name === 'bag-x'))
})

test('status words: a failure word the status head does not list ("invalid", "wrong", "incorrect", "unsuccessful") next to an object is not silently absorbed either: the best row shows it, or the note status_not_shown says so and the answer is not high', () => {
  let fired = 0
  for (const p of packs) {
    const fail = new Set(pref(p.id).failed)
    for (const o of ['transfer', 'photo', 'message', 'file', 'invoice', 'download']) {
      for (const q of [`${o} invalid`, `wrong ${o}`, `${o} incorrect`, `unsuccessful ${o}`]) {
        const r = search(q, p.id)
        const first = r.results[0]
        const shows = fail.has(first.name) || first.name.split('-').some((t) => ['x', 'warning', 'danger', 'exclamation', 'alert', 'corrupted', 'close'].includes(t))
        const note = r.notes.find((n) => n.code === 'status_not_shown')
        if (note) { fired += 1; assert.notEqual(r.confidence, 'high', `${p.id}: "${q}"`); assert.ok(note.text.includes(`"${first.name}" draws only the thing`), `${p.id}: "${q}"`) }
        assert.ok(shows || r.confidence !== 'high', `${p.id}: "${q}" -> ${first.name} [high] draws only the object`)
      }
    }
  }
  assert.ok(fired >= 50, `${fired} answers carried the note`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 2. ordinary words

const KEYS = {
  'expiry words': ['expire', 'expired', 'expiring', 'expiry', 'expires', 'expiration', 'expiring soon', 'het han', 'sap het han'],
  countdown: ['countdown', 'dem nguoc'],
  fee: ['fee', 'phí'],
  cellular: ['cellular', 'cellular signal', 'signal bars', 'cell signal', 'cuong do song'],
  recruiting: ['candidate', 'ung vien', 'recruit', 'recruiting', 'hiring', 'tuyen dung'],
  'ui vocabulary': ['rename', 'doi ten', 'reset', 'dat lai', 'unmute', 'preview', 'xem truoc', 'connect', 'ket noi', 'disconnect', 'ngat ket noi', 'install', 'uninstall', 'merge', 'assign', 'draft', 'ban nhap', 'required', 'abuse', 'confirmation', 'verification', 'passed', 'shipment', 'balance', 'so du', 'trip', 'continue', 'tiep tuc', 'buffering', 'timeline', 'airplane', 'submit', 'online', 'explain', 'explanation', 'giai thich'],
}
// the packs that really have nothing for a key, with the reason (an empty list is only for these)
const REALLY_EMPTY = {
  heroicons: { 'cellular signal': 'no cellular bars (signal is radio waves)', 'cell signal': 'same', 'signal bars': 'same', cellular: 'same', 'cuong do song': 'same', 'mobile signal': 'same', merge: 'no merge glyph', required: 'no asterisk', trip: 'no aeroplane or suitcase', airplane: 'no aeroplane (paper-airplane is the send glyph)' },
}

test('ordinary words: the words that were unknown are intent keys with icons in every pack (an empty list only where the pack really has nothing)', () => {
  for (const [group, keys] of Object.entries(KEYS)) {
    for (const key of keys) {
      assert.ok(Object.hasOwn(synonyms, key), `${group}: no intent key "${key}"`)
      for (const p of packs) {
        const list = pref(p.id)[key]
        assert.ok(Array.isArray(list), `${p.id}: "${key}" has no list`)
        if (!list.length) assert.ok(REALLY_EMPTY[p.id]?.[key], `${p.id}: "${key}" is empty without a reason`)
      }
    }
  }
  // (a pack with no icon for a word says so: the word is then reported as a missing concept, which is the honest answer)
  for (const p of packs) for (const w of ['expire', 'expired', 'expiring', 'expiry', 'countdown', 'fee', 'cellular', 'candidate', 'recruit', 'completed']) if (pref(p.id)[w].length) assert.deepEqual(search(w, p.id).unmatched, [], `${p.id}: "${w}" is unmatched`)
  assert.equal(top('cellular', 'bootstrap'), 'reception-4')
  assert.equal(top('signal strength', 'bootstrap'), 'reception-4')
})

// ------------------------------------------------------------------------------------------------------------------------------ 3. save

const SAVE_HEADS = ['save', 'lưu', 'lưu lại', 'save for later', 'lưu tin', 'lưu bài viết', 'save post']
const twinOrSame = (p, name) => (p.looks?.filled?.twin ? lib.fillTwinOf(p, name) ?? name : name)

test('save: the see-also note fires on every query whose head is save / lưu, in every pack', () => {
  for (const p of packs) {
    for (const q of SAVE_HEADS) assert.ok(search(q, p.id).notes.some((n) => n.code === 'see_also'), `${p.id}: "${q}" has no see_also`)
    // not a save: archive, a saved thing that is not the subject
    for (const q of ['lưu trữ', 'backup success', 'delete photo']) assert.ok(!search(q, p.id).notes.some((n) => n.code === 'see_also'), `${p.id}: "${q}"`)
  }
})

test('save: "save for later" and its Vietnamese forms lead with the plain bookmark (the action), never the saved-state check', () => {
  for (const p of packs) {
    const want = pref(p.id)['luu dau trang'].find((n) => p.byName.has(n))
    for (const q of ['save for later', 'lưu để xem sau', 'lưu xem sau', 'save to read later']) {
      const r = search(q, p.id)
      assert.equal(r.results[0].name, want, `${p.id}: "${q}" -> ${r.results[0].name}`)
      assert.notEqual(r.results[0].name, 'bookmark-check', `${p.id}: "${q}"`)
    }
  }
})

test('save: under a saved / selected state the first row is the pack\'s filled bookmark (the -fill twin, or the bookmark in the filled style), never the filled disk', () => {
  for (const p of packs) {
    const base = pref(p.id)['luu dau trang'].find((n) => p.byName.has(n))
    const want = twinOrSame(p, base)
    const queries = ['đã lưu', 'saved']
    if (p.looks?.filled) queries.push('lưu tin đã chọn', 'save selected')
    for (const q of queries) {
      const r = search(q, p.id)
      assert.equal(r.results[0].name, want, `${p.id}: "${q}" -> ${r.results[0].name}`)
      assert.ok(!/floppy|diskette|^save|device-floppy/.test(r.results[0].name), `${p.id}: "${q}"`)
    }
  }
  // a saved thing that is only described ("saved cards", "a saved address") is not the saved state of the control
  for (const p of packs) assert.notEqual(top('delete button on each row of the saved cards list', p.id), twinOrSame(p, pref(p.id)['luu dau trang'].find((n) => p.byName.has(n))), p.id)
})

// ------------------------------------------------------------------------------------------------------------------------------ 4. names that look right and mean something else

test('paper planes: a plane query never answers a paper plane (the send glyph) at medium or high without its note, in any pack', () => {
  const paper = []
  for (const p of packs) for (const [name, info] of Object.entries(misleading[p.id] ?? {})) if (/paper plane/.test(info.draws)) paper.push(`${p.id}/${name}`)
  assert.ok(paper.includes('heroicons/paper-airplane') && paper.includes('solar/plane'), paper.join(', '))
  for (const p of packs) {
    for (const q of ['airplane', 'plane', 'flight', 'máy bay', 'chuyến bay', 'vé máy bay']) {
      const r = search(q, p.id)
      const first = r.results[0]
      if (first && paper.includes(`${p.id}/${first.name}`)) {
        assert.ok(first.note, `${p.id}: "${q}" -> ${first.name} has no note`)
        assert.ok(!CONFIDENT.has(r.confidence) || q === 'vé máy bay', `${p.id}: "${q}" -> ${first.name} at ${r.confidence}`)
      }
      // the paper plane never ranks above an airplane the pack has
      const at = (n) => r.results.findIndex((x) => x.name === n)
      for (const pp of paper.filter((x) => x.startsWith(`${p.id}/`)).map((x) => x.split('/')[1])) for (const use of misleading[p.id][pp].use) if (at(use) >= 0 && at(pp) >= 0) assert.ok(at(use) < at(pp), `${p.id}: "${q}": ${pp} above ${use}`)
    }
  }
  // the send glyph is still the answer to "send"
  assert.equal(top('send', 'heroicons'), 'paper-airplane')
  assert.equal(search('send', 'heroicons').results[0].note, undefined)
  assert.equal(top('send', 'solar'), 'plane')
  assert.equal(top('airplane', 'solar'), 'airplane')
  assert.match(search('airplane', 'heroicons').results[0].note, /paper plane/)
  assert.equal(search('airplane', 'heroicons').confidence, 'low')
})

test('brand names that are also words: a pack with no logo of the name answers with a note and never high (the brand list is the packs\' own)', () => {
  const generic = readJson(...SK, 'brand-words.json').generic
  const words = wellKnownBrands(packs.map((p) => ({ icons: p.icons })), generic)
  assert.ok(words.length >= 30 && words.includes('apple') && words.includes('github'), `${words.length} brand words`)
  assert.ok(!words.includes('line') && !words.includes('signal'), 'the generic words are left out')
  let flagged = 0
  for (const p of packs) {
    const logos = new Set(p.icons.filter((i) => isBrand(p, i)).flatMap((i) => { const ts = i.name.split('-').filter((t, k) => t !== 'logo' && !(k === 0 && t === 'brand' && i.name.split('-').length > 1)); return [ts.join('-'), ts.join('')] }))
    for (const w of words) {
      if (logos.has(w)) continue
      const r = search(w, p.id)
      const first = r.results[0]
      if (!first || !CONFIDENT.has(r.confidence)) continue
      if (isBrand(p, p.byName.get(first.name))) continue
      flagged += 1
      assert.equal(r.confidence, 'medium', `${p.id}: "${w}" -> ${first.name} [${r.confidence}]`)
      assert.ok(r.notes.some((n) => n.code === 'brand_lookalike' && n.text.includes(`has no ${w} logo`)), `${p.id}: "${w}" has no brand_lookalike note`)
    }
  }
  assert.ok(flagged >= 2, `${flagged} queries answered by an icon that is not the logo`)
  // the report's case: the fruit
  for (const id of ['solar', 'lucide']) {
    const r = search('apple', id)
    assert.equal(r.results[0].name, 'apple')
    assert.notEqual(r.confidence, 'high')
    assert.ok(r.notes.some((n) => n.code === 'brand_lookalike'))
  }
  // a pack that has the logo answers the logo, with the trademark line, and no look-alike note
  for (const p of packs.filter((x) => x.byName.has('apple-logo') || x.byName.has('brand-apple'))) assert.ok(!search('apple logo', p.id).notes.some((n) => n.code === 'brand_lookalike'), p.id)
})

test('hr: a horizontal rule or human resources (ambiguous, both readings shown, never high); `hr` is not a misleading name; "line" answers the dividers first', () => {
  assert.equal(misleading.bootstrap.hr, undefined)
  assert.ok(misleading.bootstrap.vr, 'vr stays')
  for (const p of packs) {
    const r = search('hr', p.id)
    assert.notEqual(r.confidence, 'high', p.id)
    assert.ok(r.notes.some((n) => n.code === 'ambiguous' && /horizontal rule/.test(n.text) && /human resources/.test(n.text)), `${p.id}: no ambiguity note`)
    const names = r.results.slice(0, 5).map((x) => x.name)
    for (const key of ['horizontal rule', 'human resources']) assert.ok(pref(p.id)[key].some((n) => names.includes(n)), `${p.id}: "hr" drops the reading "${key}" (${names.join(',')})`)
    assert.ok(!r.results.some((x) => x.note && /human resources/.test(x.note)), p.id)
  }
  const b = search('hr', 'bootstrap')
  assert.equal(b.results[0].name, 'hr')
  assert.equal(b.results.find((x) => x.name === 'hr').note, undefined)
  assert.ok(b.results.slice(0, 4).some((x) => x.name === 'person-badge'))
  // "line": the dividers first; the LINE logo keeps its own note
  const line = search('line', 'bootstrap')
  assert.equal(line.results[0].name, 'hr')
  assert.match(line.results.find((x) => x.name === 'line').note, /LINE messenger/)
  assert.equal(line.results.find((x) => x.name === 'hr').note, undefined)
  for (const p of packs.filter((x) => x.id !== 'bootstrap')) assert.ok(pref(p.id).line.length > 0 && search('line', p.id).results[0].name === pref(p.id).line[0], p.id)
})

test('brand names typed with a space: every brand icon whose name has several parts is found first by its parts typed apart, with the trademark line', () => {
  // a multi-part brand name that is also an ordinary phrase of the tables is the phrase (reasoned): none today
  const PHRASE = { phosphor: {}, tabler: {}, bootstrap: {} }
  let checked = 0
  const wrong = []
  for (const p of packs) {
    const groups = new Map()
    for (const i of p.icons) {
      if (!isBrand(p, i) || p.brandGlyphs.includes(i.name)) continue
      const ts = i.name.split('-')
      const key = ts.filter((t, k) => t !== 'logo' && !(k === 0 && t === 'brand' && ts.length > 1 && i.categories.includes('brands')))
      if (key.length < 2) continue
      const k = key.join('-')
      if (!groups.has(k) || i.name.length < groups.get(k).length) groups.set(k, i.name)
    }
    for (const [k, name] of groups) {
      if (p.byName.has(k) || p.byName.has(k.replace(/-/g, '')) || PHRASE[p.id]?.[k]) continue
      checked += 1
      const r = search(k.replace(/-/g, ' '), p.id)
      if (r.results[0]?.name !== name) { wrong.push(`${p.id}: "${k.replace(/-/g, ' ')}" -> ${r.results[0]?.name}, wanted ${name}`); continue }
      if (!r.notes.some((n) => n.code === 'brand' && /trademark/.test(n.text))) wrong.push(`${p.id}: "${k.replace(/-/g, ' ')}": no trademark line`)
    }
  }
  assert.ok(checked >= 50, `${checked} multi-part brand names checked`)
  assert.deepEqual(wrong, [])
  assert.equal(top('open ai', 'phosphor'), 'open-ai-logo')
})

// ------------------------------------------------------------------------------------------------------------------------------ 5. calibration

test('calibration: a modifier word that adds no meaning (strength, level, indicator, chỉ báo ...) is set aside and reported, never unmatched, and does not lower the answer', () => {
  for (const p of packs) {
    for (const base of ['wifi', 'battery', 'volume', 'bluetooth']) {
      const bare = search(base, p.id)
      if (!CONFIDENT.has(bare.confidence)) continue
      for (const mod of ['strength', 'level', 'indicator', 'chỉ báo']) {
        const r = search(`${base} ${mod}`, p.id)
        assert.deepEqual(r.unmatched, [], `${p.id}: "${base} ${mod}"`)
        assert.ok(CONFIDENT.has(r.confidence), `${p.id}: "${base} ${mod}" is ${r.confidence}`)
        assert.ok(r.ignored.includes(mod) || mod === 'chỉ báo' || r.ignored.length > 0, `${p.id}: "${base} ${mod}" reports nothing as ignored`)
      }
    }
  }
  for (const id of ['bootstrap', 'tabler', 'phosphor']) assert.ok(CONFIDENT.has(search('signal strength', id).confidence), id)
  assert.deepEqual(search('signal strength', 'bootstrap').ignored, ['strength'])
})

test('calibration: a muted thing is not low because of the negation (the pack\'s own crossed-out pick answers it)', () => {
  for (const p of packs) {
    const r = search('muted audio', p.id)
    assert.deepEqual(r.unmatched, [], p.id)
    assert.ok(CONFIDENT.has(r.confidence), `${p.id}: "muted audio" -> ${r.results[0]?.name} [${r.confidence}]`)
  }
})

test('calibration: a compound of two things whose two best rows are each the icon of one word is never high ("vé máy bay": a ticket, an airplane)', () => {
  let flagged = 0
  for (const p of packs) {
    const r = search('vé máy bay', p.id)
    const note = r.notes.find((n) => n.code === 'compound_split')
    if (note) { flagged += 1; assert.equal(r.confidence, 'medium', p.id) }
    // a pack with an icon that draws both is not flagged
    if (r.results[0].name.includes('ticket') && r.results[0].name.includes('plane')) assert.ok(!note, p.id)
  }
  assert.ok(flagged >= 4, `${flagged} packs flagged`)
  assert.equal(search('vé máy bay', 'phosphor').confidence, 'medium')
  // a control or a status beside an object is not a compound of two things
  for (const p of packs) for (const q of ['upload photo', 'payment success', 'tải lên ảnh']) assert.ok(!search(q, p.id).notes.some((n) => n.code === 'compound_split'), `${p.id}: ${q}`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 6. corrections

test('corrections: a real word is never respelled into another (the words measured as misreads, and every name word of every pack)', () => {
  for (const p of packs) {
    for (const w of ['followers', 'friendly', 'reaction', 'indicate', 'interest', 'explanation', 'saying', 'teethers', 'massage', 'google', 'linkedin', 'twitch', 'reactions', 'indicators']) {
      assert.deepEqual(search(w, p.id).corrected, [], `${p.id}: "${w}" was read as another word`)
    }
    // sentences that carried the misreads
    for (const q of ['toast saying the cloud backup completed successfully', 'friendly reaction to followers', 'indicate the interest explanation']) assert.deepEqual(search(q, p.id).corrected, [], `${p.id}: ${q}`)
  }
  // a typo is still repaired, and reported
  for (const p of packs) {
    const r = search('notificaton', p.id)
    assert.deepEqual(r.corrected, [{ typed: 'notificaton', readAs: 'notification' }], p.id)
  }
  assert.equal(top('downlaod', 'solar'), 'download')
  assert.equal(top('calender', 'solar'), 'calendar')
  // generated: every word some pack names an icon with (six letters or more) is a word: searched alone, in any pack, it is never "read as" another
  const words = new Set()
  for (const p of packs) for (const i of p.icons) for (const t of i.name.split('-')) if (/^[a-z]{6,}$/.test(t)) words.add(t)
  assert.ok(words.size > 1000, `${words.size} words`)
  const bad = []
  for (const p of packs) {
    const one = [p]
    for (const w of words) {
      const c = lib.parseQuery(w, one).corrected
      if (c.length) bad.push(`${p.id}: ${w} -> ${c[0].readAs}`)
    }
  }
  assert.deepEqual(bad.slice(0, 20), [], `${bad.length} corrections of a name word`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 7. SKILL.md

test('SKILL.md: the retry rule is three searches, one category listing, then an honest "no icon"; a note naming the usual icon is the tool\'s advice; it stays short', () => {
  const md = fs.readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8')
  assert.match(md, /try another word for the same thing/)
  assert.match(md, /[Uu]p to \*\*three searches for one request\*\*/)
  assert.match(md, /`list --category <c>`\) ?[^.]*\*\*once\*\*/)
  assert.match(md, /answer that the pack has no such icon/)
  assert.match(md, /Giving up early is worse than one more search/)
  assert.doesNotMatch(md, /One retry, never a third search/)
  assert.match(md, /A note that names "the usual icon" is the tool's own advice: follow it even when the confidence label is `low`/)
  for (const code of ['status_not_shown', 'compound_split', 'brand_lookalike']) assert.ok(md.includes(`\`${code}\``), code)
  // no design-taste rule was added (circle versus plain forms)
  assert.doesNotMatch(md, /prefer the circled|circle versus|plain form/i)
  assert.ok(md.split('\n').length < 200)
})
