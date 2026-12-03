// Guard-rail tests for the foundation: hostile or unexpected input must be
// rejected loudly, never passed through as wrong output.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { assertGeneratedDir, syncDir } from '../lib/fsx.mjs'
import { flattenPath, sameOutline, strokeCoversInterior } from '../lib/geometry.mjs'
import { buildAvailability, checkSourceFiles, displaySize, hasSecondary, parseIcon, shapeToPathData, validateIr } from '../lib/ir.mjs'
import { irToSvg } from '../lib/svg.mjs'
import { execFileSync } from 'node:child_process'
import { assertNoCollisions, assertPacksCompatible, camel, decorativeLabel, digitSafe, fileStems, flat, identifierStems, identifiers, isSingleStyle, packLevelNames, packNames, pascal, snake, startsWithDigit, swiftCase, validateIdentifierStems } from '../lib/naming.mjs'
import { brandLogoPhrase, attributionLine, attributionRequired, licenseFileNames, licenseInfo, licenseText, licenseTexts, noticeText, spdxExpression } from '../lib/notice.mjs'
import { ROOT, loadConfig, loadPack, styleDisplaySize, styleViewBoxOrigin, validateConfig, validatePackMeta } from '../lib/pack.mjs'
import { STYLE_DIRS, geometryBody, resolveDeprecated, resolveV1Renames, rootAttributes, validateAuthoredIcons } from '../packs/heroicons.mjs'
import { geometryFingerprint, resolveAliases } from '../packs/lucide.mjs'
import { CATEGORY_IDS, NO_SECONDARY_DUOTONE, STYLES as PHOSPHOR_STYLES, evaluateCatalog, isSecondaryOpacity, parseCatalog, resolveFormerNames, resolveNames, svgPath as phosphorSvgPath } from '../packs/phosphor.mjs'
import { isSecondary } from '../packs/solar.mjs'
import { lostRows, parseRenames } from '../packs/tabler-release-notes.mjs'
import { CATEGORY_IDS as TABLER_CATEGORY_IDS, NULL_TAG_ICONS, parseIconsJson, resolveFormerNames as resolveTablerFormerNames } from '../packs/tabler.mjs'
import { LEGACY_FILLS, assertRootClass as bsAssertRootClass, twinBase, twinPairs } from '../packs/bootstrap.mjs'
import { RELEASE_NOTE_RENAMES, UNCATEGORIZED, aliasName, buildIconData, categoryId, lostEntries, missingQuotes, parseFrontMatter, resolveFormerNames as resolveBootstrapFormerNames } from '../packs/bootstrap-metadata.mjs'
import { parseXml } from '../lib/xml.mjs'
import * as materialAdapter from '../packs/material.mjs'
import * as materialMeta from '../packs/material-metadata.mjs'
import * as solarAdapter from '../packs/solar.mjs'
import * as lucideAdapter from '../packs/lucide.mjs'
import * as heroiconsAdapter from '../packs/heroicons.mjs'
import * as phosphorAdapter from '../packs/phosphor.mjs'
import * as tablerAdapter from '../packs/tabler.mjs'
import * as bootstrapAdapter from '../packs/bootstrap.mjs'
import { viewBoxAttr, viewBoxOrigin } from '../lib/ir.mjs'
import { assertNoCrossStyleCollisions } from '../lib/naming.mjs'
import { consumerCommand, derivedDataOf, scratchOf } from './helpers/consumer.mjs'
import { liveTempDirs, tempDir, tempDirForProcess, withTempDir } from './helpers/tmp.mjs'
import { literalOptions } from './helpers/render.mjs'

const config = loadConfig()
const OPTS = { pack: 'test', name: 'icon', style: 'linear', size: 24, defaultStrokeWidth: 1.5, isSecondary }
const svg = (body, rootAttrs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-width="1.5"${rootAttrs}>${body}</svg>`
const parse = (body, rootAttrs) => parseIcon(svg(body, rootAttrs), OPTS)
const LUCIDE = { pack: 'lucide', name: 'icon', style: 'regular', size: 24, defaultStrokeWidth: 2, isSecondary: () => false }
const lucideSvg = (body, rootAttrs = '') =>
  `<!-- @license lucide-static v1.84.0 - ISC -->\n<svg\n  class="lucide lucide-icon"\n  xmlns="http://www.w3.org/2000/svg"\n  width="24"\n  height="24"\n  viewBox="0 0 24 24"\n  fill="none"\n  stroke="currentColor"\n  stroke-width="2"\n  stroke-linecap="round"\n  stroke-linejoin="round"${rootAttrs}\n>\n  ${body}\n</svg>\n`
const parseLucide = (body, rootAttrs) => parseIcon(lucideSvg(body, rootAttrs), LUCIDE)
const SECONDARY = 'style="color: var(--solar-secondary-color, currentColor); opacity: var(--solar-secondary-opacity, 0.5)"'

test('xml: rejects what it cannot represent', () => {
  assert.throws(() => parseXml('<svg a="1" a="2"/>'), /duplicate attribute/)
  assert.throws(() => parseXml('<svg a="&foo;"/>'), /unknown entity/)
  assert.throws(() => parseXml('<svg a="x & y"/>'), /bare "&"/)
  assert.throws(() => parseXml('<svg><![CDATA[<path/>]]></svg>'), /CDATA/)
  assert.equal(parseXml('<svg d="M1&#46;5 0&#x20;Z"/>').attrs.d, 'M1.5 0 Z')
  assert.equal(parseXml('<svg constructor="x"/>').attrs.constructor, 'x')
})

test('ir: accepts the constructs it documents', () => {
  const icon = parse(
    `<g fill="currentColor"><path d="M0 0H4V4Z" fill-rule="evenodd"/></g>` +
      `<g ${SECONDARY}><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-linecap="round"/></g>` +
      `<ellipse cx="5" cy="5" rx="2" ry="1" transform="rotate(-30 5 5)" stroke="currentColor"/>`,
  )
  assert.equal(icon.nodes.length, 3)
  assert.deepEqual(icon.nodes[0], { tag: 'path', d: 'M0 0H4V4Z', fill: true, fillRule: 'evenodd', stroke: false, secondary: false })
  assert.equal(icon.nodes[1].tag, 'g')
  assert.equal(icon.nodes[1].children[0].strokeLinecap, 'round')
  assert.deepEqual(icon.nodes[2].rotate, { angle: '-30', cx: '5', cy: '5' })
})

test('ir: rejects unsupported root attributes', () => {
  for (const attr of [' opacity="0.3"', ' transform="scale(2)"', ' stroke-dasharray="2"', ' style="opacity:.2"', ` ${SECONDARY}`]) {
    assert.throws(() => parse('<path d="M0 0H4" stroke="currentColor"/>', attr), /unsupported <svg> attribute/, attr)
  }
})

test('ir: rejects style attributes that are not exactly the secondary marker', () => {
  const bad = [
    'style="opacity: var(--solar-secondary-opacity, .5); fill: red"',
    'style="display:none; --solar-secondary-x:1"',
    'style="color: var(--solar-secondary-color, currentColor); opacity: var(--solar-secondary-opacity, 0.3)"',
    'style="opacity:0.5"',
  ]
  for (const style of bad) {
    assert.throws(() => parse(`<path d="M0 0H4" stroke="currentColor" ${style}/>`), /unsupported style attribute/, style)
  }
})

test('ir: rejects values that are not plain numbers', () => {
  const stroke = 'stroke="currentColor"'
  assert.throws(() => parse(`<circle cx="50%" cy="1" r="1" ${stroke}/>`), /not a plain number/)
  assert.throws(() => parse(`<circle cx="abc" cy="1" r="1" ${stroke}/>`), /not a plain number/)
  assert.throws(() => parse(`<circle cx="1" cy="1" r="-2" ${stroke}/>`), /negative/)
  assert.throws(() => parse(`<path d="M0 0H4" ${stroke} stroke-width="10%"/>`), /not a plain number/)
  assert.throws(() => parse(`<path d="M0 0H4" ${stroke} stroke-width="2px"/>`), /not a plain number/)
  assert.throws(() => parse(`<path d="M0 0H4" ${stroke} stroke-width="0"/>`), /not positive/)
  assert.throws(() => parse(`<path d="M0 0 url(x)" ${stroke}/>`), /unsupported characters/)
  assert.throws(() => parse(`<path d="M0 0&#12;L4 4" ${stroke}/>`), /unsupported characters/)
  assert.throws(() => parse(`<path d="M0 0&#160;L4 4" ${stroke}/>`), /unsupported characters/)
  assert.throws(() => parse(`<ellipse cx="1" cy="1" rx="1" ry="1" transform="rotate(1.2.3 12 12)" ${stroke}/>`), /not a plain number/)
  assert.throws(() => parse(`<ellipse cx="1" cy="1" rx="1" ry="1" transform="scale(2)" ${stroke}/>`), /unsupported transform/)
  assert.throws(() => parse(`<path d="M0 0H4Z" fill="currentColor" clip-rule="banana"/>`), /unsupported clip-rule/)
  assert.throws(() => parse(`<path d="M0 0H4Z" fill="red"/>`), /unsupported fill/)
  assert.throws(() => parse(`<path d="M0 0H4Z"/>`), /neither filled nor stroked/)
})

test('ir: rejects definitions it does not fully understand', () => {
  const stroke = 'stroke="currentColor"'
  const full = '<rect width="24" height="24"/>'
  // Accepted: the full-canvas clip is a no-op and is dropped.
  assert.equal(parse(`<g clip-path="url(#c)"><path d="M0 0H4" ${stroke}/></g><defs><clipPath id="c">${full}</clipPath></defs>`).nodes.length, 1)
  assert.throws(() => parse(`<g clip-path="url(#c)"><path d="M0 0H4" ${stroke}/></g><defs><clipPath id="c" transform="scale(0.5)">${full}</clipPath></defs>`), /unsupported <clipPath> attribute/)
  assert.throws(() => parse(`<g clip-path="url(#c)"><path d="M0 0H4" ${stroke}/></g><defs><clipPath id="c" clipPathUnits="objectBoundingBox">${full}</clipPath></defs>`), /unsupported <clipPath> attribute/)
  assert.throws(() => parse(`<g clip-path="url(#c)"><path d="M0 0H4" ${stroke}/></g><defs><clipPath id="c"><rect width="12" height="24"/></clipPath></defs>`), /non-trivial clip-path/)
  assert.throws(() => parse(`<path d="M0 0H4" ${stroke}/><defs><linearGradient id="g"/></defs>`), /inside <defs>/)
  assert.throws(() => parse(`<path d="M0 0H4" ${stroke}/><defs><clipPath id="c">${full}</clipPath><clipPath id="c">${full}</clipPath></defs>`), /duplicate id/)
  // Masks: only the double-width inside-stroke form.
  const mask = (maskAttrs, pathAttrs, shapeAttrs) =>
    `<mask id="m"${maskAttrs}><path d="M5 5H7V7H5Z"${pathAttrs}/></mask><path d="M5 5H7V7H5Z" ${stroke} ${shapeAttrs} mask="url(#m)"/>`
  // A shape small enough that the inner half of the stroke covers it becomes a plain fill (no clip, no ids).
  assert.deepEqual(parse(mask(' fill="currentColor"', '', 'stroke-width="3"')).nodes[0], { tag: 'path', d: 'M5 5H7V7H5Z', fill: true, stroke: false, secondary: false })
  // A larger shape keeps its hollow centre, so the clip stays.
  const big = `<mask id="m"><path d="M2 2H22V22H2Z"/></mask><path d="M2 2H22V22H2Z" ${stroke} stroke-width="3" mask="url(#m)"/>`
  assert.equal(parse(big).nodes[0].clip, 'M2 2H22V22H2Z')
  assert.equal(parse(big).nodes[0].stroke, true)
  // A mask that is not the shape's own outline is never treated as a fill.
  const other = `<mask id="m"><path d="M5 5H7V7H5Z"/></mask><path d="M4 4H8V8H4Z" ${stroke} stroke-width="3" mask="url(#m)"/>`
  assert.equal(parse(other).nodes[0].clip, 'M5 5H7V7H5Z')
  assert.throws(() => parse(mask(' maskUnits="userSpaceOnUse"', '', 'stroke-width="3"')), /unsupported <mask> attribute/)
  assert.throws(() => parse(mask('', ' fill="black"', 'stroke-width="3"')), /unsupported attribute "fill"/)
  assert.throws(() => parse(mask('', ' transform="translate(12 0)"', 'stroke-width="3"')), /unsupported attribute "transform"/)
  assert.throws(() => parse(mask('', '', 'stroke-width="2"')), /double-width stroke/)
  assert.throws(() => parse(mask('', '', '')), /double-width stroke/)
})

test('ir: rejects unknown elements and nested secondary layers', () => {
  assert.throws(() => parse('<text>hi</text>'), /unsupported element <text>/)
  assert.throws(() => parse('<use href="#a"/>'), /unsupported element <use>/)
  assert.throws(() => parse(`<g ${SECONDARY}><path d="M0 0H4" stroke="currentColor" ${SECONDARY}/></g>`), /nested secondary/)
  assert.throws(() => parse('<path d="M0 0H4" stroke="currentColor" stroke-dasharray="2"/>'), /unsupported <path> attribute/)
})

test('ir: shapeToPathData never emits NaN for validated shapes', () => {
  const icon = parse('<rect x="1" y="2" width="10" height="4" rx="1" stroke="currentColor"/><circle cx="12" cy="12" r="2.5" stroke="currentColor"/>')
  for (const shape of icon.nodes) assert.doesNotMatch(shapeToPathData(shape), /NaN/)
})

test('ir: line, polyline and polygon become exact paths', () => {
  const stroke = 'stroke="currentColor"'
  assert.equal(parse(`<line x1="12" x2="12.01" y1="16" y2="16" ${stroke}/>`).nodes[0].d, 'M12 16L12.01 16')
  assert.equal(parse(`<line x2="5" ${stroke}/>`).nodes[0].d, 'M0 0L5 0', 'missing coordinates default to 0 like SVG')
  assert.equal(parse(`<polyline points="15,9 18,9 18,11" ${stroke}/>`).nodes[0].d, 'M15 9L18 9L18 11')
  assert.equal(parse(`<polyline points="22 12 16 12 14 15" ${stroke}/>`).nodes[0].d, 'M22 12L16 12L14 15')
  assert.equal(parse(`<polygon points="3 11 22 2 13 21 11 13 3 11" ${stroke}/>`).nodes[0].d, 'M3 11L22 2L13 21L11 13L3 11Z')
  assert.equal(parse(`<polygon points="3.29 7 12 12 20.71 7" ${stroke} stroke-linejoin="round"/>`).nodes[0].strokeLinejoin, 'round')
  assert.deepEqual(parse(`<line x1="1" y1="2" x2="3" y2="4" ${stroke}/>`).nodes[0], { tag: 'path', d: 'M1 2L3 4', fill: false, stroke: true, secondary: false })
  // Numbers keep their spelling: no rounding, no reformatting.
  assert.equal(parse(`<line x1="1.50" y1="-0" x2=".25" y2="1e1" ${stroke}/>`).nodes[0].d, 'M1.50 -0L.25 1e1')
  // Strictness stays: anything it cannot represent exactly is rejected.
  assert.throws(() => parse(`<line x1="1%" ${stroke}/>`), /not a plain number/)
  assert.throws(() => parse(`<line x1="1" y1="2" x2="3" y2="4" pathLength="1" ${stroke}/>`), /unsupported <line> attribute/)
  assert.throws(() => parse(`<line x1="1" y1="2" x2="3" y2="4" stroke-dasharray="1" ${stroke}/>`), /unsupported <line> attribute/)
  assert.throws(() => parse(`<polyline ${stroke}/>`), /without points/)
  assert.throws(() => parse(`<polyline points="1 2 3" ${stroke}/>`), /odd number of coordinates/)
  assert.throws(() => parse(`<polyline points="1 2" ${stroke}/>`), /at least two points/)
  assert.throws(() => parse(`<polygon points="1 2 x 4" ${stroke}/>`), /not a plain number/)
  assert.throws(() => parse(`<polygon points="1 2 3 4" ${stroke} d="M0 0"/>`), /unsupported <polygon> attribute "d"/)
})

test('ir: the Lucide file shape is accepted (leading comment, root class, mixed paint)', () => {
  const heart = parseLucide('<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676" />')
  assert.deepEqual(heart.nodes, [{ tag: 'path', d: 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676', fill: false, stroke: true, strokeLinecap: 'round', strokeLinejoin: 'round', secondary: false }])
  // A dot: filled AND stroked, with the root's inherited stroke attributes resolved onto the shape.
  const dot = parseLucide('<circle cx="12" cy="12" r="1" fill="currentColor" />').nodes[0]
  assert.deepEqual(dot, { tag: 'circle', cx: '12', cy: '12', r: '1', fill: true, stroke: true, strokeLinecap: 'round', strokeLinejoin: 'round', secondary: false })
  // Only the default width is implicit; an explicit different width is kept.
  assert.equal(parseLucide('<path d="M0 0H4" stroke-width="1" />').nodes[0].strokeWidth, '1')
  assert.equal(parseLucide('<path d="M0 0H4" stroke-width="2" />').nodes[0].strokeWidth, undefined)
  // Unknown root attributes are still rejected next to the accepted class.
  assert.throws(() => parseLucide('<path d="M0 0H4" />', '\n  data-x="1"'), /unsupported <svg> attribute "data-x"/)
  assert.throws(() => parseLucide('<path d="M0 0H4" />', '\n  opacity="0.5"'), /unsupported <svg> attribute "opacity"/)
  assert.throws(() => parseLucide('<g class="x"><path d="M0 0H4" /></g>'), /unsupported <g> attribute "class"/)
  assert.throws(() => parseLucide('<path d="M0 0H4" class="x" />'), /unsupported <path> attribute "class"/)
  assert.throws(() => parseLucide('<text>x</text>'), /unsupported element <text>/)
})

test('naming: single-style identifiers (Lucide) never mention the style', () => {
  const lucide = { id: 'lucide', styles: [{ id: 'regular' }] }
  const solar = { id: 'solar', styles: [{ id: 'bold' }, { id: 'linear' }] }
  assert.equal(isSingleStyle(lucide), true)
  assert.equal(isSingleStyle(solar), false)
  const ids = identifiers(lucide, 'map-pin', 'regular')
  assert.deepEqual(ids, {
    name: 'map-pin',
    style: null,
    swift: { icon: 'mapPin', enumName: 'LucideIcon', product: 'LucideIcons' },
    android: { drawable: 'lucide_map_pin', composeObject: 'LucideIcons', composeName: 'MapPin' },
    web: { data: 'mapPinIcon', component: 'MapPinIcon', symbol: 'lucide-map-pin' },
  })
  assert.deepEqual(identifiers(lucide, 'map-pin'), ids, 'the style argument is ignored')
  // Solar keeps its shape; a bare id is refused so nobody can bake a style into a single-style pack by accident.
  assert.equal(identifiers(solar, 'cart-large-2', 'bold-duotone').web.component, 'CartLarge2BoldDuotone')
  assert.throws(() => identifiers(solar, 'heart'), /style is required/)
  assert.throws(() => identifiers('lucide', 'heart', 'regular'), /pass the loaded pack/)
  assert.deepEqual(packNames(lucide, { npmScope: '@iconkit', mavenGroup: 'dev.iconkit', swiftPackage: 'IconKit' }), {
    swift: { package: 'IconKit', product: 'LucideIcons', enumName: 'LucideIcon', initLabel: 'lucide', initDecorative: 'decorativeLucide', uiKitFactory: 'lucide' },
    android: {
      drawableModule: 'lucide-drawable', composeModule: 'lucide-compose', drawableNamespace: 'dev.iconkit.lucide',
      composePackage: 'dev.iconkit.lucide.compose', composeObject: 'LucideIcons', drawablePrefix: 'lucide_',
    },
    web: { npmName: '@iconkit/icons-lucide', dir: 'icons-lucide', symbolPrefix: 'lucide-' },
  })
  assert.throws(() => packNames(solar, { npmScope: '@iconkit', mavenGroup: 'dev.iconkit', swiftPackage: 'IconKit' }), /only single-style packs/)
})

test('naming: single-style collisions and reserved words', () => {
  const single = { singleStyle: true, pack: 'lucide' }
  assert.doesNotThrow(() => assertNoCollisions(['map', 'image', 'link', 'text', 'infinity', 'import', 'delete', 'package', 'class', 'default'], single))
  assert.throws(() => assertNoCollisions(['cart-2', 'cart2'], single), /collision/)
  assert.throws(() => assertNoCollisions(['accessibility-label'], single), /built-in Swift member/)
  assert.throws(() => assertNoCollisions(['asset-name'], single), /built-in Swift member/)
  // The "Icon" suffix is what makes bare words safe on the web: heart and heart-icon do not clash with each other.
  assert.doesNotThrow(() => assertNoCollisions(['heart', 'heart-icon'], single))
  // Kotlin: a name that becomes a member of the generated object.
  assert.throws(() => assertNoCollisions(['companion'], single), /Kotlin name "Companion"/)
  // Letter-case twins are legal identifiers but must not share a file stem.
  assert.doesNotThrow(() => assertNoCollisions(['letter-s', 'letters'], single))
  const stems = fileStems(['letter-s', 'letters', 'heart'])
  assert.equal(stems.get('heart'), 'Heart')
  assert.equal(stems.get('letter-s'), 'LetterS_letter_s')
  assert.equal(stems.get('letters'), 'Letters_letters')
  assert.deepEqual(fileStems(['letters', 'heart', 'letter-s']), new Map([['letters', 'Letters_letters'], ['heart', 'Heart'], ['letter-s', 'LetterS_letter_s']]))
  assert.equal(new Set([...stems.values()].map((v) => v.toLowerCase())).size, stems.size)
})

test('naming: catches collisions the platforms would hit', () => {
  assert.throws(() => assertNoCollisions(['cart-2', 'cart2']), /collision/)
  assert.throws(() => assertNoCollisions(['all-cases']), /built-in Swift member/)
  assert.throws(() => assertNoCollisions(['raw-value']), /built-in Swift member/)
  assert.doesNotThrow(() => assertNoCollisions(['a-b', 'ab-c']))
  assert.throws(() => assertNoCollisions(['a-b', 'ab'], { flat: true }), /flat collision/)
  assert.throws(() => assertNoCollisions(['Bad_Name']), /not a canonical kebab-case name/)
})

test('config: values that reach file paths or source code are validated', () => {
  const good = loadConfig()
  assert.doesNotThrow(() => validateConfig({ ...good }))
  const bad = [
    { skillName: '../notes' }, { skillName: '' }, { skillName: 'Has Space' },
    { npmScope: 'iconkit' }, { npmScope: '@../x' },
    { mavenGroup: 'com.Acme' }, { mavenGroup: 'com..acme' }, { mavenGroup: '' },
    { version: 'latest' }, { version: '1.0.0-rc--1' }, { mavenGroup: 'com.new.icons' }, { packs: [] }, { packs: ['../solar'] }, { packs: ['solar', 'solar'] },
    { swiftPackage: 'iconKit' }, { swiftPackage: 'Icon Kit' }, { swiftPackage: '' }, { swiftPackage: undefined }, { swiftPackage: '../X' },
    { android: { minSdk: 'x' } }, { apple: { iOS: '15' } },
    // "published" is the per-channel switch that replaced the single top-level "repository": exactly three booleans.
    { published: undefined }, { published: null }, { published: { swift: true, npm: false } }, { published: { swift: 'yes', npm: false, maven: false } },
    { published: { swift: true, npm: false, maven: false, extra: true } },
    // the old key is refused with a pointer to its replacements, whatever its value
    { repository: null }, { repository: 'https://github.com/acme/icons' },
  ]
  for (const override of bad) {
    assert.throws(() => validateConfig({ ...good, ...override }), /\[config\]/, JSON.stringify(override))
  }
  // Each channel switches on its own; the Git URL (project.repository) is required once published.swift is true.
  for (const published of [{ swift: false, npm: false, maven: false }, { swift: true, npm: false, maven: false }, { swift: true, npm: true, maven: true }, { swift: false, npm: true, maven: false }]) {
    assert.doesNotThrow(() => validateConfig({ ...good, published }), JSON.stringify(published))
  }
  assert.throws(() => validateConfig({ ...good, published: { swift: true, npm: false, maven: false }, project: undefined }), /published\.swift.*project\.repository/)
  assert.doesNotThrow(() => validateConfig({ ...good, published: { swift: false, npm: false, maven: false }, project: undefined }))
  // "project" is package metadata; "published" (not "project") says what is installable.
  const project = { repository: 'https://github.com/acme/icons', homepage: 'https://github.com/acme/icons#readme', bugs: 'https://github.com/acme/icons/issues', author: 'acme' }
  assert.doesNotThrow(() => validateConfig({ ...good, project }))
  for (const bad of [{ ...project, repository: 'git@github.com:a/b.git' }, { ...project, repository: 'https://github.com/acme/icons.git' }, { ...project, bugs: 'x' }, { ...project, author: '' }]) {
    assert.throws(() => validateConfig({ ...good, project: bad }), /\[config\]/, JSON.stringify(bad))
  }
})

test('project metadata: the repository block, the web package.json files and the Material search-metadata credit say what they found', async () => {
  const config = await loadConfig()
  // Swift works from the Git URL once the repository is pushed and tagged; npm and Maven are not published (apple/Sources is committed, the others are not on a registry).
  assert.deepEqual(config.published, { swift: true, npm: false, maven: false })
  assert.equal(config.repository, undefined, 'the top-level "repository" flag is gone')
  // The author is a name ("Zoro4rk", the owner's choice); the GitHub handle only appears in URLs.
  assert.deepEqual(config.project, { repository: 'https://github.com/thuyetngocluong/IconKit', homepage: 'https://github.com/thuyetngocluong/IconKit#readme', bugs: 'https://github.com/thuyetngocluong/IconKit/issues', author: 'Zoro4rk' })
  for (const id of config.packs) {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', `icons-${id}`, 'package.json'), 'utf8'))
    assert.deepEqual(pkg.repository, { type: 'git', url: 'git+https://github.com/thuyetngocluong/IconKit.git', directory: `web/icons-${id}` }, id)
    assert.deepEqual([pkg.homepage, pkg.bugs.url, pkg.author], [config.project.homepage, config.project.bugs, 'Zoro4rk'], id)
  }
  const mat = await loadPack('material')
  const notice = noticeText([mat])
  assert.match(notice, /Search metadata:[\s\S]*https:\/\/fonts\.google\.com\/metadata\/icons\?key=material_symbols[\s\S]*no licence terms stated for the endpoint/)
  assert.doesNotMatch(noticeText([await loadPack('lucide')]), /Search metadata/)
  // The Trademarks list is derived (brandLogoPhrase): a pack that has a "brands" category in its search catalog is listed, and a pack with no brand mark at all is not.
  for (const id of config.packs) {
    const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'skills', 'icon-kit', 'catalog', `${id}.json`), 'utf8'))
    const hasBrandsCategory = JSON.stringify(catalog).includes('"brands"')
    const pack = await loadPack(id)
    const phrase = brandLogoPhrase(pack)
    if (hasBrandsCategory) assert.match(phrase, /^logos in its "brands" category/, `${id} has a brands category, so the Trademarks list names it`)
    assert.equal(phrase !== null, hasBrandsCategory || (catalog.brandGlyphs ?? []).length > 0, `${id}: listed exactly when the skill catalog has brand marks`)
    if (phrase) assert.ok(noticeText([pack]).includes(`\n- ${pack.displayName}: ${phrase}.\n`), `${id} NOTICE lists the pack in the Trademarks section`)
    assert.ok(noticeText([pack]).includes('\nTrademarks\n'), `${id} NOTICE has the Trademarks section`)
  }
})

// The retired Solar sentence; spelled in two parts so that this file itself does not contain the phrase the repository must not contain.
const REMOVED_CLAIM = new RegExp(`Icons added by the ${'upstream project'}`)

test('notice: for every pack, every licence file its pack.json names appears verbatim in the NOTICE (package and repository), and no licence text is typed in the generator', async () => {
  const packs = []
  for (const id of config.packs) packs.push(await loadPack(id))
  const indented = (text) => text.split('\n').map((l) => (l ? `  ${l}` : '')).join('\n')
  const repoNotice = noticeText(packs, { subject: 'repository' })
  for (const pack of packs) {
    const files = licenseFileNames(pack)
    assert.ok(files.length >= 1, `${pack.id} names a licence file`)
    for (const { file, text } of licenseTexts(pack)) {
      // Exact text: only the blank lines around the file are dropped, so the first line keeps its own indentation (before: .trim(), which removed the centring of the Apache-2.0 title).
      const onDisk = fs.readFileSync(path.join(pack.sourceDir, file), 'utf8').replace(/\r\n/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd()
      assert.equal(text, onDisk, `${pack.id}/${file}: read from the pinned source`)
      for (const notice of [noticeText([pack]), repoNotice]) {
        assert.ok(notice.includes(`(${file}), verbatim:\n\n${indented(text)}`), `${pack.id}: ${file} is in the NOTICE verbatim, under a line that names it`)
      }
    }
  }
  // Solar is the pack with two files, in pack.json order.
  assert.deepEqual(licenseFileNames(packs.find((p) => p.id === 'solar')), ['LICENSE', 'LICENSE-THIRD-PARTY'])
  assert.equal(packs.filter((p) => p.meta.license.textFiles).length, 1)
  // The phrase the old Solar section used for the retyped MIT text is gone from every artifact the generator writes.
  assert.doesNotMatch(repoNotice, REMOVED_CLAIM)
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'tools', 'lib', 'notice.mjs'), 'utf8'), /Permission is hereby granted|upstreamLicense|upstreamCopyright/, 'no licence text and no retyped-licence fields in the generator')
  for (const pack of packs) assert.equal(pack.meta.license.upstreamLicense, undefined, pack.id)
  for (const dir of ['', 'skills/icon-kit/', ...packs.map((p) => `web/icons-${p.id}/`)]) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, `${dir}NOTICE`), 'utf8'), REMOVED_CLAIM, `${dir}NOTICE`)
  }
})

test('notice: Trademarks lists every brand glyph named for Solar and Material (they exist in the catalogs); the Material metadata copy is mentioned in the repository NOTICE only', async () => {
  // The Trademarks list names glyphs by icon name, with the rule the skill uses: every glyph of the skill catalog is named, and every name is an icon of the pack.
  for (const id of config.packs) {
    const pack = await loadPack(id)
    const text = brandLogoPhrase(pack) ?? ''
    const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'skills', 'icon-kit', 'catalog', `${id}.json`), 'utf8'))
    const listedNames = (text.match(/\(([a-z0-9-]+(?:, [a-z0-9-]+)*)\)$/)?.[1] ?? '').split(', ').filter(Boolean)
    for (const name of listedNames) assert.ok(pack.names.includes(name), `${id}: the Trademarks list names ${name}, which is not an icon`)
    for (const glyph of catalog.brandGlyphs ?? []) assert.ok(listedNames.includes(glyph), `${id}: the skill's brand glyph ${glyph} is in the Trademarks list`)
  }
  // Solar's second glyph (file-figma, tag "figma-logo") and Material's Chromecast products are listed.
  assert.equal(brandLogoPhrase(await loadPack('solar')), 'brand and product glyphs (figma, file-figma)')
  assert.match(brandLogoPhrase(await loadPack('material')), /chromecast-2, chromecast-device/)
  // tapas (food) and mimo (an antenna technology) are not brand marks: an earlier hand-kept list named them.
  assert.doesNotMatch(brandLogoPhrase(await loadPack('material')), /tapas|mimo/)
  const mat = await loadPack('material')
  const repo = noticeText([mat], { subject: 'repository' })
  assert.match(repo, /This repository keeps a copy of that response in packs\/material\/metadata\.json so that generation is reproducible\.\nThat file is Google's data and is not covered by the repository's MIT licence\./)
  assert.ok(fs.existsSync(path.join(ROOT, 'packs', 'material', 'metadata.json')), 'the file the NOTICE names exists')
  assert.doesNotMatch(noticeText([mat]), /metadata\.json|This repository keeps/, 'a package NOTICE does not mention the repository file')
})

test('pack: invalid pack ids are refused before touching the filesystem', async () => {
  await assert.rejects(() => loadPack('../solar'), /invalid pack id/)
  await assert.rejects(() => loadPack('Solar'), /invalid pack id/)
})

test('fsx: syncDir only touches generator-owned directories', () => {
  for (const dir of ['', 'skills', 'tools', 'tools/lib', 'apple', 'apple/Sources', 'samples/web', 'web/icons-solar', 'packs/solar', 'android/sample/src/main']) {
    assert.throws(() => assertGeneratedDir(path.join(ROOT, dir)), /refusing to sync/, dir)
    assert.throws(() => syncDir(path.join(ROOT, dir), new Map()), /refusing to sync/, dir)
  }
  assert.throws(() => assertGeneratedDir(path.join(ROOT, '..', 'elsewhere')), /not inside the repository/)
  assert.throws(() => assertGeneratedDir(path.join(ROOT, 'skills', '..', 'notes')), /refusing to sync/)
  for (const dir of [
    'skills/icon-kit', 'apple/Sources/SolarIconsCore', 'web/icons-solar/dist',
    'android/solar-drawable-bold/src/main/res/drawable',
    'android/solar-compose-bold/src/main/kotlin/dev/iconkit/solar/compose/bold/generated',
    'android/sample/src/gallery/assets',
  ]) {
    assert.doesNotThrow(() => assertGeneratedDir(path.join(ROOT, dir)), dir)
  }
  assert.throws(() => syncDir(path.join(ROOT, 'skills', 'icon-kit'), new Map([['../escape.txt', 'x']])), /must stay inside/)
})

test('geometry: outline comparisons', () => {
  assert.equal(sameOutline('M5 5H7V7H5Z', 'M7 7H5V5H7Z'), true)
  assert.equal(sameOutline('M5 5H7V7H5Z', 'M5 5H8V7H5Z'), false)
  assert.equal(sameOutline('M5 5H7V7H5', 'M5 5H7V7H5Z'), false) // not closed
  assert.equal(strokeCoversInterior('M5 5H7V7H5Z', 1.5), true)
  assert.equal(strokeCoversInterior('M5 5H7V7H5Z', 0.9), false)
  assert.equal(strokeCoversInterior('M2 2H22V22H2Z', 1.5), false)
  assert.equal(flattenPath('M0 0A1 1 0 0 1 2 2Z'), null) // arcs are not handled: callers must fall back
  assert.equal(flattenPath('M0 0 1 1 2 0z')[0].points.length, 3)
})

test('lucide: aliases resolve to canonical icons, proven by geometry', () => {
  const svg = (inner, cls = 'lucide-x') => `<!-- c -->\n<svg\n  class="${cls}"\n  viewBox="0 0 24 24"\n>\n  ${inner}\n</svg>\n`
  const files = { 'circle-alert': svg('<circle cx="12" cy="12" r="10" />\n  <line x1="12" x2="12" y1="8" y2="12" />'), 'alert-circle': svg('<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/>', 'lucide-alert-circle'), heart: svg('<path d="M1 1" />') }
  const read = (stem) => files[stem]
  const meta = { 'circle-alert': { aliases: ['alert-circle'] }, heart: { aliases: [] } }
  const aliases = resolveAliases(Object.keys(files), ['circle-alert', 'heart'], meta, read)
  assert.deepEqual([...aliases], [['alert-circle', 'circle-alert']])
  assert.equal(geometryFingerprint(files['circle-alert']), geometryFingerprint(files['alert-circle']))

  const failing = (patch, pattern) => {
    const next = { files: { ...files }, canonical: ['circle-alert', 'heart'], meta: { ...meta }, ...patch }
    assert.throws(() => resolveAliases(Object.keys(next.files), next.canonical, next.meta, (stem) => next.files[stem]), pattern)
  }
  // A file nobody claims resolves to nothing.
  failing({ files: { ...files, 'old-name': svg('<path d="M1 1" />') } }, /icons\/old-name\.svg is neither a canonical icon nor a known alias/)
  // Declared alias with other geometry.
  failing({ files: { ...files, 'alert-circle': svg('<circle cx="12" cy="12" r="9"/>') } }, /alias "alert-circle" is declared an alias of "circle-alert" but draws different geometry/)
  // Alias without a file, canonical without a file, metadata for an unknown icon, icon without metadata.
  failing({ meta: { ...meta, heart: { aliases: ['love'] } } }, /alias "love" of "heart" has no file/)
  failing({ canonical: ['circle-alert', 'heart', 'star'], meta: { ...meta, star: { aliases: [] } } }, /canonical icon "star" \(tags\.json\) has no icons\/star\.svg/)
  failing({ meta: { ...meta, ghost: { aliases: [] } } }, /lists "ghost", which is not a canonical icon/)
  failing({ meta: { 'circle-alert': meta['circle-alert'] } }, /no entry for canonical icon "heart"/)
  // An alias that is itself canonical, or claimed twice.
  failing({ meta: { ...meta, heart: { aliases: ['circle-alert'] } } }, /is itself a canonical icon/)
  failing({ meta: { ...meta, heart: { aliases: ['alert-circle'] } } }, /claimed by both/)
})

test('lucide: the real pack has 2151 canonical icons and 314 former names', async () => {
  const pack = await loadPack('lucide')
  assert.equal(pack.names.length, 2151)
  assert.equal(pack.singleStyle, true)
  assert.deepEqual(pack.styles, [{ id: 'regular', kind: 'stroke', duotone: false }])
  const former = new Map(pack.icons.flatMap((i) => i.formerNames.map((old) => [old, i.name])))
  assert.equal(former.size, 314)
  // In 1.84.0 upstream renamed circle-alert to circle-exclamation-point; both old spellings are former names of it.
  assert.equal(former.get('alert-circle'), 'circle-exclamation-point')
  assert.equal(former.get('circle-alert'), 'circle-exclamation-point')
  assert.equal(former.get('circle-exclamation-point'), undefined, 'a current name is not a former name')
  for (const old of former.keys()) assert.ok(!pack.names.includes(old), `${old} is only a former name`)
  assert.equal(pack.readSvg('alert-circle', 'regular').includes('lucide-alert-circle'), true, 'alias files stay readable for the cross-check')
  const heart = pack.icons.find((i) => i.name === 'heart')
  assert.equal(heart.category, heart.categories[0])
  assert.ok(heart.categories.length > 1)
  assert.ok(heart.tags.includes('emotion'))
  for (const extra of heart.categories.slice(1)) assert.ok(heart.tags.includes(extra.replace(/-/g, ' ')), `secondary category ${extra} is searchable through tags`)
  assert.equal(pack.categories.length, 45)
  assert.ok(pack.icons.every((i) => i.categories.length > 0), 'every $extends reference was resolved')
  assert.ok(pack.icons.every((i) => i.categories.every((c) => !c.startsWith('$'))))
})

test('lucide: filled and stroked shapes come out of the IR as both', async () => {
  const pack = await loadPack('lucide')
  const dot = pack.ir('chart-scatter', 'regular').nodes.find((n) => n.fill)
  assert.deepEqual({ tag: dot.tag, fill: dot.fill, stroke: dot.stroke }, { tag: 'circle', fill: true, stroke: true })
})

test('pack.json: the metadata shape is validated', () => {
  const lucide = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'lucide', 'pack.json'), 'utf8'))
  assert.doesNotThrow(() => validatePackMeta(lucide, 'lucide'))
  const bad = [
    [{ id: 'other' }, /"id" is "other"/],
    [{ styles: [] }, /non-empty array/],
    [{ styles: [{ id: 'Regular', kind: 'stroke', duotone: false }] }, /kebab-case/],
    [{ styles: [{ id: 'regular', kind: 'both', duotone: false }] }, /kind must be/],
    [{ styles: [{ id: 'regular', kind: 'stroke', duotone: true }] }, /secondaryOpacity/],
    [{ defaultStrokeWidth: 0 }, /defaultStrokeWidth/],
    [{ license: { ...lucide.license, attribution: 'maybe' } }, /license\.attribution/],
    [{ license: { ...lucide.license, textFile: '../LICENSE' } }, /relative path inside the pinned source/],
    // A pack names its licence file(s) of the pinned source: exactly one of "textFile" / "textFiles"; the generator types no licence text.
    [{ license: { ...lucide.license, textFile: undefined } }, /exactly one of "textFile".*"textFiles"/],
    [{ license: { ...lucide.license, textFiles: ['LICENSE', 'LICENSE-THIRD-PARTY'] } }, /exactly one of "textFile".*"textFiles"/],
    [{ license: { ...lucide.license, textFile: undefined, textFiles: ['LICENSE'] } }, /"license\.textFiles" must list at least two/],
    [{ license: { ...lucide.license, textFile: undefined, textFiles: ['LICENSE', 'LICENSE'] } }, /"license\.textFiles" must list at least two distinct/],
    [{ license: { ...lucide.license, textFile: undefined, textFiles: ['LICENSE', '../x'] } }, /"license\.textFiles"/],
    [{ license: { ...lucide.license, additional: [{ spdx: 'MIT' }] } }, /additional/],
    [{ license: { ...lucide.license, changes: [] } }, /changes/],
  ]
  for (const [patch, pattern] of bad) assert.throws(() => validatePackMeta({ ...lucide, ...patch }, 'lucide'), pattern, JSON.stringify(patch))
})

test('notice: generated from pack metadata', async () => {
  const pack = await loadPack('solar')
  const text = noticeText([pack])
  assert.match(text, /480 Design/)
  assert.match(text, /creativecommons\.org\/licenses\/by\/4\.0/)
  assert.match(text, /Changes made/)
  // The Solar section is the two licence files of @solar-icons/static, verbatim (LICENSE: MIT, Hakim Saoudi; LICENSE-THIRD-PARTY: CC BY 4.0 for the 480 Design artwork).
  assert.match(text, /Copyright \(c\) 2024 Hakim Saoudi/)
  assert.match(text, /Permission is hereby granted/)
  assert.match(text, /\(LICENSE\), verbatim:/)
  assert.match(text, /\(LICENSE-THIRD-PARTY\), verbatim:/)
  assert.match(text, /\*\*Solar Icons Set\*\* By \[480 Design\]/)
  assert.match(text, /a repackaging by Hakim Saoudi \(https:\/\/github\.com\/saoudi-h\/solar-icons\),\n {2}published under the MIT License \(MIT\)\./)
  // The retyped MIT text and the claim that the upstream project added icons under MIT are gone: nothing upstream says so.
  assert.doesNotMatch(text, REMOVED_CLAIM)
  assert.match(text, /Icons: Solar Icon Set by 480 Design, licensed under CC BY 4\.0 \(https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/\)\./)
  assert.equal(spdxExpression([pack]), '(MIT AND CC-BY-4.0)')
})

test('notice: Lucide has no credit duty, carries the verbatim licence text, and the SPDX expression covers both packs', async () => {
  const solar = await loadPack('solar')
  const lucide = await loadPack('lucide')
  assert.equal(attributionRequired(solar), true)
  assert.equal(attributionRequired(lucide), false)
  assert.equal(attributionLine(lucide), 'Icons: Lucide by Lucide Icons and Contributors, licensed under ISC (credit optional).')
  assert.equal(licenseInfo('ISC').name, 'ISC')

  const upstream = fs.readFileSync(path.join(lucide.sourceDir, 'LICENSE'), 'utf8').trim()
  assert.equal(licenseText(lucide), upstream, 'licence text comes from the pinned source')
  assert.throws(() => licenseText(solar), /names 2 licence files/, 'Solar names two licence files: use licenseTexts')
  const text = noticeText([lucide])
  for (const line of upstream.split('\n')) assert.ok(text.includes(line ? `  ${line}` : '\n\n'), `NOTICE keeps the licence line "${line.slice(0, 40)}"`)
  assert.match(text, /Copyright \(c\) 2026 Lucide Icons and Contributors/)
  assert.match(text, /Copyright \(c\) 2013-present Cole Bemis/)
  assert.match(text, /No credit is required in an app/)
  assert.doesNotMatch(text, /480 Design|CC BY/)
  assert.match(text, /^Third-party artwork/)

  assert.equal(spdxExpression([lucide]), '(MIT AND ISC)')
  assert.equal(spdxExpression([solar, lucide]), '(MIT AND CC-BY-4.0 AND ISC)')
  const both = noticeText([solar, lucide])
  assert.ok(both.indexOf('Solar pack') < both.indexOf('Lucide pack'))
  // The NOTICE ends with a Trademarks section for the packs that ship brand logos (Solar ships two glyphs), so the Solar section is compared without it.
  const withoutTrademarks = (text) => text.split('\nTrademarks\n==========\n')[0]
  assert.equal(both.startsWith(withoutTrademarks(noticeText([solar])).trimEnd()), true, 'the Solar section is unchanged by adding a second pack')
  // Trademarks: only for subjects that contain brand logos.
  assert.match(both, /\nTrademarks\n==========\n[\s\S]*- Solar: brand and product glyphs \(figma, file-figma\)\.\n/)
  // The Trademarks section is in EVERY NOTICE (Lucide and Heroicons ship the Bluetooth and USB marks too): the general paragraph always, the per-pack list only when a pack has logos.
  const lucideOnly = noticeText([lucide])
  assert.match(lucideOnly, /\nTrademarks\n==========\n\nSome icons may depict symbols that are trademarks \(for example Bluetooth, USB or cast marks\)/)
  assert.doesNotMatch(lucideOnly, /Some icons are logos of other companies and products|^- Lucide: /m, 'no per-pack list for a pack without logos')
  assert.match(both, /Other icons may depict symbols that are trademarks too \(for example Bluetooth, USB or cast marks\), and the same applies to them\./)
  assert.doesNotMatch(both.split('Trademarks\n==========')[1], /Lucide/)
  assert.match(both, /trademarks of their respective owners[\s\S]*do not grant any trademark rights/)
  assert.match(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'), /^Copyright \(c\) 2026 Zoro4rk and the IconKit contributors$/m)
  assert.match(noticeText([solar], { subject: 'repository' }), /The code in this repository is licensed/)

  // The repository NOTICE is generated from every configured pack.
  const loaded = []
  for (const id of config.packs) loaded.push(await loadPack(id))
  assert.equal(fs.readFileSync(path.join(ROOT, 'NOTICE'), 'utf8'), noticeText(loaded, { subject: 'repository' }))
})

// ---------------------------------------------------------------------------
// Heroicons: the third pack, and the two capabilities it needed
// ---------------------------------------------------------------------------

const packs = []
for (const id of config.packs) packs.push(await loadPack(id))
const CONFIG = { npmScope: '@iconkit', mavenGroup: 'dev.iconkit', swiftPackage: 'IconKit' }
const HERO = { pack: 'heroicons', name: 'icon', style: 'outline', size: 24, defaultStrokeWidth: 1.5, isSecondary: () => false, rootAttributes }
const heroSvg = (body, { viewBox = '0 0 24 24', root = ' aria-hidden="true" data-slot="icon"', paint = 'fill="none" stroke-width="1.5" stroke="currentColor"' } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${paint} viewBox="${viewBox}"${root}>${body}</svg>`
const parseHero = (body, root, opts = {}) => parseIcon(heroSvg(body, { root, viewBox: opts.viewBox }), { ...HERO, ...opts.options })

test('heroicons: the root attributes are accepted exactly as upstream writes them, nothing looser', () => {
  assert.deepEqual(rootAttributes, { 'aria-hidden': 'true', 'data-slot': 'icon' })
  const ok = parseHero('<path stroke-linecap="round" stroke-linejoin="round" d="M0 0H4"/>')
  assert.equal(ok.nodes.length, 1)
  // either of the two may be absent: the rule says which values are allowed, not that they must be there
  assert.doesNotThrow(() => parseHero('<path d="M0 0H4" stroke="currentColor"/>', ' data-slot="icon"'))
  assert.doesNotThrow(() => parseHero('<path d="M0 0H4" stroke="currentColor"/>', ''))
  // a different value of either attribute
  for (const bad of [' data-slot="foo"', ' data-slot=""', ' data-slot="Icon"', ' aria-hidden="false"', ' aria-hidden="True"', ' aria-hidden=""']) {
    assert.throws(() => parseHero('<path d="M0 0H4"/>', bad), /this pack accepts only/, bad)
  }
  // any other unknown root attribute, next to the two accepted ones
  for (const extra of [' data-x="1"', ' aria-label="x"', ' role="img"', ' focusable="false"', ' opacity="0.5"']) {
    assert.throws(() => parseHero('<path d="M0 0H4"/>', ` aria-hidden="true" data-slot="icon"${extra}`), /unsupported <svg> attribute/, extra)
  }
  // the exception belongs to this pack's adapter only: without it the same file is rejected
  assert.throws(() => parseIcon(heroSvg('<path d="M0 0H4"/>'), { ...HERO, rootAttributes: undefined }), /unsupported <svg> attribute "aria-hidden"/)
  assert.throws(() => parse('<path d="M0 0H4" stroke="currentColor"/>', ' data-slot="icon"'), /unsupported <svg> attribute "data-slot"/)
  assert.throws(() => parseLucide('<path d="M0 0H4" />', '\n  aria-hidden="true"'), /unsupported <svg> attribute "aria-hidden"/)
  // the accepted attributes are not carried into the IR or the generated SVG
  assert.doesNotMatch(irToSvg(ok, { defaultStrokeWidth: 1.5 }), /aria-hidden|data-slot/)
})

test('size: every style carries its own viewBox in the IR and the display size is a separate helper', async () => {
  const hero = packs.find((p) => p.id === 'heroicons')
  assert.deepEqual(hero.styles.map((s) => [s.id, hero.viewBoxOf(s.id)]), [['outline', 24], ['solid', 24], ['mini', 20], ['micro', 16]])
  for (const [style, side] of [['outline', 24], ['solid', 24], ['mini', 20], ['micro', 16]]) {
    const icon = hero.ir('heart', style)
    assert.equal(icon.size, side, `${style}: ir.size is the viewBox side`)
    assert.equal(displaySize(icon), side, `${style}: displaySize equals the viewBox side today`)
    assert.deepEqual(hero.sizeOf(style), { viewBox: side, display: side })
    const svg = irToSvg(icon, { defaultStrokeWidth: 1.5 })
    assert.match(svg, new RegExp(`width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"`), `${style}: standalone SVG`)
  }
  // an explicit size changes the display size only, never the viewBox
  assert.match(irToSvg(hero.ir('heart', 'micro'), { defaultStrokeWidth: 1.5, width: 48, height: 48 }), /width="48" height="48" viewBox="0 0 16 16"/)
  assert.throws(() => hero.viewBoxOf('bold'), /unknown style|undefined/)
  // Solar and Lucide keep one size for every style.
  for (const pack of packs.filter((p) => p.id === 'solar' || p.id === 'lucide')) {
    for (const style of pack.styles) {
      assert.equal(pack.viewBoxOf(style.id), 24)
      assert.equal(pack.ir(pack.names[0], style.id).size, 24)
    }
  }
})

test('size: the icon is validated against its own viewBox, including the full-canvas clip check', () => {
  const body = '<path d="M0 0H4"/>'
  // a 20 grid style refuses a file drawn on 24 and the other way round
  assert.throws(() => parseHero(body, undefined, { options: { size: 20 } }), /viewBox is "0 0 24 24", expected "0 0 20 20"/)
  assert.throws(() => parseHero(body, undefined, { viewBox: '0 0 20 20' }), /viewBox is "0 0 20 20", expected "0 0 24 24"/)
  assert.equal(parseHero(body, undefined, { viewBox: '0 0 16 16', options: { size: 16 } }).size, 16)
  // a clip path that covers the canvas is only a no-op on the icon's own canvas
  const clipped = (side) => `<defs><clipPath id="c"><rect width="${side}" height="${side}" fill="#fff"/></clipPath></defs><g clip-path="url(#c)"><path d="M0 0H4"/></g>`
  assert.doesNotThrow(() => parseHero(clipped(20), undefined, { viewBox: '0 0 20 20', options: { size: 20 } }))
  assert.throws(() => parseHero(clipped(24), undefined, { viewBox: '0 0 20 20', options: { size: 20 } }), /non-trivial clip-path/)
  assert.throws(() => parseHero(clipped(20), undefined, { options: { size: 24 } }), /non-trivial clip-path/)
})

test('pack.json: per-style viewBox and identifier stems are validated', () => {
  const hero = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'heroicons', 'pack.json'), 'utf8'))
  assert.doesNotThrow(() => validatePackMeta(hero, 'heroicons'))
  const style = (patch) => ({ styles: hero.styles.map((s, i) => (i === 3 ? { ...s, ...patch } : s)) })
  for (const bad of [0, -16, 16.5, '16', null]) assert.throws(() => validatePackMeta({ ...hero, ...style({ viewBox: bad }) }, 'heroicons'), /style "micro": "viewBox" must be a positive integer/, String(bad))
  assert.throws(() => validatePackMeta({ ...hero, styles: [hero.styles[0], hero.styles[0]] }, 'heroicons'), /lists a style id twice/)
  const stems = (identifiers) => ({ ...hero, identifiers })
  assert.doesNotThrow(() => validatePackMeta({ ...hero, identifiers: undefined }, 'heroicons'))
  assert.doesNotThrow(() => validatePackMeta(stems({ icon: 'Heroicon' }), 'heroicons'))
  const badStems = [
    [{ collection: 'heroicons' }, /"collection" must be a PascalCase identifier/],
    [{ collection: 'Hero-icons' }, /"collection" must be a PascalCase identifier/],
    [{ icon: 'Hero icon' }, /"icon" must be a PascalCase identifier/],
    [{ label: 'Heroicon' }, /"label" must be a lowerCamelCase identifier/],
    [{ label: 'hero-icon' }, /"label" must be a lowerCamelCase identifier/],
    [{ label: 'import' }, /Swift keyword/],
    [{ module: 'X' }, /unknown key "module"/],
    [[], /must be an object/],
    [null, /must be an object/],
  ]
  for (const [block, pattern] of badStems) assert.throws(() => validatePackMeta(stems(block), 'heroicons'), pattern, JSON.stringify(block))
  for (const [block, pattern] of badStems) assert.throws(() => validateIdentifierStems(block), pattern)
})

test('naming: identifier stems default to today\'s names and are overridable per pack', async () => {
  const solar = packs.find((p) => p.id === 'solar')
  const lucide = packs.find((p) => p.id === 'lucide')
  const hero = packs.find((p) => p.id === 'heroicons')
  // defaults (no "identifiers" block): exactly the names Solar and Lucide had before
  assert.deepEqual(identifierStems(solar), { collection: 'SolarIcons', icon: 'SolarIcon', label: 'solar' })
  assert.deepEqual(identifierStems(lucide), { collection: 'LucideIcons', icon: 'LucideIcon', label: 'lucide' })
  assert.deepEqual(identifierStems({ id: 'phosphor' }), { collection: 'PhosphorIcons', icon: 'PhosphorIcon', label: 'phosphor' })
  assert.deepEqual(solar.stems, identifierStems(solar))
  // a partial block fills the rest with defaults
  assert.deepEqual(identifierStems({ id: 'x', identifiers: { icon: 'Ex' } }), { collection: 'XIcons', icon: 'Ex', label: 'x' })
  assert.equal(decorativeLabel('heroicon'), 'decorativeHeroicon')
  assert.equal(decorativeLabel('solar'), 'decorativeSolar')

  assert.deepEqual(identifierStems(hero), { collection: 'Heroicons', icon: 'Heroicon', label: 'heroicon' })
  assert.deepEqual(identifiers(hero, 'arrow-path', 'micro'), {
    name: 'arrow-path',
    style: 'micro',
    swift: { icon: 'arrowPath', style: 'micro', product: 'HeroiconsMicro' },
    android: { drawable: 'heroicons_arrow_path_micro', composeObject: 'Heroicons.Micro', composeName: 'ArrowPath' },
    web: { data: 'arrowPathMicro', component: 'ArrowPathMicro', symbol: 'heroicons-arrow-path-micro' },
  })
  // what stays keyed by the pack id
  const names = packLevelNames(hero, CONFIG)
  assert.equal(names.swift.collection, 'Heroicons')
  assert.equal(names.swift.enumName, 'Heroicon')
  assert.equal(names.swift.styleType, 'HeroiconStyle')
  assert.equal(names.swift.initLabel, 'heroicon')
  assert.equal(names.swift.initDecorative, 'decorativeHeroicon')
  assert.equal(names.swift.uiKitFactory, 'heroicon')
  assert.deepEqual(names.swift.products, { outline: 'HeroiconsOutline', solid: 'HeroiconsSolid', mini: 'HeroiconsMini', micro: 'HeroiconsMicro' })
  assert.equal(names.swift.core, 'HeroiconsCore')
  assert.equal(names.swift.testTarget, 'HeroiconsTests')
  assert.equal(names.android.composeObject, 'Heroicons')
  assert.equal(names.android.composePackage, 'dev.iconkit.heroicons.compose')
  assert.deepEqual(names.android.drawableModules, { outline: 'heroicons-drawable-outline', solid: 'heroicons-drawable-solid', mini: 'heroicons-drawable-mini', micro: 'heroicons-drawable-micro' })
  assert.deepEqual(names.android.composeModules, { outline: 'heroicons-compose-outline', solid: 'heroicons-compose-solid', mini: 'heroicons-compose-mini', micro: 'heroicons-compose-micro' })
  assert.equal(names.android.composeCoreModule, 'heroicons-compose-core')
  assert.equal(names.android.drawablePrefix, 'heroicons_')
  assert.deepEqual(names.web, { npmName: '@iconkit/icons-heroicons', dir: 'icons-heroicons', symbolPrefix: 'heroicons-' })
  // Solar and Lucide: the existing identifiers are unchanged
  assert.equal(identifiers(solar, 'cart-large-2', 'bold-duotone').swift.product, 'SolarIconsBoldDuotone')
  assert.equal(identifiers(solar, 'cart-large-2', 'bold-duotone').android.composeObject, 'SolarIcons.BoldDuotone')
  assert.equal(identifiers(lucide, 'heart').swift.enumName, 'LucideIcon')
  assert.equal(packLevelNames(solar, CONFIG).swift.products['bold-duotone'], 'SolarIconsBoldDuotone')
  assert.equal(packLevelNames(solar, CONFIG).swift.core, 'SolarIconsCore')
  assert.equal(packLevelNames(solar, CONFIG).swift.testTarget, 'SolarIconsTests')
  assert.deepEqual(packLevelNames(lucide, CONFIG).swift.products, { regular: 'LucideIcons' })
  assert.equal(packLevelNames(lucide, CONFIG).android.composeCoreModule, null)
  // single-style packNames takes its names from the stems too
  assert.equal(packNames({ id: 'lucide', styles: [{}], identifiers: { collection: 'Lu', icon: 'L', label: 'lu' } }, CONFIG).swift.initDecorative, 'decorativeLu')
})

test('naming: the stems cannot make two packs share a Swift module, enum, label, Compose object or Gradle module', () => {
  const solar = { id: 'solar', styles: [{ id: 'bold' }, { id: 'linear' }] }
  const hero = { id: 'heroicons', styles: [{ id: 'outline' }, { id: 'solid' }], identifiers: { collection: 'Heroicons', icon: 'Heroicon', label: 'heroicon' } }
  const lucide = { id: 'lucide', styles: [{ id: 'regular' }] }
  assert.doesNotThrow(() => assertPacksCompatible([solar, hero, lucide], CONFIG))
  assert.doesNotThrow(() => assertPacksCompatible([...packs], CONFIG))
  const clash = (patch, pattern) => assert.throws(() => assertPacksCompatible([solar, { ...hero, ...patch }], CONFIG), pattern, JSON.stringify(patch))
  clash({ identifiers: { ...hero.identifiers, collection: 'SolarIcons' } }, /Swift module\/type collision: solar \(collection\) and heroicons \(collection\) both become "SolarIcons"/)
  clash({ identifiers: { ...hero.identifiers, collection: 'SolarIconsBold' } }, /Swift module\/type collision.*"SolarIconsBold"/)
  clash({ identifiers: { ...hero.identifiers, collection: 'SolarIcon' } }, /Swift module\/type collision.*"SolarIcon"/)
  clash({ identifiers: { ...hero.identifiers, icon: 'SolarIcon' } }, /Swift module\/type collision.*"SolarIcon"/)
  clash({ identifiers: { ...hero.identifiers, icon: 'SolarIconStyle' } }, /Swift module\/type collision.*"SolarIconStyle"/)
  clash({ identifiers: { ...hero.identifiers, collection: 'SolarIconsCore' } }, /Swift module\/type collision.*"SolarIconsCore"/)
  clash({ identifiers: { ...hero.identifiers, label: 'solar' } }, /Swift label collision.*"solar"/)
  clash({ identifiers: { ...hero.identifiers, label: 'decorativeSolar' } }, /Swift label collision.*"decorativeSolar"/)
  // within one pack: the enum must not equal the module, a style must not reproduce the core target
  assert.throws(() => assertPacksCompatible([{ ...hero, identifiers: { collection: 'Same', icon: 'Same', label: 'h' } }], CONFIG), /Swift module\/type collision/)
  assert.throws(() => assertPacksCompatible([{ ...hero, styles: [{ id: 'outline' }, { id: 'core' }] }], CONFIG), /Swift module\/type collision.*"HeroiconsCore"/)
  // One collection stem is both the Swift module and the Compose object, so sharing it is caught (as the Swift name, which is checked first)
  assert.throws(
    () => assertPacksCompatible([{ ...solar, identifiers: { collection: 'Shared', icon: 'SolarIcon' } }, { ...lucide, identifiers: { collection: 'Shared', icon: 'LucideIcon' } }], CONFIG),
    /collision: solar \(collection\) and lucide \(collection\) both become "Shared"/,
  )
  // a single-style pack's one module is its collection
  assert.throws(() => assertPacksCompatible([lucide, { ...hero, identifiers: { ...hero.identifiers, collection: 'LucideIcons' } }], CONFIG), /collision/)
  // the pack id is not a stem: two packs cannot share an id-keyed name (Gradle module, npm package) either
  assert.throws(() => assertPacksCompatible([solar, { ...solar, identifiers: { collection: 'Other', icon: 'Another', label: 'other' } }], CONFIG), /Gradle module collision|Kotlin package collision|npm package collision/)
})

test('heroicons: deprecated files resolve through the upstream release notes into former names, proven or refused', () => {
  const svg = (d) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" data-slot="icon"><path d="${d}"/></svg>`
  const files = { 'a-b': svg('M1 1'), 'a-c': svg('M2 2'), arrow: svg('M3 3'), old: svg('M1 1'), 'arrow-small': svg('M9 9') }
  const names = ['a-b', 'a-c', 'arrow', 'old', 'arrow-small']
  const full = { outline: names, solid: names, mini: names, micro: ['a-b', 'a-c', 'arrow'] }
  const read = (style, name) => files[name]
  const upstream = { deprecated: ['old', 'arrow-small'], deprecations: { tag: 'v9.9.9', renamed: { old: 'a-b' }, smallStyles: { outline: 'mini', solid: 'mini', mini: 'micro' } } }
  const ok = resolveDeprecated(full, upstream, read)
  assert.deepEqual(ok.canonical, ['a-b', 'a-c', 'arrow'])
  assert.deepEqual([...ok.formerBy], [['arrow', ['arrow-small']], ['a-b', ['old']]])
  assert.deepEqual([...ok.resolution], [['arrow-small', { to: 'arrow', kind: 'smaller-style' }], ['old', { to: 'a-b', kind: 'renamed' }]])
  const failing = (patch, pattern) => {
    const next = { files: full, upstream, read, ...patch }
    assert.throws(() => resolveDeprecated(next.files, next.upstream, next.read), pattern, JSON.stringify(patch.upstream ?? Object.keys(patch)))
  }
  const withDeprecations = (d) => ({ deprecated: upstream.deprecated, deprecations: { ...upstream.deprecations, ...d } })
  // a deprecated file the release notes say nothing about fails generation
  failing({ upstream: withDeprecations({ renamed: {} }) }, /deprecated icon "old" has no replacement in the upstream release notes/)
  failing({ upstream: { deprecated: ['old', 'arrow-small'] } }, /deprecated icon "arrow-small" has no replacement/)
  failing({ upstream: withDeprecations({ smallStyles: {} }) }, /deprecated icon "arrow-small" has no replacement/)
  // a replacement that is not canonical: a deprecated icon, an unknown name, a *-small icon whose plain name does not exist
  failing({ upstream: withDeprecations({ renamed: { old: 'arrow-small' } }) }, /replacement "arrow-small" of deprecated icon "old" is not a canonical icon/)
  failing({ upstream: withDeprecations({ renamed: { old: 'nope' } }) }, /replacement "nope" of deprecated icon "old" is not a canonical icon/)
  failing({ upstream: { deprecated: ['old', 'a-d-small'], deprecations: upstream.deprecations }, files: { ...full, outline: [...names.filter((n) => n !== 'arrow-small'), 'a-d-small'], solid: [...names.filter((n) => n !== 'arrow-small'), 'a-d-small'], mini: [...names.filter((n) => n !== 'arrow-small'), 'a-d-small'] } }, /replacement "a-d" of deprecated icon "a-d-small" is not a canonical icon/)
  // a "renamed" claim is checked in every style the file exists in; a *-small icon makes no geometry claim
  failing({ read: (style, name) => (name === 'old' && style === 'mini' ? svg('M5 5') : files[name]) }, /"old" is declared renamed to "a-b" but mini draws different geometry/)
  assert.doesNotThrow(() => resolveDeprecated(full, upstream, (style, name) => (name === 'arrow-small' && style === 'mini' ? svg('M5 5') : files[name])))
  // files and metadata must explain each other
  failing({ files: { ...full, outline: [...full.outline, 'stray'] } }, /stray\.svg is missing from some styles and is not in upstream\.deprecated/)
  failing({ upstream: { ...upstream, deprecated: ['old'] } }, /arrow-small\.svg is missing from some styles and is not in upstream\.deprecated/)
  failing({ upstream: { ...upstream, deprecated: ['old', 'arrow-small', 'ghost'] } }, /lists "ghost", which has no file/)
  failing({ upstream: { ...upstream, deprecated: ['old', 'arrow-small', 'old'] } }, /lists a name twice/)
  failing({ upstream: { ...upstream, deprecated: ['old', 'arrow-small', 'a-b'] } }, /"a-b" is deprecated upstream but exists in every style/)
  failing({ upstream: withDeprecations({ renamed: { old: 'a-b', 'a-b': 'a-c' } }) }, /upstream\.deprecations\.renamed has "a-b", which is not deprecated upstream/)
  assert.equal(geometryBody(svg('M1 1')), geometryBody(`<svg viewBox="0 0 24 24">\n  <path   d="M1 1"/>\n</svg>\n`))
})

test('heroicons: the v1 -> v2 rename table becomes former names; collisions and dead targets are skipped with a reason', () => {
  const canonical = ['a-b', 'a-c', 'arrow', 'v-two']
  const resolution = new Map([['old', { to: 'a-b', kind: 'renamed' }], ['arrow-small', { to: 'arrow', kind: 'smaller-style' }]])
  const rows = {
    x: 'a-c', // plain v1 name
    'arrow-sm': 'arrow-small', // target since deprecated (smaller style): resolves through
    login: 'old', // target since renamed: resolves through
    'a-b': 'a-c', // a current v2 icon of a different icon: must not shadow it
    old: 'a-c', // already a deprecated v2 name of another icon
    ghost: 'gone', // the target is neither current nor deprecated
  }
  const { former, skipped } = resolveV1Renames(canonical, resolution, rows)
  assert.deepEqual([...former].map(([to, list]) => [to, list.map((l) => [l.name, l.target, l.via?.kind ?? null])]), [
    ['arrow', [['arrow-sm', 'arrow-small', 'smaller-style']]],
    ['a-b', [['login', 'old', 'renamed']]],
    ['a-c', [['x', 'a-c', null]]],
  ])
  assert.deepEqual(skipped.map((r) => r.name), ['a-b', 'ghost', 'old'])
  assert.match(skipped.find((r) => r.name === 'a-b').reason, /is a current v2 icon/)
  assert.match(skipped.find((r) => r.name === 'ghost').reason, /neither a current icon nor a deprecated one/)
  assert.match(skipped.find((r) => r.name === 'old').reason, /deprecated v2 name of "a-b", not of "a-c"/)
  // a v1 name that is also a deprecated v2 name of the SAME icon is not added twice
  assert.deepEqual(resolveV1Renames(canonical, resolution, { old: 'a-b' }).skipped.map((r) => r.reason), ['"old" is already a former name of "a-b" through upstream.deprecations'])
})

test('heroicons: authored categories and tags must be exactly the canonical icons', () => {
  const good = { 'a-b': { category: 'arrows', tags: ['x'] } }
  assert.doesNotThrow(() => validateAuthoredIcons(['a-b'], good))
  assert.throws(() => validateAuthoredIcons(['a-b', 'a-c'], good), /no entry for canonical icon "a-c"/)
  assert.throws(() => validateAuthoredIcons(['a-b'], { ...good, ghost: good['a-b'] }), /"ghost", which is not a canonical icon/)
  assert.throws(() => validateAuthoredIcons(['a-b'], { 'a-b': { category: 'Arrows', tags: [] } }), /"category" must be a kebab-case id/)
  assert.throws(() => validateAuthoredIcons(['a-b'], { 'a-b': { category: 'arrows', tags: ['', 'x'] } }), /"tags" must be an array of non-empty strings/)
  assert.throws(() => validateAuthoredIcons(['a-b'], { 'a-b': { category: 'arrows' } }), /"tags"/)
})

test('heroicons: the real pack has 316 canonical icons in four styles, 8 deprecated names and 120 v1 names as former names', async () => {
  const pack = packs.find((p) => p.id === 'heroicons')
  assert.equal(pack.names.length, 316)
  assert.equal(pack.singleStyle, false)
  assert.deepEqual(pack.styles.map((s) => s.id), ['outline', 'solid', 'mini', 'micro'])
  assert.deepEqual(Object.keys(STYLE_DIRS), ['outline', 'solid', 'mini', 'micro'])
  assert.deepEqual(pack.styles.map((s) => s.kind), ['stroke', 'fill', 'fill', 'fill'])
  const former = new Map(pack.icons.flatMap((i) => i.formerNames.map((old) => [old, i.name])))
  const vendored = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'heroicons', 'metadata.json'), 'utf8'))
  const deprecated = vendored.upstream.deprecated
  assert.deepEqual(
    deprecated.map((old) => [old, former.get(old)]),
    [
      ['arrow-left-on-rectangle', 'arrow-left-end-on-rectangle'],
      ['arrow-right-on-rectangle', 'arrow-right-start-on-rectangle'],
      ['arrow-small-down', 'arrow-down'],
      ['arrow-small-left', 'arrow-left'],
      ['arrow-small-right', 'arrow-right'],
      ['arrow-small-up', 'arrow-up'],
      ['minus-small', 'minus'],
      ['plus-small', 'plus'],
    ],
  )
  const v1 = vendored.upstream.v1Renames.rows
  assert.equal(Object.keys(v1).length, 120)
  assert.equal(former.size, 128, '8 deprecated + 120 v1 names, none skipped (no collisions in the pinned table)')
  for (const [old, target] of Object.entries(v1)) {
    const now = former.get(old)
    assert.ok(now, `${old} is a former name`)
    // the table's target, or, when upstream deprecated that since, what replaced it
    assert.equal(now, former.get(target) ?? target, `${old} -> ${target}`)
  }
  for (const old of former.keys()) assert.ok(!pack.names.includes(old), `${old} is only a former name`)
  for (const old of deprecated) {
    assert.ok(pack.readSvg(old, 'outline').includes('<svg'), `${old} stays readable for the cross-check`)
    assert.throws(() => pack.readSvg(old, 'micro'), /source file missing/, `${old} has no micro file`)
  }
  for (const old of Object.keys(v1)) assert.throws(() => pack.readSvg(old, 'outline'), /source file missing/, `${old} is no file, so never an identifier`)
  assert.deepEqual(Object.keys(vendored), ['generatedBy', 'upstream', 'authored'])
  assert.deepEqual(Object.keys(vendored.authored), ['comment', 'icons'], 'the authored block holds categories and tags only; replacements come from upstream')
  assert.equal(vendored.upstream.ref, 'v2.2.0')
  assert.match(vendored.upstream.commit, /^[0-9a-f]{40}$/)
  assert.deepEqual(vendored.upstream.deprecations.renamed, { 'arrow-left-on-rectangle': 'arrow-left-end-on-rectangle', 'arrow-right-on-rectangle': 'arrow-right-start-on-rectangle' })
  assert.deepEqual(vendored.upstream.deprecations.smallStyles, { outline: 'mini', solid: 'mini', mini: 'micro' })
  assert.deepEqual(vendored.upstream.deprecations.lines.slice(2), ['All `*-small` icons in the outline and solid sets, use mini set instead', 'All `*-small` icons in the mini set, use micro set instead'])
  assert.equal(vendored.upstream.deprecations.tag, 'v2.1.0')
  assert.equal(vendored.upstream.v1Renames.tag, 'v2.0.0')
  assert.ok(!JSON.stringify(vendored).includes('project-chosen'), 'nothing upstream published is labelled as the project\'s choice')
  // the notes of the small icons come from the vendored text; the plain renames and the v1 renames need none
  assert.match(pack.icons.find((i) => i.name === 'arrow-down').formerNotes['arrow-small-down'], /replaced the \*-small icons by smaller styles: use arrow-down in the mini \(20\) style/)
  assert.equal(pack.icons.find((i) => i.name === 'arrow-left-end-on-rectangle').formerNotes['arrow-left-on-rectangle'], undefined)
  assert.equal(pack.categories.length, 15)
  for (const icon of pack.icons) {
    assert.deepEqual(icon.categories, [icon.category])
    assert.ok(icon.tags.length > 0, `${icon.name} has tags`)
  }
  assert.ok(pack.icons.find((i) => i.name === 'arrow-down').formerNames.includes('arrow-small-down'))
  assert.equal(pack.meta.license.attribution, 'none')
  assert.equal(attributionLine(pack), 'Icons: Heroicons by Tailwind Labs, Inc., licensed under MIT (credit optional).')
  assert.equal(licenseText(pack), fs.readFileSync(path.join(pack.sourceDir, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim())
  assert.match(licenseText(pack), /Copyright \(c\) Tailwind Labs, Inc\./)
  assert.equal(spdxExpression([pack]), 'MIT')
  assert.equal(pack.meta.source.integrity.startsWith('sha512-'), true)
})

test('cli: check reports Heroicons and the cross-pack naming check', () => {
  const cli = path.join(ROOT, 'tools', 'cli.mjs')
  const out = execFileSync(process.execPath, [cli, 'check', '--pack', 'heroicons'], { cwd: ROOT, encoding: 'utf8' })
  assert.match(out, /heroicons: 316 icons x 4 styles = 1264 ok .*viewBox outline 24 \/ solid 24 \/ mini 20 \/ micro 16, 128 former names\)/)
  assert.match(out, new RegExp(`naming: ${config.packs.join(', ')} have no colliding public names`))
})

// ---------------------------------------------------------------------------
// Phosphor: the fourth pack, and the capability it needed (display size separate from the drawing grid)
// ---------------------------------------------------------------------------

const phosphor = packs.find((p) => p.id === 'phosphor')
const phosphorMeta = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'phosphor', 'pack.json'), 'utf8'))

test('size: the display size defaults to the viewBox side, so the existing packs are unchanged', () => {
  // (phosphor and material draw on a larger grid than they are shown at: their own tests check it)
  for (const pack of packs.filter((p) => p.id !== 'phosphor' && p.id !== 'material')) {
    for (const style of pack.styles) {
      const side = pack.viewBoxOf(style.id)
      assert.equal(styleDisplaySize(pack.meta, style.id), side, `${pack.id}/${style.id}`)
      assert.deepEqual(pack.sizeOf(style.id), { viewBox: side, display: side })
      const icon = pack.ir(pack.namesIn(style.id)[0], style.id)
      assert.equal(icon.display, icon.size)
      assert.equal(displaySize(icon), icon.size)
    }
  }
  assert.equal(pack_json_has_no_size('solar') && pack_json_has_no_size('lucide') && pack_json_has_no_size('heroicons'), true, 'the existing pack.json files declare no "size"')
})
function pack_json_has_no_size(id) {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', id, 'pack.json'), 'utf8'))
  return meta.size === undefined && meta.styles.every((s) => s.size === undefined)
}

test('size: pack-level "size" with a per-style override, validated', () => {
  const meta = phosphorMeta()
  assert.doesNotThrow(() => validatePackMeta(meta, 'phosphor'))
  assert.equal(meta.viewBox, 256)
  assert.equal(meta.size, 24)
  for (const bad of [0, -24, 24.5, '24', null]) {
    assert.throws(() => validatePackMeta({ ...meta, size: bad }, 'phosphor'), /"size" must be a positive integer/, String(bad))
    assert.throws(() => validatePackMeta({ ...meta, styles: meta.styles.map((s, i) => (i === 0 ? { ...s, size: bad } : s)) }, 'phosphor'), /style "thin": "size" must be a positive integer/, String(bad))
  }
  // a style may be shown at another size than the pack default; without any size the viewBox side is the default
  const overridden = { ...meta, styles: meta.styles.map((s) => (s.id === 'bold' ? { ...s, size: 20 } : s)) }
  assert.equal(styleDisplaySize(overridden, 'bold'), 20)
  assert.equal(styleDisplaySize(overridden, 'thin'), 24)
  const { size, ...noSize } = meta
  assert.equal(styleDisplaySize(noSize, 'thin'), 256)
  assert.equal(styleDisplaySize({ ...noSize, styles: noSize.styles.map((s) => ({ ...s, viewBox: 128 })) }, 'thin'), 128)
  assert.throws(() => styleDisplaySize(meta, 'nope'), /unknown style/)
})

test('phosphor: six fill styles drawn on 256 and shown at 24, the display size reaches the IR and the standalone SVG', () => {
  assert.deepEqual(phosphor.styles.map((s) => s.id), PHOSPHOR_STYLES)
  assert.ok(phosphor.styles.every((s) => s.kind === 'fill'))
  assert.deepEqual(phosphor.styles.filter((s) => s.duotone).map((s) => s.id), ['duotone'])
  assert.equal(phosphor.meta.secondaryOpacity, 0.2)
  assert.equal(phosphor.singleStyle, false)
  assert.deepEqual(phosphor.stems, { collection: 'PhosphorIcons', icon: 'PhosphorIcon', label: 'phosphor' })
  for (const style of PHOSPHOR_STYLES) {
    assert.deepEqual(phosphor.sizeOf(style), { viewBox: 256, display: 24 })
    assert.equal(phosphor.viewBoxOf(style), 256)
    const icon = phosphor.ir('heart', style)
    assert.equal(icon.size, 256)
    assert.equal(icon.display, 24)
    assert.equal(displaySize(icon), 24)
    const out = irToSvg(icon, literalOptions(phosphor))
    assert.ok(out.includes('width="24" height="24" viewBox="0 0 256 256"'), `${style}: ${out.slice(0, 120)}`)
  }
  // an explicit size changes the outer dimensions only
  assert.match(irToSvg(phosphor.ir('heart', 'bold'), { ...literalOptions(phosphor), width: 96, height: 96 }), /width="96" height="96" viewBox="0 0 256 256"/)
  assert.match(irToSvg(phosphor.ir('heart', 'bold'), { ...literalOptions(phosphor), width: null, height: null }), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 256 256"/)
  // the IR is validated against the 256 grid: a 24 grid file is refused for this pack
  assert.throws(() => parseIcon('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M0 0H4Z"/></svg>', { pack: 'phosphor', name: 'x', style: 'regular', size: 256, display: 24, defaultStrokeWidth: 16, isSecondary: () => false }), /viewBox is "0 0 24 24", expected "0 0 256 256"/)
  assert.throws(() => parseIcon('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor"><path d="M0 0H4Z"/></svg>', { pack: 'phosphor', name: 'x', style: 'regular', size: 256, display: 0, defaultStrokeWidth: 16, isSecondary: () => false }), /display size 0/)
})

test('phosphor: the files follow the per-weight naming and the catalog lists every one of them', () => {
  assert.equal(phosphor.names.length, 1512)
  for (const style of PHOSPHOR_STYLES) {
    const file = phosphorSvgPath(phosphor.sourceDir, 'heart', style)
    assert.ok(file.endsWith(style === 'regular' ? '/assets/regular/heart.svg' : `/assets/${style}/heart-${style}.svg`), file)
    assert.ok(fs.existsSync(file), file)
    assert.equal(fs.readdirSync(path.join(phosphor.sourceDir, 'assets', style)).filter((f) => f.endsWith('.svg')).length, 1512, style)
  }
  assert.throws(() => phosphorSvgPath(phosphor.sourceDir, 'heart', 'bold-duotone'), /unknown style/)
})

test('phosphor: pack.json pins the verified tarball and the licence block follows the model', () => {
  const meta = phosphor.meta
  assert.equal(meta.source.package, '@phosphor-icons/core')
  assert.equal(meta.source.version, '2.1.1')
  assert.match(meta.source.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/)
  assert.equal(meta.license.attribution, 'none')
  assert.equal(meta.license.artwork, 'MIT')
  assert.equal(attributionLine(phosphor), 'Icons: Phosphor by Phosphor Icons, licensed under MIT (credit optional).')
  assert.equal(licenseText(phosphor), fs.readFileSync(path.join(phosphor.sourceDir, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim())
  assert.match(licenseText(phosphor), /Copyright \(c\) 2023 Phosphor Icons/)
  assert.match(spdxExpression(packs), /MIT/)
})

test('phosphor: the catalog is read as data, and anything else is refused', () => {
  const tail = '\nexport {\n  n as icons\n};\n'
  const ok = `const n = [{ name: "heart", categories: ["x"], tags: [] }];${tail}`
  assert.deepEqual(evaluateCatalog(ok), [{ name: 'heart', categories: ['x'], tags: [] }])
  assert.throws(() => evaluateCatalog('const n = [];'), /single export statement/)
  assert.throws(() => evaluateCatalog('const n = [];\nexport {\n  m as other\n};'), /export the icon array/)
  for (const code of ['const n = [require("fs")];', 'const n = [process.exit(1)];', 'const n = [globalThis];', 'const n = [eval("1")];', 'const n = [import("fs")];', 'const n = [new Function("return 1")()];']) {
    assert.throws(() => evaluateCatalog(code + tail), /not the plain data module/, code)
  }
  // words like these inside strings (tags, names) are data
  assert.doesNotThrow(() => evaluateCatalog(`const n = [{ tags: ["import", "process", "Function"] }];${tail}`))
  // an infinite loop is stopped by the timeout instead of hanging the generator
  assert.throws(() => evaluateCatalog(`const n = (() => { for (;;) {} })();${tail}`))
})

test('phosphor: tags lose the *new* and *updated* markers; unknown markers and categories are refused', () => {
  const entry = (patch = {}) => ({ name: 'acorn', categories: ['finances', 'nature'], tags: ['*new*', 'savings', '*updated*', ' nut ', 'savings'], ...patch })
  const [acorn] = parseCatalog([entry()])
  assert.deepEqual(acorn.tags, ['savings', 'nut'])
  assert.deepEqual(acorn.categories, ['finances', 'nature'])
  assert.throws(() => parseCatalog([entry({ tags: ['*beta*'] })]), /unknown tag marker \*beta\*/)
  assert.throws(() => parseCatalog([entry({ tags: [''] })]), /empty tag/)
  assert.throws(() => parseCatalog([entry({ tags: [3] })]), /not a string/)
  assert.throws(() => parseCatalog([entry({ categories: ['pets'] })]), /unknown upstream category "pets"/)
  assert.throws(() => parseCatalog([entry({ categories: [] })]), /non-empty/)
  assert.throws(() => parseCatalog([entry({ categories: ['nature', 'nature'] })]), /listed twice/)
  assert.throws(() => parseCatalog([entry(), entry()]), /listed twice/)
  assert.throws(() => parseCatalog([entry({ name: 'Acorn' })]), /kebab-case/)
  assert.throws(() => parseCatalog([entry({ alias: { name: 'Old_Name' } })]), /alias\.name/)
  // every upstream category of the pinned catalog is mapped, with a kebab-case id
  assert.equal(Object.keys(CATEGORY_IDS).length, 18)
  for (const id of Object.values(CATEGORY_IDS)) assert.match(id, /^[a-z]+(-[a-z]+)*$/)
  // the real pack: markers appear in no tag, the first category is the category, the others are searchable words
  for (const icon of phosphor.icons) {
    assert.ok(icon.tags.every((t) => !t.startsWith('*') && t === t.trim() && t !== ''), icon.name)
    for (const extra of icon.categories.slice(1)) assert.ok(icon.tags.includes(extra.replace(/-/g, ' ')), `${icon.name}: secondary category ${extra} is searchable`)
  }
  const acornReal = phosphor.icons.find((i) => i.name === 'acorn')
  assert.equal(acornReal.category, 'finances')
  assert.deepEqual(acornReal.categories, ['finances', 'nature'])
  assert.ok(acornReal.tags.includes('savings') && acornReal.tags.includes('nature'))
  assert.equal(phosphor.categories.length, 18)
})

test('phosphor: former names come from the catalog aliases (old name -> icon) and the documented release-note renames', () => {
  const names = ['pulse', 'person', 'seal', 'folder']
  const catalog = [{ name: 'pulse', alias: 'activity' }, { name: 'seal', alias: 'circle-wavy' }, { name: 'folder', alias: 'folder-notch' }, { name: 'person', alias: null }]
  const renames = [{ from: 'pedestrian', to: 'person', tag: 'v1.3.1' }, { from: 'activity', to: 'pulse', tag: 'v2.0.0' }, { from: 'circle-wavy', to: 'seal', tag: 'v2.0.0' }]
  const families = [{ from: 'folder-notch', to: 'folder', tag: 'v2.1.0' }]
  assert.deepEqual([...resolveFormerNames(names, catalog, renames, families)], [['pulse', ['activity']], ['seal', ['circle-wavy']], ['folder', ['folder-notch']], ['person', ['pedestrian']]])
  // a catalog alias no release note documents is an alias, not a former name; the same name documented by a rename row is a former name
  {
    const split = resolveNames(['infinity', 'pulse', 'folder', 'folder-open'], [{ name: 'infinity', alias: 'lemniscate' }, { name: 'pulse', alias: 'activity' }, { name: 'folder', alias: 'folder-notch' }, { name: 'folder-open', alias: 'folder-notch-open' }], [{ from: 'activity', to: 'pulse', tag: 'v2.0.0' }], families)
    assert.deepEqual([...split.alias], [['infinity', ['lemniscate']]])
    assert.deepEqual([...split.former], [['pulse', ['activity']], ['folder', ['folder-notch']], ['folder-open', ['folder-notch-open']]])
    // a family only covers names whose counterpart is the one the family says
    assert.deepEqual([...resolveNames(['folder', 'tray'], [{ name: 'tray', alias: 'folder-notch-open' }], [], families).alias], [['tray', ['folder-notch-open']]])
    assert.deepEqual([...resolveNames(['infinity'], [{ name: 'infinity', alias: 'lemniscate' }], [{ from: 'lemniscate', to: 'infinity', tag: 'x' }], families).former], [['infinity', ['lemniscate']]])
  }
  // refused: a former name that is a current icon, a target that is no icon, one old name for two icons, a rename that contradicts the alias
  assert.throws(() => resolveFormerNames(names, catalog, [{ from: 'seal', to: 'pulse', tag: 'x' }]), /"seal" \(release notes x\) is a current icon/)
  assert.throws(() => resolveFormerNames(names, catalog, [{ from: 'gone', to: 'missing', tag: 'x' }]), /"missing", which is not an icon/)
  assert.throws(() => resolveFormerNames(names, catalog, [{ from: 'activity', to: 'seal', tag: 'x' }]), /claimed by both "pulse" and "seal"/)
  assert.throws(() => resolveFormerNames(names, [{ name: 'pulse', alias: 'seal' }, ...catalog.slice(1)], []), /is a current icon/)

  // the real pack: 16 documented catalog aliases + 1 documented rename that has no alias (pedestrian -> person) are former names;
  // the 2 catalog aliases no release note documents (lemniscate, caduceus) are aliases
  const former = new Map(phosphor.icons.flatMap((i) => i.formerNames.map((old) => [old, i.name])))
  assert.equal(former.size, 17)
  assert.equal(former.get('activity'), 'pulse', 'v2.0.0: "Renamed activity to pulse": the alias is the OLD name')
  assert.equal(former.get('circle-wavy-check'), 'seal-check')
  assert.equal(former.get('archive-box'), 'box-arrow-down')
  assert.equal(former.get('folder-notch-open'), 'folder-open')
  assert.ok(!former.has('lemniscate') && !former.has('caduceus'), 'no release note names them: they are not former names')
  const aliasOf = new Map(phosphor.icons.flatMap((i) => i.aliases.map((a) => [a, i.name])))
  assert.deepEqual([...aliasOf].sort(), [['caduceus', 'asclepius'], ['lemniscate', 'infinity']])
  assert.equal(former.get('pedestrian'), 'person')
  for (const old of [...former.keys(), ...aliasOf.keys()]) {
    assert.ok(!phosphor.names.includes(old), `${old} is only a former name or alias`)
    for (const style of PHOSPHOR_STYLES) assert.ok(!fs.existsSync(phosphorSvgPath(phosphor.sourceDir, old, style)), `${old}: upstream ships no file for a former name`)
  }
  for (const icon of phosphor.icons) assert.ok(!icon.formerNames.includes(icon.name))
})

test('phosphor: the vendored release-note renames name their source and agree with the catalog', () => {
  const vendored = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'phosphor', 'metadata.json'), 'utf8'))
  assert.equal(vendored.upstream.catalogVersion, phosphor.meta.source.version)
  assert.match(vendored.upstream.renames.source, /phosphor-icons\/homepage/)
  assert.deepEqual(vendored.upstream.renames.releases.map((r) => r.tag), ['v1.3.1', 'v2.0.0', 'v2.1.0'])
  for (const release of vendored.upstream.renames.releases) assert.match(release.url, /^https:\/\/github\.com\/phosphor-icons\/homepage\/releases\/tag\/v/)
  const lines = vendored.upstream.renames.releases.flatMap((r) => r.lines)
  assert.equal(lines.length, 13)
  assert.equal(vendored.upstream.renames.rows.length, 13)
  // the deprecated family the notes name ("Deprecated `folder-notch-*` icons ...") is recorded with its line and is what makes the folder-notch aliases former names
  assert.deepEqual(vendored.upstream.renames.deprecatedFamilies, [{ from: 'folder-notch', to: 'folder', tag: 'v2.1.0' }])
  assert.deepEqual(vendored.upstream.renames.releases.find((r) => r.tag === 'v2.1.0').deprecatedLines, ['Deprecated `folder-notch-*` icons, which now alias to their `folder-*` counterparts'])
  const byFrom = new Map(vendored.upstream.renames.rows.map((r) => [r.from, r.to]))
  for (const [from, to] of byFrom) {
    assert.ok(phosphor.icons.find((i) => i.name === to)?.formerNames.includes(from), `${from} -> ${to} is a former name`)
    assert.ok(lines.some((l) => l.includes(`\`${from}\``) && l.includes(`\`${to}\``)), `${from} -> ${to} is a recorded release-note line`)
  }
  // the only documented rename the catalog does not carry as an alias
  const aliased = new Set(phosphor.icons.flatMap((i) => i.formerNames))
  assert.deepEqual([...byFrom.keys()].filter((f) => !evaluateCatalog(fs.readFileSync(path.join(phosphor.sourceDir, 'dist', 'index.mjs'), 'utf8')).some((e) => e.alias?.name === f)), ['pedestrian'])
  assert.ok(aliased.has('pedestrian'))
})

test('phosphor: only the duotone weight has a secondary layer, and exactly the two declared icons have none', () => {
  assert.deepEqual(NO_SECONDARY_DUOTONE, ['cell-signal-none', 'wifi-none'])
  const without = []
  let secondary = 0
  for (const name of phosphor.names) {
    for (const style of phosphor.styles) {
      const icon = phosphor.ir(name, style.id)
      if (!style.duotone) {
        assert.equal(hasSecondary(icon), false, `${style.id}/${name}`)
        continue
      }
      if (!hasSecondary(icon)) {
        without.push(name)
        assert.ok(!phosphor.readSvg(name, 'duotone').includes('opacity'), name)
        assert.ok(icon.nodes.every((n) => n.tag !== 'g' && !n.secondary && n.fill && !n.stroke), `${name}: drawn opaque`)
        continue
      }
      // one secondary path per icon, as a top-level shape, with every other shape primary
      const shapes = icon.nodes
      assert.equal(shapes.filter((n) => n.secondary).length, 1, `${name}: one secondary shape`)
      assert.ok(shapes.every((n) => n.tag === 'path' && n.fill && !n.stroke), name)
      secondary += 1
    }
  }
  assert.deepEqual(without, NO_SECONDARY_DUOTONE)
  assert.equal(secondary, 1510)
  assert.equal(phosphor.icons.filter((i) => i.categories.includes('brands')).length, 78)
})

test('phosphor: the adapter refuses a pack whose files or metadata do not match', async () => {
  const adapter = await import('../packs/phosphor.mjs')
  const meta = phosphorMeta()
  const packDir = path.join(ROOT, 'packs', 'phosphor')
  assert.equal(adapter.readIcons(phosphor.sourceDir, { packDir, meta }).length, 1512)
  assert.throws(() => adapter.readIcons(phosphor.sourceDir, { packDir, meta: { ...meta, secondaryOpacity: 0.5 } }), /secondaryOpacity 0.5 differs/)
  assert.throws(() => adapter.readIcons(phosphor.sourceDir, { packDir, meta: { ...meta, styles: meta.styles.slice().reverse() } }), /styles must be/)
  assert.throws(() => adapter.readIcons(phosphor.sourceDir, { packDir, meta: { ...meta, source: { ...meta.source, version: '2.2.0' } } }), /metadata\.json is for catalog 2\.1\.1/)
})

test('tmp: directories made through the test helper are removed when the test ends, and a stray one is refused', async (t) => {
  let dir
  await t.test('uses a temp dir', (sub) => {
    dir = tempDir(sub, 'iconkit-selftest-')
    fs.writeFileSync(path.join(dir, 'x.txt'), 'x')
    assert.ok(fs.existsSync(dir))
    assert.ok(liveTempDirs().includes(dir))
  })
  assert.equal(fs.existsSync(dir), false, 'removed after the subtest')
  assert.equal(liveTempDirs().includes(dir), false)
  // also when the code throws
  let thrown
  await assert.rejects(() => withTempDir('iconkit-selftest-', (d) => { thrown = d; throw new Error('boom') }), /boom/)
  assert.equal(fs.existsSync(thrown), false)
  // a directory the caller named through an environment variable is used and left alone
  const mine = path.join(tempDirForProcess('iconkit-selftest-env-'), 'given')
  process.env.ICONKIT_SELFTEST_DIR = mine
  try {
    await t.test('env dir', (sub) => {
      assert.equal(tempDir(sub, 'iconkit-selftest-', { env: 'ICONKIT_SELFTEST_DIR' }), mine)
    })
    assert.ok(fs.existsSync(mine), 'a caller-chosen directory is never removed')
  } finally {
    delete process.env.ICONKIT_SELFTEST_DIR
  }
  assert.throws(() => tempDir(undefined, 'x-'), /pass the test context/)
  assert.throws(() => tempDir({ after() {} }, '../x'), /plain word/)
})

// Test files that still create temp directories themselves. Each platform owner removes its file from this list when it moves to the
// helper (the check below fails when a listed file is already clean, so the list can only shrink).
const RAW_TEMP_PENDING = []

test('tmp: no test file creates a temp directory (fs.mkdtemp, os.tmpdir) without the helper', () => {
  const dir = path.join(ROOT, 'tools', 'test')
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.mjs'))
  const raw = files.filter((f) => /\bmkdtemp(Sync)?\(|\bos\.tmpdir\(\)|\bfrom 'node:os'/.test(fs.readFileSync(path.join(dir, f), 'utf8')))
  assert.deepEqual(raw.filter((f) => !RAW_TEMP_PENDING.includes(f)), [], 'these tests make temp directories without tools/test/helpers/tmp.mjs')
  assert.deepEqual(RAW_TEMP_PENDING.filter((f) => !raw.includes(f)), [], 'these files are clean now: remove them from RAW_TEMP_PENDING')
  // the consumer check takes its directory from the caller and creates none itself
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'android', 'consumer-check.mjs'), 'utf8'), /mkdtemp|os\.tmpdir/)
})

// The opt-in Swift consumer tests (ICONKIT_SWIFT=1) build a throwaway package. xcodebuild puts its build products in
// ~/Library/Developer/Xcode/DerivedData unless told otherwise: "Consumer-*" and "iconkit-consumer-*" folders piled up there (30 folders, 2.4 GB),
// outside the temp directory the test removes. The helper pins them inside that directory; this check keeps every spawn on the helper.
test('consumer builds: xcodebuild and swift build keep their build products inside the consumer temp directory (no DerivedData leak)', () => {
  const dir = '/tmp/iconkit-consumer-x'
  const xc = consumerCommand(['xcodebuild', '-scheme', 'Consumer', '-destination', 'generic/platform=iOS Simulator', 'build'], dir)
  assert.equal(xc[xc.indexOf('-derivedDataPath') + 1], derivedDataOf(dir))
  assert.ok(derivedDataOf(dir).startsWith(`${dir}${path.sep}`), 'DerivedData is a child of the consumer directory')
  const sw = consumerCommand(['swift', 'build'], dir)
  assert.equal(sw[sw.indexOf('--scratch-path') + 1], scratchOf(dir))
  assert.ok(scratchOf(dir).startsWith(`${dir}${path.sep}`))
  assert.throws(() => consumerCommand(['xcrun', 'build'], dir), /only "swift build" and "xcodebuild"/)
  // static: a test file that names xcodebuild / swift build goes through consumerCommand for every build, and never spawns a raw command
  const testDir = path.join(ROOT, 'tools', 'test')
  let seen = 0
  for (const f of fs.readdirSync(testDir).filter((x) => x.endsWith('.test.mjs') && x !== 'foundation.test.mjs')) { // (this file only spells the patterns)
    const text = fs.readFileSync(path.join(testDir, f), 'utf8')
    const builds = (text.match(/\[\s*'xcodebuild'|\[\s*'swift',\s*'build'/g) ?? []).length
    if (!builds) continue
    seen += builds
    assert.match(text, /import \{ consumerCommand \} from '\.\/helpers\/consumer\.mjs'/, `${f} builds a consumer package without helpers/consumer.mjs`)
    assert.ok((text.match(/consumerCommand\(/g) ?? []).length >= (text.match(/spawnSync\(cmd\[0\]/g) ?? []).length && (text.match(/spawnSync\(cmd\[0\]/g) ?? []).length > 0, `${f}: every build spawns the command that consumerCommand returned`)
    assert.doesNotMatch(text, /(?:spawnSync|execFileSync|spawn)\(\s*(?:command\[0\]|'xcodebuild'|'swift')/, `${f} spawns a build command that bypasses consumerCommand`)
  }
  assert.ok(seen >= 8, `the four Swift consumer tests (mac + iOS build each) are found (${seen})`)
})

test('cli: check reports Phosphor (styles, sizes, secondary shapes, former names) and gen skips it for emitters that do not support it yet', () => {
  const cli = path.join(ROOT, 'tools', 'cli.mjs')
  const out = execFileSync(process.execPath, [cli, 'check', '--pack', 'phosphor'], { cwd: ROOT, encoding: 'utf8' })
  assert.match(out, /phosphor: 1512 icons x 6 styles = 9072 ok \(10592 shapes, 1510 secondary, 0 clipped, 0 rotated, 18 categories, 17 former names\)/)
  assert.match(out, /sizes: thin drawn on 256, shown at 24; light .*; duotone drawn on 256, shown at 24/)
  assert.match(out, /duotone: 1510 icons with a secondary layer \(1510 secondary shapes, opacity 0\.2\), 2 without \(cell-signal-none, wifi-none: drawn opaque\)/)
})

// ---------------------------------------------------------------------------
// Tabler: the fifth pack, and the capability it needed (a style that covers only part of the icons)
// ---------------------------------------------------------------------------

const tabler = packs.find((p) => p.id === 'tabler')
const tablerMeta = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'tabler', 'pack.json'), 'utf8'))
const tablerVendored = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'tabler', 'metadata.json'), 'utf8')).upstream
const TWO_STYLES = [{ id: 'outline' }, { id: 'filled', coverage: 'partial' }]
const icons3 = (...styles) => ['a', 'b', 'c'].map((name, i) => ({ name, ...(styles[i] ? { styles: styles[i] } : {}) }))

test('coverage: pack.json declares a partial style with "coverage": "partial", and nothing else is a declaration', () => {
  const meta = tablerMeta()
  assert.doesNotThrow(() => validatePackMeta(meta, 'tabler'))
  assert.deepEqual(meta.styles.map((s) => [s.id, s.kind, s.coverage]), [['outline', 'stroke', undefined], ['filled', 'fill', 'partial']])
  for (const bad of ['full', 'Partial', 'all', true, false, null, 1, '']) {
    assert.throws(() => validatePackMeta({ ...meta, styles: meta.styles.map((s, i) => (i === 1 ? { ...s, coverage: bad } : s)) }, 'tabler'), /style "filled": "coverage" must be "partial"/, String(bad))
  }
  // the four first packs declare nothing: full coverage is the default
  for (const id of ['solar', 'lucide', 'heroicons', 'phosphor']) {
    assert.ok(JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', id, 'pack.json'), 'utf8')).styles.every((s) => s.coverage === undefined), id)
  }
})

test('coverage: availability is built from the declaration and the adapter data, and the two must agree', () => {
  // no per-icon data: every icon has every style (the four first packs)
  const full = buildAvailability('x', [{ id: 'one' }, { id: 'two' }], icons3())
  assert.deepEqual(full.namesIn('two'), ['a', 'b', 'c'])
  assert.deepEqual(full.stylesOf('b'), ['one', 'two'])
  assert.equal(full.isPartial('one'), false)
  assert.deepEqual(full.partialStyles, [])
  // a declared partial style: exactly the icons that list it
  const part = buildAvailability('x', TWO_STYLES, icons3(['outline', 'filled'], ['outline'], ['filled', 'outline']))
  assert.deepEqual(part.namesIn('filled'), ['a', 'c'])
  assert.deepEqual(part.namesIn('outline'), ['a', 'b', 'c'])
  assert.deepEqual(part.stylesOf('c'), ['outline', 'filled'], 'in the pack\'s style order, whatever the adapter listed first')
  assert.equal(part.countIn('filled'), 2)
  assert.equal(part.has('b', 'filled'), false)
  assert.equal(part.has('a', 'filled'), true)
  assert.equal(part.has('zzz', 'filled'), false)
  assert.equal(part.isPartial('filled'), true)
  assert.deepEqual(part.partialStyles, ['filled'])
  // a partial style that covers everything: refused
  assert.throws(() => buildAvailability('x', TWO_STYLES, icons3()), /\[coverage\] x: style "filled" is declared "coverage": "partial" but every one of the 3 icons has it; remove the declaration/)
  assert.throws(() => buildAvailability('x', TWO_STYLES, icons3(['outline', 'filled'], ['outline', 'filled'], ['filled', 'outline'])), /declared "coverage": "partial" but every one of the 3 icons has it/)
  // a partial style that nobody has
  assert.throws(() => buildAvailability('x', TWO_STYLES, icons3(['outline'], ['outline'], ['outline'])), /style "filled" is declared "coverage": "partial" but no icon has it/)
  // a style that is not declared partial and misses icons: names the icons and says what to do
  assert.throws(
    () => buildAvailability('x', [{ id: 'outline' }, { id: 'filled' }], icons3(['outline', 'filled'], ['outline'], ['outline'])),
    /\[coverage\] x: style "filled" is not declared partial but 2 of 3 icons have no file in it \(b, c\); declare "coverage": "partial" for the style in packs\/x\/pack\.json, or fix the source/,
  )
  assert.throws(() => buildAvailability('x', [{ id: 'outline' }, { id: 'filled' }], icons3(['filled'], ['outline', 'filled'], ['outline', 'filled'])), /style "outline" is not declared partial but 1 of 3 icons have no file in it \(a\)/)
  // malformed per-icon data
  assert.throws(() => buildAvailability('x', TWO_STYLES, icons3(['outline', 'bold'])), /icon "a" lists the unknown style "bold"/)
  assert.throws(() => buildAvailability('x', TWO_STYLES, icons3(['outline', 'outline'])), /icon "a" lists a style twice/)
  assert.throws(() => buildAvailability('x', TWO_STYLES, icons3([])), /icon "a" lists no style/)
  assert.throws(() => buildAvailability('x', TWO_STYLES, icons3('outline')), /icon "a" lists no style|lists the unknown style/)
  assert.throws(() => part.has('a', 'bold'), /unknown style "bold"/)
  assert.throws(() => part.namesIn('bold'), /unknown style "bold"/)
  assert.throws(() => part.stylesOf('zzz'), /unknown icon "zzz"/)
  // the listing is a copy: callers cannot change the availability
  part.namesIn('filled').push('z')
  part.stylesOf('a').push('z')
  assert.deepEqual(part.namesIn('filled'), ['a', 'c'])
  assert.deepEqual(part.stylesOf('a'), ['outline', 'filled'])
})

test('coverage: the availability is checked against the source files in both directions', () => {
  const avail = buildAvailability('x', TWO_STYLES, icons3(['outline', 'filled'], ['outline'], ['outline', 'filled']))
  const names = ['a', 'b', 'c']
  const files = (list) => (name, style) => list.includes(`${style}/${name}`)
  const all = ['outline/a', 'outline/b', 'outline/c', 'filled/a', 'filled/c']
  assert.doesNotThrow(() => checkSourceFiles('x', avail, names, ['outline', 'filled'], files(all)))
  // a full style with a missing file
  assert.throws(
    () => checkSourceFiles('x', avail, names, ['outline', 'filled'], files(all.filter((f) => f !== 'outline/b'))),
    /\[coverage\] x: style "outline" is not declared partial and 1 icons that have it have no source file \(b\); declare "coverage": "partial" for the style in pack\.json, or fix the source/,
  )
  // a partial style whose adapter lists an icon the source does not have
  assert.throws(() => checkSourceFiles('x', avail, names, ['outline', 'filled'], files(all.filter((f) => f !== 'filled/c'))), /style "filled" is declared partial and 1 icons that have it have no source file \(c\); the adapter lists the style for icons the source does not have/)
  // a partial style that has a file the adapter does not list (the adapter would be hiding an icon)
  assert.throws(() => checkSourceFiles('x', avail, names, ['outline', 'filled'], files([...all, 'filled/b'])), /style "filled" has source files for 1 icons the adapter does not list it for \(b\); the adapter would hide icons/)
})

test('coverage: the loaded packs expose availability; the four first packs have full coverage everywhere', () => {
  for (const pack of packs.filter((p) => p.id !== 'tabler')) {
    assert.deepEqual(pack.partialStyles, [], pack.id)
    assert.equal(pack.hasPartialStyle, false, pack.id)
    for (const style of pack.styles) {
      assert.equal(pack.isPartial(style.id), false, `${pack.id}/${style.id}`)
      assert.equal(pack.countIn(style.id), pack.names.length, `${pack.id}/${style.id}`)
      assert.deepEqual(pack.namesIn(style.id), pack.names, `${pack.id}/${style.id}`)
    }
    assert.deepEqual(pack.stylesOf(pack.names[0]), pack.styles.map((s) => s.id), pack.id)
    assert.equal(pack.has(pack.names[0], pack.styles[0].id), true, pack.id)
    // bootstrap has brand logos and one constant opacity (opencollective): its tests check them
    if (pack.id !== 'bootstrap') {
      assert.deepEqual(pack.brandIcons, [], pack.id)
      assert.equal(pack.shapeOpacity, false, pack.id)
    }
    assert.ok(pack.icons.every((i) => i.styles.length === pack.styles.length), pack.id)
  }
  assert.ok(tabler, 'tabler is a configured pack')
  assert.deepEqual(tabler.partialStyles, ['filled'])
  assert.equal(tabler.hasPartialStyle, true)
  assert.deepEqual([tabler.countIn('outline'), tabler.countIn('filled'), tabler.names.length], [5525, 1056, 5525])
  assert.deepEqual(tabler.isPartial('outline'), false)
  assert.deepEqual(tabler.stylesOf('heart'), ['outline', 'filled'])
  assert.deepEqual(tabler.stylesOf('a-b'), ['outline'])
  assert.equal(tabler.shapeOpacity, true)
  // an icon of the pack that is not in a style is listed by neither namesIn nor has
  const missing = tabler.names.filter((n) => !tabler.has(n, 'filled'))
  assert.equal(missing.length, 5525 - 1056)
  assert.ok(missing.every((n) => !tabler.namesIn('filled').includes(n)))
})

test('tabler: pack.json pins the verified tarball; styles, grid and licence follow the model', () => {
  const meta = tablerMeta()
  assert.equal(meta.source.package, '@tabler/icons')
  assert.equal(meta.source.version, '3.54.0')
  assert.equal(meta.source.tarball, 'https://registry.npmjs.org/@tabler/icons/-/icons-3.54.0.tgz')
  assert.equal(meta.source.integrity, 'sha512-Qak+rt5Q89k2fa5yQOE8IulUDoUJneuzEHMJ3NOQf5mvSnmlCY5xARiCi60ba4Doxqv+KbYOhzWtCauehEitBA==')
  assert.equal(meta.metadataSource.ref, 'v3.54.0')
  assert.equal(meta.viewBox, 24)
  assert.equal(meta.size, undefined)
  assert.equal(meta.defaultStrokeWidth, 2)
  assert.equal(meta.secondaryOpacity, undefined, 'no duotone: the constant opacity of one shape is not a secondary layer')
  assert.equal(meta.identifiers, undefined, 'default identifier stems')
  assert.deepEqual(tabler.stems, { collection: 'TablerIcons', icon: 'TablerIcon', label: 'tabler' })
  assert.deepEqual(tabler.styles.map((s) => s.id), ['outline', 'filled'])
  assert.deepEqual(tabler.sizeOf('filled'), { viewBox: 24, display: 24 })
  assert.equal(meta.license.artwork, 'MIT')
  assert.equal(meta.license.attribution, 'none')
  assert.equal(meta.license.textFile, 'LICENSE')
  assert.match(licenseText(tabler), /Copyright \(c\) 2020-2026 Paweł Kuna/)
  assert.match(noticeText([tabler], { subject: 'repository' }), /Tabler/)
  assert.doesNotThrow(() => validatePackMeta(meta, 'tabler'))
})

test('tabler: icons.json is read as data; anything the adapter does not know is refused', () => {
  const entry = (extra = {}) => ({ name: 'heart', category: 'Health', tags: ['love', 3, 'x'], styles: { outline: { version: '1', unicode: 'a' } }, ...extra })
  const parse = (raw) => parseIconsJson(raw)
  assert.deepEqual(parse({ heart: entry() }), [{ name: 'heart', category: 'health', tags: ['love', '3', 'x'], styles: ['outline'] }])
  assert.deepEqual(parse({ heart: entry({ styles: { filled: {}, outline: {} } }) })[0].styles, ['outline', 'filled'], 'in the pack\'s style order')
  assert.deepEqual(parse({ 'number-0': { ...entry({ name: 'number-0' }), tags: ['zero', null, 'nil'] } })[0].tags, ['zero', 'null', 'nil'], 'the declared YAML null of two icons is the word "null"')
  assert.deepEqual(NULL_TAG_ICONS, ['number-0', 'number-0-small'])
  assert.deepEqual(parse({ heart: entry({ tags: ['a', ' a ', 'b'] }) })[0].tags, ['a', 'b'], 'tags are trimmed and not repeated')
  assert.throws(() => parse({ heart: entry({ tags: ['a', null] }) }), /tag null is not a string/)
  assert.throws(() => parse({ heart: entry({ tags: ['a', ' '] }) }), /empty tag/)
  assert.throws(() => parse({ heart: entry({ tags: ['a', 1.5] }) }), /tag 1\.5 is not a string/)
  assert.throws(() => parse({ heart: entry({ tags: ['a', { x: 1 }] }) }), /is not a string/)
  assert.throws(() => parse({ heart: entry({ tags: 'a' }) }), /"tags" must be an array/)
  assert.throws(() => parse({ heart: entry({ category: 'Unknown' }) }), /unknown upstream category "Unknown"; add it to CATEGORY_IDS/)
  assert.throws(() => parse({ heart: entry({ name: 'other' }) }), /"name" is "other"/)
  assert.throws(() => parse({ Heart: entry({ name: 'Heart' }) }), /must be kebab-case/)
  assert.throws(() => parse({ heart: entry({ styles: { filled: {} } }) }), /has no outline style/)
  assert.throws(() => parse({ heart: entry({ styles: { outline: {}, duotone: {} } }) }), /unknown style "duotone"/)
  assert.throws(() => parse({ heart: entry({ styles: null }) }), /"styles" must be an object/)
  assert.throws(() => parse([]), /must be an object keyed by icon name/)
  assert.throws(() => parse(null), /must be an object/)
  // the real file: 41 categories, all known
  const real = JSON.parse(fs.readFileSync(path.join(tabler.sourceDir, 'icons.json'), 'utf8'))
  assert.equal(new Set(Object.values(real).map((i) => i.category)).size, Object.keys(TABLER_CATEGORY_IDS).length)
  assert.equal(tabler.categories.length, 41)
  assert.deepEqual(Object.values(real).filter((i) => i.styles.filled).map((i) => i.name).sort(), tabler.namesIn('filled'))
})

test('tabler: the files match icons.json in both directions, and every canonical icon is an outline icon', () => {
  const real = JSON.parse(fs.readFileSync(path.join(tabler.sourceDir, 'icons.json'), 'utf8'))
  for (const style of ['outline', 'filled']) {
    const files = fs.readdirSync(path.join(tabler.sourceDir, 'icons', style)).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).sort()
    assert.deepEqual(files, tabler.namesIn(style), style)
  }
  assert.deepEqual(Object.keys(real).sort(), tabler.names)
  for (const icon of tabler.icons) assert.deepEqual(icon.styles, Object.keys(real[icon.name].styles).sort((a, b) => ['outline', 'filled'].indexOf(a) - ['outline', 'filled'].indexOf(b)), icon.name)
})

test('tabler: brand logos are all and only the brand-* icons of the Brand category (trademarks)', () => {
  assert.equal(tabler.brandIcons.length, 378)
  assert.ok(tabler.brandIcons.every((n) => n.startsWith('brand-')))
  assert.equal(tabler.names.filter((n) => n.startsWith('brand-')).length, 378)
  assert.deepEqual(tabler.icons.filter((i) => i.category === 'brands').map((i) => i.name), tabler.brandIcons)
  assert.ok(tabler.brandIcons.includes('brand-parsinta'))
  assert.ok(tabler.namesIn('filled').filter((n) => n.startsWith('brand-')).length > 0, 'some brand icons have a filled style')
})

test('tabler: old names are former names; aliases.json is authoritative, release notes add what it lacks, and what cannot be resolved is skipped with a reason', () => {
  const names = ['code-asterisk', 'circle-number-1', 'shopping-cart-bolt', 'activity', 'mood-confused', 'tax', 'receipt-tax']
  const aliases = { outline: { 'code-asterix': 'code-asterisk', 'circle-1': 'circle-number-1', 'mood-confuzed': 'mood-confused' }, filled: { 'mood-confuzed': 'mood-confused' } }
  const rows = [
    { tag: 'v1.0.0', style: null, from: 'braces-asterix', to: 'code-asterix' }, // chain through an alias
    { tag: 'v1.1.0', style: null, from: 'cart-bolt', to: 'shopping-cart-bolt' },
    { tag: 'v1.2.0', style: null, from: 'wave-triangle', to: 'activity' },
    { tag: 'v1.3.0', style: null, from: 'activity', to: 'wave-triangle' }, // reverted: activity is a current icon
    { tag: 'v1.4.0', style: null, from: 'tax', to: 'receipt-tax' }, // tax is a current icon
    { tag: 'v1.5.0', style: null, from: 'discount-check-filled', to: 'rosette-discount-check-filled' }, // pre-3.0 filled
    { tag: 'v1.6.0', style: null, from: 'gone', to: 'not-an-icon' }, // target unknown
    { tag: 'v1.7.0', style: null, from: 'two-step', to: 'middle' },
    { tag: 'v1.8.0', style: null, from: 'middle', to: 'shopping-cart-bolt' },
    { tag: 'v1.9.0', style: null, from: 'twice', to: 'tax' },
    { tag: 'v1.9.1', style: null, from: 'twice', to: 'receipt-tax' }, // renamed again later
    { tag: 'v2.0.0', style: 'outline', from: 'circle-1', to: 'circle-number-1' }, // agrees with the alias
    { tag: 'v2.0.1', style: null, from: 'code-asterix', to: 'activity' }, // disagrees with the alias
    { tag: 'v2.0.2', style: null, from: 'loop-a', to: 'loop-b' },
    { tag: 'v2.0.3', style: null, from: 'loop-b', to: 'loop-a' },
  ]
  const { former, source, skipped } = resolveTablerFormerNames(names, aliases, rows)
  assert.deepEqual(Object.fromEntries(former), {
    'code-asterisk': ['braces-asterix', 'code-asterix'],
    'circle-number-1': ['circle-1'],
    'mood-confused': ['mood-confuzed'],
    'shopping-cart-bolt': ['cart-bolt', 'middle', 'two-step'],
    activity: ['wave-triangle'],
    'receipt-tax': ['twice'],
  })
  assert.deepEqual([source.get('code-asterix'), source.get('braces-asterix'), source.get('cart-bolt'), source.get('mood-confuzed')], ['aliases', 'release notes', 'release notes', 'aliases'])
  assert.deepEqual(
    skipped.map((s) => [s.tag, s.from]).sort(),
    [['v1.3.0', 'activity'], ['v1.4.0', 'tax'], ['v1.5.0', 'discount-check-filled'], ['v1.6.0', 'gone'], ['v1.9.0', 'twice'], ['v2.0.1', 'code-asterix'], ['v2.0.2', 'loop-a'], ['v2.0.3', 'loop-b']].sort(),
  )
  const reason = (from) => skipped.find((s) => s.from === from).reason
  assert.match(reason('activity'), /"activity" is a current icon/)
  assert.match(reason('discount-check-filled'), /pre-3\.0 filled icon/)
  assert.match(reason('gone'), /"not-an-icon" is not a current icon and no later release renamed it/)
  assert.match(reason('twice'), /a later release \(v1\.9\.1\) renamed "twice" again/)
  assert.match(reason('code-asterix'), /aliases\.json maps "code-asterix" to "code-asterisk"/)
  // aliases.json is checked hard: a bad entry fails, it is not skipped
  assert.throws(() => resolveTablerFormerNames(names, { outline: { tax: 'receipt-tax' }, filled: {} }, []), /"tax" is a current icon/)
  assert.throws(() => resolveTablerFormerNames(names, { outline: { old: 'not-an-icon' }, filled: {} }, []), /"old" points at "not-an-icon", which is not an icon of the pinned package/)
  assert.throws(() => resolveTablerFormerNames(names, { outline: { old: 'activity' }, filled: { old: 'receipt-tax' } }, []), /"old" is "activity" in one style and "receipt-tax" in another/)
  assert.doesNotThrow(() => resolveTablerFormerNames(names, { outline: { old: 'activity' } }, []))
})

test('tabler: the real former names (aliases.json and release notes) are vendored with their source, and every one resolves to a current icon', () => {
  const upstream = tablerVendored()
  assert.equal(upstream.repository, 'https://github.com/tabler/tabler-icons')
  assert.equal(upstream.ref, 'v3.54.0')
  assert.match(upstream.commit, /^b017fb60d39cdbbbac76cf318feb8b91cd9452df$/)
  assert.match(upstream.aliases.source, /aliases\.json at v3\.54\.0/)
  assert.equal(Object.keys(upstream.aliases.outline).length, 64)
  assert.equal(Object.keys(upstream.aliases.filled).length, 3)
  assert.match(upstream.renames.source, /release notes of 263 releases up to v3\.54\.0/)
  assert.equal(upstream.renames.rows.length, 201)
  assert.ok(upstream.renames.rows.every((r) => /^v\d+\.\d+\.\d+/.test(r.tag) && r.from && r.to))
  // 64 aliases + 133 release-note renames = 197 former names; 6 release-note rows are skipped (4 current icons, 2 pre-3.0 filled names)
  const { former, source, skipped } = resolveTablerFormerNames(tabler.names, upstream.aliases, upstream.renames.rows)
  const all = [...former.values()].flat()
  assert.equal(all.length, 197)
  assert.deepEqual([...source.values()].filter((s) => s === 'aliases').length, 64)
  assert.deepEqual([...source.values()].filter((s) => s === 'release notes').length, 133)
  assert.deepEqual(skipped.map((s) => s.from).sort(), ['activity', 'discount-check-filled', 'letter-case', 'pillow', 'brand-tikto-filled', 'tax'].sort())
  assert.equal(tabler.icons.reduce((n, i) => n + i.formerNames.length, 0), 197)
  for (const old of all) assert.ok(!tabler.names.includes(old), `${old} is not a current icon`)
  assert.equal(new Set(all).size, all.length, 'a former name belongs to one icon')
  const former_of = (name) => tabler.icons.find((i) => i.name === name).formerNames
  assert.deepEqual(former_of('code-asterisk'), ['braces-asterix', 'code-asterix'])
  assert.deepEqual(former_of('circle-number-1'), ['circle-1'])
  assert.deepEqual(former_of('mood-confused'), ['mood-confuzed'])
  assert.deepEqual(former_of('shopping-cart-bolt'), ['cart-bolt'])
  assert.deepEqual(former_of('rosette-discount'), ['discount-2'])
  assert.deepEqual(former_of('brand-teams'), ['brand-microsoft-teams'])
  assert.deepEqual(former_of('package'), ['box-seam'])
  // a name that is still an icon is never a former name, whatever an old release said
  for (const current of ['tax', 'activity', 'pillow', 'letter-case']) assert.ok(tabler.names.includes(current) && !all.includes(current), current)
  // the adapter refuses metadata that is for another version
  assert.throws(() => resolveTablerFormerNames(tabler.names, { outline: { 'ghost-name': 'does-not-exist' }, filled: {} }, []), /not an icon of the pinned package/)
})

test('cli: check reports Tabler (styles with counts, filled and stroked shapes, opacity, former names, brand icons) and the skill emitter builds it', () => {
  const cli = path.join(ROOT, 'tools', 'cli.mjs')
  const out = execFileSync(process.execPath, [cli, 'check', '--pack', 'tabler'], { cwd: ROOT, encoding: 'utf8' })
  assert.match(out, /tabler: 5525 icons, 6581 icon files in 2 styles ok \(24290 shapes, 0 secondary, 0 clipped, 0 rotated, 41 categories, 68 filled and stroked, 1 with a constant opacity, 197 former names\)/)
  assert.match(out, /^ {2}coverage: outline 5525 \(all\), filled 1056 of 5525 icons \(partial\)$/m)
  assert.match(out, /^ {2}brand icons: 378 third-party logos \(trademarks; category brands\)$/m)
  // the other packs' lines are unchanged: no coverage line, no brand line
  const four = execFileSync(process.execPath, [cli, 'check', '--pack', 'solar,lucide,heroicons,phosphor'], { cwd: ROOT, encoding: 'utf8' })
  assert.doesNotMatch(four, /coverage:|brand icons:|constant opacity/)
  assert.match(four, /phosphor: 1512 icons x 6 styles = 9072 ok/)
  assert.match(four, /heroicons: 316 icons x 4 styles = 1264 ok/)
  assert.match(four, /lucide: 2151 icons x 1 styles = 2151 ok/)
  // the skill emitter has opted into partialCoverage and shapeOpacity: it builds Tabler (it is pack-wide, so a subset run still writes every pack's catalog and writes nothing when nothing changed)
  const gen = execFileSync(process.execPath, [cli, 'gen', '--only', 'skill', '--pack', 'tabler'], { cwd: ROOT, encoding: 'utf8' })
  assert.match(gen, /\[skill\] skills\/icon-kit: \d+ files \(0 written, \d+ unchanged, 0 removed\)/)
  assert.doesNotMatch(gen, /skipping tabler/)
})

// The refresh script (tools/packs/refresh-tabler-metadata.mjs) reads the release notes of every Tabler release from GitHub; it is never run here (no network in tests).
// Its parser is a pure module, tested on text.
test('tabler release notes: every form of a rename bullet is read (renamed to, the arrow forms, with and without style and backticks); anything else stops the refresh', () => {
  const fail = (m) => {
    throw new Error(m)
  }
  const body = [
    '### New icons', '- `new-icon`', '', 'Renamed icons:', '',
    '- `outline/a-b` renamed to `outline/c-d`', '- `filled/a-b` renamed to `filled/c-d`', '- `old-name` renamed to `new-name`.',
    '- `brand-adobe-premier` → `brand-adobe-premiere`', '- `outline/x-y` → `outline/z`', '* old-two -> new-two', '- `p` => `q`', '',
    '### Fixed', '- `not-a-rename` renamed to `ignored`',
  ].join('\r\n')
  assert.deepEqual(parseRenames('v9.9.9', body, fail), [
    { tag: 'v9.9.9', style: 'outline', from: 'a-b', to: 'c-d' },
    { tag: 'v9.9.9', style: 'filled', from: 'a-b', to: 'c-d' },
    { tag: 'v9.9.9', style: null, from: 'old-name', to: 'new-name' },
    { tag: 'v9.9.9', style: null, from: 'brand-adobe-premier', to: 'brand-adobe-premiere' },
    { tag: 'v9.9.9', style: 'outline', from: 'x-y', to: 'z' },
    { tag: 'v9.9.9', style: null, from: 'old-two', to: 'new-two' },
    { tag: 'v9.9.9', style: null, from: 'p', to: 'q' },
  ])
  assert.deepEqual(parseRenames('v1.0.0', 'no section here', fail), [])
  assert.deepEqual(parseRenames('v1.0.0', undefined, fail), [])
  assert.throws(() => parseRenames('v1.2.3', 'Renamed icons:\n- `a` becomes `b`', fail), /release v1\.2\.3: cannot read the line "- `a` becomes `b`" under "Renamed icons"/)
  assert.throws(() => parseRenames('v1.2.3', 'Renamed icons:\n- `outline/a` → `filled/a`', fail), /renames across styles/)
})

test('tabler release notes: a refresh that would lose a vendored row is detected; the vendored file has the rows of the release notes and of aliases.json', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'tabler', 'metadata.json'), 'utf8')).upstream
  const rows = meta.renames.rows
  assert.ok(rows.length >= 50)
  assert.deepEqual(lostRows(rows, rows), [])
  assert.deepEqual(lostRows(rows, rows.slice(1)), [rows[0]])
  assert.deepEqual(lostRows(rows, [...rows.slice(1), { ...rows[0], to: 'other' }]), [rows[0]])
  assert.deepEqual(lostRows([], rows), [])
  assert.ok(Object.keys(meta.aliases.outline).length > 0)
  // the script wires both in and does not reach the network from the test (it is not imported here)
  const script = fs.readFileSync(path.join(ROOT, 'tools', 'packs', 'refresh-tabler-metadata.mjs'), 'utf8')
  assert.match(script, /import \{ lostRows, parseRenames \} from '\.\/tabler-release-notes\.mjs'/)
  assert.match(script, /rename row\(s\) of the vendored file/)
})


// ---------------------------------------------------------------------------
// Names that start with a digit (naming.mjs, first used by Bootstrap Icons: 0-circle, 1-square-fill, 123)

test('digit names: the kebab rule allows a leading digit and nothing else new', () => {
  assert.doesNotThrow(() => assertNoCollisions(['0-circle', '1-square-fill', '123', 'heart', 'cart-large-2', 'a0-circle', 'circle-0']))
  for (const bad of ['', '-a', 'a-', 'a--b', 'A', 'Heart', 'a_b', 'a b', '0_circle', '0-', '-0', 'ä', '0.5']) {
    assert.throws(() => assertNoCollisions(['heart', bad]), /not a canonical kebab-case name/, JSON.stringify(bad))
  }
})

test('digit names: every identifier form of the spec table, with one underscore prefix and nothing else changed', () => {
  assert.deepEqual([digitSafe('0Circle'), digitSafe('heart'), digitSafe('_x'), digitSafe('a0')], ['_0Circle', 'heart', '_x', 'a0'])
  assert.deepEqual([startsWithDigit('0-circle'), startsWithDigit('123'), startsWithDigit('a0-circle'), startsWithDigit('circle-0'), startsWithDigit('heart-fill')], [true, true, false, false, false])
  const bootstrap = { id: 'bootstrap', styles: [{ id: 'regular' }] }
  const a = identifiers(bootstrap, '0-circle')
  assert.deepEqual(
    [a.swift.icon, a.swift.enumName, a.swift.product, a.android.drawable, a.android.composeObject, a.android.composeName, a.web.data, a.web.component, a.web.symbol],
    ['_0Circle', 'BootstrapIcon', 'BootstrapIcons', 'bootstrap_0_circle', 'BootstrapIcons', '_0Circle', '_0CircleIcon', '_0CircleIcon', 'bootstrap-0-circle'],
  )
  const b = identifiers(bootstrap, '1-square-fill')
  assert.deepEqual([b.swift.icon, b.android.drawable, b.android.composeName, b.web.data, b.web.component, b.web.symbol], ['_1SquareFill', 'bootstrap_1_square_fill', '_1SquareFill', '_1SquareFillIcon', '_1SquareFillIcon', 'bootstrap-1-square-fill'])
  const c = identifiers(bootstrap, '123')
  assert.deepEqual([c.swift.icon, c.android.drawable, c.android.composeName, c.web.data, c.web.component, c.web.symbol], ['_123', 'bootstrap_123', '_123', '_123Icon', '_123Icon', 'bootstrap-123'])
  // a multi-style pack spells a digit name the same way (the style part never starts a name)
  const m = identifiers({ id: 'solar', styles: [{}, {}] }, '0-circle', 'bold-duotone')
  assert.deepEqual([m.swift.icon, m.android.drawable, m.android.composeName, m.web.data, m.web.component, m.web.symbol], ['_0Circle', 'solar_0_circle_bold_duotone', '_0Circle', '_0CircleBoldDuotone', '_0CircleBoldDuotone', 'solar-0-circle-bold-duotone'])
  // the helpers
  assert.deepEqual([camel('0-circle'), pascal('0-circle'), snake('0-circle'), flat('0-circle')], ['_0Circle', '_0Circle', '0_circle', '0circle'])
  assert.deepEqual([camel('123'), pascal('123'), snake('123'), flat('123')], ['_123', '_123', '123', '123'])
  assert.equal(swiftCase('0-circle'), '_0Circle')
  // Kotlin file names and JVM class names stay valid: _0Circle.kt, _0CircleKt
  assert.deepEqual([...fileStems(['0-circle', '123', 'heart']).values()], ['_0Circle', '_123', 'Heart'])
  // names that differ only by letter case once prefixed share no file name: _1A / _1a become _1A_1_a / _1a_1a
  assert.deepEqual([...fileStems(['1-a', '1a']).entries()], [['1-a', '_1A_1_a'], ['1a', '_1a_1a']])
})

test('digit names: negative cases, the prefix only where an identifier would start with a digit', () => {
  for (const name of ['a0-circle', 'circle-0', 'heart-fill', 'heart', 'number-0', 'cart-large-2']) {
    assert.ok(!camel(name).startsWith('_') && !pascal(name).startsWith('_'), name)
    assert.ok(!identifiers({ id: 'bootstrap', styles: [{}] }, name).web.data.startsWith('_'), name)
  }
  assert.equal(camel('a0-circle'), 'a0Circle')
  assert.equal(pascal('circle-0'), 'Circle0')
  // a single prefix, never doubled; snake / flat / symbols / paths never get one
  for (const name of ['0-circle', '1-square-fill', '123', '9-square']) {
    assert.ok(camel(name).startsWith('_') && !camel(name).startsWith('__') && /^_[0-9]/.test(camel(name)), name)
    assert.ok(!snake(name).startsWith('_') && !flat(name).startsWith('_'), name)
    const ids = identifiers({ id: 'bootstrap', styles: [{}] }, name)
    assert.equal(ids.android.drawable, `bootstrap_${snake(name)}`)
    assert.equal(ids.web.symbol, `bootstrap-${name}`)
  }
  // the prefixed forms are what the collision checks compare: 1-2 and 12 both become _12 (camel and pascal), 0-a and 0a do not collide
  assert.throws(() => assertNoCollisions(['1-2', '12']), /camel collision: "1-2" and "12" both become "_12"/)
  assert.throws(() => assertNoCollisions(['1-2', '12'], { singleStyle: true, pack: 'bootstrap' }), /camel collision/)
  assert.doesNotThrow(() => assertNoCollisions(['0-a', '0a'], { singleStyle: true, pack: 'bootstrap' }))
  // a single-style pack checks the identifiers exactly as emitters spell them (drawable, accessor, web names), digit names included
  assert.doesNotThrow(() => assertNoCollisions(['0-circle', '0-circle-fill', '123', 'heart', 'heart-fill'], { singleStyle: true, pack: 'bootstrap' }))
})

test('digit names: no identifier of any pack starts with a digit, and the five earlier packs spell every name exactly as before', () => {
  const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1)
  const legacyCamel = (n) => {
    const [first, ...rest] = n.split('-')
    return first + rest.map(cap).join('')
  }
  const legacyPascal = (n) => n.split('-').map(cap).join('')
  // (bootstrap and material have digit-leading names: their own tests check every form)
  for (const pack of packs.filter((p) => p.id !== 'bootstrap' && p.id !== 'material')) {
    for (const name of pack.names) {
      assert.equal(startsWithDigit(name), false, `${pack.id}/${name}`)
      assert.equal(camel(name), legacyCamel(name), `${pack.id}/${name}`)
      assert.equal(pascal(name), legacyPascal(name), `${pack.id}/${name}`)
      assert.equal(snake(name), name.split('-').join('_'))
      assert.equal(flat(name), name.split('-').join(''))
    }
    const stems = fileStems(pack.names)
    const lower = new Map()
    for (const name of pack.names) lower.set(legacyPascal(name).toLowerCase(), (lower.get(legacyPascal(name).toLowerCase()) ?? 0) + 1)
    for (const name of pack.names) assert.equal(stems.get(name), lower.get(legacyPascal(name).toLowerCase()) === 1 ? legacyPascal(name) : `${legacyPascal(name)}_${name.split('-').join('_')}`, `${pack.id}/${name}`)
  }
  for (const pack of packs) {
    for (const style of pack.styles) {
      for (const name of pack.names.slice(0, 400)) {
        const ids = identifiers(pack, name, style.id)
        for (const id of [ids.swift.icon, ids.android.composeName, ids.web.data, ids.web.component]) assert.match(id, /^[A-Za-z_][A-Za-z0-9_]*$/, `${pack.id}/${name}`)
        assert.match(ids.android.drawable, /^[a-z][a-z0-9_]*$/)
      }
    }
  }
})

// ---------------------------------------------------------------------------
// Bootstrap Icons: the sixth pack (single style, fill, drawn and shown on 16, outline/fill twins, digit-leading names, brand logos)

const bs = packs.find((p) => p.id === 'bootstrap')
const bsMeta = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'bootstrap', 'pack.json'), 'utf8'))
const bsVendored = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'bootstrap', 'metadata.json'), 'utf8')).upstream

test('bootstrap: pack.json pins the verified tarball; one fill style, 16 grid, 16 display size, default stems, MIT licence', () => {
  const meta = bsMeta()
  assert.equal(meta.source.package, 'bootstrap-icons')
  assert.equal(meta.source.version, '1.13.2')
  assert.equal(meta.source.tarball, 'https://registry.npmjs.org/bootstrap-icons/-/bootstrap-icons-1.13.2.tgz')
  assert.equal(meta.source.integrity, 'sha512-fAU1Ly3dH7hwRg+CB8EZ0Vl0fF80zgXHeUVJyfUOKzoURr+TbwISbCW5tKUoQLERaWYG2emTCybcPbD96hdD1A==')
  assert.deepEqual(meta.metadataSource, { repository: 'https://github.com/twbs/icons', ref: 'v1.13.2' })
  assert.doesNotThrow(() => validatePackMeta(meta, 'bootstrap'))
  assert.equal(meta.identifiers, undefined, 'default stems')
  assert.deepEqual(bs.stems, { collection: 'BootstrapIcons', icon: 'BootstrapIcon', label: 'bootstrap' })
  assert.deepEqual(bs.styles, [{ id: 'regular', kind: 'fill', duotone: false }])
  assert.equal(bs.singleStyle, true)
  assert.equal(isSingleStyle(bs), true)
  assert.deepEqual(bs.sizeOf('regular'), { viewBox: 16, display: 16 })
  assert.equal(styleDisplaySize(meta, 'regular'), 16)
  assert.equal(bs.hasPartialStyle, false)
  assert.equal(bs.shapeOpacity, true, 'opencollective carries a constant opacity')
  assert.equal(meta.license.artwork, 'MIT')
  assert.equal(meta.license.attribution, 'none')
  assert.equal(meta.license.artworkAuthor, 'The Bootstrap Authors')
  assert.equal(attributionRequired(bs), false)
  assert.match(licenseText(bs), /Copyright \(c\) 2019-2024 The Bootstrap Authors/)
  assert.match(noticeText([bs], { subject: 'repository' }), /Bootstrap Icons/)
  assert.equal(spdxExpression([bs]), 'MIT')
  const names = packLevelNames(bs, config)
  assert.deepEqual([names.swift.collection, names.swift.enumName, names.swift.initLabel, names.android.composeObject, names.android.composePackage, names.web.npmName], ['BootstrapIcons', 'BootstrapIcon', 'bootstrap', 'BootstrapIcons', 'dev.iconkit.bootstrap.compose', '@iconkit/icons-bootstrap'])
  assert.equal(names.android.drawablePrefix, 'bootstrap_')
  assert.deepEqual(names.android.drawableModules, { regular: 'bootstrap-drawable' })
  assert.deepEqual(names.android.composeModules, { regular: 'bootstrap-compose' })
})

test('bootstrap: the icons are the files, with 41 digit-leading names that keep their upstream spelling', () => {
  assert.equal(bs.names.length, 2078)
  const files = fs.readdirSync(path.join(bs.sourceDir, 'icons')).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).sort()
  assert.deepEqual(files, bs.names)
  const digits = bs.names.filter(startsWithDigit)
  assert.equal(digits.length, 41)
  assert.ok(digits.includes('0-circle') && digits.includes('1-square-fill') && digits.includes('123') && digits.includes('9-square'))
  assert.equal(bs.names.filter((n) => n.endsWith('-fill')).length, 670)
  for (const name of digits) {
    const ids = identifiers(bs, name)
    assert.ok(ids.swift.icon.startsWith('_') && ids.android.composeName.startsWith('_') && ids.web.data.startsWith('_'), name)
    assert.equal(ids.android.drawable, `bootstrap_${name.replaceAll('-', '_')}`)
    assert.equal(ids.web.symbol, `bootstrap-${name}`)
  }
  // no identifier of any icon starts with a digit, and nothing collides under the prefixed spelling
  for (const name of bs.names) {
    const ids = identifiers(bs, name)
    for (const id of [ids.swift.icon, ids.android.composeName, ids.web.data, ids.web.component, ids.android.drawable]) assert.doesNotMatch(id, /^[0-9]/, name)
  }
  for (const pick of [(i) => i.swift.icon, (i) => i.android.composeName, (i) => i.web.data, (i) => i.android.drawable, (i) => i.web.symbol]) assert.equal(new Set(bs.names.map((n) => pick(identifiers(bs, n)))).size, 2078)
  assert.equal(new Set([...fileStems(bs.names).values()].map((x) => x.toLowerCase())).size, 2078, 'file stems are unique on a case-insensitive file system')
  assert.deepEqual(['_0Circle', '_1SquareFill', '_123'].map((id) => fileStems(bs.names).get({ _0Circle: '0-circle', _1SquareFill: '1-square-fill', _123: '123' }[id])), ['_0Circle', '_1SquareFill', '_123'])
})

test('bootstrap: twins are the outline and the -fill form of one drawing; no twin when the base does not exist', () => {
  assert.equal(bs.twinPairs.length, 701)
  assert.equal(bs.twinOf('heart'), 'heart-fill')
  assert.equal(bs.twinOf('heart-fill'), 'heart')
  assert.equal(bs.fillTwinOf('heart'), 'heart-fill')
  assert.equal(bs.fillTwinOf('heart-fill'), null)
  assert.equal(bs.outlineTwinOf('heart-fill'), 'heart')
  assert.equal(bs.outlineTwinOf('heart'), null)
  assert.equal(bs.twinOf('0-circle'), '0-circle-fill')
  assert.equal(bs.twinOf('1-square-fill'), '1-square')
  assert.equal(bs.twinOf('123'), null, 'no 123-fill')
  // infix forms
  assert.equal(bs.twinOf('person-fill-add'), 'person-add')
  assert.equal(bs.twinOf('person-add'), 'person-fill-add')
  assert.equal(bs.twinOf('database-fill-check'), 'database-check')
  assert.equal(bs.twinOf('building-fill-x'), 'building-x')
  assert.equal(bs.twinOf('shield-fill-plus'), 'shield-plus')
  // no false twin: the base does not exist, or the name is not a twin form
  assert.ok(bs.names.includes('person-lines-fill') && !bs.names.includes('person-lines'))
  assert.equal(bs.twinOf('person-lines-fill'), null)
  assert.equal(bs.twinOf('heart-half'), null)
  assert.equal(bs.twinOf('no-such-icon'), null)
  // person-check / -dash / -x have two filled forms; the infix one is the twin (v1.10.0 redrew them together), the old suffix one stands alone
  assert.deepEqual(LEGACY_FILLS, ['person-check-fill', 'person-dash-fill', 'person-x-fill'])
  for (const base of ['person-check', 'person-dash', 'person-x']) {
    assert.ok(bs.names.includes(`${base}-fill`) && bs.names.includes(base.replace('person-', 'person-fill-')))
    assert.equal(bs.twinOf(base), base.replace('person-', 'person-fill-'), base)
    assert.equal(bs.twinOf(`${base}-fill`), null, `${base}-fill`)
  }
  // every pair is symmetric, a name is in one pair, both halves exist, and the count is 669 + 35 - 3
  const seen = new Set()
  for (const [outline, filled] of bs.twinPairs) {
    assert.ok(bs.names.includes(outline) && bs.names.includes(filled))
    assert.equal(bs.twinOf(outline), filled)
    assert.equal(bs.twinOf(filled), outline)
    assert.ok(!seen.has(outline) && !seen.has(filled), `${outline} / ${filled}`)
    seen.add(outline).add(filled)
    assert.ok(filled === `${outline}-fill` || filled === outline.replace('-', '-fill-'), `${outline} / ${filled}`)
  }
  assert.equal(bs.twinPairs.filter(([o, f]) => f === `${o}-fill`).length, 666)
  assert.equal(bs.twinPairs.filter(([o, f]) => f !== `${o}-fill`).length, 35)
  // the icons with fill in the name and no twin are exactly these four
  assert.deepEqual(bs.names.filter((n) => n.split('-').includes('fill') && bs.twinOf(n) === null), ['person-check-fill', 'person-dash-fill', 'person-lines-fill', 'person-x-fill'])
  // other packs have no twins
  for (const pack of packs.filter((p) => p.id !== 'bootstrap')) {
    assert.deepEqual(pack.twinPairs, [], pack.id)
    assert.equal(pack.twinOf(pack.names[0]), null, pack.id)
  }
})

test('bootstrap: the twin rule on synthetic names (suffix, infix, missing base, other shapes, drift guard)', () => {
  const set = (...n) => new Set(n)
  assert.deepEqual(twinBase('a-fill', set('a', 'a-fill')), { base: 'a', form: 'suffix' })
  assert.deepEqual(twinBase('a-b-fill', set('a-b', 'a-b-fill')), { base: 'a-b', form: 'suffix' })
  assert.deepEqual(twinBase('c-fill-d', set('c-d', 'c-fill-d')), { base: 'c-d', form: 'infix' })
  assert.deepEqual(twinBase('0-circle-fill', set('0-circle')), { base: '0-circle', form: 'suffix' })
  for (const [what, name, names] of [
    ['base missing (suffix)', 'b-fill', set('b-fill')],
    ['base missing (infix)', 'c-fill-d', set('c-fill-d')],
    ['plain name', 'heart', set('heart', 'heart-fill')],
    ['fill first', 'fill-x', set('x', 'fill-x')],
    ['only fill', 'fill', set('fill')],
    ['fill in the third segment', 'a-b-fill-c', set('a-b-c', 'a-b-fill-c')],
    ['two fill segments', 'a-fill-fill', set('a-fill', 'a', 'a-fill-fill')],
    ['fill inside a word', 'a-filled', set('a', 'a-filled')],
    ['fill glued to a word', 'afill', set('a', 'afill')],
    ['fill-prefixed word', 'a-fillx', set('a', 'a-fillx')],
  ]) assert.equal(twinBase(name, names), null, what)
  assert.deepEqual(twinPairs(['a', 'a-fill', 'b-fill', 'c-d', 'c-fill-d', 'e-fill-f', 'g']), [['a', 'a-fill'], ['c-d', 'c-fill-d']])
  assert.deepEqual(twinPairs([]), [])
  // a base with both forms and no declared legacy icon stops the generator; so does a declared legacy icon that has no second form
  assert.throws(() => twinPairs(['p-q', 'p-q-fill', 'p-fill-q']), /have both a suffix and an infix filled form are \[p-q-fill\], this adapter declares \[person-check-fill, person-dash-fill, person-x-fill\]/)
  const real = ['person-check', 'person-check-fill', 'person-fill-check', 'person-dash', 'person-dash-fill', 'person-fill-dash', 'person-x', 'person-x-fill', 'person-fill-x']
  assert.deepEqual(twinPairs(real), [['person-check', 'person-fill-check'], ['person-dash', 'person-fill-dash'], ['person-x', 'person-fill-x']])
  assert.throws(() => twinPairs(real.filter((n) => n !== 'person-fill-x')), /declares/)
})

test('bootstrap: brand logos are the 85 icons of the Brand category (category id brands), trademarks', () => {
  assert.equal(bs.brandIcons.length, 85)
  assert.deepEqual(bs.icons.filter((i) => i.category === 'brands').map((i) => i.name), bs.brandIcons)
  for (const name of ['github', 'apple', 'google', 'opencollective', 'anthropic', 'tiktok']) assert.ok(bs.brandIcons.includes(name), name)
  for (const name of ['heart', 'github-fill', 'apple-music-fill', 'gear']) assert.ok(!bs.brandIcons.includes(name) || name === 'github-fill', name)
  assert.ok(bs.categories.includes('brands'))
  assert.equal(bs.categories.length, 29)
  assert.deepEqual(bs.categories.filter((c) => !/^[a-z]+(-[a-z]+)*$/.test(c)), [])
  for (const id of ['ui-and-keyboard', 'files-and-folders', 'date-and-time', 'alerts-and-status', 'real-world']) assert.ok(bs.categories.includes(id), id)
  for (const icon of bs.icons) assert.equal(icon.categories.length, 1, icon.name)
})

test('bootstrap metadata: front matter is read strictly and the category spelling is normalised', () => {
  const doc = (body) => `---\n${body}\n---\n`
  assert.deepEqual(parseFrontMatter(doc('title: 0 circle\ncategories:\n  - Shapes\ntags:\n  - number\n  - numeral\nadded: 1.10.0'), 'x.md'), { title: '0 circle', categories: ['Shapes'], tags: ['number', 'numeral'], added: '1.10.0', aliases: [] })
  assert.deepEqual(parseFrontMatter(doc('title: X\ncategories:\n  - A & B\ntags:\n  - "closed captioning"\n  - "closed captioning"\n  - no\n\naliases:\n  - /icons/old-x/'), 'x.md').tags, ['closed captioning', 'no'], 'quoted, doubled and blank line')
  assert.deepEqual(parseFrontMatter(doc('title: X\ncategories:\ntags:'), 'x.md').tags, [])
  for (const [what, text, error] of [
    ['no front matter', 'title: x', /does not start with/],
    ['not closed', '---\ntitle: x\n', /not closed/],
    ['unknown key', doc('title: x\nkeywords:\n  - a'), /unexpected line "keywords:"/],
    ['a key twice', doc('title: x\ntitle: y'), /key "title" twice/],
    ['a scalar for a list', doc('title: x\ncategories: Shapes'), /must be a list/],
    ['a list item outside a list', doc('title: x\n  - a'), /outside a list/],
    ['a nested value', doc('title: x\ntags:\n  - a: b'), /cannot read the list item/],
    ['a single-quoted item', doc("title: x\ntags:\n  - 'a'"), /cannot read the list item/],
    ['an anchor', doc('title: x\ntags:\n  - &a b'), /cannot read the list item/],
    ['an empty item', doc('title: x\ntags:\n  - '), /cannot read the list item|empty list item/],
    ['no title', doc('tags:\n  - a'), /no title/],
    ['a bad version', doc('title: x\nadded: soon'), /"added" must be a version/],
    ['an indented key', doc('title: x\n   tags:'), /unexpected line/],
  ]) assert.throws(() => parseFrontMatter(text, 'x.md'), error, what)
  assert.equal(aliasName('/icons/mortorboard/', 'x'), 'mortorboard')
  for (const bad of ['/icons/Mort/', 'icons/x/', '/icons/x', '/icons/x/y/', '/x/', '']) assert.throws(() => aliasName(bad, 'x.md'), /cannot read the alias/, bad)
  // category ids
  assert.deepEqual(['UI & Keyboard', 'UI and Keyboard', 'UI and keyboard', 'Real world', 'Files & Folders', 'Brand', 'Date & Time', 'Alerts, warnings, and signs'].map(categoryId), ['ui-and-keyboard', 'ui-and-keyboard', 'ui-and-keyboard', 'real-world', 'files-and-folders', 'brands', 'date-and-time', 'alerts-warnings-and-signs'])
  assert.throws(() => categoryId(''), /is empty/)
  assert.throws(() => categoryId('---'), /does not make a kebab-case id/)
})

test('bootstrap metadata: an icon without a category gets "other"; the spelling variants of one category are one category; the lists are built from every file', () => {
  const md = (title, categories, tags = [], extra = '') => `---\ntitle: ${title}\ncategories:\n${categories.map((c) => `  - ${c}`).join('\n')}\ntags:\n${tags.map((t) => `  - ${t}`).join('\n')}\n${extra}---\n`
  const data = buildIconData(
    new Map([
      ['a', md('A', ['UI & Keyboard'], ['k'])],
      ['b', md('B', ['UI and Keyboard'], [])],
      ['c', md('C', ['UI & Keyboard'])],
      ['d', md('D', [], ['t'])],
      ['e', md('E', ['Brand', 'Shapes'], ['x', 'x'], 'aliases:\n  - /icons/old-e/\n')],
    ]),
  )
  assert.deepEqual(data.icons.a, { categories: ['ui-and-keyboard'], tags: ['k'] })
  assert.deepEqual(data.icons.b.categories, ['ui-and-keyboard'])
  assert.deepEqual(data.icons.d, { categories: [UNCATEGORIZED.id], tags: ['t'] })
  assert.deepEqual(UNCATEGORIZED, { id: 'other', title: 'Other' })
  assert.deepEqual(data.uncategorized, ['d'])
  assert.deepEqual(data.icons.e, { categories: ['brands', 'shapes'], tags: ['x'] })
  assert.deepEqual(data.categories['ui-and-keyboard'], { title: 'UI & Keyboard' }, 'the most frequent spelling is the title')
  assert.deepEqual(data.categories.other, { title: 'Other' })
  assert.deepEqual(data.aliases, { 'old-e': 'e' })
  assert.throws(() => buildIconData(new Map([['A', md('A', ['x'])]])), /not kebab-case/)
  assert.throws(() => buildIconData(new Map([['a', md('A', ['x'], [], 'aliases:\n  - /icons/z/\n')], ['b', md('B', ['x'], [], 'aliases:\n  - /icons/z/\n')]])), /alias "z" is claimed by "a" and "b"/)
})

test('bootstrap metadata: former names come from front matter aliases and from release notes; what cannot be resolved is skipped with its reason', () => {
  const names = ['mic', 'cloud-haze', 'cloud-haze2', 'building', 'buildings', 'graph-up', 'graph-up-arrow', 'ticket-perforated', 'ticket-perforated-fill', 'patch-check-fill', 'mortarboard']
  const rows = [
    { tag: 'v1', from: 'microphone', to: 'mic', quote: 'q' },
    { tag: 'v1', from: 'mike', to: 'mic', quote: 'q', shippedIn: null, checked: ['0.1'] },
    { tag: 'v1', from: 'expand', to: 'angle-expand', quote: 'q' },
    { tag: 'v2', from: 'graph-up', to: 'graph-up-arrow', quote: 'q' },
    { tag: 'v3', from: 'cloud-haze-1', to: 'cloud-haze', quote: 'q' },
    { tag: 'v3', from: 'cloud-haze', to: 'cloud-haze2', quote: 'q' },
    { tag: 'v4', rule: 'substring', from: 'perferated', to: 'perforated', quote: 'q' },
    { tag: 'v5', from: 'building', to: 'buildings', quote: 'q' },
    { tag: 'v6', from: 'mortorboard', to: 'somewhere-else', quote: 'q' },
  ]
  const { former, source, skipped } = resolveBootstrapFormerNames(names, { 'patch-check-fll': 'patch-check-fill', mortorboard: 'mortarboard' }, rows)
  assert.deepEqual(Object.fromEntries([...former].sort()), {
    'cloud-haze': ['cloud-haze-1'],
    mic: ['microphone'],
    mortarboard: ['mortorboard'],
    'patch-check-fill': ['patch-check-fll'],
    'ticket-perforated': ['ticket-perferated'],
    'ticket-perforated-fill': ['ticket-perferated-fill'],
  })
  assert.equal(source.get('microphone'), 'release notes v1')
  assert.equal(source.get('mortorboard'), 'front matter alias')
  assert.equal(source.get('ticket-perferated'), 'release notes v4')
  assert.deepEqual(skipped.map((r) => [r.from, r.to]).sort(), [['building', 'buildings'], ['cloud-haze', 'cloud-haze2'], ['expand', 'angle-expand'], ['graph-up', 'graph-up-arrow'], ['mike', 'mic'], ['mortorboard', 'somewhere-else']])
  for (const r of skipped) assert.ok(r.reason.length > 10 && r.tag, r.from)
  // an alias that is a current icon, or points nowhere, stops the generator
  assert.throws(() => resolveBootstrapFormerNames(names, { mic: 'mortarboard' }, []), /alias "mic" is a current icon/)
  assert.throws(() => resolveBootstrapFormerNames(names, { ghost: 'nothing' }, []), /points at "nothing", which is not an icon of the pinned package/)
  assert.throws(() => resolveBootstrapFormerNames(names, {}, [{ tag: 'v1', from: 'Bad Name', to: 'mic', quote: 'q' }]), /unreadable rename row/)
})

test('bootstrap metadata: the vendored file records its source, and the real former names resolve to current icons', () => {
  const upstream = bsVendored()
  assert.equal(upstream.repository, 'https://github.com/twbs/icons')
  assert.equal(upstream.ref, 'v1.13.2')
  assert.equal(upstream.commit, 'afbfcbcb9bea79ea9923fa9ef82ea03d7ee6c01f')
  assert.deepEqual(Object.keys(upstream.icons).sort(), bs.names)
  assert.deepEqual(upstream.uncategorized.names, [])
  assert.match(upstream.uncategorized.decision, /category "other"/)
  assert.deepEqual(upstream.aliases.entries, {
    mortorboard: 'mortarboard',
    'mortorboard-fill': 'mortarboard-fill',
    'patch-check-fll': 'patch-check-fill',
    'patch-exclamation-fll': 'patch-exclamation-fill',
    'patch-minus-fll': 'patch-minus-fill',
    'patch-plus-fll': 'patch-plus-fill',
    'patch-question-fll': 'patch-question-fill',
  })
  assert.deepEqual(upstream.renames.rows, RELEASE_NOTE_RENAMES)
  for (const row of upstream.renames.rows) assert.ok(row.quote.length > 10 && /^v\d/.test(row.tag), row.from)
  const { former, source, skipped } = resolveBootstrapFormerNames(bs.names, upstream.aliases.entries, upstream.renames.rows)
  assert.deepEqual(upstream.renames.skipped, skipped, 'the vendored skipped list is what the resolver says')
  assert.equal(bs.icons.reduce((n, i) => n + i.formerNames.length, 0), 21)
  const all = [...former.values()].flat().sort()
  assert.deepEqual(all, ['arrow-up-down', 'cloud-haze-1', 'columns-gutters', 'document', 'document-code', 'document-diff', 'document-richtext', 'document-spreadsheet', 'document-text', 'documents', 'documents-alt', 'mortorboard', 'mortorboard-fill', 'patch-check-fll', 'patch-exclamation-fll', 'patch-minus-fll', 'patch-plus-fll', 'patch-question-fll', 'ticket-perferated', 'ticket-perferated-fill', 'wrench-adjustable-cricle'])
  for (const old of all) assert.ok(!bs.names.includes(old), `${old} is not a current icon`)
  // `microphone` was renamed before any npm release carried it (checked in 1.0.0-alpha .. alpha5): not a former name, recorded under skipped
  assert.deepEqual(bs.icons.find((i) => i.name === 'mic').formerNames, [])
  assert.deepEqual(bs.icons.find((i) => i.name === 'file').formerNames, ['document'])
  assert.deepEqual(bs.icons.find((i) => i.name === 'arrow-down-up').formerNames, ['arrow-up-down'])
  assert.deepEqual(bs.icons.find((i) => i.name === 'wrench-adjustable-circle').formerNames, ['wrench-adjustable-cricle'])
  assert.deepEqual(bs.icons.find((i) => i.name === 'columns-gap').formerNames, ['columns-gutters'])
  assert.match(skipped.find((r) => r.from === 'microphone').reason, /no published npm version/)
  assert.match(skipped.find((r) => r.from === 'diamond').reason, /current icon/)
  assert.deepEqual(bs.icons.find((i) => i.name === 'cloud-haze').formerNames, ['cloud-haze-1'])
  assert.deepEqual(bs.icons.find((i) => i.name === 'ticket-perforated-fill').formerNames, ['ticket-perferated-fill'])
  assert.equal(source.get('document'), 'release notes v1.0.0-alpha3')
  assert.equal(source.get('wrench-adjustable-cricle'), 'release notes v1.8.1')
  assert.deepEqual(skipped.map((r) => r.from).sort(), ['building', 'cloud-haze', 'contract', 'diamond', 'expand', 'graph-down', 'graph-up', 'microphone'])
  // the old names are found through the catalog data, the current icons never are former names
  for (const current of ['building', 'cloud-haze', 'graph-up', 'graph-down']) assert.ok(bs.names.includes(current) && !all.includes(current), current)
})

test('bootstrap metadata: a refresh never loses a vendored row or alias, every quoted sentence must still be in the release body, and the script does not reach the network from a test', () => {
  const vendored = bsVendored()
  assert.deepEqual(lostEntries(vendored, vendored), { lostRows: [], lostAliases: [] })
  const fewer = { ...vendored, renames: { rows: vendored.renames.rows.slice(1) }, aliases: { entries: { ...vendored.aliases.entries, mortorboard: 'elsewhere' } } }
  assert.equal(lostEntries(vendored, fewer).lostRows.length, 1)
  assert.deepEqual(lostEntries(vendored, fewer).lostAliases, [['mortorboard', 'mortarboard']])
  assert.deepEqual(lostEntries({}, vendored), { lostRows: [], lostAliases: [] })
  const bodies = new Map(RELEASE_NOTE_RENAMES.map((r) => [r.tag, RELEASE_NOTE_RENAMES.filter((x) => x.tag === r.tag).map((x) => x.quote).join('\n')]))
  assert.deepEqual(missingQuotes(RELEASE_NOTE_RENAMES, bodies), [])
  bodies.set('v1.7.0', 'nothing about it')
  assert.deepEqual(missingQuotes(RELEASE_NOTE_RENAMES, bodies).map((r) => r.from), ['cloud-haze-1', 'cloud-haze'])
  assert.deepEqual(missingQuotes(RELEASE_NOTE_RENAMES, new Map()).length, RELEASE_NOTE_RENAMES.length)
  const script = fs.readFileSync(path.join(ROOT, 'tools', 'packs', 'refresh-bootstrap-metadata.mjs'), 'utf8')
  assert.match(script, /lostEntries/)
  assert.match(script, /missingQuotes/)
  assert.match(script, /rename row\(s\) and .* alias\(es\) of the vendored file/)
})

test('bootstrap: the root class rule runs on the real files and refuses a file of another name', () => {
  const svgText = (name) => fs.readFileSync(path.join(bs.sourceDir, 'icons', `${name}.svg`), 'utf8')
  assert.doesNotThrow(() => bsAssertRootClass('heart', svgText('heart')))
  assert.throws(() => bsAssertRootClass('heart-fill', svgText('heart')), /expected "bi bi-heart-fill"/)
  assert.throws(() => bsAssertRootClass('heart', svgText('heart').replace('class="bi bi-heart"', 'class="bi-heart"')), /expected "bi bi-heart"/)
})

test('cli: check reports Bootstrap (icons, categories, twins, brand icons, former names, digit-leading names)', () => {
  const cli = path.join(ROOT, 'tools', 'cli.mjs')
  const out = execFileSync(process.execPath, [cli, 'check', '--pack', 'bootstrap'], { cwd: ROOT, encoding: 'utf8' })
  assert.match(out, /bootstrap: 2078 icons x 1 styles = 2078 ok \(3057 shapes, 0 secondary, 0 clipped, 0 rotated, 29 categories, 1 with a constant opacity, single style, 21 former names\)/)
  assert.match(out, /brand icons: 85 third-party logos \(trademarks; category brands\)/)
  assert.match(out, /twins: 701 outline\/fill pairs \(1402 icons\); 4 icons with "fill" in the name and no twin \(person-check-fill, person-dash-fill, person-lines-fill, person-x-fill\)/)
  assert.match(out, /digit-leading names: 41 \(identifiers get one leading underscore: 0-circle -> _0Circle\)/)
  assert.match(out, new RegExp(`naming: ${config.packs.join(', ')} have no colliding public names`))
})

// ---------------------------------------------------------------------------
// Material Symbols: the seventh pack (six fill styles, drawn on 960 with the origin 0 -960 and shown at 24, implicit fill, digit-leading names,
// categories and tags vendored from Google's metadata endpoint)
// ---------------------------------------------------------------------------

const mat = packs.find((p) => p.id === 'material')
const matMetaJson = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'material', 'pack.json'), 'utf8'))
const matVendored = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'material', 'metadata.json'), 'utf8')).upstream
const MAT_STYLES = ['outlined', 'outlined-fill', 'rounded', 'rounded-fill', 'sharp', 'sharp-fill']
// a Material source file, and the options the loader gives parseIcon for it
const matSvg = (body = '<path d="M0-960h960v960H0Z"/>', rootAttrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 -960 960 960"${rootAttrs}>${body}</svg>`
const MAT_OPTS = { pack: 'material', name: 'icon', style: 'outlined', size: 960, origin: { x: 0, y: -960 }, display: 24, defaultStrokeWidth: 1, isSecondary: () => false, implicitFill: materialAdapter.implicitFill }

test('material: pack.json pins the verified tarball; six fill styles, grid 960 with origin 0 -960, shown at 24, stems, per-family filled look, Apache-2.0 from two parties', () => {
  assert.ok(mat, 'material is a configured pack')
  const meta = matMetaJson()
  assert.deepEqual([meta.source.package, meta.source.version], ['@material-symbols/svg-400', '0.49.0'])
  assert.equal(meta.source.tarball, 'https://registry.npmjs.org/@material-symbols/svg-400/-/svg-400-0.49.0.tgz')
  assert.equal(meta.source.integrity, 'sha512-zXwn52xxfAqmmHdhiNmuP3qqHqr/xRp7XchR38Rfujk8kdx2jg4xmv9uLobU2nYHPMnaXew8eU3KadrdZqF2sA==')
  assert.doesNotThrow(() => validatePackMeta(meta, 'material'))
  assert.deepEqual(mat.styles.map((x) => [x.id, x.kind, x.duotone]), MAT_STYLES.map((id) => [id, 'fill', false]))
  assert.equal(mat.singleStyle, false)
  assert.deepEqual(mat.stems, { collection: 'MaterialSymbols', icon: 'MaterialSymbol', label: 'materialSymbol' })
  for (const id of MAT_STYLES) {
    assert.deepEqual(mat.sizeOf(id), { viewBox: 960, display: 24 }, id)
    assert.deepEqual(mat.originOf(id), { x: 0, y: -960 }, id)
    assert.equal(mat.isPartial(id), false, id)
    assert.equal(mat.countIn(id), 3945, id)
  }
  assert.equal(mat.hasViewBoxOrigin, true)
  assert.equal(mat.hasPartialStyle, false)
  assert.equal(mat.shapeOpacity, false)
  assert.deepEqual(mat.brandIcons, [])
  assert.deepEqual(mat.twinPairs, [])
  // the filled look is per family, with the outlined family as the answer when none was named
  assert.deepEqual(meta.looks, {
    filled: { family: { outlined: 'outlined-fill', rounded: 'rounded-fill', sharp: 'sharp-fill' }, default: 'outlined-fill' },
    outline: { family: { outlined: 'outlined', 'outlined-fill': 'outlined', rounded: 'rounded', 'rounded-fill': 'rounded', sharp: 'sharp', 'sharp-fill': 'sharp' }, default: 'outlined' },
  })
  // licence: Google's artwork, marella's package, both Apache-2.0, no credit required, the licence text of the package, the changes stated
  const l = meta.license
  assert.deepEqual([l.attribution, l.artwork, l.artworkAuthor, l.textFile], ['none', 'Apache-2.0', 'Google', 'LICENSE'])
  assert.deepEqual(l.packagedBy, { author: 'marella', url: 'https://github.com/marella/material-symbols', license: 'Apache-2.0' })
  assert.equal(attributionRequired(mat), false)
  assert.match(licenseText(mat), /Apache License\s+Version 2\.0, January 2004/)
  const notice = noticeText([mat], { subject: 'repository' })
  assert.match(notice, /Material Symbols is by Google \(https:\/\/fonts\.google\.com\/icons\)/)
  assert.match(notice, /a repackaging by marella \(https:\/\/github\.com\/marella\/material-symbols\)/)
  assert.match(notice, /Changes made: the SVG sources were converted mechanically/)
  assert.match(notice, /static vectors, not the variable font/)
  assert.equal(attributionLine(mat), 'Icons: Material Symbols by Google, licensed under Apache 2.0 (credit optional).')
  assert.equal(spdxExpression([mat]), '(MIT AND Apache-2.0)')
  // the pack-level names of the spec
  const names = packLevelNames(mat, config)
  assert.deepEqual([names.swift.collection, names.swift.enumName, names.swift.styleType, names.swift.initLabel, names.swift.initDecorative, names.swift.core], ['MaterialSymbols', 'MaterialSymbol', 'MaterialSymbolStyle', 'materialSymbol', 'decorativeMaterialSymbol', 'MaterialSymbolsCore'])
  assert.deepEqual(names.swift.products, Object.fromEntries(MAT_STYLES.map((id) => [id, `MaterialSymbols${pascal(id)}`])))
  assert.deepEqual(names.android.drawableModules, Object.fromEntries(MAT_STYLES.map((id) => [id, `material-drawable-${id}`])))
  assert.deepEqual(names.android.composeModules, Object.fromEntries(MAT_STYLES.map((id) => [id, `material-compose-${id}`])))
  assert.deepEqual([names.android.composeCoreModule, names.android.composePackage, names.android.drawablePrefix, names.web.npmName, names.web.symbolPrefix], ['material-compose-core', 'dev.iconkit.material.compose', 'material_', '@iconkit/icons-material', 'material-'])
})

test('material: the icons are the files (3,945 in six styles), and the names map back to the upstream file in every style', () => {
  assert.equal(mat.names.length, 3945)
  const upstream = [...materialAdapter.DIRS.map((dir) => dir)].flatMap((dir) => fs.readdirSync(path.join(mat.sourceDir, dir)).map((f) => `${dir}/${f}`))
  assert.equal(upstream.length, 3 * 7890)
  // every source file is the file of exactly one (icon, style), and the file the pack reads for (icon, style) is the one the name maps back to
  const seen = new Set()
  for (const style of MAT_STYLES) {
    for (const name of mat.names) {
      const file = path.relative(mat.sourceDir, materialAdapter.svgPath(mat.sourceDir, name, style))
      const [dir, base] = file.split('/')
      assert.equal(dir, style.replace(/-fill$/, ''), `${style}/${name}`)
      assert.equal(base, `${name.replace(/-/g, '_')}${style.endsWith('-fill') ? '-fill' : ''}.svg`, `${style}/${name}`)
      assert.equal(seen.has(file), false, file)
      seen.add(file)
      assert.equal(materialAdapter.sourceNameOf(name), name.replace(/-/g, '_'))
    }
  }
  assert.deepEqual([...seen].sort(), upstream.sort(), 'no source file is left out and none is read twice')
  for (const [name, file] of [['home', 'outlined/home.svg'], ['3d-rotation', 'outlined/3d_rotation.svg'], ['3d-rotation', 'sharp/3d_rotation-fill.svg'], ['format-color-fill', 'rounded/format_color_fill-fill.svg'], ['123', 'outlined/123.svg'], ['10k', 'rounded/10k-fill.svg']]) {
    const style = file.startsWith('outlined') || file.startsWith('rounded') || file.startsWith('sharp') ? `${file.split('/')[0]}${file.endsWith('-fill.svg') ? '-fill' : ''}` : null
    assert.equal(path.relative(mat.sourceDir, materialAdapter.svgPath(mat.sourceDir, name, style)), file)
  }
  // `format_color_fill` is an icon and `format_color_fill-fill.svg` its filled style: the suffix is unambiguous because no upstream name has a hyphen
  assert.ok(mat.names.includes('format-color-fill'))
  assert.deepEqual(mat.names.filter((n) => n.endsWith('-fill')), ['format-color-fill'], 'the one canonical name that ends in -fill is a drawing of a paint bucket, not a style')
  assert.equal(path.basename(materialAdapter.svgPath(mat.sourceDir, 'format-color-fill', 'outlined')), 'format_color_fill.svg')
  assert.equal(path.basename(materialAdapter.svgPath(mat.sourceDir, 'format-color-fill', 'outlined-fill')), 'format_color_fill-fill.svg')
  assert.equal(mat.has('home', 'rounded-fill'), true)
  assert.throws(() => mat.ir('home', 'nope'), /unknown style "nope"/)
})

test('material: kebab names: underscores become hyphens and nothing else; two upstream names that would collapse fail; a name the rule cannot read fails', () => {
  const { kebabOf, upstreamNames, isUpstreamName } = materialMeta
  assert.deepEqual(['home', '3d_rotation', '10k', '123', 'format_color_fill', 'arrow_back_ios_new'].map(kebabOf), ['home', '3d-rotation', '10k', '123', 'format-color-fill', 'arrow-back-ios-new'])
  const map = upstreamNames(['3d_rotation', 'home'])
  assert.deepEqual([...map], [['3d-rotation', '3d_rotation'], ['home', 'home']])
  // collapse: the same canonical name twice (the list given twice, or the hyphenated spelling next to the underscored one)
  assert.throws(() => upstreamNames(['a_b', 'a_b']), /collapse to the canonical name "a-b": "a_b" and "a_b"/)
  assert.throws(() => upstreamNames(['a_b', 'a-b']), /"a-b" is not lowercase letters, digits and single underscores/)
  for (const bad of ['', 'A_b', 'a__b', '_a', 'a_', 'a b', 'a-b', 'é', 'a.b']) {
    assert.equal(isUpstreamName(bad), false, bad)
    assert.throws(() => kebabOf(bad), /not lowercase letters, digits and single underscores/, bad)
  }
  // the real set: 3,945 upstream names give 3,945 canonical names, 67 of them start with a digit, and none of the upstream names has a hyphen
  const upstreamList = fs.readdirSync(path.join(mat.sourceDir, 'outlined')).filter((f) => !f.endsWith('-fill.svg')).map((f) => f.slice(0, -4))
  assert.equal(upstreamList.length, 3945)
  assert.equal(upstreamList.some((n) => n.includes('-')), false)
  const real = upstreamNames(upstreamList)
  assert.equal(real.size, 3945)
  assert.deepEqual([...real.keys()].sort(), mat.names)
  assert.equal(mat.names.filter(startsWithDigit).length, 67)
})

test('material: the implicit-fill rule fills a path of the source form, exactly, and only for this pack', () => {
  // the source form: no fill, no stroke -> filled with the tint colour, and the IR says fill: true like for an explicit fill
  const icon = parseIcon(matSvg(), MAT_OPTS)
  assert.deepEqual(icon.nodes, [{ tag: 'path', d: 'M0-960h960v960H0Z', fill: true, stroke: false, secondary: false }])
  const explicit = parseIcon(matSvg('<path fill="currentColor" d="M0-960h960v960H0Z"/>'), MAT_OPTS)
  assert.deepEqual(explicit.nodes, icon.nodes)
  assert.equal(JSON.stringify(Object.keys(icon.nodes[0])), JSON.stringify(Object.keys(explicit.nodes[0])))
  // an explicit paint is never overridden
  assert.deepEqual(parseIcon(matSvg('<path fill="currentColor" stroke="currentColor" d="M0-960h960v960H0Z"/>'), MAT_OPTS).nodes[0].stroke, true)
  assert.throws(() => parseIcon(matSvg('<path fill="none" d="M0-960h960v960H0Z"/>'), MAT_OPTS), /neither filled nor stroked/, 'fill="none" is paint: nothing')
  assert.throws(() => parseIcon(matSvg('<path d="M0-960h960v960H0Z"/>', ' fill="none"'), MAT_OPTS), /neither filled nor stroked/, 'a root fill="none" is paint: nothing')
  assert.throws(() => parseIcon(matSvg('<path fill="red" d="M0-960h960v960H0Z"/>'), MAT_OPTS), /unsupported fill "red"/)
  // a root that already says something about paint keeps the normal rules: a stroked root stays a stroke, never also a fill
  const stroked = parseIcon(matSvg('<path d="M0-960h960v960H0Z"/>', ' stroke="currentColor"'), { ...MAT_OPTS, defaultStrokeWidth: 1 })
  assert.deepEqual([stroked.nodes[0].fill, stroked.nodes[0].stroke], [false, true])
  const rootFilled = parseIcon(matSvg('<path d="M0-960h960v960H0Z"/>', ' fill="currentColor"'), MAT_OPTS)
  assert.equal(rootFilled.nodes[0].fill, true)
  // the rule is exact: anything else about the root or the shape is refused as an unpainted shape
  assert.throws(() => parseIcon(matSvg('<path d="M0-960h960v960H0Z"/>', ' class="x"'), MAT_OPTS), /neither filled nor stroked/, 'a class on the root (accepted by the IR as markup) is not the source form')
  assert.throws(() => parseIcon(matSvg('<path d="M0-960h960v960H0Z"/>', ' data-x="1"'), MAT_OPTS), /unsupported <svg> attribute "data-x"/)
  assert.throws(() => parseIcon(matSvg('<path d="M0-960h960v960H0Z" stroke-width="2"/>'), MAT_OPTS), /neither filled nor stroked/, 'an extra attribute on the shape: not the source form')
  assert.throws(() => parseIcon(matSvg('<path d="M0-960h960v960H0Z" fill-rule="evenodd"/>'), MAT_OPTS), /neither filled nor stroked/)
  assert.throws(() => parseIcon(matSvg('<circle cx="0" cy="-480" r="10"/>'), MAT_OPTS), /neither filled nor stroked/, 'only a <path> is implicitly filled')
  assert.throws(() => parseIcon(matSvg('<rect x="0" y="-960" width="10" height="10"/>'), MAT_OPTS), /neither filled nor stroked/)
  assert.throws(() => parseIcon(matSvg('<path d="M0-960h960v960H0Z"/>').replace('width="48" height="48"', 'width="24" height="24"'), MAT_OPTS), /neither filled nor stroked/, 'a root of another size is not the source form')
  assert.equal(materialAdapter.implicitFill({ tag: 'path', attrs: { d: 'M0 0' } }, { attrs: { ...materialAdapter.ROOT_ATTRIBUTES } }), true)
  assert.equal(materialAdapter.implicitFill({ tag: 'path', attrs: { d: 'M0 0' } }, { attrs: { ...materialAdapter.ROOT_ATTRIBUTES, extra: '1' } }), false)
  assert.equal(materialAdapter.implicitFill({ tag: 'path', attrs: { d: 'M0 0', id: 'a' } }, { attrs: { ...materialAdapter.ROOT_ATTRIBUTES } }), false)
  assert.equal(materialAdapter.implicitFill({ tag: 'g', attrs: {} }, { attrs: { ...materialAdapter.ROOT_ATTRIBUTES } }), false)
  // pack-scoped: without the hook (every other pack) the same file fails, whatever the pack's own options are
  const others = { solar: solarAdapter, lucide: lucideAdapter, heroicons: heroiconsAdapter, phosphor: phosphorAdapter, tabler: tablerAdapter, bootstrap: bootstrapAdapter }
  for (const [id, adapter] of Object.entries(others)) {
    assert.equal(adapter.implicitFill, undefined, `${id}: the adapter declares no implicit fill`)
    const pack = packs.find((p) => p.id === id)
    const style = pack.styles[0].id
    const box = pack.viewBoxOf(style)
    const unpainted = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 ${box} ${box}"><path d="M0 0h4v4z"/></svg>`
    assert.throws(
      () => parseIcon(unpainted, { pack: id, name: 'icon', style, size: box, defaultStrokeWidth: pack.meta.defaultStrokeWidth, isSecondary: adapter.isSecondary ?? (() => false), rootAttributes: adapter.rootAttributes }),
      /neither filled nor stroked/,
      id,
    )
  }
  assert.equal(typeof materialAdapter.implicitFill, 'function')
  // and without the hook, a Material-shaped file of the right box fails too
  const { implicitFill, ...noHook } = MAT_OPTS
  assert.throws(() => parseIcon(matSvg(), noHook), /neither filled nor stroked/)
  // loaded packs: every shape of every other pack is painted explicitly (their IR has fill or stroke on every shape, validated at load); material's are all fills
  const shapes = [...new Set(mat.names)].slice(0, 300).flatMap((n) => MAT_STYLES.flatMap((st) => mat.ir(n, st).nodes))
  assert.ok(shapes.every((sh) => sh.tag === 'path' && sh.fill === true && sh.stroke === false && sh.secondary === false))
})

test('material: every one of the 23,670 files is the one source form (one path, no paint attribute) and its IR is exactly that path, filled, with the origin', () => {
  let n = 0
  for (const style of MAT_STYLES) {
    for (const name of mat.names) {
      const text = mat.readSvg(name, style)
      materialAdapter.assertSourceMarkup(text, `${style}/${name}`)
      const d = /<path d="([^"]*)"\/>/.exec(text)[1]
      const icon = mat.ir(name, style)
      assert.deepEqual(icon.nodes, [{ tag: 'path', d, fill: true, stroke: false, secondary: false }], `${style}/${name}`)
      assert.equal(icon.size, 960)
      assert.deepEqual(viewBoxOrigin(icon), { x: 0, y: -960 })
      n += 1
    }
  }
  assert.equal(n, 23670)
  // the markup check refuses anything else
  const ok = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 -960 960 960"><path d="M0 0"/></svg>'
  assert.doesNotThrow(() => materialAdapter.assertSourceMarkup(ok, 'x'))
  for (const bad of [ok.replace('<path d="M0 0"/>', '<path fill="#000" d="M0 0"/>'), ok.replace('<path d="M0 0"/>', '<path d="M0 0"/><path d="M1 1"/>'), ok.replace('viewBox="0 -960 960 960"', 'viewBox="0 0 960 960"'), ok.replace(' width="48"', ''), ok.replace('<svg ', '<svg fill="none" ')]) {
    assert.throws(() => materialAdapter.assertSourceMarkup(bad, 'x'), /the file is not|root attributes/)
  }
})

test('material: the identifiers of every name and style are spelled by the one rule: spec examples, 67 digit-leading names, and no collision across the six styles', () => {
  const home = identifiers(mat, 'home', 'outlined-fill')
  assert.deepEqual(home, { name: 'home', style: 'outlined-fill', swift: { icon: 'home', style: 'outlinedFill', product: 'MaterialSymbolsOutlinedFill' }, android: { drawable: 'material_home_outlined_fill', composeObject: 'MaterialSymbols.OutlinedFill', composeName: 'Home' }, web: { data: 'homeOutlinedFill', component: 'HomeOutlinedFill', symbol: 'material-home-outlined-fill' } })
  const rot = identifiers(mat, '3d-rotation', 'outlined')
  assert.deepEqual([rot.swift.icon, rot.android.composeName, rot.android.drawable, rot.android.composeObject, rot.web.data, rot.web.component, rot.web.symbol], ['_3dRotation', '_3dRotation', 'material_3d_rotation_outlined', 'MaterialSymbols.Outlined', '_3dRotationOutlined', '_3dRotationOutlined', 'material-3d-rotation-outlined'])
  const k = identifiers(mat, '10k', 'sharp-fill')
  assert.deepEqual([k.swift.icon, k.android.composeName, k.android.drawable, k.web.data, k.web.component, k.web.symbol, k.swift.style], ['_10k', '_10k', 'material_10k_sharp_fill', '_10kSharpFill', '_10kSharpFill', 'material-10k-sharp-fill', 'sharpFill'])
  const n123 = identifiers(mat, '123', 'rounded')
  assert.deepEqual([n123.swift.icon, n123.android.composeName, n123.android.drawable, n123.web.data, n123.web.symbol], ['_123', '_123', 'material_123_rounded', '_123Rounded', 'material-123-rounded'])
  assert.deepEqual([camel('3d-rotation'), pascal('3d-rotation'), snake('3d-rotation'), flat('3d-rotation'), camel('10k'), pascal('123')], ['_3dRotation', '_3dRotation', '3d_rotation', '3drotation', '_10k', '_123'])
  assert.equal(fileStems(['3d-rotation']).get('3d-rotation'), '_3dRotation')
  const digits = mat.names.filter(startsWithDigit)
  assert.equal(digits.length, 67)
  assert.ok(digits.includes('123') && digits.includes('10k') && digits.includes('3d-rotation') && digits.includes('360'))
  // every form of every (name, style): valid identifiers, the digit rule applied exactly where an identifier would start with a digit
  const swiftKeywordFree = new Set()
  for (const style of MAT_STYLES) {
    for (const name of mat.names) {
      const ids = identifiers(mat, name, style)
      for (const [what, id] of [['swift', ids.swift.icon], ['compose', ids.android.composeName], ['web data', ids.web.data], ['web component', ids.web.component]]) {
        assert.match(id, /^[A-Za-z_][A-Za-z0-9_]*$/, `${what} ${style}/${name}`)
        assert.equal(id.startsWith('_'), startsWithDigit(name), `${what} ${style}/${name}`)
      }
      assert.match(ids.android.drawable, /^material_[a-z0-9_]+$/, `${style}/${name}`)
      assert.equal(ids.web.symbol, `material-${name}-${style}`)
      assert.equal(ids.android.drawable.includes('__'), false, `${style}/${name}`)
      swiftKeywordFree.add(swiftCase(name))
    }
  }
  assert.equal(swiftKeywordFree.size, 3945, 'the Swift case names are 3,945 different names')
  // collisions: inside one style (assertNoCollisions, run by loadPack) and across the six styles (assertNoCrossStyleCollisions, run by loadPack)
  assert.doesNotThrow(() => assertNoCollisions(mat.names, { pack: 'material' }))
  assert.doesNotThrow(() => assertNoCrossStyleCollisions(mat, mat.names))
  // the cross-style check fires on a real clash: with two styles whose ids join into one resource name (a-b + c  vs  a + b-c does not clash, a + b-c-d vs a-b + c-d does)
  const clash = { id: 'x', styles: [{ id: 'b-c' }, { id: 'c' }] }
  assert.throws(() => assertNoCrossStyleCollisions(clash, ['a', 'a-b']), /android drawable collision: a \(b-c\) and a-b \(c\) both become "x_a_b_c"/)
  assert.doesNotThrow(() => assertNoCrossStyleCollisions({ id: 'x', styles: [{ id: 'only' }] }, ['a', 'a-b']))
  assert.doesNotThrow(() => assertNoCrossStyleCollisions(clash, ['a']))
  // a single-style pack has nothing to check across
  assert.doesNotThrow(() => assertNoCrossStyleCollisions({ id: 'x', styles: [{ id: 's' }] }, ['a', 'a']))
})

test('material: the IR carries the viewBox origin, coordinates are not rewritten, and every other pack keeps an IR without one', () => {
  const home = mat.ir('home', 'outlined')
  assert.deepEqual(home.origin, { x: 0, y: -960 })
  assert.equal(home.size, 960)
  assert.equal(home.display, 24)
  assert.equal(viewBoxAttr(home), '0 -960 960 960')
  assert.equal(home.nodes[0].d, 'M220-180h150v-250h220v250h150v-390L480-765 220-570v390Zm-60 60v-480l320-240 320 240v480H530v-250H430v250H160Zm320-353Z', 'the path data is the source text, negative y included')
  // the standalone SVG keeps the origin and shows at 24
  assert.match(irToSvg(home, literalOptions(mat)), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="24" height="24" viewBox="0 -960 960 960" fill="none">/)
  // the origin is checked against the source: the viewBox must be exactly <origin> <size> <size>
  assert.throws(() => parseIcon(matSvg().replace('viewBox="0 -960 960 960"', 'viewBox="0 0 960 960"'), MAT_OPTS), /viewBox is "0 0 960 960", expected "0 -960 960 960"/)
  assert.throws(() => parseIcon(matSvg().replace('viewBox="0 -960 960 960"', 'viewBox="0 -960 960 960 "'), MAT_OPTS), /viewBox is/)
  assert.throws(() => parseIcon(matSvg(), { ...MAT_OPTS, origin: undefined }), /viewBox is "0 -960 960 960", expected "0 0 960 960"/, 'a pack without an origin refuses a source that has one')
  assert.throws(() => parseIcon(matSvg(), { ...MAT_OPTS, origin: { x: 0, y: -960.5 } }), /must be two integers/)
  // an origin of 0,0 is not recorded (the IR of the packs whose viewBox starts at 0 0 is what it always was), and validateIr refuses a recorded 0,0 or a fractional one
  const zero = parseIcon(matSvg('<path fill="currentColor" d="M0 0h4v4z"/>').replace('0 -960 960 960', '0 0 960 960'), { ...MAT_OPTS, origin: { x: 0, y: 0 } })
  assert.equal('origin' in zero, false)
  assert.deepEqual(viewBoxOrigin(zero), { x: 0, y: 0 })
  assert.equal(viewBoxAttr(zero), '0 0 960 960')
  assert.throws(() => validateIr({ ...zero, origin: { x: 0, y: 0 } }), /origin .* omitted when it is 0,0/)
  assert.throws(() => validateIr({ ...zero, origin: { x: 0.5, y: 0 } }), /must be two integers/)
  // a non-zero x as well as y
  const shifted = parseIcon(matSvg('<path fill="currentColor" d="M0 0h4v4z"/>').replace('0 -960 960 960', '-10 20 960 960'), { ...MAT_OPTS, origin: { x: -10, y: 20 } })
  assert.deepEqual(shifted.origin, { x: -10, y: 20 })
  assert.equal(viewBoxAttr(shifted), '-10 20 960 960')
  // a full-canvas clip is the canvas at the origin
  const clipped = (x, y) => matSvg(`<defs><clipPath id="c"><rect x="${x}" y="${y}" width="960" height="960"/></clipPath></defs><g clip-path="url(#c)"><path fill="currentColor" d="M0 0h4v4z"/></g>`)
  assert.equal(parseIcon(clipped(0, -960), MAT_OPTS).nodes.length, 1)
  assert.throws(() => parseIcon(clipped(0, 0), MAT_OPTS), /non-trivial clip-path/)
  // every other pack: no origin key in any IR, origin 0 0, the viewBox "0 0 <size> <size>"
  for (const pack of packs.filter((p) => p.id !== 'material')) {
    assert.equal(pack.hasViewBoxOrigin, false, pack.id)
    for (const style of pack.styles) {
      assert.deepEqual(pack.originOf(style.id), { x: 0, y: 0 }, `${pack.id}/${style.id}`)
      for (const name of pack.namesIn(style.id).slice(0, 150)) {
        const icon = pack.ir(name, style.id)
        assert.equal('origin' in icon, false, `${pack.id}/${style.id}/${name}`)
        assert.deepEqual(Object.keys(icon), ['pack', 'name', 'style', 'size', 'display', 'nodes'], `${pack.id}/${style.id}/${name}`)
        assert.equal(viewBoxAttr(icon), `0 0 ${icon.size} ${icon.size}`)
      }
    }
  }
  // pack.json: the origin is two integers, per pack or per style
  const meta = matMetaJson()
  for (const bad of [[0, -960], { x: 0 }, { x: 0, y: '-960' }, { x: 0.5, y: -960 }, { x: 0, y: -960, z: 1 }, null]) {
    assert.throws(() => validatePackMeta({ ...meta, viewBoxOrigin: bad }, 'material'), /"viewBoxOrigin" must be \{"x": <integer>, "y": <integer>\}/, JSON.stringify(bad))
    assert.throws(() => validatePackMeta({ ...meta, styles: meta.styles.map((x, i) => (i === 0 ? { ...x, viewBoxOrigin: bad } : x)) }, 'material'), /style "outlined": "viewBoxOrigin" must be/, JSON.stringify(bad))
  }
  assert.doesNotThrow(() => validatePackMeta({ ...meta, viewBoxOrigin: undefined }, 'material'))
  assert.deepEqual(styleViewBoxOrigin(meta, 'sharp'), { x: 0, y: -960 })
  assert.deepEqual(styleViewBoxOrigin({ ...meta, viewBoxOrigin: undefined, styles: meta.styles.map((x) => ({ ...x, viewBoxOrigin: { x: 1, y: 2 } })) }, 'sharp'), { x: 1, y: 2 })
  assert.deepEqual(styleViewBoxOrigin({ ...meta, viewBoxOrigin: undefined }, 'sharp'), { x: 0, y: 0 })
})

test('material: the packagedBy block of the licence is validated and appears in the notice only where it is set', () => {
  const meta = matMetaJson()
  for (const bad of [null, 'marella', { author: 'marella' }, { author: '', url: 'https://x.y/z', license: 'Apache-2.0' }, { author: 'm', url: 'http://x.y/z', license: 'Apache-2.0' }, { author: 'm', url: 'https://x.y/z', license: 'not valid' }, { author: 'm', url: 'https://x.y/z', license: 'MIT', extra: 1 }]) {
    assert.throws(() => validatePackMeta({ ...meta, license: { ...meta.license, packagedBy: bad } }, 'material'), /"license.packagedBy" must be/, JSON.stringify(bad))
  }
  assert.doesNotThrow(() => validatePackMeta({ ...meta, license: { ...meta.license, packagedBy: undefined } }, 'material'))
  // Solar names its packager too since the Solar NOTICE says truthfully who published the SVG files (Hakim Saoudi, MIT); the other five packs ship upstream's own package.
  for (const pack of packs.filter((p) => !['material', 'solar'].includes(p.id))) {
    assert.equal(pack.meta.license.packagedBy, undefined, pack.id)
    assert.doesNotMatch(noticeText([pack]), /repackaging by/, pack.id)
  }
  assert.match(noticeText([mat]), /a repackaging by marella/)
  assert.match(noticeText([packs.find((p) => p.id === 'solar')]), /a repackaging by Hakim Saoudi/)
})

test('material metadata: the endpoint response is read strictly, the Material Symbols rows are told from the legacy rows, categories get ids', () => {
  const { parseEndpoint, symbolRows, buildIconData, categoryId: matCategoryId, SYMBOL_FAMILIES, httpDate } = materialMeta
  const legacy = ['Material Icons', 'Material Icons Outlined', 'Material Icons Round', 'Material Icons Sharp', 'Material Icons Two Tone']
  const row = (name, extra = {}) => ({ name, version: 1, popularity: 5, codepoint: 1, unsupported_families: legacy, categories: ['UI actions'], tags: ['x'], sizes_px: [24], ...extra })
  const legacyRow = (name) => row(name, { unsupported_families: SYMBOL_FAMILIES, categories: ['action'] })
  const body = JSON.stringify({ host: 'h', families: [...legacy, ...SYMBOL_FAMILIES], icons: [row('home'), legacyRow('home'), legacyRow('only_old'), row('3d_rotation', { categories: ['Audio&Video'] })] })
  const json = parseEndpoint(`)]}'\n${body}`)
  assert.equal(json.icons.length, 4)
  assert.throws(() => parseEndpoint(body), /does not start with the \)\]\}' prefix/)
  assert.throws(() => parseEndpoint(`)]}'\n{not json`), /not JSON after the prefix/)
  assert.throws(() => parseEndpoint(`)]}'\n{"icons": 1}`), /no "icons" array/)
  assert.throws(() => parseEndpoint(`)]}'\n${JSON.stringify({ families: legacy, icons: [] })}`), /does not list the family "Material Symbols Outlined"/)
  const rows = symbolRows(json.icons)
  assert.deepEqual([...rows.keys()], ['home', '3d_rotation'], 'the legacy rows (home twice, only_old) are not symbol rows')
  assert.throws(() => symbolRows([row('a'), row('a')]), /two Material Symbols rows for "a"/)
  assert.throws(() => symbolRows([{ name: 'a' }]), /no unsupported_families/)
  // a partly supported row (only one of the three symbol families unsupported) is not a Material Symbols row
  assert.equal(symbolRows([row('a', { unsupported_families: ['Material Symbols Sharp'] })]).size, 0)
  const data = buildIconData(['3d_rotation', 'backup', 'home'], rows)
  assert.deepEqual(Object.keys(data.icons), ['3d_rotation', 'home'])
  assert.deepEqual(data.uncovered, ['backup'])
  assert.deepEqual(data.categories, { 'audio-and-video': { title: 'Audio&Video' }, 'ui-actions': { title: 'UI actions' } })
  assert.deepEqual(data.icons.home, { categories: ['UI actions'], tags: ['x'], popularity: 5 })
  assert.deepEqual(buildIconData(['home'], rows).notInPackage, ['3d_rotation'])
  assert.throws(() => buildIconData(['home'], new Map([['home', row('home', { categories: [] })]])), /categories must be a non-empty list/)
  assert.throws(() => buildIconData(['home'], new Map([['home', row('home', { tags: [1] })]])), /tags must be a list of strings/)
  assert.throws(() => buildIconData(['home', 'b'], new Map([['home', row('home', { categories: ['A B'] })], ['b', row('b', { categories: ['A-B'] })]])), /both become the id "a-b"/)
  for (const [title, id] of [['UI actions', 'ui-actions'], ['Audio&Video', 'audio-and-video'], ['Android', 'android'], ['Home', 'home'], ['Text', 'text']]) assert.equal(matCategoryId(title), id)
  assert.throws(() => matCategoryId(''), /is empty/)
  assert.throws(() => matCategoryId('!!'), /does not make a kebab-case id/)
  assert.equal(httpDate('Wed, 02 Dec 2026 06:39:04 GMT'), '2026-12-02')
  assert.throws(() => httpDate('yesterday'), /unreadable Date header/)
})

test('material metadata: tags are kept after four exact filters (case, own-name echo, generic words, unreadable text), and nothing else is dropped', () => {
  const { tagsOf, tagDrop, GENERIC_TAGS } = materialMeta
  assert.deepEqual(GENERIC_TAGS, ['symbol', 'icon', 'ui', 'ux', 'outline', 'outlined', 'filled', 'solid', 'stroke',
    'graphic', 'design', 'simple', 'sign', 'basic', 'glyph', 'clean', 'pictogram', 'modern', 'vector', 'flat', 'minimalist', 'isolated'])
  const home = tagsOf(['abode', 'building', 'filled', 'home', 'homepage', 'Home', 'icon', 'outline', 'real estate', 'solid', 'stroke', 'symbol', 'ui', 'ux'], 'home')
  assert.deepEqual(home.tags, ['abode', 'building', 'homepage', 'real estate'])
  assert.deepEqual(home.dropped, { unreadable: 0, generic: 8, echo: 2 })
  // style and format words, and the multi-word "<x> icon" tags
  for (const t of ['Graphic', 'design', 'Simple', 'sign', 'basic', 'glyph', 'clean', 'pictogram', 'modern', 'vector', 'flat', 'minimalist', 'isolated', 'app icon', 'web icon', 'mobile icon', 'ux icon', 'UI Icon']) assert.equal(tagDrop(t, 'x'), 'generic', t)
  // echo: the name spelled with spaces, or one word of it; a word of another icon's name is a tag
  assert.equal(tagDrop('arrow', 'arrow_left'), 'echo')
  assert.equal(tagDrop('arrow left', 'arrow_left'), 'echo')
  assert.equal(tagDrop('Left', 'arrow_left'), 'echo')
  assert.equal(tagDrop('arrows', 'arrow_left'), null)
  assert.equal(tagDrop('pointer', 'arrow_left'), null)
  // generic words are dropped in any case, and only those exact words ("outlines", "text", "line", "web" stay: they are subjects)
  for (const t of ['Symbol', 'ICON', 'Outline', 'Filled', 'Stroke']) assert.equal(tagDrop(t, 'x'), 'generic', t)
  for (const t of ['outlines', 'text', 'line', 'web', 'fill', 'symbols', 'icons', 'ui design', 'designer', 'signal', 'signs']) assert.equal(tagDrop(t, 'x'), null, t)
  // unreadable: a control character (a tag with newlines upstream) and UTF-8 read as Latin-1; readable non-English tags stay
  assert.equal(tagDrop('potential tags could relate to:\n\nmoving', 'moving'), 'unreadable')
  assert.equal(tagDrop('numaralandÄ±rma', 'x'), 'unreadable')
  assert.equal(tagDrop('sÄ±ralÄ± liste', 'x'), 'unreadable')
  assert.equal(tagDrop('', 'x'), 'unreadable')
  assert.equal(tagDrop('   ', 'x'), 'unreadable')
  for (const t of ['sạc', 'crèche', 'sáng tạo', 'plaît', '숫자 10', '⚖️']) assert.equal(tagDrop(t, 'x'), null, t)
  // case is folded and duplicates leave once, in order of first appearance
  assert.deepEqual(tagsOf(['iOS', 'phone', 'ios', 'Phone'], 'x').tags, ['ios', 'phone'])
  assert.deepEqual(tagsOf([], 'x'), { tags: [], dropped: { unreadable: 0, generic: 0, echo: 0 } })
})

test('catalogs: no tag of the Material catalog is a style or format word, and no catalog tag of any pack is an "<x> icon" tag', () => {
  // The other packs' tags are authored by their projects for a subject ("design" on a pen tool, "sign" on a signpost) and stay; Google's tag lists for
  // Material are the noisy ones, and only that pack's filter applies to the style words.
  const dir = path.join(ROOT, 'skills', 'icon-kit', 'catalog')
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
  assert.ok(files.length >= 7)
  for (const f of files) {
    const cat = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
    for (const row of cat.icons) {
      for (const tag of row[2] ?? []) {
        const t = String(tag).trim().toLowerCase()
        assert.doesNotMatch(t, materialMeta.GENERIC_TAG_SUFFIX, `${f} ${row[0]}: ${tag}`)
        if (f === 'material.json') assert.equal(materialMeta.GENERIC_TAGS.includes(t), false, `${f} ${row[0]}: ${tag}`)
      }
    }
  }
})

test('material metadata: the vendored file records its source and date, covers every package icon but backup, and the adapter reads it', () => {
  const v = matVendored()
  assert.equal(v.source.url, 'https://fonts.google.com/metadata/icons?key=material_symbols&incomplete=true')
  assert.equal(v.source.url, matMetaJson().metadataSource.url)
  assert.match(v.source.fetchedAt, /^\d{4}-\d{2}-\d{2}$/)
  assert.match(v.source.responseSha256, /^[0-9a-f]{64}$/)
  assert.ok(v.source.responseBytes > 1e6)
  assert.deepEqual([v.source.rows, v.source.symbolRows], [6143, 3944])
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'material', 'metadata.json'), 'utf8')).generatedBy, 'node tools/packs/refresh-material-metadata.mjs')
  assert.equal(Object.keys(v.icons).length, 3944)
  assert.equal(Object.keys(v.categories.ids).length, 17)
  // the one icon the endpoint does not cover: category "other", no tags, searchable by its name
  assert.deepEqual(v.uncategorized, { decision: v.uncategorized.decision, id: 'other', title: 'Other', names: ['backup'] })
  assert.match(v.uncategorized.decision, /category "other"/)
  const backup = mat.icons.find((i) => i.name === 'backup')
  assert.deepEqual([backup.category, backup.categories, backup.tags], ['other', ['other'], []])
  assert.equal(mat.categories.length, 18)
  assert.ok(mat.categories.includes('other') && mat.categories.includes('audio-and-video') && mat.categories.includes('ui-actions'))
  // every icon of the package is either vendored or uncategorized, and the vendored file lists nothing the package lacks
  const upstream = new Set(mat.names.map(materialAdapter.sourceNameOf))
  assert.deepEqual([...upstream].filter((u) => !(u in v.icons) && !v.uncategorized.names.includes(u)), [])
  assert.deepEqual(Object.keys(v.icons).filter((u) => !upstream.has(u)), [])
  assert.deepEqual(v.notInPackage.names, [])
  // tags: the adapter's tags are the vendored tags after the four filters, categories are the vendored ones
  for (const icon of mat.icons) {
    const u = materialAdapter.sourceNameOf(icon.name)
    const entry = v.icons[u]
    if (!entry) continue
    assert.deepEqual(icon.tags, materialMeta.tagsOf(entry.tags, u).tags, icon.name)
    assert.deepEqual(icon.categories.map((id) => v.categories.ids[id].title), entry.categories, icon.name)
    assert.deepEqual(icon.formerNames, [], icon.name)
    assert.equal(icon.category, icon.categories[0])
  }
  // generic words and unreadable tags are not in any icon's tags
  const allTags = new Set(mat.icons.flatMap((i) => i.tags))
  for (const t of materialMeta.GENERIC_TAGS) assert.equal(allTags.has(t), false, t)
  for (const t of allTags) assert.doesNotMatch(t, materialMeta.GENERIC_TAG_SUFFIX, t)
  for (const t of allTags) {
    assert.equal(t, t.toLowerCase())
    assert.equal(t, t.trim())
    assert.doesNotMatch(t, /[\u0000-\u001fÃÄÅ]/)
  }
  assert.deepEqual(mat.icons.find((i) => i.name === 'home').tags.slice(0, 6), ['abode', 'address', 'app', 'application--house', 'architecture', 'beginning'])
  assert.equal(mat.icons.find((i) => i.name === 'home').tags.includes('home'), false)
  // the pack has no former names, and says why
  assert.equal(mat.icons.reduce((n, i) => n + i.formerNames.length, 0), 0)
  assert.match(matMetaJson().formerNamesNote, /no rename history/)
  assert.deepEqual(materialMeta.UNCATEGORIZED, { id: 'other', title: 'Other' })
})

test('material metadata: a refresh never loses a vendored icon row or category, and the script does not reach the network from a test', () => {
  const { lostEntries: lost } = materialMeta
  const vendored = matVendored()
  assert.deepEqual(lost(vendored, vendored), { lostIcons: [], lostCategories: [] })
  const { home, ...rest } = vendored.icons
  assert.deepEqual(lost(vendored, { ...vendored, icons: rest }), { lostIcons: ['home'], lostCategories: [] })
  const { 'ui-actions': dropped, ...ids } = vendored.categories.ids
  assert.deepEqual(lost(vendored, { ...vendored, categories: { ids } }), { lostIcons: [], lostCategories: ['ui-actions'] })
  assert.deepEqual(lost({}, vendored), { lostIcons: [], lostCategories: [] })
  // a changed tag list or a new icon is not a loss
  assert.deepEqual(lost(vendored, { ...vendored, icons: { ...vendored.icons, home: { ...vendored.icons.home, tags: [] }, extra: vendored.icons.home } }), { lostIcons: [], lostCategories: [] })
  const script = fs.readFileSync(path.join(ROOT, 'tools', 'packs', 'refresh-material-metadata.mjs'), 'utf8')
  assert.match(script, /lostEntries/)
  assert.match(script, /icon row\(s\) and .* of the vendored file/)
  assert.match(script, /fetchedAt/)
  assert.match(script, /responseSha256/)
  // neither the adapter nor the pure helpers can reach the network
  for (const file of ['material.mjs', 'material-metadata.mjs']) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'tools', 'packs', file), 'utf8'), /fetch\(|node:https?|node:net|child_process/, file)
})

test('material: the adapter refuses data and files that do not match (styles, origin, directories, metadata)', (t) => {
  const meta = matMetaJson()
  const dir = path.join(ROOT, 'packs', 'material')
  const read = (m) => materialAdapter.readIcons(mat.sourceDir, { packDir: dir, meta: m })
  assert.equal(read(meta).length, 3945)
  assert.throws(() => read({ ...meta, styles: meta.styles.slice(1) }), /must have the styles outlined, outlined-fill/)
  assert.throws(() => read({ ...meta, styles: meta.styles.map((x, i) => (i === 0 ? { ...x, kind: 'stroke' } : x)) }), /every style must be kind "fill"/)
  assert.throws(() => read({ ...meta, styles: meta.styles.map((x, i) => (i === 0 ? { ...x, coverage: 'partial' } : x)) }), /every style must be kind "fill"/)
  assert.throws(() => read({ ...meta, viewBoxOrigin: { x: 0, y: 0 } }), /viewBox must be 960 with the origin 0 -960/)
  assert.throws(() => read({ ...meta, viewBox: 24 }), /viewBox must be 960/)
  // a metadata file that lacks an icon, or lists one the package does not have
  {
    const tmp = tempDir(t, 'iconkit-material-meta-')
    const vendored = JSON.parse(fs.readFileSync(path.join(dir, 'metadata.json'), 'utf8'))
    const write = (v) => fs.writeFileSync(path.join(tmp, 'metadata.json'), JSON.stringify(v))
    const readFrom = () => materialAdapter.readIcons(mat.sourceDir, { packDir: tmp, meta })
    const { home, ...icons } = vendored.upstream.icons
    write({ upstream: { ...vendored.upstream, icons } })
    assert.throws(readFrom, /home has no entry in metadata\.json and is not listed as uncategorized/)
    write({ upstream: { ...vendored.upstream, icons: { ...vendored.upstream.icons, not_an_icon: home } } })
    assert.throws(readFrom, /metadata\.json lists "not_an_icon", which is not an icon of the pinned package/)
    write({ upstream: { ...vendored.upstream, uncategorized: { ...vendored.upstream.uncategorized, names: ['backup', 'home'] } } })
    assert.throws(readFrom, /home is both vendored and listed as uncategorized/)
    write({ upstream: { ...vendored.upstream, source: undefined } })
    assert.throws(readFrom, /needs "upstream\.source"/)
    write({ upstream: { ...vendored.upstream, icons: { ...vendored.upstream.icons, home: { ...home, categories: ['Nope'] } } } })
    assert.throws(readFrom, /category title "Nope" is not in "categories\.ids"/)
    write(vendored)
    assert.equal(readFrom().length, 3945)
  }
})

test('cli: check reports Material (icons, styles, categories, digit-leading names, origin, sizes, no former names and why)', () => {
  const cli = path.join(ROOT, 'tools', 'cli.mjs')
  const out = execFileSync(process.execPath, [cli, 'check', '--pack', 'material'], { cwd: ROOT, encoding: 'utf8' })
  assert.match(out, /material: 3945 icons x 6 styles = 23670 ok \(23670 shapes, 0 secondary, 0 clipped, 0 rotated, 18 categories, 0 former names\)/)
  assert.match(out, /former names: none \(the npm package has no rename history/)
  assert.match(out, /digit-leading names: 67 \(identifiers get one leading underscore: 10k -> _10k\)/)
  assert.match(out, /viewBox origin: outlined 0 -960 960 960; outlined-fill 0 -960 960 960; .*; sharp-fill 0 -960 960 960/)
  assert.match(out, /sizes: outlined drawn on 960, shown at 24; .*; sharp-fill drawn on 960, shown at 24/)
  assert.match(out, new RegExp(`naming: ${config.packs.join(', ')} have no colliding public names`))
})

test('cli: an emitter that has not been taught the viewBox origin refuses Material by name and never draws it wrong; the other packs are not affected', async () => {
  const cli = path.join(ROOT, 'tools', 'cli.mjs')
  const { spawnSync } = await import('node:child_process')
  let refused = 0
  for (const target of ['apple', 'android', 'web', 'skill']) {
    const mod = await import(new URL(`../emit/${target}.mjs`, import.meta.url).href)
    const taught = (mod.supports ?? []).includes('viewBoxOrigin')
    if (taught) continue // the platform agent has taught it: its own tests cover the output
    const res = spawnSync(process.execPath, [cli, 'gen', '--only', target, '--pack', 'material'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 })
    assert.notEqual(res.status, 0, `${target}: gen --pack material must fail`)
    assert.match(res.stderr, new RegExp(`the ${target} emitter does not support material yet \\((viewBoxOrigin)\\)`), target)
    refused += 1
  }
  // every emitter keeps its other needs: material needs identifierStems, displaySize, fillOnly, digitNames besides the origin, all already supported
  for (const target of ['apple', 'android', 'web', 'skill']) {
    const mod = await import(new URL(`../emit/${target}.mjs`, import.meta.url).href)
    for (const need of ['identifierStems', 'styleSizes', 'displaySize', 'fillOnly', 'digitNames']) assert.ok(mod.supports.includes(need), `${target} supports ${need}`)
  }
  assert.ok(refused <= 4)
})
