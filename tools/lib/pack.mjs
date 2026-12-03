// Loads an icon pack: downloads the pinned source (verified against the
// integrity hash in packs/<id>/pack.json), reads its metadata and exposes
// every icon as IR.

import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { buildAvailability, checkSourceFiles, displaySize, parseIcon } from './ir.mjs'
import { assertNoCollisions, assertNoCrossStyleCollisions, identifierStems, validateIdentifierStems } from './naming.mjs'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

const PACK_ID = /^[a-z][a-z0-9]*$/

/**
 * Config values end up in file paths, package names and source code, so they
 * are validated here once instead of trusted everywhere.
 */
export function validateConfig(config) {
  const fail = (msg) => {
    throw new Error(`[config] icons.config.json: ${msg}`)
  }
  const check = (key, pattern, hint) => {
    if (typeof config[key] !== 'string' || !pattern.test(config[key])) fail(`"${key}" must be ${hint} (got ${JSON.stringify(config[key])})`)
  }
  check('version', /^\d+\.\d+\.\d+(-[0-9A-Za-z]+(\.[0-9A-Za-z]+)*)?$/, 'a semantic version such as 1.2.3 or 1.2.3-beta.1')
  check('npmScope', /^@[a-z0-9][a-z0-9._-]*$/, 'an npm scope such as @acme')
  check('mavenGroup', /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/, 'a dotted lowercase Maven group such as com.acme.icons')
  const reserved = new Set(['abstract', 'as', 'break', 'case', 'catch', 'class', 'const', 'continue', 'default', 'do', 'else', 'enum', 'false', 'final', 'finally', 'for', 'fun', 'goto', 'if', 'import', 'in', 'int', 'interface', 'is', 'native', 'new', 'null', 'object', 'package', 'private', 'protected', 'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typealias', 'val', 'var', 'void', 'when', 'while'])
  for (const segment of config.mavenGroup.split('.')) {
    if (reserved.has(segment)) fail(`"mavenGroup" segment "${segment}" is a Java/Kotlin keyword and cannot be a package name`)
  }
  check('swiftPackage', /^[A-Z][A-Za-z0-9]*$/, 'a PascalCase Swift package name such as IconKit')
  check('skillName', /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'a kebab-case name such as acme-icons')
  if (config.repository !== undefined) fail('"repository" was replaced by "published" (per channel) and "project.repository" (the Git URL)')
  // "published": which install routes are live. The skill, the web package READMEs and `get` print the plain form of a channel
  // only while its switch is true, and the route that works from a clone while it is false.
  const pub = config.published
  if (pub === null || typeof pub !== 'object' || Array.isArray(pub) || Object.keys(pub).sort().join() !== 'maven,npm,swift' || Object.values(pub).some((v) => typeof v !== 'boolean')) {
    fail('"published" must be {"swift": <boolean>, "npm": <boolean>, "maven": <boolean>} (exactly those three keys)')
  }
  // "project": where the project lives, for package metadata only (npm repository/homepage/bugs/author, Maven POM url/scm/developer).
  // It does not claim that anything is published ("published" does), but it is the Git URL of the Swift package once "published.swift" is true.
  if (config.project !== undefined && config.project !== null) {
    const p = config.project
    for (const key of ['repository', 'homepage', 'bugs']) {
      if (typeof p[key] !== 'string' || !/^https:\/\/[^\s]+$/.test(p[key])) fail(`"project.${key}" must be an https URL (got ${JSON.stringify(p[key])})`)
    }
    if (!/^https:\/\/[^\s/]+\/[^\s/]+\/[^\s/]+$/.test(p.repository) || p.repository.endsWith('.git')) fail('"project.repository" must look like https://github.com/owner/repo (no .git)')
    if (typeof p.author !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(p.author)) fail(`"project.author" must be a plain name or login (got ${JSON.stringify(p.author)})`)
  }
  if (pub.swift && (config.project === undefined || config.project === null)) fail('"published.swift" is true, so "project.repository" (the Git URL) is required')
  if (!Array.isArray(config.packs) || config.packs.length === 0) fail('"packs" must be a non-empty array')
  for (const id of config.packs) {
    if (typeof id !== 'string' || !PACK_ID.test(id)) fail(`pack id ${JSON.stringify(id)} must be lowercase letters and digits`)
  }
  if (new Set(config.packs).size !== config.packs.length) fail('"packs" contains duplicates')
  for (const key of ['iOS', 'macOS']) {
    if (typeof config.apple?.[key] !== 'string' || !/^\d+(\.\d+)?$/.test(config.apple[key])) fail(`"apple.${key}" must be a version such as "15.0"`)
  }
  if (!Number.isInteger(config.android?.minSdk) || config.android.minSdk < 21) fail('"android.minSdk" must be an integer >= 21')
  return config
}

export function loadConfig() {
  return validateConfig(JSON.parse(fs.readFileSync(path.join(ROOT, 'icons.config.json'), 'utf8')))
}

const STYLE_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/

/** A viewBox origin: {"x": <integer>, "y": <integer>}, exactly those two keys. Absent means 0 0. */
function checkOrigin(value, what, fail) {
  const ok = value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join() === 'x,y' && Number.isInteger(value.x) && Number.isInteger(value.y)
  if (!ok) fail(`${what} must be {"x": <integer>, "y": <integer>} (got ${JSON.stringify(value)})`)
}
const SPDX = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/

/**
 * packs/<id>/pack.json drives naming, licensing and emitters, so its shape is
 * checked once here. A pack with exactly one style is a single-style pack: the
 * style id then stays internal and never appears in a public identifier.
 */
export function validatePackMeta(meta, packId) {
  const fail = (msg) => {
    throw new Error(`[pack] packs/${packId}/pack.json: ${msg}`)
  }
  if (meta.id !== packId) fail(`"id" is ${JSON.stringify(meta.id)}, expected "${packId}"`)
  if (typeof meta.displayName !== 'string' || !meta.displayName) fail('"displayName" is required')
  if (!Array.isArray(meta.styles) || meta.styles.length === 0) fail('"styles" must be a non-empty array')
  for (const style of meta.styles) {
    if (typeof style.id !== 'string' || !STYLE_ID.test(style.id)) fail(`style id ${JSON.stringify(style.id)} must be kebab-case`)
    if (style.kind !== 'fill' && style.kind !== 'stroke') fail(`style "${style.id}": kind must be "fill" or "stroke"`)
    if (typeof style.duotone !== 'boolean') fail(`style "${style.id}": duotone must be a boolean`)
    // A style may draw on its own grid (Heroicons: 24, 20 and 16); the pack-level "viewBox" is the default.
    if (style.viewBox !== undefined && (!Number.isInteger(style.viewBox) || style.viewBox <= 0)) fail(`style "${style.id}": "viewBox" must be a positive integer`)
    // The size a style is shown at (Phosphor: drawn on 256, shown at 24); the pack-level "size" is the default, then the style's viewBox.
    if (style.size !== undefined && (!Number.isInteger(style.size) || style.size <= 0)) fail(`style "${style.id}": "size" must be a positive integer`)
    // The origin of the viewBox when it is not 0 0 (Material Symbols: 0 -960); the pack-level "viewBoxOrigin" is the default.
    if (style.viewBoxOrigin !== undefined) checkOrigin(style.viewBoxOrigin, `style "${style.id}": "viewBoxOrigin"`, fail)
    // A style covers every icon unless it says "partial": then it exists for some icons only, the adapter reports which (IconMeta.styles).
    if (style.coverage !== undefined && style.coverage !== 'partial') fail(`style "${style.id}": "coverage" must be "partial" (a style covers every icon unless it says otherwise; got ${JSON.stringify(style.coverage)})`)
  }
  if (new Set(meta.styles.map((s) => s.id)).size !== meta.styles.length) fail('"styles" lists a style id twice')
  if (!Number.isInteger(meta.viewBox) || meta.viewBox <= 0) fail('"viewBox" must be a positive integer')
  if (meta.viewBoxOrigin !== undefined) checkOrigin(meta.viewBoxOrigin, '"viewBoxOrigin"', fail)
  if (meta.size !== undefined && (!Number.isInteger(meta.size) || meta.size <= 0)) fail('"size" must be a positive integer (the size icons are shown at; default: the viewBox side)')
  if (meta.identifiers !== undefined) {
    try {
      validateIdentifierStems(meta.identifiers)
    } catch (error) {
      fail(error.message.replace(/^\[naming\] /, ''))
    }
  }
  if (typeof meta.defaultStrokeWidth !== 'number' || !(meta.defaultStrokeWidth > 0)) fail('"defaultStrokeWidth" must be a positive number')
  // Optional: why a pack reports no former names (the source has no rename history), printed by `check`.
  if (meta.formerNamesNote !== undefined && (typeof meta.formerNamesNote !== 'string' || !meta.formerNamesNote.trim())) fail('"formerNamesNote" must be a non-empty string')
  if (meta.docExample !== undefined && !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(meta.docExample)) fail('"docExample" must be a multi-word kebab-case icon name of the pack')
  if (meta.styles.some((s) => s.duotone) && typeof meta.secondaryOpacity !== 'number') fail('a pack with duotone styles needs "secondaryOpacity"')
  // "looks": how the pack says a look a request can ask for (a look word: filled, solid, tô đặc, selected). Absent: the pack has no such look (Lucide has no filled form).
  //   { "filled": { "style": "<style id of kind fill>" } }   the filled look is one of the pack's styles (Tabler "filled", Heroicons "solid", Phosphor "fill", Solar "bold")
  //   { "filled": { "twin": true } }                         the filled look is a separate icon: the outline / fill twin of the icon (Bootstrap "heart" / "heart-fill"); the adapter must declare twins
  //   { "filled": { "family": { "<style>": "<filled style>", ... }, "default": "<filled style>" } }
  //                                                          the filled style depends on the family the request named (Material Symbols: outlined -> outlined-fill,
  //                                                          rounded -> rounded-fill, sharp -> sharp-fill); "default" is the answer when no family was named
  if (meta.looks !== undefined) {
    if (meta.looks === null || typeof meta.looks !== 'object' || Array.isArray(meta.looks) || Object.keys(meta.looks).some((k) => k !== 'filled' && k !== 'outline')) fail('"looks" must be an object with the keys "filled" and / or "outline" only')
    if (meta.looks.filled !== undefined) {
      const f = meta.looks.filled
      if (f === null || typeof f !== 'object' || Array.isArray(f)) fail('"looks.filled" must be {"style": "<style id>"}, {"twin": true} or {"family": {...}, "default": "<style id>"}')
      const keys = Object.keys(f)
      const perFamily = keys.length === 2 && keys.slice().sort().join() === 'default,family'
      if (!perFamily && (keys.length !== 1 || (keys[0] !== 'style' && keys[0] !== 'twin'))) fail('"looks.filled" must have exactly one key, "style" or "twin", or exactly the two keys "family" and "default"')
      if (perFamily) {
        const ids = meta.styles.map((s) => s.id)
        const fam = f.family
        if (fam === null || typeof fam !== 'object' || Array.isArray(fam) || Object.keys(fam).length === 0) fail('"looks.filled.family" must be a non-empty object { "<base style>": "<filled style>" }')
        for (const [base, filled] of Object.entries(fam)) {
          const baseStyle = meta.styles.find((s) => s.id === base)
          const filledStyle = meta.styles.find((s) => s.id === filled)
          if (!baseStyle) fail(`"looks.filled.family" key ${JSON.stringify(base)} is not a style of the pack (${ids.join(', ')})`)
          if (!filledStyle) fail(`"looks.filled.family.${base}" ${JSON.stringify(filled)} is not a style of the pack (${ids.join(', ')})`)
          if (filledStyle.kind !== 'fill') fail(`"looks.filled.family.${base}" ${JSON.stringify(filled)} must be a style of kind "fill"`)
          if (base === filled) fail(`"looks.filled.family.${base}" maps the style to itself`)
        }
        const values = Object.values(fam)
        if (new Set(values).size !== values.length) fail('"looks.filled.family" maps two base styles to the same filled style')
        for (const base of Object.keys(fam)) if (values.includes(base)) fail(`"looks.filled.family": ${JSON.stringify(base)} is a base style and also a filled style`)
        if (typeof f.default !== 'string' || !values.includes(f.default)) fail(`"looks.filled.default" ${JSON.stringify(f.default)} must be one of the filled styles of "family" (${values.join(', ')})`)
      }
      if (!perFamily && keys[0] === 'twin' && f.twin !== true) fail('"looks.filled.twin" must be true')
      if (!perFamily && keys[0] === 'style') {
        const style = meta.styles.find((s) => s.id === f.style)
        if (!style) fail(`"looks.filled.style" ${JSON.stringify(f.style)} is not a style of the pack (${meta.styles.map((s) => s.id).join(', ')})`)
        if (style.kind !== 'fill') fail(`"looks.filled.style" ${JSON.stringify(f.style)} must be a style of kind "fill"`)
      }
    }
    // "outline": the pack's unfilled look, which the words "outline" / "outlined" / "viền" ask for ("home outline"); the same three forms, with `family` mapping EVERY style the family has to its unfilled style:
    //   { "outline": { "style": "<style id>" } }   one style (Heroicons / Tabler "outline", Solar "outline", Phosphor "regular", Lucide "regular": its only style)
    //   { "outline": { "twin": true } }            the outline twin of the icon (Bootstrap "heart" for "heart-fill"); the adapter must declare twins
    //   { "outline": { "family": { "<style>": "<unfilled style>", ... }, "default": "<unfilled style>" } }   (Material Symbols: outlined / outlined-fill -> outlined, rounded / rounded-fill -> rounded, sharp / sharp-fill -> sharp)
    const o = meta.looks.outline
    if (o !== undefined) {
      if (o === null || typeof o !== 'object' || Array.isArray(o)) fail('"looks.outline" must be {"style": "<style id>"}, {"twin": true} or {"family": {...}, "default": "<style id>"}')
      const ids = meta.styles.map((s) => s.id)
      const okeys = Object.keys(o)
      const operFamily = okeys.length === 2 && okeys.slice().sort().join() === 'default,family'
      if (!operFamily && (okeys.length !== 1 || (okeys[0] !== 'style' && okeys[0] !== 'twin'))) fail('"looks.outline" must have exactly one key, "style" or "twin", or exactly the two keys "family" and "default"')
      if (!operFamily && okeys[0] === 'twin' && o.twin !== true) fail('"looks.outline.twin" must be true')
      if (!operFamily && okeys[0] === 'style' && !ids.includes(o.style)) fail(`"looks.outline.style" ${JSON.stringify(o.style)} is not a style of the pack (${ids.join(', ')})`)
      if (operFamily) {
        const fam = o.family
        if (fam === null || typeof fam !== 'object' || Array.isArray(fam) || Object.keys(fam).length === 0) fail('"looks.outline.family" must be a non-empty object { "<style>": "<unfilled style>" }')
        for (const [from, to] of Object.entries(fam)) {
          if (!ids.includes(from)) fail(`"looks.outline.family" key ${JSON.stringify(from)} is not a style of the pack (${ids.join(', ')})`)
          if (!ids.includes(to)) fail(`"looks.outline.family.${from}" ${JSON.stringify(to)} is not a style of the pack (${ids.join(', ')})`)
          if (fam[to] !== to) fail(`"looks.outline.family": the unfilled style ${JSON.stringify(to)} must map to itself`)
        }
        if (typeof o.default !== 'string' || fam[o.default] !== o.default) fail(`"looks.outline.default" ${JSON.stringify(o.default)} must be an unfilled style of "family"`)
      }
    }
  }

  const l = meta.license
  if (!l || typeof l !== 'object') fail('"license" is required')
  if (l.attribution !== 'required' && l.attribution !== 'none') fail('"license.attribution" must be "required" (credit in the product) or "none"')
  for (const key of ['artwork', 'artworkAuthor', 'artworkUrl', 'upstream']) {
    if (typeof l[key] !== 'string' || !l[key]) fail(`"license.${key}" is required`)
  }
  if (!SPDX.test(l.artwork)) fail(`"license.artwork" ${JSON.stringify(l.artwork)} is not an SPDX id`)
  // The licence text itself is never typed in the generator: pack.json names the file(s) of the pinned source package that carry it,
  // either one file ("textFile") or several ("textFiles", e.g. a LICENSE plus a LICENSE-THIRD-PARTY). Exactly one form.
  if ((l.textFile === undefined) === (l.textFiles === undefined)) fail('"license" needs exactly one of "textFile" (one licence file of the pinned source) or "textFiles" (several)')
  const relative = (f) => typeof f === 'string' && f !== '' && !f.includes('..') && !path.isAbsolute(f)
  if (l.textFile !== undefined && !relative(l.textFile)) fail('"license.textFile" must be a relative path inside the pinned source package')
  if (l.textFiles !== undefined && (!Array.isArray(l.textFiles) || l.textFiles.length < 2 || !l.textFiles.every(relative) || new Set(l.textFiles).size !== l.textFiles.length)) {
    fail('"license.textFiles" must list at least two distinct relative paths inside the pinned source package (use "textFile" for one)')
  }
  // The artwork's author is `artworkAuthor`; a pack whose SVG files come from a third party's repackaging (Material Symbols: Google's artwork,
  // marella's npm package) names that party here: { "author", "url", "licence" (SPDX of the packaging, usually the artwork's) }. Optional.
  if (l.packagedBy !== undefined) {
    const p = l.packagedBy
    if (p === null || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).sort().join() !== 'author,license,url' || typeof p.author !== 'string' || !p.author || typeof p.url !== 'string' || !/^https:\/\//.test(p.url) || !SPDX.test(p.license ?? '')) {
      fail('"license.packagedBy" must be {"author": <name>, "url": <https url>, "license": <SPDX id>}')
    }
  }
  for (const extra of l.additional ?? []) {
    if (!SPDX.test(extra?.spdx ?? '') || typeof extra.scope !== 'string' || typeof extra.copyright !== 'string') {
      fail('every "license.additional" entry needs "spdx", "scope" and "copyright"')
    }
  }
  if (!Array.isArray(l.changes) || l.changes.length === 0 || l.changes.some((line) => typeof line !== 'string')) {
    fail('"license.changes" must be a non-empty array of lines describing how the sources were modified')
  }
  return meta
}

/** The viewBox side (the grid the source SVG is drawn on) of one style: its own "viewBox", else the pack's. */
export const styleViewBox = (meta, styleId) => {
  const style = meta.styles.find((s) => s.id === styleId)
  if (!style) throw new Error(`[pack] ${meta.id}: unknown style "${styleId}"`)
  return style.viewBox ?? meta.viewBox
}

/** The viewBox origin ({x, y}) of one style: its own "viewBoxOrigin", else the pack's, else 0 0 (every pack but Material Symbols). */
export const styleViewBoxOrigin = (meta, styleId) => {
  const style = meta.styles.find((s) => s.id === styleId)
  if (!style) throw new Error(`[pack] ${meta.id}: unknown style "${styleId}"`)
  const o = style.viewBoxOrigin ?? meta.viewBoxOrigin ?? { x: 0, y: 0 }
  return { x: o.x, y: o.y }
}

/**
 * The size, in pt / dp / CSS px, a style is shown at when nobody asks for another: its own "size", else the pack's "size",
 * else its viewBox side (Solar, Lucide, Heroicons: drawn and shown on the same grid). Emitters never read this directly for
 * an icon: they use displaySize(ir) (ir.mjs), which carries the same value.
 */
export const styleDisplaySize = (meta, styleId) => {
  const style = meta.styles.find((s) => s.id === styleId)
  if (!style) throw new Error(`[pack] ${meta.id}: unknown style "${styleId}"`)
  return style.size ?? meta.size ?? style.viewBox ?? meta.viewBox
}

/** Download + extract the pinned npm tarball into .cache, once. Returns the extracted `package/` dir. */
export async function ensureNpmSource(packId, source) {
  const dir = path.join(ROOT, '.cache', 'packs', packId, source.version)
  const marker = path.join(dir, '.ok')
  const pkgDir = path.join(dir, 'package')
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').trim() === source.integrity) return pkgDir

  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const res = await fetch(source.tarball)
  if (!res.ok) throw new Error(`[pack] download failed (${res.status}) for ${source.tarball}`)
  const data = Buffer.from(await res.arrayBuffer())

  const [algo, expected] = source.integrity.split('-', 2)
  const actual = crypto.createHash(algo).update(data).digest('base64')
  if (actual !== expected) {
    throw new Error(`[pack] integrity mismatch for ${source.package}@${source.version}: expected ${expected}, got ${actual}`)
  }
  const tarball = path.join(dir, 'source.tgz')
  fs.writeFileSync(tarball, data)
  execFileSync('tar', ['-xzf', tarball, '-C', dir])
  fs.rmSync(tarball)
  fs.writeFileSync(marker, source.integrity)
  return pkgDir
}

/**
 * @typedef {Object} IconMeta
 * @property {string} name          canonical kebab-case name
 * @property {string} category
 * @property {string[]} tags        icon-specific search tags
 * @property {string[]} categoryTags
 * @property {string[]} categories  every category the icon belongs to; categories[0] === category
 * @property {string[]} [styles]   style ids the icon exists in (adapter-reported; absent = every style of the pack). Only a style declared "coverage": "partial" may be missing here.
 * @property {string[]} aliases     alternative current names
 * @property {string[]} useCases
 * @property {string[]} formerNames names upstream has deprecated in favour of `name`
 */

/**
 * @typedef {Object} Pack
 * @property {string} id
 * @property {string} displayName
 * @property {object} meta                      packs/<id>/pack.json
 * @property {{id:string, kind:'fill'|'stroke', duotone:boolean}[]} styles
 * @property {boolean} singleStyle                true when pack.json lists exactly one style: the style id is internal only
 * @property {(style:string) => number} viewBoxOf   viewBox side of a style (style "viewBox", else pack "viewBox"); equals ir.size of every icon of the style
 * @property {(style:string) => {x:number, y:number}} originOf   viewBox origin of a style (pack.json "viewBoxOrigin"; {x:0, y:0} for every pack but Material Symbols; equals viewBoxOrigin(ir) of every icon of the style)
 * @property {boolean} hasViewBoxOrigin             some style's viewBox does not start at 0 0: an emitter must opt into the need "viewBoxOrigin"
 * @property {(style:string) => {viewBox:number, display:number}} sizeOf   viewBox side and the size the style is shown at (pack.json "size", style "size", else the viewBox side; equals displaySize(ir) of every icon of the style), per style
 * @property {{collection:string, icon:string, label:string}} stems   identifier stems (pack.json "identifiers", defaults filled in)
 * @property {IconMeta[]} icons                 sorted by name
 * @property {string[]} names
 * @property {string[]} categories              sorted
 * @property {(name:string, style:string) => boolean} has   does the icon exist in the style (always true in a full-coverage style)
 * @property {(style:string) => string[]} namesIn   names of the icons that exist in the style (equals `names` for a full-coverage style)
 * @property {(name:string) => string[]} stylesOf   style ids the icon exists in, in pack.json order
 * @property {(style:string) => number} countIn
 * @property {(style:string) => boolean} isPartial   the style is declared "coverage": "partial" in pack.json
 * @property {string[]} partialStyles               ids of the partial styles; empty for a pack whose styles all cover every icon
 * @property {boolean} hasPartialStyle
 * @property {string[]} brandIcons                  names of third-party brand logos (trademarks) as the adapter reports them; empty for packs whose adapter has no isBrand
 * @property {[string, string][]} twinPairs            [outline name, filled name] pairs the adapter reports (Bootstrap: heart / heart-fill); empty for a pack whose adapter has no twinPairs
 * @property {(name:string) => string|null} twinOf      the other half of the pair a name belongs to (heart-fill -> heart, heart -> heart-fill), null when it has no twin
 * @property {(name:string) => string|null} fillTwinOf  the filled twin of an outline name (heart -> heart-fill); null for any other name
 * @property {(name:string) => string|null} outlineTwinOf  the outline twin of a filled name (heart-fill -> heart); null for any other name
 * @property {boolean} shapeOpacity                 an icon of the pack carries a constant opacity on a shape (IR shape.opacity): the adapter has a shapeOpacity rule
 * @property {string} sourceDir
 * @property {(name:string, style:string) => string} readSvg   raw source SVG text
 * @property {(name:string, style:string) => object} ir        parsed + validated IR (cached)
 */

/**
 * @param {string} packId
 * @returns {Promise<Pack>}
 */
export async function loadPack(packId) {
  if (!PACK_ID.test(packId)) throw new Error(`[pack] invalid pack id ${JSON.stringify(packId)}`)
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', packId, 'pack.json'), 'utf8'))
  validatePackMeta(meta, packId)
  if (meta.source.type !== 'npm') throw new Error(`[pack] unsupported source type "${meta.source.type}"`)
  const sourceDir = await ensureNpmSource(packId, meta.source)

  const adapterFile = path.join(ROOT, 'tools', 'packs', `${packId}.mjs`)
  const adapter = await import(pathToFileURL(adapterFile).href)
  /** @type {IconMeta[]} */
  const icons = adapter
    .readIcons(sourceDir, { packDir: path.join(ROOT, 'packs', packId), meta })
    .map((icon) => ({ ...icon, categories: icon.categories ?? [icon.category] }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const names = icons.map((i) => i.name)
  assertNoCollisions(names, { singleStyle: meta.styles.length === 1, pack: packId })
  assertNoCollisions(meta.styles.map((s) => s.id), { flat: true })
  assertNoCrossStyleCollisions({ id: packId, styles: meta.styles, meta }, names)
  const availability = buildAvailability(packId, meta.styles, icons)
  // `styles` is always present on a pack icon from here on (the full list when the adapter did not say).
  for (const icon of icons) icon.styles = availability.stylesOf(icon.name)
  checkSourceFiles(packId, availability, names, meta.styles.map((s) => s.id), (name, style) => fs.existsSync(adapter.svgPath(sourceDir, name, style)))

  /**
   * The clear error for an icon that a style does not have, before any file is touched. An unknown name is left to the file lookup (the
   * source of Lucide and Heroicons ships files for names that are former names of an icon, and tests read them).
   */
  const known = new Set(names)
  // Outline/fill twins: the adapter reports [base, fill] pairs (a name belongs to at most one pair, both halves are current icons).
  const twinPairs = adapter.twinPairs ? adapter.twinPairs(names) : []
  const fillOf = new Map()
  const outlineOf = new Map()
  for (const [base, fill] of twinPairs) {
    if (!known.has(base) || !known.has(fill) || base === fill) throw new Error(`[pack] ${packId}: twin pair ${base} / ${fill} names an icon the pack does not have`)
    if (fillOf.has(base) || outlineOf.has(fill) || fillOf.has(fill) || outlineOf.has(base)) throw new Error(`[pack] ${packId}: ${base} or ${fill} belongs to two twin pairs`)
    fillOf.set(base, fill)
    outlineOf.set(fill, base)
  }
  if (meta.looks?.filled?.twin && twinPairs.length === 0) throw new Error(`[pack] ${packId}: pack.json says the filled look is the twin icon ("looks.filled.twin"), but the adapter declares no twin pair`)
  if (meta.looks?.outline?.twin && twinPairs.length === 0) throw new Error(`[pack] ${packId}: pack.json says the outline look is the twin icon ("looks.outline.twin"), but the adapter declares no twin pair`)
  const assertAvailable = (name, style) => {
    if (!known.has(name) || availability.has(name, style)) return
    throw new Error(`[pack] ${packId}: "${name}" does not exist in style "${style}" (it has: ${availability.stylesOf(name).join(', ')})`)
  }
  const readSvg = (name, style) => {
    assertAvailable(name, style)
    const file = adapter.svgPath(sourceDir, name, style)
    try {
      return fs.readFileSync(file, 'utf8')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      throw new Error(
        `[pack] ${packId}: source file missing for ${style}/${name} (${file}). ` +
          `The cached download looks damaged: delete .cache/packs/${packId} and run again.`,
      )
    }
  }
  const cache = new Map()
  const ir = (name, style) => {
    const key = `${style}/${name}`
    let value = cache.get(key)
    if (!value) {
      assertAvailable(name, style)
      value = parseIcon(readSvg(name, style), {
        pack: packId,
        name,
        style,
        size: styleViewBox(meta, style),
        origin: styleViewBoxOrigin(meta, style),
        display: styleDisplaySize(meta, style),
        defaultStrokeWidth: meta.defaultStrokeWidth,
        isSecondary: adapter.isSecondary ?? (() => false),
        // An adapter may accept an opacity attribute as its secondary layer (Phosphor duotone); the style is bound here so the rule can be exact per style.
        isSecondaryOpacity: adapter.isSecondaryOpacity ? (value) => adapter.isSecondaryOpacity(value, style) : undefined,
        // Tabler: the exact rule for the constant opacity of one shape, and for the invisible bounding box that starts every file.
        shapeOpacity: adapter.shapeOpacity ? (value) => adapter.shapeOpacity(value, style) : undefined,
        isInvisibleShape: adapter.isInvisibleBox,
        // Bootstrap: the exact rewrite of the two elements spelled in a form the IR does not read (see tools/packs/bootstrap.mjs).
        normalizeShape: adapter.normalizeShape ? (shape) => adapter.normalizeShape(shape, name) : undefined,
        rootAttributes: adapter.rootAttributes,
        // Material Symbols: the exact rule for a shape without any paint (see tools/packs/material.mjs).
        implicitFill: adapter.implicitFill,
      })
      cache.set(key, value)
    }
    return value
  }

  return {
    id: packId,
    displayName: meta.displayName,
    meta,
    styles: meta.styles,
    singleStyle: meta.styles.length === 1,
    viewBoxOf: (style) => styleViewBox(meta, style),
    originOf: (style) => styleViewBoxOrigin(meta, style),
    hasViewBoxOrigin: meta.styles.some((s) => {
      const o = styleViewBoxOrigin(meta, s.id)
      return o.x !== 0 || o.y !== 0
    }),
    sizeOf: (style) => ({ viewBox: styleViewBox(meta, style), display: displaySize({ size: styleViewBox(meta, style), display: styleDisplaySize(meta, style) }) }),
    stems: identifierStems({ id: packId, meta }),
    icons,
    names,
    categories: [...new Set(icons.flatMap((i) => i.categories))].sort(),
    has: (name, style) => availability.has(name, style),
    namesIn: (style) => availability.namesIn(style),
    stylesOf: (name) => availability.stylesOf(name),
    countIn: (style) => availability.countIn(style),
    isPartial: (style) => availability.isPartial(style),
    partialStyles: availability.partialStyles,
    hasPartialStyle: availability.partialStyles.length > 0,
    twinPairs,
    twinOf: (name) => fillOf.get(name) ?? outlineOf.get(name) ?? null,
    fillTwinOf: (name) => fillOf.get(name) ?? null,
    outlineTwinOf: (name) => outlineOf.get(name) ?? null,
    brandIcons: adapter.isBrand ? icons.filter(adapter.isBrand).map((i) => i.name) : [],
    shapeOpacity: typeof adapter.shapeOpacity === 'function',
    sourceDir,
    readSvg,
    ir,
  }
}
