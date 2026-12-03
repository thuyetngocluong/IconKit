// Foundation tests: the IR must cover every icon and render exactly like the
// upstream source. Run with `pnpm test`.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { displaySize, flattenShapes, hasSecondary, parseIcon, shapeToPathData, validateIr, viewBoxAttr, viewBoxOrigin } from '../lib/ir.mjs'
import { camel, identifiers, pascal, snake, swiftCase } from '../lib/naming.mjs'
import { loadConfig, loadPack } from '../lib/pack.mjs'
import { irToSvg, irToSvgBody } from '../lib/svg.mjs'
import { isSecondaryOpacity } from '../packs/phosphor.mjs'
import { isSecondary } from '../packs/solar.mjs'
import { isInvisibleBox, shapeOpacity } from '../packs/tabler.mjs'
import { OPACITY_ICONS as BS_OPACITY_ICONS, TRANSFORM_ICONS as BS_TRANSFORM_ICONS, assertRootClass, normalizeShape as bsNormalizeShape, rootClassOf, shapeOpacity as bsShapeOpacity } from '../packs/bootstrap.mjs'
import { parseXml } from '../lib/xml.mjs'
import { compareToUpstream, diffPixels, hasMask, literalOptions, referenceSvg, render } from './helpers/render.mjs'

const config = loadConfig()
const packs = []
for (const id of config.packs) packs.push(await loadPack(id))

test('xml: parses nested elements, attributes and entities', () => {
  const root = parseXml('<?xml version="1.0"?><!-- c --><svg a="1" b=\'x &amp; y\'><g><path d="M0 0"/></g><rect/></svg>')
  assert.equal(root.tag, 'svg')
  assert.deepEqual(root.attrs, { a: '1', b: 'x & y' })
  assert.equal(root.children.length, 2)
  assert.equal(root.children[0].children[0].attrs.d, 'M0 0')
  assert.throws(() => parseXml('<svg><g></svg>'), /mismatched/)
  assert.throws(() => parseXml('<svg>'), /unclosed/)
})

test('naming: conventions and keyword handling', () => {
  assert.equal(camel('cart-large-2'), 'cartLarge2')
  assert.equal(pascal('cart-large-2'), 'CartLarge2')
  assert.equal(snake('cart-large-2'), 'cart_large_2')
  assert.equal(swiftCase('import'), '`import`')
  assert.equal(swiftCase('heart'), 'heart')
  const ids = identifiers({ id: 'solar', styles: [{}, {}] }, 'cart-large-2', 'bold-duotone')
  assert.equal(ids.swift.product, 'SolarIconsBoldDuotone')
  assert.equal(ids.swift.style, 'boldDuotone')
  assert.equal(ids.android.drawable, 'solar_cart_large_2_bold_duotone')
  assert.equal(ids.android.composeObject, 'SolarIcons.BoldDuotone')
  assert.equal(ids.web.component, 'CartLarge2BoldDuotone')
  assert.equal(ids.web.data, 'cartLarge2BoldDuotone')
  assert.equal(ids.web.symbol, 'solar-cart-large-2-bold-duotone')
})

test('ir: shape geometry converts to exact path data', () => {
  const circle = shapeToPathData({ tag: 'circle', cx: '12', cy: '12', r: '10' })
  assert.equal(circle, 'M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z')
  const rect = shapeToPathData({ tag: 'rect', x: '2', y: '3', width: '10', height: '4' })
  assert.equal(rect, 'M2 3H12V7H2Z')
  const rounded = shapeToPathData({ tag: 'rect', width: '10', height: '10', rx: '2' })
  assert.match(rounded, /^M2 0H8A2 2 0 0 1 10 2V8A2 2 0 0 1 8 10H2A2 2 0 0 1 0 8V2A2 2 0 0 1 2 0Z$/)
})

for (const pack of packs) {
  test(`${pack.id}: every icon of every style parses into valid IR`, () => {
    assert.ok(pack.names.length > 0)
    let total = 0
    for (const style of pack.styles) {
      // A style of partial coverage has only the icons the pack reports for it.
      for (const name of pack.namesIn(style.id)) {
        const icon = pack.ir(name, style.id)
        const shapes = flattenShapes(icon)
        assert.ok(shapes.length > 0, `${style.id}/${name} has shapes`)
        if (style.kind === 'fill') {
          assert.ok(shapes.every((s) => s.fill && !s.stroke), `${style.id}/${name} is fill-only`)
        } else {
          // Stroke styles stroke every shape, except shapes an upstream inside-stroke mask resolved to a fill.
          // A shape may additionally be filled only where the source says fill="currentColor" on it (Lucide dots).
          const masked = hasMask(pack, name, style.id)
          // Only drawn shapes count: the masks and clip paths in <defs> carry fills of their own.
          const drawn = pack.readSvg(name, style.id).replace(/<(defs|mask|clipPath)\b[\s\S]*?<\/\1>/g, '')
          const sourceFills = (drawn.match(/<(?:path|circle|ellipse|rect|line|polyline|polygon)\b[^>]*\sfill="currentColor"/g) ?? []).length
          // A shape the source fills and explicitly un-strokes (Tabler: fill="currentColor" stroke="none") is a plain fill, not a stroked one.
          const sourceFillOnly = (drawn.match(/<(?:path|circle|ellipse|rect|line|polyline|polygon)\b[^>]*\sstroke="none"[^>]*\sfill="currentColor"|<(?:path|circle|ellipse|rect|line|polyline|polygon)\b[^>]*\sfill="currentColor"[^>]*\sstroke="none"/g) ?? []).length
          // A masked icon (Solar's inside-stroke masks) is stroke-only, or has shapes the mask resolved to a fill-only one: a shape that is
          // both filled and stroked is never a mask by-product (a source-filled shape, Lucide's dots, is only allowed in an unmasked icon).
          assert.ok(
            shapes.every((s) => (s.stroke ? !(masked && s.fill) : (masked || sourceFillOnly > 0) && s.fill)),
            `${style.id}/${name} is stroke-based`,
          )
          assert.equal(shapes.filter((s) => !s.stroke).length, masked ? shapes.filter((s) => !s.stroke).length : sourceFillOnly, `${style.id}/${name}: fill-only shapes are exactly the ones the source un-strokes`)
          if (!masked) assert.equal(shapes.filter((s) => s.fill).length, sourceFills, `${style.id}/${name}: filled shapes are exactly the ones the source fills`)
        }
        assert.ok(shapes.every((s) => !s.clip), `${style.id}/${name} needs no clip`)
        if (!style.duotone) assert.ok(shapes.every((s) => !s.secondary), `${style.id}/${name} has no secondary layer`)
        total += 1
      }
    }
    assert.equal(total, pack.styles.reduce((n, style) => n + pack.countIn(style.id), 0))
    // Full coverage is the default: only a style that says "partial" may have fewer icons than the pack.
    for (const style of pack.styles) assert.equal(pack.countIn(style.id) === pack.names.length, !pack.isPartial(style.id), `${pack.id}/${style.id}`)
  })

  test(`${pack.id}: metadata is complete`, () => {
    for (const icon of pack.icons) {
      assert.ok(icon.category, `${icon.name} has a category`)
      assert.ok(Array.isArray(icon.tags))
    }
    const former = pack.icons.flatMap((i) => i.formerNames)
    for (const old of former) assert.ok(!pack.names.includes(old), `former name ${old} is not also a current name`)
    assert.equal(new Set(former).size, former.length, 'a former name belongs to exactly one icon')
    for (const icon of pack.icons) {
      assert.equal(icon.categories[0], icon.category, `${icon.name}: categories[0] is the category`)
      assert.ok(icon.categories.every((c) => pack.categories.includes(c)))
    }
  })

  test(`${pack.id}: IR renders identically to the upstream source`, async () => {
    // Reference: the upstream file with only its CSS-variable duotone marker
    // made static, which is what the IR's literal mode expresses (referenceSvg).
    // Icons with a mask are deliberately rendered differently (see ir.mjs: maskToClip) and have their own test.
    const options = literalOptions(pack)
    const { worst, masked, checked } = await compareToUpstream(pack, (icon) => irToSvg(icon, options))
    assert.equal(checked + masked, pack.styles.reduce((n, style) => n + pack.countIn(style.id), 0))
    // The only tolerated differences are a handful of edge pixels on icons whose
    // upstream file wraps the artwork in a full-canvas clip path: the IR drops
    // that no-op clip, and the canvas edge anti-aliases slightly differently.
    const significant = worst.filter((w) => w.diff > 16)
    assert.deepEqual(significant, [], `${significant.length} icons differ visibly from source`)
    // Only icons that carry such a clip path may differ at all (a pack without any, like Lucide, must match exactly).
    const clipped = pack.styles.some((style) => pack.namesIn(style.id).some((name) => pack.readSvg(name, style.id).includes('<clipPath')))
    assert.ok(worst.length <= (clipped ? 12 : 0), `too many icons with edge differences: ${JSON.stringify(worst.slice(0, 20))}`)
    assert.ok(masked <= 3, `unexpected number of masked icons: ${masked}`)
  })

  test(`${pack.id}: masked icons render the intended inside stroke`, () => {
    const options = literalOptions(pack)
    for (const style of pack.styles) {
      for (const name of pack.namesIn(style.id)) {
        const icon = pack.ir(name, style.id)
        if (!hasMask(pack, name, style.id)) continue
        // Reference with the design intent made explicit: a white mask keeps the inside half of the stroke.
        const intended = referenceSvg(pack, name, style.id)
          .replace(/<mask([^>]*) fill="currentColor"/g, '<mask$1 fill="#fff"')
        const diff = diffPixels(render(intended), render(irToSvg(icon, options)), 24)
        assert.ok(diff <= 12, `${style.id}/${name}: ${diff} px differ from the intended render`)
      }
    }
  })
}

// Heroicons draws its four styles on three grids (24, 24, 20, 16): every icon is compared with its upstream file at the
// size the style is shown at (the helper's own size, 24/24/20/16 px) and at four times that.
const hero = packs.find((p) => p.id === 'heroicons')
const SIDES = { outline: 24, solid: 24, mini: 20, micro: 16 }

test('heroicons: all 316 x 4 icons render like the upstream file at each style\'s own size', async () => {
  assert.ok(hero, 'heroicons is a configured pack')
  const options = literalOptions(hero)
  for (const factor of [1, 4]) {
    const { checked, masked, worst } = await compareToUpstream(hero, (icon) => irToSvg(icon, options), { size: (style) => displaySize({ size: hero.viewBoxOf(style) }) * factor })
    assert.equal(checked, 316 * 4)
    assert.equal(masked, 0)
    assert.deepEqual(worst, [], `${worst.length} icons differ at x${factor}: ${JSON.stringify(worst.slice(0, 10))}`)
  }
})

test('heroicons: the IR of every icon carries its own style\'s viewBox, and the standalone SVG shows it at that size', () => {
  for (const style of hero.styles) {
    const side = SIDES[style.id]
    for (const name of hero.names) {
      const icon = hero.ir(name, style.id)
      assert.equal(icon.size, side, `${style.id}/${name}`)
      assert.equal(displaySize(icon), side, `${style.id}/${name}`)
      const svg = irToSvg(icon, literalOptions(hero))
      assert.ok(svg.includes(`width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"`), `${style.id}/${name}: ${svg.slice(0, 120)}`)
    }
  }
})

test('heroicons: paint matches the style kind (outline strokes at 1.5, solid/mini/micro fill)', () => {
  for (const name of hero.names) {
    for (const style of hero.styles) {
      const shapes = flattenShapes(hero.ir(name, style.id))
      if (style.id === 'outline') {
        // upstream's own outline/bold path has no stroke-linecap (a butt cap, as drawn); every other path is round
        assert.ok(shapes.every((s) => s.stroke && !s.fill && s.strokeWidth === undefined && s.strokeLinejoin === 'round' && (s.strokeLinecap === 'round' || name === 'bold')), `outline/${name}`)
      } else {
        assert.ok(shapes.every((s) => s.fill && !s.stroke), `${style.id}/${name}`)
      }
    }
  }
  assert.ok(hero.names.some((n) => flattenShapes(hero.ir(n, 'micro')).some((s) => s.tag === 'rect')), 'micro has a <rect>')
})

// ---------------------------------------------------------------------------
// Phosphor: drawn on 256, shown at 24; the secondary layer is a path with opacity="0.2" in the duotone weight and nowhere else
// ---------------------------------------------------------------------------

const phosphor = packs.find((p) => p.id === 'phosphor')

test('phosphor: all 1512 x 6 icons render exactly like the upstream file, at the display size and at a larger one', async () => {
  assert.ok(phosphor, 'phosphor is a configured pack')
  const options = literalOptions(phosphor)
  for (const px of [24, 96, 256]) {
    const { checked, masked, worst } = await compareToUpstream(phosphor, (icon) => irToSvg(icon, options), { size: px, tolerance: 0 })
    assert.equal(checked, 1512 * 6)
    assert.equal(masked, 0)
    assert.deepEqual(worst, [], `${worst.length} icons differ at ${px}px: ${JSON.stringify(worst.slice(0, 10))}`)
  }
})

test('phosphor: the literal duotone SVG carries the pack opacity on the secondary path and none elsewhere', () => {
  const options = literalOptions(phosphor)
  for (const name of phosphor.names) {
    const svg = irToSvg(phosphor.ir(name, 'duotone'), options)
    const count = (svg.match(/ opacity="0\.2"/g) ?? []).length
    assert.equal(count, phosphor.readSvg(name, 'duotone').includes('opacity="0.2"') ? 1 : 0, name)
    assert.equal((svg.match(/opacity/g) ?? []).length, count, `${name}: no other opacity`)
    for (const style of ['thin', 'light', 'regular', 'bold', 'fill']) assert.doesNotMatch(irToSvg(phosphor.ir(name, style), options), /opacity/)
  }
  // cssvar mode (web) turns the same layer into the custom-property form, with the 0.2 fallback
  const { body } = irToSvgBody(phosphor.ir('heart', 'duotone'), { ...options, mode: 'cssvar' })
  assert.match(body, /style="color:var\(--icon-secondary-color,currentColor\);opacity:var\(--icon-secondary-opacity,0\.2\)"/)
})

const PH = { pack: 'phosphor', name: 'icon', style: 'duotone', size: 256, display: 24, defaultStrokeWidth: 16, isSecondary: () => false, isSecondaryOpacity: (v) => isSecondaryOpacity(v, 'duotone') }
const ph = (body, root = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor"${root}>${body}</svg>`
const P = 'd="M0 0H4V4Z"'

test('phosphor: the opacity attribute is the secondary layer only when it is exactly opacity="0.2" on a shape of the duotone weight', () => {
  const icon = parseIcon(ph(`<path ${P} opacity="0.2"/><path ${P}/>`), PH)
  assert.equal(icon.nodes.length, 2)
  assert.equal(icon.nodes[0].secondary, true)
  assert.equal(icon.nodes[1].secondary, false)
  assert.equal(hasSecondary(icon), true)
  assert.equal(icon.size, 256)
  assert.equal(displaySize(icon), 24)
  // the secondary path may sit anywhere among the others, and a shape without it is a plain filled shape
  assert.equal(hasSecondary(parseIcon(ph(`<path ${P}/>`), PH)), false)
  assert.equal(parseIcon(ph(`<path ${P}/><path ${P} opacity="0.2"/>`), PH).nodes[1].secondary, true)

  // other values, spellings or an empty value
  for (const value of ['0.5', '0.20', '.2', '0.2 ', ' 0.2', '1', '0', '20%', '2e-1', 'inherit', '']) {
    assert.throws(() => parseIcon(ph(`<path ${P} opacity="${value}"/>`), PH), /unsupported opacity attribute/, JSON.stringify(value))
  }
  // the right value in a style that has no secondary layer
  for (const style of ['thin', 'light', 'regular', 'bold', 'fill']) {
    assert.throws(
      () => parseIcon(ph(`<path ${P} opacity="0.2"/>`), { ...PH, style, isSecondaryOpacity: (v) => isSecondaryOpacity(v, style) }),
      /unsupported opacity attribute "0\.2".*accepts opacity only as its exact secondary-layer marker/,
      style,
    )
  }
  // no hook at all (every other pack): any opacity is refused, even 0.2
  assert.throws(() => parseIcon(ph(`<path ${P} opacity="0.2"/>`), { ...PH, isSecondaryOpacity: undefined }), /unsupported opacity attribute "0\.2": this pack has no opacity rule/)
  // opacity on other elements or places is not the layer marker
  assert.throws(() => parseIcon(ph(`<g opacity="0.2"><path ${P}/></g>`), PH), /unsupported <g> attribute "opacity"/)
  assert.throws(() => parseIcon(ph(`<path ${P}/>`, ' opacity="0.2"'), PH), /unsupported <svg> attribute "opacity"/)
  assert.throws(() => parseIcon(ph(`<path ${P} fill-opacity="0.2"/>`), PH), /unsupported <path> attribute "fill-opacity"/)
  assert.throws(() => parseIcon(ph(`<path ${P} style="opacity:0.2"/>`), PH), /unsupported style attribute/)
  assert.throws(() => parseIcon(ph(`<circle cx="1" cy="1" r="1" opacity="0.5"/>`), PH), /unsupported opacity attribute "0\.5"/)
  // a second marker kind next to it is ambiguous
  const both = { ...PH, isSecondary }
  const marker = 'style="color: var(--solar-secondary-color, currentColor); opacity: var(--solar-secondary-opacity, 0.5)"'
  assert.throws(() => parseIcon(ph(`<path ${P} ${marker} opacity="0.2"/>`), both), /both a style and an opacity attribute/)
  assert.throws(() => parseIcon(ph(`<g ${marker}><path ${P} opacity="0.2"/></g>`), both), /nested secondary/)
})

test('phosphor: the adapter rule itself is exact', () => {
  assert.equal(isSecondaryOpacity('0.2', 'duotone'), true)
  for (const [value, style] of [['0.2', 'regular'], ['0.2', 'fill'], ['0.2', 'bold-duotone'], ['0.20', 'duotone'], ['.2', 'duotone'], [0.2, 'duotone'], [undefined, 'duotone'], ['0.2 ', 'duotone']]) {
    assert.equal(isSecondaryOpacity(value, style), false, `${JSON.stringify(value)} in ${style}`)
  }
  assert.equal(String(phosphor.meta.secondaryOpacity), '0.2', 'pack.json secondaryOpacity is the value the rule accepts')
})

test('phosphor: no shipped file of any weight carries an opacity outside the duotone secondary layer', () => {
  for (const style of phosphor.styles) {
    let withOpacity = 0
    for (const name of phosphor.names) {
      const text = phosphor.readSvg(name, style.id)
      const hits = text.match(/opacity="[^"]*"/g) ?? []
      withOpacity += hits.length
      for (const hit of hits) assert.equal(hit, 'opacity="0.2"', `${style.id}/${name}`)
    }
    assert.equal(withOpacity, style.duotone ? 1510 : 0, style.id)
  }
})

// ---------------------------------------------------------------------------
// Tabler: 5,525 outline + 1,056 filled icons (a style that covers only part of the icons)
// ---------------------------------------------------------------------------

const tabler = packs.find((p) => p.id === 'tabler')

test('tabler: all 5525 outline and 1056 filled icons render exactly like the upstream file, at the display size and at a larger one', async () => {
  assert.ok(tabler, 'tabler is a configured pack')
  const options = literalOptions(tabler)
  for (const px of [24, 96]) {
    const { checked, masked, worst } = await compareToUpstream(tabler, (icon) => irToSvg(icon, options), { size: px, tolerance: 0 })
    assert.equal(checked, 5525 + 1056)
    assert.equal(masked, 0)
    assert.deepEqual(worst, [], `${worst.length} icons differ at ${px}px: ${JSON.stringify(worst.slice(0, 10))}`)
  }
  // the comparison covers exactly the icons each style has, in both directions
  assert.equal(tabler.countIn('outline'), 5525)
  assert.equal(tabler.countIn('filled'), 1056)
  const filled = new Set(tabler.namesIn('filled'))
  assert.ok([...filled].every((name) => tabler.has(name, 'outline')), 'filled is a subset of outline')
})

test('tabler: every file starts with the invisible box, and the IR of every icon has dropped exactly that and nothing else', () => {
  const BOX = /^<svg\b[^>]*>\s*<path stroke="none" d="M0 0h24v24H0z" fill="none" \/>\s*</
  let files = 0
  for (const style of tabler.styles) {
    for (const name of tabler.namesIn(style.id)) {
      const text = tabler.readSvg(name, style.id)
      assert.match(text, BOX, `${style.id}/${name}`)
      assert.equal((text.match(/M0 0h24v24H0z/g) ?? []).length, 1, `${style.id}/${name}: one box only`)
      // every other drawn element of the source is a shape of the IR (one <path> each): nothing else was dropped
      const drawn = (text.match(/<path\b/g) ?? []).length - 1
      assert.equal(flattenShapes(tabler.ir(name, style.id)).length, drawn, `${style.id}/${name}`)
      files += 1
    }
  }
  assert.equal(files, 5525 + 1056)
})

test('tabler: the invisible-box rule is exact', () => {
  const box = { stroke: 'none', d: 'M0 0h24v24H0z', fill: 'none' }
  assert.equal(isInvisibleBox({ tag: 'path', attrs: box, first: true }), true)
  assert.equal(isInvisibleBox({ tag: 'path', attrs: { fill: 'none', d: 'M0 0h24v24H0z', stroke: 'none' }, first: true }), true, 'attribute order does not matter')
  for (const [what, shape] of [
    ['not the first child', { tag: 'path', attrs: box, first: false }],
    ['another element', { tag: 'rect', attrs: box, first: true }],
    ['another element (circle)', { tag: 'circle', attrs: box, first: true }],
    ['path data upper-case Z', { tag: 'path', attrs: { ...box, d: 'M0 0h24v24H0Z' }, first: true }],
    ['path data absolute', { tag: 'path', attrs: { ...box, d: 'M0 0H24V24H0z' }, first: true }],
    ['path data with spaces', { tag: 'path', attrs: { ...box, d: 'M0 0 h24 v24 H0z' }, first: true }],
    ['path data of another size', { tag: 'path', attrs: { ...box, d: 'M0 0h20v20H0z' }, first: true }],
    ['painted fill', { tag: 'path', attrs: { ...box, fill: 'currentColor' }, first: true }],
    ['stroked', { tag: 'path', attrs: { ...box, stroke: 'currentColor' }, first: true }],
    ['stroke attribute missing', { tag: 'path', attrs: { d: box.d, fill: 'none' }, first: true }],
    ['fill attribute missing', { tag: 'path', attrs: { d: box.d, stroke: 'none' }, first: true }],
    ['one more attribute', { tag: 'path', attrs: { ...box, opacity: '1' }, first: true }],
    ['one more attribute (class)', { tag: 'path', attrs: { ...box, class: 'x' }, first: true }],
    ['no attributes', { tag: 'path', attrs: {}, first: true }],
    ['first is missing', { tag: 'path', attrs: box }],
    ['first is truthy but not true', { tag: 'path', attrs: box, first: 1 }],
  ]) {
    assert.equal(isInvisibleBox(shape), false, what)
  }
})

const TAB = {
  pack: 'tabler',
  name: 'icon',
  style: 'outline',
  size: 24,
  defaultStrokeWidth: 2,
  isSecondary: () => false,
  isInvisibleShape: isInvisibleBox,
  shapeOpacity: (value) => shapeOpacity(value, 'outline'),
}
const TAB_ROOT = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
const tabSvg = (body, root = TAB_ROOT, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" ${root} class="icon"${extra}>${body}</svg>`
const BOX = '<path stroke="none" d="M0 0h24v24H0z" fill="none" />'
const LINE = '<path d="M4 4l16 16" />'
const parseTab = (body, options = {}, root) => parseIcon(tabSvg(body, root), { ...TAB, ...options })

test('tabler: the box is dropped only where the rule says; every other unpainted shape still fails', () => {
  const icon = parseTab(BOX + LINE)
  assert.equal(icon.nodes.length, 1)
  assert.deepEqual(icon.nodes[0], { tag: 'path', d: 'M4 4l16 16', fill: false, stroke: true, strokeLinecap: 'round', strokeLinejoin: 'round', secondary: false })
  assert.equal(parseTab('<path d="M0 0h24v24H0z" fill="none" stroke="none" />' + LINE).nodes.length, 1, 'attribute order')
  // refused: never dropped silently
  for (const [what, body] of [
    ['second child', LINE + BOX],
    ['twice', BOX + BOX + LINE],
    ['inside a group', `<g>${BOX}</g>` + LINE],
    ['after a <defs>', '<defs></defs>' + BOX + LINE],
    ['other data', '<path stroke="none" d="M0 0h24v24H0Z" fill="none" />' + LINE],
    ['another size', '<path stroke="none" d="M0 0h24v24H1z" fill="none" />' + LINE],
    ['an extra attribute', '<path stroke="none" d="M0 0h24v24H0z" fill="none" opacity="1" />' + LINE],
    ['an element that is not a path', '<rect stroke="none" width="24" height="24" fill="none" />' + LINE],
    ['an unpainted shape that is not the box', '<path stroke="none" d="M2 2h4v4H2z" fill="none" />' + LINE],
  ]) {
    assert.throws(() => parseTab(body), /neither filled nor stroked|unsupported|neither/, what)
  }
  // a box that DOES paint is a shape of the icon, never dropped
  for (const body of [
    '<path stroke="none" d="M0 0h24v24H0z" fill="currentColor" />',
    '<path d="M0 0h24v24H0z" fill="none" />', // inherits the root stroke
    '<path stroke="currentColor" d="M0 0h24v24H0z" fill="none" />',
  ]) {
    const kept = parseTab(body + LINE)
    assert.equal(kept.nodes.length, 2, body)
    assert.equal(kept.nodes[0].d, 'M0 0h24v24H0z', body)
  }
  // without the hook (every other pack) the box fails like any unpainted shape
  assert.throws(() => parseTab(BOX + LINE, { isInvisibleShape: undefined }), /neither filled nor stroked/)
  // the hook sees the element's own attributes, not what it inherits, and whether it is the root's first child
  const seen = []
  parseTab(BOX + LINE, { isInvisibleShape: (shape) => (seen.push(shape), isInvisibleBox(shape)) })
  assert.deepEqual(seen.map((s) => [s.tag, s.first]), [['path', true], ['path', false]])
  assert.deepEqual(seen[0].attrs, { stroke: 'none', d: 'M0 0h24v24H0z', fill: 'none' })
})

test('tabler: filled and stroked shapes come out of the IR as both; stroke="none" makes a plain fill', () => {
  // outline root strokes everything: fill="currentColor" on a path adds the fill
  const mixed = parseTab(BOX + '<path d="M12 12h.01" fill="currentColor" />').nodes[0]
  assert.equal(mixed.fill, true)
  assert.equal(mixed.stroke, true)
  assert.equal(mixed.strokeLinecap, 'round')
  const plain = parseTab(BOX + '<path d="M6 14h2v2h-2v-2" fill="currentColor" stroke="none" />').nodes[0]
  assert.deepEqual(plain, { tag: 'path', d: 'M6 14h2v2h-2v-2', fill: true, stroke: false, secondary: false })
  // the literal SVG paints both
  assert.match(irToSvg(parseTab(BOX + '<path d="M12 12h.01" fill="currentColor" />'), { defaultStrokeWidth: 2, secondaryOpacity: 0.5 }), /<path d="M12 12h\.01" fill="currentColor" stroke="currentColor"/)
  // the real pack: 68 shapes in 38 icons are both, 13 shapes in 13 icons are fill-only, nothing else in the outline style is filled
  let both = 0
  let fillOnly = 0
  const bothIcons = new Set()
  const fillOnlyIcons = new Set()
  for (const name of tabler.names) {
    for (const shape of flattenShapes(tabler.ir(name, 'outline'))) {
      if (shape.fill && shape.stroke) (both += 1, bothIcons.add(name))
      else if (shape.fill) (fillOnly += 1, fillOnlyIcons.add(name))
      else assert.equal(shape.stroke, true, name)
    }
  }
  assert.deepEqual([both, bothIcons.size, fillOnly, fillOnlyIcons.size], [68, 38, 13, 13])
  // filled: solid shapes only (the 16 explicit fill="currentColor" and the one fill-rule are the same thing as the root's fill)
  for (const name of tabler.namesIn('filled')) for (const shape of flattenShapes(tabler.ir(name, 'filled'))) assert.deepEqual([shape.fill, shape.stroke, shape.secondary], [true, false, false], name)
  assert.equal(tabler.ir('parking', 'filled').nodes.filter((s) => s.fillRule === 'evenodd').length, 1)
})

test('tabler: the one constant opacity (brand-parsinta, outline, ".5") is carried exactly; any other opacity is refused', () => {
  assert.equal(shapeOpacity('.5', 'outline'), 0.5)
  for (const [value, style] of [['0.5', 'outline'], ['.50', 'outline'], ['0.50', 'outline'], ['.5 ', 'outline'], [' .5', 'outline'], ['50%', 'outline'], ['1', 'outline'], ['0', 'outline'], ['.4', 'outline'], ['', 'outline'], [0.5, 'outline'], [undefined, 'outline'], ['.5', 'filled'], ['.5', 'bold']]) {
    assert.equal(shapeOpacity(value, style), undefined, `${JSON.stringify(value)} in ${style}`)
  }
  const icon = parseTab(BOX + LINE + '<path d="M21 12a9 9 0 0 0 -9 -9" opacity=".5" />')
  assert.equal(icon.nodes[0].opacity, undefined)
  assert.equal(icon.nodes[1].opacity, 0.5)
  assert.equal(icon.nodes[1].secondary, false)
  assert.equal(hasSecondary(icon), false)
  const svg = irToSvg(icon, { defaultStrokeWidth: 2, secondaryOpacity: 0.5 })
  assert.equal((svg.match(/opacity/g) ?? []).length, 1)
  assert.match(svg, /<path d="M21 12a9 9 0 0 0 -9 -9" stroke="currentColor"[^>]* opacity="0\.5"\/>/)
  for (const value of ['0.5', '.50', '0.50', '50%', '1', '0', '.4', '', '.5 ']) {
    assert.throws(() => parseTab(BOX + `<path d="M0 0h4" opacity="${value}" />`), /unsupported opacity attribute .*accepts opacity only as its one exact constant opacity/, JSON.stringify(value))
  }
  // the style is bound: the same value in the filled style is refused
  assert.throws(() => parseTab(BOX + '<path d="M0 0h4" opacity=".5" />', { style: 'filled', shapeOpacity: (v) => shapeOpacity(v, 'filled') }, 'fill="currentColor"'), /unsupported opacity attribute ".5"/)
  // no hook (every other pack, or Phosphor with a value that is not its marker): refused, with the pack's own message
  assert.throws(() => parseTab(BOX + '<path d="M0 0h4" opacity=".5" />', { shapeOpacity: undefined }), /this pack has no opacity rule/)
  assert.throws(() => parseTab(BOX + '<path d="M0 0h4" opacity=".5" />', { isSecondaryOpacity: () => false, shapeOpacity: undefined }), /accepts opacity only as its exact secondary-layer marker/)
  // not on a group, the root, fill-opacity or a style
  assert.throws(() => parseTab(BOX + '<g opacity=".5"><path d="M0 0h4" /></g>'), /unsupported <g> attribute "opacity"/)
  assert.throws(() => parseTab(BOX + LINE, {}, TAB_ROOT + ' opacity=".5"'), /unsupported <svg> attribute "opacity"/)
  assert.throws(() => parseTab(BOX + '<path d="M0 0h4" fill-opacity=".5" />'), /unsupported <path> attribute "fill-opacity"/)
  assert.throws(() => parseTab(BOX + '<path d="M0 0h4" style="opacity:.5" />'), /unsupported style attribute/)
  // never together with a secondary layer
  const marker = 'style="color: var(--solar-secondary-color, currentColor); opacity: var(--solar-secondary-opacity, 0.5)"'
  assert.throws(() => parseTab(BOX + `<path d="M0 0h4" ${marker} opacity=".5" />`, { isSecondary }), /both a style and an opacity attribute/)
  assert.throws(() => parseTab(BOX + `<g ${marker}><path d="M0 0h4" opacity=".5" /></g>`, { isSecondary }), /constant opacity on a shape of a secondary layer/)
  // a rule that returns something that is not a proper opacity is refused
  for (const bad of [0, 1, 2, -0.5, NaN]) assert.throws(() => parseTab(BOX + '<path d="M0 0h4" opacity=".5" />', { shapeOpacity: () => bad }), /not between 0 and 1/, String(bad))
  // validateIr guards the invariant for IRs built by hand
  const base = { pack: 't', name: 'x', style: 's', size: 24, display: 24, nodes: [{ tag: 'path', d: 'M0 0h4', fill: false, stroke: true, secondary: false, opacity: 0.5 }] }
  assert.doesNotThrow(() => validateIr(base))
  for (const bad of [0, 1, 1.5, -1]) assert.throws(() => validateIr({ ...base, nodes: [{ ...base.nodes[0], opacity: bad }] }), /shape opacity must be between 0 and 1/, String(bad))
  assert.throws(() => validateIr({ ...base, nodes: [{ ...base.nodes[0], secondary: true }] }), /cannot combine with a secondary layer/)
})

test('tabler: no shipped file has an opacity attribute except brand-parsinta (outline), whose IR has exactly one shape at 0.5', () => {
  const found = []
  for (const style of tabler.styles) for (const name of tabler.namesIn(style.id)) if (/\sopacity="/.test(tabler.readSvg(name, style.id))) found.push(`${style.id}/${name}`)
  assert.deepEqual(found, ['outline/brand-parsinta'])
  const shapes = flattenShapes(tabler.ir('brand-parsinta', 'outline'))
  assert.deepEqual(shapes.map((s) => s.opacity), [undefined, 0.5, undefined])
  for (const style of tabler.styles) {
    for (const name of tabler.namesIn(style.id)) {
      if (name === 'brand-parsinta' && style.id === 'outline') continue
      assert.ok(flattenShapes(tabler.ir(name, style.id)).every((s) => s.opacity === undefined), `${style.id}/${name}`)
    }
  }
})

test('tabler: a style that is not available is refused with a clear error, never as a missing file', () => {
  assert.throws(() => tabler.ir('a-b', 'filled'), /\[pack\] tabler: "a-b" does not exist in style "filled" \(it has: outline\)/)
  assert.throws(() => tabler.readSvg('a-b', 'filled'), /"a-b" does not exist in style "filled" \(it has: outline\)/)
  assert.throws(() => tabler.has('heart', 'bold'), /unknown style "bold"/)
  assert.equal(tabler.has('heart', 'filled'), true)
  assert.equal(tabler.has('a-b', 'filled'), false)
  assert.equal(tabler.has('no-such-icon', 'outline'), false)
  assert.doesNotThrow(() => tabler.ir('heart', 'filled'))
})

// ---------------------------------------------------------------------------
// Bootstrap Icons: the sixth pack (one fill style, drawn and shown on 16, names that may start with a digit)

const bootstrap = packs.find((p) => p.id === 'bootstrap')
const BS_ROOT = (name, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" class="bi bi-${name}" viewBox="0 0 16 16"${extra}>`
const BS = { pack: 'bootstrap', name: 'icon', style: 'regular', size: 16, display: 16, defaultStrokeWidth: 1, isSecondary: () => false }
const parseBs = (name, body, options = {}) =>
  parseIcon(`${BS_ROOT(name)}${body}</svg>`, { ...BS, name, normalizeShape: (shape) => bsNormalizeShape(shape, name), shapeOpacity: (v) => bsShapeOpacity(v, 'regular'), ...options })

test('bootstrap: all 2078 icons render exactly like the upstream file at the design size 16 and at four times that', async () => {
  assert.ok(bootstrap, 'bootstrap is a configured pack')
  const options = literalOptions(bootstrap)
  for (const px of [16, 64]) {
    // not one pixel differs, except opencollective: its fill-opacity=".4" is the IR's opacity="0.4", and the rasterizer rounds the two
    // alpha values one level apart (checked below with a tolerance of exactly one level, and not more)
    const others = bootstrap.names.filter((n) => n !== 'opencollective')
    const { checked, masked, worst } = await compareToUpstream(bootstrap, (icon) => irToSvg(icon, options), { size: px, tolerance: 0, names: others })
    assert.equal(checked, 2077)
    assert.equal(masked, 0)
    assert.deepEqual(worst, [], `${worst.length} icons differ at ${px}px: ${JSON.stringify(worst.slice(0, 10))}`)
    const one = await compareToUpstream(bootstrap, (icon) => irToSvg(icon, options), { size: px, tolerance: 1, names: ['opencollective'] })
    assert.deepEqual([one.checked, one.worst], [1, []], `opencollective at ${px}px`)
  }
})

test('bootstrap: the design size is 16 everywhere (viewBox 16, shown at 16), and the standalone SVG says so', () => {
  assert.deepEqual(bootstrap.sizeOf('regular'), { viewBox: 16, display: 16 })
  assert.equal(bootstrap.viewBoxOf('regular'), 16)
  for (const name of ['heart', 'heart-fill', '0-circle', '123', 'align-top', 'opencollective']) {
    const icon = bootstrap.ir(name, 'regular')
    assert.equal(icon.size, 16, name)
    assert.equal(displaySize(icon), 16, name)
    assert.match(irToSvg(icon, literalOptions(bootstrap)), /^<svg [^>]*width="16" height="16" viewBox="0 0 16 16"/, name)
  }
  for (const name of bootstrap.names) assert.equal(bootstrap.ir(name, 'regular').size, 16, name)
  // a file drawn on another grid is refused
  assert.throws(() => parseIcon(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" class="bi bi-x" viewBox="0 0 24 24"><path d="M0 0h4v4z"/></svg>`, { ...BS, name: 'x' }), /viewBox is "0 0 24 24", expected "0 0 16 16"/)
})

test('bootstrap: the root class is exactly "bi bi-<name>" of the file name; anything else stops the generator', () => {
  for (const name of bootstrap.names) assertRootClass(name, fs.readFileSync(path.join(bootstrap.sourceDir, 'icons', `${name}.svg`), 'utf8'))
  assert.equal(rootClassOf('0-circle'), 'bi bi-0-circle')
  const svg = (cls) => `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor"${cls === undefined ? '' : ` class="${cls}"`} viewBox="0 0 16 16"><path d="M0 0h4v4z"/></svg>`
  assert.doesNotThrow(() => assertRootClass('heart', svg('bi bi-heart')))
  for (const [what, cls] of [
    ['only the second class', 'bi-heart'],
    ['only the first class', 'bi'],
    ['another icon name', 'bi bi-heart-fill'],
    ['a longer name', 'bi bi-heart-half'],
    ['a prefix of the name', 'bi bi-hea'],
    ['a third class', 'bi bi-heart extra'],
    ['an extra leading class', 'x bi bi-heart'],
    ['the classes swapped', 'bi-heart bi'],
    ['two spaces', 'bi  bi-heart'],
    ['a trailing space', 'bi bi-heart '],
    ['upper case', 'Bi bi-heart'],
    ['another pack\'s class', 'lucide lucide-heart'],
    ['empty', ''],
  ]) assert.throws(() => assertRootClass('heart', svg(cls)), /root class is .*, expected "bi bi-heart"/, what)
  assert.throws(() => assertRootClass('heart', svg(undefined)), /root class is undefined, expected "bi bi-heart"/, 'no class attribute')
  assert.throws(() => assertRootClass('heart', '<g class="bi bi-heart"/>'), /root element is <g>/)
  // a digit-leading name keeps its canonical spelling in the class
  assert.doesNotThrow(() => assertRootClass('0-circle', svg('bi bi-0-circle')))
  assert.throws(() => assertRootClass('0-circle', svg('bi bi-_0-circle')), /expected "bi bi-0-circle"/)
})

test('bootstrap: align-top is the one flipped rect; its rule is exact and the IR carries the rect at x=6 y=3', () => {
  const flipped = '<rect width="4" height="12" rx="1" transform="matrix(1 0 0 -1 6 15)"/>'
  const icon = parseBs('align-top', flipped + '<path d="M1.5 2a.5.5 0 0 1 0-1z"/>')
  assert.equal(icon.nodes[0].tag, 'rect')
  assert.deepEqual([icon.nodes[0].x, icon.nodes[0].y, icon.nodes[0].width, icon.nodes[0].height, icon.nodes[0].rx], ['6', '3', '4', '12', '1'])
  assert.equal(icon.nodes[0].rotate, undefined)
  // the real file
  const real = bootstrap.ir('align-top', 'regular').nodes[0]
  assert.deepEqual([real.tag, real.x, real.y, real.width, real.height, real.rx], ['rect', '6', '3', '4', '12', '1'])
  // exact: another icon, another numbers, a missing or an extra attribute, another element
  const attrs = { width: '4', height: '12', rx: '1', transform: 'matrix(1 0 0 -1 6 15)' }
  assert.deepEqual(bsNormalizeShape({ tag: 'rect', attrs }, 'align-top'), { width: '4', height: '12', rx: '1', x: '6', y: '3' })
  for (const [what, shape, name] of [
    ['another icon', { tag: 'rect', attrs }, 'align-bottom'],
    ['another matrix', { tag: 'rect', attrs: { ...attrs, transform: 'matrix(1 0 0 -1 6 16)' } }, 'align-top'],
    ['a horizontal flip', { tag: 'rect', attrs: { ...attrs, transform: 'matrix(-1 0 0 1 6 15)' } }, 'align-top'],
    ['spacing', { tag: 'rect', attrs: { ...attrs, transform: 'matrix(1,0,0,-1,6,15)' } }, 'align-top'],
    ['another height', { tag: 'rect', attrs: { ...attrs, height: '11' } }, 'align-top'],
    ['an x attribute', { tag: 'rect', attrs: { ...attrs, x: '1' } }, 'align-top'],
    ['a missing rx', { tag: 'rect', attrs: { width: '4', height: '12', transform: attrs.transform } }, 'align-top'],
    ['a path', { tag: 'path', attrs }, 'align-top'],
    ['a plain rect', { tag: 'rect', attrs: { width: '4', height: '12', rx: '1' } }, 'align-top'],
  ]) assert.equal(bsNormalizeShape(shape, name), undefined, what)
  // without the rule (or for another file) the transform is refused by the IR, never passed through
  assert.throws(() => parseBs('align-bottom', flipped), /unsupported transform "matrix\(1 0 0 -1 6 15\)"/)
  assert.throws(() => parseBs('align-top', '<rect width="4" height="12" rx="1" transform="matrix(1 0 0 -1 6 16)"/>'), /unsupported transform/)
  assert.throws(() => parseBs('align-top', flipped, { normalizeShape: undefined }), /unsupported transform/)
  assert.throws(() => parseBs('x', '<path d="M0 0h4v4z" transform="matrix(1 0 0 -1 6 15)"/>'), /unsupported transform/)
})

test('bootstrap: the one constant opacity (opencollective, fill-opacity=".4") is carried exactly; any other opacity is refused', () => {
  assert.equal(bsShapeOpacity('.4', 'regular'), 0.4)
  for (const [value, style] of [['0.4', 'regular'], ['.40', 'regular'], ['.5', 'regular'], ['40%', 'regular'], ['', 'regular'], [' .4', 'regular'], [undefined, 'regular'], ['.4', 'bold']]) {
    assert.equal(bsShapeOpacity(value, style), undefined, `${JSON.stringify(value)} in ${style}`)
  }
  const icon = parseBs('opencollective', '<path fill-opacity=".4" d="M0 0h4v4z"/><path d="M5 5h4v4z"/>')
  assert.deepEqual(icon.nodes.map((n) => n.opacity), [0.4, undefined])
  assert.equal(hasSecondary(icon), false)
  const real = flattenShapes(bootstrap.ir('opencollective', 'regular'))
  assert.deepEqual(real.map((n) => n.opacity), [0.4, undefined])
  assert.match(irToSvg(bootstrap.ir('opencollective', 'regular'), literalOptions(bootstrap)), /<path d="[^"]*" fill="currentColor"[^>]* opacity="0\.4"\/>/)
  const d = 'M0 0h4v4z'
  assert.deepEqual(bsNormalizeShape({ tag: 'path', attrs: { d, 'fill-opacity': '.4' } }, 'opencollective'), { d, opacity: '.4' })
  for (const [what, shape, name] of [
    ['another icon', { tag: 'path', attrs: { d, 'fill-opacity': '.4' } }, 'github'],
    ['another value', { tag: 'path', attrs: { d, 'fill-opacity': '.5' } }, 'opencollective'],
    ['0.4', { tag: 'path', attrs: { d, 'fill-opacity': '0.4' } }, 'opencollective'],
    ['an extra attribute', { tag: 'path', attrs: { d, 'fill-opacity': '.4', 'fill-rule': 'evenodd' } }, 'opencollective'],
    ['a stroke', { tag: 'path', attrs: { d, 'fill-opacity': '.4', stroke: 'currentColor' } }, 'opencollective'],
    ['a circle', { tag: 'circle', attrs: { d, 'fill-opacity': '.4' } }, 'opencollective'],
    ['plain opacity', { tag: 'path', attrs: { d, opacity: '.4' } }, 'opencollective'],
  ]) assert.equal(bsNormalizeShape(shape, name), undefined, what)
  // everything else keeps being refused
  assert.throws(() => parseBs('github', '<path fill-opacity=".4" d="M0 0h4v4z"/>'), /unsupported <path> attribute "fill-opacity"/)
  assert.throws(() => parseBs('opencollective', '<path fill-opacity=".5" d="M0 0h4v4z"/>'), /unsupported <path> attribute "fill-opacity"/)
  // (a plain opacity=".4" is the same value, so the IR takes it; that no other file has one is the readIcons check of the previous test)
  assert.throws(() => parseBs('opencollective', '<path opacity="0.4" d="M0 0h4v4z"/>'), /unsupported opacity attribute "0.4"/)
  assert.throws(() => parseBs('opencollective', '<path fill-opacity=".4" d="M0 0h4v4z"/>', { normalizeShape: undefined }), /unsupported <path> attribute "fill-opacity"/)
  assert.throws(() => parseBs('x', '<g opacity=".4"><path d="M0 0h4v4z"/></g>'), /unsupported <g> attribute "opacity"/)
})

test('bootstrap: no shipped file has a transform or an opacity attribute except align-top and opencollective; no file has a stroke', () => {
  const found = { transform: [], opacity: [], stroke: [], style: [], other: [] }
  for (const name of bootstrap.names) {
    const text = bootstrap.readSvg(name, 'regular')
    if (/\stransform="/.test(text)) found.transform.push(name)
    if (/\s(?:fill-|stroke-)?opacity="/.test(text)) found.opacity.push(name)
    if (/\sstroke/.test(text)) found.stroke.push(name)
    if (/\sstyle="/.test(text)) found.style.push(name)
    if (/<(?!\/?(?:svg|path|rect|circle)[\s>/])[a-z]/i.test(text)) found.other.push(name)
  }
  assert.deepEqual(found, { transform: ['align-top'], opacity: ['opencollective'], stroke: [], style: [], other: [] })
  assert.deepEqual(BS_TRANSFORM_ICONS, found.transform)
  assert.deepEqual(BS_OPACITY_ICONS, found.opacity)
  for (const name of bootstrap.names) {
    const shapes = flattenShapes(bootstrap.ir(name, 'regular'))
    assert.ok(shapes.length > 0 && shapes.every((s) => s.fill && !s.stroke && !s.rotate && !s.clip && !s.secondary), name)
    if (name !== 'opencollective') assert.ok(shapes.every((s) => s.opacity === undefined), name)
  }
  assert.deepEqual(['path', 'rect', 'circle'].map((tag) => bootstrap.names.reduce((n, name) => n + (bootstrap.readSvg(name, 'regular').match(new RegExp(`<${tag}[\\s/]`, 'g')) ?? []).length, 0)), [3053, 2, 2])
  assert.equal(bootstrap.names.reduce((n, name) => n + flattenShapes(bootstrap.ir(name, 'regular')).length, 0), 3057)
  assert.equal(bootstrap.names.reduce((n, name) => n + (bootstrap.readSvg(name, 'regular').match(/fill-rule="evenodd"/g) ?? []).length, 0), 429)
})

// ---------------------------------------------------------------------------
// Material Symbols: six fill styles drawn on 960 with the viewBox origin 0 -960 and shown at 24; the source has no fill attribute
// ---------------------------------------------------------------------------

const material = packs.find((p) => p.id === 'material')
const MATERIAL_STYLES = ['outlined', 'outlined-fill', 'rounded', 'rounded-fill', 'sharp', 'sharp-fill']

// The whole set (3,945 x 6 = 23,670 icons, two renders each) is about 15 s for the two sizes on the development machine (measured 29 s for three
// sizes while other work ran on the machine): it stays in the normal suite instead of being split out.
test('material: all 3945 x 6 icons render exactly like the upstream file (black default fill, origin 0 -960), at the display size and at 10x', async () => {
  assert.ok(material, 'material is a configured pack')
  const options = literalOptions(material)
  for (const px of [24, 240]) {
    const { checked, masked, worst } = await compareToUpstream(material, (icon) => irToSvg(icon, options), { size: px, tolerance: 0 })
    assert.equal(checked, 3945 * 6)
    assert.equal(masked, 0)
    assert.deepEqual(worst, [], `${worst.length} icons differ at ${px}px: ${JSON.stringify(worst.slice(0, 10))}`)
  }
})

test('material: the render parity notices a wrong origin (the comparison is not blind to the viewBox)', async () => {
  const options = literalOptions(material)
  const wrongOrigin = (icon) => irToSvg(icon, options).replace('viewBox="0 -960 960 960"', 'viewBox="0 0 960 960"')
  const { checked, worst } = await compareToUpstream(material, (icon) => wrongOrigin(icon), { size: 48, tolerance: 0, names: ['home', 'settings', 'favorite'], styles: ['outlined', 'sharp-fill'] })
  assert.equal(checked, 6)
  assert.equal(worst.length, 6, 'a viewBox that starts at 0 0 shifts the drawing out of the picture: every icon differs')
  const shifted = (icon) => irToSvg(icon, options).replace('viewBox="0 -960 960 960"', 'viewBox="0 -940 960 960"')
  assert.equal((await compareToUpstream(material, shifted, { size: 48, tolerance: 0, names: ['home'], styles: ['outlined'] })).worst.length, 1)
})

test('material: every standalone SVG says viewBox="0 -960 960 960" and is shown at 24; the grid, the origin and the display size are three separate facts', () => {
  const options = literalOptions(material)
  for (const style of MATERIAL_STYLES) {
    for (const name of material.namesIn(style)) {
      const icon = material.ir(name, style)
      assert.equal(icon.size, 960, `${style}/${name}`)
      assert.equal(displaySize(icon), 24, `${style}/${name}`)
      assert.deepEqual(viewBoxOrigin(icon), { x: 0, y: -960 }, `${style}/${name}`)
      assert.equal(viewBoxAttr(icon), '0 -960 960 960')
      assert.ok(irToSvg(icon, options).startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 -960 960 960" fill="none"><path d="'), `${style}/${name}`)
    }
  }
  // a viewBox-only SVG (no width/height) keeps the origin too
  assert.match(irToSvg(material.ir('home', 'rounded'), { ...literalOptions(material), width: null, height: null }), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 -960 960 960" fill="none">/)
})

test('material: the origin and the implicit fill change nothing for the other packs: the same IR, the same standalone SVG', () => {
  for (const pack of packs.filter((p) => p.id !== 'material')) {
    const options = literalOptions(pack)
    const style = pack.styles[0].id
    for (const name of pack.namesIn(style).slice(0, 25)) {
      const icon = pack.ir(name, style)
      assert.equal(icon.origin, undefined, `${pack.id}/${name}`)
      assert.match(irToSvg(icon, options), new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" width="${displaySize(icon)}" height="${displaySize(icon)}" viewBox="0 0 ${icon.size} ${icon.size}"`), `${pack.id}/${name}`)
    }
  }
})
