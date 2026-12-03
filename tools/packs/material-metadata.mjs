// Pure helpers for the vendored Material Symbols metadata (packs/material/metadata.json). No file system, no network: the refresh script
// (refresh-material-metadata.mjs) feeds them what it downloaded, the adapter (material.mjs) and the tests feed them text.
//
// Where the data comes from (the npm package @material-symbols/svg-400 ships none of it): Google's public fonts metadata endpoint
//   https://fonts.google.com/metadata/icons?key=material_symbols&incomplete=true
// a JSON document behind the XSSI prefix `)]}'` and one newline. It lists the legacy "Material Icons" and the "Material Symbols" together
// (6,143 rows for 4,274 names at the time of writing), one row per (name, family set): a name that exists in both has two rows. The fields of a
// row are name, version, popularity, codepoint, unsupported_families, categories, tags and sizes_px. The endpoint has no version tag, so the
// vendored file records the date and the SHA-256 of the response it was taken from.
//
// The Material Symbols rows are the ones whose `unsupported_families` lists none of the three Material Symbols families (Outlined, Rounded, Sharp).
// Each of those names has exactly one such row (3,944 rows; the legacy rows list all three symbol families as unsupported).

const fail = (msg) => {
  throw new Error(`[material-metadata] ${msg}`)
}

/** The three families the package ships; a row belongs to the symbols when it lists none of them as unsupported. */
export const SYMBOL_FAMILIES = ['Material Symbols Outlined', 'Material Symbols Rounded', 'Material Symbols Sharp']

const UPSTREAM_NAME = /^[a-z0-9]+(_[a-z0-9]+)*$/
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** An upstream icon name (the file stem: lowercase letters, digits and single underscores). */
export const isUpstreamName = (name) => typeof name === 'string' && UPSTREAM_NAME.test(name)

/**
 * The canonical kebab-case name of an upstream name: underscores become hyphens, nothing else changes (3d_rotation -> 3d-rotation, 10k -> 10k).
 * The mapping is reversible only because no upstream name contains a hyphen (checked by upstreamNames); the adapter keeps the explicit map.
 */
export function kebabOf(upstream) {
  if (!isUpstreamName(upstream)) fail(`upstream name ${JSON.stringify(upstream)} is not lowercase letters, digits and single underscores`)
  return upstream.replace(/_/g, '-')
}

/**
 * Canonical name -> upstream name for a list of upstream names, failing when two upstream names would collapse to one canonical name
 * (they cannot today: no upstream name has a hyphen, and underscores map one to one) or when the result is not kebab-case.
 * @param {string[]} upstream
 * @returns {Map<string, string>}
 */
export function upstreamNames(upstream) {
  const map = new Map()
  for (const u of upstream) {
    const name = kebabOf(u)
    if (!KEBAB.test(name)) fail(`"${u}" does not make a kebab-case name`)
    if (map.has(name)) fail(`two upstream names collapse to the canonical name "${name}": "${map.get(name)}" and "${u}"`)
    map.set(name, u)
  }
  return map
}

/** Reads the endpoint body: strips the `)]}'` XSSI prefix and parses the JSON. */
export function parseEndpoint(text) {
  const body = String(text).replace(/^\)\]\}'\r?\n/, '')
  if (body === String(text)) fail('the response does not start with the )]}\' prefix; the endpoint changed shape')
  let json
  try {
    json = JSON.parse(body)
  } catch (error) {
    fail(`the response is not JSON after the prefix (${error.message})`)
  }
  if (!Array.isArray(json.icons)) fail('the response has no "icons" array')
  for (const family of SYMBOL_FAMILIES) if (!json.families?.includes(family)) fail(`the response does not list the family "${family}"`)
  return json
}

/** The Material Symbols rows of the endpoint's icon list (see the header). Fails on a name that has two such rows. */
export function symbolRows(icons) {
  const rows = new Map()
  for (const row of icons) {
    if (!Array.isArray(row.unsupported_families)) fail(`row ${JSON.stringify(row.name)} has no unsupported_families`)
    if (SYMBOL_FAMILIES.some((family) => row.unsupported_families.includes(family))) continue
    if (rows.has(row.name)) fail(`two Material Symbols rows for "${row.name}"`)
    rows.set(row.name, row)
  }
  return rows
}

/** The id of a category title: lowercase, "&" read as "and", every other run of non-alphanumerics a hyphen (Audio&Video -> audio-and-video, UI actions -> ui-actions). */
export function categoryId(title) {
  if (typeof title !== 'string' || !title.trim()) fail(`category title ${JSON.stringify(title)} is empty`)
  const id = title
    .trim()
    .toLowerCase()
    .replace(/\s*&\s*/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!KEBAB.test(id)) fail(`category title ${JSON.stringify(title)} does not make a kebab-case id`)
  return id
}

/** What an icon the endpoint has no row for gets: `backup` is in the package and not in the endpoint's Material Symbols rows. Recorded in the vendored file. */
export const UNCATEGORIZED = { id: 'other', title: 'Other' }

/**
 * The vendored rows and categories for the icons of the package, from the Material Symbols rows.
 * Only the fields the generator uses are kept: categories (titles, in the endpoint's order), tags (verbatim, nothing filtered here) and popularity.
 * @param {string[]} packageNames   upstream names of the pinned package
 * @param {Map<string, object>} rows   symbolRows()
 * @returns {{ icons: Record<string, { categories: string[], tags: string[], popularity: number }>, categories: Record<string, { title: string }>, uncovered: string[], notInPackage: string[] }}
 */
export function buildIconData(packageNames, rows) {
  const icons = {}
  const categories = {}
  const uncovered = []
  for (const name of [...packageNames].sort()) {
    const row = rows.get(name)
    if (!row) {
      uncovered.push(name)
      continue
    }
    if (!Array.isArray(row.categories) || row.categories.length === 0 || row.categories.some((c) => typeof c !== 'string' || !c.trim())) fail(`"${name}": categories must be a non-empty list of titles`)
    if (!Array.isArray(row.tags) || row.tags.some((t) => typeof t !== 'string')) fail(`"${name}": tags must be a list of strings`)
    if (!Number.isInteger(row.popularity) || row.popularity < 0) fail(`"${name}": popularity must be a non-negative integer`)
    for (const title of row.categories) {
      const id = categoryId(title)
      if (categories[id] && categories[id].title !== title) fail(`categories "${categories[id].title}" and "${title}" both become the id "${id}"`)
      categories[id] = { title }
    }
    icons[name] = { categories: [...row.categories], tags: [...row.tags], popularity: row.popularity }
  }
  const have = new Set(packageNames)
  const notInPackage = [...rows.keys()].filter((n) => !have.has(n)).sort()
  const sorted = Object.fromEntries(Object.entries(categories).sort(([a], [b]) => (a < b ? -1 : 1)))
  return { icons, categories: sorted, uncovered, notInPackage }
}

// ---------------------------------------------------------------------------
// Tags: what the adapter makes of Google's tag lists
// ---------------------------------------------------------------------------
// Google's tags are long (35 on average, up to 59), loosely related lists written for the font site's search. The vendored file keeps them verbatim; the
// adapter keeps them as search tags after four exact, counted filters (see tagsOf):
//   1. lowercased and de-duplicated (31 icons list the same word in two cases: "iOS" / "ios");
//   2. a tag that is only an echo of the icon's own name is dropped: the whole name spelled with spaces, or one of its words ("settings" on
//      `settings`, "arrow" on `arrow-left`): the name is searched anyway and the echo only repeats it;
//   3. GENERIC_TAGS: words that describe the file format or the drawing style rather than the subject, which Google puts on large parts of the set
//      ("symbol" on 965 icons, "icon" on 316, "outline" on 333, "ui" on 177). A tag match on them would be a match on nothing, and the style
//      words ("outline", "filled", "solid", "stroke") would answer the look words of a request with every icon;
//   4. a tag that is unreadable text: a control character (one icon has a tag with newlines: "potential tags could relate to:") or the mojibake of
//      UTF-8 read as Latin-1 (one icon has "numaralandÄ±rma"). Readable non-English tags ("sạc", "crèche") stay.
// Words that are a real subject on some icons stay even though they are frequent ("text" 493, "line" 400, "web" 244): the ranking, not the data, must keep
// such a tag below the name of an icon.

/** Exact generic tags (lowercase). Counted on the 3,944 rows of the endpoint at the time of writing (icons that carry the tag and do not echo it in their name). */
export const GENERIC_TAGS = [
  'symbol', 'icon', 'ui', 'ux', 'outline', 'outlined', 'filled', 'solid', 'stroke',
  // words that describe the drawing style or the file format (graphic 264, design 163, simple 138, sign 106, basic 70, glyph 62, clean 52, pictogram 36,
  // modern 33, vector 29, flat 24, minimalist 14, isolated 9 on the icons that do not echo them in the name)
  'graphic', 'design', 'simple', 'sign', 'basic', 'glyph', 'clean', 'pictogram', 'modern', 'vector', 'flat', 'minimalist', 'isolated',
]
/** "<x> icon" tags ("app icon", "web icon", "ux icon"): the word "icon" last, whatever comes before. */
export const GENERIC_TAG_SUFFIX = /\sicons?$/

/**
 * PACK-LEVEL TAG OVERRIDES, by upstream name: tags Google lists that describe ANOTHER icon than the drawing (the vendored file stays verbatim; the adapter does not trust these). Each entry is looked at against the
 * drawing and records its reason; `drop` lists exact (lowercase) tags the search must not read as this icon, `add` the tags its drawing does carry. A tag that is not in the icon's vendored list fails the build of the adapter
 * (tagOverrideProblems), so a refresh that changes the list cannot leave a silent, stale override.
 */
export const TAG_OVERRIDES = {
  // volume_mute draws a plain speaker with no waves and no slash (the lowest volume); the crossed-out speaker is volume_off. Google puts the crossed-out speaker's words on both.
  volume_mute: {
    reason: 'volume_mute draws a plain speaker with no waves and no slash; its upstream tags (slash, x mark, diagonal line, no sound, no audio, audio off, sound off, speaker off, silence, silent, off, disabled, cancel, stop) describe volume_off, the crossed-out speaker',
    drop: ['audio off', 'cancel', 'diagonal line', 'disabled', 'no audio', 'no sound', 'off', 'silence', 'silent', 'slash', 'sound off', 'speaker off', 'stop', 'x mark'],
    add: ['volume low', 'lowest volume', 'minimum volume', 'speaker without waves'],
  },
  // schedule draws a plain clock face; its upstream tags put the words of a calendar page (calendar, date, event, appointment) on it, so "schedule calendar" ranked the clock first
  schedule: {
    reason: 'schedule draws a plain clock face (a time of day); its upstream tags calendar, date, event, appointment, deadline, upcoming, future, plan, organize and reminder name a calendar page, which is a different icon (calendar-month, event); the clock words it also carries (alarm, countdown, delay, history, past, pending, period, recent, waiting) describe what it draws and stay',
    drop: ['appointment', 'calendar', 'date', 'deadline', 'event', 'future', 'organize', 'plan', 'reminder', 'upcoming'], // (the words of the calendar page only: alarm, countdown, delay, history, past, pending, period, recent and waiting describe a clock face, the icon's own drawing, and stay)
    add: [],
  },
  // assignment_return draws the clipboard with an arrow leaving to the left (work sent back); its upstream tags are those of assignment_turned_in (a check mark, done, success, hand in, submit)
  assignment_return: {
    reason: 'assignment_return draws a clipboard with an arrow leaving to the left (work sent back to be redone); its upstream tags approval, checkmark, completed, completion, deliver, document with check, done, file with tick, hand in, submit, success, tick describe a clipboard with a check mark',
    drop: ['approval', 'checkmark', 'completed', 'completion', 'deliver', 'document with check', 'done', 'file with tick', 'hand in', 'submit', 'success', 'tick'],
    add: [],
  },
}

const GENERIC = new Set(GENERIC_TAGS)
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/
const MOJIBAKE = /[ÃÄÅ]/

/** Why a tag is dropped, or null when it stays. `upstream` is the icon's upstream name (3d_rotation). */
export function tagDrop(tag, upstream) {
  if (CONTROL.test(tag) || MOJIBAKE.test(tag) || !tag.trim()) return 'unreadable'
  const t = tag.trim().toLowerCase()
  if (GENERIC.has(t) || GENERIC_TAG_SUFFIX.test(t)) return 'generic'
  const words = upstream.split('_')
  if (t === words.join(' ') || words.includes(t)) return 'echo'
  return null
}

/**
 * The search tags of one icon from its vendored (verbatim) tags: the four filters above, then de-duplicated in the order of the first occurrence.
 * @param {string[]} tags
 * @param {string} upstream
 * @returns {{ tags: string[], dropped: { unreadable: number, generic: number, echo: number } }}
 */
export function tagsOf(tags, upstream) {
  const dropped = { unreadable: 0, generic: 0, echo: 0 }
  const out = []
  const seen = new Set()
  for (const tag of tags) {
    const why = tagDrop(tag, upstream)
    if (why) {
      dropped[why] += 1
      continue
    }
    const t = tag.trim().toLowerCase()
    if (seen.has(t)) continue
    seen.add(t)
    out.push(t)
  }
  const over = TAG_OVERRIDES[upstream]
  if (!over) return { tags: out, dropped }
  const drop = new Set(over.drop)
  const kept = out.filter((t) => !drop.has(t))
  for (const t of over.add) if (!kept.includes(t)) kept.push(t)
  return { tags: kept, dropped, overridden: { dropped: out.length - kept.filter((t) => out.includes(t)).length, added: kept.length - kept.filter((t) => out.includes(t)).length } }
}

/** Overrides that no longer fit the vendored list (a `drop` tag the icon does not carry, an `add` tag it already has): the problems, as lines. */
export function tagOverrideProblems(upstreamIcons) {
  const problems = []
  for (const [u, over] of Object.entries(TAG_OVERRIDES)) {
    const entry = upstreamIcons[u]
    if (!entry) { problems.push(`${u}: not an icon of the vendored metadata`); continue }
    const have = new Set(entry.tags.map((t) => t.trim().toLowerCase()))
    for (const t of over.drop) if (!have.has(t)) problems.push(`${u}: drop "${t}" is not one of its upstream tags`)
    for (const t of over.add) if (have.has(t)) problems.push(`${u}: add "${t}" is already one of its upstream tags`)
    if (!over.reason?.trim()) problems.push(`${u}: no reason`)
  }
  return problems
}

/**
 * Entries a fresh read has lost compared to the vendored file. A refresh adds and changes and never loses: an icon row of the vendored file that
 * the fresh read does not have (and the package still ships) stops the refresh, and so does a category id that disappears.
 * @param {{ icons?: object, categories?: { ids?: object } }} vendored   the vendored "upstream" block
 * @param {{ icons?: object, categories?: { ids?: object } }} fresh      the fresh "upstream" block
 */
export function lostEntries(vendored, fresh) {
  const lostIcons = Object.keys(vendored.icons ?? {}).filter((name) => !(name in (fresh.icons ?? {})))
  const lostCategories = Object.keys(vendored.categories?.ids ?? {}).filter((id) => !(id in (fresh.categories?.ids ?? {})))
  return { lostIcons, lostCategories }
}

/** The ISO calendar date (YYYY-MM-DD, UTC) of an HTTP Date header value. */
export function httpDate(header) {
  const t = Date.parse(header)
  if (Number.isNaN(t)) fail(`unreadable Date header ${JSON.stringify(header)}`)
  return new Date(t).toISOString().slice(0, 10)
}
