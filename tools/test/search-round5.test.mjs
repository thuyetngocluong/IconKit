// Round 5 properties of the search engine, for EVERY configured pack (expectations come from each pack's own data; nothing names a pack except in the explicit, reasoned lists).
// Every rule the interrupted Round 4 and Round 5 added has a generated property test here (or in search-round4.test.mjs: brand names typed apart) that fails when the rule is removed:
//   1. inflected forms: the false-friend stems of inflection.json never answer their noun icon above low; every other -ed / -ing form is answered as before the rule (a fixture recorded from the earlier skill);
//   2. one-letter Vietnamese syllables: "ô" before a fully matched phrase is set aside, any other lone letter is an unknown word; the lưu- compounds are not "save"; the ô- / ổ- compounds are keys;
//   3. "active" / "enabled" / "activated";
//   4. generic brand words (medium, threads, steam ...) and their singular / size forms;
//   5. status words: the backstop that stops a bare object at high (run against data with the status keys removed), the soft "sent" cap, returned / refunded / not yet;
//   6. saved state, fill as paint, a selected state in a pack with no filled form;
//   7. a lone function word that is also a Vietnamese key ("the" / "thẻ");
//   8. the documented note codes are the codes of the engine.
// The engine under test is the generated skill, or the copy named by ICONKIT_SKILL_DIR (the mutation runs change a copy of the engine and run this file against it).
// Run with: node --test tools/test/search-round5.test.mjs

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../lib/pack.mjs'
import { tempDirForProcess } from './helpers/tmp.mjs'

const config = loadConfig()
const SKILL_DIR = process.env.ICONKIT_SKILL_DIR ?? path.join(ROOT, 'skills', config.skillName)
const load = async (dir) => import(pathToFileURL(path.join(dir, 'scripts', 'icons.mjs')).href)
const lib = await load(SKILL_DIR)
const packs = lib.loadPacks()
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'))
const SK = ['tools', 'emit', 'skill']
const synonyms = readJson(...SK, 'synonyms.json')
const pref = (id) => readJson(...SK, 'preferred', `${id}.json`)
const search = (q, pack, extra = {}) => lib.searchWithConfidence(q, { packs, pack, limit: 8, ...extra })
const hasNote = (r, code) => r.notes.some((n) => n.code === code)
const CONFIDENT = new Set(['high', 'medium'])
const isLogo = (p, name) => p.brandGlyphs.includes(name) || name.split('-').includes('logo') || p.byName.get(name)?.categories.includes('brands')
const tokensOf = (name) => name.split('-')
const nameTokens = new Set(packs.flatMap((p) => p.icons.flatMap((i) => tokensOf(i.name))))

// ------------------------------------------------------------------------------------------------------------------------------ 1. inflected forms

const FALSE_FRIENDS = Object.entries(readJson(...SK, 'inflection.json')).filter(([k]) => !k.startsWith('_')).map(([k]) => k)
/** the regular -ing / -ed forms of a stem (a doubled final consonant only for a short consonant-vowel-consonant stem: "ship" -> shipped) */
function formsOf(stem) {
  const base = stem.endsWith('e') && !stem.endsWith('ee') ? stem.slice(0, -1) : stem
  const out = [`${base}ing`, stem.endsWith('e') ? `${stem}d` : `${stem}ed`]
  if (stem.length <= 5 && /[^aeiou][aeiou][^aeiouwxy]$/.test(stem)) out.push(`${stem}${stem.slice(-1)}ing`, `${stem}${stem.slice(-1)}ed`)
  return out
}

test('inflected forms: every false-friend stem is a word of some icon name, has a reason, and is no intent key itself', () => {
  const file = readJson(...SK, 'inflection.json')
  assert.ok(FALSE_FRIENDS.length >= 40, `${FALSE_FRIENDS.length} stems`)
  for (const stem of FALSE_FRIENDS) {
    assert.ok(nameTokens.has(stem), `"${stem}" is no word of any icon name`)
    assert.ok(typeof file[stem] === 'string' && file[stem].length > 10, `"${stem}" needs its reason`)
  }
  // the first stems of the review (book, ship, train, watch, fire) and the sports and vehicles
  for (const stem of ['book', 'ship', 'train', 'watch', 'fire', 'box', 'bowl', 'park', 'board', 'land', 'date', 'drive']) assert.ok(FALSE_FRIENDS.includes(stem), stem)
})

test('inflected forms: the -ing / -ed form of a false-friend stem never answers the stem\'s noun icon at medium or high (every pack), unless an intent key spells the form', () => {
  let cells = 0
  let read = 0
  const failures = []
  for (const p of packs) {
    for (const stem of FALSE_FRIENDS) {
      for (const form of formsOf(stem)) {
        // (a form with its own key, "booking", "shipped", "training", is answered by the key; a form that is itself a word of some icon name, "boxing", "parking", is that word)
        if (Object.hasOwn(synonyms, form) || nameTokens.has(form)) continue
        const r = search(form, p.id)
        cells += 1
        const top = r.results[0]
        if (hasNote(r, 'inflected_read')) {
          read += 1
          if (r.confidence !== 'low' && r.confidence !== 'none') failures.push(`${p.id} "${form}": inflected_read at ${r.confidence}`)
        }
        if (top && CONFIDENT.has(r.confidence) && tokensOf(top.name).includes(stem)) failures.push(`${p.id} "${form}" -> ${top.name} [${r.confidence}]: the stem's icon`)
      }
    }
  }
  assert.ok(cells > 400 && read > 100, `${cells} cells, ${read} read through the stem`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells} cells`)
})

test('inflected forms: the forms that have an intent key answer the key (booking, booked, shipped, shipping, training, watched, delivered, delivering, out for delivery, returned, refunded)', () => {
  for (const key of ['booking', 'booked', 'shipped', 'shipping', 'training', 'watched', 'delivered', 'delivering', 'out for delivery', 'returned', 'refunded']) {
    assert.ok(Object.hasOwn(synonyms, key), `no intent key "${key}"`)
    for (const p of packs) {
      const list = pref(p.id)[key]
      assert.ok(Array.isArray(list) && list.length > 0, `${p.id}: "${key}" lists no icon`)
      const r = search(key, p.id)
      assert.equal(r.results[0]?.name, list[0], `${p.id}: "${key}"`)
      assert.equal(r.confidence, 'high', `${p.id}: "${key}"`)
      assert.ok(!hasNote(r, 'inflected_read'), `${p.id}: "${key}" is no stripped form`)
    }
  }
})

test('inflected forms (control): the -ed / -ing forms of the words of the icon names that are no false friends are answered exactly as before the rule (the fixture was recorded from the skill before the interrupted round)', () => {
  const fixture = readJson('tools', 'test', 'fixtures', 'inflection-control.json')
  const listed = new Set(FALSE_FRIENDS)
  const listedForms = new Set(FALSE_FRIENDS.flatMap(formsOf)) // ("moving" is the form of the listed "move", whatever the file extension "mov" makes of it)
  const diffs = []
  for (const p of packs) {
    let stems = 0
    for (const [stem, forms] of Object.entries(fixture[p.id])) {
      if (listed.has(stem) || stem.length < 4) continue // (a three-letter stem is mostly an abbreviation or a file extension: "the" + "ing" is "thing")
      let counted = false
      for (const [form, [name, confidence]] of Object.entries(forms)) {
        // (a form that has an intent key now was answered by the key: it is data, not inflection)
        if (Object.hasOwn(synonyms, form) || listedForms.has(form)) continue
        counted = true
        const r = search(form, p.id)
        if ((r.results[0]?.name ?? null) !== name || r.confidence !== confidence) diffs.push(`${p.id} "${form}": ${name} [${confidence}] -> ${r.results[0]?.name ?? null} [${r.confidence}]`)
      }
      if (counted) stems += 1
    }
    assert.ok(stems >= 150, `${p.id}: ${stems} stems`)
  }
  assert.deepEqual(diffs.slice(0, 20), [], `${diffs.length} forms answer differently than before`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 2. Vietnamese syllables

const packWords = (p) => new Set(p.icons.flatMap((i) => tokensOf(i.name)))
const FULL_PHRASES = ['tìm kiếm', 'cài đặt', 'thông báo', 'giỏ hàng', 'đăng nhập', 'đăng xuất', 'trang chủ', 'tin nhắn', 'ảnh đại diện', 'lịch sử']

test('syllables: "ô" before a fully matched phrase is set aside and reported in `ignored`; the answer is the phrase\'s answer', () => {
  let cells = 0
  for (const p of packs) {
    for (const phrase of FULL_PHRASES) {
      const plain = search(phrase, p.id)
      if (plain.confidence !== 'high' || plain.unmatched.length) continue
      const r = search(`ô ${phrase}`, p.id)
      assert.equal(r.confidence, 'high', `${p.id}: "ô ${phrase}"`)
      assert.deepEqual(r.unmatched, [], `${p.id}: "ô ${phrase}"`)
      // (a pack may have "ô tìm kiếm" as a phrase of its own, an input-search icon: then "ô" is no modifier there)
      if (!r.ignored.includes('ô')) continue
      cells += 1
      assert.equal(r.results[0].name, plain.results[0].name, `${p.id}: "ô ${phrase}"`)
    }
  }
  assert.ok(cells >= 40, `${cells} cells`)
})

test('syllables: any other lone letter typed with diacritics is an unknown word of the request (unmatched, never high), in front of a fully matched phrase too', () => {
  let cells = 0
  for (const p of packs) {
    for (const phrase of FULL_PHRASES) {
      const plain = search(phrase, p.id)
      if (plain.confidence !== 'high' || plain.unmatched.length) continue
      for (const letter of ['ý', 'ỏ', 'ẫ', 'ị', 'ẽ', 'ũ']) {
        const r = search(`${letter} ${phrase}`, p.id)
        cells += 1
        // (a lone letter is never dropped silently: it is reported as unmatched, or read as the word its plain letter is in this pack (the "o" of `square-letter-o`); either way the answer is not the phrase's own)
        assert.ok(!r.ignored.includes(letter), `${p.id}: "${letter} ${phrase}" ignored`)
        const same = r.confidence === plain.confidence && r.results[0].name === plain.results[0].name && !r.unmatched.length
        assert.ok(!same, `${p.id}: "${letter} ${phrase}" is answered as if the letter were not there [${r.confidence}]`)
      }
    }
  }
  assert.ok(cells >= 60, `${cells} cells`)
})

test('syllables: the lưu- compounds that are not "save" are not the save icons, and the ô- / ổ- compounds are keys with the pack\'s own icons', () => {
  for (const p of packs) {
    const save = new Set([...(pref(p.id).luu ?? []), ...(pref(p.id).save ?? [])])
    for (const q of ['lưu ý', 'lưu lượng', 'lưu thông', 'lưu niệm', 'lưu hành', 'lưu học']) {
      const r = search(q, p.id)
      const first = r.results[0]?.name
      if (['lưu hành', 'lưu học'].includes(q)) assert.ok(!first || r.confidence === 'low' || r.confidence === 'none' || !save.has(first), `${p.id}: "${q}" -> ${first} [${r.confidence}]`)
      else assert.ok(!save.has(first), `${p.id}: "${q}" -> ${first}`)
      if (['lưu ý', 'lưu lượng', 'lưu thông', 'lưu niệm'].includes(q)) assert.equal(r.confidence, 'high', `${p.id}: "${q}"`)
    }
  }
  // typed with their diacritics, each compound is its key's first icon where the pack lists one
  const compounds = { 'ổ khóa': 'o khoa', 'ô vuông': 'o vuong', 'ổ cắm': 'o cam', 'ô dù': 'o du', 'ô nhập': 'o nhap', 'ô nhập liệu': 'o nhap lieu' }
  let checked = 0
  for (const p of packs) {
    for (const [typed, key] of Object.entries(compounds)) {
      const list = pref(p.id)[key]
      assert.ok(Array.isArray(list), `${p.id}: no list for "${key}"`)
      if (!list.length) continue
      const r = search(typed, p.id)
      assert.equal(r.results[0]?.name, list[0], `${p.id}: "${typed}"`)
      assert.equal(r.confidence, 'high', `${p.id}: "${typed}"`)
      checked += 1
    }
  }
  assert.ok(checked >= 28, `${checked} compounds checked`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 3. active / enabled / activated

const NOUNS = ['users', 'filter', 'tab', 'chat', 'cart', 'calendar', 'folder', 'camera']

test('active: in front of a noun it is a listed modifier (the noun\'s answer, reported in `ignored`); alone it is never both ignored and unknown', () => {
  for (const p of packs) {
    for (const n of NOUNS) {
      const plain = search(n, p.id)
      const r = search(`active ${n}`, p.id)
      assert.equal(r.results[0]?.name, plain.results[0]?.name, `${p.id}: "active ${n}"`)
      assert.equal(r.confidence, plain.confidence, `${p.id}: "active ${n}"`)
      assert.deepEqual(r.ignored, ['active'], `${p.id}: "active ${n}"`)
      assert.equal(r.lookRead, undefined, `${p.id}: "active ${n}" is no look word`)
    }
    // ("active" beside a word this set does not know, before or after it: read as an ordinary word, never ignored while something is unmatched)
    for (const q of ['active', 'enabled', 'activated', 'user active', 'account active', 'active qzxv', 'qzxv active', 'active button', 'button active']) {
      const r = search(q, p.id)
      for (const w of r.ignored) assert.ok(!r.unmatched.includes(w), `${p.id}: "${q}": "${w}" is both ignored and unmatched`)
      if (/qzxv/.test(q)) assert.ok(r.unmatched.includes('qzxv') && !r.ignored.includes('active'), `${p.id}: "${q}": ${JSON.stringify({ unmatched: r.unmatched, ignored: r.ignored })}`)
      // (the contract of SKILL.md: an unknown word is never in `ignored`)
      if (!q.includes(' ')) assert.deepEqual(r.ignored, [], `${p.id}: "${q}"`)
    }
  }
})

test('enabled / activated: alone "enabled" answers the pack\'s toggle icons; after an object it is a status word of the success family: the answer shows a toggle or a check, or is not high', () => {
  const marks = new Set(['check', 'toggle', 'checks', 'tick', 'on'])
  for (const p of packs) {
    const toggles = pref(p.id).enabled
    assert.ok(Array.isArray(toggles) && Array.isArray(pref(p.id).activated), `${p.id}: the keys`)
    if (toggles.length) {
      const r = search('enabled', p.id)
      assert.equal(r.results[0].name, toggles[0], `${p.id}: "enabled"`)
      assert.equal(r.confidence, 'high', `${p.id}: "enabled"`)
    }
    for (const object of ['account', 'user', 'email', 'profile', 'notification', 'camera']) {
      for (const word of ['activated', 'enabled']) {
        const q = `${object} ${word}`
        const r = search(q, p.id)
        const first = r.results[0]?.name
        if (!first || r.confidence !== 'high') continue
        const shows = tokensOf(first).some((t) => marks.has(t)) || (pref(p.id)[word] ?? []).includes(first) || (pref(p.id)[q] ?? []).includes(first)
        assert.ok(shows, `${p.id}: "${q}" -> ${first} [high] shows only the object`)
      }
    }
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 4. generic brand words

const GENERIC = Object.keys(readJson(...SK, 'brand-words.json').generic)

test('generic brand words: bare, the ordinary icons lead and the logo follows (never high, note brand_word); with a brand marker the logo leads at normal confidence; with a size word the ordinary reading leads', () => {
  let capped = 0
  let marked = 0
  for (const p of packs) {
    for (const w of GENERIC) {
      const bare = search(w, p.id)
      const first = bare.results[0]
      if (hasNote(bare, 'brand_word')) {
        // the pack's logo would have led the bare word: the ordinary reading's icons lead, the logo follows, and the answer is not high
        capped += 1
        assert.notEqual(bare.confidence, 'high', `${p.id}: "${w}" -> ${first.name}`)
        assert.ok(!isLogo(p, first.name), `${p.id}: "${w}": the logo ${first.name} leads the bare word`)
        assert.ok(bare.results.slice(0, 4).some((r) => isLogo(p, r.name)), `${p.id}: "${w}": the logo is not listed`)
      } else if (first && isLogo(p, first.name)) {
        // (a logo that leads a bare generic word without the note is the pack's own exact name for it)
        assert.ok(p.byName.get(w) === p.byName.get(first.name), `${p.id}: "${w}" -> ${first.name} without the note`)
      }
      // a brand marker in the request: the pack's logo leads at normal confidence
      const logo = p.icons.find((i) => isLogo(p, i.name) && (i.name === `${w}-logo` || i.name === `brand-${w}` || i.name === w))
      if (logo && !p.byName.has(w + '-')) {
        for (const q of [`${w} logo`, `${w} icon`, `logo ${w}`]) {
          if (q.endsWith('icon') && p.byName.has(w)) continue // (an `icon` request for a word that is a plain icon of the pack is that icon)
          const r = search(q, p.id)
          marked += 1
          assert.equal(r.results[0].name, logo.name, `${p.id}: "${q}"`)
          assert.equal(r.confidence, 'high', `${p.id}: "${q}" is answered with normal confidence`)
          assert.ok(!hasNote(r, 'brand_word'), `${p.id}: "${q}"`)
        }
      }
    }
    // the size forms: the ordinary reading, never the logo
    for (const q of ['medium size', 'size medium']) {
      const r = search(q, p.id)
      assert.ok(!r.results[0] || !isLogo(p, r.results[0].name), `${p.id}: "${q}" -> ${r.results[0]?.name}`)
    }
  }
  assert.ok(capped >= 6 && marked >= 12, `${capped} capped, ${marked} marked cells`)
  assert.ok(GENERIC.includes('thread') && GENERIC.includes('threads') && GENERIC.includes('matrix'))
})

// ------------------------------------------------------------------------------------------------------------------------------ 5. status words

/** the words of every status family of the engine (STATUS_FAMILIES) */
function statusWords() {
  const src = fs.readFileSync(path.join(ROOT, ...SK, 'icons.mjs.tpl'), 'utf8')
  const body = src.match(/const STATUS_FAMILIES = \[([\s\S]*?)\n\]\n/)[1]
  const fams = []
  for (const m of body.matchAll(/\{ id: '([a-z]+)', key: '([^']+)', words: \[([^\]]*)\]/g)) fams.push({ id: m[1], key: m[2], words: [...m[3].matchAll(/'([^']+)'/g)].map((x) => x[1]) })
  return fams
}
const OBJECTS = ['transfer', 'photo', 'message', 'file', 'invoice', 'order', 'payment', 'account', 'upload', 'download', 'booking', 'profile']
const STATUS_MARKS = new Set(['check', 'checks', 'x', 'close', 'cancel', 'off', 'slash', 'warning', 'exclamation', 'alert', 'error', 'danger', 'cross', 'minus', 'plus', 'clock', 'hourglass', 'pending', 'refund', 'return', 'undo', 'toggle', 'tick', 'verified', 'badge', 'ban', 'forbidden', 'denied', 'rejected', 'fail', 'failed'])

/** a copy of the skill whose preferred lists lack every key that is a status word or a status family's key: the status rules have no list of their own to lean on */
function statusStripped() {
  const dir = tempDirForProcess('iconkit-round5-')
  fs.cpSync(SKILL_DIR, dir, { recursive: true })
  const file = path.join(dir, 'scripts', 'icons.mjs')
  const drop = new Set(statusWords().flatMap((f) => [f.key, ...f.words]))
  const text = fs.readFileSync(file, 'utf8')
  let removed = 0
  const out = text.split('\n').filter((line) => {
    const m = line.match(/^ {4}"([^"]+)": \[.*\],?$/)
    if (m && drop.has(m[1])) { removed += 1; return false }
    return true
  }).join('\n')
  assert.ok(removed > 100, `${removed} preferred lines removed`)
  fs.writeFileSync(file, out)
  return dir
}

test('status words: with the status keys\' lists removed (the rule itself, not the data) a status word next to an object whose row is no pick for the status stops at medium with the note status_not_shown, naming the row', async () => {
  const stripped = await load(statusStripped())
  const sp = stripped.loadPacks()
  const words = statusWords().flatMap((f) => f.words).filter((w) => /^[a-z]+$/.test(w))
  let cells = 0
  let fired = 0
  const failures = []
  for (const p of sp) {
    for (const o of OBJECTS) {
      for (const w of words) {
        const q = `${o} ${w}`
        const r = stripped.searchWithConfidence(q, { packs: sp, pack: p.id, limit: 8 })
        const first = r.results[0]
        if (!first) continue
        cells += 1
        const note = r.notes.find((n) => n.code === 'status_not_shown')
        if (!note) continue
        fired += 1
        if (r.confidence !== 'medium') failures.push(`${p.id} "${q}": the note with ${r.confidence}`)
        if (!note.text.includes(`"${first.name}" draws only the thing`)) failures.push(`${p.id} "${q}": the note does not name ${first.name}`)
      }
    }
  }
  // (the same cells with the rule switched off are 22 answers at high; the data of the real skill lists the status icons, so there the rule rarely has to act)
  assert.ok(cells > 3000 && fired >= 15, `${cells} cells, ${fired} answers carried the note`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures`)
})

test('status words: an icon that carries the opposite mark leaves the top three of a cancel or success query (every pack)', () => {
  const SUCCESS = new Set(['check', 'checks', 'checkmark', 'tick', 'verified'])
  const FAILURE = new Set(['x', 'close', 'warning', 'exclamation', 'alert', 'error', 'danger', 'corrupted', 'cross', 'fail', 'failed'])
  let cells = 0
  for (const p of packs) {
    for (const [queries, opposite] of [[['đã hủy', 'cancelled', 'canceled', 'bị hủy', 'cancel order', 'order cancelled', 'payment declined', 'đơn hàng bị hủy'], SUCCESS], [['completed', 'approved', 'thành công', 'hoàn thành', 'order completed', 'payment success'], FAILURE]]) {
      for (const q of queries) {
        const r = search(q, p.id)
        const named = new Set(q.split(/\s+/))
        for (const row of r.results.slice(0, 3)) {
          cells += 1
          const marks = tokensOf(row.name).filter((x) => opposite.has(x) && !named.has(x))
          assert.deepEqual(marks, [], `${p.id}: "${q}" has ${row.name} (${marks}) in the top three`)
        }
      }
    }
  }
  assert.ok(cells > 200, `${cells} rows`)
})

test('status words: returned / refunded / "đã trả hàng" / "hoàn tiền" and "not yet" + a status ("chưa thanh toán", "unpaid") are status words: the top row shows the status, or the answer is not high', () => {
  const returned = ['order returned', 'đơn hàng đã trả hàng', 'payment refunded', 'order refunded', 'hoàn tiền đơn hàng']
  const notYet = ['chưa thanh toán', 'unpaid', 'unpaid order', 'order unpaid', 'đơn hàng chưa thanh toán', 'invoice not paid']
  for (const p of packs) {
    const shown = new Set([...(pref(p.id).returned ?? []), ...(pref(p.id).refunded ?? []), ...(pref(p.id).unpaid ?? []), ...(pref(p.id)['chua thanh toan'] ?? []), ...(pref(p.id)['not yet'] ?? [])])
    for (const q of [...returned, ...notYet]) {
      const r = search(q, p.id)
      const first = r.results[0]?.name
      if (r.confidence !== 'high') continue
      const marks = tokensOf(first)
      assert.ok(shown.has(first) || marks.some((t) => STATUS_MARKS.has(t)), `${p.id}: "${q}" -> ${first} [high] draws no status`)
      assert.ok(!(marks.includes('check') && !q.includes('đã')), `${p.id}: "${q}" -> ${first} carries a success mark`)
    }
    // the plain card / bag never answers the bare "unpaid" / "returned" at high
    for (const q of ['chưa thanh toán', 'unpaid', 'order returned']) {
      const r = search(q, p.id)
      if (r.confidence === 'high') assert.ok(!['credit-card', 'card', 'bag', 'bag-check', 'receipt'].includes(r.results[0].name), `${p.id}: "${q}"`)
    }
  }
  for (const w of ['returned', 'refunded', 'da tra hang', 'hoan tien', 'unpaid', 'not yet', 'chua thanh toan']) assert.ok(statusWords().some((f) => f.words.includes(w)), `"${w}" is in no status family`)
})

test('status words: the status head of an object + status word ("order returned", "payment refunded", "invoice unpaid", "account enabled") is one of the pack\'s own picks for that status', () => {
  const cells = [['order returned', 'returned'], ['payment refunded', 'refunded'], ['order refunded', 'refunded'], ['invoice unpaid', 'unpaid'], ['order unpaid', 'unpaid'], ['order not paid', 'not paid'], ['account enabled', 'enabled'], ['user activated', 'activated'], ['đơn hàng đã trả hàng', 'da tra hang']]
  let checked = 0
  for (const p of packs) {
    for (const [q, key] of cells) {
      const list = pref(p.id)[key]
      assert.ok(Array.isArray(list), `${p.id}: no list for "${key}"`)
      if (!list.length) continue
      const r = search(q, p.id)
      assert.ok(list.includes(r.results[0].name), `${p.id}: "${q}" -> ${r.results[0].name}, not one of ${list}`)
      assert.notEqual(r.confidence, 'low', `${p.id}: "${q}"`)
      checked += 1
    }
  }
  assert.ok(checked >= 40, `${checked} cells`)
})

test('status words: "sent" is a soft status (a message and a form are both sent): an object with it is never high, and never lowered to low by a misleading note', () => {
  for (const p of packs) {
    for (const q of ['message sent', 'email sent', 'application sent', 'form sent', 'invitation sent', 'sent']) {
      const r = search(q, p.id)
      if (!r.results.length) continue
      assert.notEqual(r.confidence, 'high', `${p.id}: "${q}" -> ${r.results[0].name}`)
      assert.ok(!r.results.slice(0, 2).some((x) => x.note && /not an aeroplane/.test(x.note)) || r.confidence === 'low', `${p.id}: "${q}"`)
    }
    // the send glyph answers the send queries at medium where the pack has one; no note on it
    for (const q of ['message sent', 'sent', 'gửi']) {
      const first = search(q, p.id).results[0]
      const list = pref(p.id)[q === 'gửi' ? 'gui' : q === 'sent' ? 'sent' : 'message sent'] ?? pref(p.id).sent ?? []
      if (first && list.includes(first.name)) assert.equal(first.note, undefined, `${p.id}: "${q}" -> ${first.name} carries a note`)
    }
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 6. looks: saved state, fill as paint, a pack with no filled form

const withFilled = packs.filter((p) => p.looks?.filled)
const withoutFilled = packs.filter((p) => !p.looks?.filled)

test('saved state: "saved", "đã lưu" and "da luu" answer the pack\'s bookmark in its filled form (twin icon, or the style named in the note) with a note that does not contradict itself', () => {
  assert.ok(withFilled.length >= 5 && withoutFilled.length >= 1)
  for (const p of withFilled) {
    const bookmark = pref(p.id)['luu dau trang'][0]
    for (const q of ['saved', 'đã lưu', 'da luu']) {
      const r = search(q, p.id)
      const want = p.looks.filled.twin ? (p.byName.has(`${bookmark}-fill`) ? `${bookmark}-fill` : bookmark) : bookmark
      assert.equal(r.results[0].name, want, `${p.id}: "${q}"`)
      assert.ok(CONFIDENT.has(r.confidence), `${p.id}: "${q}" [${r.confidence}]`)
      const note = r.notes.find((n) => n.code === 'look_read')
      assert.ok(note, `${p.id}: "${q}" has no look_read note`)
      assert.ok(!/not as a search word \(searched/.test(note.text), `${p.id}: "${q}" note contradicts itself: ${note.text.slice(0, 120)}`)
      assert.ok(r.lookRead?.byPack?.[p.id], `${p.id}: "${q}"`)
    }
    assert.equal(search('saved', p.id).confidence, 'high', `${p.id}: "saved"`)
  }
  for (const p of withoutFilled) {
    const bookmark = pref(p.id)['luu dau trang'][0]
    for (const q of ['saved', 'đã lưu']) {
      const r = search(q, p.id)
      assert.equal(r.results[0].name, bookmark, `${p.id}: "${q}"`)
      const note = r.notes.find((n) => n.code === 'no_filled_form')
      assert.ok(note, `${p.id}: "${q}" has no no_filled_form note`)
      assert.ok(!/is not searched|not as a search word/.test(note.text), `${p.id}: "${q}" note contradicts itself`)
    }
  }
})

test('fill as paint: "fill", "fill color", "color fill", "background fill" and "fill tool" are the paint bucket (note paint_read), "heart fill" is still the filled look', () => {
  for (const p of packs) {
    const bucket = pref(p.id)['paint bucket']
    assert.ok(Array.isArray(bucket) && bucket.length, `${p.id}: no paint bucket`)
    for (const q of ['fill', 'fill color', 'color fill', 'background fill', 'fill tool', 'fill colour', 'paint fill']) {
      const r = search(q, p.id)
      assert.equal(r.results[0].name, bucket[0], `${p.id}: "${q}"`)
      assert.equal(r.confidence, 'high', `${p.id}: "${q}"`)
      assert.ok(hasNote(r, 'paint_read'), `${p.id}: "${q}"`)
      assert.equal(r.lookRead, undefined, `${p.id}: "${q}"`)
    }
    // (a thing and a look word stay the look: "heart fill")
    const r = search('heart fill', p.id)
    assert.ok(!hasNote(r, 'paint_read'), `${p.id}: "heart fill"`)
    // (the heart is an icon named for it, or the pack's FIRST pick for "love": Material Symbols draws it as `favorite`)
    assert.ok(r.results[0].name.includes('heart') || (pref(p.id).love ?? [])[0] === r.results[0].name, `${p.id}: "heart fill" -> ${r.results[0].name}`)
  }
})

test('selected state in a pack with no filled form: the plain icon answers with the note no_filled_form, never a check-mark variant', () => {
  assert.ok(withoutFilled.length >= 1)
  let cells = 0
  for (const p of withoutFilled) {
    for (const thing of ['star', 'heart', 'bookmark', 'folder', 'bell', 'user', 'home']) {
      const plain = search(thing, p.id)
      if (!plain.results.length || plain.confidence !== 'high') continue
      for (const q of [`${thing} selected`, `selected ${thing}`]) {
        const r = search(q, p.id)
        cells += 1
        assert.equal(r.results[0].name, plain.results[0].name, `${p.id}: "${q}"`)
        assert.ok(!tokensOf(r.results[0].name).includes('check'), `${p.id}: "${q}" -> ${r.results[0].name}`)
        assert.ok(hasNote(r, 'no_filled_form'), `${p.id}: "${q}"`)
        assert.equal(r.confidence, 'high', `${p.id}: "${q}"`)
      }
    }
  }
  assert.ok(cells >= 8, `${cells} cells`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 7. a lone function word that is also a Vietnamese key

const ENGLISH_FUNCTION = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'on', 'at', 'by', 'or', 'and', 'it', 'as', 'is', 'be', 'if', 'so', 'we', 'me', 'my', 'no', 'do', 'up', 'he', 'us', 'for', 'with', 'this', 'that', 'from'])

test('function words: a key written with diacritics that the English function word spells without them ("thẻ" / "the", "ẩn" / "an") is never high for the bare word (every pack)', () => {
  const uiWords = new Set(readJson('tools', 'test', 'fixtures', 'ui-vocabulary.json').flatMap((e) => (typeof e === 'string' ? [e] : Object.values(e).flat().filter((x) => typeof x === 'string'))))
  const colliding = Object.keys(synonyms).filter((k) => !k.startsWith('_') && !k.includes(' ') && lib.normalize(k) !== k && (ENGLISH_FUNCTION.has(lib.normalize(k)) || uiWords.has(lib.normalize(k))))
  const asFunction = colliding.filter((k) => ENGLISH_FUNCTION.has(lib.normalize(k)))
  assert.ok(asFunction.includes('thẻ'), `colliding keys: ${colliding}`)
  for (const k of asFunction) {
    for (const p of packs) {
      const r = search(lib.normalize(k), p.id)
      assert.notEqual(r.confidence, 'high', `${p.id}: "${lib.normalize(k)}" is answered at high through "${k}"`)
      if (r.results.length) assert.ok(hasNote(r, 'accent_ambiguous'), `${p.id}: "${lib.normalize(k)}"`)
    }
  }
  // typed with its diacritics the key is the word, as ever; in a phrase the function word stays a function word
  for (const p of packs) {
    assert.equal(search('thẻ', p.id).confidence, 'high', `${p.id}: "thẻ"`)
    assert.equal(search('the user', p.id).results[0]?.name, search('user', p.id).results[0]?.name, `${p.id}: "the user"`)
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 7b. neighbours of the rules above

test('see-also words: only "save" reads a past form as the saved (filled) state; "posted" (a see-also word of another meaning) is no look', () => {
  for (const p of packs) {
    for (const q of ['posted', 'saved', 'đã lưu']) {
      const r = search(q, p.id)
      const read = hasNote(r, 'look_read') || hasNote(r, 'no_filled_form')
      assert.equal(read, q !== 'posted', `${p.id}: "${q}" notes ${r.notes.map((n) => n.code)}`)
    }
  }
})

test('inflections: a base that only a key written with diacritics reaches is no base ("thing" is not "the" + "ing", so not the card)', () => {
  for (const p of packs) {
    const card = new Set(pref(p.id)['thẻ'])
    for (const q of ['thing', 'things', 'thinging']) {
      const r = search(q, p.id)
      assert.ok(!(r.results[0] && card.has(r.results[0].name) && CONFIDENT.has(r.confidence)), `${p.id}: "${q}" -> ${r.results[0]?.name} [${r.confidence}]`)
    }
  }
})

test('misleading names: the icon\'s own name keeps its note (the note is information, not a demotion), also when the name is the pack\'s pick for an `asks` phrase; the `asks` phrases carry no note', () => {
  const table = readJson(...SK, 'misleading.json')
  let entries = 0
  for (const p of packs) {
    for (const [name, info] of Object.entries(table[p.id] ?? {})) {
      if (!info.asks) continue
      entries += 1
      for (const q of [name, name.replace(/-/g, ' '), name.toUpperCase().replace(/-/g, '_')]) {
        const r = search(q, p.id)
        const row = r.results.find((x) => x.name === name)
        assert.ok(row?.note, `${p.id}: "${q}" -> the named icon has no note`)
        if (!info.use.length) assert.equal(r.results[0].name, name, `${p.id}: "${q}"`)
      }
      for (const q of info.asks) {
        const row = search(q, p.id).results.find((x) => x.name === name)
        if (row) assert.equal(row.note, undefined, `${p.id}: "${q}" is a request for what ${name} draws: no note`)
      }
    }
  }
  assert.ok(entries >= 2, `${entries} entries with asks`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 8. the documented note codes

test('SKILL.md and --help: the note-code lists are the list of the codes the engine emits (a code added to the engine without being documented fails here)', () => {
  const engine = fs.readFileSync(path.join(ROOT, ...SK, 'icons.mjs.tpl'), 'utf8')
  // every `code: '...'` of the engine is a note code, except the one error code of the top-level handler
  const emitted = new Set([...engine.matchAll(/\bcode: '([a-z_]+)'/g)].map((m) => m[1]).filter((c) => c !== 'internal'))
  assert.ok(emitted.size >= 19, `${emitted.size} codes found in the engine`)
  const listed = (text, re, where) => {
    const m = text.match(re)
    assert.ok(m, `${where}: no note-code list`)
    return new Set([...m[1].matchAll(/`?([a-z]+_[a-z_]+|ambiguous|brand|corrected)`?/g)].map((x) => x[1]))
  }
  const tpl = fs.readFileSync(path.join(ROOT, ...SK, 'SKILL.md.tpl'), 'utf8')
  const lists = [
    ['SKILL.md --json', listed(tpl, /the note codes are ([^;]*);/, 'SKILL.md')],
    ['--help shapes', listed(engine, /\(the note codes are: ([^)]*)\)/, '--help')],
  ]
  for (const [where, documented] of lists) {
    for (const c of emitted) assert.ok(documented.has(c), `${where}: the note code "${c}" is emitted by the engine and not documented`)
    for (const c of documented) assert.ok(emitted.has(c), `${where}: names "${c}", which the engine never emits`)
  }
})
