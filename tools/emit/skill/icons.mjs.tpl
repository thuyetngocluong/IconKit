#!/usr/bin/env node
// __HEADER__
//
// Offline icon finder for the "__SKILL_NAME__" skill. Zero dependencies, Node >= 18,
// reads only ../catalog/*.json. Run `node icons.mjs --help`.
//
// Exit codes: 0 ok (search exits 0 whenever it ran: the confidence fields carry the signal), 1 not found / verify failed, 2 usage error.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// ---------------------------------------------------------------- generated
const CONFIG = __CONFIG_JSON__
// How to depend on each pack/style: the registry/git form of a channel once it is published (CONFIG.published), the route from a clone until then.
const INSTALL = __INSTALL_JSON__
// Pack-level names of the single-style packs (modules, artifacts, packages), from tools/lib/naming.mjs packNames().
const PACK_NAMES = __PACK_NAMES_JSON__
// Bilingual (EN + diacritic-stripped VI) intent table, the same for every pack: key (a normalised phrase) -> expansion terms.
// CONTEXT lists the keys that only name a context ("navigation bar") and never pick an icon.
// PREFERRED is the per-pack half: pack id -> intent key -> the icon names of that pack a designer would pick, most conventional first
// (an empty list: the pack has no icon for that intent; its terms still apply).
const SYNONYMS = __SYNONYMS_JSON__
const CONTEXT = new Set(__CONTEXT_JSON__)
const PREFERRED = __PREFERRED_JSON__
// The accented spelling(s) of each Vietnamese plain key (tools/emit/skill/vi-spellings.json): key -> ["trà"]. A word typed with diacritics reaches a plain key only through one of them.
const SPELLINGS = __SPELLINGS_JSON__
// Icons whose name is a common UI intent but whose drawing means something else (tools/emit/skill/misleading.json): pack id -> icon name -> {draws, use: [icons of the common meaning]}.
const MISLEADING = __MISLEADING_JSON__
// Near-twin icons (tools/emit/skill/differs.json): pack id -> icon name -> {from: [the twins], note: how it differs}. Whichever twin a search lists, its row carries the note; `get` and `info` print it.
const DIFFERS = __DIFFERS_JSON__
// Words with several meanings (tools/emit/skill/ambiguous.json): word -> {words, senses: [{say, key, cues}]}. The bare word answers every sense and says so; next to other words it is the sense they name.
const AMBIGUOUS = __AMBIGUOUS_JSON__
// The OTHER meaning of a common word (tools/emit/skill/ambiguous.json, "_seeAlso"): word -> {words, also: [{meaning, say, key, cues}]}. The word keeps its usual answer; the note and a place in the top three name the other one.
const SEE_ALSO = __SEE_ALSO_JSON__
// The brand names that two or more packs ship a logo for and that are also ordinary words (generated from the packs' own brand lists, tools/emit/skill/brand.mjs; the engine names no pack).
const BRAND_WORDS = new Set(__BRAND_WORDS_JSON__)
// The glued key of every brand logo of every pack (generated from the packs' brand lists; the engine names no pack): the names a request can spell apart ("linked in", "you tube") and that the searched pack may not ship.
const BRAND_ANY = new Set(__BRAND_ANY_JSON__)
// The brand names that are also ordinary words (brand-words.json `generic`): a logo that would lead for the bare word is never "high", the ordinary reading's icons are listed too.
const BRAND_GENERIC = new Map(Object.entries(__BRAND_GENERIC_JSON__))
// Words that may follow a brand typed apart without being part of it ("you tube video": the brand and what it is), brand-words.json `companions`.
const BRAND_COMPANION = new Set(__BRAND_COMPANION_JSON__)
// The stems whose -ing / -ed form means something else than the stem's noun icon ("booking" is not a book, "training" is not a train): tools/emit/skill/inflection.json, stem -> why.
const FALSE_FRIEND_STEMS = new Set(Object.keys(__INFLECTION_JSON__))
// One-word Vietnamese keys written with diacritics whose plain spelling is also a name token of an icon ("bat" of "bật", "cap", "phi"): computed at generation from the packs' icon names. Typed plain, in a pack that has no icon or key of that
// English word, such a word reaches only the accented key: the answer is the Vietnamese reading as a guess, never "high" (stopDia, the same treatment as the function words "the", "an").
const ACCENT_ENGLISH = new Set(__ACCENT_ENGLISH_JSON__)

export const PLATFORMS = {
  swiftui: 'SwiftUI (iOS 15+ / macOS 12+)',
  uikit: 'UIKit UIImage',
  appkit: 'AppKit NSImage',
  'android-xml': 'Android layout XML (ImageView)',
  'android-view': 'Android View, Kotlin setImageResource',
  compose: 'Jetpack Compose ImageVector',
  react: 'React component',
  web: 'Plain JS/TS, no framework (toElement / toSvg)',
  sprite: 'HTML + SVG sprite (<use>)',
}

// ------------------------------------------------------------------- naming
// Ported from tools/lib/naming.mjs; tools/test/skill.test.mjs asserts that both
// agree for every icon and style.
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
// A name that starts with a digit (Bootstrap Icons: 0-circle, 123) gets one underscore in an identifier: `_0Circle`. snake and flat, files, paths and sprite ids never do.
export const digitSafe = (id) => (/^[0-9]/.test(id) ? `_${id}` : id)
export const camel = (name) => {
  const [first, ...rest] = name.split('-')
  return digitSafe(first + rest.map(cap).join(''))
}
export const pascal = (name) => digitSafe(name.split('-').map(cap).join(''))
export const snake = (name) => name.split('-').join('_')
export const flat = (name) => name.split('-').join('')

/** Does the icon exist in the style? Every icon exists in every style except where the pack's catalog lists a partial style (Tabler `filled`). */
export const hasStyle = (pack, name, style) => !pack.coverage?.[style] || pack.coverage[style].has(name)
/** The style ids the icon exists in, in the pack's order. */
export const stylesOf = (pack, name) => pack.styles.map((s) => s.id).filter((id) => hasStyle(pack, name, id))
/** A style that has only some of the pack's icons. */
export const isPartialStyle = (pack, style) => Boolean(pack.coverage?.[style])

/** A pack with one style (Lucide): the style is internal and never appears in an identifier, a path or a parameter. */
export const isSingle = (pack) => pack.styles.length === 1

/**
 * Outline / fill twins (Bootstrap Icons: `heart` and `heart-fill`, `person-add` and `person-fill-add`). The pack has ONE style; the filled look of an icon is a separate icon, linked to its outline form
 * by the catalog's `twins` list ([outline, filled] pairs, from the pack adapter). They are one icon in two states: outline by default, the filled twin for a selected / active state. A pack without the list has no twins.
 */
export const fillTwinOf = (pack, name) => pack.twins?.fill.get(name) ?? null
export const outlineTwinOf = (pack, name) => pack.twins?.outline.get(name) ?? null
export const twinOf = (pack, name) => fillTwinOf(pack, name) ?? outlineTwinOf(pack, name)
/** The outline name of an icon's pair (the icon itself when it is the outline form or has no twin): X and X-fill are one base. */
export const twinBase = (pack, name) => outlineTwinOf(pack, name) ?? name

/**
 * Identifier stems of a pack (tools/lib/naming.mjs identifierStems): the Swift product / Compose object, the Swift enum and the Swift label.
 * The catalog lists them only when they differ from the defaults (Solar: SolarIcons / SolarIcon / solar; Heroicons: Heroicons / Heroicon / heroicon).
 */
export const stemsOf = (pack) => pack.stems ?? { collection: `${pascal(pack.id)}Icons`, icon: `${pascal(pack.id)}Icon`, label: pack.id }
export const decorativeLabel = (label) => `decorative${cap(label)}`

/** The size a style is shown at by default (dp, pt, px), and the grid it is drawn on. Every style is 24 unless the catalog says otherwise. */
export const sizeOf = (pack, style) => {
  const z = pack.sizes?.[isSingle(pack) ? pack.styles[0].id : style] ?? { viewBox: 24, display: 24 }
  return z.display
}

/**
 * Pass the loaded pack (anything with `id` and `styles`), never its id: the pack decides whether the style is part of the names.
 * Single-style shape: style is null and swift has no `style` / `product` per style.
 */
export function identifiers(pack, name, style) {
  if (typeof pack === 'string') throw new Error(`identifiers("${pack}", ...): pass the pack, not its id`)
  const id = pack.id
  const stems = stemsOf(pack)
  if (isSingle(pack)) {
    return {
      name,
      style: null,
      swift: { icon: camel(name), enumName: stems.icon, product: stems.collection },
      android: { drawable: `${snake(id)}_${snake(name)}`, composeObject: stems.collection, composeName: pascal(name) },
      web: { data: `${camel(name)}Icon`, component: `${pascal(name)}Icon`, symbol: `${id}-${name}` },
    }
  }
  return {
    name,
    style,
    swift: { icon: camel(name), style: camel(style), product: `${stems.collection}${pascal(style)}` },
    android: {
      drawable: `${snake(id)}_${snake(name)}_${snake(style)}`,
      composeObject: `${stems.collection}.${pascal(style)}`,
      composeName: pascal(name),
    },
    web: {
      data: camel(name) + pascal(style),
      component: pascal(name) + pascal(style),
      symbol: `${id}-${name}-${style}`,
    },
  }
}

// ------------------------------------------------------------------ catalog
const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CATALOG_DIR = path.join(SKILL_DIR, 'catalog')

let packsCache
const packCache = new Map()
/** `packs` plus the other packs of the catalog folder, when `packs` came from loadPacks(dir, only) (one pack): for a note that names the packs that have something. */
export const withSiblingPacks = (packs) => (packs.length === 1 && packs[0].file && path.dirname(packs[0].file) === CATALOG_DIR ? loadPacks() : packs)

/**
 * Loads catalog/<pack>.json: every pack, or only the one named by `only` (a search with --pack reads and hydrates that catalog and no other). Indexes are built later,
 * per pack, when a search first ranks it.
 */
export function loadPacks(dir = CATALOG_DIR, only) {
  if (only === undefined && packsCache && dir === CATALOG_DIR) return packsCache
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && (only === undefined || f === `${only}.json`)).sort()
  const packs = files.map((f) => {
    const file = path.join(dir, f)
    if (dir === CATALOG_DIR && packCache.has(file)) return packCache.get(file)
    const pack = Object.assign(hydrate(JSON.parse(fs.readFileSync(file, 'utf8'))), { file })
    if (dir === CATALOG_DIR) packCache.set(file, pack)
    return pack
  })
  if (dir === CATALOG_DIR && only === undefined) packsCache = packs
  return packs
}

function hydrate(raw) {
  const icons = raw.icons.map(([name, category, tags = [], aliases = [], useCases = [], formerNames = [], glossary = {}, categories = [category], formerNotes = {}]) => ({
    name, category, categories, tags, aliases, useCases, formerNames, glossary, formerNotes,
  }))
  const byName = new Map(icons.map((i) => [i.name, i]))
  /** alias / former name -> canonical names */
  const renamed = new Map()
  for (const icon of icons) {
    for (const [kind, list] of [['former', icon.formerNames], ['alias', icon.aliases]]) {
      for (const old of list) {
        if (byName.has(old)) continue
        const list2 = renamed.get(old) ?? []
        list2.push({ name: icon.name, kind, ...(kind === 'former' && icon.formerNotes[old] ? { note: icon.formerNotes[old] } : {}) })
        renamed.set(old, list2)
      }
    }
  }
  return {
    id: raw.pack, displayName: raw.displayName, license: { attribution: 'required', ...raw.license }, licenseName: raw.licenseName, licenseNames: raw.licenseNames ?? raw.licenseName, styles: raw.styles,
    stems: raw.identifiers, sizes: raw.sizes,
    single: raw.styles.length === 1, strokeWidth: raw.strokeWidth, detect: raw.detect ?? {},
    secondaryOpacity: raw.secondaryOpacity ?? 0.5, brandLogos: raw.brandLogos ?? 0, brandGlyphs: raw.brandGlyphs ?? [],
    // a style that has only some of the icons (Tabler `filled`): style id -> Set of the icon names it has. Absent for a pack whose every style is complete.
    coverage: raw.partial ? Object.fromEntries(Object.entries(raw.partial).map(([id, list]) => [id, new Set(list)])) : null,
    categories: raw.categories, icons, byName, renamed, index: null,
    // outline / fill twins (Bootstrap): outline name -> filled name and back. Null for a pack that has none.
    twins: raw.twins?.length ? { fill: new Map(raw.twins), outline: new Map(raw.twins.map(([o, f]) => [f, o])) } : null,
    // the pack's own way of saying the filled look: { filled: { style } } or { filled: { twin: true } }. Null: the pack has no filled form (Lucide).
    looks: raw.looks ?? null,
  }
}

// ---------------------------------------------------------------- normalise
/**
 * lowercase, strip Latin diacritics (the Vietnamese d-bar is a base letter, so map it), keep letters and digits
 * of any script ("giỏ hàng" -> "gio hang"; a glossary phrase in another script stays as typed).
 */
// Old and new Vietnamese tone placement are the same spelling ("xoá" = "xóa", "huỷ" = "hủy", "khoẻ" = "khỏe"), and so are the i / y of the syllables written both ways ("kì" = "kỳ", "tỉ" = "tỷ", "mĩ" = "mỹ"): one fold
// (the function below is the source of foldTone in tools/emit/skill/spellings.mjs, which lint-search folds a key's spellings with).
const foldTone = __FOLD_TONE_FN__
const TONE_LETTERS = __FOLD_LETTERS_RE__
const normalized = new Map() // (pure and called on the same tags and phrases again and again while the index of a large pack is built)
export function normalize(s) {
  const key = String(s)
  let out = normalized.get(key)
  if (out === undefined) {
    // (lowercase ASCII words separated by single spaces, most tags: already in normal form, none of the passes below changes them)
    out = PLAIN_WORDS.test(key)
      ? key
      : ((low) => (TONE_LETTERS.test(low) ? foldTone(low) : low))(key.toLowerCase().normalize('NFC'))
          .replace(/đ/g, 'd')
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .normalize('NFC')
          .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
          .trim()
    normalized.set(key, out)
  }
  return out
}
const PLAIN_WORDS = /^[a-z0-9]+(?: [a-z0-9]+)*$/
const wordsOf = new Map() // (pure too: the same tag is split for the vocabulary and again for the index; the arrays are never changed by a caller)
const words = (s) => {
  if (!s) return []
  let out = wordsOf.get(s)
  if (out === undefined) { out = Object.freeze(normalize(s).split(' ').filter(Boolean)); wordsOf.set(s, out) }
  return out
}
/** Plural -> singular for both the query and the index (symmetrical, so it only has to be consistent). */
const stemmed = new Map()
const stemWord = (t) => {
  if (t.length <= 3) return t
  if (t.length > 4 && t.endsWith('ies')) return `${t.slice(0, -3)}y`
  if (/(ss|us|is)$/.test(t)) return t
  if (/(xes|ches|shes|sses|zes)$/.test(t)) return t.slice(0, -2)
  return t.endsWith('s') ? t.slice(0, -1) : t
}
export const stem = (t) => {
  let out = stemmed.get(t)
  if (out === undefined) { out = stemWord(t); stemmed.set(t, out) }
  return out
}

// Words that carry no icon meaning ("icon for ...", "nut ...", "which icon should I use").
const STOP = new Set([
  'icon', 'icons', 'for', 'the', 'a', 'an', 'of', 'to', 'and', 'or', 'in', 'on', 'with', 'my', 'button', 'buttons', 'btn', 'some',
  'symbol', 'glyph', 'pictogram', 'sign', 'which', 'what', 'should', 'would', 'could', 'can', 'i', 'we', 'you', 'me', 'use', 'using',
  'is', 'are', 'be', 'that', 'this', 'it', 'at', 'by', 'from', 'into', 'as', 'when', 'how', 'please', 'need', 'needs', 'want', 'looking',
  'like', 'ui', 'app', 'your', 'our', 'its', 'one', 'any',
  'cho', 'cua', 'va', 'nut', 'mot', 'nhung', 'cac', 'bieu', 'tuong', 'la', 'de', 'o', 'tren', 'duoi', 'vao', 'trong', 'khi', 'thi',
  'se', 'duoc', 'co', 'hay', 'muon', 'can', 'toi', 'minh', 'cai', 'chiec', 'nao', 'nhu', 'kieu', 'loai', 'dung', 'voi', 'ben', 'cua',
  'giup', 'dang', 'gi', 'day', 'nay', 'kia', 'nhe', 'nha', 'oi', 'hay', 'khoi',
  'that', 'these', 'those', 'been', 'will', 'then', 'also', 'if', 'where', 'who', 'does',
  'because', 'just', 'very', 'too', 'really', 'still', 'both',
  // conjunctions of a Vietnamese sentence ("hoặc" = or, "nếu" = if); left out on purpose: words that are also a concept once the diacritics are stripped (bơi/bói, nền/nên, mã/ma, chi, ví/vi, rồi/rời)
  'hoac', 'neu',
  // time and manner words of a sentence ("during a call")
  'during', 'upon', 'until', 'whenever',
  // quantifiers, degree and time words of a sentence ("on each card", "almost full", "after the payment goes through"): they never name an icon, in any pack
  'each', 'every', 'almost', 'nearly', 'already', 'after', 'before', 'once', 'goes', 'through',
])
// A Vietnamese function word typed with its own diacritics is never the concept its stripped form names in the table ("có" = have, not "cờ" = flag; "cần" = need).
const STOP_TYPED = new Set(['có', 'và', 'của', 'là', 'để', 'ở', 'trên', 'dưới', 'vào', 'thì', 'sẽ', 'được', 'muốn', 'cần', 'tôi', 'mình', 'cái', 'chiếc', 'nào', 'như', 'kiểu', 'loại', 'dùng', 'với', 'bên', 'giúp', 'đang', 'gì', 'đây', 'này', 'nhé', 'ơi',
  'nút', 'một', 'những', 'các', 'biểu', 'hoặc', 'nếu', 'khỏi', 'nhá', 'chưa', 'phía', 'mỗi', 'tại'])
// A Vietnamese word typed WITH its diacritics is a function word only when this list spells it so: "lá" (leaf), "não" (brain), "dừng" (stop), "đăng" (post) strip to the
// stop words "la", "nao", "dung", "dang" but are content words, never dropped silently. (Without diacritics a stop word stays a stop word.)
// Vietnamese modifiers typed with their diacritics that name no icon: chính (main), the colours. Set aside like IGNORE and reported in `ignored`.
const IGNORE_TYPED = new Set(['chính', 'đỏ', 'vàng', 'xanh', 'đen', 'trắng', 'hồng']) // (and the colours: "chấm đỏ", a red dot, is the dot; IGNORE has the English ones)
const isStop = (stripped, typed) => STOP.has(stripped) && (typed === stripped || STOP_TYPED.has(typed))
// Adjectives that never change which icon is wanted.
// The popup, banner or indicator a message sits in: a word of the request that names where, never which icon (FUNC keeps them minor; reported in `ignored`).
const UI_CONTAINERS = new Set(['popup', 'pop up', 'modal', 'dialog', 'banner', 'toast', 'snackbar', 'indicator', 'category', 'categories', 'khung', 'hop thoai', 'strength', 'level', 'chi bao', 'cuong do'])
const IGNORE = new Set(['highlighted', 'red', 'green', 'blue', 'yellow', 'black', 'white', 'gray', 'grey', 'orange', 'purple', 'pink', 'big', 'little', 'tiny', 'cute', 'nice', 'simple', 'modern', 'beautiful', 'dep',
  // how often (a report that is "monthly" is still a report)
  'monthly', 'weekly', 'daily', 'yearly', 'annual', 'hourly',
  // when ("for later", "not yet")
  'later', 'yet', 'soon', 'now'])
// "active" in front of a noun ("active users", "active filter") is a listed modifier: it never changes which icon is wanted, and it is reported in `ignored`. It is set aside only when the rest of the request is
// matched (otherwise it is an ordinary word and, being unknown, is reported once, in `unmatched`: an unknown word is never in `ignored`). Alone it is a word like any other.
// AFTER an object ("account active", "user active", "star active") it is a status of that object, like "activated" (STATUS_FAMILIES): the object's plain icon is not the answer at "high"
// (see `activeStatus` in searchWithConfidence). "enabled" / "activated" are never modifiers: they are status words of the success family.
const MODIFIER_ADJECTIVE = new Set(['active'])
// A Vietnamese syllable of one letter ("ô" of "ô tìm kiếm") that is dropped silently only when it is listed here AND stands in front of a phrase that is otherwise fully matched; any other lone letter typed
// with diacritics ("ý", "ổ") is a word of the request this set cannot read: `unmatched`, never dropped. The compounds of such a syllable ("ổ khóa", "ô vuông") are intent keys.
const VI_MODIFIER_SYLLABLES = new Set(['ô'])
// Name tokens that only decorate a base icon; penalised when the query did not ask for them.
const NAMED_BONUS = 30
const ECHO_FRACTION = 0.25 // beside a confident top result, an echo-only row (covers nothing, names nothing) must reach this fraction of its score to be listed
const ECHO_RARE = 12 // a word found in this few icons' glossary phrases names a concept ("bay", "quét"); in more it is a syllable ("cà", "trang", "mới")
const FORMER_WHOLE = 20 // the whole query is a former upstream name of the icon
const SCORE_FLOOR = 3 // below this the best result is only an echo of a shared word, whatever else the query says
const PHRASE_W = 1.2
const FALSE_FRIEND_W = 1.5 // a name / tag matched only by the diacritic-stripped form of a word typed with diacritics
const EXACT = 40 // a unit that is exactly an icon's name
const FORCED_EXACT = 1000 // the whole query is an icon's name
const FORCED_BRAND = 900 // the whole query asks for the pack's logo of a brand
// ---- Sentences. A full request ("what icon should I use for uploading a file to the cloud") is a frame around the thing wanted. Four general rules read it:
// 1. the REQUEST FRAME around the word "icon" ("give me an icon for", "tôi cần icon cho", "icon thể hiện", "dùng icon gì") is dropped, not scored: its verbs ("tìm" = find) are not the thing;
// 2. an ACTION word of a control (save, send, upload, delete, ...) beside an object noun picks the action's icon, or an icon that combines both (cloud-arrow-up);
// 3. a NEGATION word (no, without, không) picks the negated variant of the thing (wifi-slash), and
// 4. a Vietnamese verb split around its object ("tải ... xuống") is one verb ("tải xuống").
// Each rule is a small, general table here, never an entry per query. A frame word is still content when it is the whole query ("tìm kiếm", "button").
const ICON_WORD = new Set(['icon', 'icons', 'symbol', 'symbols', 'glyph', 'pictogram'])
const SOMETHING = new Set(['something', 'anything', 'thing', 'things'])
const frameSet = (s) => new Set(s.split(/\s+/).filter(Boolean))
// words that can stand in front of the anchor ("give me an icon", "tìm cho tôi một icon")
const FRAME_PRE = frameSet(`give get show find look looking looked searching seeking need needs needed want wants wanna for pick choose select suggest recommend propose design create make draw provide tell add insert put use using try
  i im ive id we you me us please pls can could would should will what which is are there any good best right proper appropriate suitable nice new another other different perfect great
  a an the some one
  tim kiem cho toi minh em anh chi ban can muon xin giup goi y de xuat chon dung su tao thiet ke lam them mot cai cac nhung hay vui long oi nhe dang`)
// words that can follow it ("icon FOR", "icon that represents", "icon thể hiện", "icon nào phù hợp cho"): meta verbs, modals, pronouns, articles. "show" and "display" are not here: "icon to show password" keeps its verb.
const FRAME_POST = frameSet(`for to of that which who whose represent represents representing represented symbolize symbolizes symbolizing symbolise symbolises depict depicts depicting illustrate illustrates illustrating signify signifies
  convey conveys mean means meaning indicate indicates indicating suggest suggests suggesting shows showing displays displaying
  should would could can will might may i we you us be is are am been work works fit fits suitable good best right appropriate proper perfect great nice ok okay decent
  the a an this these those my our your its their one some any when if as use used using
  cho de ve cua dung gi nao nhe nha ha di duoc hop la ma se nen toi minh em can muon mot cai cac nhung hay tot nhat dep`)
// The Vietnamese frame words as they are typed with their diacritics ("tìm icon cho ...", "icon nào phù hợp"): a frame word typed with other diacritics ("chờ", wait, is not "cho", for) is another word
const FRAME_TYPED = new Set(['tìm', 'kiếm', 'tôi', 'mình', 'em', 'anh', 'chị', 'bạn', 'cần', 'muốn', 'xin', 'giúp', 'gợi', 'ý', 'đề', 'xuất', 'chọn', 'dùng', 'sử', 'tạo', 'thiết', 'kế', 'làm', 'thêm', 'một', 'cái', 'các', 'những', 'hãy', 'vui', 'lòng', 'ơi', 'nhé', 'đang', 'cho', 'để', 'về', 'của', 'gì', 'nào', 'nhá', 'hả', 'đi', 'được', 'hợp', 'là', 'mà', 'sẽ', 'nên', 'tốt', 'nhất', 'đẹp', 'biểu', 'tượng', 'ký', 'hiệu', 'thể', 'hiện', 'thị', 'diện', 'minh', 'họa', 'mô', 'tả', 'phù', 'thích', 'nói', 'dụng'])
const FRAME_POST_PHRASES = ['the hien', 'bieu thi', 'dai dien', 'minh hoa', 'mo ta', 'phu hop', 'thich hop', 'noi ve', 'su dung', 'bieu dien', 'to show', 'stand for', 'stands for', 'used for', 'used to'].map((p) => p.split(' '))

// ACTION families: the control's verb in every language, and the name tokens that mark an icon as "that action applied to something" (cloud-ARROW-UP, file-PEN).
// Keys are normalized intent keys of the shared table; a family without marks only reorders (the action's own icon first).
const ACTION_FAMILIES = [
  { keys: ['save', 'luu'], marks: [] },
  { keys: ['send', 'gui'], marks: ['send'] },
  { keys: ['upload', 'tai len'], marks: ['upload'], weak: ['up'] },
  { keys: ['download', 'tai xuong'], marks: ['download'], weak: ['down'] },
  { keys: ['delete', 'remove', 'xoa'], marks: [] },
  { keys: ['edit', 'sua', 'chinh sua'], marks: ['edit'], weak: ['pen', 'pencil'] },
  { keys: ['share', 'chia se'], marks: ['share'] },
  { keys: ['search', 'tim kiem'], marks: ['search', 'magnifying', 'magnifier'] },
  { keys: ['filter', 'loc'], marks: [] },
  { keys: ['close', 'dismiss', 'dong'], marks: [] }, // 'dong' is the Vietnamese verb đóng, only typed with its diacritics (ACTION_TYPED)
  { keys: ['hide', 'hidden', 'invisible', 'visible', 'visibility', 'an'], marks: [] }, // 'an' is the Vietnamese verb ẩn, only when typed with its diacritics (ACTION_TYPED)
  { keys: ['copy', 'sao chep'], marks: ['copy', 'duplicate'] },
  { keys: ['print', 'in'], marks: [] }, // 'in' is the Vietnamese verb "in" (print); see VI_STOP_VERBS
  { keys: ['refresh', 'reload', 'lam moi'], marks: [] },
  { keys: ['sort', 'sap xep'], marks: ['sort'] },
  { keys: ['scan', 'quet'], marks: ['scan', 'scanner'] },
  { keys: ['mute'], marks: [] },
  { keys: ['lock', 'khoa'], marks: [] },
  { keys: ['unlock', 'mo khoa'], marks: [] },
  // The verbs of a social feed. Several are also nouns ("a comment", "the report", "a pin"): such a verb (soft) is only the control when no other action word of the sentence is ("download the monthly report" is a download).
  { keys: ['like', 'thich'], marks: [] },
  { keys: ['follow', 'theo doi'], marks: [] },
  { keys: ['comment', 'binh luan'], marks: [], soft: true },
  { keys: ['reply', 'tra loi'], marks: [], soft: true },
  { keys: ['bookmark'], marks: [] },
  { keys: ['subscribe', 'dang ky'], marks: [] },
  { keys: ['rate', 'danh gia'], marks: [], soft: true },
  { keys: ['report', 'bao cao'], marks: [], soft: true, pick: 'bao cao' }, // the control that reports a post or a user is the flag; "report" alone names a document of figures
  { keys: ['block', 'chan'], marks: [], soft: true },
  { keys: ['pin', 'ghim'], marks: [], soft: true },
  // Everyday verbs of a screen: the verb's own icon ranks above the object's noun ("attach file" is the paperclip, "archive post" the archive box). `short`: only in a short form (at most three things, no
  // request frame); in a sentence these words are as often a noun or a modifier ("the invite link", "sync failed", "the play button").
  { keys: ['attach', 'dinh kem'], marks: ['paperclip', 'attach', 'clip'], short: true },
  { keys: ['duplicate', 'nhan ban'], marks: ['copy', 'duplicate'], short: true },
  { keys: ['archive', 'luu tru'], marks: ['archive'], short: true },
  { keys: ['restore', 'khoi phuc'], marks: ['restore'], short: true },
  { keys: ['export', 'xuat'], marks: ['export'], short: true },
  { keys: ['import', 'nhap khau'], marks: ['import'], short: true },
  { keys: ['sync', 'dong bo'], marks: ['sync'], short: true },
  { keys: ['translate', 'dich'], marks: ['translate', 'language'], short: true },
  // ("add" and "create" are not here: "add a heart" is an instruction, and a plus variant of the object (image-plus) is the weak pick of the state word "add", see STATE)
  // The verbs of a decision, a call and a media control: the verb's own icon ranks above the object it acts on ("reject photo" is the cross, "play video" the play triangle)
  { keys: ['reject', 'tu choi'], marks: [], short: true },
  { keys: ['approve', 'duyet'], marks: [], short: true },
  { keys: ['accept', 'chap nhan'], marks: [], short: true },
  { keys: ['confirm', 'xac nhan'], marks: [], short: true },
  { keys: ['cancel', 'huy'], marks: [], short: true },
  { keys: ['verify', 'xac minh'], marks: [], short: true },
  { keys: ['invite', 'moi'], marks: [], short: true },
  { keys: ['pay', 'thanh toan'], marks: [], short: true },
  { keys: ['play', 'phat'], marks: ['play'], short: true },
  { keys: ['pause', 'tam dung'], marks: ['pause'], short: true },
  { keys: ['rotate', 'xoay'], marks: ['rotate'], short: true },
  { keys: ['tag', 'gan the'], marks: ['tag'], short: true },
  { keys: ['forward', 'chuyen tiep'], marks: ['forward'], short: true },
]
const ACTION = new Map()
// marks: name tokens that mark the action wherever they stand; weak: tokens that mark it only next to the object or an arrow (cloud-arrow-UP, file-UP, but not user-hand-UP)
for (const fam of ACTION_FAMILIES) { fam.marks = fam.marks.map(stem); fam.weak = (fam.weak ?? []).map(stem); for (const k of fam.keys) ACTION.set(k, fam) }
const ACTION_VI = new Set(['luu', 'gui', 'tai len', 'tai xuong', 'xoa', 'sua', 'chinh sua', 'chia se', 'tim kiem', 'loc', 'lam moi', 'sap xep', 'quet', 'mo khoa', 'khoa', 'sao chep', 'thich', 'theo doi', 'binh luan', 'tra loi', 'dang ky', 'danh gia', 'bao cao', 'chan', 'ghim', 'dong', 'dinh kem', 'nhan ban', 'luu tru', 'khoi phuc', 'xuat', 'nhap khau', 'dong bo', 'dich', 'in', 'an'])
// An action key that is only the verb when typed with its diacritics ("chặn" = block; "chân" is a leg, "chăn" a blanket).
const ACTION_TYPED = { chan: 'chặn', an: 'ẩn', dich: 'dịch', dong: 'đóng', moi: 'mời', phat: 'phát', duyet: 'duyệt' }
// Vietnamese verbs that are also English stop words once the diacritics are gone: "in" (print). A bare "in" is the verb at the head of a Vietnamese request ("in hóa đơn"), next to a word typed with
// diacritics, or alone; in an English phrase ("in the chat box", "in app purchase") it stays a function word.
const VI_STOP_VERBS = new Set(['in'])
// A LONG REQUEST has this many typed words or more, not counting the words of the request frame ("give me an icon for" is frame: "give me an icon for the cart" is 2). Stop words and Vietnamese
// syllables of the request itself count: "toast saying the cloud backup completed successfully" is 7, "ẩn bài viết này khỏi bảng tin" 7, "tải ảnh lên thất bại" 5. The supported way to ask is the short intent of one to three words; a long request is answered with the same rules, but it carries a note that says so (LONG_NOTE)
// and is "high" only when its top icon is as strongly supported as a short query's would be.
const LONG_REQUEST_WORDS = 6
// Vietnamese verbs that stand before their object ("xem ảnh", "mở thư", "bật wifi"): never the first half of a compound noun ("cá heo"). Diacritic-stripped.
// the classifier that stands before a Vietnamese noun ("con cá", "quả cam", "cây"): not part of the noun it is read with
const VI_CLASSIFIERS = new Set(['con', 'cay', 'qua', 'trai', 'bong', 'cai', 'chiec'])
// prepositions and directions that stand between two nouns without joining them ("tài xế SAU chuyến đi")
const VI_PREPOSITIONS = new Set(['sau', 'truoc', 'tren', 'duoi', 'trong', 'ngoai', 'giua', 'canh', 'voi', 'tu', 'den', 'toi', 'qua', 've', 'cua', 'theo', 'khi'])
const VI_VERBS = new Set(['xem', 'mo', 'bat', 'tat', 'them', 'tao', 'nhap', 'chon', 'gui', 'tim', 'doi', 'luu', 'xoa', 'sua', 'dat', 'cai', 'tai', 'quet', 'chia', 'sao', 'cap', 'bo', 'keo', 'tha', 'an', 'hien', 'in', 'dong', 'kiem', 'nghe', 'doc', 'viet', 'goi', 'mua', 'dang', 'moi', 'ghi', 'huy', 'bam', 'vuot', 'cuon', 'cham', 'ngat', 'chuyen', 'phat', 'dung', 'di', 'quay', 'gan', 'chuyen', 'tro', 'lay', 'cho'])
const SOFT_NEXT = new Set(['to', 'on', 'at', 'for', 'with', 'all'])
// "like" is a stop word of a request ("something like a heart"); it is the verb next to a control word or after "to" ("a like button", "to like a post").
const LIKE_NEXT = new Set(['button', 'buttons', 'btn', 'action', 'count', 'counter'])
const ACTION_W = 1.5 // the action's own icons weigh this much more than the object's when both are in the sentence
const COMBO = 40 // an icon that carries the object's noun AND the action's mark

// NEGATION: "no internet", "without sound", "không có mạng": the negated variant of the thing. Value = the name tokens of such a variant, most conventional first.
const NEG_TOKENS = ['off', 'slash', 'x', 'none']
const NEG_ORDER_W = 0.4
// The name suffixes that make an icon the CROSSED-OUT variant of another icon of the same pack ("bell" -> bell-slash, "videocamera" -> videocamera-off, "list" -> list-x), most conventional first.
// Read from the four packs' names (an icon X plus one of these makes another icon of the pack): off (Lucide, Solar), slash (Heroicons, Phosphor), x (Lucide, Solar, Phosphor), x-mark (Heroicons),
// and crossed, disabled, none (Lucide `utensils-crossed`, Solar `wi-fi-none`), which a pack may use; mute (Bootstrap `mic-mute`: the microphone crossed out, after the others so a pack's `-off` / `-slash` wins).
const CROSS_SUFFIXES = ['off', 'slash', 'x', 'x-mark', 'none', 'crossed', 'disabled', 'mute']
const VARIANT_OF_FIRST = 12 // the negated / level variant of the pack's own first pick for the thing
// STATUS heads: success, error / failure, warning, info, loading, empty (and their Vietnamese forms). A sentence whose main clause carries one ("success message after the payment goes through",
// "cảnh báo trước khi xóa tài khoản") asks for that status; the nouns of the thing it is about, the frame noun it sits in ("message", "thông báo") and the subordinate clause
// ("after ...", "when ...", "khi ...", "trước khi ...", "bên cạnh ...") are context. The pack's own first pick for the status then ranks above every icon that is only supported by that
// context; an icon that carries the object AND the status mark (file-x, bill-check, save-check) is a variant of the object and keeps its place above it. Words are stripped, as in the table;
// "alert" is a status here because the pack's picks for it are the warning icons.
const STATUS_FAMILIES = [
  // `result`: the word says how the thing ended ("upload COMPLETED", "đơn hàng BỊ HỦY"): when it ends the request it is the head, not the control before it. The past and adjective forms are listed, not the bare verb ("complete", "reject", "cancel" are controls).
  { id: 'success', key: 'success', words: ['success', 'successful', 'successfully', 'succeeded', 'completed', 'finished', 'done', 'approved', 'verified', 'thanh cong', 'hoan tat', 'hoan thanh', 'da hoan thanh', 'xong', 'da xong', 'da duyet', 'duoc duyet', 'da xac minh', 'activated', 'enabled'], result: true },
  { id: 'error', key: 'error', words: ['error', 'errors', 'fail', 'fails', 'failed', 'failing', 'failure', 'failures', 'declined', 'rejected', 'denied', 'refused', 'loi', 'that bai', 'bi loi', 'bi tu choi', 'da tu choi'], failure: true, result: true },
  { id: 'cancelled', key: 'cancelled', words: ['cancelled', 'canceled', 'bi huy', 'da huy', 'da bi huy'], failure: true, result: true },
  { id: 'expired', key: 'expired', words: ['expired', 'het han', 'da het han'], result: true },
  // the thing was sent / shipped / delivered: a result like the others, with the pack's own icons for it. "sent" is soft: it is the word of a message and of a form alike ("message sent", "application sent"), so the answer is a guess about which
  { id: 'sent', key: 'sent', words: ['sent', 'da gui', 'da duoc gui'], result: true, soft: true },
  { id: 'shipped', key: 'shipped', words: ['shipped', 'da gui hang'], result: true },
  { id: 'delivered', key: 'delivered', words: ['delivered', 'da giao', 'da giao hang'], result: true },
  // the thing went back: a returned order is not a bag with a check mark, a refunded payment not a plain card (each pack's own icons for it are the keys' lists)
  { id: 'returned', key: 'returned', words: ['returned', 'refunded', 'da tra hang', 'hoan tien', 'da hoan tien'], result: true },
  // "not yet" + a thing's status ("chưa thanh toán", "unpaid"): the thing has NOT happened. The negation is part of the status: the plain object ("credit-card") says the opposite, so it is never the answer at high.
  { id: 'notyet', key: 'not yet', words: ['not yet', 'unpaid', 'not paid', 'chua thanh toan'], result: true },
  { id: 'pending', key: 'pending', words: ['pending', 'dang cho', 'cho duyet'], result: true },
  { id: 'warning', key: 'warning', words: ['warning', 'warnings', 'caution', 'alert', 'alerts', 'canh bao'] },
  { id: 'info', key: 'info', words: ['info', 'information', 'thong tin'] },
  { id: 'loading', key: 'loading', words: ['loading', 'dang tai', 'dang tai len'] },
  // an empty state shows WHAT is empty (the cart, the notification list): the object's own icon stays first, the generic box / inbox is its fallback (objectFirst)
  { id: 'empty', key: 'empty', words: ['empty'], typed: ['trống', 'rỗng'], objectFirst: true },
]
// The Vietnamese spelling of the state / status words that have several accented spellings (tắt / tất / tật, lỗi / lời / lội): the one STATE and STATUS_FAMILIES mean.
const VI_SPELLED = { tat: 'tắt', loi: 'lỗi', khong: 'không', them: 'thêm' }
const STATUS_WORD = new Map()
const STATUS_TYPED = new Map()
for (const fam of STATUS_FAMILIES) { for (const w of fam.words) STATUS_WORD.set(w, fam); for (const w of fam.typed ?? []) STATUS_TYPED.set(w, fam) }
// A NEGATOR in front of a status word negates it. "chưa" / "not" (also "not yet", "chưa được") before a word of the status families, or the prefix "un" on an English one ("unverified", "unapproved"),
// puts the request in the not-yet family: it is read as "not yet" (the pending icons of the pack, the x / clock / dot variants of the object next to it), never as the status itself. The Vietnamese
// families spell their words with a leading "đã" / "được" / "bị" ("da duyet", "bi huy"): the bare word after the negator ("chua duyet", "chua giao") is that family's word too.
const NEG_STATUS = new Map()
for (const fam of STATUS_FAMILIES) {
  // (only the families that say how a thing ended: "not empty", "not loading", "not warning" are not a not-yet state of anything)
  if (fam.id === 'notyet' || !fam.result) continue
  for (const w of [...fam.words, ...(fam.typed ?? [])]) {
    NEG_STATUS.set(w, fam)
    for (let bare = w; /^(da|duoc|bi) /.test(bare); ) { bare = bare.replace(/^(da|duoc|bi) /, ''); NEG_STATUS.set(bare, fam) }
  }
}
// the words that lead "waiting for X": [stripped, typed-if-it-must-be-typed-that-way] per word
const WAIT_LEADS = [
  { words: [['dang'], ['cho']] }, { words: [['cho', 'chờ']] }, { words: [['waiting'], ['for']] }, { words: [['waiting'], ['on']] }, { words: [['awaiting']] }, { words: [['await']] }, { words: [['wait'], ['for']] },
].sort((a, b) => b.words.length - a.words.length)
const NEGATORS = new Set(['chua', 'not'])
const NEG_BRIDGE = new Set(['yet', 'da', 'duoc', 'bi', 'been', 'be']) // ("not yet approved", "chưa được duyệt", "not been approved")
const NEG_STATUS_MAX = 3 // the longest status word, in tokens ("da hoan thanh")
/**
 * Rewrites the token pairs of a query: a negator and the status word after it (or an "un"-word) become the two tokens "not yet" (the notyet family, whose key lists the pending icons); the negated
 * words are returned in `out` ({ typed, family, keyed? }) for the opposite-mark demotion and the `negated_status` note (`keyed`: the phrase is a key of the tables, "not delivered", answered by the key's own list and not rewritten; the demotion still applies).
 */
function readNegatedStatus(pairs, out, voc) {
  if (wholeIsPhrase(pairs, voc)) return pairs // (the whole request is one glossary phrase, "vòng tròn chưa hoàn tất": the icon is named so, "chưa" in it negates nothing)
  const res = []
  // A glossary phrase typed in whole ("tệp chờ xử lý", "đang chờ xác nhận", "màn hình chờ") is that phrase: the waiting lead inside it is part of the icon's name, not the pending state of the rest
  const insidePhrase = (i) => {
    for (let a = 0; a <= i; a += 1) for (let b = Math.min(pairs.length, a + voc.glossMax); b > i + 1 && b - a >= 2; b -= 1) {
      const win = pairs.slice(a, b)
      const forms = voc.gloss.has(stemKey(win.map((x) => x[0]).join(' '))) ? voc.glossForms.get(stemKey(win.map((x) => x[0]).join(' '))) : null
      if (forms && (win.every((x) => x[1] === x[0]) || forms.has(win.map((x) => x[1]).join(' ')))) return true
      // (a phrase that is a key of the tables, "chờ duyệt", is answered by the key's own lists)
      const key = synLookup(win)
      if (key && !key.context) return true
    }
    return false
  }
  for (let i = 0; i < pairs.length; ) {
    const [t, typed] = pairs[i]
    // WAITING FOR a thing ("chờ xác nhận", "đang chờ duyệt", "waiting for approval", "awaiting payment") is the pending state of that thing, as "chưa X" is its not-yet state: the lead is read as the word "pending", the rest stays.
    // (the bare Vietnamese "cho" is also "for": only "chờ" typed with its diacritics, or "đang chờ", leads; a lead with nothing after it is a key of the tables)
    const wait = WAIT_LEADS.find((lead) => lead.words.every((w, k) => pairs[i + k]?.[0] === w[0] && (!w[1] || pairs[i + k][1] === w[1])))
    if (wait && i + wait.words.length < pairs.length && !insidePhrase(i)) {
      out.push({ typed: pairs.slice(i, i + wait.words.length).map((x) => x[1]).join(' '), family: 'pending', waiting: true })
      res.push(['pending', 'pending'])
      i += wait.words.length
      continue
    }
    if (NEGATORS.has(t) && (t === 'not' ? typed === 'not' : typed === 'chưa' || typed === 'chua')) {
      let j = i + 1
      while (j < pairs.length - 1 && NEG_BRIDGE.has(pairs[j][0])) j += 1
      let hit = null
      for (let n = Math.min(NEG_STATUS_MAX, pairs.length - j); n >= 1 && !hit; n -= 1) {
        const win = pairs.slice(j, j + n)
        const fam = NEG_STATUS.get(win.map((x) => x[0]).join(' ')) ?? (n === 1 ? NEG_STATUS.get(win[0][1]) : undefined)
        if (fam) hit = { n, fam }
      }
      // (bridging words only count when a status word follows: "not yet" alone, "chưa được" alone, stay as typed; a phrase that is a key of the tables, "not delivered", "chưa giao", is answered by the key's own lists)
      const keyed = hit && synLookup(pairs.slice(i, j + hit.n))
      if (hit && keyed && !keyed.context) out.push({ typed: pairs.slice(i, j + hit.n).map((x) => x[1]).join(' '), family: hit.fam.id, keyed: true })
      else if (hit) {
        out.push({ typed: pairs.slice(i, j + hit.n).map((x) => x[1]).join(' '), family: hit.fam.id })
        res.push(['not', 'not'], ['yet', 'yet'])
        i = j + hit.n
        continue
      }
    }
    // the prefix: "unverified" (not "uncle", "under": the rest must be a one-word status word)
    if (t.length > 4 && t.startsWith('un') && typed === t && !/[^a-z]/.test(t)) {
      const fam = NEG_STATUS.get(t.slice(2))
      const keyed = fam && synLookup([pairs[i]])
      if (fam && keyed && !keyed.context) out.push({ typed, family: fam.id, keyed: true })
      else if (fam && !t.slice(2).includes(' ')) {
        out.push({ typed, family: fam.id })
        res.push(['not', 'not'], ['yet', 'yet'])
        i += 1
        continue
      }
    }
    res.push(pairs[i])
    i += 1
  }
  return res
}
// The frame a status message sits in: "success MESSAGE", "THÔNG BÁO thanh toán thành công". Next to a status head these name the kind of message, not the thing the icon draws.
const STATUS_FRAME = new Set(['message', 'messages', 'notice', 'notification', 'notifications', 'banner', 'toast', 'snackbar', 'thong bao', 'thong diep'])
// Words that open a subordinate clause: everything after them is the circumstance, not the thing. A bare "sau" / "trước" is a preposition; with "khi" it opens a clause.
const SUBORD = new Set(['when', 'whenever', 'while', 'after', 'before', 'once', 'if', 'until', 'khi', 'neu'])
const SUBORD2 = new Set(['sau khi', 'truoc khi', 'ngay khi', 'trong khi'])
// "next to the title", "bên cạnh tiêu đề": the words after them are a place.
const PLACE_PHRASES = new Set(['next to', 'beside', 'ben canh'])
// the name tokens of a thing in a state (battery-LOW, bell-OFF, wifi-SLASH, ...): the level / crossed-out variants
const STATE_NAME_TOKENS = new Set(['off', 'slash', 'none', 'low', 'empty', '0'])
const HEAD_W = 1.5 // a status head weighs this much more than the nouns of the thing it is about (the action's ACTION_W for a control)
// Name tokens that cross a thing out ("-off", "-slash", "-none") are never a failure: a failure word picks the error icon or the x / alert variant of the object. Tokens that carry the error mark:
const FAIL_NEG = new Set(['off', 'slash', 'none'])
const FAIL_MARKS = new Set(['x', 'close', 'warning', 'exclamation', 'alert', 'error', 'danger', 'corrupted', 'cross', 'fail', 'failed'])
// Vietnamese verbs split around their object: verb + particle that are one verb when read together.
// [verb (stripped), typed forms accepted, {particle: rule}] ; join = "verb particle" is one phrase, drop = the particle only frames the sentence.
const SPLIT_VERBS = {
  tai: { typed: ['tải', 'tai'], particles: { xuong: 'join', len: 'join' } },
  dang: { typed: ['đăng', 'dang'], particles: { len: 'join:tai' } },
  bat: { typed: ['bật', 'bat'], particles: { len: 'drop-both' } },
  tat: { typed: ['tắt', 'tat'], particles: { di: 'drop' } },
  xoa: { typed: ['xóa', 'xoá', 'xoa'], particles: { di: 'drop' } },
  gui: { typed: ['gửi', 'gui'], particles: { di: 'drop' } },
}
const DECOR = new Set(['circle', 'square', 'minimalistic', 'rounded', 'round', 'angle', 'large', 'small', '2', '3', '4', '5', 'broken', 'line'])

// "<brand> logo" / "logo <brand>": the word that marks a brand request is not a thing to draw. A pack that has the logo answers the request
// (brandHits below); on a pack without it the request stays unanswered. A marker word that is an icon name of the searched pack is never
// swallowed: it is that icon ("trademark" is not a marker, and is not listed here).
const BRANDISH = new Set(['logo', 'logos', 'brand', 'brands'])
// Words of a brand request that are not the brand: markers, "icon", articles and the Vietnamese "logo của", "biểu tượng", "thương hiệu".
const BRAND_MARK = new Set(['logo', 'logos', 'brand', 'brands'])
const BRAND_FILLER = new Set([...BRAND_MARK, 'icon', 'icons', 'of', 'the', 'a', 'an', 'for', 'bieu', 'tuong', 'cua', 'thuong', 'hieu', 'cho'])

// Functional words: they structure a request ("add a back button to the top left corner on the settings screen")
// instead of naming the icon. Several of them are also exact icon names ("add", "settings", "user", "list", "toggle"),
// so while the query has other content they only count a little and are not required to be covered (see MINOR_W).
// Alone, or when every word is functional ("add user", "settings"), they are the content. Keys are normalized and
// plural-insensitive; Vietnamese entries are diacritic-stripped.
const FUNC = new Set([
  'show', 'display', 'indicate', 'indicating', 'say', 'saying', 'need', 'want', 'wanna', 'let', 'make', 'put', 'render', 'use', 'opens', 'between', 'there', 'nothing', 'return', 'returns', 'when', 'while', 'item', 'thing', 'something',
  'screen', 'page', 'section', 'panel', 'tab', 'bar', 'view', 'option', 'mode', 'app', 'application', 'status', 'state', 'menu item',
  'turn', 'user', 'settings', 'setting', 'toggle', 'switch', 'list', 'top', 'bottom', 'corner', 'side', 'next to', 'beside', 'inside',
  'nut', 'man hinh', 'trang', 'trang thai', 'muc', 'phan', 'tuy chon', 'che do', 'ung dung', 'goc', 'hien thi', 'hien', 'nguoi dung', 'cai dat', 'danh sach',
  'xin', 'lam on', 'giup', 'trinh', 'press', 'tap', 'click', 'nhan', 'bam', 'nhap', 'chon', 'select', 'choose', 'pick', 'include', 'includes', 'contain', 'contains', 'appear', 'appears', 'has', 'have', 'thanh', 'o duoi', 'o tren', 'chuyen doi', 'bat tat',
  'feature', 'function', 'functionality', 'chuc nang', 'tinh nang', 'viec', 'hanh dong', 'thao tac',
  // the container or marker a message appears in ("a close button on the popup", "a notifications-off indicator"): they say where, not which icon
  'popup', 'pop up', 'modal', 'dialog', 'banner', 'toast', 'snackbar', 'indicator', 'category', 'categories', 'khung', 'hop thoai',
  // the modifier words that add no meaning to the thing they stand beside ("signal STRENGTH", "battery LEVEL", "chỉ báo", "cường độ"): set aside, reported in `ignored`
  'strength', 'level', 'chi bao', 'cuong do',
  // "icon thông tin BÊN CẠNH tiêu đề": the place words (the words after them are the place, see PLACE_PHRASES)
  'ben canh',
])
// State words: they pick a variant of the thing they are attached to (file + failed -> file-x), not a thing of their own.
// Value = name tokens that mark such a variant. The preferred names of the same word still count, a little, as a fallback.
// "add" and "new" are mostly instructions ("add a settings icon"), so a plus variant is a weaker pick than a failure / success / off variant.
const ADD_VARIANT = 0.6
const STATE = new Map()
// negation / state words that name no thing of their own when they stand alone ("mute" and "tắt" name controls; these do not)
const BARE_STATE = new Set(['disconnected', 'disabled', 'disable', 'unavailable', 'lost', 'missing', 'none', 'off', 'no', 'not', 'without'])
for (const [words, toks, bonus, ordered, nouns] of [
  [['fail', 'failed', 'failure', 'error', 'unsuccessful', 'wrong', 'invalid', 'incorrect', 'denied', 'rejected', 'declined', 'refused', 'loi', 'that bai', 'bi loi', 'sai', 'bi tu choi', 'da tu choi'], ['x', 'warning', 'corrupted', 'danger'], 1],
  [['success', 'successful', 'succeeded', 'done', 'complete', 'completed', 'finished', 'approved', 'verified', 'thanh cong', 'hoan tat', 'hoan thanh', 'da hoan thanh', 'xong', 'da xong', 'da duyet', 'duoc duyet', 'da xac minh'], ['check'], 1],
  // cancelled: the object crossed out with an x (bag-x, cart-x); the opposite of a success mark
  [['cancelled', 'canceled', 'bi huy', 'da huy', 'da bi huy'], ['x'], 1],
  [['add', 'new', 'create', 'them', 'them moi', 'tao moi', 'dau cong'], ['plus', 'add'], ADD_VARIANT],
  // off + negation ("no internet", "without sound", "không có mạng"): the variant that crosses the thing out
  [['off', 'disabled', 'disable', 'tat', 'no', 'not', 'without', 'lost', 'missing', 'disconnected', 'unavailable', 'none', 'muted', 'mute', 'khong', 'khong co'], NEG_TOKENS, 1, true, true],
  // a level ("when the battery is low"): the variant of the thing that shows that level (battery-low), although the pack's own pick is another level (battery-full)
  [['low'], ['low', 'empty', '0'], 1, false, true],
]) { const set = new Set(toks); set.bonus = bonus; set.nouns = Boolean(nouns); if (ordered) set.order = toks; for (const w of words) STATE.set(w, set) } // one Set per family: a family counts once however many of its words the query has
// The Vietnamese words of STATE (they are written without diacritics above): a word typed WITH diacritics reaches STATE only through these ("nở", "nổ", "nó" are not the English "no")
const VI_STATE_WORDS = new Set(['loi', 'that bai', 'bi loi', 'sai', 'bi tu choi', 'da tu choi', 'thanh cong', 'hoan tat', 'hoan thanh', 'da hoan thanh', 'xong', 'da xong', 'da duyet', 'duoc duyet', 'da xac minh', 'bi huy', 'da huy', 'da bi huy', 'them', 'them moi', 'tao moi', 'dau cong', 'tat', 'khong', 'khong co'])
// A functional or state unit scores this fraction of a content unit and does not have to be covered.
const MINOR_W = 0.25
// The noun after a location preposition names the place, not the subject ("remove it FROM THE CART", "share ON SOCIAL MEDIA", "in the profile page"): it weighs half.
const LOCATIVE = new Set(['from', 'in', 'inside', 'on', 'at', 'within', 'into', 'onto', 'khoi', 'trong', 'tren'])
const LOCATIVE_W = 0.35
const FOR = new Set(['for', 'cho', 'de']) // "de" (để) opens a purpose ("quét mã QR để thanh toán"): what follows is the context, like after "for"
const PAST = new Set(['da', 'duoc', 'bi', 'been']) // "đã lưu" (saved), "được chia sẻ" (shared): a state of the thing, not the control
const ARTICLE = new Set(['the', 'a', 'an', 'this', 'that', 'my', 'your', 'our', 'its', 'his', 'her', 'their', 'some', 'each', 'every', 'cac', 'nhung', 'mot', 'moi', 'cai', 'chiec'])
// "top RIGHT corner", "góc trên bên PHẢI": a direction next to a position word says where the icon sits, not which icon it is.
const DIRECTION = new Set(['left', 'right', 'trai', 'phai'])
const POSITION = new Set(['top', 'bottom', 'corner', 'goc', 'tren', 'duoi', 'ben', 'side', 'upper', 'lower', 'header', 'footer', 'edge'])
const FUNC_KEYS = new Set()  // stemKey of every FUNC entry, filled below
// Name suffixes that make an icon a variant of a base icon ("calendar-x" of "calendar"): used for the deterministic tie-break.
// The suffixes that are a status or action mark (not a decoration): `bag-check` is the bag with a tick.
const MARK_SUF = new Set(['x', 'plus', 'minus', 'check', 'add', 'off', 'slash'])
const MODSUF = new Set(['x', 'plus', 'minus', 'check', 'add', 'off', 'slash', 'circle', 'square', 'minimalistic', 'rounded', 'round', 'broken', 'line', 'bold'])
// Spoken numbers inside a phrase key also match as digits ("three dots", "3 cham").
const NUMW = { one: '1', two: '2', three: '3', four: '4', five: '5', hai: '2', ba: '3', bon: '4' }

// Synonyms. Keys are stored diacritic-stripped; a key written WITH diacritics ("tiến tới") is a more
// specific entry that wins when the user typed diacritics ("tiền" money and "tiến" go forward are
// both "tien" once stripped), and still works stripped when no plain key claims the same words.
// A key listed in CONTEXT ("navigation bar", "thanh dieu huong") is a context phrase that never picks the icon.
const SYN = new Map()
const SYN_DIA = new Map() // key with diacritics kept (lowercase NFC)
const DIA_PLAIN = new Map() // stripped key -> the spellings with diacritics the table has for it
const SYN_STEM = new Map() // plural-insensitive twin of SYN: "favorites" finds "favorite"
let SYN_MAX = 1
const kept = new Map() // (pure, like normalize: the same phrases are read again for every pack's index)
const keep = (s) => {
  const key = String(s)
  let out = kept.get(key)
  if (out === undefined) {
    const lower = key.toLowerCase().normalize('NFC')
    // (foldTone only rewrites a word-final o / u + one of these tone letters or a lone consonant + a toned i: most phrases have none, and its Unicode regexes are the costliest part of reading a glossary)
    out = (TONE_LETTERS.test(lower) ? foldTone(lower) : lower).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')
    kept.set(key, out)
  }
  return out
}
const stemKeys = new Map()
const stemKey = (key) => {
  let out = stemKeys.get(key)
  if (out === undefined) { out = key.split(' ').map(stem).join(' '); stemKeys.set(key, out) }
  return out
}
for (const w of FUNC) FUNC_KEYS.add(stemKey(w))
const digitKey = (key) => key.split(' ').map((w) => NUMW[w] ?? w).join(' ')
{
  const dia = []
  for (const [k, terms] of Object.entries(SYNONYMS)) {
    const key = normalize(k)
    const v = { key: k, terms, context: CONTEXT.has(k), dia: keep(k) !== key }
    if (keep(k) !== key) { SYN_DIA.set(keep(k), v); dia.push([key, v]); const folded = normalize(keep(k)); if (folded !== key) dia.push([folded, v]); continue }
    SYN.set(key, v)
  }
  // A key typed with a toned i / y that foldTone merges ("bác sĩ" is typed "bác sỹ" once folded, which strips to "bac sy"): the stripped form of the key's spelling is the same key
  const foldedKeys = []
  for (const [key, list] of Object.entries(SPELLINGS)) for (const sp of list) { const f = normalize(keep(sp)); if (f !== key && SYN.has(key)) foldedKeys.push([f, SYN.get(key)]) }
  for (const [f, v] of foldedKeys) if (!SYN.has(f)) SYN.set(f, v)
  for (const [key, v] of dia) if (!SYN.has(key)) SYN.set(key, v)
  for (const [key, v] of dia) { if (!DIA_PLAIN.has(key)) DIA_PLAIN.set(key, new Set()); DIA_PLAIN.get(key).add(keep(v.key)) }
  for (const [key, v] of [...SYN]) if (digitKey(key) !== key && !SYN.has(digitKey(key))) SYN.set(digitKey(key), v)
  for (const key of SYN.keys()) SYN_MAX = Math.max(SYN_MAX, key.split(' ').length)
  for (const key of SYN_DIA.keys()) SYN_MAX = Math.max(SYN_MAX, key.split(' ').length)
  for (const [key, v] of SYN) if (!SYN_STEM.has(stemKey(key))) SYN_STEM.set(stemKey(key), v)
}
// stemKey of every spelling of an ambiguous word -> its entry
const AMBIG = new Map()
for (const [word, entry] of Object.entries(AMBIGUOUS)) for (const w of entry.words) AMBIG.set(stemKey(normalize(w)), { word, ...entry })
/**
 * ACCENTS ARE INFORMATION. A word typed with diacritics is Vietnamese, and "đúng" (correct), "dừng" (stop), "dùng" (use) and "đứng" (stand) are four words, not one. A spelling with
 * diacritics (a table key written with them, a glossary phrase) is the answer to a typed word only when every word the user typed WITH diacritics is spelled the same way; a word
 * typed without them is compatible with any spelling (an unaccented query keeps its old reading).
 * @param {string[]} typedWords the words as typed (modern tone placement)
 * @param {string[]} spelled    the words of a key / glossary phrase, diacritics kept
 */
const accentCompatible = (typedWords, spelled) => typedWords.length === spelled.length && typedWords.every((w, i) => w === spelled[i] || (!queryAccented && normalize(w) === w))
// (a query in which the user typed ANY diacritics is typed with them throughout: its bare "may" is the word "may" (sew), not the "mây" (cloud) it would be in a query typed without any accent)
let queryAccented = false
/** pairs = [[stripped, typed]] token windows. */
const synLookup = (pairs) => {
  const typed = pairs.map((x) => x[1]).join(' ')
  const plain = pairs.map((x) => x[0]).join(' ')
  const exact = typed !== plain ? SYN_DIA.get(typed) : undefined
  if (exact) return exact
  // a table key written WITH diacritics claims its letters: "tắt máy" (power off) is not answered by the plain key "tat may" when "tắt mây" is typed
  // (unless the plain key spells exactly that: "khóa học" (course) is the spelling of the plain key "khoa hoc" while "khoa học" (science) is a key of its own)
  if (typed !== plain && DIA_PLAIN.has(plain) && !DIA_PLAIN.get(plain).has(typed)) { const stripped = SYN.get(plain); if (stripped && !stripped.dia && !VI_SPELL.get(normalize(stripped.key))?.some((sp) => sp.join(' ') === typed)) return undefined }
  const hit = SYN.get(plain) ?? SYN_STEM.get(stemKey(plain))
  // ACCENTS ARE INFORMATION: a word typed with diacritics reaches a plain Vietnamese key only through one of the key's spellings ("trả" is not the "trà" of the key "tra"); the words typed without diacritics fit any spelling
  if (hit && !hit.dia && typed !== plain && !spellingOk(hit, typed.split(' '))) return undefined
  // a key written with diacritics that is only reached through its stripped form answers a typed word with other diacritics ("đúng" is not the "dừng" of the key "dừng") only as an unaccented query
  if (hit && (typed !== plain || queryAccented) && hit.dia && !accentCompatible(typed.split(' '), keep(hit.key).split(' '))) return undefined
  // a key written without diacritics ("thu") is the spelling its icons' own glossary phrases give it ("thư" of the mail icons): a typed word with other diacritics ("thú", an animal) is not that key.
  // Where no icon of the pack's list for the key spells that word at all, there is nothing to tell the spellings apart and the plain key answers as it always did.
  if (hit && !hit.dia && (typed !== plain || queryAccented) && !plainKeyAccentOk(hit, typed.split(' '))) return undefined
  return hit
}
/** key (normalised) -> its spellings as the engine reads them (modern tone placement), each as words */
const VI_SPELL = new Map()
for (const [key, list] of Object.entries(SPELLINGS)) VI_SPELL.set(key, list.map((x) => keep(x).split(' ')))
/** The accented words of `typedWords` are exactly the spelling's words at their places; an unaccented typed word fits any spelling. A key with no spelling on record answers as before. */
const spellingOk = (hit, typedWords) => {
  const list = VI_SPELL.get(normalize(hit.key))
  // (a one-word key that is no Vietnamese word, "mic", "chat", "dot": an English word has no accented spelling, so a word typed with diacritics, "míc", "chất", "đốt", is never that key; a phrase of several words keeps answering as before)
  // (unless a glossary phrase of a searched pack spells exactly these words: "ổ cắm" is the key "o cam" because the glossary says so)
  if (!list) return typedWords.length > 1 || typedWords.every((w) => normalize(w) === w) || queryPacks.some((p) => vocabulary([p]).glossForms.get(stemKey(typedWords.map(normalize).join(' ')))?.has(typedWords.join(' ')))
  return list.some((s) => s.length === typedWords.length && typedWords.every((w, i) => w === s[i] || normalize(w) === w))
}
let queryPacks = []
const standalone = new WeakMap() // pack -> Map(word with diacritics -> Set(icons that have it as a whole glossary phrase))
const standaloneOwners = (p) => {
  let m = standalone.get(p)
  if (!m) {
    m = new Map()
    for (const icon of p.icons) for (const ph of glossaryPhrases(icon)) {
      const k = keep(ph)
      if (k.includes(' ')) continue
      if (!m.has(k)) m.set(k, new Set())
      m.get(k).add(icon.name)
    }
    standalone.set(p, m)
  }
  return m
}
/**
 * A word typed with diacritics that some icon of the pack has as a glossary entry of its own ("thú" an animal, "xương" a bone: a whole phrase, not a syllable) is that word. The plain key it strips to
 * ("thu", "xuong") answers it only when one of the key's own icons (its preferred list, else the icons that carry the key's terms) has that entry too.
 */
function plainKeyAccentOk(hit, typedWords) {
  const accented = typedWords.filter((w) => normalize(w) !== w)
  if (!accented.length || typedWords.length > 1) return true // (a phrase key, "sao lưu", is judged as a phrase: its syllables are not words of their own)
  for (const p of queryPacks) {
    const termStems = new Set(hit.terms.flatMap(words).map(stem))
    const list = PREFERRED[p.id]?.[hit.key]?.length ? PREFERRED[p.id][hit.key] : termStems.size ? p.icons.filter((i) => i.name.split('-').some((t) => termStems.has(stem(t)))).map((i) => i.name) : []
    const own = new Set(list)
    const owners = standaloneOwners(p)
    if (accented.every((w) => !owners.has(w) || [...owners.get(w)].some((n) => own.has(n)) || !own.size)) return true
  }
  return !queryPacks.length
}
/** [[stripped, typed], ...]: the query's words with and without their diacritics. */
function tokenPairs(query) {
  const out = []
  for (const raw of keep(query).split(' ').filter(Boolean)) {
    const parts = normalize(raw).split(' ').filter(Boolean)
    if (parts.length === 1) out.push([parts[0], raw])
    else for (const p of parts) out.push([p, p])
  }
  return out
}

/** Every glossary phrase of an icon, in every language ({vi: [...], ...} -> [...]). */
const phrasesOf = new WeakMap()
const glossaryPhrases = (icon) => {
  let out = phrasesOf.get(icon)
  if (out === undefined) { out = Object.values(icon.glossary ?? {}).flat(); phrasesOf.set(icon, out) }
  return out
}

/**
 * The glossary phrases of an icon read once, for the vocabulary and for the index of the pack (both used to normalise, split and stem every phrase again and again):
 * the words, their stems, the stemKey of the phrase, and the phrase with diacritics kept.
 */
const glossRecs = new WeakMap()
function glossRecords(icon) {
  let recs = glossRecs.get(icon)
  if (recs === undefined) {
    recs = glossaryPhrases(icon).map((ph) => { const ws = words(ph); const kp = keep(ph); return { ws, stems: ws.map(stem), key: stemKey(ws.join(' ')), kp, kpWords: kp.split(' ') } })
    glossRecs.set(icon, recs)
  }
  return recs
}

const vocabCache = new WeakMap()
/** Every word the packs and the synonym table know, plus the pool used to repair typos. Cached per set of loaded packs. */
function vocabulary(packs) {
  const cached = packs.length ? vocabCache.get(packs[0]) : undefined
  if (cached && cached.packs.length === packs.length && cached.packs.every((p, i) => p === packs[i])) return cached
  const known = new Set()
  const gloss = new Set() // stemKey of every glossary phrase (any language, any pack)
  const glossWords = new Set()
  const glossOnly = new Set() // words only the glossary knows
  const glossDia = new Set() // the glossary's own spellings, diacritics kept: "rộng" is not "rồng"
  const glossForms = new Map() // stemKey of a glossary phrase -> the spellings (with diacritics) the glossary gives it: "bao mat" -> {"bảo mật"}
  let glossMax = 1
  const names = new Set() // the words icon names are made of
  const pool = new Set() // typo targets: icon-name words and single-word synonym keys (curated, so a brand is not "repaired" into a tag)
  const add = (w, typoCandidate) => {
    const s = stem(w)
    known.add(s)
    if (typoCandidate && s.length >= 5) pool.add(s)
  }
  const seenRaw = new Set() // (a tag or an alias is written the same way in hundreds of icons: each distinct text is split and stemmed once)
  const addRaw = (text) => { if (seenRaw.has(text)) return; seenRaw.add(text); for (const w of words(text)) add(w, false) }
  for (const p of packs) {
    for (const icon of p.icons) {
      for (const t of icon.name.split('-')) { add(t, true); names.add(stem(t)) }
      if (icon.name.includes('-')) add(icon.name.replace(/-/g, ''), false) // the closed compound of a hyphenated name ("lightbulb" of light-bulb) is a word of the set, not a missing concept
      for (const list of [icon.tags, icon.aliases, icon.useCases, icon.formerNames]) for (const text of list) addRaw(text)
      addRaw(icon.category)
      for (const rec of glossRecords(icon)) {
        for (const w of rec.stems) glossWords.add(w)
        for (const w of rec.kpWords) glossDia.add(w)
        gloss.add(rec.key)
        { let forms = glossForms.get(rec.key); if (!forms) glossForms.set(rec.key, (forms = new Set())); forms.add(rec.kp) }
        if (rec.ws.length > glossMax) glossMax = rec.ws.length
      }
    }
    for (const list of Object.values(p.categories)) for (const w of list.flatMap(words)) add(w, false)
  }
  // Single-word synonym keys are typo targets; words inside longer keys only count as known (long ones, which are English, also as targets).
  for (const k of SYN.keys()) if (!k.includes(' ')) add(k, true)
  for (const w of glossWords) { if (!known.has(w)) glossOnly.add(w); known.add(w) }
  // A word that only occurs inside longer synonym phrases ("chung" of "chung khoan", "tiem chung") is part of those phrases, not a concept of its own:
  // typed alone it is unmatched, instead of silently dropped.
  const phraseOnly = new Set()
  const closed = new Set() // icon names written as one word ("checkmark", "videocamera"): typed as two words they are still that name
  for (const p of packs) for (const icon of p.icons) if (!icon.name.includes('-') && icon.name.length >= 6) closed.add(icon.name)
  for (const k of SYN.keys()) {
    if (!k.includes(' ')) continue
    for (const w of k.split(' ')) {
      if (!known.has(stem(w))) phraseOnly.add(stem(w))
      add(w, w.length >= 7)
    }
  }
  const built = { packs: [...packs], known, knownList: [...known], names, closed, gloss, glossOnly, glossDia, glossForms, glossMax, phraseOnly, pool: [...pool] }
  if (packs.length) vocabCache.set(packs[0], built)
  return built
}

/** "deleting" -> "delete", "added" -> "add": the first inflection-stripped form the table or the packs know. */
function inflect([tok, typed], voc) {
  if (typed !== tok || tok.length < 5) return tok
  const bases = []
  if (tok.endsWith('ing')) { const b = tok.slice(0, -3); bases.push(b, `${b}e`, b.replace(/(.)\1$/, '$1')) }
  if (tok.endsWith('ed')) { const b = tok.slice(0, -2); bases.push(b, `${b}e`, b.replace(/(.)\1$/, '$1')) }
  // "sending", "uploaded": the -ing / -ed form of a control's verb is that verb, even when some icon's tag spells the inflection (only a word icon names are made of stays as typed: "heading")
  const action = bases.find((b) => b.length >= 3 && ACTION.has(b))
  if (action && !voc.names.has(stem(tok)) && !synLookup([[tok, typed]])) return action
  if (synLookup([[tok, typed]]) || voc.known.has(stem(tok))) return tok
  if (tok.endsWith('er') && tok.length > 5) { const b = tok.slice(0, -2); bases.push(b, `${b}e`) }
  // (a base that only a key written with diacritics reaches, "th" + "e" of "thing" is "the", the Vietnamese "thẻ", is no word of this table: "thing" is not "the")
  return bases.find((b) => { const k = b.length >= 3 && synLookup([[b, b]]); return b.length >= 3 && !(k && k.dia) && (k || voc.known.has(stem(b))) }) ?? tok
}

/** True when a and b are one edit apart: one substitution, one insertion or deletion, or two neighbouring letters swapped ("downlaod"). */
function oneEdit(a, b) {
  if (a === b) return false
  if (Math.abs(a.length - b.length) > 1) return false
  if (a.length === b.length) {
    let i = 0
    while (a[i] === b[i]) i += 1
    return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a]
  let i = 0
  while (i < s.length && s[i] === l[i]) i += 1
  return s.slice(i) === l.slice(i + 1)
}
// The endings a word takes without becoming another word ("followers", "friendly", "reaction", "teethers"): the word is its base, whatever other word it looks like.
const DERIVED_ENDINGS = ['ers', 'er', 'ing', 'ed', 'es', 's', 'ly', 'ions', 'ion', 'ation', 'ment', 'ness', 'ful', 'less', 'able']
const siblingNames = new WeakMap() // the packs array -> the words the icon NAMES of every pack are made of (names are curated: a tag may carry a misspelling, a name never does)
function nameWordsOf(packs) {
  const all = withSiblingPacks(packs)
  let set = siblingNames.get(all)
  if (!set) { set = new Set(); for (const p of all) for (const icon of p.icons) for (const t of icon.name.split('-')) if (/^[a-z]{3,}$/.test(t)) set.add(t); siblingNames.set(all, set) }
  return set
}
/** A word that is a real word and so is never respelled into another: a function word of the tables, a well-known brand, a word some pack names an icon with, or a known word with an ending. */
function isRealWord(tok, voc) {
  if (FUNC_KEYS.has(stemKey(tok)) || BRAND_WORDS.has(tok)) return true
  const names = nameWordsOf(queryPacks)
  if (names.has(tok) || names.has(stem(tok))) return true
  const known = (b) => b.length >= 3 && (voc.known.has(stem(b)) || synLookup([[b, b]]) || FUNC_KEYS.has(stemKey(b)) || names.has(b))
  for (const end of DERIVED_ENDINGS) {
    if (!tok.endsWith(end) || tok.length - end.length < 3) continue
    const b = tok.slice(0, -end.length)
    if ([b, `${b}e`, b.replace(/(.)\1$/, '$1'), b.replace(/i$/, 'y')].some(known)) return true
  }
  return false
}

/**
 * Repair a mistyped English word ("notificaton", "shoping", "downlaod") with the nearest word the packs know, or keep it.
 * A repair is only a TYPO: one edit away (a letter changed, dropped, added, or two swapped), never a longer edit, and never when the typed word is itself a word (a function word of the tables, a brand,
 * a word an icon name is made of, a known word with an ending): "reaction" is not "reduction", "followers" not "flower", "friendly" not "friend", "google" not "goggle". Such a word is matched as typed,
 * and is `unmatched` when nothing knows it.
 */
function correct([tok, typed], voc) {
  // Vietnamese words are short and one letter apart from other words ("tien"/"tin"): never "repair" them.
  if (tok.length < 6 || typed !== tok || /\d/.test(tok) || STOP.has(tok) || synLookup([[tok, typed]])) return tok
  const s = stem(tok)
  if (voc.known.has(s)) return tok
  // A correction never wins over the typed word itself: a word the packs know as the start of another word ("notif" of "notification") is matched as typed, not re-spelled.
  if (voc.knownList.some((v) => v.startsWith(s))) return tok
  if (isRealWord(tok, voc)) return tok
  let best = null
  for (const v of voc.pool) {
    if (v[0] !== s[0]) continue // a slip rarely changes the first letter; "twitch" is a brand, not a typo of "switch"
    if (!oneEdit(s, v)) continue
    if (best === null || v.length < best.length) best = v
  }
  return best ?? tok
}

/**
 * The REQUEST FRAME of a sentence: the run of frame words around the word "icon" (or "something"): "give me an icon for", "tôi cần icon cho", "icon thể hiện", "dùng icon gì".
 * Left of the anchor only the words of FRAME_PRE, right of it only those of FRAME_POST, contiguous; so "tìm icon" frames the request while "icon tìm" (a search icon) does not,
 * and "heart icon" keeps its heart. The whole query is never emptied: a frame that would leave no content stays as typed.
 * @returns {{pairs: string[][], framed: boolean}}
 */
/** The whole request, as typed, is one glossary phrase of a searched pack ("ký hiệu phơi trong bóng râm", "bàn di chuột"): the phrase names its icon, whatever frame or particle words it holds. */
function wholeIsPhrase(pairs, voc) {
  if (pairs.length < 2) return false
  const key = stemKey(pairs.map((x) => x[0]).join(' '))
  if (!voc.gloss.has(key)) return false
  return pairs.every((x) => x[1] === x[0]) || Boolean(voc.glossForms.get(key)?.has(pairs.map((x) => x[1]).join(' ')))
}
function stripFrame(pairs, voc) {
  if (voc && wholeIsPhrase(pairs, voc)) return { pairs, framed: false }
  const n = pairs.length
  const drop = new Array(n).fill(false)
  const w = (i) => pairs[i]?.[0]
  for (let i = 0; i < n; i += 1) {
    let len = 0
    if (ICON_WORD.has(w(i)) || SOMETHING.has(w(i))) len = 1
    else if ((w(i) === 'bieu' && w(i + 1) === 'tuong') || (w(i) === 'ky' && w(i + 1) === 'hieu')) len = 2
    if (!len) continue
    for (let k = 0; k < len; k += 1) drop[i + k] = true
    // (a frame word typed with other diacritics than the function word it strips to is another word: the "chờ" (wait) of "icon chờ tải lên" is not the frame "cho" (for))
    const frameOk = (j) => pairs[j][1] === pairs[j][0] || STOP_TYPED.has(pairs[j][1]) || FRAME_TYPED.has(pairs[j][1])
    for (let j = i - 1; j >= 0 && FRAME_PRE.has(w(j)) && frameOk(j); j -= 1) drop[j] = true
    for (let j = i + len; j < n; ) {
      const phrase = FRAME_POST_PHRASES.find((ph) => ph.every((t, k) => w(j + k) === t && frameOk(j + k)))
      if (phrase) { for (let k = 0; k < phrase.length; k += 1) drop[j + k] = true; j += phrase.length } else if (FRAME_POST.has(w(j)) && frameOk(j)) { drop[j] = true; j += 1 } else break
    }
  }
  const kept = pairs.filter((_, i) => !drop[i])
  // keep the frame when nothing but stop words would be left
  if (!drop.some(Boolean) || !kept.some((pr) => !STOP.has(pr[0]))) return { pairs, framed: false }
  // where the frame was cut out: the words on both sides of a cut were not next to each other ("a guitar icon for the music lessons": guitar does not modify music)
  const cuts = new Set()
  { let seen = false; let k = 0; for (let i = 0; i < n; i += 1) { if (drop[i]) seen = true; else { if (seen && k > 0) cuts.add(k); seen = false; k += 1 } } }
  return { pairs: kept, framed: true, cuts }
}

/**
 * A Vietnamese verb split around its object ("tải tệp xuống máy", "đăng ảnh lên", "bật thông báo lên", "tắt âm thanh đi"): verb and particle are read together
 * ("tải xuống"), the particle's own tail ("máy") is a place, and a particle that only frames the sentence ("lên" of "bật ... lên", "đi") is dropped.
 */
function joinSplitVerbs(pairs, voc) {
  if (wholeIsPhrase(pairs, voc)) return pairs
  const out = []
  let changed = false
  for (let i = 0; i < pairs.length; i += 1) {
    const rule = SPLIT_VERBS[pairs[i][0]]
    if (!rule || !rule.typed.includes(pairs[i][1])) { out.push(pairs[i]); continue }
    let j = -1
    for (let k = i + 2; k < Math.min(pairs.length, i + 6); k += 1) if (rule.particles[pairs[k][0]]) { j = k; break }
    const between = j > 0 ? pairs.slice(i + 1, j) : []
    // a phrase the tables know as typed ("đang tải lên") is read as it is
    if (j > 0 && (synLookup(pairs.slice(i, j + 1)) || voc.gloss.has(stemKey(pairs.slice(i, j + 1).map((x) => x[0]).join(' '))))) { out.push(pairs[i]); continue }
    // something must stand between verb and particle, and it must be content ("tải xuống" typed together is already one phrase)
    if (j < 0 || !between.some((pr) => !STOP.has(pr[0]))) { out.push(pairs[i]); continue }
    const how = rule.particles[pairs[j][0]]
    const tail = pairs.slice(j + 1).map((pr) => [pr[0], pr[1], 'loc'])
    if (how === 'drop-both') out.push(...between)
    else if (how === 'drop') out.push(pairs[i], ...between)
    else out.push(how.startsWith('join:') ? [how.slice(5), how.slice(5)] : pairs[i], pairs[j], ...between)
    out.push(...tail)
    changed = true
    i = pairs.length
  }
  return changed ? out : pairs
}

/** True when a known phrase starts inside the window [i, i+n), ends after it, and the words it adds beyond the window are only function words while the words before it are words the tables know: take the later phrase. */
function tailLeftover(pairs, i, n, voc) {
  for (let j = i + 1; j < i + n; j += 1) {
    for (let m = Math.min(Math.max(SYN_MAX, voc.glossMax), pairs.length - j); m >= 2 && j + m > i + n; m -= 1) {
      const win = pairs.slice(j, j + m)
      if (!(synLookup(win) || voc.gloss.has(stemKey(win.map((x) => x[0]).join(' ')))) || mismatched(pairs, j, m, voc)) continue
      const head = pairs.slice(i, j)
      const tail = pairs.slice(i + n, j + m)
      const isFunction = ([w, typed]) => FUNC_KEYS.has(stemKey(w)) || isStop(w, typed)
      // (a tail word that itself starts a known phrase, "thành công" after "sao lưu", belongs to that phrase: the first one stands)
      const t0 = i + n
      const tailStartsPhrase = pairs.slice(t0, t0 + 2).length === 2 && (synLookup(pairs.slice(t0, t0 + 2)) || voc.gloss.has(stemKey(pairs.slice(t0, t0 + 2).map((x) => x[0]).join(' '))))
      if (!tailStartsPhrase && head.every(([w, typed]) => !isStop(w, typed) && (synLookup([[w, typed]]) || voc.known.has(stem(w)))) && tail.every(isFunction)) return true
    }
  }
  return false
}
/** False when the window is typed with diacritics that no spelling of the glossary phrase has ("máy" for the "mây" of cloud): it is not that phrase. */
function glossAccentOk(win, voc) {
  const typed = win.map((x) => x[1]).join(' ')
  if (typed === win.map((x) => x[0]).join(' ') && !queryAccented) return true
  const forms = voc.glossForms.get(stemKey(win.map((x) => x[0]).join(' ')))
  return !forms || [...forms].some((f) => accentCompatible(typed.split(' '), f.split(' ')))
}
/** The window typed with diacritics that no spelling of the glossary phrase (or the table's own diacritic key) has: "báo mất" for "bảo mật". */
function mismatched(pairs, i, n, voc) {
  const win = pairs.slice(i, i + n)
  const typed = win.map((x) => x[1]).join(' ')
  const plain = win.map((x) => x[0]).join(' ')
  if (typed === plain || SYN_DIA.has(typed)) return false
  const forms = voc.glossForms.get(stemKey(plain))
  return Boolean(forms) && !forms.has(typed)
}
/** A longer phrase, read from a later word inside this window, that ends after the window does and is spelled as the tables spell it. */
function overlapped(pairs, i, n, voc) {
  for (let j = i + 1; j < i + n; j += 1) {
    for (let m = Math.min(Math.max(SYN_MAX, voc.glossMax), pairs.length - j); m >= 2 && j + m > i + n; m -= 1) {
      if ((synLookup(pairs.slice(j, j + m)) || voc.gloss.has(stemKey(pairs.slice(j, j + m).map((x) => x[0]).join(' ')))) && !mismatched(pairs, j, m, voc)) return true
    }
  }
  return false
}

/**
 * Parse a query into units. A unit is one thing the user asked for: a typed word, or a
 * synonym phrase ("gio hang", "shopping cart"). An icon should cover every unit.
 * unit = { text, literal, terms:[{t,w,literal}], preferred:[name], words:[...], unknown }
 */
export function parseQuery(query, packs = loadPacks(), { noModifier = false } = {}) {
  const voc = vocabulary(packs)
  queryAccented = normalize(keep(query)) !== keep(query)
  queryPacks = packs
  // Every typed word the engine answers through a different known word (a typo repaired by edit distance) is reported: the user must be able to see
  // that "repost" was read as "report" (`corrected`), never a silent re-spelling.
  const corrected = []
  const negated = [] // the negator + status words rewritten to "not yet" (readNegatedStatus)
  const typedPairs = readNegatedStatus(tokenPairs(query), negated, voc).map((pr) => {
    const inflected = inflect(pr, voc) // ("sending" -> "send", "muted" -> "mute": the same word in another form, not a re-spelling)
    const t = correct([inflected, pr[1]], voc)
    if (t === pr[0]) return pr
    if (t !== inflected && !corrected.some((c) => c.typed === pr[1])) corrected.push({ typed: pr[1], readAs: t })
    // (the -ing / -ed form of a stem listed in inflection.json, "fired" -> "fire", "boxing" -> "box": the stem is read, but its noun icon is not the answer for the form, see `inflected`; any other stem keeps its answer)
    const stripped = t === inflected && inflected !== pr[0] && /(ing|ed)$/.test(pr[0]) && !ACTION.has(inflected) && FALSE_FRIEND_STEMS.has(inflected)
    return [t, t, pr[0].endsWith('ed') ? 'past' : undefined, stripped ? pr[1] : undefined] // "saved posts": a state, not the action
  })
  const allToks = typedPairs.map((pr) => pr[0])
  // a sentence: the request frame and the split verbs are read before the words are
  const framed = stripFrame(typedPairs, voc)
  const joined = joinSplitVerbs(framed.pairs, voc)
  const pairs = joined
  const cuts = joined === framed.pairs ? framed.cuts ?? new Set() : new Set()
  const sentence = typedPairs.length >= 3 || framed.framed || joined !== framed.pairs
  const toks = pairs.map((pr) => pr[0])
  const units = []
  const literal = []
  let brand = false
  let context = false
  let locLeft = 0
  let modifierSeen = false
  let activeStatus = null // "active" next to an object: the object's status (see searchWithConfidence)
  let activeAfter = false // ... and it comes AFTER the object ("account active"): a status of it, not a modifier ("active users")
  const ignoredWords = [] // the words of IGNORE that were left out on purpose, as typed
  let placeLeft = 0 // the part of locLeft that a location word opened ("in the contact list"); a destination after a direction word ("lên đám mây") is not a place
  for (let i = 0; i < toks.length; ) {
    let hit = 0
    let syn
    let gl = false // the window is also a glossary phrase of some icon
    for (let n = Math.min(Math.max(SYN_MAX, voc.glossMax), toks.length - i); n >= 1; n -= 1) {
      const win = pairs.slice(i, i + n)
      const found = synLookup(win)
      const g = voc.gloss.has(stemKey(win.map((x) => x[0]).join(' '))) && glossAccentOk(win, voc)
      // "báo mất kết nối mạng": "báo mất" is not "bảo mật" (a glossary phrase spelled with other diacritics), and a longer phrase ("mất kết nối mạng") starts one word later: that one is read
      if (n >= 2 && (found || g) && mismatched(pairs, i, n, voc) && overlapped(pairs, i, n, voc)) continue
      // "gửi thư mục", "mở thư mục": the phrase "gửi thư" (send mail) ends with the first word of the later phrase "thư mục" (folder), and its tail "mục" would be left over as a function word:
      // the later phrase wins, the word before it stays a word of its own
      if (n >= 2 && (found || g) && tailLeftover(pairs, i, n, voc)) continue
      // two words that spell a one-word icon name ("video camera" -> videocamera, "check list" -> checklist) are that name, after every phrase the tables know
      const compound = n === 2 && !found && !g && win.every((x) => x[0].length > 1 && !STOP.has(x[0])) && voc.closed.has(win[0][0] + win[1][0])
      if (found || g || compound || (n > 1 && FUNC_KEYS.has(stemKey(win.map((x) => x[0]).join(' '))))) { syn = found; gl = g; hit = n; break }
    }
    const span = toks.slice(i, i + (hit || 1))
    // "<thing> FOR <context>" ("upload a photo for the profile page"): what follows names the context, once the thing has been named
    if (FOR.has(toks[i]) && units.some((u) => !u.functional && !u.state)) context = true
    let back = i - 1
    while (back >= 0 && ARTICLE.has(toks[back])) back -= 1
    // the place phrase after a location word ("in the chat box", "from the shopping cart") is its next two units
    const locative = context || pairs[i][2] === 'loc' || locLeft > 0
    const unitPlace = placeLeft > 0
    if (LOCATIVE.has(span[span.length - 1]) || PLACE_PHRASES.has(span.join(' '))) { locLeft = 2; placeLeft = 2 }
    else if (locLeft > 0 && !STOP.has(span[0]) && !ARTICLE.has(span[0])) { locLeft -= 1; if (placeLeft > 0) placeLeft -= 1 }
    const pastCtx = pairs[i][2] === 'past' || PAST.has(toks[back] ?? '')
    const typedSpan = pairs.slice(i, i + (hit || 1)).map((x) => x[1]).join(' ')
    const at = i
    i += hit || 1
    if (syn?.context) continue // context phrase
    if (hit <= 1 && pairs.length > 1 && STOP_TYPED.has(typedSpan)) continue // a function word typed with its diacritics (alone it is the query)
    // a bare stop word whose only entry is a key written WITH diacritics ("an" for the verb "ẩn") is the function word, not that verb: the diacritic key is a fallback for stripped typing
    if (hit <= 1 && syn?.dia && STOP.has(span[0]) && typedSpan === span[0] && pairs.length > 1) continue
    // "in" (print) is a verb at the head of a Vietnamese request or beside a word typed with diacritics; elsewhere ("in the chat box", "in app purchase") it is the function word
    const viVerb = hit <= 1 && VI_STOP_VERBS.has(span[0]) && typedSpan === span[0] && (pairs.length === 1 || pairs.some((pr) => pr[1] !== pr[0]) || (at === 0 && Boolean(toks[1]) && !STOP.has(toks[1])))
    if (hit <= 1 && VI_STOP_VERBS.has(span[0]) && typedSpan === span[0] && !viVerb && pairs.length > 1) continue
    // only a lone marker word is dropped: a phrase that starts with one ("logo facebook", a glossary phrase of the logo icon) is that phrase
    if (!syn && hit <= 1 && BRANDISH.has(span[0]) && !packs.some((p) => p.byName.has(span[0]))) { brand = true; continue }
    // "thương hiệu" (brand) is the marker of a brand request, not two words to draw
    if (!syn && hit <= 1 && span[0] === 'thuong' && toks[i] === 'hieu') { brand = true; i += 1; continue }
    // a navigation verb at the start ("open settings", "go to the cart", "mở cài đặt"): see below
    const nav = at === 0 && !syn && hit <= 1 && ((span[0] === 'open' && toks[1]) || (span[0] === 'go' && toks[1] === 'to' && toks[2]) || (span[0] === 'mo' && typedSpan === 'mở' && toks[1]))
    const unit = { at, to: i, text: span.join(' '), typed: typedSpan, nav: Boolean(nav), past: pastCtx, inflected: hit <= 1 ? pairs[at][3] ?? null : null, literal: false, terms: [], pref: {}, words: [], spanWords: null, unknown: false, kebab: '', gloss: null }
    // a lone function word ("the", "an") that reaches only a key written with diacritics ("thẻ", "ẩn"): it is the Vietnamese word only as a guess, see the `accent_ambiguous` note of searchWithConfidence
    if (hit <= 1 && syn?.dia && typedSpan === span[0] && (STOP.has(span[0]) || (ACCENT_ENGLISH.has(span[0]) && !packs.some((p) => p.byName.has(span[0]))))) { unit.stopDia = syn.key; unit.stopDiaFn = STOP.has(span[0]) }
    // the preferred icons are per pack: the same intent names other icons in each
    for (const p of packs) unit.pref[p.id] = (syn && PREFERRED[p.id]?.[syn.key]) || []
    // a pack that lists NO icon for the intent (an explicit empty list) has said so: its glossary must not answer the same letters typed without diacritics ("cat" the animal is not "cắt")
    unit.noIcon = Object.fromEntries(packs.map((p) => [p.id, Boolean(syn) && Array.isArray(PREFERRED[p.id]?.[syn.key]) && PREFERRED[p.id][syn.key].length === 0]))
    if (gl) unit.gloss = { key: stemKey(span.join(' ')), typed: typedSpan, typedDia: typedSpan !== span.join(' ') }
    // A single word typed WITH diacritics is Vietnamese: its stripped form ("cúp" -> "cup", "nón" -> "non", "cắt" -> "cat")
    // matching an English name or tag is a coincidence, also when a synonym key names the word (scoreEntry weighs it as a weak echo, except for an icon whose own glossary spells the word that way).
    const accent = hit <= 1 && typedSpan !== span[0]
    unit.accent = accent
    const addTerm = (t, w, lit, tAccent, phrase) => {
      const s = stem(t)
      const old = unit.terms.find((x) => x.t === s)
      if (old) { old.w = Math.max(old.w, w); old.literal ||= lit; if (!phrase) old.phrase = false } else unit.terms.push({ t: s, w, literal: lit, accent: lit && accent, tAccent, phrase })
    }
    if (syn) {
      for (const e of syn.terms) for (const t of words(e)) addTerm(t, 0.6, false)
    }
    if (hit > 1) {
      // words of a matched phrase ("shopping cart") still count a little, when the pack knows them; a syllable typed with diacritics ("mất") is Vietnamese: it never matches the English name or tag its stripped form spells ("mat" of yoga-mat) unless an icon's own glossary spells it so
      // A known phrase CONSUMES the syllables typed with diacritics (round 8): "đồng bộ" is the sync phrase, not "đồng" (the currency) plus "bộ". Such a syllable finds no icon of its own: not through a name, a tag,
      // nor a word of another icon's glossary phrase, not even an icon whose own glossary spells it ("currency-dong"). The mark is `phrase`, read in scoreEntry.
      span.forEach((t, k) => { if (!STOP.has(t) && voc.known.has(stem(t))) addTerm(t, 0.5, false, pairs[at + k][1] !== t ? pairs[at + k][1] : undefined, true) })
      // a phrase that names its icons in a pack must not also promote an unrelated icon of that pack that shares one of its words ("tram xang" is not "tram");
      // in a pack that names none for it (or none exists), the words count as typed: scoreEntry decides per pack
      // (ICON NAMES ARE ASCII ENGLISH: a syllable typed with diacritics never spells a name through its stripped form, "hộp thoại" is not the "hop" of the hops plant; only the glossary phrases and the keys written with the diacritics reach an icon for it)
      const typedWith = (k) => pairs[at + k][1] !== span[k]
      unit.spanWords = gl ? [] : span.filter((t, k) => !STOP.has(t) && !typedWith(k))
      unit.kebab = typedSpan === span.join(' ') ? span.join('-') : '' // a phrase that spells an icon's name ("pie chart" -> pie-chart) is an exact hit
    } else {
      const t = span[0]
      // a lone letter ("x") never matches literally; a lone digit is kept ("cart large 2")
      // (a lone letter typed with its diacritics, the "ý" of "lưu ý", is a Vietnamese syllable, never dropped silently: the word is unknown to the set, reported in `unmatched`, and the answer is not high)
      const modifier = !noModifier && MODIFIER_ADJECTIVE.has(t) && typedSpan === t && pairs.length > 1 // ("active users": a modifier of the thing named, set aside when the rest is matched (see the end of parseQuery); alone it is an ordinary word)
      const typed = !isStop(t, typedSpan) && !IGNORE.has(t) && !IGNORE_TYPED.has(typedSpan) && !modifier && (t.length > 1 || /\d/.test(t) || (accent && pairs.length > 1))
      if (typed) {
        addTerm(t, 1, true)
        unit.literal = true
        unit.words = [t]
        unit.kebab = t
        literal.push(t)
        // a word only the glossary knows is known as typed: "rồng" is not "rộng" just because both strip to "rong"
        const known = voc.known.has(stem(t)) && !voc.phraseOnly.has(stem(t)) && !(voc.glossOnly.has(stem(t)) && typedSpan !== t && !voc.glossDia.has(typedSpan))
        // ACCENTS ARE INFORMATION: a word typed with diacritics that no table key, glossary phrase or glossary word spells that way is a Vietnamese word this set does not have, even when its
        // stripped form is the name of something else ("đúng" is not "dừng", "máy" is not "mây", "bán" is not "ban"): it is reported as typed, never answered through the other word.
        const accentUnknown = accent && !syn && !gl && !voc.glossDia.has(typedSpan) && !STATUS_WORD.has(t) && !STATE.has(t) && !STATUS_TYPED.has(typedSpan) && !FUNC_KEYS.has(stemKey(t))
        unit.unknown = (!syn && !/^\d+$/.test(t) && !known && !STATUS_WORD.has(t) && !STATE.has(t)) || accentUnknown
        unit.syllable = accent && !syn && !gl // typed with diacritics and only a syllable of some glossary phrases: no phrase, key or word of its own
        // a word only the glossary's phrases contain ("điều", "hướng", "chính" of "menu điều hướng chính") is a syllable of a phrase, not a concept the query depends on: a third in the coverage
        unit.weak = !syn && !unit.unknown && voc.glossOnly.has(stem(t)) && !voc.phraseOnly.has(stem(t))
      } else if (!syn) {
        if (IGNORE.has(t) || IGNORE_TYPED.has(typedSpan) || modifier) ignoredWords.push(typedSpan)
        if (modifier) { modifierSeen = true; activeStatus = typedSpan; activeAfter = units.length > 0 } // ("active bookmark" and "bookmark active" are read the same way: the word is set aside, and the note `state_not_drawn` says what that means for the icon)
        continue
      }
    }
    unit.locative = locative
    unit.place = unitPlace // the noun of a place phrase ("in the contact list"): where the thing is, never the object of a combined icon (mail-search)
    unit.hit = hit
    unit.phrase = hit > 1 && Boolean(syn)
    // A stop word that a synonym key also claims ("trong" = in / "trống" = empty, "nha", "like") is a function word when it is typed bare, which is how a sentence has it:
    // minor while the query has other content, the content itself when it stands alone. Typed with its diacritics ("trống", "nhà") it is the concept.
    const likeVerb = span[0] === 'like' && hit <= 1 && (toks[at - 1] === 'to' || LIKE_NEXT.has(toks[at + 1]) || (at === 0 && typedPairs.length <= 3 && !framed.framed && Boolean(toks[1]) && !STOP.has(toks[1])))
    const stopWord = hit <= 1 && Boolean(syn) && STOP.has(span[0]) && typedSpan === span[0] && !likeVerb && !viVerb
    // (a function word typed with diacritics that are not the word's own spelling, "khủng" of "khủng long" (dinosaur) is not the container "khung", is no function word: accents are information)
    const funcWord = FUNC_KEYS.has(stemKey(unit.text)) && (typedSpan === unit.text || normalize(typedSpan) === typedSpan || !VI_SPELL.has(unit.text) || VI_SPELL.get(unit.text).some((sp) => sp.join(' ') === typedSpan))
    unit.functional = stopWord || funcWord || (DIRECTION.has(unit.text) && (POSITION.has(toks[i - (hit || 1) - 1] ?? '') || POSITION.has(toks[i] ?? '')))
    // (a state or status word typed with other diacritics than the word the table means: "tất" is not the "tắt" (off) of STATE, "lời" is not the "lỗi" (error) of STATUS_FAMILIES)
    const otherAccent = hit <= 1 && accent && VI_SPELLED[span[0]] !== undefined && VI_SPELLED[span[0]] !== typedSpan
    unit.state = otherAccent || (accent && !VI_STATE_WORDS.has(span[0])) ? null : STATE.get(unit.text) ?? STATE.get(stem(unit.text)) ?? null
    // a status word (success, error, warning, info, loading, empty): the head of a status request, see STATUS_FAMILIES
    // (a phrase that ends in one, "payment success", "upload fails", is that status of the thing: its own list names the icons)
    unit.status = unit.functional || otherAccent ? null : STATUS_WORD.get(unit.text) ?? STATUS_WORD.get(stem(unit.text)) ?? STATUS_TYPED.get(typedSpan)
      ?? (hit > 1 && syn ? STATUS_WORD.get(span.slice(-2).join(' ')) ?? STATUS_WORD.get(span[span.length - 1]) ?? STATUS_WORD.get(stem(span[span.length - 1])) ?? (span.length > 2 ? STATUS_WORD.get(span.slice(0, 2).join(' ')) : undefined) ?? STATUS_WORD.get(span[0]) : undefined) ?? null
    if (unit.status && unit.status.id !== 'empty') unit.locative = false // a status after a direction word ("tải ảnh lên THẤT BẠI") is the result, not the place the thing goes
    unit.statusOwn = Boolean(unit.status) && (STATUS_WORD.has(unit.text) || STATUS_WORD.has(stem(unit.text)) || STATUS_TYPED.has(typedSpan)) // the status word itself ("thành công"), not a phrase that ends in one
    // an action word, or a phrase that starts with one ("gửi tin nhắn", "nút gửi"); "saved", "đã lưu" are states
    const core = hit > 1 ? span.slice(Math.max(0, span.findIndex((t) => !STOP.has(t)))) : span // a phrase's leading "nút" is not its verb
    const actionKey = [unit.text, stemKey(unit.text), ...(hit > 1 ? [core.slice(0, 2).join(' '), `${core[0]} ${core[core.length - 1]}`, core[0]] : [])].find((k) => k && ACTION.has(k))
    // (a phrase that carries a state word, "upload failed", names the state of the thing, not the control)
    unit.action = unit.functional || (unit.state && !ACTION.get(actionKey)?.short) || pastCtx || !actionKey || (ACTION_TYPED[actionKey] && typedSpan !== ACTION_TYPED[actionKey]) || (hit > 1 && span.some((t) => STATE.has(t))) ? null : ACTION.get(actionKey)
    unit.actionKey = actionKey
    // "tải ảnh lên TRANG CÁ NHÂN": what follows a verb phrase that ends in its direction word is where the thing goes
    if (unit.action && hit > 1 && (span[span.length - 1] === 'len' || span[span.length - 1] === 'xuong')) locLeft = 2
    units.push(unit)
  }
  // A one-letter modifier syllable ("ô" of "ô tìm kiếm", "ô nhập liệu") in front of a phrase that is otherwise fully matched is set aside and reported in `ignored`; in front of anything else it stays an unknown word.
  if (units.length > 1 && units[0].at === 0 && units[0].to === 1 && VI_MODIFIER_SYLLABLES.has(units[0].typed) && units.slice(1).every((u) => !u.unknown && !u.syllable)) {
    ignoredWords.push(units[0].typed)
    literal.shift()
    units.shift()
  }
  // With other content in the query, functional and state units are minor: they weigh little, need no coverage and are never "unmatched".
  // A query made only of such words ("add user", "settings") keeps them as its content.
  // A SHORT FORM is the supported way to ask: at most three things, no request frame ("delete photo", "xóa bài viết", "báo cáo bình luận"). Its verb is read as the control of the object
  // after it, which a long request does not always say. (Counted in units, so a Vietnamese noun of two syllables is one thing.)
  const shortForm = !framed.framed && joined === framed.pairs && units.length <= 3 && typedPairs.length <= 5
  for (const u of units) if (u.action?.short && !shortForm) { u.action = null; u.actionKey = undefined }
  // A navigation verb followed by a destination the tables know ("mở cài đặt ứng dụng", "go to settings"): the destination is the answer. The verb weighs little (it still lets folder-open
  // win for "open folder") and the destination's own functional words ("cài đặt", "settings", "user") are content, not frame; "mở" or "open" alone, or before words nobody knows, stays the query.
  if (units[0]?.nav && units.slice(1).some((u) => !u.unknown)) {
    units[0].functional = true
    for (const u of units.slice(1)) if (u.functional && FUNC_KEYS.has(stemKey(u.text)) && Object.values(u.pref).some((l) => l.length)) u.functional = false
  }
  // A verb that is also a noun is the control only when no other action word is ("download the monthly report" is a download) and nothing but frame words stands before it
  // ("pie chart report" is a report, "report this user" is the control); of two such verbs ("trả lời bình luận") the first is the control.
  if (units.some((u) => u.action && !u.action.soft)) for (const u of units) if (u.action?.soft) { u.action = null; u.actionKey = undefined }
  // (an English one is followed by an article or a preposition: "report this user", "comment on a post", "pin the message"; "report pie chart" is a noun phrase)
  for (const [k, u] of units.entries()) {
    if (!u.action?.soft) continue
    // (a short "verb object" at the head of the query, "report comment", "pin message", "like photo", is the control as well; "comment count" or "pin code" is a noun phrase the tables spell as a phrase)
    const next = units[k + 1]
    const headVerb = shortForm && k === 0 && Boolean(next) && next.at === u.to && !next.unknown && (!next.action || next.action.soft) && !next.functional && !next.state
    const bare = !ACTION_VI.has(u.actionKey) && !headVerb && !(ARTICLE.has(toks[u.to]) || SOFT_NEXT.has(toks[u.to]))
    if (bare || units.slice(0, k).some((x) => !x.minor && !x.functional && !x.state && !x.unknown)) { u.action = null; u.actionKey = undefined }
  }
  for (const u of units.filter((x) => x.action?.soft).slice(1)) { u.action = null; u.actionKey = undefined }
  // a verb whose control is another intent's list ("report" the control is the flag, the list of "báo cáo") scores with that list
  for (const u of units) if (u.action?.pick) for (const p of packs) if (PREFERRED[p.id]?.[u.action.pick]?.length) u.pref[p.id] = PREFERRED[p.id][u.action.pick]
  // A word with several meanings (AMBIGUOUS): alone it stays open (the search answers every sense, with a note); next to other words it is the sense whose cue words they are, else the first sense.
  for (const u of units) {
    const amb = AMBIG.get(stemKey(u.text))
    if (!amb || (u.functional && !(units.length === 1 && STOP.has(u.text)))) continue
    // (alone it stays open, unless a cue word the tables set aside as a modifier is the only other word: "monthly report" is the report document, not an open question)
    if (units.length === 1 && !amb.senses.some((sn) => ignoredWords.some((w) => sn.cues.includes(normalize(w))))) { u.ambiguous = amb; continue }
    const around = units.filter((x) => x !== u)
    const cueUnits = (sn) => around.filter((x) => sn.cues.some((c) => (c.includes(' ') ? x.text.includes(c) : x.text.split(' ').includes(c))))
    // (a cue word the tables set aside as a modifier, "monthly" of "download the monthly report", still says which report it is)
    const named = amb.senses.find((sn) => cueUnits(sn).length || ignoredWords.some((w) => sn.cues.includes(normalize(w))))
    // (in a long request without a cue the word keeps being read as before: the other words name the thing)
    if (!named && !shortForm) continue
    const sense = named ?? amb.senses[0]
    u.sense = sense
    // the words that name the sense ("sales", "document", "doanh thu") say which report it is; they are not a second thing to draw
    for (const x of cueUnits(sense)) x.cue = true
    // the word is now one meaning: only that meaning's icons answer it (the icon that is literally named "pin" or "note" is one meaning of the word, not the evidence for the other)
    u.terms = []; u.literal = false; u.words = []; u.kebab = ''; u.spanWords = null; u.gloss = null
    for (const p of packs) {
      const list = PREFERRED[p.id]?.[sense.key]
      if (list) { u.pref[p.id] = list; u.noIcon[p.id] = list.length === 0 }
    }
    if (sense !== amb.senses[0]) { u.action = null; u.actionKey = undefined } // the noun sense ("report document", "báo cáo doanh thu"): not the control
  }
  const hasContent = units.some((u) => !u.functional && !u.state)
  for (const u of units) u.minor = hasContent && Boolean((u.functional || u.state) && !(u.action && !u.functional))
  for (const u of units) if (u.cue) u.minor = true
  // an objectFirst status ("empty cart", "giỏ hàng trống") only qualifies the object next to it; alone it is the query
  if (units.some((u) => !u.minor && !u.status && !u.unknown && !u.functional)) for (const u of units) if (u.status?.objectFirst && u.statusOwn) u.minor = true
  // A sentence whose main clause has a status word: the status is the head, the frame noun beside it and the subordinate clause are context (STATUS_FAMILIES).
  let subAt = -1
  for (let k = 1; k < toks.length; k += 1) if (SUBORD.has(toks[k]) || SUBORD2.has(`${toks[k]} ${toks[k + 1]}`)) { subAt = k; break }
  // In a short form a status word makes the control word beside it a noun, not the control: "upload warning", "lỗi tải lên" are the warning / error OF the upload, not the upload.
  if (shortForm && units.some((u) => u.status && !u.status.objectFirst && !u.locative && !u.functional)) for (const u of units) if (u.action && !u.status) { u.action = null; u.actionKey = undefined }
  // (a clause that states the thing's own state, "show a warning when the battery is LOW", names the icon itself: battery-low; that sentence is read as it always was)
  const clauseState = subAt >= 0 && units.some((u) => u.at >= subAt && u.state?.nouns)
  // (a control word in the main clause, "chỉnh sửa thông tin cá nhân", "save the error log": the sentence is about that control, not a status)
  // (a RESULT word at the end of the request, "upload photo failed", "tải ảnh lên thất bại", is the result OF that control: the control is then the thing, not the head; "save the error log" has a noun after the word)
  const resultAt = units.find((u) => u.status?.result && !u.locative && units.every((x) => x.at <= u.at || x.minor || x.functional || x.locative))?.at ?? -1
  const mainAction = units.some((u) => u.action && (subAt < 0 || u.at < subAt) && !(resultAt > u.at))
  // (a main-clause noun whose own first pick already names the thing in a state, "cảnh báo PIN YẾU" -> battery-low, is the answer the sentence names: it is read as it always was)
  const stateful = units.some((u) => !u.minor && !u.status && Object.values(u.pref)[0]?.[0]?.split('-').some((t) => STATE_NAME_TOKENS.has(t)))
  const mainStatus = (sentence || shortForm || units.some((u) => STATUS_FRAME.has(u.text))) && !clauseState && !mainAction && !stateful ? units.find((u) => u.status && !u.status.objectFirst && (subAt < 0 || u.at < subAt) && !u.locative) : undefined
  if (mainStatus) {
    // a phrase that starts or ends in a status word ("payment success", "lỗi kết nối") is the head too, with its own list of icons (no extra weight: the list already says what it means)
    mainStatus.head = true
    if (mainStatus.at === resultAt) for (const u of units) if (u.action && u.at < resultAt) { u.action = null; u.actionKey = undefined }
    mainStatus.minor = false
    mainStatus.statusPhrase = mainStatus.phrase && !mainStatus.statusOwn
    for (const u of units) {
      if (u === mainStatus) continue
      if (subAt >= 0 && u.at >= subAt) { u.sub = true; u.locative = true; u.action = null; u.actionKey = undefined } else if (STATUS_FRAME.has(u.text)) { u.minor = true; u.frame = true }
    }
  }
  const failure = units.some((u) => u.status?.failure || (u.state && u.state === STATE.get('fail')))
  // an ACTION beside an object noun ("send a message", "save the document"): the sentence names a control and what it acts on
  // "close friends list", "share price chart": an English action word followed directly by two content words (no article, no preposition) is part of a noun compound, not a control
  units.forEach((u, k) => {
    const [a, b] = [units[k + 1], units[k + 2]]
    const plain = (x) => x && x.at === (x === a ? u.to : a.to) && !x.state && !x.action && !x.unknown
    if (u.action && !ACTION_VI.has(u.actionKey) && plain(a) && plain(b)) u.compound = true
  })
  // (a negation crosses the thing out instead: "no search results" is search-slash, not the search icon)
  // (a short "verb object" ("delete photo", "xóa ảnh") is the same reading: exactly one action word and at least one object noun)
  const shortAction = shortForm && units.filter((u) => u.action).length === 1
  const withObject = (sentence || shortAction) && !units.some((u) => u.minor && u.state?.order) && units.some((u) => u.action) && units.some((u) => !u.minor && !u.action && !u.state && !u.unknown)
  for (const u of units) u.actionW = withObject && u.action ? ACTION_W : 1
  // VIETNAMESE COMPOUNDS. "con cá heo" (dolphin) is not "cá" (fish) and "heo" (pig): two single syllables that stand side by side, each answered by an icon of its own, with no icon and no known phrase
  // that covers them together, are not evidence of either (searchWithConfidence checks the top icon). Verbs and their object ("xem ảnh") are two things, not one compound.
  const compoundPairs = []
  if (typedPairs.some((pr) => pr[1] !== pr[0])) {
    const plain = (x) => !x.minor && !x.functional && !x.state && !x.status && !x.action && !x.unknown && !x.nav && !x.sense
    const word = (x) => x.to - x.at === 1 && plain(x) && x.literal && !VI_VERBS.has(x.text) && !VI_PREPOSITIONS.has(x.text)
    // ("con cá": the classifier "con" and its noun are one unit, the noun is what stands beside the next syllable)
    const classed = (x) => x.to - x.at === 2 && plain(x) && VI_CLASSIFIERS.has(x.text.split(' ')[0]) && x.typed.includes(' ')
    // (syllables that only occur inside longer glossary phrases and stand side by side, "điều hướng" of "menu điều hướng", are the tail of a phrase this pack may not have: not a compound of two nouns)
    const weakRun = (k) => units.filter((x, j) => Math.abs(j - k) === 1 && x.weak && !x.minor && (j < k ? x.to === units[k].at : x.at === units[k].to)).length > 0
    for (let k = 0; k + 1 < units.length; k += 1) {
      if (units[k].to !== units[k + 1].at || !word(units[k + 1])) continue
      if ((units[k].weak && weakRun(k)) || (units[k + 1].weak && weakRun(k + 1))) continue
      if (word(units[k])) compoundPairs.push([units[k], units[k + 1], units[k].typed])
      else if (classed(units[k])) compoundPairs.push([units[k], units[k + 1], units[k].typed.split(' ').slice(1).join(' ')])
    }
  }
  // An unknown word is never forgiven: it is the thing this set has no concept for, or a word of the request that nobody can tell from the head, and it makes the answer not confident (`unmatched`).
  // The only words left out of the answer on purpose are the explicit shared lists: IGNORE (adjectives that never change the icon: colours, sizes, how often) and UI_CONTAINERS (the popup, banner or
  // indicator a message sits in), both reported in `ignored` so the answer says what was set aside. A head noun is never in them.
  const content = units.filter((u) => !u.minor)
  // NEGATED THING BY CONSTRUCTION ("video camera off", "no list", "bell simple disabled"): when the words that are not negation words spell an icon's own name, that icon's crossed-out
  // variant is the answer (promoteCrossed). Read from every typed word, the ones the tables set aside included ("simple" of Phosphor's bell-simple).
  let negRest = null
  {
    // (token by token: the negation word may sit inside a phrase the tables know, "camera off")
    // (read from the words before the split verbs were joined: the "đi" of "bàn di chuột" is a word of the phrase, not the particle of "tắt ... đi")
    const all = framed.pairs
    const ws = all.map((pr) => pr[0])
    const neg = ws.map((t, k) => (Boolean(STATE.get(t)?.order) && !(VI_SPELLED[t] !== undefined && all[k][1] !== t && all[k][1] !== VI_SPELLED[t]) && !(all[k][1] !== t && !VI_STATE_WORDS.has(t))) || (t === 'khong' && ws[k + 1] === 'co') || (t === 'co' && ws[k - 1] === 'khong'))
    if (neg.some(Boolean)) {
      // (an article or the word "icons" is dropped, unless the words as typed spell an icon's own name: "a b" and "icons" of Tabler, "icons off" is icons-off)
      const restAll = ws.filter((t, k) => !neg[k])
      const spelledBy = (list) => list.length > 0 && packs.some((p) => p.byName.has(list.join('-')) || nameByGlued(p, list.join('')))
      // (the frame was already stripped from `ws`: the words as typed are tried first, so the "icons" of "no icons" is still there)
      const restTyped = allToks.filter((t) => !STATE.get(t)?.order)
      const rest = spelledBy(restTyped) ? restTyped : spelledBy(restAll) ? restAll : ws.filter((t, k) => !neg[k] && !ARTICLE.has(t) && !ICON_WORD.has(t))
      // (a request that is itself a key of the tables with a list for this pack, "không thích", "tắt máy": the pack's data answers it; the glossary-phrase reading below leaves it alone)
      if (rest.length) negRest = { words: rest, content: rest.filter((t) => !STOP.has(t)), wholeKey: packs.some((p) => PREFERRED[p.id]?.[synLookup(all)?.key]?.length), keyName: all.length >= 2 ? synLookup(all)?.key ?? null : null }
    }
  }
  // "<name> app" / "ứng dụng <name>": a product name, which this set (no brand logos) cannot draw.
  // (a brand name is read from the words as typed: "linked in" is not "link in", the inflection and spelling repairs above are for the other words)
  const brandToks = tokenPairs(query).map((pr) => pr[0])
  const brandHits = brandHitsOf(brandToks, packs)
  const appish = toks.some((t, i) => t === 'app' || t === 'application' || (t === 'ung' && toks[i + 1] === 'dung'))
  const parsed = { raw: query, units, content, literal, brand, appish, sentence, withObject, failure, corrected, kebab: literal.join('-'), exactNames: exactNames(query, packs), misnamed: misnamedWhole(query, packs), negated, activeStatus: activeStatus && content.length === 1 ? activeStatus : null, activeAfter: Boolean(activeStatus && content.length === 1 && activeAfter), brandHits, brandJoined: joinedBrand(brandToks, packs, brandHits), words: framed.pairs.length, compoundPairs, shortForm, negRest, accented: queryAccented, unmatched: [...new Set(content.filter((u) => u.unknown).map((u) => u.typed || u.text))], ignored: [...new Set([...ignoredWords, ...units.filter((u) => u.minor && UI_CONTAINERS.has(u.text)).map((u) => u.typed || u.text)])] }
  // A modifier word ("active" of "active users") is set aside only when the rest of the request is matched, like the "ô" of "ô tìm kiếm": next to a word this set does not know it is an ordinary word
  // (reported once, in `unmatched`, never also in `ignored`), so the request is read again with the modifier list switched off.
  if (modifierSeen && (!content.length || content.some((u) => u.unknown || u.syllable || Object.values(u.noIcon ?? {}).some(Boolean)))) return parseQuery(query, packs, { noModifier: true })
  return parsed
}

/** The whole query, typed with hyphens or with spaces, is an icon's name: pack id -> that name. It is the answer, before any word of the query is read as a function word, a stop word or a decoration. */
function exactNames(query, packs) {
  const kebab = String(query).trim().toLowerCase().split(/[\s_-]+/).join('-')
  const out = {}
  // (an icon whose name is a common intent but draws something else, MISLEADING, is not the answer to its own name: the icon of the common meaning is, and the named icon follows it)
  if (kebab) for (const p of packs) if (p.byName.has(kebab)) out[p.id] = MISLEADING[p.id]?.[kebab]?.use[0] ?? kebab
  return out
}
/** pack id -> the misleading icon the whole query names ("delete"): its `use` icon is forced first, the named icon follows it directly. */
function misnamedWhole(query, packs) {
  const kebab = String(query).trim().toLowerCase().split(/[\s_-]+/).join('-')
  const out = {}
  if (kebab) for (const p of packs) if (p.byName.has(kebab) && MISLEADING[p.id]?.[kebab]) out[p.id] = kebab
  return out
}

/** A pack's brand logos: icons with a `logo` name token (or of the `brands` category), by brand key ("stack-overflow") and by the glued key ("stackoverflow"). */
const brandMaps = new WeakMap()
function brandMap(pack) {
  let m = brandMaps.get(pack)
  if (m) return m
  m = new Map()
  // a brand glyph the catalog marks (Solar `figma`: its own tags say "figma logo"; a fruit named like a brand is not one, see tools/emit/skill/brand.mjs)
  for (const name of pack.brandGlyphs ?? []) for (const k of new Set([name, name.replace(/-/g, '')])) m.set(k, name)
  for (const icon of pack.icons) {
    const ts = icon.name.split('-')
    if (!ts.includes('logo') && !icon.categories.includes('brands')) continue
    // (a pack that files its logos as `brand-<name>`, Tabler: the leading `brand` is the marker, the brand is the rest)
    const key = ts.filter((t, i) => t !== 'logo' && !(i === 0 && t === 'brand' && ts.length > 1 && icon.categories.includes('brands'))).join('-')
    if (!key) continue
    for (const k of new Set([key, key.replace(/-/g, '')])) if (!m.has(k) || icon.name.length < m.get(k).length) m.set(k, icon.name)
  }
  brandMaps.set(pack, m)
  return m
}

/** A logo of the pack: the same rule brandMap reads: a `logo` name token, the `brands` category, or a brand glyph the catalog marks. */
const isBrandIcon = (pack, name) => {
  const icon = pack?.byName.get(name)
  return Boolean(icon) && (pack.brandGlyphs.includes(name) || name.split('-').includes('logo') || icon.categories.includes('brands'))
}

/** The brand named inside a longer sentence that carries a brand marker: the window of words (up to three) closest to the marker that is a brand key of the pack. */
function brandInSentence(toks, pack, marker) {
  const marks = toks.map((t, i) => (marker(t) || (t === 'thuong' && toks[i + 1] === 'hieu') ? i : -1)).filter((i) => i >= 0)
  const map = brandMap(pack)
  let best = null
  for (let i = 0; i < toks.length; i += 1) {
    for (let n = Math.min(3, toks.length - i); n >= 1; n -= 1) {
      const win = toks.slice(i, i + n)
      if (win.some((t) => BRAND_FILLER.has(t) || STOP.has(t) || t === 'hieu')) continue
      const key = win.join('-')
      const name = map.get(key) ?? map.get(key.replace(/-/g, ''))
      if (!name) continue
      const dist = Math.min(...marks.map((m) => (m < i ? i - m : m - (i + n - 1))))
      // a lone letter ("x") or a function word is a brand only right next to the marker ("x logo", "logo of x")
      if ((n === 1 && (win[0].length < 2 || FUNC_KEYS.has(stemKey(win[0])))) && dist > 2) continue
      if (!best || dist < best.dist || (dist === best.dist && n > best.n)) best = { dist, n, name }
    }
  }
  return best?.name
}

/**
 * A brand request ("logo facebook", "facebook logo", "thương hiệu facebook", "facebook icon") in a pack that has that brand's logo: pack id -> logo icon.
 * An "icon" request (no logo / brand word) for a word that is also an icon of the pack ("square icon") is that icon, not a brand request.
 */
function brandHitsOf(toks, packs) {
  const out = {}
  for (const p of packs) {
    const marker = (t) => BRAND_MARK.has(t) && !p.byName.has(t)
    const explicit = toks.some(marker) || toks.some((t, i) => t === 'thuong' && toks[i + 1] === 'hieu')
    const weak = toks.some((t, i) => t === 'icon' || t === 'icons' || (t === 'bieu' && toks[i + 1] === 'tuong'))
    if (!explicit && !weak) {
      // A brand name typed with spaces ("open ai", "stack overflow", "google drive") is that brand's logo, with no marker word: two or more words that spell a brand key of the pack, unless the pack names an
      // icon the same way. (One word is not read this way: "apple" is also a fruit, see the brand_lookalike note.)
      const core = brandCore(toks)
      if (core.length < 2) continue
      const key = core.join('-')
      const name = brandMap(p).get(key) ?? brandMap(p).get(key.replace(/-/g, ''))
      // (the typed words are the pack's own icon name, "stack overflow" of `stack-overflow`: the exact-name rule answers; a pack whose logo IS the glued name, Bootstrap `linkedin`, answers "linked in" with it)
      if (name && !p.byName.has(key) && (!p.byName.has(key.replace(/-/g, '')) || p.byName.get(key.replace(/-/g, '')) && name === key.replace(/-/g, ''))) out[p.id] = name
      continue
    }
    const rest = toks.filter((t) => !BRAND_FILLER.has(t) || (BRAND_MARK.has(t) && p.byName.has(t)))
    if (!rest.length) continue
    const key = rest.join('-')
    let name = brandMap(p).get(key) ?? brandMap(p).get(key.replace(/-/g, ''))
    // (the singular of a generic brand word with a brand marker, "thread logo", is the plural-named logo, `threads-logo`: BRAND_GENERIC lists the plural)
    if (!name && explicit && BRAND_GENERIC.has(`${key}s`)) name = brandMap(p).get(`${key}s`)
    // a brand request inside a sentence ("linkedin logo for the profile page"): the brand next to the marker names the logo, whatever else the sentence says
    if (!name && explicit) name = brandInSentence(toks, p, marker)
    if (!name || (!explicit && p.byName.has(key))) continue
    out[p.id] = name
  }
  return out
}

/**
 * A brand name typed apart ("linked in", "you tube", "open ai") that the searched packs ship no logo of, though another pack does: the glued key of two or more words (no marker word) is a brand key of ANY pack
 * (BRAND_ANY). Returns the glued name, or null. The pack answers it with its ordinary icons at most at medium, with a note that it has no such logo (see searchWithConfidence).
 */
/** The glued brand key a query spells apart ("solid js", "thin giverse": a request of two or more words, no marker word, that is a brand key of ANY pack), or null. */
function typedApartBrand(toks) {
  if (toks.length < 2 || toks.some((t) => BRAND_MARK.has(t) || t === 'icon' || t === 'icons')) return null // (a marker word makes it a brand request already: brandHitsOf, q.brand)
  const core = brandCore(toks)
  if (core.length < 2) return null
  const glued = core.join('')
  return BRAND_ANY.has(glued) ? glued : null
}
/** The words of a brand typed apart without a trailing companion word ("you tube video" -> "you tube"); the words as they are when there is none or the rest would be one word. */
function brandCore(toks) {
  return toks.length >= 3 && BRAND_COMPANION.has(toks[toks.length - 1]) ? toks.slice(0, -1) : toks
}
const nameWords = new WeakMap()
/** The words the icon names of a pack are made of ("cake" of `cake-slice`, "square" of `square-dashed`): an ordinary word of the pack. (The words of its logos' names are the brands', not ordinary words.) */
function nameWordsOfPack(p) {
  let s = nameWords.get(p)
  // (an icon the pack lists as misleading draws something other than its name says, `youtube-searched-for` is a magnifier: its words are no ordinary words of the pack, "you tube" is still the brand typed apart)
  if (!s) { s = new Set(p.icons.filter((i) => !isBrandIcon(p, i.name) && !MISLEADING[p.id]?.[i.name]).flatMap((i) => i.name.split('-'))); nameWords.set(p, s) }
  return s
}
function joinedBrand(toks, packs, hits) {
  if (Object.keys(hits).length) return null
  const glued = typedApartBrand(toks)
  if (!glued || packs.some((p) => brandMap(p).has(glued))) return null
  // The pack answers the ordinary word: it has an icon named like the glued word ("blue tooth" is `bluetooth`, "mark down" is `markdown`) or the glued word is one of the words its icon names are made of
  // ("snow flake", "cake", "square"). Then the typed-apart reading does not apply: no demotion, no "not the brand's mark" note.
  if (packs.some((p) => p.byName.has(glued) || nameByGlued(p, glued) || nameWordsOfPack(p).has(glued))) return null
  if (Object.keys(exactNames(brandCore(toks).join('-'), packs)).length) return null
  return glued
}

// ------------------------------------------------------------------- search
/** stemKey(normalised phrase) -> Set of the phrase's spellings with diacritics, for one icon. */
function glossIndex(icon) {
  const m = new Map()
  for (const rec of glossRecords(icon)) {
    let set = m.get(rec.key)
    if (!set) m.set(rec.key, (set = new Set()))
    set.add(rec.kp)
  }
  return m
}

function buildIndex(pack) {
  const set = (arr) => new Set(arr.flatMap(words).map(stem))
  const catTags = Object.fromEntries(Object.entries(pack.categories).map(([c, t]) => [c, set(t)]))
  const glossDf = new Map() // glossary word -> number of icons whose phrases contain it
  const glossDfDia = new Map() // the same with diacritics kept: "khói" and "khối" are two words
  const nameTokDf = new Map() // name token -> number of icons whose name has it (a former name that is also the first word of a family: ball -> ball-basketball, ball-baseball, ...)
  const owners = new Map() // stemKey of a glossary phrase -> the icons that carry it (the noun of a phrase no preferred list names)
  // (one pass over the glossary: the sets of an icon's phrase words are made once and serve both the counts and the icon's own entry)
  const perIcon = pack.icons.map((icon) => {
    const recs = glossRecords(icon)
    const glossWords = new Set(recs.flatMap((r) => r.stems))
    const glossDia = new Set(recs.flatMap((r) => r.kpWords))
    for (const t of glossWords) glossDf.set(t, (glossDf.get(t) ?? 0) + 1)
    for (const w of glossDia) glossDfDia.set(w, (glossDfDia.get(w) ?? 0) + 1)
    for (const t of new Set(icon.name.split('-').map(stem))) nameTokDf.set(t, (nameTokDf.get(t) ?? 0) + 1)
    for (const r of recs) { let list = owners.get(r.key); if (!list) owners.set(r.key, (list = [])); list.push(icon.name) }
    return { glossWords, glossDia, recs }
  })
  pack.index = pack.icons.map((icon, n) => ({
    icon,
    nameToks: icon.name.split('-').map(stem),
    glued: icon.name.replace(/-/g, ''),
    alias: set(icon.aliases),
    former: set(icon.formerNames),
    formerKeys: new Set(icon.formerNames.map((f) => words(f).join(' '))),
    tags: set(icon.tags),
    use: set(icon.useCases),
    cat: new Set(words(icon.category).map(stem)),
    gloss: glossIndex(icon),
    glossText: `| ${perIcon[n].recs.map((r) => r.ws.join(' ')).join(' | ')} |`, // the icon's glossary phrases as plain words: "| tải lên đám mây | ... |"
    glossWords: perIcon[n].glossWords,
    glossDf,
    glossDfDia,
    nameTokDf,
    owners,
    glossDia: perIcon[n].glossDia,
    catTags: catTags[icon.category] ?? new Set(),
  }))
}

function lev(a, b, max = 99) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i]
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

/** @returns {{score:number, cov:number, ev:number}} ev = strength of the best single piece of evidence */
const FAMILY_MIN = 3
const sharedFormerWord = (ix, key) => !key.includes(' ') && ix.nameToks.includes(stem(key)) && (ix.nameTokDf.get(stem(key)) ?? 0) - 1 >= FAMILY_MIN
function scoreEntry(ix, q, packId) {
  const { icon } = ix
  const name = icon.name
  // The query IS this icon: its exact name (typed with hyphens or spaces), or a brand request for the logo this pack has. Nothing else in the query is read.
  if (q.exactNames?.[packId] === name) return { score: FORCED_EXACT, cov: 1, ev: 100, hitIdx: [], strong: true, nameExact: true, echo: 0, forced: true }
  if (q.brandHits?.[packId] === name) return { score: FORCED_BRAND, cov: 1, ev: 100, hitIdx: [], strong: true, nameExact: true, echo: 0, forced: true, brand: true }
  const nameHit = new Set()
  const contentHit = new Set() // name tokens hit by content units (not by functional / state words)
  const objHit = new Set() // name tokens hit by the object nouns of a sentence (content units that are not the action)
  let total = 0
  let contentTotal = 0
  let hits = 0
  let ev = 0
  const hitIdx = []
  const unitHit = []
  const unitEv = [] // per unit: its strongest piece of evidence
  const echoed = new Map() // query word -> in how many icons' glossary phrases it occurs, for the words whose only evidence in this icon is a weak glossary-word echo
  let named = false // some multi-word unit of the query spells exactly this icon's name ("pie chart" -> pie-chart)
  let strong = false // evidence that names the icon (whole name, alias, preferred synonym, glossary phrase), not just a shared word
  let nameExact = false // the query spells this icon's own name ("document" -> document), whatever the pack prefers for the word
  // A word typed with diacritics whose stripped form is an English name or tag is a false friend ("cúp" -> cup-soda), unless this icon's own
  // glossary spells the word that way: for this icon it is then a weak echo, never a hit.
  const falseFriend = (u) => u.accent && !ix.glossDia.has(u.typed)
  const wholeName = q.kebab && q.units.every((u) => u.literal && !falseFriend(u)) && (name === q.kebab || ix.glued === q.kebab.replace(/-/g, ''))
  for (const [ui, unit] of q.units.entries()) {
    let uTotal = 0
    let uHit = false
    let uBest = 0 // the strongest single piece of evidence this unit found in this icon
    const friend = falseFriend(unit)
    // (the icons that carry the phrase itself: the pack's picks for it, and the icons whose glossary has the phrase as a run of words, "tải lên đám mây" for "đám mây")
    const carriesPhrase = unit.hit > 1 && ((unit.pref[packId] ?? []).includes(name) || ix.glossText.includes(` ${unit.text} `))
    for (const { t, w, accent, tAccent, phrase } of unit.terms) {
      let best = 0
      // CONSUMED by the longer phrase it is typed in: a syllable of "đồng bộ" is not the currency "đồng": it finds no icon through a name, an alias or a tag, not even an icon whose own glossary spells it.
      // The icons that carry the phrase itself (the pack's picks for it, a glossary with the phrase as a run of words) keep every syllable as before.
      const consumed = phrase && tAccent && !carriesPhrase
      if (consumed) {
        // (name, alias and tag evidence is none)
      } else if ((accent && friend) || (tAccent && !ix.glossDia.has(tAccent))) {
        // weak echo only: no name token is hit, nothing is strong, and the word does not cover part of the query
        if (ix.nameToks.includes(t) || (t.length >= 5 && ix.nameToks.some((nt) => nt.startsWith(t))) || ix.alias.has(t) || ix.former.has(t) || ix.tags.has(t) || ix.use.has(t) || ix.cat.has(t) || ix.catTags.has(t)) {
          uTotal += FALSE_FRIEND_W * w
        }
      } else {
      ix.nameToks.forEach((nt, i) => {
        if (nt === t) { best = Math.max(best, 10); nameHit.add(i); if (!unit.minor && !unit.head) { contentHit.add(i); if (!unit.action && !unit.place) objHit.add(i) } }
        else if (t.length >= 5 && nt.startsWith(t)) { best = Math.max(best, 5); nameHit.add(i); if (!unit.minor && !unit.head) { contentHit.add(i); if (!unit.action && !unit.place) objHit.add(i) } }
      })
      if (ix.alias.has(t)) { best = Math.max(best, 8); strong = true }
      if (ix.former.has(t)) best = Math.max(best, 6)
      if (ix.tags.has(t)) best = Math.max(best, 4)
      if (ix.use.has(t)) best = Math.max(best, 1.5)
      if (ix.cat.has(t)) best = Math.max(best, 2)
      if (ix.catTags.has(t)) best = Math.max(best, 1)
      }
      // a word of one of the icon's glossary phrases: a bit better than a tag, less when the word is everywhere ("con", "tay", "hình" are syllables, not concepts)
      let gw = 0
      let df = 0
      if (ix.glossWords.has(t)) {
        // (a word typed WITH diacritics is counted among the phrases that spell it so: "khói" is in 4 icons' phrases, the stripped "khoi" is also "khối", "khởi", "khỏi": over 60)
        // (only when that is a rare word: a common syllable keeps its stripped count, "bàn" is in many phrases and stays a syllable)
        df = ix.glossDf.get(t) ?? 0
        const exactDf = unit.literal && unit.accent ? ix.glossDfDia.get(unit.typed) : undefined
        if (exactDf !== undefined && exactDf <= ECHO_RARE) df = exactDf
        gw = df > 60 ? 1.5 : df > 20 ? 3 : 4.5
        // typed with diacritics the icon's phrases do not use ("rồng" for "rộng"): a different word that only strips to the same letters
        // (ACCENTS ARE INFORMATION: another spelling of the same letters is not even an echo)
        if (unit.literal && (unit.typed !== unit.text || q.accented) && !ix.glossDia.has(unit.typed ?? unit.text)) gw = 0
        if (unit.noIcon?.[packId] && !ix.glossDia.has(unit.typed)) gw = Math.min(gw, 1.5)
        best = Math.max(best, gw)
      }
      if (best > 0) {
        uTotal += best * w
        uBest = Math.max(uBest, best * w)
        if (!unit.minor) ev = Math.max(ev, best * w)
        // a weak glossary-word echo ("so" of "sơ đồ" for the "số" of "cửa sổ") adds a little but does not count as covering that part of the query
        if (!(gw === best && gw * w < 3)) uHit = true
        else if (!unit.minor) echoed.set(t, df) // (the syllables of one phrase are one word of the query: "đồng" and "bộ" of "đồng bộ" are not two)
      }
    }
    // Exact-name evidence dominates: a literal single-word icon beats compounds that merely mention a synonym.
    let exact = 0
    // an icon that extends a preferred name ("bell-off" of "bell") is that thing in a variant: it counts as a hit noun for state words
    const preferred = unit.pref[packId] ?? []
    const words = friend ? [] : unit.spanWords ? (preferred.length ? [] : unit.spanWords) : unit.words
    if (!unit.minor && !unit.head && !preferred.includes(name)) {
      for (const pn of preferred) {
        const pt = pn.split('-').map(stem)
        if (pt.length < ix.nameToks.length && pt.every((t, i) => ix.nameToks[i] === t)) pt.forEach((_, i) => { contentHit.add(i); if (!unit.action && !unit.place) objHit.add(i) })
        // (a pick that already wears a mark, `bag-check` for an order, names the thing without it: `bag-x` is the same bag with another mark, so the bag is a hit noun there too)
        const base = pt.length > 1 && MARK_SUF.has(pt[pt.length - 1]) && !MODSUF.has(pt[pt.length - 2]) ? pt.slice(0, -1) : null
        if (base && base.length < ix.nameToks.length && base.every((t, i) => ix.nameToks[i] === t)) base.forEach((_, i) => { contentHit.add(i); if (!unit.action && !unit.place) objHit.add(i) })
      }
    }
    const pi = preferred.indexOf(name)
    // earlier preferred names win; a curated multi-word phrase ("voice message") states the intent more precisely than a lone word that is an icon name ("record"), so it counts more
    if (pi >= 0) exact = Math.max(18, 30 - 3 * pi) * (unit.phrase ? PHRASE_W : 1)
    if (words.includes(name)) { exact = Math.max(exact, EXACT); if (!unit.minor) nameExact = true }
    if (unit.kebab && !friend && (name === unit.kebab || ix.glued === unit.kebab.replace(/-/g, ''))) { exact = Math.max(exact, EXACT); if (!unit.minor) nameExact = true; if (unit.kebab.includes('-')) named = true } // the unit spells the icon's name
    if (unit.gloss) {
      // the user typed one of the icon's glossary phrases: with the same diacritics (22) or none (20) is as good as an alias; other diacritics (a different word) only count a little
      const forms = ix.gloss.get(unit.gloss.key)
      // (typed with diacritics, or in a query typed with them: another spelling of the same letters is another word, and is not a match at all)
      if (forms) exact = Math.max(exact, forms.has(unit.gloss.typed) ? 22 : unit.noIcon?.[packId] ? 0 : unit.gloss.typedDia || q.accented ? 0 : 20)
    }
    if (unit.literal && !friend && icon.aliases.includes(unit.text)) exact = Math.max(exact, 20) // the user typed one of its alias names
    if (exact) { uHit = true; strong = true; uBest = Math.max(uBest, exact); if (!unit.minor) ev = Math.max(ev, exact) }
    if (uHit && !unit.minor) { hits += 1; hitIdx.push(ui) }
    total += (uTotal + exact) * (unit.minor ? MINOR_W : unit.locative ? LOCATIVE_W : 1) * (unit.actionW ?? 1) * (unit.head && !unit.statusPhrase ? HEAD_W : 1)
    unitHit[ui] = uHit
    unitEv[ui] = uBest
    if (!unit.minor) contentTotal += uTotal + exact
  }
  // A state word ("failed", "success", "new", "off") selects a variant of what the content names: file + failed -> file-x.
  // It beats the bare exact name (EXACT) only when the icon family really has that variant, attached to a hit noun.
  let variant = false
  let combo = false
  // A negation ("no internet", "without sound") crosses out the thing the sentence names: the nouns of the thing are the name tokens of the pack's own picks for it, so wifi-slash
  // is "no internet" although the pack's pick for "internet" is wifi-high.
  const nounStates = q.units.filter((u) => u.minor && u.state?.nouns)
  const nounUnits = []
  let firstPickVariant = false
  if (nounStates.length && ix.nameToks.some((t) => nounStates.some((u) => u.state.has(t)))) {
    for (const unit of q.content) {
      if (unit.state) continue
      const named = [...(unit.pref[packId] ?? []), ...(unit.gloss ? ix.owners.get(unit.gloss.key) ?? [] : [])]
      const nouns = new Set([...named.flatMap((n) => n.split('-').map(stem)), ...unit.words.map(stem)])
      ix.nameToks.forEach((t, i) => { if (nouns.has(t) && !nounStates.some((u) => u.state.has(t)) && !DECOR.has(t)) { contentHit.add(i); objHit.add(i); nounUnits.push(q.units.indexOf(unit)) } })
      // the crossed-out version of the pack's own first pick (bell-off of bell) is the conventional one
      const first = (unit.pref[packId]?.[0] ?? (unit.gloss ? ix.owners.get(unit.gloss.key)?.[0] : undefined))?.split('-').map(stem)
      if (first && ix.nameToks.length > 1 && ix.nameToks[0] === first[0]) firstPickVariant = true // same head word (wifi-high -> wifi-slash)
    }
  }
  if (contentHit.size) {
    for (const unit of q.units) {
      if ((unit.minor || unit.head) && unit.state && ix.nameToks.some((t, i) => !contentHit.has(i) && unit.state.has(t))) {
        total += (EXACT + 4) * unit.state.bonus + (unit.state.nouns && firstPickVariant ? VARIANT_OF_FIRST : 0); strong = true; variant = true
        // an icon that carries the status mark of a status head ("save-check" for a success) answers that head
        if (unit.head) { const ui = q.units.indexOf(unit); ev = Math.max(ev, 10); if (!unitHit[ui] && !hitIdx.includes(ui)) { hits += 1; hitIdx.push(ui); unitHit[ui] = true; unitEv[ui] = 10 } }
        // the pack's most conventional crossing-out first (wifi-slash before wifi-x)
        if (unit.state.order) total += NEG_ORDER_W * (unit.state.order.length - Math.min(...ix.nameToks.map((t, i) => (!contentHit.has(i) ? unit.state.order.indexOf(t) : -1)).filter((k) => k >= 0)))
      }
    }
  }
  // the variant carries the noun of the thing: it covers that part of the query like a name hit would
  if (variant && nounUnits.length) ev = Math.max(ev, 10)
  if (variant) for (const ui of nounUnits) if (!unitHit[ui] && !hitIdx.includes(ui)) { hits += 1; hitIdx.push(ui); unitHit[ui] = true; unitEv[ui] = 10 }
  // An ACTION applied to an object of the sentence ("upload a file to the cloud"): an icon that carries the object's noun and the action's mark (cloud-arrow-up) answers both.
  if (q.withObject && objHit.size) {
    for (const [ui, unit] of q.units.entries()) {
      if (!unit.action || unit.minor || !(unit.action.marks.length || unit.action.weak.length)) continue
      const near = (i) => objHit.has(i - 1) || objHit.has(i + 1) || ix.nameToks[i - 1] === 'arrow'
      if (ix.nameToks.some((t, i) => !objHit.has(i) && (unit.action.marks.includes(t) || (unit.action.weak.includes(t) && near(i))))) {
        total += COMBO; strong = true; combo = true; ev = Math.max(ev, 10)
        if (!unitHit[ui]) { hits += 1; hitIdx.push(ui); unitEv[ui] = 10 }
      }
    }
  }
  const nContent = q.content.length
  if (wholeName) { total += 100; hits = nContent; ev = 100; strong = true; nameExact = true }
  // The whole query is one of the icon's former upstream names ("annotation", "switch horizontal", "save as"): the user is asking for exactly that old icon.
  // It is evidence of what an icon used to be called, not of what the user wants when the word is also a common intent: the bonus can lift the old icon
  // to second place, never above the pack's own first pick for the word (promoteFirstPick).
  // A single word that is the former name of this icon, still a word of its name (the rename only made it more specific), and also a word of the names of three or more OTHER icons (upstream renamed `ball` to `ball-basketball`; football,
  // volleyball and bowling carry the word too) is no evidence for the renamed icon: a person typing it means the family, so the old icon gets no bonus over its siblings
  // (`verify ball` still reports the rename).
  else if (q.units.length && ix.formerKeys.has(words(q.raw).join(' ')) && !sharedFormerWord(ix, words(q.raw).join(' '))) { total += FORMER_WHOLE; hits = nContent; ev = Math.max(ev, FORMER_WHOLE); strong = true }
  if (total <= 0) return { score: 0, cov: 0, ev: 0, hitIdx, strong, nameExact, echo: 0 }
  // An icon that only matches functional words ("add" in "add a back button") is a poor answer when the query has content.
  if (nContent && contentTotal <= 0 && !variant) total *= 0.2
  // One icon that covers every part of a multi-part query ("download file" -> file-download) beats single-part icons.
  // (a place unit, "on a list row", counts a third here too, as it does in the coverage below: an icon that names every part of the thing still earns the bonus when it does not draw the place)
  {
    const mainN = q.content.filter((u) => !u.locative).length
    const mainHits = new Set(hitIdx.filter((ui) => !q.units[ui].locative)).size
    const placeHits = new Set(hitIdx.filter((ui) => q.units[ui].locative)).size
    // (only when at least half of the parts are matched by something better than a shared word of its use cases: three parts that each only echo a word of an icon are not "all of it")
    const solid = new Set(hitIdx.filter((ui) => (unitEv[ui] ?? 10) >= 4)).size
    if (!wholeName && solid * 2 < new Set(hitIdx).size) { /* a weak echo of every part earns no bonus */ } else if (mainN && mainN < nContent) { if (mainHits === mainN && mainHits + placeHits > 1) total += 25 * (mainHits - 1 + LOCATIVE_W * placeHits) } else if (hits === nContent && hits > 1) total += 25 * (hits - 1)
  }

  // Prefer the plain icon: penalise name tokens nobody asked for, decorations more.
  const beforePenalty = total
  ix.nameToks.forEach((nt, i) => {
    if (nameHit.has(i)) return
    total -= DECOR.has(nt) ? 2.5 : 1.2
  })
  // (a lone Vietnamese word typed with diacritics that is only a word of some icons' phrases ("đứt" of "nét đứt") has a small, honest evidence: a long name must not erase it, the icon is listed, never confidently)
  if (total < beforePenalty * 0.3 && q.units.length === 1 && q.units[0].syllable) total = beforePenalty * 0.3
  // coverage: a place or context unit ("in the chat box") counts a third as much as a unit that names the thing
  const unitW = (u) => (u.locative || u.weak ? LOCATIVE_W : 1)
  const covered = new Set(hitIdx)
  const cov = nContent ? q.content.reduce((a, u) => a + (covered.has(q.units.indexOf(u)) ? unitW(u) : 0), 0) / q.content.reduce((a, u) => a + unitW(u), 0) : 1
  // An icon the query spells out as a phrase ("pie chart" in "pie chart report") is not outvoted by one that merely covers more of the words ("file-chart"): the bonus is not scaled by coverage.
  return { score: total * (0.5 + 0.5 * cov) + (named ? NAMED_BONUS : 0), cov, ev, hitIdx, strong, nameExact, combo, variant, echo: echoed.size, echoDf: Math.min(...echoed.values(), Infinity) }
}

function rankPack(p, q, category, style) {
  if (!p.index) buildIndex(p)
  const rows = []
  for (const ix of p.index) {
    if (category && !ix.icon.categories.includes(category)) continue
    if (style && !hasStyle(p, ix.icon.name, style)) continue // --style filled: only the icons that have it
    const { score, cov, ev, hitIdx, strong, nameExact, echo, echoDf, forced, combo, variant, brand } = scoreEntry(ix, q, p.id)
    if (score <= 0) continue
    const row = { pack: p.id, name: ix.icon.name, category: ix.icon.category, score: Math.round(score * 100) / 100 }
    // Tie-break data: fewer name tokens first, then no variant suffix ("-x", "-plus", "-2", "-circle"), then alphabetical.
    const variantSuffix = ix.nameToks.slice(1).some((t) => MODSUF.has(t) || /^\d+$/.test(t))
    Object.defineProperty(row, 'meta', { value: { cov, ev, hitIdx, strong, nameExact, forced, brand, combo, variant, echo, echoDf, toks: ix.nameToks.length, variantSuffix }, enumerable: false })
    rows.push(row)
  }
  promoteFirstPick(rows, q, p.id)
  promoteAction(rows, q, p.id, p.index[0]?.owners ?? new Map())
  demoteOppositeStatus(rows, q)
  promoteStatus(rows, q, p.id)
  promoteCrossed(rows, q, p)
  demoteCrossedOut(rows, q)
  demoteMisleading(rows, q, p, { category, style })
  noteDiffers(rows, p, q)
  return rows
}

/** The line of a near-twin (differs.json) for its result row; it is information, not a doubt about the answer: the row keeps its confidence. */
const differsNote = (info) => `differs from ${info.from.join(' and ')}: ${info.note}`
function noteDiffers(rows, p, q) {
  const table = DIFFERS[p.id]
  if (!table) return
  const asked = normalize(q.raw).trim().replace(/\s+/g, ' ')
  for (const r of rows) {
    const info = table[r.name]
    if (!info) continue
    // (a query that asks for what a misleading icon really draws, "photo filter", is answered without a note about its name)
    if (MISLEADING[p.id]?.[r.name]?.asks?.includes(asked)) continue
    r.note = r.note ? `${r.note} ${differsNote(info)}` : differsNote(info)
    r.meta.differs = true
  }
}

/**
 * The pack's own first pick for an intent is the answer to that intent: when the query is that one intent, the first icon of its preferred list
 * ranks above every icon that only shares evidence with it (a tag, a synonym term, a glossary word, a former name, a name token), however the
 * additive score came out ("edit" -> pencil, not square-pen; "train" -> train-front, not tram-front). Only an icon the query spells as its own
 * name ("document" -> document) is not outranked. The rest of the list keeps its place by score.
 */
function promoteFirstPick(rows, q, packId) {
  // ("calendar add" is a variant of the calendar, not the calendar; "empty notifications" only qualifies the notifications: their own first pick is the answer)
  const own = q.units.length === 1 ? q.units[0] : q.content.length === 1 && q.units.every((u) => u === q.content[0] || u.status?.objectFirst) ? q.content[0] : null
  if (!own) return
  const pick = own.pref[packId]?.[0]
  if (!pick) return
  const first = rows.find((r) => r.name === pick)
  if (!first || first.meta.nameExact) return
  let ceiling = 0
  for (const r of rows) if (r !== first && !r.meta.nameExact) ceiling = Math.max(ceiling, r.score)
  if (first.score <= ceiling) first.score = Math.round((ceiling + 0.01) * 100) / 100
}

/**
 * A sentence with an action and an object ("send a message", "upload a file to the cloud", "save the document"): the control is what is asked for, the object only says on what.
 * An icon that combines both (cloud-arrow-up) ranks first; otherwise the pack's first pick for the action ranks above every icon that only names the object, which stays in the list.
 */
function promoteAction(rows, q, packId, owners0) {
  if (!q.withObject) return
  const top = (r) => r.score
  for (const [, unit] of q.units.entries()) {
    if (!(unit.actionW > 1) || unit.compound) continue
    // the action's first pick; for a phrase only the glossary spells ("nút gửi") it is the pack's pick for the action's own key
    const first = rows.find((r) => r.name === ((unit.action.pick && PREFERRED[packId]?.[unit.action.pick]?.[0]) || unit.pref[packId]?.[0] || PREFERRED[packId]?.[unit.action.keys[0]]?.[0]))
    // the icons that carry the unit's glossary phrase ("tải tệp xuống" -> file-arrow-down) answer it better than a pick for its verb alone: the pick is never lifted above them
    const owners = new Set(unit.gloss ? owners0.get(unit.gloss.key) ?? [] : [])
    if (!first || first.meta.forced) continue
    let ceiling = 0
    for (const r of rows) if (r !== first && !r.meta.combo && !r.meta.forced && !(owners.has(r.name) && !unit.pref[packId]?.length)) ceiling = Math.max(ceiling, top(r))
    if (first.score <= ceiling) first.score = Math.round((ceiling + 0.01) * 100) / 100
    const combos = rows.filter((r) => r.meta.combo && r !== first && r.score <= first.score)
    for (const r of combos) r.score = Math.round((first.score + 1 + r.score * 0.01) * 100) / 100
  }
}

/**
 * A sentence whose main clause carries a status word ("success message after the payment goes through", "cảnh báo trước khi xóa tài khoản"): the pack's own first pick for that status ranks above
 * every icon whose only support is the context (the object's noun, the frame noun, the subordinate clause). An icon that carries the object and the status mark (file-x, bill-check, save-check) is
 * the object's variant: it keeps its place above the generic status icon, and stays in the list below it.
 */
function promoteStatus(rows, q, packId) {
  const head = q.units.find((u) => u.head)
  if (!head) return
  const name = head.pref[packId]?.[0] ?? PREFERRED[packId]?.[head.status.key]?.[0]
  const first = rows.find((r) => r.name === name)
  if (!first || first.meta.forced) return
  // (an icon that is also one of the status's own picks and is supported by the rest of the request, "inbox" for "the empty inbox state", is not outranked either)
  const own = new Set(head.pref[packId] ?? [])
  let ceiling = 0
  for (const r of rows) if (r !== first && !r.meta.forced && !r.meta.variant && !own.has(r.name)) ceiling = Math.max(ceiling, r.score)
  if (first.score <= ceiling) first.score = Math.round((ceiling + 0.01) * 100) / 100
}

/** What the pack ships of brand marks (the catalog's own count of logos plus the single brand glyphs it marks): the one place the messages, `packs` and SKILL.md take the claim from. */
const hasBrandMarks = (p) => p.brandLogos > 0 || (p.brandGlyphs ?? []).length > 0
const brandSummary = (p) => [p.brandLogos ? `${p.brandLogos} brand logos` : '', (p.brandGlyphs ?? []).length ? `${p.brandGlyphs.length === 1 ? 'one brand glyph' : `${p.brandGlyphs.length} brand glyphs`} (${p.brandGlyphs.join(', ')})` : ''].filter(Boolean).join(' and ')

/** The crossed-out variants of an icon in its pack (name + a CROSS_SUFFIXES suffix), most conventional first. */
const crossedVariants = (p, name) => {
  const own = CROSS_SUFFIXES.map((suf) => `${name}-${suf}`).filter((n) => p.byName.has(n))
  // (outline / fill twins: the crossed variant of `bell-fill` is the filled twin of the crossed variant of `bell`)
  const base = own.length ? null : outlineTwinOf(p, name)
  return base ? crossedVariants(p, base).map((v) => fillTwinOf(p, v)).filter(Boolean) : own
}
const gluedNames = new WeakMap()
function nameByGlued(p, glued) {
  let m = gluedNames.get(p)
  if (!m) { m = new Map(); for (const icon of p.icons) if (!m.has(icon.name.replace(/-/g, ''))) m.set(icon.name.replace(/-/g, ''), icon.name); gluedNames.set(p, m) }
  return m.get(glued)
}
/**
 * A negation ("off", "disabled", "no", "tắt") said of a thing that IS an icon of the pack (the other words spell its name, "video camera" for videocamera, or are the glossary phrase of one icon)
 * is that icon's crossed-out variant: it ranks first, above the plain icon and above every other reading. Where a pack says the thing with another base icon (Phosphor's bell for
 * "notification"), the pack's preferred lists say so instead (this finds no variant of a name that has none).
 */
function promoteCrossed(rows, q, p) {
  if (!q.negRest) return
  // (the whole request is a key of the tables with a list for this pack, "disabled person", "tắt máy": the pack's own list answers it, the crossed variant of one of its words ("person-slash") is not the answer)
  if (q.negRest.keyName && PREFERRED[p.id]?.[q.negRest.keyName]?.length) return
  const bases = []
  // (the whole spelled thing first: "api app disabled" is api-app, not api; the content words alone only when they spell an icon the whole does not)
  for (const w of [q.negRest.words, q.negRest.content]) {
    const named = w.length ? nameByGlued(p, w.join('')) ?? (p.byName.has(w.join('-')) ? w.join('-') : undefined) : undefined
    if (named && !bases.includes(named)) bases.push(named)
  }
  const things = q.units.filter((u) => !u.state && !u.minor)
  // the words that are not the negation are one glossary phrase of the pack's icons ("tắt máy ảnh" -> the phrase "máy ảnh"), whatever the tables read into them word by word
  // (a thing the pack's own lists name, "âm thanh" -> the speaker, is answered by those lists: the phrase reading is for a thing only the glossary spells)
  if (!q.negRest.wholeKey) {
    const key = stemKey(q.negRest.words.join(' '))
    const owners = p.index[0]?.owners.get(key) ?? []
    const named = q.units.find((u) => !u.state && stemKey(u.text) === key)
    const listed = named?.pref[p.id] ?? PREFERRED[p.id]?.[q.negRest.words.join(' ')] ?? []
    if (!(listed.length && !owners.some((n) => listed.includes(n)))) for (const n of owners) if (!bases.includes(n)) bases.push(n)
    // (the thing is an intent the pack's own list names, "no internet connection": the list's pick `wifi` has the crossed variant `wifi-off`; after the names and the glossary owners, so they decide first)
    if (named && listed.length) for (const n of listed) if (!bases.includes(n) && crossedVariants(p, n).length) bases.push(n)
    // (a single thing the glossary spells, next to a negation word that stands on its own)
    const g = things.length === 1 && things[0].gloss && q.units.some((u) => u.state?.order) && !things[0].pref[p.id]?.length ? p.index[0]?.owners.get(things[0].gloss.key) ?? [] : []
    for (const n of g) if (!bases.includes(n)) bases.push(n)
  }
  for (const base of bases) {
    const [variant] = crossedVariants(p, base)
    if (!variant) continue
    let row = rows.find((r) => r.name === variant)
    const plain = rows.find((r) => r.name === base)
    if (!row) {
      row = { pack: p.id, name: variant, category: p.byName.get(variant).category, score: 0 }
      Object.defineProperty(row, 'meta', { value: { cov: 1, ev: 10, hitIdx: [], strong: true, nameExact: false, forced: false, combo: false, variant: true, echo: 0, echoDf: Infinity, toks: variant.split('-').length, variantSuffix: true }, enumerable: false })
      rows.push(row)
    }
    let ceiling = 0
    for (const r of rows) if (r !== row && !r.meta.forced) ceiling = Math.max(ceiling, r.score)
    row.score = Math.round(Math.max(row.score, ceiling + 0.01) * 100) / 100
    // the variant answers what the plain icon answered, crossed out
    if (plain) Object.assign(row.meta, { cov: Math.max(row.meta.cov, plain.meta.cov), ev: Math.max(row.meta.ev, plain.meta.ev), strong: true, hitIdx: plain.meta.hitIdx })
    row.meta.variant = true
    row.meta.promotedCross = true // (named by the request itself: a failure word elsewhere in it does not demote it)
    return
  }
  // No icon of the pack is the plain thing, but a phrase of the request has a curated list whose first pick is a crossed-out icon ("no internet connection": the list of "no internet" starts with `wifi-off`):
  // that pick is the answer to the negated request, above the icons that only share words with it (the LAN port `ethernet` is tagged internet and connection).
  if (!q.failure) {
    for (const u of q.units) {
      const pick = u.pref?.[p.id]?.[0]
      if (u.state || !pick || !CROSS_SUFFIXES.some((suf) => pick.endsWith(`-${suf}`))) continue
      const row = rows.find((r) => r.name === pick)
      if (!row || row.meta.forced || row.meta.nameExact) continue
      let ceiling = 0
      for (const r of rows) if (r !== row && !r.meta.forced) ceiling = Math.max(ceiling, r.score)
      if (row.score <= ceiling) row.score = Math.round((ceiling + 0.01) * 100) / 100
      return
    }
  }
}

/** "delete" of Lucide is the backspace key: the line that says so, for a result row, `get` and `info`. */
const misleadingNote = (name, info) => `"${name}" draws ${info.draws}. ${info.use.length ? `For its usual meaning use ${info.use.join(' or ')}.` : `This pack has no icon for its usual meaning (${info.missing}).`}`
/**
 * An icon of the pack's MISLEADING table never outranks the icon of the common meaning: when it ranks above every `use` icon that has evidence for the query, the best of them is lifted above it, and a
 * result row of the misleading icon carries the note. When the whole query is the misleading name ("delete") the named icon follows the `use` icon directly.
 */
function demoteMisleading(rows, q, p, { category, style } = {}) {
  const packId = p.id
  const table = MISLEADING[packId]
  if (!table) return
  for (const [name, info] of Object.entries(table)) {
    const bad = rows.find((r) => r.name === name)
    if (!bad) continue
    // (a brand request the pack answers with this icon is not a request for its name's usual meaning: `signal logo` is the Signal logo, not the cell signal)
    if (bad.meta.brand) continue
    // (a query that asks for what the icon really draws, "sparkles" for `stars`, is answered by it: no note, no usual-meaning icon above it)
    // (and it leads: the icon the request asks for by what it draws is the first row, above the pack's pick for the words in the request, "photo filter" is the photo stack, not the filter list;
    // the icons that all ask for the same words ("paper plane": plane, plane-2, plane-3) keep their order among themselves)
    if (info.asks?.includes(normalize(q.raw).trim().replace(/\s+/g, ' '))) {
      const asked = Object.keys(table).filter((n) => table[n].asks?.includes(normalize(q.raw).trim().replace(/\s+/g, ' ')))
      const best = Math.max(...rows.filter((r) => !asked.includes(r.name) && !r.meta.forced).map((r) => r.score), 0)
      if (!bad.meta.forced && bad.score <= best) bad.score = Math.round((best + 0.01 + bad.score / 100000) * 100000) / 100000
      continue
    }
    // (an entry that lists what it is asked for (`asks`) and is the pack's own pick for a word of the request, "sent", "message sent", "paper plane": the request asks for the send glyph, not for what the name says: no note, no usual-meaning icon above it.
    // Typing the icon's own name is not such a request: "paper-airplane" keeps its note, the note is information there, not a demotion)
    if (info.asks && q.misnamed?.[packId] !== name && q.units.some((u) => (u.pref[packId] ?? []).includes(name))) continue
    bad.note = misleadingNote(name, info)
    const better = info.use.map((n) => rows.find((r) => r.name === n)).find(Boolean)
    if (!better) continue
    if (q.misnamed?.[packId] === name && better.meta.forced) bad.score = Math.round((better.score - 0.01) * 100) / 100
    // (a request that negates a thing, "a b disabled", already put that thing's crossed variant above the misleading name: the usual-meaning icon does not take the place)
    else if (better.score <= bad.score && !rows.some((r) => r.meta.promotedCross && r.score > bad.score)) better.score = Math.round((bad.score + 0.01) * 100) / 100
  }
}

/** A failure word ("failed", "error", "lỗi") is not a negation: it never picks an "-off" / "-slash" / "-none" icon (cloud-off means offline), unless that icon also carries the error mark. */
const crossedOutNotError = (name) => { const t = name.split('-'); return t.some((x) => FAIL_NEG.has(x)) && !t.some((x) => FAIL_MARKS.has(x)) }
function demoteCrossedOut(rows, q) {
  if (!q.failure) return
  for (const r of rows) if (!r.meta.forced && !r.meta.promotedCross && crossedOutNotError(r.name)) r.score = Math.round(r.score * 0.4 * 100) / 100
}

/**
 * OPPOSITE STATUS. A success word ("completed", "approved") never puts first an icon whose decoration says the opposite (a x, a warning mark), and a failure or cancel word ("failed",
 * "declined", "cancelled", "bị hủy") never puts first one that carries a check (`bag-check` is a bag with a tick: an order that went through). The mark must be one the request did not itself name.
 * Rows stay in the list, below the icons that do not contradict the request.
 */
const SUCCESS_MARKS = new Set(['check', 'checks', 'checkmark', 'tick', 'verified'])
const statusKind = (u) => (u.status?.id === 'success' || (u.state && u.state === STATE.get('success')) ? 1 : 0) | (u.status?.failure || (u.state && (u.state === STATE.get('fail') || u.state === STATE.get('cancelled'))) ? 2 : 0)
function demoteOppositeStatus(rows, q) {
  // (the status word itself, or a state word: a phrase that only ends in one, "trả lời" (reply) ends in "lời", is read through its own list, never demoted by a mark)
  // (the verb "cancel" / "hủy" is a cancel query too: "cancel order" is not the order with a tick)
  // (a negated status, "chưa duyệt" / "unverified", is not the status: the success mark of the negated word is the opposite of what it says)
  const kind = q.units.reduce((k, u) => k | (u.functional ? 0 : u.statusOwn || u.state ? statusKind(u) : u.actionKey === 'cancel' || u.actionKey === 'huy' ? 2 : 0), q.negated?.length ? 2 : 0)
  if (kind !== 1 && kind !== 2) return
  const opposite = kind === 1 ? FAIL_MARKS : SUCCESS_MARKS
  const named = new Set(q.units.flatMap((u) => u.terms.map((x) => x.t)))
  for (const r of rows) {
    if (r.meta.forced || r.meta.nameExact || r.meta.promotedCross) continue
    // (below every other row that has any evidence at all: the icon that says the opposite leaves the top three of the answer, whatever else the pack has)
    if (r.name.split('-').some((tok) => opposite.has(tok) && !named.has(stem(tok)))) { r.score = Math.min(Math.round(r.score * 0.4 * 100) / 100, 0.05); r.meta.opposite = true }
  }
}

/**
 * A bare word with several meanings ("report": abuse or document): the first icon of every sense takes the top places, one sense after the other, so none is dropped. The sense that the word's own
 * intent list names comes first. Returns the senses with the icons this pack has for them, for the note.
 */
function senseIcons(p, amb, own) {
  const senses = amb.senses.map((sn) => ({ ...sn, names: (PREFERRED[p.id]?.[sn.key] ?? []).filter((n) => p.byName.has(n)) }))
  const first = senses.findIndex((sn) => own && sn.names.includes(own))
  if (first >= 0) {
    if (first > 0) senses.unshift(...senses.splice(first, 1))
    senses[0].names = [own, ...senses[0].names.filter((n) => n !== own)]
  }
  return senses
}
function openSenses(rows, p, unit) {
  const senses = senseIcons(p, unit.ambiguous, unit.pref[p.id]?.[0])
  const order = []
  for (let k = 0; k < 2; k += 1) for (const sn of senses) if (sn.names[k] && !order.includes(sn.names[k])) order.push(sn.names[k])
  const base = Math.max(1, ...rows.filter((r) => !r.meta.forced).map((r) => r.score))
  order.forEach((name, idx) => {
    let row = rows.find((r) => r.name === name)
    if (!row) {
      row = { pack: p.id, name, category: p.byName.get(name).category, score: 0 }
      Object.defineProperty(row, 'meta', { value: { cov: 1, ev: 10, hitIdx: [0], strong: true, nameExact: false, forced: false, combo: false, variant: false, echo: 0, echoDf: Infinity, toks: name.split('-').length, variantSuffix: false }, enumerable: false })
      rows.push(row)
    }
    if (!row.meta.forced) row.score = Math.round((base + 1 - idx * 0.01) * 100) / 100 // (an icon the query spells as its own name stays first)
  })
  // The senses are listed in their own order, the first sense's icon leading: when that icon is forced (the pack's pick for the word, or the word is its name) the other senses' icons follow it, never above it
  // ("pin": the pushpin `keep` first, then the map pin and the battery)
  const lead = order.findIndex((name) => rows.find((r) => r.name === name)?.meta.forced)
  if (lead >= 0) {
    const F = rows.find((r) => r.name === order[lead]).score
    order.forEach((name, idx) => {
      const row = rows.find((r) => r.name === name)
      if (idx > lead && !row.meta.forced) row.score = Math.round((F - (idx - lead) * 0.01) * 100) / 100
    })
  }
}
/** The note of an open ambiguous word: its meanings, the best icon of each in this pack, and what to search instead. */
function ambiguityNote(p, unit, query) {
  const senses = senseIcons(p, unit.ambiguous, unit.pref[p.id]?.[0])
  const parts = senses.map((sn) => `${sn.say} (${sn.names.length ? sn.names.slice(0, 2).join(', ') : 'no icon in this pack'})`)
  return { code: 'ambiguous', text: `"${query}" has ${senses.length} meanings: ${parts.join(' / ')}. Search the meaning you need (${senses.map((sn) => `"${sn.say}"`).join(', ')}) instead of the bare word.` }
}

/**
 * OUTLINE / FILL TWINS (a pack with `twins` in its catalog: Bootstrap `heart` and `heart-fill`) are one icon in two states, not two answers. Without a look word in the query the plain icon is the answer and its -fill twin is
 * not a row of its own: it is named on the plain row (`filledTwin`), takes no place in the list and cannot outrank its own base (a filled icon that scored higher hands its score to the base). Kept as rows: an icon the query
 * spells as its name ("heart-fill"), and a twin whose base is not in the list. With a look word ("heart filled", "tô đặc"): every row is the filled twin of itself (renamed, `outlineTwin` says from what), and a row with no
 * filled form is marked `noTwin` (the icon exists; the pack has no filled drawing of it); "outline" is the same the other way round. Every remaining row says its twin, in either direction.
 */
function applyTwins(rows, targets, kind, readings = []) {
  for (const p of targets) {
    if (!p.twins) continue
    const mine = rows.filter((r) => r.pack === p.id)
    const byName = new Map(mine.map((r) => [r.name, r]))
    const drop = new Set()
    for (const r of mine) {
      if (kind) {
        const to = kind === 'filled' ? fillTwinOf(p, r.name) : outlineTwinOf(p, r.name)
        if (!to) { if (kind === 'filled' && !twinOf(p, r.name)) r.noTwin = true; continue }
        const other = byName.get(to)
        // (both forms are rows: the better scored one is the answer, under the twin's name; it keeps its own evidence)
        if (other && other.score > r.score) { drop.add(r); continue }
        if (other) { drop.add(other); byName.delete(to) }
        byName.delete(r.name)
        r.name = to
        r.category = p.byName.get(to).category
        r.meta.toks = to.split('-').length
        byName.set(to, r)
      } else {
        const base = outlineTwinOf(p, r.name)
        const b = base && byName.get(base)
        // (kept: an icon the query names, by its name or by a former upstream name of its own: "patch-check-fll" is `patch-check-fill`)
        const named = r.meta.nameExact || r.meta.forced || r.meta.promotedCross || readings.some((q) => q.raw && p.index?.find((ix) => ix.icon.name === r.name)?.formerKeys.has(words(q.raw).join(' ')))
        // (the filled icon's phrase is the plain icon's answer: its evidence goes with its score, "túi trái tim tô đặc" typed whole is `bag-heart` with its twin, as confidently as the phrase says it)
        if (b && !named) {
          drop.add(r)
          if (r.score > b.score) { Object.assign(b.meta, { cov: r.meta.cov, ev: r.meta.ev, strong: r.meta.strong, hitIdx: r.meta.hitIdx, echo: r.meta.echo, echoDf: r.meta.echoDf }); b.score = r.score }
        }
        // (a filled icon whose plain twin did not rank is still that twin: the plain icon is the answer, the filled one is named on it)
        else if (base && !b && !named) {
          byName.delete(r.name)
          r.name = base
          r.category = p.byName.get(base).category
          r.meta.toks = base.split('-').length
          byName.set(base, r)
        }
      }
    }
    for (const r of drop) rows.splice(rows.indexOf(r), 1)
    for (const r of mine) {
      if (drop.has(r)) continue
      const f = fillTwinOf(p, r.name)
      const o = outlineTwinOf(p, r.name)
      if (f) r.filledTwin = f
      if (o) r.outlineTwin = o
    }
  }
}
/** What a look word of a request to a pack with twins was read as, for the notes. */
const twinReadNote = (read, query) => ({
  code: 'twin_read',
  text: read.kind === 'filled'
    ? `read "${read.typed}" as the filled look, not as a search word (searched "${query}"): this pack has one style, and the filled form of an icon is its separate -fill twin ("heart" -> "heart-fill"), so the rows are the filled twins. An icon marked "no filled twin" has no filled form: keep it and show the selected state with colour, never swap in another icon. There is no --style.`
    : `read "${read.typed}" as the outline look, not as a search word (searched "${query}"): this pack has one style, the plain icon is the outline form and its filled form is the -fill twin. There is no --style.`,
})

/**
 * THE OUTLINE LOOK, per pack. "outline", "outlined", "viền", "nét viền", "dạng viền", "kiểu viền" next to an icon noun ("home outline", "trái tim viền") ask for the unfilled drawing of the icon, not for icons that have the
 * word in their name (`done-outline`). Each pack says it its own way, as DATA next to looks.filled (pack.json "looks.outline", in the catalog head as `looks`): a style id (Heroicons `outline`, Phosphor `regular`, Lucide
 * `regular`, its only style), the outline twin (Bootstrap: the plain icon of heart-fill) or a map from every style of a family to its unfilled style (Material: outlined-fill -> outlined, rounded-fill -> rounded; `--style rounded`
 * reads the word for that family). Not read: a lone word, a request that is an icon's own name in the pack (`done-outline`), a word that is part of a longer phrase the tables know. Nothing here names a pack.
 * Returns the request without the word, the word as typed, and the packs that have an outline look.
 */
/** The whole request is a glossary phrase (diacritics as the glossary has them) or a key of the tables for the searched packs: "khung nét đứt viền trên liền", "bảng kẹp tô đặc". The phrase names its icon; a look word inside it is no look word. */
function queryIsPhrase(query, targets) {
  const toks = query.trim().split(/\s+/).filter(Boolean).map((t) => t.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}-]+$/gu, ''))
  if (toks.length < 2) return false
  const voc = vocabulary(targets)
  const known = (ws) => { const k = stemKey(ws.map(normalize).join(' ')); return voc.gloss.has(k) || SYN.has(k) || SYN_STEM.has(k) }
  const k = stemKey(toks.map(normalize).join(' '))
  const forms = voc.gloss.has(k) ? voc.glossForms.get(k) : null
  if (!((forms && (toks.every((t) => normalize(t) === t) || forms.has(toks.map(keep).join(' ')))) || SYN.has(k) || SYN_STEM.has(k))) return false
  // (a phrase whose look word can be taken out and leaves a phrase of the tables, "trái tim tô đặc" = "trái tim" + the look, is the thing and its look: the look is read)
  const lookish = new Set(['filled', 'fill', 'solid', 'outline', 'outlined', 'selected', 'tô', 'đặc', 'viền', 'dạng', 'kiểu', 'nét', 'đã', 'chọn', 'đang'])
  for (let n = 1; n <= 2; n += 1) for (let i = 0; i + n <= toks.length; i += 1) { if (!toks.slice(i, i + n).every((t) => lookish.has(t))) continue; const rest = [...toks.slice(0, i), ...toks.slice(i + n)]; if (rest.length >= 1 && known(rest)) return false }
  return true
}
const OUTLINE_WORDS = new Set(['outline', 'outlined'])
/** The words that cross an icon out; a request without them that is an icon's own name asks for the crossed variant of that icon, not for a look. */
const NEGATION_WORDS = ['off', 'disabled', 'disable', 'no', 'not', 'without', 'tat', 'tắt', 'khong', 'không']
function readOutlineWord(query, targets) {
  const owners = targets.filter((p) => p.looks?.outline)
  if (!owners.length) return null
  const toks = query.trim().split(/\s+/).filter(Boolean)
  if (toks.length < 2) return null
  const clean = (t) => t.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}-]+$/gu, '')
  if (queryIsPhrase(query, owners)) return null // (the whole request is a phrase of the tables: the look word in it is part of the icon's name)
  for (let i = 0; i < toks.length; i += 1) {
    if (!OUTLINE_WORDS.has(clean(toks[i]))) continue
    const rest = [...toks.slice(0, i), ...toks.slice(i + 1)]
    if (!rest.length || rest.every((t) => STOP.has(normalize(clean(t))))) continue
    if (Object.keys(SYNONYMS).some((k) => k.split(' ').includes(clean(toks[i])))) continue
    // (the word with a neighbour is a phrase of the tables: "text outline", a glossary phrase)
    const voc = vocabulary(owners)
    const known = (words) => { const k = stemKey(words.map(normalize).join(' ')); return voc.gloss.has(k) || SYN.has(k) || SYN_STEM.has(k) }
    const w = clean(toks[i])
    if ((i > 0 && known([clean(toks[i - 1]), w])) || (i + 1 < toks.length && known([w, clean(toks[i + 1])]))) continue
    return { typed: toks[i], kind: 'outline', query: rest.join(' '), packs: owners }
  }
  const vi = readViStyleWord(toks, clean, owners, (p) => p.looks?.outline)
  return vi && vi.style === 'outline' && vi.query.trim() ? { typed: vi.typed, kind: 'outline', query: vi.query, packs: owners } : null
}
/** The style a pack says the outline look with, for the style the request is already in (--style): `{style}` that style, `{family, default}` the unfilled style of the family named (rounded-fill -> rounded), else `default`; `{twin}` has none (null). */
function outlineStyleOf(o, requested) {
  if (o.style) return o.style
  if (!o.family) return null
  return requested && Object.hasOwn(o.family, requested) ? o.family[requested] : o.default
}
/** A request with an outline word to several packs: each pack reads the word itself (a pack whose own glossary knows the phrase around it answers the request as typed) and answers it its own way, merged by score, with one note. */
function searchOutlineLook(query0, reads, targets, { category, limit, echoFloor, unfilteredFirst, style = null }) {
  const subs = []
  const plain = []
  const left = []
  const read = [...reads.values()].find(Boolean)
  for (const p of targets) {
    const o = p.looks?.outline
    if (!o) { left.push(p); continue }
    const mine = reads.get(p)
    let res
    if (!mine) {
      plain.push(p)
      res = searchWithConfidence(query0, { packs: [p], pack: p.id, category, limit, echoFloor, unfilteredFirst })
    } else if (exactNames(query0, [p])[p.id] && !o.twin) {
      // (the whole request is an icon's own name in this pack, "done outline": that icon, as ever)
      plain.push(p)
      res = searchWithConfidence(query0, { packs: [p], pack: p.id, category, limit, echoFloor, readStyleWords: false })
    } else if (o.twin) {
      res = exactNames(query0, [p])[p.id]
        ? (plain.push(p), searchWithConfidence(query0, { packs: [p], pack: p.id, category, limit, echoFloor, readStyleWords: false }))
        : searchWithConfidence(mine.query, { packs: [p], pack: p.id, category, limit, echoFloor, lookRead: { typed: mine.typed, kind: 'outline', query: mine.query } })
    } else {
      const st = outlineStyleOf(o, style)
      res = searchWithConfidence(mine.query, { packs: [p], pack: p.id, ...(isSingle(p) ? {} : { style: st }), category, limit, echoFloor, unfilteredFirst })
    }
    subs.push({ p, o, res, read: !plain.includes(p) })
  }
  if (!subs.some((s) => s.read)) return null
  const rows = subs.flatMap((s) => s.res.results).sort(byScore)
  const results = pickRows(rows, subs.length, limit, byScore)
  const t = (subs.find((s) => s.res.results.includes(results[0])) ?? subs[0]).res
  const readSubs = subs.filter((s) => s.read)
  const byPack = Object.fromEntries(readSubs.map((s) => [s.p.id, s.o.family ? { style: outlineStyleOf(s.o, style) } : s.o]))
  const way = readSubs.map((s) => (s.o.twin ? `the plain (outline) icon, not its -fill twin, in ${s.p.id}` : isSingle(s.p) ? `its only style in ${s.p.id}` : s.o.family ? `--style ${outlineStyleOf(s.o, style)} in ${s.p.id} (the unfilled style of the ${style ? `${style} family you asked for` : `outlined family, the default; --style rounded or --style sharp reads it for another family`})` : `--style ${s.o.style} in ${s.p.id}`)).join(', ')
  const text = `read "${read.typed}" as the outline (unfilled) look, not as a search word (searched "${read.query}"): each pack says it its own way: ${way}.${left.length ? ` Left out, they have no outline look: ${left.map((p) => p.id).join(', ')}.` : ''}${plain.length ? ` Searched as typed, the words are the name of an icon or a phrase of its own there: ${plain.map((p) => p.id).join(', ')}.` : ''} Pass --pack <id> to search one pack, and --style to choose one of its styles yourself.`
  const notes = [{ code: 'look_read', text }]
  for (const s of subs) for (const n of s.res.notes) if (n.code !== 'style_read' && n.code !== 'twin_read' && !notes.some((x) => x.text === n.text)) notes.push(n)
  return {
    query: query0, confident: t.confident, confidence: t.confidence, unmatched: t.unmatched, ignored: t.ignored, corrected: t.corrected, message: t.message, brandNote: t.brandNote, notes,
    ...(t.longRequest ? { longRequest: t.longRequest } : {}),
    lookRead: { typed: read.typed, kind: 'outline', state: false, byPack, leftOut: left.map((p) => p.id), ...(plain.length ? { asTyped: plain.map((p) => p.id) } : {}) },
    results,
  }
}

/**
 * DECORATED VARIANTS OF ONE BASE take one row's worth of attention. The rule, for every pack: look at the first FOLD_WINDOW (8) rows of the pack. A row is a variant of a base when its name is the name of
 * another icon of the pack plus one more word (`clock-plus`, `clock-x`, `clock-share` of `clock`; `map-pin-off` of `map-pin`) and the base itself is not in the window (when the plain icon is listed, its variants are its alternatives, not a crowd).
 * When two or more rows of the window are variants of the same base and their scores tie or nearly tie
 * (within FOLD_TIE, 5%, of the best of them), the best of them keeps its place and the others move to just below the next different icon of the list, so the top rows show different candidates (the
 * others stay in the list, in their order; only when that next icon scores at least FOLD_ANCHOR (half) of the folded rows, so a family above an empty tail stays as it is). Never folded: an icon the query spells as its name, a crossed variant the query asks for, and the icons the tables name for the query (a preferred list, the owners of a glossary phrase typed whole):
 * a pack's own two picks (`cloud-x`, `cloud-exclamation` of `cloud`) are not decorations of each other. The first row never changes, so the confidence does not either.
 */
const FOLD_WINDOW = 8
const COMPOUND_TIE = 0.9 // the second row of a compound scores at least this fraction of the first: the two words are carried about equally ("vé máy bay": ticket 36.3, airplane 34.2)
const FOLD_TIE = 0.05
const FOLD_ANCHOR = 0.5
const FOLD_PASSES = 12 // (each pass moves the window past the rows it folded; scores only go down, so the loop ends)
function foldVariants(rows, targets, order) {
  // Folding pulls the rows that were below the window into it: those are looked at in the next pass (until nothing moves), or a tied variant that only entered the visible list by the fold
  // ("plus minus": book-plus behind the folded badge-plus and bell-plus) would stay above the next different icon.
  for (let pass = 0; pass < FOLD_PASSES; pass += 1) if (!foldPass(rows, targets, order)) break
}
function foldPass(rows, targets, order) {
  let moved = false
  for (const p of targets) {
    const win = []
    for (const r of rows) { if (r.pack === p.id) win.push(r); if (win.length >= FOLD_WINDOW) break }
    if (win.length < 3 || win[0].meta.forced) continue // (a query that is an icon's own name lists its siblings, as it should)
    const named = new Set()
    for (const u of win[0].meta.q?.units ?? []) {
      for (const n of u.pref[p.id] ?? []) { named.add(n); if (twinOf(p, n)) named.add(twinOf(p, n)) }
      if (u.gloss) for (const n of p.index?.[0]?.owners.get(u.gloss.key) ?? []) named.add(n)
    }
    // (outline / fill twins are one icon: a row is looked at by the name of its outline form, and the plain icon or its filled twin in the window means the base is listed)
    const baseOf = (name) => { const toks = twinBase(p, name).split('-'); return toks.length > 1 ? toks.slice(0, -1).join('-') : null }
    const groups = new Map()
    for (const r of win) {
      if (r.meta.forced || r.meta.nameExact || r.meta.promotedCross || named.has(r.name)) continue
      const base = baseOf(r.name)
      if (base && p.byName.has(base) && !win.some((x) => twinBase(p, x.name) === base)) { if (!groups.has(base)) groups.set(base, []); groups.get(base).push(r) }
    }
    const folded = []
    const place = new Map() // folded row -> the row it moves below
    for (const members of groups.values()) {
      if (members.length < 2 || members[0].score < SCORE_FLOOR) continue // (rows under the evidence floor are echoes, tied by accident)
      const rest = members.slice(1).filter((m) => m.score >= members[0].score * (1 - FOLD_TIE))
      if (!rest.length) continue
      // the next different icon: the first row after the best of the family that is not one of its tied variants (only when it is a real candidate, at least FOLD_ANCHOR of the folded rows' score)
      const next = win.slice(win.indexOf(members[0]) + 1).find((r) => !rest.includes(r) && !(groups.get(baseOf(r.name)) === members))
      if (!next || next.score < rest[0].score * FOLD_ANCHOR) continue
      for (const m of rest) { folded.push(m); place.set(m, next) }
    }
    folded.sort((a, b) => win.indexOf(a) - win.indexOf(b)).forEach((r, k) => {
      const to = Math.round((place.get(r).score - 0.001 * (k + 1)) * 1000) / 1000
      if (to < r.score) { r.score = to; moved = true }
    })
  }
  if (moved) rows.sort(order)
  return moved
}

/**
 * A word with another common meaning (SEE_ALSO: "save" is the disk, and "save for later" is the bookmark): the search answers the usual meaning as it always did (the disk first, same confidence), puts the first icon of
 * the other meaning in the top three of the pack and says what to search for it in one note. Read only when the word is a control of the query (the bare word, or the verb of a short form: "save lesson");
 * a cue word of the other meaning in the query ("save for later") makes the other meaning the first answer. Nothing is added for a pack that has no icon for the other meaning (a [] list).
 */
function applySeeAlso(rows, targets, readings, order, selected = false) {
  const lines = []
  let moved = false
  targets.forEach((p, i) => {
    const q = readings[i]
    const typed = new Set(q.raw.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(normalize))
    const phraseOf = (u) => stemKey(u.text)
    for (const entry of Object.values(SEE_ALSO)) {
      const entryWords = entry.words.map((w) => stemKey(normalize(w)))
      // (the past form of a word of the entry, `saved` for `save`, typed alone: in a pack where it is also a word of an icon name, `saved-search`, the tables keep it as typed instead of reading it as `save`)
      const pastForms = entry.words.map(normalize).filter((w) => /^[a-z]{3,}$/.test(w)).map((w) => (w.endsWith('e') ? `${w}d` : `${w}ed`))
      const allowed = new Set(entry.words.flatMap((w) => PREFERRED[p.id]?.[normalize(w)] ?? []))
      // The control is the unit that IS the word, or a phrase that STARTS with it and names the same icons ("lưu lại" is "lưu"; "lưu trữ", archive, is not), after the words that make it a state
      // ("đã lưu" is the saved state of "lưu"). A state of the word (đã, được, "saved") is read as the selected state.
      let past = false
      const aboutIt = q.content.filter((x) => !PAST.has(x.text)).length === 1 // (the saved thing is what the request is about: "đã lưu", not "saved cards")
      const headOf = (u) => {
        const ws = u.text.split(' ')
        let k = 0
        while (k < ws.length - 1 && PAST.has(ws[k])) k += 1
        const head = ws.slice(k)
        if (k > 0 && head.length === 1 && entryWords.includes(stemKey(head[0]))) { past = true; return true }
        if (!(head.length > 1 && entryWords.includes(stemKey(head[0])))) return false
        // (a phrase the pack's list names must name the word's own icons; a phrase only the glossary spells ("lưu bài viết") must belong to one of them)
        const listed = u.pref[p.id] ?? []
        return listed.length ? listed.every((n) => allowed.has(n)) : (p.index?.[0]?.owners.get(stemKey(u.text)) ?? []).some((n) => allowed.has(n))
      }
      const pastAlone = (u) => q.units.length === 1 && pastForms.includes(u.text)
      const own = q.units.find((u) => !u.minor && !u.unknown && !u.functional && (entryWords.includes(phraseOf(u)) || headOf(u) || pastAlone(u)) && (q.units.length === 1 || u.action || ((u.past || past) && q.shortForm && aboutIt)))
      if (!own) continue
      // (a state word is the selected state only when the saved thing is what the request is about: "đã lưu", "saved"; in "saved cards" or "a saved address" it only describes a thing)
      const isSelected = selected || ((own.past || past || pastAlone(own)) && q.shortForm && aboutIt)
      if (isSelected && !selected && entry.savedState) q.savedState = own.typed // (the state read from the words, not from a look word: the answer reads it as the filled look, see searchWithConfidence)
      for (const also of entry.also) {
        const list = (PREFERRED[p.id]?.[also.key] ?? []).filter((n) => p.byName.has(n))
        if (!list.length) continue
        const cued = isSelected || also.cues.some((c) => (c.includes(' ') ? normalize(q.raw).includes(c) : typed.has(c)))
        // (a selected state in a pack whose filled look is a twin icon is that twin: `bookmark-fill`; in a pack with styles the plain name stands and the look note names the style)
        const target = isSelected && p.looks?.filled?.twin ? fillTwinOf(p, list[0]) ?? list[0] : list[0]
        const mine = rows.filter((r) => r.pack === p.id)
        let row = mine.find((r) => r.name === target)
        if (!row) {
          row = { pack: p.id, name: target, category: p.byName.get(target).category, score: 0 }
          Object.defineProperty(row, 'meta', { value: { cov: 1, ev: 10, hitIdx: [0], strong: true, nameExact: false, forced: false, combo: false, variant: false, echo: 0, echoDf: Infinity, toks: target.split('-').length, variantSuffix: false, q }, enumerable: false })
          if (target !== list[0] && fillTwinOf(p, list[0]) === target) row.outlineTwin = list[0]
          rows.push(row)
          mine.push(row)
        }
        mine.sort(order)
        if (cued) {
          // (a saved, selected state outranks the icon named like the word itself: Bootstrap `save`, which is no disk)
          if (row !== mine[0] && (!mine[0].meta.forced || isSelected)) {
            // (the other meaning is now the answer, and it answers the same words: it takes the evidence of the row it replaces)
            Object.assign(row.meta, { ev: Math.max(row.meta.ev, mine[0].meta.ev), cov: Math.max(row.meta.cov, mine[0].meta.cov), strong: true, hitIdx: row.meta.hitIdx.length ? row.meta.hitIdx : mine[0].meta.hitIdx })
            row.score = Math.max(Math.round((mine[0].score + 0.01) * 100) / 100, isSelected ? 10 : 0) // (a selected state is read from the pack's own list: the evidence is not a weak echo of the word)
          }
          // (the answer already ranks first but only by a weak echo of the word, as under a style filter: the pack's own pick for the meaning is the evidence now)
          else if (row === mine[0] && isSelected && !row.meta.strong) { Object.assign(row.meta, { ev: Math.max(row.meta.ev, 10), cov: Math.max(row.meta.cov, 1), strong: true, hitIdx: row.meta.hitIdx.length ? row.meta.hitIdx : [0] }); row.score = Math.max(row.score, 10) }
          moved = true
          lines.push(`for "${also.meaning}"${isSelected ? ' (a saved, selected state)' : ''} the first row, ${target}, is the answer: search "${also.say}"; the other meaning of "${entry.words[0]}" is the usual one`)
          continue
        }
        if (!mine.slice(0, 3).includes(row)) {
          // (just above the pack's third row, never above its first: a tie between the second and the third puts the icon second, still in the top three)
          const others = mine.filter((r) => r !== row)
          const third = others[2] ?? others.at(-1)
          row.score = Math.round(Math.min(third.score + 0.001, others.length > 1 ? others[0].score - 0.0005 : Infinity) * 1000) / 1000
          moved = true
        }
        lines.push(`for "${also.meaning}" use ${target}: search "${also.say}"`)
      }
    }
  })
  if (moved) rows.sort(order)
  return lines.length ? { code: 'see_also', text: `see also: ${[...new Set(lines)].join('; ')}.` } : null
}

/** The two halves of a compound phrase ("vé máy bay" = "vé" + "máy bay") when the pack lists icons for each half: the first split of the words into two parts the tables know. */
function compoundParts(unit, pack) {
  const ws = unit.text.split(' ')
  if (ws.length < 2) return null
  // (a half is what the pack's own list names for it, or the icons whose glossary has it as a whole phrase: "vé" is spelled by `ticket`)
  const list = (w) => { const f = synLookup(w.map((x) => [x, x])); return [...new Set([...(f ? PREFERRED[pack.id]?.[f.key] ?? [] : []), ...(pack.index?.[0]?.owners.get(stemKey(w.join(' '))) ?? [])])] }
  for (let k = 1; k < ws.length; k += 1) {
    const [a, b] = [list(ws.slice(0, k)), list(ws.slice(k))]
    // (two THINGS: a control or a status word beside an object is "the object of the control", whose own list says which comes first: "upload photo", "payment success")
    const modifier = (w) => { const half = ws.slice(w[0], w[1]); return [half.join(' '), ...half].some((x) => ACTION.has(x) || ACTION.has(stemKey(x)) || STATUS_WORD.has(x) || STATE.has(x) || FUNC_KEYS.has(stemKey(x))) }
    if (a.length && b.length && !modifier([0, k]) && !modifier([k, ws.length])) return { left: ws.slice(0, k).join(' '), right: ws.slice(k).join(' '), a, b }
  }
  return null
}

/**
 * The rows to show. With one pack: the best `limit`. With several: each pack gets its share of the list first (its best
 * ceil(limit / packs) rows that clear the evidence floor), so a pack with a curated vocabulary that scores higher everywhere
 * cannot hide the others; free places are then filled by score. Order is by score either way.
 */
function pickRows(rows, packCount, limit, order) {
  if (packCount <= 1 || rows.length <= limit) return rows.slice(0, limit)
  const quota = Math.ceil(limit / packCount)
  const chosen = new Set()
  const taken = {}
  // (every pack's best row first, then up to the quota: with seven packs and eight rows a pack whose best row scores lower than the others' second rows would otherwise never be listed)
  for (const q of quota > 1 ? [1, quota] : [quota]) {
    for (const row of rows) {
      if (chosen.size >= limit) break
      if (!chosen.has(row) && (taken[row.pack] ?? 0) < q && row.score >= SCORE_FLOOR) { chosen.add(row); taken[row.pack] = (taken[row.pack] ?? 0) + 1 }
    }
  }
  for (const row of rows) {
    if (chosen.size >= limit) break
    chosen.add(row)
  }
  return [...chosen].sort(order)
}

/**
 * Rank icons for a free-text intent.
 * @returns {{pack:string,name:string,category:string,score:number}[]}
 */
export function search(query, opts = {}) {
  return searchWithConfidence(query, opts).results
}

/**
 * A style id of a searched pack typed as a query word ("user filled", "settings fill", "heart bold duotone") is a style filter, not a search term:
 * as a term it matches tags of unrelated icons (a paint bucket). Returns the query without the word, the style, and the packs that have the style.
 * Not read as a style: a query of that word alone; a word that is also a word of the shared intent table (light, bold) or a token of an icon name
 * in the searched packs (text-bold, text-outline), because then it can mean that icon.
 */
function readStyleWord(query, targets) {
  const toks = query.trim().split(/\s+/).filter(Boolean)
  if (toks.length < 2) return null
  const clean = (t) => t.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}-]+$/gu, '')
  for (const n of [2, 1]) {
    for (let i = 0; i + n <= toks.length; i += 1) {
      const typed = toks.slice(i, i + n).map(clean).join(n === 2 ? ' ' : '')
      const id = n === 2 ? typed.replace(' ', '-') : typed
      const owners = targets.filter((p) => !isSingle(p) && p.styles.some((x) => x.id === id))
      if (!owners.length || (n === 1 && toks.length === 1)) continue
      const rest = [...toks.slice(0, i), ...toks.slice(i + n)]
      // A FAMILY WORD of a pack whose styles are words ("home rounded", "home sharp": the families of the pack's looks data) is the style of that family, though it is also a word of some icon names ("rounded-corner",
      // "turn-sharp-left"); it stays a search word when the other words of the request are in the same icon's name ("sharp turn", "rounded corner") or the pack's own phrase for it (the tables know the pair).
      const family = owners.filter((p) => p.looks?.filled?.family && Object.hasOwn(p.looks.filled.family, id))
      const restWords = rest.map((t) => normalize(clean(t))).filter((w) => w && !STOP.has(w))
      const inName = family.length && restWords.length && family.some((p) => p.icons.some((ic) => { const nt = ic.name.split('-'); return nt.includes(id) && restWords.every((w) => nt.some((x) => stem(x) === stem(w))) }))
      if (isIntentWord(id, targets) && !(family.length && !inName)) continue
      return { typed: toks.slice(i, i + n).join(' '), style: id, packs: owners, query: rest.join(' ') }
    }
  }
  return readViStyleWord(toks, clean, targets)
}
/**
 * The look word of a request to a pack with outline / fill twins ("heart filled", "tô đặc trái tim", "star outline"): the pack has one style, so the word is no style id and no `--style`: it asks for the -fill twin ("filled",
 * "fill", "solid", "tô đặc", "dạng đặc") or for the plain outline icon ("outline", "outlined", "viền"). Read only when no pack of the search has a style of that name (readStyleWord answers first), and never for a lone word,
 * a word of the shared intent table, or a Vietnamese phrase the tables know. Returns the query without the word, the look, and the packs with twins.
 */
const TWIN_WORDS = { filled: 'filled', fill: 'filled', solid: 'filled', outline: 'outline', outlined: 'outline' }
function readTwinWord(query, targets) {
  const owners = targets.filter((p) => p.twins)
  if (!owners.length) return null
  const toks = query.trim().split(/\s+/).filter(Boolean)
  if (toks.length < 2) return null
  if (queryIsPhrase(query, owners)) return null // (the whole request is a phrase of the tables: the look word in it is part of the icon's name)
  const clean = (t) => t.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}-]+$/gu, '')
  for (let i = 0; i < toks.length; i += 1) {
    const word = clean(toks[i])
    const kind = TWIN_WORDS[word]
    if (!kind) continue
    if (Object.keys(SYNONYMS).some((k) => k.split(' ').includes(word))) continue
    return { typed: toks[i], kind, packs: owners, query: [...toks.slice(0, i), ...toks.slice(i + 1)].join(' ') }
  }
  const vi = readViStyleWord(toks, clean, owners, true)
  return vi && vi.query.trim() ? { typed: vi.typed, kind: vi.style === 'outline' ? 'outline' : 'filled', packs: owners, query: vi.query } : null
}
/**
 * The Vietnamese words for a style, keyed by the style id they mean (a small table, read ONLY for a style id the searched pack has; the first id the pack has, in this order, wins):
 * "tô đặc / dạng đặc / kiểu đặc" is the fill-kind style (filled, fill, solid: the one the pack pairs with an outline style), "viền / nét viền / dạng viền" the outline one, "đậm" bold, "mảnh" thin or light.
 * Never read as a style when the words are part of a longer phrase the tables know ("tô màu", a glossary phrase with "viền" in it), and a word typed without diacritics only when it is not itself a word of the tables
 * or of an icon name ("dam" is a dam, "đậm" is bold).
 */
const VI_STYLE_WORDS = {
  filled: ['tô đặc', 'dạng đặc', 'kiểu đặc', 'nét đặc'], fill: ['tô đặc', 'dạng đặc', 'kiểu đặc', 'nét đặc'], solid: ['tô đặc', 'dạng đặc', 'kiểu đặc', 'nét đặc'],
  outline: ['viền', 'nét viền', 'dạng viền', 'kiểu viền'],
  bold: ['đậm', 'nét đậm', 'dạng đậm'],
  thin: ['mảnh', 'nét mảnh', 'dạng mảnh'], light: ['mảnh', 'nét mảnh', 'dạng mảnh'],
}
function readViStyleWord(toks, clean, targets, twin = false) {
  const owns = typeof twin === 'function' ? twin : (p) => p.twins // (twin: true = the packs with twins; a function = the packs it accepts)
  const voc = vocabulary(targets)
  const typedOf = (i, n) => toks.slice(i, i + n).map(clean)
  const known = (words) => { const k = stemKey(words.map(normalize).join(' ')); return voc.gloss.has(k) || SYN.has(k) || SYN_STEM.has(k) }
  for (const n of [2, 1]) {
    for (let i = 0; i + n <= toks.length; i += 1) {
      const win = typedOf(i, n)
      const typed = win.map((w) => keep(w)).join(' ')
      const stripped = win.map(normalize).join(' ')
      if (n === 2 && known(win)) continue // (the two words are a phrase of the tables)
      // part of a longer known phrase of the query ("viền ảnh", "nét viền mỏng"): not a style
      let inside = false
      for (let a = Math.max(0, i - 3); a <= i && !inside; a += 1) for (let b = i + n; b <= Math.min(toks.length, a + 5) && !inside; b += 1) if (b - a > n && a <= i && b >= i + n && known(typedOf(a, b - a))) inside = true
      // (the exception: for a pack with twins, a filled-look phrase is the look even inside a longer phrase the glossary knows, "trái tim tô đặc" is "trái tim" + "tô đặc": the glossary gives the -fill icons that phrase for the same reason)
      if (inside && !twin) continue
      for (const p of targets) {
        if (twin ? !owns(p) : isSingle(p)) continue
        for (const [id, phrases] of Object.entries(VI_STYLE_WORDS)) {
          if (twin ? !(id === 'filled' || id === 'outline') : !p.styles.some((s) => s.id === id)) continue
          const hit = phrases.some((ph) => keep(ph) === typed || (normalize(ph) === stripped && typed === stripped && !(n === 1 && isIntentWord(stripped, targets))))
          if (!hit) continue
          if (inside && id !== 'filled') continue
          const owners = twin ? targets.filter(owns) : targets.filter((x) => !isSingle(x) && x.styles.some((s) => s.id === id))
          return { typed: toks.slice(i, i + n).join(' '), style: id, packs: owners, query: [...toks.slice(0, i), ...toks.slice(i + n)].join(' ') }
        }
      }
    }
  }
  return null
}
/**
 * THE FILLED LOOK, per pack. A request can ask for the filled look of an icon with a look word: "filled", "fill", "solid" ("heart filled"), a Vietnamese phrase ("tô đặc", "dạng đặc", "kiểu đặc", "nét đặc"),
 * or a selected-state word next to an icon noun ("selected", "đã chọn", "đang chọn": "ngôi sao đã chọn" is the filled star; "active" is NOT one: it is set aside in either order, see `state_not_drawn`). Each pack says the look its own way, and that is DATA on the pack
 * (pack.json "looks", in the catalog head as `looks`): a style id (Tabler `filled`, Heroicons `solid`, Phosphor `fill`, Solar `bold`) or the twin relation (Bootstrap: the -fill twin of the icon). A pack that
 * has no such look (Lucide) is the only one left out. Nothing here names a pack.
 * Not read: a lone word, a request that is itself a phrase of the tables ("selected" with nothing to be selected), a selected-state word inside a longer phrase the tables know, and (for the words that
 * are also words of the intent table) a word the table has.
 * Returns the request without the word, the word as typed, and whether it was a selected-state word.
 */
/**
 * The style a pack says the filled look with, for the style the request is already in (--style). `{style}`: that one style. `{family, default}` (Material Symbols: every family has its own filled style):
 * the base style named maps to its filled style (rounded -> rounded-fill), a filled style stays itself, and a request that names no family gets `default`. `{twin}` has no style (null).
 */
function filledStyleOf(f, requested) {
  if (f.style) return f.style
  if (!f.family) return null
  if (requested && Object.hasOwn(f.family, requested)) return f.family[requested]
  if (requested && Object.values(f.family).includes(requested)) return requested
  return f.default
}
/** --style names a base or a filled style of a pack with the per-family filled look: a look word is still read, with that family. */
const familyLookStyle = (style, targets) => Boolean(style) && targets.some((p) => p.looks?.filled?.family && (Object.hasOwn(p.looks.filled.family, style) || Object.values(p.looks.filled.family).includes(style)))
const LOOK_WORDS = new Set(['filled', 'fill', 'solid'])
const STATE_WORDS = new Set(['selected']) // ("active", "enabled" are no look words: "active users" is the users icon, "active tab" the tab icon)
const LOOK_VI = ['tô đặc', 'dạng đặc', 'kiểu đặc', 'nét đặc']
const STATE_VI = ['đã chọn', 'đang chọn']
function readLookWord(query, targets) {
  const noForm = !targets.some((p) => p.looks?.filled) // (no pack with a filled look: only a selected-state word is read, to be dropped with a note)
  const toks = query.trim().split(/\s+/).filter(Boolean)
  if (toks.length < 2) return null
  if (queryIsPhrase(query, targets)) return null // (the whole request is a phrase of the tables, "bảng kẹp tô đặc": it names its icon)
  const clean = (t) => t.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}-]+$/gu, '')
  let voc = null // (read only for a selected-state word: most requests have no look word and never build it)
  const typedOf = (i, n) => toks.slice(i, i + n).map(clean)
  const known = (words) => { voc ??= vocabulary(targets); const k = stemKey(words.map(normalize).join(' ')); return voc.gloss.has(k) || SYN.has(k) || SYN_STEM.has(k) }
  const viHit = (list, typed, stripped) => list.some((ph) => keep(ph) === typed || (normalize(ph) === stripped && typed === stripped))
  for (const n of [2, 1]) {
    for (let i = 0; i + n <= toks.length; i += 1) {
      const win = typedOf(i, n)
      const typed = win.map((w) => keep(w)).join(' ')
      const stripped = win.map(normalize).join(' ')
      let state = false
      if (n === 1 && LOOK_WORDS.has(typed)) { /* a look word */ }
      else if (n === 1 && STATE_WORDS.has(typed)) state = true
      else if (n === 2 && viHit(LOOK_VI, typed, stripped)) { /* a Vietnamese look phrase */ }
      else if (n === 2 && viHit(STATE_VI, typed, stripped)) state = true
      else continue
      if (noForm && !state) continue
      const rest = [...toks.slice(0, i), ...toks.slice(i + n)]
      if (!rest.length) continue
      // the look words of the intent table ("solid" as a word of a key) are the table's; the selected-state words are read next to an icon noun unless the whole request or a longer phrase around them is known
      if (!state && n === 1 && Object.keys(SYNONYMS).some((k) => k.split(' ').includes(typed))) continue
      if (state) {
        if (known(toks.map(clean))) continue
        let inside = false
        for (let a = Math.max(0, i - 3); a <= i && !inside; a += 1) for (let b = i + n; b <= Math.min(toks.length, a + 5) && !inside; b += 1) if (b - a > n && known(typedOf(a, b - a))) inside = true
        if (inside) continue
        if (rest.every((t) => STOP.has(normalize(clean(t))))) continue
      }
      return { typed: toks.slice(i, i + n).join(' '), kind: 'filled', state, query: rest.join(' '), ...(noForm ? { noForm: true } : {}) }
    }
  }
  return null
}
/**
 * "fill" alone, or next to a colour or paint word ("fill color", "color fill", "background fill", "fill tool"), is the paint action (the paint bucket), not a request for a filled twin: it is read as "paint bucket"
 * before any look or style word is read. "heart fill", "fill heart" (a thing and a look word) stay the look.
 */
const PAINT_WORDS = new Set(['color', 'colors', 'colour', 'colours', 'paint', 'background', 'bg', 'with', 'tool', 'the', 'a'])
function readPaintFill(query) {
  const toks = query.trim().split(/\s+/).filter(Boolean).map(normalize)
  if (!toks.includes('fill') || !toks.every((t) => t === 'fill' || PAINT_WORDS.has(t))) return null
  if (toks.length === 1 || toks.some((t) => t === 'color' || t === 'colors' || t === 'colour' || t === 'colours' || t === 'paint' || t === 'background' || t === 'bg' || t === 'tool')) return 'paint bucket'
  return null
}
const byScore = (a, b) => b.score - a.score || (a.name < b.name ? -1 : 1)
/**
 * A look word in a request to several packs: each pack answers it its own way (see readLookWord), the answers are merged by score. Each pack reads the word itself (a pack whose own glossary knows the phrase around a
 * selected-state word answers the request as it stands). Null when no searched pack has a filled look to read it with.
 */
function searchLook(query0, looks, targets, { category, limit, echoFloor, unfilteredFirst, style = null }) {
  const first = [...looks.values()].find(Boolean)
  const subs = []
  const left = []
  const plain = []
  for (const p of targets) {
    const f = p.looks?.filled
    if (!f) { left.push(p); continue }
    const look = looks.get(p)
    let res
    if (!look) {
      plain.push(p)
      res = searchWithConfidence(query0, { packs: [p], pack: p.id, category, limit, echoFloor, unfilteredFirst })
    } else if (f.twin) {
      // (the whole request is an icon's own name in this pack, "heart fill": that icon, as ever)
      res = exactNames(query0, [p])[p.id]
        ? searchWithConfidence(query0, { packs: [p], pack: p.id, category, limit, echoFloor, readStyleWords: false })
        : searchWithConfidence(look.query, { packs: [p], pack: p.id, category, limit, echoFloor, lookRead: look })
    } else res = searchWithConfidence(look.query, { packs: [p], pack: p.id, style: filledStyleOf(f, style), category, limit, echoFloor, unfilteredFirst, selectedState: look.state })
    subs.push({ p, f, res, read: Boolean(look) })
  }
  if (!subs.some((s) => s.read)) return null
  const rows = subs.flatMap((s) => s.res.results).sort(byScore)
  const results = pickRows(rows, subs.length, limit, byScore)
  const topSub = subs.find((s) => s.res.results.includes(results[0])) ?? subs[0]
  const t = topSub.res
  const readSubs = subs.filter((s) => s.read)
  const byPack = Object.fromEntries(readSubs.map((s) => [s.p.id, s.f.family ? { style: filledStyleOf(s.f, style) } : s.f]))
  const way = readSubs.map((s) => (s.f.twin ? `the -fill twin icon in ${s.p.id}` : s.f.family ? `--style ${filledStyleOf(s.f, style)} in ${s.p.id} (the filled style of the ${style ? `${style} family you asked for` : `outlined family, the default; --style rounded or --style sharp reads it for another family`})` : `--style ${s.f.style} in ${s.p.id}`)).join(', ')
  const text = `read "${first.typed}" as ${first.saved ? 'a saved state, which is drawn as the filled look' : `the filled look${first.state ? ' (a selected state is drawn filled)' : ''}, not as a search word (searched "${first.query}")`}: each pack says it its own way: ${way}.${left.length ? ` Left out, they have no filled form: ${left.map((p) => p.id).join(', ')}.` : ''}${plain.length ? ` Searched as typed, the words are a phrase of their own there: ${plain.map((p) => p.id).join(', ')}.` : ''} Pass --pack <id> to search one pack, and --style to choose one of its styles yourself.`
  const notes = [{ code: 'look_read', text }]
  for (const s of subs) for (const n of s.res.notes) if (n.code !== 'style_read' && n.code !== 'twin_read' && !notes.some((x) => x.text === n.text)) notes.push(n)
  return {
    query: query0, confident: t.confident, confidence: t.confidence, unmatched: t.unmatched, ignored: t.ignored, corrected: t.corrected, message: t.message, brandNote: t.brandNote, notes,
    ...(t.longRequest ? { longRequest: t.longRequest } : {}),
    lookRead: { typed: first.typed, kind: first.kind, state: first.state, byPack, leftOut: left.map((p) => p.id), ...(plain.length ? { asTyped: plain.map((p) => p.id) } : {}) },
    results,
  }
}
let intentWords = null
const isIntentWord = (w, packs) => {
  intentWords ??= new Set(Object.keys(SYNONYMS).flatMap((k) => k.split(' ')))
  return intentWords.has(w) || packs.some((p) => p.icons.some((i) => i.name.split('-').includes(w)))
}

/**
 * A WORD TYPED WITHOUT DIACRITICS can be two words: "tim" is the heart ("trái tim") and the "tìm" of "tìm kiếm" (search), "dung" is "dừng" (stop) and "đúng" (correct). The accent sets are the glossaries' own words that
 * fold to the same letters (the same sets tools/test/helpers/variants.mjs derives for the accent tests). An unaccented single word is AMBIGUOUS when two of its spellings are each a PRIMARY phrase of an icon: the word is
 * a whole glossary phrase of it or a word of its first glossary phrase, or the table has the spelling as a key. Then the answer shows the best icon of each reading in the top rows, says so in one line, and is never
 * "high" for one reading alone. A longer phrase ("tìm kiếm" typed "tim kiem") or an unambiguous word ("xoa", "luu", "cai dat") is not touched.
 */
const accentFold = new WeakMap() // vocabulary -> Map(folded single word -> Set(its spellings with diacritics))
function accentSpellingsOf(targets, q) {
  const out = new Set()
  for (const p of targets) {
    const voc = vocabulary([p]) // (the pack's own vocabulary: the reading of the query already built it)
    let m = accentFold.get(voc)
    if (!m) {
      m = new Map()
      const add = (w) => { const f = normalize(w); if (f !== w && !/[\d\s]/.test(w)) { if (!m.has(f)) m.set(f, new Set()); m.get(f).add(w) } }
      for (const w of voc.glossDia) add(w)
      for (const set of DIA_PLAIN.values()) for (const w of set) add(w)
      accentFold.set(voc, m)
    }
    for (const w of m.get(q) ?? []) out.add(w)
  }
  return out
}
/** Does the icon have the spelling as a primary phrase: a whole glossary phrase (and, with `inFirst`, also a word of its first glossary phrase: "tim" of "trái tim")? */
function primaryLink(pack, name, spelling, inFirst = false) {
  const icon = pack?.byName.get(name)
  if (!icon) return false
  const lists = Object.values(icon.glossary ?? {})
  if (lists.some((l) => l.some((ph) => keep(ph) === spelling))) return true
  return inFirst && lists.some((l) => l[0] && keep(l[0]).split(' ').includes(spelling))
}
const baseOf = (pack, name) => `${pack.id}/${outlineTwinOf(pack, name) ?? name}`
function accentReadings(res, query0, opts, targets, lone = null) {
  // (the word the request comes down to: the query itself when it is one word, or the one content word left once the words that carry no icon ("nút", "button") are dropped: "nút tim")
  const q = lone ?? query0.trim()
  if (!res.results.length || !/^\p{L}+$/u.test(q) || normalize(q) !== q.toLowerCase()) return null
  const spellings = accentSpellingsOf(targets, q.toLowerCase())
  if (!spellings.size) return null
  if (Object.keys(exactNames(q, targets)).length) return null // (an icon's own name is not a word with two readings)
  const packOf = (id) => targets.find((x) => x.id === id)
  const readings = []
  for (const sp of [...spellings].sort()) {
    const sub = searchWithConfidence(sp, { ...opts, readStyleWords: false, unfilteredFirst: false, readAccents: false })
    const t = sub.results[0]
    if (!t || (sub.confidence !== 'high' && sub.confidence !== 'medium')) continue
    if (!SYN_DIA.has(sp) && !primaryLink(packOf(t.pack), t.name, sp)) continue
    readings.push({ spelling: sp, row: t })
  }
  // the word as typed, a primary phrase of an icon of its own: the first row of the plain answer that has it
  // (looked for among more rows than the answer lists: the heart is "tim" and sits below the pack's own reading of the word)
  const wide = searchWithConfidence(q, { ...opts, limit: 80, readStyleWords: false, unfilteredFirst: false, readAccents: false }).results
  const own = wide.find((r) => primaryLink(packOf(r.pack), r.name, q.toLowerCase(), true))
  if (own) readings.push({ spelling: q.toLowerCase(), row: own })
  const distinct = []
  for (const r of readings) if (!distinct.some((d) => baseOf(packOf(d.row.pack), d.row.name) === baseOf(packOf(r.row.pack), r.row.name))) distinct.push(r)
  return distinct.length >= 2 ? distinct.slice(0, 3) : null
}

/**
 * Like search(), plus an honest verdict on whether the best result really is what the user asked for.
 *   high    every part of the query matched a name/synonym/alias
 *   medium  most of it matched; check the icon visually matches the intent
 *   low     weak or partial evidence, or a word the pack has no concept for (brand, object): say no icon fits
 *   none    no result at all
 * @returns {{query:string, confident:boolean, confidence:'high'|'medium'|'low'|'none', unmatched:string[], message:string, results:object[]}}
 */
/** How a pack shows the selected / active state of a control whose icon does not draw it: its filled form where it has one (from `looks.filled`), a colour where it has none. */
function selectedStateHint(p, name, requested) {
  const f = p?.looks?.filled
  if (!f) return `For a control that toggles, ${p ? `${p.id} has no filled form: ` : ''}show the selected state with colour (never another icon); otherwise colour alone says it.`
  if (f.twin) {
    const twin = fillTwinOf(p, name)
    return twin ? `For a control that toggles, the selected state is its filled twin ${twin} (the plain ${name} otherwise); otherwise show the state with colour.` : `For a control that toggles, ${name} has no filled twin: show the selected state with colour; otherwise colour alone says it.`
  }
  const st = filledStyleOf(f, requested)
  return `For a control that toggles, the selected state is its filled form, --style ${st} (the plain style otherwise); otherwise show the state with colour.`
}
const styleReadNote = (styleRead, query, left) => ({ code: 'style_read', text: `read "${styleRead.typed}" as --style ${styleRead.style}, not as a search word (searched "${query}"${left.length ? `; left out, they have no ${styleRead.style} style: ${left.map((p) => p.id).join(', ')}` : ''}). Pass a style with --style.` })
/** What the search says when the best answer exists but not in the style asked for (the words of `get --style`, requireAvailable and toggleNotes). */
const styleUnavailableNote = (name, style, has, full) => ({ code: 'style_unavailable', text: `"${name}" has no ${style} form (styles it has: ${has.join(', ')}). Keep ${full} in both states and show the selected state with colour; never substitute another icon. The icon exists: change its colour (a tinted background works too; on the web also strokeWidth) instead of its shape.` })
/** What the search says when a selected-state word meets a pack with no filled form (Lucide): the word is dropped, the plain icon answers, the state is shown with colour. */
const noFilledFormNote = (read, targets) => ({ code: 'no_filled_form', text: read.saved ? `read "${read.typed}" as a saved state, which other packs draw as the filled bookmark; ${targets.map((p) => p.id).join(', ')} has no filled form, so the plain bookmark answers it. Keep it in both states and show the saved state with colour; never substitute another icon.` : `read "${read.typed}" as a selected state, which other packs draw as the filled icon; ${targets.map((p) => p.id).join(', ')} has no filled form, so the word is not searched (it would match a check-mark variant, a different icon) and the plain icon answers. Keep it in both states and show the selected state with colour; never substitute another icon.` })
export function searchWithConfidence(query0, { packs = loadPacks(), pack, category, style, limit = 8, echoFloor = true, readStyleWords = true, unfilteredFirst = true, lookRead = null, readAccents = true, selectedState = false } = {}) {
  let query = query0
  let targets = packs.filter((p) => !pack || p.id === pack)
  // A brand name typed apart ("solid js", "thin giverse") is a brand, not a style or look word followed by something: no style or look word is read from it.
  if (readStyleWords && typedApartBrand(tokenPairs(query).map((pr) => pr[0]))) readStyleWords = false
  // "fill" alone or beside a colour / paint word is the paint action: the paint bucket, never the filled look.
  let paintRead = null
  if (readStyleWords && !style && !lookRead) {
    const paint = readPaintFill(query)
    if (paint) { paintRead = { typed: query.trim(), as: paint }; query = paint; readStyleWords = false }
  }
  let noForm = null // a selected-state word in a request to packs that have no filled look at all: dropped, with a note
  // A look word (filled, solid, tô đặc, selected ...) is read per pack from the pack's own data. One searched pack that already reads the word as its own style id or twin word keeps its old reading.
  if (readStyleWords && (!style || familyLookStyle(style, targets)) && !lookRead) {
    // (a request that is an icon's own name in a pack, "layers selected", "square dashed top solid", is that icon there: its words are not look words)
    const looks = new Map(targets.map((p) => [p, exactNames(query, [p])[p.id] && !p.looks?.filled?.twin ? null : readLookWord(query, [p])]))
    const look = [...looks.values()].find((l) => l && !l.noForm)
    if (look && (look.state || targets.length > 1 || !(readStyleWord(query, targets) || readTwinWord(query, targets)))) {
      const merged = searchLook(query0, looks, targets, { category, limit, echoFloor, unfilteredFirst, style })
      if (merged) return merged
    }
    // (no searched pack has a filled look: "star selected" is the star; the state word is not searched, it would match a check-mark variant)
    if (!look && !style) {
      noForm = [...looks.values()].find(Boolean) ?? null
      if (noForm) query = noForm.query
    }
  }
  // The outline look ("home outline", "trái tim viền"): read per pack from the pack's own data, like the filled look. One searched pack that already reads the word as its own style id or twin word keeps its reading.
  if (readStyleWords && (!style || familyLookStyle(style, targets)) && !lookRead) {
    // (not when the request without its negation words is an icon's own name in the pack: "scale outline disabled" is the crossed variant of `scale-outline`, like "shield fill off")
    const unnegatedOutline = query.split(/\s+/).filter((w) => !NEGATION_WORDS.includes(w.toLowerCase())).join(' ')
    const reads = new Map(targets.map((p) => [p, p.looks?.outline && !exactNames(unnegatedOutline, [p])[p.id] ? readOutlineWord(query, [p]) : null]))
    if ([...reads.values()].some(Boolean) && (targets.length > 1 || !(readStyleWord(query, targets) || readTwinWord(query, targets)))) {
      const merged = searchOutlineLook(query0, reads, targets, { category, limit, echoFloor, unfilteredFirst, style })
      if (merged) return merged
    }
  }
  // A style id typed as a word ("user filled", "settings fill") is a style filter, not a search term: it would match tags of unrelated icons (a paint bucket).
  let styleRead = null
  if (readStyleWords && !style && !lookRead) {
    styleRead = readStyleWord(query, targets)
    if (styleRead) ({ query, style, packs: targets } = { query: styleRead.query, style: styleRead.style, packs: styleRead.packs })
  }
  // A pack with outline / fill twins has no style to read: a look word ("heart filled", "tô đặc") asks for the -fill twin (or the plain icon), see applyTwins.
  let twinRead = lookRead ? { typed: lookRead.typed, kind: lookRead.kind, packs: targets.filter((p) => p.twins), query } : null
  // (not when the whole query is an icon's name: "pin fill" is `pin-fill`, "person check fill" is `person-check-fill`)
  // (nor when the query without its negation words is one: "shield fill off" is the crossed variant of the icon shield-fill)
  const unnegated = query.split(/\s+/).filter((w) => !NEGATION_WORDS.includes(w.toLowerCase())).join(' ')
  if (readStyleWords && !style && !lookRead && !Object.keys(exactNames(query, targets)).length && !Object.keys(exactNames(unnegated, targets)).length) {
    twinRead = readTwinWord(query, targets)
    if (twinRead) query = twinRead.query
  }
  // --style on a pack whose style has only some of the icons: the search is ranked FIRST WITHOUT the style filter. When the best answer has the style, the filtered list below is the answer as before; when it
  // lacks it, the answer says so (never a quiet substitute): that icon first, marked hasStyle:false, then the icons that do have the style, and the confidence is not high.
  if (style && unfilteredFirst && targets.some((p) => p.coverage?.[style])) {
    const base = searchWithConfidence(query, { packs: targets, category, limit: Math.max(limit, 8), echoFloor, readStyleWords: false, selectedState })
    const bt = base.results[0]
    const bp = bt && targets.find((p) => p.id === bt.pack)
    if (bp?.coverage?.[style] && !hasStyle(bp, bt.name, style)) {
      const alt = searchWithConfidence(query, { packs: targets, category, style, limit, echoFloor, readStyleWords: false, unfilteredFirst: false, selectedState })
      const has = stylesOf(bp, bt.name)
      const full = bp.styles.find((x) => !isPartialStyle(bp, x.id)).id
      const note = styleUnavailableNote(bt.name, style, has, full)
      const left = styleRead ? packs.filter((p) => (!pack || p.id === pack) && !targets.includes(p)) : []
      const first = Object.assign(bt, { hasStyle: false })
      // (the alternatives are real candidates only: a row under the evidence floor is an echo of a shared word, not another icon for the request)
      const others = alt.results.filter((r) => !(r.pack === bt.pack && r.name === bt.name) && r.score >= SCORE_FLOOR).slice(0, Math.max(0, limit - 1)).map((r) => Object.assign(r, { hasStyle: true }))
      return {
        ...base, query: query0, confident: false, confidence: 'low', message: note.text, results: [first, ...others],
        notes: [...(styleRead ? [styleReadNote(styleRead, query, left)] : []), ...base.notes, note],
        ...(styleRead ? { styleRead: { typed: styleRead.typed, style: styleRead.style, packs: targets.map((p) => p.id) } } : {}),
        styleGap: { name: bt.name, pack: bp.id, style, has },
      }
    }
  }
  // Each pack is scored against a reading of the query made with that pack's own vocabulary: a glossary phrase one pack has
  // ("mũi tên xuống") must not swallow the words for a pack that does not have it, and a word only one pack knows ("twitch")
  // is not "unmatched" for that pack.
  const readings = targets.map((p) => parseQuery(query, [p]))
  // With a style that has only some of the pack's icons, the pack's picks for an intent are the ones that exist in it: the first pick with that style is the answer.
  targets.forEach((p, i) => {
    if (style && p.coverage?.[style]) for (const u of readings[i].units) if (u.pref?.[p.id]?.length) u.pref[p.id] = u.pref[p.id].filter((n) => hasStyle(p, n, style))
  })
  const rows = []
  targets.forEach((p, i) => {
    const ranked = rankPack(p, readings[i], category, style)
    if (readings[i].units.length === 1 && readings[i].units[0].ambiguous) openSenses(ranked, p, readings[i].units[0])
    for (const row of ranked) {
      row.meta.q = readings[i]
      rows.push(row)
    }
  })
  const order = (a, b) => b.score - a.score || a.meta.toks - b.meta.toks || a.meta.variantSuffix - b.meta.variantSuffix || (a.name < b.name ? -1 : 1)
  // (a row some step added, an ambiguous sense or a negated variant, may lack the style the search is filtered by: it is no answer in that style)
  if (style) for (let k = rows.length - 1; k >= 0; k -= 1) { const rp = targets.find((x) => x.id === rows[k].pack); if (rp?.coverage?.[style] && !hasStyle(rp, rows[k].name, style)) rows.splice(k, 1) }
  rows.sort(order)
  applyTwins(rows, targets, twinRead?.kind ?? null, readings)
  rows.sort(order)
  foldVariants(rows, targets, order)
  const seeAlsoNote = applySeeAlso(rows, targets, readings, order, Boolean(lookRead?.state || selectedState))
  // "saved", "đã lưu": a saved state is the selected state of the bookmark, which every pack says its own way (the filled look): the answer is read through the pack's looks data like "bookmark selected", so the packs agree.
  const savedState = readStyleWords && (!style || familyLookStyle(style, targets)) && !lookRead && !selectedState ? readings.map((r) => r.savedState).find(Boolean) : null
  if (savedState && targets.some((p) => p.looks?.filled)) {
    const look = { typed: savedState, kind: 'filled', state: true, saved: true, query }
    const merged = searchLook(query0, new Map(targets.map((p) => [p, p.looks?.filled ? look : null])), targets, { category, limit, echoFloor, unfilteredFirst, style })
    if (merged) return merged
  }
  let results = pickRows(rows, targets.length, limit, order)
  const top = results[0]
  // The reading of the pack the best result comes from; with no result, a word is unmatched only when no searched pack knows it.
  const q = top
    ? top.meta.q
    : { ...readings[0], unmatched: readings.length ? readings[0].unmatched.filter((w) => readings.every((r) => r.unmatched.includes(w))) : [] }
  const n = q.content.length
  let confidence = 'none'
  let statusNote = null
  let bareBrand = null // a bare brand name ("momo") no searched pack has the logo of
  let lookalikeNote = null
  let compoundNote = null
  let gap = [] // parts of the query the best result's pack has no icon for and the result does not cover
  // no result at all, and the query names an intent every searched pack lists as having no icon ("submarine"): that is the missing concept
  if (!top) gap = [...new Set(q.content.filter((u) => targets.length && targets.every((p, i) => readings[i].content.some((c) => c.text === u.text && c.noIcon?.[p.id]))).map((u) => u.typed || u.text))]
  const forced = Boolean(top?.meta.forced) // the query is the icon's exact name, or a brand request the pack answers with its logo
  if (forced) confidence = 'high'
  else if (top) {
    const { cov } = top.meta
    // (an icon the pack's own list for the negation word names, `volume-mute` for "mute", an icon named by the word itself (Solar `muted`), or whose name crosses the thing out (`-off`, `-slash`, `-x`, `-mute`)
    // IS a crossed-out icon: "muted audio" is not a plain icon, and the word that negates is evidence for it)
    const crossedPick = (u) => (u.pref[top.pack] ?? []).includes(top.name) || top.name.split('-').some((tok) => CROSS_SUFFIXES.includes(tok) || tok === u.text)
    const negPick = q.units.some((u) => u.minor && u.state?.order && crossedPick(u))
    const ev = negPick ? Math.max(top.meta.ev, 3.5) : top.meta.ev
    // A content word this set has no concept for is never "confident", however well the rest matched.
    const unknown = q.unmatched.length
    // A part of the query that the pack itself lists as having no icon ("coffee" in "coffee cup": an explicit empty preferred list) and that the best result does not cover is a missing concept
    // exactly like an unknown word: "cup" alone matched another sense of the word (a trophy), which says nothing about the coffee.
    // (a phrase the pack lists as having no icon, "microphone off", is not covered by an icon that only names one of its words)
    gap = q.content.filter((u) => u.noIcon?.[top.pack] && (!top.meta.hitIdx.includes(q.units.indexOf(u)) || (u.phrase && top.name !== u.kebab))).map((u) => u.typed || u.text)
    if (cov >= 0.99 && ev >= 8 && unknown === 0) confidence = 'high'
    else if (unknown === 0 && ((ev >= 8 && cov >= 0.3) || (ev >= 3.5 && cov >= 0.5))) confidence = 'medium'
    else confidence = 'low'
    // Two syllables side by side that no icon covers together ("cá heo"): the icons found answer one syllable each, which is no evidence of the phrase. Reported whole, never confident.
    const split = (q.compoundPairs ?? []).filter(([a, b]) => !(top.meta.hitIdx.includes(q.units.indexOf(a)) && top.meta.hitIdx.includes(q.units.indexOf(b))))
    for (const [, b, first] of split) gap.push(`${first} ${b.typed}`)
    // ACCENTS ARE INFORMATION: in a short form, a word typed with diacritics that is only a syllable of other phrases ("máy" of "máy ảnh"), when the best icon covers nothing of the request, is a word this set has no concept for
    // (only when the best icon covers nothing else of the request: "điều hướng" beside the covered "menu" is a tail of a phrase, not a missing concept)
    if (q.shortForm && !q.content.some((u) => top.meta.hitIdx.includes(q.units.indexOf(u)))) for (const u of q.content) if (u.syllable) gap.push(u.typed)
    if (gap.length) confidence = 'low'
    if (top.score < SCORE_FLOOR) confidence = 'low'
    // A brand request the pack did not answer with its logo (brandHits): whatever generic glyph carries the brand's word ("x logo" -> x-mark, "apple logo" -> the fruit) is not the logo.
    if (q.brand) confidence = 'low'
    // A negation ("no", "without", "không") answered by an icon that is not a crossed-out variant of anything: it answers the thing and ignores the "no"; never "high".
    // (the pack has no crossed-out variant of the thing: its plain icon says the opposite, so the answer is a guess, "low")
    if (confidence !== 'low' && q.units.some((u) => u.minor && u.state?.order) && !top.meta.variant && !top.meta.forced && !negPick) confidence = 'low'
    // A sentence about an action ("save the document") whose action the best result does not cover answers only the object noun: it can be the right neighbourhood, never "high".
    if (confidence === 'high' && q.withObject && q.units.some((u, i) => u.actionW > 1 && !top.meta.hitIdx.includes(i))) confidence = 'medium'
    // A failure word answered by a crossed-out icon ("upload fails" -> cloud-off, which means offline) that carries no error mark is a wrong answer, never a confident one.
    if (q.failure && !forced && crossedOutNotError(top.name)) confidence = 'low'
    if (q.appish && !top.meta.strong && confidence !== 'none') confidence = 'low' // "grab app": the only evidence is a shared word of some other icon
    // A lone word that only shares a word with a compound name ("grab" -> hand-grab, "telegram" -> a tag) is a guess, not a name: never "high".
    if (confidence === 'high' && n === 1 && q.content[0].literal && !top.meta.strong) confidence = 'medium'
    // A STATUS WORD NEXT TO AN OBJECT ("transfer completed", "đơn hàng bị hủy") is never silently absorbed: the best row is an icon that draws the object with the status (bag-x), or one of the pack's own icons
    // for the status; a row that draws only the object ("arrow-left-right" for "transfer completed") is not the answer to the request, so it is never "high".
    if (confidence === 'high' && !forced) {
      const marks = q.units.filter((u) => !u.functional && (u.status?.result || statusKind(u)))
      if (marks.length && q.units.some((u) => !marks.includes(u) && !u.functional && !u.state && !u.unknown && !u.status)) {
        const picks = [...new Set(marks.flatMap((u) => [...(u.pref[top.pack] ?? []), ...(u.status ? PREFERRED[top.pack]?.[u.status.key] ?? [] : [])]))]
        if (!top.meta.variant && !picks.includes(top.name)) {
          confidence = 'medium'
          statusNote = { code: 'status_not_shown', text: `"${marks[0].typed || marks[0].text}" is a status of the thing, but "${top.name}" draws only the thing. Use ${picks.slice(0, 2).join(' or ') || "the pack's icon for the status"} (the status) or an icon that draws both (the thing with a check or an x); never the bare thing.` }
        }
      }
    }
    // "ACTIVE" NEXT TO ONE ICON NOUN ("active bookmark", "bookmark active", "account is active"): the word is set aside, in either order, and the answer is the noun's icon. The icon does not draw the state: the note says so and
    // says how the pack shows a selected state (its filled form where the pack has one, a colour otherwise). The tool does not read `active` as the filled look (`selected` and `đã chọn` are the look words).
    if (q.activeStatus && !statusNote) {
      const tp = targets.find((x) => x.id === top.pack)
      statusNote = { code: 'state_not_drawn', text: `"${q.activeStatus}" is a state of the thing and was set aside (it is not read as the filled look): "${top.name}" does not draw it. ${selectedStateHint(tp, top.name, style)}` }
      // A STATE WORD AFTER AN OBJECT IS A STATUS ("account active", "subscription active", "wifi active"): the plain object is never the answer at high (the status is not drawn); an icon that wears a check or an on mark may stay.
      // In front of the noun ("active users") the word is a modifier and the noun's answer keeps its confidence.
      if (q.activeAfter && confidence === 'high' && !top.name.split('-').some((tok) => SUCCESS_MARKS.has(tok) || tok === 'on')) confidence = 'medium'
    }
    // A soft status ("sent": a message and a form are both "sent") names the result, not which icon draws it: never "high".
    if (confidence === 'high' && !forced && q.units.some((u) => u.status?.soft && !u.minor)) confidence = 'medium'
    // A COMPOUND of a kind and a subject ("vé máy bay": a ticket, and an airplane): the pack lists an icon for each word and none that draws both. When the two best rows are the icon of one word each,
    // there is no single right answer: never "high".
    if (confidence === 'high' && !forced && q.content.length === 1 && q.content[0].phrase && results.length > 1 && results[1].pack === top.pack && results[1].score >= results[0].score * COMPOUND_TIE) {
      const parts = compoundParts(q.content[0], targets.find((x) => x.id === top.pack))
      if (parts) {
        const [r1, r2] = [results[0].name, results[1].name]
        // (a row draws only one half when its name has a word of that half's icons and none of the other's: `pin-map` of "map pin" has both, `ticket` of "vé máy bay" only the ticket)
        const toks = (list) => new Set(list.flatMap((n) => n.split('-')).filter((x) => !DECOR.has(x) && !MODSUF.has(x)).map(stem))
        const [ta, tb] = [toks(parts.a), toks(parts.b)]
        const only = (mine, other) => (n) => n.split('-').map(stem).some((x) => mine.has(x)) && !n.split('-').map(stem).some((x) => other.has(x))
        // (both rows are picks the pack's own list for the phrase names: the list itself offers two different things; a combined icon (`bell-slash` for "mute notifications") is not such a pair)
        const own = q.content[0].pref[top.pack] ?? []
        if (own.includes(r1) && own.includes(r2) && ((only(ta, tb)(r1) && only(tb, ta)(r2)) || (only(tb, ta)(r1) && only(ta, tb)(r2)))) {
          confidence = 'medium'
          compoundNote = { code: 'compound_split', text: `"${q.content[0].typed || q.content[0].text}" joins two things, "${parts.left}" (${parts.a.slice(0, 2).join(', ')}) and "${parts.right}" (${parts.b.slice(0, 2).join(', ')}), and no icon draws both: "${r1}" and "${r2}" each draw one of them. Choose by what the design shows, or search one of the words.` }
        }
      }
    }
  }
  // A BRAND NAME THAT IS ALSO A WORD ("apple": the fruit in a pack that has no Apple logo): the pack's icon of that name is not the brand's mark. The answer says so and is never "high".
  // The brand names are the ones several packs ship a logo for (BRAND_WORDS, generated from the packs' brand lists); a pack that has a logo of the name answers it with that logo (brandHits).
  // (the word as typed: "framer" is read by the packs as "frame", the brand is what was typed)
  const rawWords = normalize(q.raw ?? '').split(/[^a-z0-9]+/).filter((w) => w && !ICON_WORD.has(w))
  const brandWord = rawWords.length === 1 && BRAND_WORDS.has(rawWords[0]) ? rawWords[0] : null
  if (top && brandWord && !q.brand && (confidence === 'high' || confidence === 'medium') && q.content.length === 1) {
    const topPack = targets.find((x) => x.id === top.pack)
    if (topPack && !isBrandIcon(topPack, top.name) && !brandMap(topPack).has(brandWord)) {
      if (confidence === 'high') confidence = 'medium'
      lookalikeNote = { code: 'brand_lookalike', text: `"${brandWord}" is also the name of a well-known brand, and ${top.pack} has no ${brandWord} logo: "${top.name}" is not the brand's mark. If the brand is meant, tell the user this pack has no such logo (suggest the brand's own asset); otherwise it is the ordinary thing.` }
    }
  }
  // A BARE BRAND NAME ("momo", "zalo", "grab", "apple") that no searched pack ships a logo of: the same brand request as "momo logo", with or without the marker word. Known from any pack's brand list (BRAND_ANY) or from
  // brand-words.json (BRAND_WORDS: the well-known words and the app names developers ask for). Whatever the pack answers it with (an object that shares the word, "dumpling" for momo, "grocery" for apple) carries the note
  // and is never above medium; with nothing found the message says it is a brand request. A name that is an icon of a searched pack, a generic brand word or a key of the intent table is an ordinary word: left to the rules around.
  if (rawWords.length === 1 && !q.brand && !forced && !lookalikeNote && (BRAND_WORDS.has(rawWords[0]) || BRAND_ANY.has(rawWords[0])) && !BRAND_GENERIC.has(rawWords[0]) && !targets.some((p) => brandMap(p).has(rawWords[0]) || p.byName.has(rawWords[0])) && !synLookup([[rawWords[0], rawWords[0]]])) {
    bareBrand = rawWords[0]
    // (the best row is the pack's own logo of the brand under another name, `browser-chrome` for "chrome": that is the brand's mark, nothing to warn about)
    if (top && !isBrandIcon(targets.find((x) => x.id === top.pack), top.name)) {
      if (confidence === 'high') confidence = 'medium'
      lookalikeNote = { code: 'brand_lookalike', text: `"${bareBrand}" is also the name of a well-known brand, and ${targets.length > 1 ? 'the searched packs ship' : `${targets[0].id} ships`} no ${bareBrand} logo: "${top.name}" is not the brand's mark. If the brand is meant, tell the user this pack has no such logo (suggest the brand's own asset); otherwise it is the ordinary thing.` }
    }
  }
  // A BRAND WORD THAT IS ALSO AN ORDINARY WORD ("medium", "threads", "steam", "line", "signal"): when the pack's logo would lead the bare word, the answer is not "high" and the ordinary reading's icons stand beside it, with a note
  // (the ordinary reading's icons lead, the logo follows: the bare word is rarely the brand. A brand marker in the request, "medium logo", makes it the brand request: the logo leads; when the pack's ordinary icon leads, nothing changes and "high" stays).
  let genericNote = null
  let ordinaryPick = []
  // (a brand marker in the request, "matrix icon", "medium logo", "biểu tượng threads", makes it the brand request the pack answers with its logo, `forced`: normal confidence, no cap)
  if (top && !forced && !q.brand && rawWords.length === 1 && BRAND_GENERIC.has(rawWords[0])) {
    const gp = targets.find((x) => x.id === top.pack)
    if (gp && isBrandIcon(gp, top.name)) {
      if (confidence === 'high') confidence = 'medium'
      ordinaryPick = (BRAND_GENERIC.get(rawWords[0])?.[gp.id] ?? PREFERRED[gp.id]?.[rawWords[0]] ?? PREFERRED[gp.id]?.[stem(rawWords[0])] ?? []).filter((n) => gp.byName.has(n) && !isBrandIcon(gp, n)).slice(0, 2)
      genericNote = { code: 'brand_word', text: `"${rawWords[0]}" is a brand name and also an ordinary word: ${gp.id}'s logo "${top.name}" would lead, but the ordinary reading is the more common one${ordinaryPick.length ? ` (${ordinaryPick.join(', ')})` : ''}. Say "${rawWords[0]} logo" for the brand; otherwise use the ordinary icon.` }
    }
  }
  // A BRAND NAME TYPED APART ("open ai", "you tube") that this pack ships no logo of, though another pack does: whatever the words find is not the brand's mark. The answer says so and is never "high"; the words of
  // the brand are not "unknown words" (the pack has no concept for the brand, not for "tube"), so the note says what to do instead of "stop here".
  if (q.brandJoined && !forced) {
    if (confidence === 'high') confidence = 'medium'
    lookalikeNote = { code: 'brand_lookalike', text: `"${q.raw.trim()}" spells the brand "${q.brandJoined}" apart, and ${targets.length > 1 ? 'the searched packs ship' : `${targets[0].id} ships`} no ${q.brandJoined} logo: no icon of this answer is the brand's mark. If the brand is meant, tell the user this pack has no such logo (suggest the brand's own asset); otherwise they answer the ordinary words.` }
  }
  // The best row is an icon that draws something other than its name says, and no icon of the usual meaning ranks above it (the pack has none, or nothing in the request names it): the answer is a guess, never
  // "medium" or "high". (A query that asks for what the icon really draws, or its exact name, is not read this way.)
  // (an icon the request names with evidence of its own, a pick of the pack's list or a glossary phrase (`stars` for "ai", `paper-airplane` for "send"), is meant: the note stays, the confidence does not change; only a row that matches by a shared word is a guess)
  if (top?.note && !top.meta.differs && !top.meta.forced && (confidence === 'high' || confidence === 'medium') && !top.meta.strong && !q.units.some((u) => (u.pref[top.pack] ?? []).includes(top.name))) confidence = 'low'
  const notes = []
  if (statusNote) notes.push(statusNote)
  if (lookalikeNote) notes.push(lookalikeNote)
  if (genericNote) notes.push(genericNote)
  if (compoundNote) notes.push(compoundNote)
  if (paintRead) notes.push({ code: 'paint_read', text: `read "${paintRead.typed}" as the paint action (the paint bucket), not as the filled look of an icon. For a filled icon, name the thing: "heart filled".` })
  if (noForm) notes.push(noFilledFormNote(noForm, targets))
  else if (savedState && !targets.some((p) => p.looks?.filled)) notes.push(noFilledFormNote({ typed: savedState, saved: true }, targets))
  if (styleRead) {
    const left = packs.filter((p) => (!pack || p.id === pack) && !targets.includes(p))
    notes.push(styleReadNote(styleRead, query, left))
  }
  if (twinRead) {
    notes.push(twinReadNote(twinRead, query))
    // the best icon exists but has no filled drawing: still the right icon, said so; never "high" for a look it cannot have
    if (top?.noTwin && twinRead.kind === 'filled') {
      if (confidence === 'high') confidence = 'medium'
      notes.push({ code: 'twin_missing', text: `"${top.name}" has no filled twin in ${top.pack} (no "${top.name}-fill"): the icon is the right one, but only in its one form. Keep it and show the selected state with colour; never substitute another icon.` })
    }
  }
  let longRequest
  if (top && !forced && q.words >= LONG_REQUEST_WORDS) {
    // the words the engine saw as the head of the request: the status, the control, then the things, as typed
    const heads = [...new Set(q.units.filter((u) => !u.minor && !u.unknown && !u.functional && !u.sub).sort((a, b) => Number(Boolean(b.status)) - Number(Boolean(a.status)) || Number(Boolean(b.action)) - Number(Boolean(a.action)) || a.at - b.at).map((u) => u.typed || u.text))].slice(0, 5)
    longRequest = { words: q.words, heads }
    // as strongly supported as a short query (which is "high" only with every part covered, see above): the evidence is the pack's own pick or an exact name, not a tag or a shared word
    if (confidence === 'high' && !(top.meta.strong && top.meta.ev >= 24)) confidence = 'medium'
    notes.push({ code: 'long_request', text: `Long request (${q.words} words): a sentence is read with a few general rules, not as a language, so this answer is a guess at the head of it${heads.length ? ` (head words seen: ${heads.map((h) => `"${h}"`).join(', ')})` : ''}. Search again with the short intent: the action or status word, plus the object only when the combined icon matters.` })
  }
  // The answer is a brand's mark (a brand request the pack answers): the licence covers the drawing, not the trademark.
  // (the line is about the ICON, not the wording of the request: the best answer being a brand logo of the pack ("youtube", "biểu tượng youtube", "chrome") carries it too)
  if (top?.meta.brand) notes.push({ code: 'brand', text: `"${top.name}" is this pack's mark of the brand you asked for. The icon licence covers the drawing, not the trademark: using a brand logo is subject to the owner's brand guidelines (tell the user).` })
  else if (top && isBrandIcon(targets.find((x) => x.id === top.pack), top.name)) notes.push({ code: 'brand', text: `"${top.name}" is a brand logo of ${top.pack}. The icon licence covers the drawing, not the trademark: using a brand logo is subject to the owner's brand guidelines (tell the user).` })
  // A word the engine read as another word (a typo repaired, an inflection stripped): say so, and never "high": the answer is for the word it read, which may not be the word meant.
  const corrected = forced ? [] : q.corrected ?? []
  if (corrected.length) {
    if (confidence === 'high') confidence = 'medium'
    const pairs = corrected.map((c) => `"${c.typed}" was read as "${c.readAs}"`).join(', ')
    notes.push({ code: 'corrected', text: `${pairs}. Check that ${corrected.length > 1 ? 'those words are' : `"${corrected[0].readAs}" is`} what you meant; if not, search again with the right spelling or a synonym.` })
  }
  // A NEGATED STATUS ("chưa duyệt", "not verified", "unread" is a key, not this): read as "not yet" plus the status, never as the status. The pending icons of the pack answer it, a mark of the negated
  // status is demoted (demoteOppositeStatus), and the answer is a composed reading: never "high".
  if (top && !forced && q.negated?.some((n) => !n.keyed && !n.waiting)) {
    if (confidence === 'high') confidence = 'medium'
    const w = q.negated.filter((n) => !n.keyed && !n.waiting).map((n) => `"${n.typed}"`).join(', ')
    notes.push({ code: 'negated_status', text: `${w} is read as "not yet" plus the status: the icon is the pending / not-yet state of the thing, never the status's own check mark. Search the thing with its x or clock variant, or a key ("chưa thanh toán", "unpaid"), if a different state is meant.` })
  }
  // A STRIPPED INFLECTION OF A FALSE FRIEND: the stems of inflection.json ("fire", "box", "park") whose -ing / -ed form means something else than the stem's icon, read through the stem because no intent key spells the
  // form. The stem's icon is the same word, not the same thing: never "medium" or "high", with the word as typed said. (Every other -ing / -ed form is read as before; an intent key of the form itself, "booking", is no stripping.)
  if (top && !forced) {
    const bent = q.brandJoined ? [] : q.units.filter((u) => u.inflected && !u.minor && (top.meta.hitIdx ?? []).includes(q.units.indexOf(u)))
    if (bent.length) {
      if (confidence === 'high' || confidence === 'medium') confidence = 'low'
      notes.push({ code: 'inflected_read', text: `${bent.map((u) => `"${u.inflected}" was read as "${u.text}"`).join(', ')}: the stem's icon is the same word, not the same thing (boxing is not a box, a fired person is not a fire). The answer is a guess; search the thing the word stands for.` })
    }
  }
  // A lone state word that names no thing ("disconnected", "off", "unavailable") answers with the pack's pick for the most common thing; which thing is disconnected is not said.
  if (confidence === 'high' && !forced && q.units.length === 1 && q.units[0].state?.order && BARE_STATE.has(q.units[0].text) && !q.units[0].ambiguous) {
    confidence = 'medium'
    notes.push({ code: 'bare_state', text: `"${query}" says a state but not of what. Name the thing ("bluetooth ${q.units[0].text}", "wifi ${q.units[0].text}") and search again.` })
  }
  if (seeAlsoNote) notes.push(seeAlsoNote)
  // An open ambiguous word answers several meanings at once: never "high" (the best row is only one of them).
  // (an icon the whole query names is the answer when its name is more than the ambiguous word: `record-btn` is not the bare word "record")
  // (the best row is one of the senses' own icons, `keep` for "pin": the word is still open)
  const senseNames = top && q.units.length === 1 && q.units[0].ambiguous ? new Set(senseIcons(targets.find((x) => x.id === top.pack), q.units[0].ambiguous, null).flatMap((sn) => sn.names)) : null
  const openWord = top && q.units.length === 1 && q.units[0].ambiguous && !(top.meta.forced && q.units[0].kebab && top.name !== q.units[0].kebab && !senseNames.has(top.name))
  if (openWord) {
    if (confidence === 'high') confidence = 'medium' // (also when the word is an icon's name: the other meanings are still there)
    notes.push(ambiguityNote(targets.find((x) => x.id === top.pack), q.units[0], query))
  }
  // A LONE FUNCTION WORD that is also a Vietnamese key typed without its diacritics ("the" is the article and "thẻ", a card; "an" is the article and "ẩn", hide): the answer is the Vietnamese reading, as a guess, never "high".
  if (top && !forced && q.units.length === 1 && q.units[0].stopDia && confidence === 'high') {
    confidence = 'medium'
    notes.push({ code: 'accent_ambiguous', text: `"${q.raw.trim()}" is ${q.units[0].stopDiaFn ? 'an English function word' : 'also an English word'}, and typed without diacritics also the Vietnamese "${q.units[0].stopDia}": the answer is the Vietnamese reading, a guess: type the diacritics, or name the thing, to be sure.` })
  }
  const confident = confidence === 'high' || confidence === 'medium'
  // With a confident answer on top, a row that covers no part of the query and names nothing (its only evidence is a weak echo of ONE shared word:
  // "mouth" for "thêm mới") is noise, not a lower-ranked alternative. Echoes of two different query words ("cốc cà phê" for "cà phê"), or of a word few icons' phrases contain, stay. When the top is a guess the loosely related rows stay: they are all there is.
  // (the icon that says the opposite of the status asked for, a check on a cancel query, is no alternative of a confident answer)
  if (confident && echoFloor) results = results.filter((r) => r === top || (!r.meta.opposite && (r.meta.cov > 0 || r.meta.strong || r.meta.echo >= 2 || r.meta.echoDf <= ECHO_RARE || r.score >= top.score * ECHO_FRACTION)))
  if (ordinaryPick.length) {
    const gp = targets.find((x) => x.id === top.pack)
    ordinaryPick.forEach((n, k) => {
      let row = rows.find((r) => r.pack === gp.id && r.name === n)
      if (!row) {
        row = { pack: gp.id, name: n, category: gp.byName.get(n).category, score: 0 }
        Object.defineProperty(row, 'meta', { value: { cov: 1, ev: 10, hitIdx: [], strong: true, nameExact: false, forced: false, combo: false, variant: false, echo: 0, echoDf: Infinity, toks: n.split('-').length, variantSuffix: false, q }, enumerable: false })
      }
      const at = results.indexOf(row)
      if (at > -1 && at <= k) return
      if (at > -1) results.splice(at, 1)
      results.splice(Math.min(k, results.length), 0, row)
    })
  }
  let message = ''
  let brandNote = ''
  // A request that carries a strong brand marker (logo, brand, thương hiệu) is a brand request: when the pack cannot answer it, the message says that plainly, whether or not the brand's name is also an unknown word.
  const brandRequest = q.brand || readings.some((r) => r.brand) || Boolean(q.brandJoined) || Boolean(bareBrand)
  const inBrand = (w) => Boolean(q.brandJoined) && q.brandJoined.includes(normalize(w))
  if (!confident) {
    message = `No confident match for "${query}"`
    if (brandRequest) {
      // (what a pack ships is read from the catalog: its logos, and the single brand glyphs its own metadata marks; a pack that has any never claims it has none)
      // (the other packs' catalogs are read here, only to name the packs that have the logo: a search with --pack loads just its own pack otherwise)
      const logoPacks = withSiblingPacks(packs).filter(hasBrandMarks)
      const searched = targets.filter(hasBrandMarks)
      const many = targets.length > 1
      if (searched.length) brandNote = `${many ? 'no pack has such a logo' : 'the pack has no such logo'}: ${searched.map((p) => `${many ? `${p.id} ` : 'it '}ships ${brandSummary(p)}`).join('; ')}${many && searched.length < targets.length ? `; ${targets.filter((p) => !searched.includes(p)).map((p) => p.id).join(', ')} ship${targets.length - searched.length > 1 ? '' : 's'} no brand logos at all` : ''}${!many && logoPacks.some((p) => p !== targets[0]) ? `; packs with brand logos: ${logoPacks.filter((p) => p !== targets[0]).map((p) => `${p.id} (${brandSummary(p)})`).join(', ')}, search with --pack <id>` : ''}`
      else brandNote = `the pack has no such logo (${many ? `${targets.map((p) => p.id).join(', ')} ship` : `"${targets[0].id}" ships`} no brand logos at all, only generic glyphs)${logoPacks.length ? `; packs with brand logos: ${logoPacks.map((p) => `${p.id} (${brandSummary(p)})`).join(', ')}, search with --pack <id>` : ''}`
      message += `: ${brandNote}`
    } else if ([...q.unmatched, ...gap].some((w) => !inBrand(w))) message += `: this icon set has no concept for "${[...q.unmatched, ...gap].filter((w) => !inBrand(w)).join('", "')}"`
    message += confidence === 'none' ? '. Nothing matched.' : '. The results below are only loosely related.'
    message += ' Use one only if it clearly fits; otherwise search again with a different word, or tell the user no icon in this set fits (suggest a custom asset).'
  }
  // A request that found nothing and names no unknown word is still reported: the words it was made of are the words this set has no concept for (never an empty answer with nothing said)
  const said = [...new Set([...q.unmatched, ...gap])].filter((w) => !inBrand(w))
  if (!top && !said.length && !q.brandJoined) said.push(...new Set((q.content.length ? q.content : q.units).map((u) => u.typed || u.text)))
  // (a query made only of function words typed with their diacritics, "dùng", leaves no unit at all: its words as typed are what this set has no concept for)
  if (!top && !said.length && !q.brandJoined) said.push(...new Set(keep(query).split(' ').filter(Boolean)))
  const result = { query: query0, confident, confidence, unmatched: forced ? [] : said, ignored: forced ? [] : q.ignored ?? [], corrected, message, brandNote, notes, ...(longRequest ? { longRequest } : {}), ...(styleRead ? { styleRead: { typed: styleRead.typed, style: styleRead.style, packs: targets.map((p) => p.id) } } : {}), ...(twinRead ? { twinRead: { typed: twinRead.typed, kind: twinRead.kind, packs: twinRead.packs.map((p) => p.id) } } : {}), results }
  // An unaccented word with two primary readings: the best icon of each in the top rows, one line, never "high".
  // (also for a word that a look or style word was read from, "tim viền", "tim tô đặc": the rest of the request is that one word, searched in the same style / look)
  if (readAccents && !forced && results.length) {
    // (the one word left once the listed modifiers are set aside: the function and container words ("nút", "button"), the colours and the modifier adjectives; a frame such as "ký hiệu" is no modifier: "ký hiệu nam" is a phrase of its own)
    const others = q.units.length === 1 && q.content.length === 1 && q.content[0].literal && !q.content[0].text.includes(' ') ? keep(query).split(' ').filter((w) => w !== (q.content[0].typed || q.content[0].text)) : null
    const modifierWord = (w) => STOP.has(normalize(w)) || STOP_TYPED.has(w) || IGNORE.has(normalize(w)) || IGNORE_TYPED.has(w) || UI_CONTAINERS.has(normalize(w)) || MODIFIER_ADJECTIVE.has(normalize(w))
    const lone = others && others.every(modifierWord) ? (q.content[0].typed || q.content[0].text) : null
    // (the readings are found without the style or the look: a style that covers only some icons would hide the other reading; a row that lacks the style is not put into a styled answer)
    const readings = accentReadings(result, query, { packs, pack, category, limit, echoFloor }, targets, lone)
    if (readings) {
      const list = result.results
      readings.forEach((rd, k) => {
        const rp = targets.find((x) => x.id === rd.row.pack)
        if (style && rp && !hasStyle(rp, rd.row.name, style)) return
        const at = list.findIndex((r) => r.pack === rd.row.pack && r.name === rd.row.name)
        if (at === 1 + k || at === 0) return
        if (at > -1) list.splice(at, 1)
        list.splice(Math.min(1 + k, list.length), 0, rd.row)
      })
      result.results = list.slice(0, Math.max(limit, readings.length + 1))
      if (result.confidence === 'high') { result.confidence = 'medium'; result.confident = true }
      const q0 = (lone ?? query.trim()).toLowerCase()
      const say = readings.map((rd) => `"${rd.spelling}" ${rd.row.name}`).join(' or ')
      result.notes = [...result.notes.filter((n) => n.code !== 'accent_ambiguous'), { code: 'accent_ambiguous', text: `"${q0}" typed without diacritics can be ${say}: type the diacritics to choose (the best icon of each reading is in the top rows).` }]
      result.accentReadings = readings.map((rd) => ({ spelling: rd.spelling, pack: rd.row.pack, name: rd.row.name }))
    }
  }
  return result
}

// ------------------------------------------------------------------ verify
/** camelCase / PascalCase / snake_case / spaces -> kebab. */
const toKebab = (s) =>
  s.trim().replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[_\s]+/g, '-').toLowerCase()

export function suggest(input, packs = loadPacks(), n = 5) {
  const out = []
  const push = (name) => { if (!out.includes(name)) out.push(name) }
  const kebab = toKebab(input)
  const glued = kebab.replace(/-/g, '')
  for (const p of packs) {
    if (p.byName.has(kebab)) push(kebab)
    for (const r of p.renamed.get(kebab) ?? []) push(r.name)
  }
  // 1. spelling-close names (typos, other casing): compare with hyphens, glued as a fallback
  const near = []
  for (const p of packs) {
    for (const icon of p.icons) {
      const d = Math.min(lev(kebab, icon.name, 3), lev(glued, icon.name.replace(/-/g, ''), 3) + 0.5)
      if (d <= Math.min(2, Math.max(1, Math.floor(glued.length * 0.25)))) near.push([d, icon.name])
    }
  }
  near.sort((a, b) => a[0] - b[0] || a[1].length - b[1].length)
  for (const [, name] of near.slice(0, 3)) push(name)
  // 2. meaning-close names: an invented name like "shopping-cart" or "gear" is a search query
  for (const r of search(input.replace(/[-_]/g, ' '), { packs, limit: n })) push(r.name)
  return out.slice(0, n)
}

/**
 * Looks the name up in the given packs. `packs` (more than one) is set when the name exists, or was renamed, in several of them:
 * the commands that need one pack (get, info, verify) refuse to guess then.
 * 'renamed' is a former upstream name (the icon used to be called that); 'alias' is another name the pack gives the icon today (never a former name: "lemniscate" of infinity).
 * @returns {{input:string,status:'ok'|'renamed'|'alias'|'missing',name?:string,pack?:string,packs?:string[],via?:string,note?:string,suggestions:string[]}}
 */
export function verifyName(input, packs = loadPacks()) {
  const ok = packs.filter((p) => p.byName.has(input))
  if (ok.length) return { input, status: 'ok', name: input, pack: ok[0].id, ...(ok.length > 1 ? { packs: ok.map((p) => p.id) } : {}), suggestions: [] }
  const renamed = packs.filter((p) => p.renamed.has(input))
  if (renamed.length) {
    const r = renamed[0].renamed.get(input)
    const alias = r.every((x) => x.kind === 'alias')
    return {
      input, status: alias ? 'alias' : 'renamed', name: r[0].name, pack: renamed[0].id, ...(renamed.length > 1 ? { packs: renamed.map((p) => p.id) } : {}),
      ...(alias ? {} : { via: r[0].kind }), ...(r[0].note ? { note: r[0].note } : {}), suggestions: r.map((x) => x.name),
    }
  }
  return { input, status: 'missing', suggestions: suggest(input, packs) }
}

// ----------------------------------------------------------------- snippets
const NO_STYLES = (pack) => `pack "${pack.id}" has a single style: do not pass --style (there is nothing to choose)${pack.twins ? `. Its filled look is a separate icon, the -fill twin: \`info <name> --pack ${pack.id}\` names it, \`get <name>-fill\` gives its code, and a search such as "heart filled" or "tô đặc" leads to it` : ''}`
const requireStyle = (pack, style) => {
  if (isSingle(pack)) {
    if (style !== undefined && style !== null) throw new UsageError(NO_STYLES(pack), 'no_styles', [])
    return pack.styles[0]
  }
  const s = pack.styles.find((x) => x.id === style)
  if (!s) throw new UsageError(`unknown style "${style}" for pack "${pack.id}". Styles: ${pack.styles.map((x) => x.id).join(', ')}`, 'unknown_style', pack.styles.map((x) => x.id))
  return s
}

/**
 * An icon a partial style does not have cannot be used in that style on any platform, so no snippet exists for it: the error names the styles the icon has.
 * (exit 1 like a name that does not exist: the question has no answer.)
 */
function requireAvailable(pack, name, style) {
  if (hasStyle(pack, name, style)) return
  const has = stylesOf(pack, name)
  throw new NotFoundError(`"${name}" has no "${style}" style in pack "${pack.id}" (${pack.coverage[style].size} of ${pack.icons.length} icons have it). Styles it has: ${has.join(', ')}. Use --style ${has[0]}, or pick another icon (search "<intent>" --pack ${pack.id} --style ${style} lists only the icons that have it)`, 'style_unavailable', has)
}

/**
 * Notes on switching between a pack's partial style (Tabler `filled`) and its full-coverage style for a selected / active state, on one platform.
 * With the partial style: the form that compiles (Swift: a Bool; elsewhere a plain if/else between the two references). Without it: no toggle exists,
 * the icon stays in the full style and the state is shown by colour; never another icon. A pack whose styles all cover every icon has no such notes.
 */
function toggleNotes(pack, name, platform) {
  const partials = Object.keys(pack.coverage ?? {})
  if (isSingle(pack) || !partials.length) return []
  const full = pack.styles.find((s) => !isPartialStyle(pack, s.id)).id
  const stems = stemsOf(pack)
  const label = stems.label
  const decorative = decorativeLabel(label)
  const { npmScope, mavenGroup } = CONFIG
  const npmPkg = `${npmScope}/icons-${pack.id}`
  const group = `${mavenGroup}.${pack.id}`
  return partials.flatMap((p) => {
    if (!hasStyle(pack, name, p)) {
      return [`${name} has no ${p} form, so there is no ${full}/${p} toggle for it on any platform: keep ${full} in both states and show the selected state with colour (or a tinted background; on the web also strokeWidth). Do not swap in another icon.`]
    }
    const f = identifiers(pack, name, full)
    const q = identifiers(pack, name, p)
    const flag = camel(p)
    const enumP = `${stems.icon.replace(/Icon$/, '')}${pascal(p)}Icon`
    switch (platform) {
      case 'swiftui':
        return [
          `selected / active toggle (${full} when off, ${p} when on): Image(${label}: .${q.swift.icon}, ${flag}: isSelected). Also Image(${label}: ..., ${flag}: isSelected, label: Text("...")), Image(${decorative}: ..., ${flag}: isSelected) and Label("...", ${label}: ..., ${flag}: isSelected). Link both products (import ${q.swift.product}; it brings ${f.swift.product} along).`,
          `do not write Image(${label}: .${q.swift.icon}, isSelected ? .${q.swift.style} : .${f.swift.style}): the two styles belong to two icon enums (${stems.icon}, ${enumP}), so the ternary has no single type and the compiler gives up ("failed to produce diagnostic"). Use the Bool form above, or an if/else around two Image(...) calls.`,
        ]
      case 'uikit':
        return [`selected / active toggle: UIImage.${label}(.${q.swift.icon}, ${flag}: isSelected) (${p} when true, ${full} when false). A ternary on the style argument does not compile (two icon enums); see the SwiftUI note.`]
      case 'appkit':
        return [`selected / active toggle: NSImage.${label}(.${q.swift.icon}, ${flag}: isSelected) (${p} when true, ${full} when false). A ternary on the style argument does not compile (two icon enums); see the SwiftUI note.`]
      case 'compose':
        return [`selected / active toggle: imageVector = if (selected) ${q.android.composeObject}.${q.android.composeName} else ${f.android.composeObject}.${f.android.composeName}; import both ${group}.compose.${flat(p)}.${q.android.composeName} and ${group}.compose.${flat(full)}.${f.android.composeName}, and depend on both modules.`]
      case 'android-xml':
        return [`selected / active toggle: a <selector> drawable (res/drawable/${f.android.drawable.replace(/_[a-z]+$/, '')}_toggle.xml) with <item android:state_selected="true" android:drawable="@drawable/${q.android.drawable}" /> and a last <item android:drawable="@drawable/${f.android.drawable}" />, then android:src="@drawable/...toggle" and view.isSelected = selected; depend on both drawable modules.`]
      case 'android-view':
        return [`selected / active toggle: imageView.setImageResource(if (selected) ${pascal(pack.id)}${pascal(p)}.drawable.${q.android.drawable} else ${pascal(pack.id)}${pascal(full)}.drawable.${f.android.drawable}) with import ${group}.${flat(p)}.R as ${pascal(pack.id)}${pascal(p)} and import ${group}.${flat(full)}.R as ${pascal(pack.id)}${pascal(full)}; depend on both drawable modules.`]
      case 'react':
        return [`selected / active toggle: {selected ? <${q.web.component} /> : <${f.web.component} />} with import { ${q.web.component} } from '${npmPkg}/react/${p}' and import { ${f.web.component} } from '${npmPkg}/react/${full}'.`]
      case 'web':
        return [`selected / active toggle: toElement(selected ? ${q.web.data} : ${f.web.data}, { size }) with import ${q.web.data} from '${npmPkg}/${p}/${name}' and import ${f.web.data} from '${npmPkg}/${full}/${name}'.`]
      case 'sprite':
        return [`selected / active toggle: switch the symbol: use.setAttribute('href', selected ? '/sprite/${p}.svg#${q.web.symbol}' : '/sprite/${full}.svg#${f.web.symbol}'); ship both sprite files.`]
      default:
        return []
    }
  })
}

/** How to depend on a pack (one family of its INSTALL plan): the registry/git form once published, the local route until then. */
const planFor = (pack, style) => (isSingle(pack) ? INSTALL[pack.id] : INSTALL[pack.id]?.[style])

/**
 * Paste-ready usage for one icon on one platform. `style` is null for a single-style pack (and must be null or undefined: see requireStyle).
 * @returns {{platform:string,pack:string,name:string,style:string|null,category:string,ref:string,code:string[],dependency:{tool:string,lines:string[]},alternatives:string[],notes:string[]}}
 */
export function snippet(pack, name, style, platform, { twin = true } = {}) {
  const icon = pack.byName.get(name)
  const st = requireStyle(pack, style)
  if (!isSingle(pack)) requireAvailable(pack, name, style)
  if (!PLATFORMS[platform]) throw new UsageError(`unknown platform "${platform}". Platforms: ${Object.keys(PLATFORMS).join(', ')}`, 'unknown_platform', Object.keys(PLATFORMS))
  const single = isSingle(pack)
  const id = identifiers(pack, name, style)
  const { npmScope, mavenGroup } = CONFIG
  const plan = planFor(pack, style)
  /** The install instructions for one family: registry/git form once published, the local route until then. */
  const dep = (key) => ({ tool: plan[key].tool, lines: plan[key].lines, published: plan[key].published, ...(plan[key].note ? { note: plan[key].note } : {}) })
  const npmPkg = `${npmScope}/icons-${pack.id}`
  const pkgSeg = single ? '' : flat(style) // Android package segment: bold-duotone -> boldduotone
  const group = `${mavenGroup}.${pack.id}`
  const stems = stemsOf(pack)
  const label = stems.label // Swift API label: Image(solar: ...), Image(heroicon: ...)
  const decorative = decorativeLabel(label)
  const size = sizeOf(pack, style) // dp / pt / px this style is drawn and shown at when the snippet passes none
  const alias = single ? `${pascal(pack.id)}R` : `${pascal(pack.id)}${pascal(style)}`
  const styleArg = single ? '' : `, .${id.swift.style}`
  const notes = []
  if (MISLEADING[pack.id]?.[name]) notes.push(misleadingNote(name, MISLEADING[pack.id][name]))
  if (DIFFERS[pack.id]?.[name]) notes.push(differsNote(DIFFERS[pack.id][name]))
  const native = !['react', 'web', 'sprite'].includes(platform)
  if (native && st.duotone) notes.push(`duotone is single-tint on native: the secondary layer is fixed at ${Math.round(pack.secondaryOpacity * 100)}% opacity.`)
  if (native && st.kind === 'stroke') notes.push(`stroke width is fixed (${pack.strokeWidth}) on native; it cannot change at runtime.`)
  if (platform === 'react' || platform === 'web') {
    if (st.kind === 'stroke') notes.push(single ? `strokeWidth prop applies (default ${pack.strokeWidth}).` : 'strokeWidth prop applies to this style.')
    if (st.duotone) notes.push('secondaryColor / secondaryOpacity apply to this style.')
  }
  if (new Set(Object.values(pack.sizes ?? {}).map((z) => z.display)).size > 1) {
    notes.push(`${style} is drawn at ${size} (its design size): every platform renders it at ${size} unless you pass a size. Pick the style by the size you will show it at; do not scale a smaller style up.`)
  }
  let code
  let ref // the short identifier / expression for this icon, used in search listings
  let dependency
  let alternatives = []
  switch (platform) {
    case 'swiftui':
      if (isPartialStyle(pack, style)) notes.push(`.${id.swift.style} takes the ${pack.coverage[style].size}-case ${stems.icon.replace(/Icon$/, '')}${pascal(style)}Icon: the icon enum of this style is its own, so an icon without ${style} does not compile. ${stems.icon.replace(/Icon$/, '')}${pascal(style)}Icon converts to and from ${stems.icon} for a style toggle.`)
      notes.push('the file also needs `import SwiftUI` (any SwiftUI view file already has it).')
      notes.push(`accessibility: next to visible text use Image(${decorative}: ...); for an icon-only control use Image(${label}: ..., label: Text("...")) or keep the automatic label.`)
      ref = `Image(${label}: .${id.swift.icon}${styleArg})`
      code = [`import ${id.swift.product}`, `Image(${label}: .${id.swift.icon}${styleArg})`]
      dependency = dep('swift')
      break
    case 'uikit':
      ref = `UIImage.${label}(.${id.swift.icon}${styleArg})`
      code = [`import UIKit`, `import ${id.swift.product}`, `UIImage.${label}(.${id.swift.icon}${styleArg})`]
      dependency = dep('swift')
      break
    case 'appkit':
      ref = `NSImage.${label}(.${id.swift.icon}${styleArg})`
      code = [`import AppKit`, `import ${id.swift.product}`, `NSImage.${label}(.${id.swift.icon}${styleArg})`]
      dependency = dep('swift')
      break
    case 'android-xml':
      ref = `@drawable/${id.android.drawable}`
      code = [
        '<ImageView',
        `    android:layout_width="${size}dp"`,
        `    android:layout_height="${size}dp"`,
        `    android:src="@drawable/${id.android.drawable}"`,
        '    app:tint="?attr/colorOnSurface" />',
      ]
      dependency = dep('gradleDrawable')
      notes.push('needs xmlns:app="http://schemas.android.com/apk/res-auto" on the root layout; set android:contentDescription when the icon carries meaning.')
      break
    case 'android-view':
      ref = `${alias}.drawable.${id.android.drawable}`
      code = [`import ${single ? group : `${group}.${pkgSeg}`}.R as ${alias}`, '', `imageView.setImageResource(${alias}.drawable.${id.android.drawable})`]
      dependency = dep('gradleDrawable')
      alternatives = [`@drawable/${id.android.drawable}  // from XML, no import needed`]
      notes.push('there is no lookup by name: always reference the drawable statically so R8 can drop unused icons.')
      break
    case 'compose':
      ref = `${id.android.composeObject}.${id.android.composeName}`
      code = [
        `import ${group}.compose.${stems.collection}`,
        `import ${single ? `${group}.compose` : `${group}.compose.${pkgSeg}`}.${id.android.composeName}`,
        '',
        'Icon(',
        `    imageVector = ${id.android.composeObject}.${id.android.composeName},`,
        '    contentDescription = null,',
        '    tint = MaterialTheme.colorScheme.primary,',
        ')',
      ]
      dependency = dep('gradleCompose')
      notes.push('set contentDescription to a string when the icon carries meaning; null only for decorative icons.')
      notes.push('Icon and MaterialTheme come from androidx.compose.material3 (androidx.compose.material on Material 2): add those imports if the file lacks them.')
      break
    case 'react': {
      const barrel = single ? `${npmPkg}/react/icons` : `${npmPkg}/react/${style}`
      const deep = single ? `${npmPkg}/react/icons/${name}` : `${npmPkg}/react/${style}/${name}`
      ref = `<${id.web.component} />`
      code = [`import { ${id.web.component} } from '${barrel}'`, '', `<${id.web.component} />`]
      dependency = dep('npm')
      alternatives = [`import ${id.web.component} from '${deep}'   // deep import, smallest bundle`]
      break
    }
    case 'web':
      ref = id.web.data
      code = [
        `import ${id.web.data} from '${single ? `${npmPkg}/icons/${name}` : `${npmPkg}/${style}/${name}`}'`,
        `import { toElement } from '${npmPkg}'`,
        '',
        `document.body.append(toElement(${id.web.data}, { size: ${size} }))`,
      ]
      dependency = dep('npm')
      alternatives = [`toSvg(${id.web.data}, { size: ${size} })   // string, for SSR / templates`]
      break
    case 'sprite':
      ref = `#${id.web.symbol}`
      code = [`<svg width="${size}" height="${size}" style="color: currentColor">`, `  <use href="/${single ? 'sprite.svg' : `sprite/${style}.svg`}#${id.web.symbol}" />`, '</svg>']
      dependency = dep('sprite')
      break
    default:
      throw new UsageError(`unknown platform "${platform}"`, 'unknown_platform', Object.keys(PLATFORMS))
  }
  notes.push(...toggleNotes(pack, name, platform))
  // outline / fill twins: one line, with the twin's own reference on this platform (a twin's snippet does not repeat it)
  const tw = twin && pack.twins ? twinLink(pack, name, platform) : null
  if (tw) notes.push(tw.note)
  return { platform, pack: pack.id, name, style: single ? null : style, category: icon.category, ref, code, dependency, alternatives, notes, ...(tw?.link ? { twin: tw.link } : {}) }
}

/**
 * The one line `get` says about an icon of a pack with outline / fill twins (Bootstrap): the twin and how to switch, or that the icon has none. `link` is {kind, name, ref} of the twin (the twin is a `filled` or an `outline` form).
 * The line is the same for both directions: outline by default, the -fill twin for a selected / active state, never the two as if they were different icons.
 */
/** An icon with a `fill` segment and no twin, whose plain base exists and has a filled twin of its own: an older filled drawing (Bootstrap `person-check-fill`; the filled twin of `person-check` is `person-fill-check`). */
function legacyFillOf(pack, name) {
  if (!pack.twins || fillTwinOf(pack, name) || outlineTwinOf(pack, name)) return null
  const parts = name.split('-')
  if (!parts.includes('fill')) return null
  const base = parts.filter((t) => t !== 'fill').join('-')
  const twin = pack.byName.has(base) ? fillTwinOf(pack, base) : null
  return twin ? { base, twin } : null
}
const legacyFillNote = (name, lf) => `${name} is an older filled drawing of ${lf.base}, not its twin: the filled twin of ${lf.base} is ${lf.twin}. Use ${lf.base} (outline) by default and ${lf.twin} (filled) for the selected / active state.`

function twinLink(pack, name, platform) {
  const f = fillTwinOf(pack, name)
  const o = outlineTwinOf(pack, name)
  const lf = legacyFillOf(pack, name)
  if (lf) return { note: `legacy fill: ${legacyFillNote(name, lf)}` }
  if (!f && !o) {
    const filledName = /(^|-)fill(-|$)/.test(name)
    return { note: `no ${filledName ? 'outline' : 'filled'} twin: ${name} has no ${filledName ? 'outline' : 'filled'} counterpart in ${pack.id}, so for a selected / active state keep it and change the colour; never swap in another icon.` }
  }
  const [base, fill] = f ? [name, f] : [o, name]
  const other = f ?? o
  const ref = snippet(pack, other, null, platform, { twin: false }).ref
  return {
    link: { kind: f ? 'filled' : 'outline', name: other, ref },
    note: `twin: ${other} is the ${f ? 'filled' : 'outline'} form of ${name} (${ref}). Use ${base} (outline) by default and ${fill} (filled) for the selected / active state of the same control; never use the two as different icons side by side.`,
  }
}

// --------------------------------------------------------------------- CLI
/** Anything the CLI reports on purpose. exit: 1 = the question has no answer (not found), 2 = the command line is wrong. */
class CliError extends Error {
  constructor(message, { code, exit, suggestions = [], didYouMean = false }) {
    super(message)
    Object.assign(this, { code, exit, suggestions, didYouMean })
  }
}
class UsageError extends CliError {
  constructor(message, code = 'usage', suggestions = []) {
    super(message, { code, exit: 2, suggestions })
  }
}
class NotFoundError extends CliError {
  constructor(message, code, suggestions, didYouMean = false) {
    super(message, { code, exit: 1, suggestions, didYouMean })
  }
}

const VALUE_FLAGS = new Set(['style', 'platform', 'pack', 'category', 'limit'])
const BOOL_FLAGS = new Set(['json', 'help'])
const COMMANDS = ['packs', 'search', 'get', 'verify', 'list', 'categories', 'styles', 'info', 'attribution']
// Positional arguments each command takes: [min, max]. Extra ones are an error, not silently dropped.
const ARITY = { packs: [0, 0], search: [1, Infinity], get: [1, 1], verify: [1, Infinity], list: [0, 0], categories: [0, 0], styles: [0, 0], info: [1, 1], attribution: [0, 0] }
const scopeOf = (packs, flags) => (flags.pack ? packs.filter((p) => p.id === flags.pack) : packs)
/** Style ids a --style may name: only the packs that have styles to choose from. */
const allStyles = (packs, flags) => [...new Set(scopeOf(packs, flags).filter((p) => !isSingle(p)).flatMap((p) => p.styles.map((s) => s.id)))]

function checkArity(command, pos) {
  const [min, max] = ARITY[command]
  if (pos.length > max) {
    const hint = command === 'get' || command === 'info' ? `; run ${command} once per icon${command === 'get' ? ' (verify accepts several names)' : ''}` : ''
    throw new UsageError(`${command} takes ${max === 0 ? 'no arguments' : `${max} argument${max === 1 ? '' : 's'}`}, got ${pos.length}: ${pos.map((a) => JSON.stringify(a)).join(' ')}${hint}`, 'unexpected_argument')
  }
  void min // a missing argument is reported by the command itself, with a message that names what it needs
}

/** Throws the "no such icon" / "renamed" error with suggestions; v = verifyName(...) result that is not ok. */
function notFound(name, v) {
  if (v.status === 'alias') throw new NotFoundError(`"${name}" is an alias of "${v.name}", not an icon name; use "${v.name}"${v.note ? ` (${v.note})` : ''}`, 'alias', v.suggestions)
  if (v.status === 'renamed') {
    throw new NotFoundError(`"${name}" is a former upstream name; use "${v.name}"${v.note ? ` (${v.note})` : ''}`, 'renamed', v.suggestions)
  }
  throw new NotFoundError(`no icon named "${name}"`, 'not_found', v.suggestions, true)
}

function parseArgs(argv) {
  const flags = {}
  const pos = []
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '-h') { flags.help = true; continue }
    if (!a.startsWith('--')) { pos.push(a); continue }
    const eq = a.indexOf('=')
    const key = a.slice(2, eq === -1 ? undefined : eq)
    if (BOOL_FLAGS.has(key)) { flags[key] = true; continue }
    if (!VALUE_FLAGS.has(key)) throw new UsageError(`unknown option --${key}`, 'unknown_option', [...VALUE_FLAGS, ...BOOL_FLAGS].map((f) => `--${f}`))
    const val = eq !== -1 ? a.slice(eq + 1) : argv[++i]
    if (val === undefined || (eq === -1 && val.startsWith('--'))) throw new UsageError(`--${key} needs a value`, 'missing_value')
    flags[key] = val
  }
  return { flags, pos }
}

const HELP = `__SKILL_NAME__ icon finder (v__VERSION__)

Usage: icons.mjs <command> [options]

  packs                 the icon packs: styles, icon counts, licence, and what a project that already uses a pack looks like (grep signatures)
  search "<intent>"     find icons by intent, English or Vietnamese (with or without accents); without --pack it searches every pack
  get <name>            paste-ready import + usage        needs --platform (and --style for a pack that has styles)
  verify <name...>      exit 1 if a name does not exist; suggests / maps old names
  list                  every icon name                    [--category <c>] [--pack <id>]
  categories            categories with icon counts
  styles                styles (and single-style packs) and the packages that ship them
  info <name>           metadata and per-platform identifiers [--style <s>]
  attribution           licence notice for each pack, and whether the app has to show credit

Options
  --pack <id>      icon pack: __PACKS__. A name that exists in only one pack picks that pack; search without --pack covers all of them
  --style <s>      __STYLES__ (packs with several styles only: a single-style pack has none, passing one is an error; a pack with outline / fill twins keeps the filled look in the -fill icon: \`info <name>\`)
  --platform <p>   ${Object.keys(PLATFORMS).join(' | ')}
  --category <c>   restrict search/list to a category
  --limit <n>      up to n search results (default 8; fewer when the best match is confident and nothing else relates)
  --json           stable machine-readable output; errors too (see below)

JSON shapes
  packs    [{id, name, count, singleStyle, styles:[id], license:{spdx, name, attribution:"required"|"none", notice}, strokeWidth, detect:{swift:[], android:[], web:[]}, sizes:{<style>: design size}}]
  search   {query, count, confident, confidence:"high"|"medium"|"low"|"none", unmatched, ignored?, corrected?, message?, brandNote?, notes?:[{code, text}], longRequest?, style?, leftOut?:[{pack, reason}], note?, styleGap?:{name, pack, style, has}, twinRead?:{typed, kind:"filled"|"outline", packs}, styleRead?, lookRead?:{typed, kind, state, byPack, leftOut, asTyped?}, accentReadings?:[{spelling, pack, name}], results:[{name, pack, category, score, styles?, filledTwin?, outlineTwin?, noTwin?, hasStyle?, usage?, note?}]}
           (the note codes are: ambiguous, accent_ambiguous, long_request, corrected, inflected_read, brand, brand_lookalike, brand_word, bare_state, see_also, status_not_shown, state_not_drawn, negated_status, compound_split, look_read, paint_read, no_filled_form, style_read, style_unavailable, twin_read, twin_missing)
           (filledTwin / outlineTwin: a pack with outline / fill twins (Bootstrap) names the twin of the icon, heart <-> heart-fill; the -fill twin is no row of its own unless the query asks for the filled look ("heart filled", "tô đặc": twinRead) or spells its name; noTwin: the icon has no filled form;
           styles: only on a hit of a pack with a partial style, and only when the icon lacks some style: the styles it has; ignored: query words with no icon that were read as a modifier or as context; a result's note: an icon whose name is a common intent and whose drawing is something else, see tools/emit/skill/misleading.json)   (--style without --pack searches only the packs that have that style; leftOut names the others)
  get      {name, pack, category, style (null for a single-style pack), platform, ref, code, dependency:{tool, lines, published, note?}, alternatives, notes, twin?:{kind:"filled"|"outline", name, ref}}
           (published:false = that channel is not live yet; lines then hold the route from a clone, note says so)
  verify   {ok, results:[{input, status:"ok"|"renamed"|"alias"|"missing", name?, pack?, via?, note?, suggestions}]}
           (renamed = a former upstream name, via:"former"; alias = another name the pack gives the icon today, no via; both name the icon to use)
  list     [{name, pack, category}]      categories [{pack, category, count}]
  styles   [{pack, id (null for a single-style pack), singleStyle, kind, duotone, size (design size), swiftpm, gradleDrawable, gradleCompose, npm, published:{swift,npm,maven}, coverage?:"partial", icons?, of?}]
           (a style that has only some of the pack's icons says so: coverage "partial", icons = how many, of = the pack's icon count)
  info     {name, pack, category, filledTwin? | outlineTwin? | twin:null (a pack with outline / fill twins only), styles? (only for a pack with a partial style: the styles this icon exists in), misleading?:{draws, use, note}, categories?, tags, aliases, useCases, formerNames, formerNotes?, glossary:{<lang>:[phrase]}, identifiers}
  attribution  [{pack, name, creditRequired, notice, license, noticeFile}]
  error    {ok:false, error:{code, message, suggestions:[]}} on stdout (nothing on stderr), same exit code as the text form:
           2 = usage (code: usage, unknown_option, missing_value, missing_argument, missing_option, unexpected_argument,
                      unknown_command, unknown_style, no_styles, unknown_platform, unknown_pack, unknown_category, ambiguous_pack, invalid_value;
                      ambiguous_pack: the name exists in several packs, suggestions = the candidate packs)
           1 = get/info: not_found (suggestions = nearest names), renamed (a former upstream name) or alias (suggestions = [current name]),
               style_unavailable (the icon exists but not in that --style; suggestions = the styles it has)
           search never fails for lack of a match: no confident match prints its normal shape and exits 0 (read "confidence")
           verify with a missing name is NOT an error either: it prints its normal shape and exits 1
`

// A reader that closes the pipe early (`icons search ... | head -3`) is not an error: stop quietly
// instead of dying with an EPIPE stack trace. The exit code stays whatever the command had set.
process.stdout.on('error', (error) => {
  if (error.code === 'EPIPE') process.exit(process.exitCode ?? 0)
  throw error
})

const out = (s = '') => {
  process.stdout.write(`${s}\n`)
}
const printJson = (v) => out(JSON.stringify(v, null, 2))

/**
 * The pack a name-based command works on: --pack, else the only pack that has the name (or had it under an old name), else an error that lists the candidates.
 * With one pack installed it is implicit.
 */
function pickPack(packs, flags, name) {
  if (flags.pack) {
    const p = packs.find((x) => x.id === flags.pack)
    if (!p) throw new UsageError(`unknown pack "${flags.pack}". Packs: ${packs.map((x) => x.id).join(', ')}`, 'unknown_pack', packs.map((x) => x.id))
    return p
  }
  if (name) {
    let hits = packs.filter((p) => p.byName.has(name))
    if (!hits.length) hits = packs.filter((p) => p.renamed.has(name))
    if (hits.length > 1) throw new UsageError(`"${name}" exists in several packs (${hits.map((p) => p.id).join(', ')}); pass --pack <id>`, 'ambiguous_pack', hits.map((p) => p.id))
    if (hits.length === 1) return hits[0]
  }
  if (packs.length === 1) return packs[0]
  return null
}

function checkOptions(packs, flags) {
  if (flags.pack && !packs.some((p) => p.id === flags.pack)) {
    throw new UsageError(`unknown pack "${flags.pack}". Packs: ${packs.map((p) => p.id).join(', ')}`, 'unknown_pack', packs.map((p) => p.id))
  }
  if (flags.platform && !PLATFORMS[flags.platform]) {
    throw new UsageError(`unknown platform "${flags.platform}". Platforms: ${Object.keys(PLATFORMS).join(', ')}`, 'unknown_platform', Object.keys(PLATFORMS))
  }
  if (flags.style) {
    const scope = scopeOf(packs, flags)
    if (scope.every(isSingle)) throw new UsageError(scope.length === 1 ? NO_STYLES(scope[0]) : `${scope.map((p) => p.id).join(', ')} have a single style: do not pass --style`, 'no_styles', [])
    const all = allStyles(packs, flags)
    if (!all.includes(flags.style)) throw new UsageError(`unknown style "${flags.style}". Styles: ${all.join(', ')}`, 'unknown_style', all)
  }
  if (flags.category && !packs.some((p) => flags.pack ? p.id === flags.pack && p.categories[flags.category] : p.categories[flags.category])) {
    const all = [...new Set(scopeOf(packs, flags).flatMap((p) => Object.keys(p.categories)))]
    throw new UsageError(`unknown category "${flags.category}". Categories: ${all.join(', ')}`, 'unknown_category', all)
  }
  if (flags.limit !== undefined && !(Number(flags.limit) >= 1)) throw new UsageError('--limit must be a positive number', 'invalid_value')
}

const usageLine = (pack, name, style, platform) => snippet(pack, name, isSingle(pack) ? null : style, platform).ref

function cmdSearch(packs, flags, pos) {
  const query = pos.join(' ').trim()
  if (!query) throw new UsageError('search needs a query, e.g. search "shopping cart"', 'missing_argument')
  const limit = flags.limit ? Number(flags.limit) : 8
  // A cross-pack search with --style looks only in the packs that have that style (a single-style pack has none: with --pack it is an error, see checkOptions),
  // and says which packs it left out, so an agent that asked for bold icons is not handed names it cannot `get` with --style bold.
  const leftOut = flags.style && !flags.pack ? packs.filter((p) => !p.styles.some((s) => s.id === flags.style)) : []
  if (leftOut.length) packs = packs.filter((p) => !leftOut.includes(p))
  const leftOutNote = leftOut.length
    ? `--style ${flags.style}: left out ${leftOut.map((p) => `${p.id} (${isSingle(p) ? 'single style, has no --style' : `no style "${flags.style}"`})`).join(', ')}; to search ${leftOut.length > 1 ? 'one of them' : leftOut[0].id}, use --pack <id> without --style`
    : ''
  const res = searchWithConfidence(query, { packs, pack: flags.pack, category: flags.category, style: flags.style, limit })
  const rows = res.results.map((r) => {
    const p = packs.find((x) => x.id === r.pack)
    const row = { ...r }
    // A hit of a pack with a partial style says which styles it has when that is not all of them (without --style: the answer to "does it have a filled form?").
    if (p.coverage) { const has = stylesOf(p, r.name); if (has.length < p.styles.length) row.styles = has }
    // A single-style pack needs only the platform; a pack with styles needs --style too (and a hit from a pack without that style gets none).
    const style = res.lookRead?.byPack?.[r.pack]?.style ?? flags.style ?? res.styleRead?.style // a style id typed in the query counts as --style (a look word: the style that pack says it with)
    if (flags.platform && r.hasStyle !== false && (isSingle(p) || (style && p.styles.some((s) => s.id === style)))) row.usage = usageLine(p, r.name, style, flags.platform) // (an icon without the style has no snippet in it)
    return row
  })
  // Search exits 0 whenever it ran and answered: "confident" / "confidence" carry the signal, and the candidates stay usable.
  const status = 0
  if (flags.json) {
    printJson({ query, count: rows.length, confident: res.confident, confidence: res.confidence, unmatched: res.unmatched, ...(res.ignored.length ? { ignored: res.ignored } : {}), ...(res.corrected.length ? { corrected: res.corrected } : {}), ...(res.notes.length ? { notes: res.notes } : {}), ...(res.longRequest ? { longRequest: res.longRequest } : {}), ...(res.styleRead ? { styleRead: res.styleRead } : {}), ...(res.lookRead ? { lookRead: res.lookRead } : {}), ...(res.accentReadings ? { accentReadings: res.accentReadings } : {}), ...(res.twinRead ? { twinRead: res.twinRead } : {}), ...(res.styleGap ? { styleGap: res.styleGap } : {}), ...(res.message ? { message: res.message } : {}), ...(leftOut.length ? { style: flags.style, leftOut: leftOut.map((p) => ({ pack: p.id, reason: isSingle(p) ? 'no_styles' : 'unknown_style' })), note: leftOutNote } : {}), results: rows })
    return status
  }
  if (leftOutNote) out(`(${leftOutNote})`)
  if (res.styleGap) {
    // the best answer exists but not in the style asked for: said first, then the icons that do have the style (other icons, never the same one)
    out(`NO ${res.styleGap.style.toUpperCase()} ICON for "${query}": the icon exists, but not in the ${res.styleGap.style} style.`)
    const wg = Math.max(...rows.map((r) => r.name.length))
    rows.forEach((r, i) => {
      if (i === 1) out(`    other icons that do have ${res.styleGap.style} (alternatives; they are not "${res.styleGap.name}"):`)
      out(`${String(i + 1).padStart(2)}  ${r.name.padEnd(wg)}  ${r.category}${r.hasStyle === false ? `  (${res.styleGap.has.join(', ')} only: NOT available in ${res.styleGap.style})` : ''}${r.usage ? `   ${r.usage}` : ''}`)
    })
    for (const n of res.notes) out(`note: ${n.text}`)
    return 0
  }
  if (!rows.length) {
    out(`NO CONFIDENT MATCH for "${query}": nothing in this icon set matches${res.unmatched.length ? ` (unknown to this icon set: ${res.unmatched.join(', ')})` : ''}.`)
    if (res.brandNote) out(`This is a brand request: ${res.brandNote}.`)
    if (res.unmatched.length) {
      out(`If "${res.unmatched.join(' ')}" is the thing you need (a brand logo, a specific object), stop here: this set has no such icon. Tell the user and suggest a custom asset; do not present a generic stand-in as the answer.`)
      out('If it was only a side word, search again without it, or browse: categories / list --category <c>.')
    } else {
      out('Search again with a synonym of the same thing ("trash", "bell", "arrow left"), or browse: categories / list --category <c>.')
      out('If nothing fits, tell the user no icon in this set fits (suggest a custom asset); do not force a loosely related one.')
    }
    for (const n of res.notes) out(`note: ${n.text}`)
    return 0
  }
  const w = Math.max(...rows.map((r) => r.name.length))
  const multi = packs.length > 1 && !flags.pack
  if (res.confident) out(`"${query}" -> ${rows.length} result${rows.length === 1 ? '' : 's'}   (confidence: ${res.confidence})${res.ignored.length ? `   (set aside: "${res.ignored.join('", "')}" is a modifier or a UI container, it does not change the icon)` : ''}`)
  else {
    out(`NO CONFIDENT MATCH for "${query}" (confidence: ${res.confidence})${res.unmatched.length ? `; unknown to this icon set: ${res.unmatched.join(', ')}` : ''}`)
    if (res.brandNote) out(`This is a brand request: ${res.brandNote}.`)
    out('Closest candidates (weak evidence): look at all of them, they may still contain the right one:')
  }
  rows.forEach((r, i) => {
    out(`${String(i + 1).padStart(2)}  ${r.name.padEnd(w)}  ${r.category}${multi ? `  [${r.pack}]` : ''}${r.styles ? `  (${r.styles.join(', ')} only)` : ''}${r.filledTwin ? `  (filled twin: ${r.filledTwin})` : ''}${r.outlineTwin ? `  (outline twin: ${r.outlineTwin})` : ''}${r.noTwin ? '  (no filled twin)' : ''}${r.usage ? `   ${r.usage}` : ''}`)
    if (r.note) out(`    note: ${r.note}`)
  })
  for (const n of res.notes) out(`note: ${n.text}`)
  if (flags.platform && !flags.style && !res.styleRead && rows.some((r) => !r.usage)) out('(add --style <s> to print the usage expression for the results of a pack that has styles)')
  if (res.confident) out(`next: verify <name>${multi ? ' --pack <id>' : ''}, then get <name>${multi ? ' --pack <id>' : ''} --platform <p>${rows.every((r) => isSingle(packs.find((x) => x.id === r.pack))) ? '' : ' [--style <s>]'}`)
  else if (res.unmatched.length) out(`If "${res.unmatched.join(' ')}" is the thing you need, this set has no such icon: tell the user (offer a custom asset) rather than pick a stand-in. Otherwise pick one of the above only if its name plainly is what was asked for.`)
  else out('Pick one only if it clearly fits. Otherwise search again with a synonym, or tell the user no icon in this set fits (offer a custom asset).')
  return status
}

function cmdGet(packs, flags, pos) {
  const [name] = pos
  if (!name) throw new UsageError('get needs an icon name', 'missing_argument')
  const pack = pickPack(packs, flags, name)
  const v = verifyName(name, pack ? [pack] : packs)
  if (v.status !== 'ok') notFound(name, v)
  const p = pack ?? packs.find((x) => x.id === v.pack)
  if (!isSingle(p) && !flags.style) throw new UsageError(`get needs --style <s> for pack "${p.id}" (${p.styles.map((x) => x.id).join(', ')})`, 'missing_option', p.styles.map((x) => x.id))
  if (!flags.platform) throw new UsageError(`get needs --platform <${Object.keys(PLATFORMS).join('|')}>`, 'missing_option', Object.keys(PLATFORMS))
  const s = snippet(p, name, flags.style, flags.platform)
  if (flags.json) return printJson(s)
  out(`${s.name} · ${s.category} · ${s.style ?? s.pack}`)
  for (const l of s.code) out(l)
  out()
  out(`dependency [${s.dependency.tool}]:`)
  if (s.dependency.note) out(`  ${s.dependency.note}`)
  for (const l of s.dependency.lines) out(`  ${l}`)
  for (const l of s.alternatives) out(`alt: ${l}`)
  for (const l of s.notes) out(`note: ${l}`)
}

function cmdVerify(packs, flags, pos) {
  if (!pos.length) throw new UsageError('verify needs at least one icon name', 'missing_argument')
  const scope = scopeOf(packs, flags)
  const results = pos.map((n) => verifyName(n, scope))
  // A name several packs have is not verified for any one of them: say which, like get does.
  const several = results.find((r) => r.packs && !flags.pack)
  if (several) throw new UsageError(`"${several.input}" ${several.status === 'ok' ? 'exists in' : several.status === 'alias' ? 'is an alias in' : 'was renamed in'} several packs (${several.packs.join(', ')}); pass --pack <id>`, 'ambiguous_pack', several.packs)
  const ok = results.every((r) => r.status === 'ok')
  if (flags.json) {
    printJson({ ok, results })
    return ok ? 0 : 1
  }
  for (const r of results) {
    if (r.status === 'ok') out(`ok       ${r.input}${scope.length > 1 ? `  [${r.pack}]` : ''}`)
    else if (r.status === 'alias') out(`alias    ${r.input} -> ${r.name}   (alias of ${r.name}${scope.length > 1 ? ` in ${r.pack}` : ''}; use ${r.name})${r.note ? `\n         ${r.note}` : ''}`)
    else if (r.status === 'renamed') out(`renamed  ${r.input} -> ${r.name}   (former upstream name${scope.length > 1 ? ` in ${r.pack}` : ''}; use the new one)${r.note ? `\n         ${r.note}` : ''}`)
    else out(`MISSING  ${r.input}   did you mean: ${r.suggestions.join(', ') || '(nothing close; try search)'}`)
  }
  return ok ? 0 : 1
}

function cmdList(packs, flags) {
  const rows = []
  for (const p of packs) {
    if (flags.pack && p.id !== flags.pack) continue
    for (const i of p.icons) if ((!flags.category || i.categories.includes(flags.category)) && (!flags.style || hasStyle(p, i.name, flags.style))) rows.push({ name: i.name, pack: p.id, category: i.category })
  }
  if (flags.json) return printJson(rows)
  const multi = packs.length > 1 && !flags.pack
  for (const r of rows) out(flags.category ? `${r.name}${multi ? `  [${r.pack}]` : ''}` : `${r.name}  ${r.category}${multi ? `  [${r.pack}]` : ''}`)
}

function cmdCategories(packs, flags) {
  const rows = []
  for (const p of packs) {
    if (flags.pack && p.id !== flags.pack) continue
    const counts = {}
    // an icon is counted in every category it belongs to (Lucide icons can have several)
    for (const i of p.icons) for (const c of i.categories) counts[c] = (counts[c] ?? 0) + 1
    for (const c of Object.keys(p.categories).sort()) rows.push({ pack: p.id, category: c, count: counts[c] ?? 0 })
  }
  if (flags.json) return printJson(rows)
  const w = Math.max(...rows.map((r) => r.category.length))
  for (const r of rows) out(`${r.category.padEnd(w)}  ${String(r.count).padStart(4)}${packs.length > 1 && !flags.pack ? `  [${r.pack}]` : ''}`)
}

function styleRow(p, s) {
  if (isSingle(p)) {
    const n = PACK_NAMES[p.id]
    return {
      pack: p.id, id: null, singleStyle: true, kind: s.kind, duotone: s.duotone, size: sizeOf(p, null),
      swiftpm: n.swift.product,
      gradleDrawable: `${CONFIG.mavenGroup}:${n.android.drawableModule}:${CONFIG.version}`,
      gradleCompose: `${CONFIG.mavenGroup}:${n.android.composeModule}:${CONFIG.version}`,
      npm: `${n.web.npmName}/react/icons`,
      published: CONFIG.published,
    }
  }
  const id = identifiers(p, 'x', s.id)
  return {
    pack: p.id, id: s.id, singleStyle: false, kind: s.kind, duotone: s.duotone, size: sizeOf(p, s.id),
    swiftpm: id.swift.product,
    gradleDrawable: `${CONFIG.mavenGroup}:${p.id}-drawable-${s.id}:${CONFIG.version}`,
    gradleCompose: `${CONFIG.mavenGroup}:${p.id}-compose-${s.id}:${CONFIG.version}`,
    npm: `${CONFIG.npmScope}/icons-${p.id}/react/${s.id}`,
    published: CONFIG.published, // the same per-channel switches as get's dependency.published
    ...(isPartialStyle(p, s.id) ? { coverage: 'partial', icons: p.coverage[s.id].size, of: p.icons.length } : {}),
  }
}

function cmdStyles(packs, flags) {
  const rows = scopeOf(packs, flags).flatMap((p) => p.styles.map((s) => styleRow(p, s)))
  if (flags.json) return printJson(rows)
  // the size column is only worth a word where styles differ in size (Heroicons); elsewhere every style is the same
  const sized = new Set(scopeOf(packs, flags).filter((p) => new Set(p.styles.map((s) => sizeOf(p, s.id))).size > 1).map((p) => p.id))
  const w = Math.max(...rows.map((r) => (r.id ?? 'single style').length))
  for (const r of rows) {
    const look = r.kind === 'fill' ? 'filled' : 'stroked'
    const lead = r.singleStyle ? `${r.pack}: single style (no --style)` : `${r.pack}: ${r.id}`
    out(`${lead.padEnd(w + 24)}  ${look}${r.duotone ? ' duotone' : ''}`.padEnd(w + 40) + `${sized.has(r.pack) ? `  size ${r.size}` : ''}  swiftpm ${r.swiftpm}  gradle ${r.gradleDrawable.split(':')[1]} / ${r.gradleCompose.split(':')[1]}  npm ${r.singleStyle ? r.npm : `.../${r.id}`}${r.coverage ? `  only ${r.icons} of ${r.of} icons have it` : ''}`)
  }
  // the coordinates are the planned names: say so, like `get` does, for every channel that is not live yet
  const notLive = [['swift', 'SwiftPM'], ['npm', 'npm'], ['maven', 'Maven / Gradle']].filter(([k]) => !CONFIG.published[k]).map(([, n]) => n)
  if (notLive.length) out(`NOT PUBLISHED: the ${notLive.join(', ')} coordinates do not resolve yet. \`icons get <name> --platform P [--style S]\` prints the route that works today from a clone of the repository${CONFIG.repository ? ` (git clone ${CONFIG.repository}.git)` : ''}.`)
}

function styleIdentifiers(pack, name, style) {
  const id = identifiers(pack, name, style)
  if (isSingle(pack)) {
    return { swiftui: `Image(${stemsOf(pack).label}: .${id.swift.icon})`, drawable: id.android.drawable, compose: `${id.android.composeObject}.${id.android.composeName}`, react: id.web.component, webData: id.web.data, sprite: id.web.symbol }
  }
  return {
    swiftui: `Image(${stemsOf(pack).label}: .${id.swift.icon}, .${id.swift.style})`,
    drawable: id.android.drawable,
    compose: `${id.android.composeObject}.${id.android.composeName}`,
    react: id.web.component,
    webData: id.web.data,
    sprite: id.web.symbol,
  }
}

// Style-independent form, used when no --style is given (a pack with styles). An icon that has only some of the styles gets the concrete
// references of the styles it has (an icon with one style: exactly that style's), never a placeholder that invites the missing combination.
function patternIdentifiers(pack, name) {
  if (isSingle(pack)) return styleIdentifiers(pack, name)
  const has = stylesOf(pack, name)
  if (has.length < pack.styles.length) {
    const per = has.map((st) => styleIdentifiers(pack, name, st))
    return Object.fromEntries(Object.keys(per[0]).map((k) => [k, [...new Set(per.map((x) => x[k]))].join('   |   ')]))
  }
  const id = identifiers(pack, name, 'x')
  return {
    swiftui: `Image(${stemsOf(pack).label}: .${id.swift.icon}, .<style>)`,
    drawable: `${snake(pack.id)}_${snake(name)}_<style_snake_case>`,
    compose: `${stemsOf(pack).collection}.<Style>.${id.android.composeName}`,
    react: `${pascal(name)}<Style>`,
    webData: `${camel(name)}<Style>`,
    sprite: `${pack.id}-${name}-<style>`,
  }
}

function cmdInfo(packs, flags, pos) {
  const [name] = pos
  if (!name) throw new UsageError('info needs an icon name', 'missing_argument')
  const pack = pickPack(packs, flags, name)
  const v = verifyName(name, pack ? [pack] : packs)
  if (v.status !== 'ok') notFound(name, v)
  const p = pack ?? packs.find((x) => x.id === v.pack)
  const i = p.byName.get(name)
  if (flags.style) { requireStyle(p, flags.style); if (!isSingle(p)) requireAvailable(p, name, flags.style) }
  const identifiersOut = flags.style || isSingle(p) ? styleIdentifiers(p, name, flags.style) : patternIdentifiers(p, name)
  const misleading = MISLEADING[p.id]?.[name]
  const legacy = legacyFillOf(p, name)
  const twin = p.twins ? (() => { const f = fillTwinOf(p, name); const o = outlineTwinOf(p, name); return f ? { filledTwin: f } : o ? { outlineTwin: o } : legacy ? { twin: null, legacyFill: { outline: legacy.base, filledTwin: legacy.twin } } : { twin: null } })() : {}
  if (flags.json) {
    return printJson({ name, pack: p.id, category: i.category, ...twin, ...(p.coverage ? { styles: stylesOf(p, name) } : {}), ...(misleading ? { misleading: { draws: misleading.draws, use: misleading.use, note: misleadingNote(name, misleading) } } : {}), ...(DIFFERS[p.id]?.[name] ? { differs: { from: DIFFERS[p.id][name].from, note: DIFFERS[p.id][name].note } } : {}), ...(i.categories.length > 1 ? { categories: i.categories } : {}), tags: i.tags, aliases: i.aliases, useCases: i.useCases, formerNames: i.formerNames, ...(Object.keys(i.formerNotes).length ? { formerNotes: i.formerNotes } : {}), glossary: i.glossary, identifiers: identifiersOut })
  }
  out(`${name} · ${i.category} · ${p.id}`)
  if (p.coverage) { const has = stylesOf(p, name); out(`styles: ${has.join(', ')}${has.length < p.styles.length ? ` (no ${p.styles.map((x) => x.id).filter((x) => !has.includes(x)).join(', ')} form)` : ''}`) }
  if (twin.filledTwin) out(`twin: ${twin.filledTwin} is the filled form of ${name} (use ${name} by default, ${twin.filledTwin} for the selected / active state; one icon in two states, never two different icons)`)
  else if (twin.outlineTwin) out(`twin: ${twin.outlineTwin} is the outline form of ${name} (the default; use ${name} only for the selected / active state; one icon in two states, never two different icons)`)
  else if (legacy) out(`twin: none (legacy fill: ${legacyFillNote(name, legacy)})`)
  else if ('twin' in twin) out(`twin: none (${name} has no ${/(^|-)fill(-|$)/.test(name) ? 'outline' : 'filled'} counterpart: for a selected / active state keep it and change the colour; never swap in another icon)`)
  if (misleading) out(`note: ${misleadingNote(name, misleading)}`)
  if (DIFFERS[p.id]?.[name]) out(`note: ${differsNote(DIFFERS[p.id][name])}`)
  if (i.categories.length > 1) out(`also in: ${i.categories.slice(1).join(', ')}`)
  if (i.tags.length) out(`tags: ${i.tags.join(', ')}`)
  if (i.aliases.length) out(`aliases: ${i.aliases.join(', ')}`)
  if (i.formerNames.length) out(`former names: ${i.formerNames.join(', ')}`)
  for (const [old, note] of Object.entries(i.formerNotes)) out(`  ${old}: ${note}`)
  if (i.useCases.length) out(`use cases: ${i.useCases.join('; ')}`)
  for (const [lang, phrases] of Object.entries(i.glossary)) out(`glossary (${lang}): ${phrases.join(', ')}`)
  for (const [k, val] of Object.entries(identifiersOut)) out(`${k.padEnd(8)} ${val}`)
}

function cmdAttribution(packs, flags) {
  const rows = scopeOf(packs, flags).map((p) => ({
    pack: p.id, name: p.displayName, creditRequired: p.license.attribution === 'required', notice: p.license.notice, license: p.license, noticeFile: 'NOTICE',
  }))
  if (flags.json) return printJson(rows)
  const licenses = Object.fromEntries(scopeOf(packs, flags).map((p) => [p.id, p.licenseNames]))
  for (const r of rows) {
    if (r.creditRequired) out(`${r.name}: credit REQUIRED in the product (about screen / licences page).`)
    else out(`${r.name}: no visible credit required (credit is optional), but the licence notice must accompany copies of the icons: list ${r.name} where the project keeps its open-source licence notices, as for any ${licenses[r.pack]} dependency, with the text from NOTICE.`)
    out(r.notice)
    out()
  }
  out(`(the full NOTICE text, with every licence verbatim, as shipped with the packages: ${path.join(SKILL_DIR, 'NOTICE')})`)
}

function cmdPacks(packs, flags) {
  const rows = scopeOf(packs, flags).map((p) => ({
    id: p.id, name: p.displayName, count: p.icons.length, singleStyle: isSingle(p), styles: isSingle(p) ? [] : p.styles.map((s) => s.id),
    license: { spdx: p.license.artwork, name: p.licenseName, attribution: p.license.attribution, notice: p.license.notice },
    ...(p.strokeWidth === undefined ? {} : { strokeWidth: p.strokeWidth }), detect: p.detect,
    brandLogos: p.brandLogos,
    ...((p.brandGlyphs ?? []).length ? { brandGlyphs: p.brandGlyphs } : {}),
    sizes: isSingle(p) ? {} : Object.fromEntries(p.styles.map((s) => [s.id, sizeOf(p, s.id)])),
    ...(p.coverage ? { partialStyles: Object.fromEntries(Object.entries(p.coverage).map(([id, set]) => [id, set.size])) } : {}),
    ...(p.twins ? { twins: p.twins.fill.size } : {}),
  }))
  if (flags.json) return printJson(rows)
  for (const r of rows) {
    const sized = new Set(Object.values(r.sizes)).size > 1 // styles with different design sizes (Heroicons)
    out(`${r.id}  ${r.name}  ${r.count} icons  ${r.singleStyle ? 'single style (no --style)' : `styles: ${sized ? r.styles.map((id) => `${id} (${r.sizes[id]})`).join(', ') : r.styles.join(', ')}`}`)
    if (r.partialStyles) out(`    partial styles: ${Object.entries(r.partialStyles).map(([id, n]) => `${id} has only ${n} of the ${r.count} icons (an icon it lacks cannot be used in it; \`info <name>\` lists an icon's styles)`).join('; ')}`)
    if (r.twins) out(`    outline / fill twins: ${r.twins} pairs (heart / heart-fill): outline by default, the -fill twin for a selected / active state; \`info <name>\` names the twin (no --style)`)
    out(`    licence: ${r.license.name}, ${r.license.attribution === 'required' ? 'credit REQUIRED in the product' : 'no credit required in the UI (licence notice still applies)'}`)
    const glyphs = r.brandGlyphs ?? []
    if (r.brandLogos) out(`    brand logos: yes, ${r.brandLogos} (category brands: icons list --pack ${r.id} --category brands)${glyphs.length ? `, and ${glyphs.length === 1 ? 'one brand glyph' : `${glyphs.length} brand glyphs`} outside it: ${glyphs.join(', ')}` : ''}. They are trademarks of their owners; their use is subject to the owners' brand guidelines.`)
    else if (glyphs.length) out(`    brand logos: only ${glyphs.length === 1 ? 'one brand glyph' : `${glyphs.length} brand glyphs`}: ${glyphs.join(', ')} (its own tags say it is that brand's logo; no brands category, no other brand). A trademark of its owner; its use is subject to the owner's brand guidelines.`)
    else out('    brand logos: none (only generic glyphs)')
    for (const [platform, sig] of Object.entries(r.detect)) out(`    already used? grep ${platform}: ${sig.join('   ')}`)
  }
  out('Pick the pack the project already uses (grep for the signatures above); if there is none and the user named none, ask or state your choice. Never mix packs in one UI unless asked.')
}

export function main(argv) {
  const { flags, pos: all } = parseArgs(argv)
  const [command, ...pos] = all
  if (!command || flags.help || command === 'help') {
    if (!command && !flags.help && flags.json) throw new UsageError('no command given. Commands: ' + COMMANDS.join(', '), 'missing_command', COMMANDS)
    out(HELP.replace(/\n$/, ''))
    return command || flags.help ? 0 : 2
  }
  // --pack names a catalog file: only that one is read (an unknown id loads them all, and checkOptions lists the ids)
  const packs = loadPacks(CATALOG_DIR, typeof flags.pack === 'string' && /^[\w-]+$/.test(flags.pack) && fs.existsSync(path.join(CATALOG_DIR, `${flags.pack}.json`)) ? flags.pack : undefined)
  checkOptions(packs, flags)
  if (!COMMANDS.includes(command)) throw new UsageError(`unknown command "${command}". Run with --help`, 'unknown_command', COMMANDS)
  checkArity(command, pos)
  switch (command) {
    case 'packs': return cmdPacks(packs, flags) ?? 0
    case 'search': return cmdSearch(packs, flags, pos)
    case 'get': return cmdGet(packs, flags, pos) ?? 0
    case 'verify': return cmdVerify(packs, flags, pos)
    case 'list': return cmdList(packs, flags) ?? 0
    case 'categories': return cmdCategories(packs, flags) ?? 0
    case 'styles': return cmdStyles(packs, flags) ?? 0
    case 'info': return cmdInfo(packs, flags, pos) ?? 0
    default: return cmdAttribution(packs, flags) ?? 0
  }
}

/** One error object on stdout with --json, plain text on stderr otherwise; the exit code is the same either way. */
function report(e, json) {
  if (json) {
    printJson({ ok: false, error: { code: e.code ?? 'internal', message: e.message, suggestions: e.suggestions ?? [] } })
  } else if (e instanceof UsageError) {
    process.stderr.write(`error: ${e.message}\n`)
  } else {
    const hint = e.didYouMean ? `. Did you mean: ${e.suggestions.join(', ') || '(nothing close; try search)'}` : ''
    process.stderr.write(`${e.message}${hint}\n`)
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href
if (isMain) {
  // Decided from argv, not from parsed flags: parseArgs itself can throw (unknown option, missing value).
  const json = process.argv.slice(2).includes('--json')
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (e) {
    if (e instanceof CliError) {
      report(e, json)
      process.exitCode = e.exit
    } else if (json) {
      report({ code: 'internal', message: e instanceof Error ? e.message : String(e), suggestions: [] }, true)
      process.exitCode = 1
    } else throw e
  }
}
