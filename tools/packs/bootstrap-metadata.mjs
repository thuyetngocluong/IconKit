// Pure helpers for the vendored Bootstrap Icons metadata (packs/bootstrap/metadata.json). No file system, no network: the refresh
// script (refresh-bootstrap-metadata.mjs) feeds them what it downloaded, the adapter (bootstrap.mjs) and the tests feed them text.
//
// Where the data comes from (the npm package ships none of it):
//   docs/content/icons/<name>.md of github.com/twbs/icons at the tag of the pinned package (v1.13.2): the front matter holds
//     title, categories (exactly one per icon in v1.13.2), tags, added (a version, unused) and, for 7 icons, aliases: Hugo URL aliases
//     ("/icons/mortorboard/") that upstream keeps so a link to a mistyped, since renamed icon still works. They are documented old names.
//   the release notes of twbs/icons: prose, not a list. The renames they state are transcribed in RELEASE_NOTE_RENAMES below, each with the
//     exact sentence it comes from; the refresh script checks that the sentence is still in the release body.

const fail = (msg) => {
  throw new Error(`[bootstrap-metadata] ${msg}`)
}

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const isKebab = (name) => KEBAB.test(name)

/** The id of an upstream category title: lowercase, "&" and "and" are one word, spaces become hyphens. "Brand" is the pack-independent id `brands`. */
export function categoryId(title) {
  if (typeof title !== 'string' || !title.trim()) fail(`category title ${JSON.stringify(title)} is empty`)
  const id = title
    .trim()
    .toLowerCase()
    .replace(/\s*&\s*/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!KEBAB.test(id)) fail(`category title ${JSON.stringify(title)} does not make a kebab-case id`)
  return id === 'brand' ? 'brands' : id
}

/** What an icon without any category gets (the v1.13.1 data had four such icons; v1.13.2 has none). Recorded in the vendored file under "uncategorized". */
export const UNCATEGORIZED = { id: 'other', title: 'Other' }

const KEYS = new Set(['title', 'categories', 'tags', 'added', 'aliases'])

/**
 * Reads the front matter of one docs/content/icons/<name>.md. Strict: only the keys title, categories, tags, added and aliases,
 * lists written as "  - item" (bare or in double quotes), anything else fails with the file name.
 * @param {string} text
 * @param {string} where  file name for the messages
 * @returns {{ title: string, categories: string[], tags: string[], added: string|null, aliases: string[] }}
 */
export function parseFrontMatter(text, where) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n')
  if (lines[0] !== '---') fail(`${where}: does not start with "---"`)
  const end = lines.indexOf('---', 1)
  if (end === -1) fail(`${where}: front matter is not closed`)
  const out = { title: '', categories: [], tags: [], added: null, aliases: [] }
  let list = null
  const seen = new Set()
  for (const [index, line] of lines.slice(1, end).entries()) {
    const at = `${where}: front matter line ${index + 2}`
    if (line.trim() === '') continue // one upstream file has a blank line between two keys
    const item = /^ {2}- (.*)$/.exec(line)
    if (item) {
      if (!list) fail(`${at}: a list item outside a list`)
      let value = item[1].trim()
      const quoted = /^"([^"\\]*)"$/.exec(value)
      if (quoted) value = quoted[1]
      else if (/["'\\]|^[[{&*!|>%@`#]/.test(value) || /: /.test(value)) fail(`${at}: cannot read the list item ${JSON.stringify(item[1])}`)
      if (!value) fail(`${at}: empty list item`)
      out[list].push(value)
      continue
    }
    const key = /^([a-z]+):(?: (.*))?$/.exec(line)
    if (!key || !KEYS.has(key[1])) fail(`${at}: unexpected line ${JSON.stringify(line)}`)
    if (seen.has(key[1])) fail(`${at}: key "${key[1]}" twice`)
    seen.add(key[1])
    list = null
    if (key[1] === 'title') {
      if (!key[2]) fail(`${at}: empty title`)
      out.title = key[2]
    } else if (key[1] === 'added') {
      if (!/^\d+\.\d+\.\d+$/.test(key[2] ?? '')) fail(`${at}: "added" must be a version`)
      out.added = key[2]
    } else {
      if (key[2] !== undefined) fail(`${at}: "${key[1]}" must be a list`)
      list = key[1]
    }
  }
  if (!seen.has('title')) fail(`${where}: no title`)
  out.tags = [...new Set(out.tags)]
  out.categories = [...new Set(out.categories)]
  return out
}

/** "/icons/mortorboard/" -> "mortorboard"; anything else fails. */
export function aliasName(url, where) {
  const m = /^\/icons\/([a-z0-9]+(?:-[a-z0-9]+)*)\/$/.exec(url)
  if (!m) fail(`${where}: cannot read the alias ${JSON.stringify(url)}`)
  return m[1]
}

/**
 * Builds the "icons", "categories", "aliases" and "uncategorized" blocks from the front matter of every icon.
 * @param {Map<string, string>} files   icon name -> text of docs/content/icons/<name>.md
 * @returns {{ icons: Record<string, {categories: string[], tags: string[]}>, categories: Record<string, {title: string}>, aliases: Record<string, string>, uncategorized: string[] }}
 */
export function buildIconData(files) {
  const icons = {}
  const titles = new Map() // category id -> Map(title -> count)
  const aliases = {}
  const uncategorized = []
  for (const name of [...files.keys()].sort()) {
    if (!KEBAB.test(name)) fail(`icon name ${JSON.stringify(name)} is not kebab-case`)
    const fm = parseFrontMatter(files.get(name), `${name}.md`)
    const ids = []
    for (const title of fm.categories) {
      const id = categoryId(title)
      if (!ids.includes(id)) ids.push(id)
      const counts = titles.get(id) ?? new Map()
      counts.set(title, (counts.get(title) ?? 0) + 1)
      titles.set(id, counts)
    }
    if (ids.length === 0) {
      ids.push(UNCATEGORIZED.id)
      uncategorized.push(name)
    }
    icons[name] = { categories: ids, tags: fm.tags }
    for (const url of fm.aliases) {
      const old = aliasName(url, `${name}.md`)
      if (old in aliases && aliases[old] !== name) fail(`alias "${old}" is claimed by "${aliases[old]}" and "${name}"`)
      aliases[old] = name
    }
  }
  const categories = {}
  for (const id of [...titles.keys()].sort()) {
    // The most frequent spelling is the title ("UI & Keyboard" and a stray "UI and Keyboard" are one category); ties go to the longer, then the first.
    const [title] = [...titles.get(id).entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || (a[0] < b[0] ? -1 : 1))[0]
    categories[id] = { title }
  }
  if (uncategorized.length) categories[UNCATEGORIZED.id] = { title: UNCATEGORIZED.title }
  return { icons, categories: Object.fromEntries(Object.entries(categories).sort(([a], [b]) => (a < b ? -1 : 1))), aliases, uncategorized }
}

/**
 * The renames the release notes of twbs/icons state (or point to through the pull request they name), transcribed by hand. `quote` is the exact text of the release body the row comes from.
 *   { tag, from, to, quote }                 the icon `from` is now called `to`
 *   { tag, rule: 'substring', from, to, quote }  every icon whose name has `to` in it used to have `from` there (a typo fixed in all icons)
 * Optional fields:
 *   pr         the pull request the sentence names; the old and new file names are in its "files changed" (GitHub API: pulls/<pr>/files, status "renamed")
 *   shippedIn  an npm version of bootstrap-icons whose package contains icons/<from>.svg: the old name really was published. `null`: no published
 *              version has it (`checked` lists the versions that were looked at); the row is then skipped, because a name nobody could install is not a former name.
 *              The refresh script verifies every `shippedIn` and `checked` entry against the npm registry.
 * #586 ("fll" -> "fill" on all patch icons) is covered by the front matter aliases (patch-*-fll).
 * Sentences that name no old name and whose pull request lists none ("#1372: Rename cassette and cassette-fill", "#821: Update skip-forward and skip-backward icons to fix their names")
 * are not here: the old name is not guessed.
 * The pre-1.0 alpha renames of #142 (alpha 3) were checked against the published packages: bootstrap-icons@1.0.0-alpha and @1.0.0-alpha2 ship document, documents, ...
 * so they are former names; `diamond` -> `gem` is not one because upstream reused the name `diamond` for another drawing.
 */
const ALPHA3 = { tag: 'v1.0.0-alpha3', pr: 142, quote: '#142: Alpha 3: Renames and moves' }
export const RELEASE_NOTE_RENAMES = [
  { tag: 'v1.0.0-alpha2', from: 'microphone', to: 'mic', quote: 'Rename: changed microphone to mic', shippedIn: null, checked: ['1.0.0-alpha', '1.0.0-alpha2', '1.0.0-alpha3', '1.0.0-alpha4', '1.0.0-alpha5'] },
  { tag: 'v1.0.0-alpha2', from: 'expand', to: 'angle-expand', quote: 'Rename: existing expand/contract icons are now angle-expand and angle-contract' },
  { tag: 'v1.0.0-alpha2', from: 'contract', to: 'angle-contract', quote: 'Rename: existing expand/contract icons are now angle-expand and angle-contract' },
  { ...ALPHA3, from: 'document', to: 'file', shippedIn: '1.0.0-alpha2' },
  { ...ALPHA3, from: 'documents', to: 'files', shippedIn: '1.0.0-alpha2' },
  { ...ALPHA3, from: 'document-text', to: 'file-text', shippedIn: '1.0.0-alpha2' },
  { ...ALPHA3, from: 'document-code', to: 'file-code', shippedIn: '1.0.0-alpha2' },
  { ...ALPHA3, from: 'document-diff', to: 'file-diff', shippedIn: '1.0.0-alpha2' },
  { ...ALPHA3, from: 'document-richtext', to: 'file-richtext', shippedIn: '1.0.0-alpha2' },
  { ...ALPHA3, from: 'document-spreadsheet', to: 'file-spreadsheet', shippedIn: '1.0.0-alpha2' },
  { ...ALPHA3, from: 'documents-alt', to: 'files-alt', shippedIn: '1.0.0-alpha2' },
  { ...ALPHA3, from: 'columns-gutters', to: 'columns-gap', shippedIn: '1.0.0-alpha2' },
  { ...ALPHA3, from: 'diamond', to: 'gem', shippedIn: '1.0.0-alpha2' },
  { tag: 'v1.0.0-alpha4', pr: 240, from: 'arrow-up-down', to: 'arrow-down-up', quote: '#240: Solved Issue #239 Rename arrow up down, arrow down up', shippedIn: '1.0.0-alpha3' },
  { tag: 'v1.6.0', from: 'graph-up', to: 'graph-up-arrow', quote: 'Updated `graph-up` and `graph-down` icons, with the previous ones being renamed to `graph-up-arrow` and `graph-down-arrow`' },
  { tag: 'v1.6.0', from: 'graph-down', to: 'graph-down-arrow', quote: 'Updated `graph-up` and `graph-down` icons, with the previous ones being renamed to `graph-up-arrow` and `graph-down-arrow`' },
  { tag: 'v1.7.0', from: 'cloud-haze-1', to: 'cloud-haze', quote: '`cloud-haze-1` is now `cloud-haze`' },
  { tag: 'v1.7.0', from: 'cloud-haze', to: 'cloud-haze2', quote: '`cloud-haze` is now `cloud-haze2`' },
  { tag: 'v1.7.2', rule: 'substring', from: 'perferated', to: 'perforated', quote: 'Fixed typo in all symbols containing "perferated"' },
  { tag: 'v1.8.1', pr: 1198, from: 'wrench-adjustable-cricle', to: 'wrench-adjustable-circle', quote: '#1198: Fixed Wrench adjustable circle typo', shippedIn: '1.8.0' },
  { tag: 'v1.10.0', from: 'building', to: 'buildings', quote: 'including a renamed `building` to `buildings`' },
]

/**
 * Resolves the vendored aliases and release-note rows into former names, against the current icons. Nothing is guessed: a row that cannot be
 * resolved is skipped with its reason (and listed in the metadata file), never turned into a former name.
 *   aliases   front matter aliases { old: current }: authoritative; the old name must not be a current icon and must point at one.
 *   rows      release-note renames. Skipped when the old name is a current icon (a name that was reused or swapped: building, cloud-haze,
 *             graph-up, graph-down), when the new name is no current icon and no later row renames it on (expand -> angle-expand: upstream
 *             renamed it again without saying so), or when a front matter alias says the old name belongs to another icon.
 *             A substring row makes one former name per current icon that has the corrected text in its name.
 * @param {string[]} names
 * @param {Record<string, string>} aliases
 * @param {object[]} rows
 * @returns {{ former: Map<string, string[]>, source: Map<string, string>, skipped: { from: string, to: string, tag: string, reason: string }[] }}
 */
export function resolveFormerNames(names, aliases, rows) {
  const current = new Set(names)
  const former = new Map()
  const source = new Map()
  const skipped = []
  const add = (old, to, origin) => {
    if (source.has(old)) {
      if (former.get(to)?.includes(old)) return
      fail(`former name "${old}" is claimed twice`)
    }
    former.set(to, [...(former.get(to) ?? []), old])
    source.set(old, origin)
  }
  for (const [old, to] of Object.entries(aliases)) {
    if (current.has(old)) fail(`front matter alias "${old}" is a current icon`)
    if (!current.has(to)) fail(`front matter alias "${old}" points at "${to}", which is not an icon of the pinned package`)
    add(old, to, 'front matter alias')
  }
  const skip = (row, reason) => skipped.push({ from: row.from, to: row.to, tag: row.tag, reason })
  for (const row of rows) {
    if (!KEBAB.test(row.from) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(row.to)) fail(`unreadable rename row ${JSON.stringify(row)}`)
    if (row.rule === 'substring') {
      const hits = names.filter((n) => n.includes(row.to))
      if (hits.length === 0) skip(row, `no current icon has "${row.to}" in its name`)
      for (const to of hits) {
        const old = to.replaceAll(row.to, row.from)
        if (current.has(old)) skip({ ...row, from: old, to }, `"${old}" is a current icon`)
        else if (aliases[old] !== undefined) continue // already a former name through its front matter alias
        else add(old, to, `release notes ${row.tag}`)
      }
      continue
    }
    if (row.shippedIn === null) skip(row, `no published npm version of bootstrap-icons has icons/${row.from}.svg (checked ${(row.checked ?? []).join(', ')}): the name was never installable`)
    else if (current.has(row.from)) skip(row, `"${row.from}" is a current icon (the name was reused or swapped)`)
    else if (aliases[row.from] !== undefined) {
      if (aliases[row.from] !== row.to) skip(row, `a front matter alias maps "${row.from}" to "${aliases[row.from]}"`)
    } else if (!current.has(row.to)) skip(row, `"${row.to}" is not a current icon and no later release says what it became`)
    else add(row.from, row.to, `release notes ${row.tag}`)
  }
  for (const list of former.values()) list.sort()
  return { former, source, skipped }
}

const rowKey = (r) => `${r.tag} ${r.rule ?? ''} ${r.from} ${r.to}`

/** What a refresh would drop from the vendored file: renames rows and aliases it no longer finds. A refresh never loses either. */
export function lostEntries(vendored, fresh) {
  const haveRows = new Set((fresh.renames?.rows ?? []).map(rowKey))
  const lostRows = (vendored.renames?.rows ?? []).filter((r) => !haveRows.has(rowKey(r)))
  const lostAliases = Object.entries(vendored.aliases?.entries ?? {}).filter(([old, to]) => fresh.aliases?.entries?.[old] !== to)
  return { lostRows, lostAliases }
}

/** The rows of RELEASE_NOTE_RENAMES whose quote is not in the release body. `bodies`: tag -> release body. */
export function missingQuotes(rows, bodies) {
  return rows.filter((r) => !String(bodies.get(r.tag) ?? '').includes(r.quote))
}
