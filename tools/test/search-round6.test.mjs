// Round 6 properties of the search engine, for EVERY configured pack (expectations come from each pack's own data; nothing names a pack except in the explicit, reasoned lists).
//   1. switch icons: the on-state keys never lead with a drawing of the off state and the off-state keys never lead with the on state (fixtures/switch-states.json: each pack's switch icons and the state their DRAWING shows);
//   2. "medium size" / "size medium" is no signal bars and no menu icon;
//   3. a negator in front of a status word ("chưa duyệt", "not verified", "unverified") is the not-yet family: never the status's own check mark; "unread" / "chưa đọc" / "chưa kết nối" are keys;
//   4. "active": set aside only when the rest is matched (never both ignored and unmatched); after an object it is a status: the plain object is never the answer at high (the note state_not_drawn says the icon does not draw it); before a noun it is a modifier;
//   5. the false-friend list lowers only the noun sense (the right forms of a verb keep their answer);
//   6. the intent keys of the round (selection, check box, in stock, returns, snowflake, user name, ...) and the typed words of `unmatched`;
//   7. the singular of a generic brand word with a marker ("thread logo") is the plural-named logo;
//   8. SKILL.md and --help document every field of a result row and of the answer.
// The engine under test is the generated skill, or the copy named by ICONKIT_SKILL_DIR (the mutation runs change a copy of the engine and run this file against it).
// Run with: node --test tools/test/search-round6.test.mjs

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../lib/pack.mjs'

const config = loadConfig()
const SKILL_DIR = process.env.ICONKIT_SKILL_DIR ?? path.join(ROOT, 'skills', config.skillName)
const lib = await import(pathToFileURL(path.join(SKILL_DIR, 'scripts', 'icons.mjs')).href)
const packs = lib.loadPacks()
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'))
const SK = ['tools', 'emit', 'skill']
const synonyms = readJson(...SK, 'synonyms.json')
const pref = (id) => readJson(...SK, 'preferred', `${id}.json`)
const search = (q, pack, extra = {}) => lib.searchWithConfidence(q, { packs, pack, limit: 8, ...extra })
const hasNote = (r, code) => r.notes.some((n) => n.code === code)
const CONFIDENT = new Set(['high', 'medium'])
const tokensOf = (name) => name.split('-')
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
const nameTokens = new Set(packs.flatMap((p) => p.icons.flatMap((i) => tokensOf(i.name))))
const rank = { none: 0, low: 1, medium: 2, high: 3 }

// ------------------------------------------------------------------------------------------------------------------------------ 1. switch icons

const SWITCHES = readJson('tools', 'test', 'fixtures', 'switch-states.json')
const ON_KEYS = ['enabled', 'activated', 'toggle on', 'switch on', 'bật', 'đã bật', 'da bat', 'kích hoạt', 'kich hoat', 'đã kích hoạt', 'da kich hoat']
const OFF_KEYS = ['toggle off']

test('switch icons: the fixture lists every switch / toggle icon of every pack with the state of its drawing, and names only icons the pack has', () => {
  for (const p of packs) {
    const listed = SWITCHES[p.id]
    assert.ok(listed && typeof listed === 'object', `${p.id}: no entry in switch-states.json`)
    for (const [name, state] of Object.entries(listed)) {
      assert.ok(p.byName.has(name), `${p.id}: "${name}" is no icon of the pack`)
      assert.ok(['on', 'off', 'both', 'none'].includes(state), `${p.id}: ${name} -> "${state}"`)
    }
    // (a new toggle-like icon of a pack must be looked at and recorded: the tokens that name a switch; 'none' = the name says toggle but the drawing is no switch)
    const found = p.icons.map((i) => i.name).filter((n) => tokensOf(n).some((t) => t === 'toggle' || t === 'toggles' || t === 'toggle2' || t === 'toggles2') || /(^|-)circuit-switch-/.test(n))
    for (const n of found) assert.ok(n in listed, `${p.id}: the switch icon "${n}" is not in switch-states.json: render it and record whether it draws on or off`)
  }
  assert.ok(Object.values(SWITCHES).filter((l) => Object.keys(l).some((n) => l[n] === 'on') && Object.keys(l).some((n) => l[n] === 'off')).length >= 5, 'five packs have both states')
})

test('switch icons: the on-state keys never lead with the off drawing, the off-state keys never lead with the on drawing (preferred list and answer, every pack); the keys answer a switch where the pack has one', () => {
  const failures = []
  let led = 0
  for (const p of packs) {
    const states = SWITCHES[p.id]
    const has = Object.values(states).includes('on') && Object.values(states).includes('off')
    const p2 = pref(p.id)
    const check = (key, bad, want, strict) => {
      const typed = key
      // ("toggle off" / "switch off" have no key of their own, a phrase key would swallow the "off" of "camera switched off": the answer is checked, there is no list of theirs to read)
      const list = p2[fold(key)] ?? p2[key] ?? []
      // the first icon of the list that is a switch says the state of the key
      const firstSwitch = list.find((n) => n in states)
      if (firstSwitch && states[firstSwitch] === bad) failures.push(`${p.id} key "${key}" lists ${firstSwitch} (${states[firstSwitch]}) first`)
      const r = search(typed, p.id)
      const topName = r.results[0]?.name
      if (topName && states[topName] === bad) failures.push(`${p.id} "${typed}" answers ${topName} (${states[topName]}) [${r.confidence}]`)
      if (strict && has) {
        if (topName && states[topName] === want) led += 1
        else failures.push(`${p.id} "${typed}" answers ${topName} [${r.confidence}], not the ${want} switch`)
      }
    }
    for (const k of ON_KEYS) check(k, 'off', 'on', true)
    for (const k of OFF_KEYS) check(k, 'on', 'off', true)
    // ("switch off" answers `power` in Phosphor: not the on switch, which is all that is asked of it)
    for (const k of ['switch off', 'disabled', 'tắt', 'tat', 'đã tắt']) check(k, 'on', 'off', false)
  }
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures`)
  assert.ok(led >= 5 * (ON_KEYS.length + OFF_KEYS.length), `${led} answers lead with the right switch`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 2. "medium size"

test('"medium size" / "size medium": no pack answers a size request with signal bars or the menu icon at high; Heroicons has no size icon and says so, a pack that has one lists it', () => {
  const wrong = new Set(['signal', 'bars', 'bar', 'reception', 'antenna', 'battery', 'menu', 'list', 'cell'])
  for (const p of packs) {
    for (const q of ['medium size', 'size medium']) {
      const list = pref(p.id)[q]
      assert.ok(Array.isArray(list), `${p.id}: "${q}" has no list`)
      for (const n of list) assert.ok(!tokensOf(n).some((t) => wrong.has(t)), `${p.id}: "${q}" lists ${n}, signal bars / a menu / a battery`)
      const r = search(q, p.id)
      const top = r.results[0]
      if (p.id === 'heroicons') {
        // (no size icon: bars-3 is the hamburger menu)
        assert.deepEqual(list, [], 'Heroicons has no icon for a size')
        assert.ok(!top || !CONFIDENT.has(r.confidence), `heroicons: "${q}" -> ${top?.name} [${r.confidence}]`)
      } else {
        assert.ok(list.length > 0, `${p.id}: "${q}" is empty although the pack has ruler icons`)
        // (the ruler is an icon named for it, or the pack's own first pick for the size: Material Symbols draws the ruler as `straighten`)
        assert.ok(tokensOf(top.name).some((t) => t === 'ruler' || t === 'rulers') || top.name === list[0], `${p.id}: "${q}" -> ${top.name}`)
      }
      if (top && r.confidence === 'high') assert.ok(!tokensOf(top.name).some((t) => wrong.has(t)), `${p.id}: "${q}" -> ${top.name} at high`)
    }
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 3. negated status

/** the words of every status family of the engine (STATUS_FAMILIES) */
function statusFamilies() {
  const src = fs.readFileSync(path.join(ROOT, ...SK, 'icons.mjs.tpl'), 'utf8')
  const body = src.match(/const STATUS_FAMILIES = \[([\s\S]*?)\n\]\n/)[1]
  const fams = []
  for (const m of body.matchAll(/\{ id: '([a-z]+)', key: '([^']+)', words: \[([^\]]*)\]/g)) fams.push({ id: m[1], key: m[2], words: [...m[3].matchAll(/'([^']+)'/g)].map((x) => x[1]) })
  return fams
}
const SUCCESS_MARKS = new Set(['check', 'checks', 'checkmark', 'tick', 'verified'])
const carriesSuccess = (name) => tokensOf(name).some((t) => SUCCESS_MARKS.has(t))

test('negated status: a negator ("chưa", "not", "not yet", the prefix "un") in front of any word of a result family (how a thing ended) is the not-yet family: the top row never carries the success mark at medium or high, the pack\'s pending icon leads, the note says so', () => {
  const all = statusFamilies()
  // (a family that says how a thing ended: success, error, cancelled, expired, sent, shipped, delivered, returned, pending; "not empty", "not loading", "not warning" and "not info" are not a not-yet state of anything: no rule, and no success mark either)
  const RESULT = new Set(['success', 'error', 'cancelled', 'expired', 'sent', 'shipped', 'delivered', 'returned', 'pending'])
  const fams = all.filter((f) => RESULT.has(f.id))
  assert.equal(fams.length, RESULT.size, 'the result families of the engine')
  const engineSrc = fs.readFileSync(path.join(ROOT, ...SK, 'icons.mjs.tpl'), 'utf8')
  for (const f of fams) assert.match(engineSrc.match(new RegExp(`id: '${f.id}'[^\n]*`))[0], /result: true/, `${f.id} is a result family`)
  const words = new Set()
  for (const f of fams) for (const w of f.words) { words.add(w); words.add(w.replace(/^(da|duoc|bi) /, '')) }
  assert.ok(words.size >= 50, `${words.size} words`)
  const failures = []
  let cells = 0
  let marked = 0
  let keyed = 0
  for (const p of packs) {
    const notYet = pref(p.id)['not yet']
    for (const w of words) {
      const queries = [`chưa ${w}`, `not ${w}`, `not yet ${w}`]
      if (/^[a-z]{3,}$/.test(w)) queries.push(`un${w}`)
      for (const q of queries) {
        const r = search(q, p.id)
        cells += 1
        const top = r.results[0]
        if (top && CONFIDENT.has(r.confidence) && carriesSuccess(top.name)) { marked += 1; failures.push(`${p.id} "${q}" -> ${top.name} [${r.confidence}]: the success mark of the negated status`) }
        // (a phrase that is a key of the tables, "not delivered", "chưa giao", "undelivered": the key's own list answers, the rule does not read it)
        const key = fold(q)
        if (Object.hasOwn(synonyms, key) && Array.isArray(pref(p.id)[key])) {
          keyed += 1
          const list = pref(p.id)[key]
          if (list.length && top?.name !== list[0]) failures.push(`${p.id} "${q}" -> ${top?.name}: the key lists ${list[0]} first`)
          continue
        }
        if (!hasNote(r, 'negated_status')) failures.push(`${p.id} "${q}": no negated_status note`)
        if (notYet.length && top && !notYet.includes(top.name)) failures.push(`${p.id} "${q}" -> ${top.name}: not the pack's pending icon (${notYet.join(', ')})`)
        if (r.confidence === 'high') failures.push(`${p.id} "${q}": a composed reading is never high`)
      }
    }
  }
  // the families that do not say how a thing ended (empty, loading, warning, info): no rule, and no success mark leads either
  for (const f of all.filter((x) => !RESULT.has(x.id) && x.id !== 'notyet')) {
    for (const p of packs) {
      for (const w of f.words) {
        for (const q of [`not ${w}`, `chưa ${w}`]) {
          const r = search(q, p.id)
          cells += 1
          if (hasNote(r, 'negated_status')) failures.push(`${p.id} "${q}": ${f.id} is no result family`)
          if (r.results[0] && CONFIDENT.has(r.confidence) && carriesSuccess(r.results[0].name)) failures.push(`${p.id} "${q}" -> ${r.results[0].name}`)
        }
      }
    }
  }
  assert.ok(cells > 1500 && keyed >= 20, `${cells} cells, ${keyed} answered by a key`)
  assert.equal(marked, 0)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells} cells`)
})

test('negated status: next to an object ("order not approved", "payment chưa xác minh") the success mark of the negated status never leads either, the plain object is not high', () => {
  const failures = []
  let cells = 0
  for (const p of packs) {
    for (const obj of ['order', 'payment', 'account', 'photo']) {
      for (const w of ['approved', 'verified', 'completed', 'delivered', 'sent', 'da duyet', 'xac minh', 'hoan thanh', 'da giao']) {
        for (const q of [`${obj} not ${w}`, `chưa ${w} ${obj}`]) {
          const r = search(q, p.id)
          cells += 1
          const top = r.results[0]
          if (top && CONFIDENT.has(r.confidence) && carriesSuccess(top.name)) failures.push(`${p.id} "${q}" -> ${top.name} [${r.confidence}]`)
          if (r.confidence === 'high' && top && top.name === (pref(p.id)[obj] ?? [])[0]) failures.push(`${p.id} "${q}" -> the plain ${obj} at high`)
          // (the icons that carry the success mark of the negated word, `bag-check` for "order not delivered", leave the top three: demoteOppositeStatus)
          const marked = r.results.slice(0, 3).filter((x) => carriesSuccess(x.name))
          if (marked.length) failures.push(`${p.id} "${q}": ${marked.map((x) => x.name)} in the top three`)
        }
      }
    }
  }
  assert.ok(cells > 400, `${cells} cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells} cells`)
})

test('negated status: the keys that are known already ("chưa thanh toán", "unpaid", "not yet") are not rewritten; "unread" / "chưa đọc" answer the unread variant or nothing; "chưa kết nối" / "not connected" never answer the connect icons at high', () => {
  for (const p of packs) {
    const p2 = pref(p.id)
    for (const q of ['chưa thanh toán', 'unpaid', 'not paid', 'not yet']) assert.ok(!hasNote(search(q, p.id), 'negated_status'), `${p.id}: "${q}"`)
    for (const q of ['unread', 'chưa đọc', 'chua doc']) {
      const list = p2[fold(q)]
      const r = search(q, p.id)
      if (list.length) assert.equal(r.results[0].name, list[0], `${p.id}: "${q}"`)
      else assert.ok(!CONFIDENT.has(r.confidence), `${p.id}: "${q}" has no unread icon here: [${r.confidence}]`)
      assert.ok(!CONFIDENT.has(r.confidence) || !['envelope', 'mail', 'bell', 'letter'].includes(r.results[0].name), `${p.id}: "${q}" -> the plain ${r.results[0]?.name}`)
    }
    const connect = new Set([...(p2.connect ?? []), ...(p2['ket noi'] ?? [])])
    for (const q of ['chưa kết nối', 'not connected']) {
      const r = search(q, p.id)
      if (r.results[0] && r.confidence === 'high') assert.ok(!connect.has(r.results[0].name), `${p.id}: "${q}" -> ${r.results[0].name} at high`)
    }
  }
})

// ------------------------------------------------------------------------------------------------------------------------------ 4. active

const UNKNOWN = ['qzxv', 'blorf', 'wxyzkj']

test('active: set aside only when the rest is matched; next to an unknown word, before or after it, it is read as an ordinary word: never both ignored and unmatched, never ignored while something is unmatched', () => {
  let cells = 0
  for (const p of packs) {
    const keys = Object.keys(pref(p.id)).filter((k) => !k.startsWith('_') && !k.includes(' ') && /^[a-z]{4,}$/.test(k))
    const sample = keys.filter((_, i) => i % 25 === 0)
    for (const u of [...UNKNOWN, ...sample]) {
      for (const q of [`active ${u}`, `${u} active`, `active ${u} icon`]) {
        const r = search(q, p.id)
        cells += 1
        for (const w of r.ignored) assert.ok(!r.unmatched.includes(w), `${p.id}: "${q}": "${w}" is both ignored and unmatched`)
        if (r.unmatched.length) assert.ok(!r.ignored.includes('active'), `${p.id}: "${q}": active is set aside beside the unmatched ${r.unmatched}`)
        assert.ok(r.unmatched.filter((w) => w === 'active').length <= 1, `${p.id}: "${q}": active reported twice`)
      }
    }
    for (const u of UNKNOWN) {
      const r = search(`active ${u}`, p.id)
      assert.ok(r.unmatched.includes(u), `${p.id}: "active ${u}"`)
      assert.ok(!CONFIDENT.has(r.confidence), `${p.id}: "active ${u}" is not confident`)
    }
  }
  assert.ok(cells > 500, `${cells} cells`)
})

test('active: "an unknown word is never in ignored" (SKILL.md) holds for every unmatched / ignored pair of the generated active queries and the ô queries', () => {
  for (const p of packs) {
    for (const q of ['active button', 'button active', 'ô qzxv', 'ô vuông', 'active ô', 'ô active users', 'active qzxv users', 'users active qzxv']) {
      const r = search(q, p.id)
      for (const w of r.ignored) assert.ok(!r.unmatched.includes(w), `${p.id}: "${q}" ${JSON.stringify({ ignored: r.ignored, unmatched: r.unmatched })}`)
    }
  }
})

const OBJECTS = ['account', 'user', 'subscription', 'member', 'profile', 'customer', 'device', 'session', 'license', 'plan', 'camera', 'server', 'notification', 'email', 'wifi', 'bluetooth', 'bell', 'shield', 'lock', 'cart', 'order', 'team', 'project', 'channel']

test('active after an object ("account active", "user active", "subscription active", "member active") is a status: the plain object is never the answer at high; the answer shows a check or an on icon, or is not high and says state_not_drawn ("active X" keeps the noun\'s answer and confidence)', () => {
  let cells = 0
  let shown = 0
  const failures = []
  for (const p of packs) {
    const activated = pref(p.id).activated ?? []
    for (const o of OBJECTS) {
      for (const q of [`${o} active`, `${o} is active`]) {
        const r = search(q, p.id)
        const top = r.results[0]
        if (!top || r.unmatched.length) continue
        cells += 1
        const shows = tokensOf(top.name).some((t) => SUCCESS_MARKS.has(t) || t === 'on') || activated.includes(top.name)
        if (shows) { shown += 1; continue }
        if (r.confidence === 'high') failures.push(`${p.id} "${q}" -> ${top.name} [high]: only the object`)
        else if (CONFIDENT.has(r.confidence) && !hasNote(r, 'state_not_drawn')) failures.push(`${p.id} "${q}" -> ${top.name} [${r.confidence}] without state_not_drawn`)
      }
    }
    // before a noun it stays a listed modifier, the answer is the noun's, with the same confidence as the noun alone
    for (const o of ['users', 'filter', 'tab', 'members']) {
      const plain = search(o, p.id)
      const r = search(`active ${o}`, p.id)
      assert.equal(r.results[0]?.name, plain.results[0]?.name, `${p.id}: "active ${o}"`)
      assert.equal(r.confidence, plain.confidence, `${p.id}: "active ${o}"`)
      assert.ok(!hasNote(r, 'status_not_shown'), `${p.id}: "active ${o}"`)
    }
    // "star active" is still the plain star (a look word is not read: the existing looks test), but no longer at high
    const star = search('star', p.id)
    const sa = search('star active', p.id)
    assert.equal(sa.results[0]?.name, star.results[0]?.name, `${p.id}: "star active"`)
    assert.ok(sa.confidence !== 'high' || carriesSuccess(sa.results[0].name), `${p.id}: "star active" [${sa.confidence}]`)
    // "bookmark active": medium, the bookmark first, the note names the pack's filled form (round 7 note state_not_drawn)
    const bk = search('bookmark active', p.id)
    assert.equal(bk.confidence, 'medium', `${p.id}: "bookmark active"`)
    assert.equal(bk.results[0]?.name, search('bookmark', p.id).results[0]?.name, `${p.id}: "bookmark active"`)
    assert.ok(hasNote(bk, 'state_not_drawn'), `${p.id}: "bookmark active"`)
  }
  assert.ok(cells > 200, `${cells} cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells} cells`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 5. false-friend stems

const FALSE_FRIENDS = Object.keys(readJson(...SK, 'inflection.json')).filter((k) => !k.startsWith('_'))

test('inflected forms (control of the listed stems): the right forms of a verb keep their answer (move, register, pan and mirror are not false friends); a listed stem lowers a cell only when the icon is the stem\'s noun sense, every other cell answers exactly as before the list', () => {
  for (const stem of ['move', 'register', 'pan', 'mirror']) assert.ok(!FALSE_FRIENDS.includes(stem), `"${stem}" is a verb whose icon is the right answer: no false friend`)
  // 1. the reviewed right forms
  const right = readJson('tools', 'test', 'fixtures', 'inflection-right-forms.json')
  let n = 0
  for (const [form, byPack] of Object.entries(right)) {
    if (form.startsWith('_')) continue
    for (const [pack, accept] of Object.entries(byPack)) {
      const r = search(form, pack)
      n += 1
      assert.ok(accept.includes(r.results[0]?.name), `${pack}: "${form}" -> ${r.results[0]?.name}`)
      assert.equal(r.confidence, 'high', `${pack}: "${form}"`)
      assert.ok(!hasNote(r, 'inflected_read'), `${pack}: "${form}" is lowered as a false friend`)
    }
  }
  assert.ok(n >= 9, `${n} right forms`)
  // 2. every form of every listed stem, recorded from the skill before the list existed: a cell that changed is the noun sense of the stem
  const fixture = readJson('tools', 'test', 'fixtures', 'inflection-control.json')
  let unchanged = 0
  let lowered = 0
  const failures = []
  for (const p of packs) {
    for (const stem of FALSE_FRIENDS) {
      for (const [form, [name, conf]] of Object.entries(fixture[p.id]?.[stem] ?? {})) {
        if (Object.hasOwn(synonyms, form)) continue
        const r = search(form, p.id)
        if ((r.results[0]?.name ?? null) === name && r.confidence === conf) { unchanged += 1; continue }
        lowered += 1
        // (the row the form was answered with says the stem: its name, its tags, aliases and uses, or the pack's own list for the stem)
        const icon = p.byName.get(name)
        const said = icon ? [...tokensOf(icon.name), ...[...icon.tags, ...icon.aliases, ...icon.useCases].flatMap((x) => String(x).toLowerCase().split(/[^a-z0-9]+/))] : []
        const sense = (pref(p.id)[stem] ?? []).includes(name) || said.some((w) => w === stem || w === `${stem}s` || w === `${stem}es`)
        if (!sense || rank[r.confidence] > rank[conf]) failures.push(`${p.id} "${form}": ${name} [${conf}] -> ${r.results[0]?.name} [${r.confidence}]`)
      }
    }
  }
  assert.ok(unchanged > 150 && lowered > 20, `${unchanged} unchanged, ${lowered} lowered cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 6. the intent keys of the round

const isLogo = (p, name) => p.brandGlyphs.includes(name) || tokensOf(name).includes('logo') || p.byName.get(name)?.categories.includes('brands')

/** typed query -> [the key (accent-stripped), tokens the answer must not lead with at medium or high] */
const NEW_KEYS = [
  ['lựa chọn', 'lua chon', ['fire', 'flame', 'campfire', 'bonfire']],
  ['ô lựa chọn', 'o lua chon', ['fire', 'flame', 'campfire', 'bonfire']],
  ['check box', 'check box', ['package']],
  ['ô đánh dấu', 'o danh dau', ['bookmark', 'bookmarks', 'flag']],
  ['online user', 'online user', ['wifi', 'wi', 'signal']],
  ['user online', 'user online', ['wifi', 'wi', 'signal']],
  ['stocked', 'stocked', ['chart', 'candlestick', 'candle', 'trend', 'trending', 'graph', 'bar', 'line', 'trend']],
  ['in stock', 'in stock', ['chart', 'candlestick', 'candle', 'trending', 'graph', 'printer']],
  ['còn hàng', 'con hang', ['battery', 'truck']],
  ['trả hàng', 'tra hang', ['tea', 'cup', 'coffee', 'hot']],
  ['đổi trả', 'doi tra', ['tea', 'cup', 'coffee', 'hot']],
  ['hàng hoàn trả', 'hang hoan tra', ['tea', 'cup', 'coffee', 'hot']],
  ['snowflake', 'snowflake', []],
  ['ổ khoá', 'o khoa', []],
  ['ổ khoá cửa', 'o khoa cua', []],
  ['user name', 'user name', []],
  ['username', 'username', []],
]

test('intent keys of the round: each is a key of every pack (a list, or an empty list with a reason); a list is answered with its first icon at high, an empty list is never confident; none leads with the icon it used to', () => {
  const reviewed = readJson(...SK, 'empty-reviewed.json')
  for (const [typed, key, bad] of NEW_KEYS) {
    assert.ok(Object.hasOwn(synonyms, key), `no intent key "${key}"`)
    for (const p of packs) {
      const list = pref(p.id)[key]
      assert.ok(Array.isArray(list), `${p.id}: "${key}" has no list`)
      const r = search(typed, p.id)
      const top = r.results[0]
      if (list.length) {
        assert.equal(top?.name, list[0], `${p.id}: "${typed}"`)
        assert.equal(r.confidence, 'high', `${p.id}: "${typed}"`)
      } else {
        assert.ok(!CONFIDENT.has(r.confidence), `${p.id}: "${typed}" has no icon here, got ${top?.name} [${r.confidence}]`)
        // (an empty list that names something the pack has is looked at in empty-reviewed.json; one that does not is plain)
        if (typeof (reviewed[p.id] ?? {})[key] === 'string') assert.ok(reviewed[p.id][key].length > 20, `${p.id}: "${key}" needs its reason`)
      }
      if (top && CONFIDENT.has(r.confidence)) assert.ok(!tokensOf(top.name).some((t) => bad.includes(t)), `${p.id}: "${typed}" -> ${top.name}`)
    }
  }
})

test('intent keys of the round: every Vietnamese key that is an empty list reports the words as typed, with their diacritics ("ô vuông", never "o vuong")', () => {
  let cells = 0
  const failures = []
  for (const p of packs) {
    const p2 = pref(p.id)
    // the typed spellings: the glossary phrases (with diacritics) whose stripped form is an empty key of the pack, and the accented keys themselves
    const empties = new Map()
    for (const [k, l] of Object.entries(p2)) if (!k.startsWith('_') && l.length === 0) empties.set(fold(k), k)
    const typed = new Set([...empties.values()].filter((k) => /[^\x00-\x7f]/.test(k)))
    for (const icon of p.icons) for (const ph of icon.glossary?.vi ?? []) if (empties.has(fold(ph)) && ph !== fold(ph)) typed.add(ph.toLowerCase().normalize('NFC'))
    for (const q of [...typed, 'ô vuông', 'máy bay', 'đã bật', 'kích hoạt', 'chưa đọc']) {
      const r = search(q, p.id)
      cells += 1
      const as = q.normalize('NFC').toLowerCase()
      for (const w of r.unmatched) if (!as.includes(w.normalize('NFC').toLowerCase())) failures.push(`${p.id} "${q}": unmatched "${w}" is not the typed text`)
    }
  }
  assert.ok(cells >= 30, `${cells} cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${cells} cells`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 7. the singular of a generic brand word

test('generic brand words: the singular with a brand marker ("thread logo", "logo thread", "thread icon") finds the plural-named logo at normal confidence, in every pack that has it', () => {
  const generic = Object.keys(readJson(...SK, 'brand-words.json').generic)
  let cells = 0
  for (const p of packs) {
    for (const w of generic.filter((g) => g.endsWith('s') && generic.includes(g.slice(0, -1)))) {
      const logo = p.icons.find((i) => isLogo(p, i.name) && (i.name === `${w}-logo` || i.name === `brand-${w}` || i.name === w))
      if (!logo) continue
      const one = w.slice(0, -1)
      for (const q of [`${one} logo`, `logo ${one}`, `${one} brand logo`]) {
        const r = search(q, p.id)
        cells += 1
        assert.equal(r.results[0]?.name, logo.name, `${p.id}: "${q}"`)
        assert.equal(r.confidence, 'high', `${p.id}: "${q}"`)
      }
    }
  }
  assert.ok(cells >= 6, `${cells} cells`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 7b. one-word Vietnamese keys that are English words

test('"bat" class: a one-word key written with diacritics whose plain spelling is an icon-name token ("bật" / bat, "cặp" / cap, "phí" / phi, "thẻ" / the) typed plain is never high unless the pack has that English word\'s own icon or key; typed with its diacritics it keeps its answer; the set is the one generated into the skill', () => {
  const stripped = (k) => fold(k)
  const computed = [...new Set(Object.keys(synonyms).filter((k) => !k.includes(' ') && stripped(k) !== k && nameTokens.has(stripped(k))).map(stripped))].sort()
  assert.ok(computed.length >= 4 && computed.length <= 60, `${computed.length} words: ${computed}`)
  assert.ok(computed.includes('bat'))
  const src = fs.readFileSync(path.join(SKILL_DIR, 'scripts', 'icons.mjs'), 'utf8')
  const generated = JSON.parse(src.match(/^const ACCENT_ENGLISH = new Set\((\[.*\])\)$/m)[1])
  assert.deepEqual(generated, computed, 'the engine data is the computed set')
  const failures = []
  let capped = 0
  let own = 0
  for (const p of packs) {
    for (const w of computed) {
      const r = search(w, p.id)
      // (the pack's own icon of the English word, or an intent key of it: the existing behaviour stays)
      if (p.byName.has(w) || Object.hasOwn(synonyms, w)) { own += 1; continue }
      capped += 1
      if (r.confidence === 'high') failures.push(`${p.id} "${w}" -> ${r.results[0]?.name} at high`)
      if (r.results.length && !hasNote(r, 'accent_ambiguous')) failures.push(`${p.id} "${w}": no accent_ambiguous note`)
    }
  }
  assert.ok(capped >= 15 && own >= 3, `${capped} capped, ${own} own cells`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures`)
  // typed with diacritics: the Vietnamese word, no note
  for (const p of packs) for (const k of Object.keys(synonyms).filter((x) => !x.includes(' ') && fold(x) !== x && computed.includes(fold(x)))) {
    const list = pref(p.id)[k]
    if (!list?.length) continue
    const r = search(k, p.id)
    assert.ok(!hasNote(r, 'accent_ambiguous'), `${p.id} "${k}"`)
    assert.equal(r.results[0]?.name, list[0], `${p.id} "${k}"`)
  }
  // the guarantees of the older words: they are not in the set and stay as they are
  for (const w of ['xoa', 'luu', 'tim kiem', 'cai dat']) assert.ok(!computed.includes(w), w)
  for (const p of packs) for (const q of ['xoa', 'luu', 'tim kiem', 'cai dat']) assert.ok(!hasNote(search(q, p.id), 'accent_ambiguous'), `${p.id} "${q}"`)
})

// ------------------------------------------------------------------------------------------------------------------------------ 8. the documented row fields

test('SKILL.md and --help: every field of a result row and of the answer that the CLI prints is documented (a field added to the engine without being documented fails here)', () => {
  const run = (...args) => {
    const r = spawnSync(process.execPath, [path.join(SKILL_DIR, 'scripts', 'icons.mjs'), ...args, '--json'], { encoding: 'utf8' })
    return JSON.parse(r.stdout)
  }
  const outs = [
    run('search', 'heart', '--pack', 'bootstrap'),
    run('search', 'heart filled', '--pack', 'bootstrap'),
    run('search', 'arrow-up filled', '--pack', 'bootstrap'),
    run('search', 'star', '--pack', 'bootstrap', '--platform', 'web'),
    run('search', 'map', '--pack', 'tabler', '--style', 'filled', '--platform', 'web'),
    run('search', 'heart', '--style', 'fill'),
    run('search', 'delete', '--pack', 'lucide'),
    run('search', 'active qzxv', '--pack', 'lucide'),
    run('search', 'chưa duyệt', '--pack', 'lucide'),
    run('search', 'star selected', '--pack', 'bootstrap'),
    run('search', 'an icon for the settings page of the mobile application', '--pack', 'lucide'),
  ]
  const rowFields = new Set(outs.flatMap((o) => (o.results ?? []).flatMap((r) => Object.keys(r))))
  const topFields = new Set(outs.flatMap((o) => Object.keys(o)))
  for (const f of ['styles', 'filledTwin', 'outlineTwin', 'noTwin', 'hasStyle', 'usage', 'note']) assert.ok(rowFields.has(f), `the probe never produced the row field "${f}"`)
  for (const f of ['style', 'leftOut', 'note', 'styleGap', 'lookRead', 'notes']) assert.ok(topFields.has(f), `the probe never produced the answer field "${f}"`)
  const tpl = fs.readFileSync(path.join(ROOT, ...SK, 'SKILL.md.tpl'), 'utf8')
  const engine = fs.readFileSync(path.join(ROOT, ...SK, 'icons.mjs.tpl'), 'utf8')
  const md = tpl.split('\n').find((l) => l.includes('Successful output: `search` gives'))
  const help = engine.split('\n').find((l) => /^\s+search\s+\{query, count/.test(l))
  assert.ok(md && help, 'the documented lines exist')
  const fields = (s) => new Set([...s.matchAll(/\b([A-Za-z]+)\??[,:}]/g)].map((m) => m[1]))
  const mdRow = md.match(/results:\[\{([^}]*)\}\]/)[1]
  const helpRow = help.match(/results:\[\{([^}]*)\}\]/)[1]
  for (const [where, line, row] of [['SKILL.md', md, mdRow], ['--help', help, helpRow]]) {
    const documentedRow = fields(`${row},`)
    for (const f of rowFields) assert.ok(documentedRow.has(f), `${where}: the row field "${f}" is printed by the CLI and not in the row list`)
    for (const f of topFields) assert.ok(new RegExp(`\\b${f}\\b`).test(line), `${where}: the answer field "${f}" is printed by the CLI and not documented`)
    for (const f of documentedRow) assert.ok(rowFields.has(f) || ['name', 'pack'].includes(f) || f === 'usage' || f === 'note', `${where}: the row field "${f}" is documented and never printed`)
  }
})
