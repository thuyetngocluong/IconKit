// Apple target tests: run `node --test tools/test/apple.test.mjs`.
// Generates first (idempotent), then verifies the committed output.

import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { identifiers, packLevelNames, swiftCase } from '../lib/naming.mjs'
import { loadConfig, loadPack } from '../lib/pack.mjs'
import { irToSvg } from '../lib/svg.mjs'
import { noticeText } from '../lib/notice.mjs'
import { assetNames, assetSymbol } from '../emit/apple/assets.mjs'
import { compareToUpstream, literalOptions } from './helpers/render.mjs'
import { consumerCommand } from './helpers/consumer.mjs'
import { tempDir } from './helpers/tmp.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
execFileSync('node', ['tools/cli.mjs', 'gen', '--only', 'apple'], { cwd: root, stdio: 'pipe' })

const config = loadConfig()
const sources = path.join(root, 'apple/Sources')

// What each pack is known to produce. A new pack adds one row; every test below runs for every configured pack.
const EXPECT = {
  solar: { icons: 1692, imagesets: 10152, renamed: { 'file-image': 'file-image-icon' }, keywords: ['repeat', 'case', 'import', 'export', 'subscript'], backticked: ['repeat', 'case', 'import', 'subscript'], sample: 9, former: 55, both: 0 },
  heroicons: { icons: 316, imagesets: 1264, renamed: {}, keywords: [], backticked: [], sample: 1, former: 128, both: 0 },
  phosphor: { icons: 1512, imagesets: 9072, renamed: { 'file-image': 'file-image-icon' }, keywords: ['repeat'], backticked: ['repeat'], sample: 9, former: 17, both: 0 },
  tabler: { icons: 5525, imagesets: 6581, renamed: {}, keywords: ['repeat', 'switch', 'protocol', 'subscript'], backticked: ['repeat', 'switch', 'protocol', 'subscript'], sample: 25, former: 197, both: 68 },
  lucide: { icons: 2151, imagesets: 2151, renamed: { 'book-image': 'book-image-icon', 'file-image': 'file-image-icon' }, keywords: ['repeat', 'import', 'subscript'], backticked: ['repeat', 'import', 'subscript'], sample: 1, former: 314, both: 29 },
  material: { icons: 3945, imagesets: 23670, renamed: { 'hide-image': 'hide-image-icon' }, keywords: ['repeat', 'extension', 'public', 'subscript', 'switch'], backticked: ['repeat', 'extension', 'public', 'subscript', 'switch'], sample: 40, former: 0, both: 0 },
  bootstrap: { icons: 2078, imagesets: 2078, renamed: { 'file-earmark-image': 'file-earmark-image-icon', 'file-image': 'file-image-icon' }, keywords: [], backticked: [], sample: 1, former: 21, both: 0 },
}
const readText = (file) => fs.readFileSync(file, 'utf8')

for (const packId of config.packs) {
  const pack = await loadPack(packId)
  const expect = EXPECT[packId]
  const single = pack.singleStyle
  const Pack = packId[0].toUpperCase() + packId.slice(1)
  const names = packLevelNames(pack, config).swift // module, type and label spellings: <Pack>Icons / <Pack>Icon / the pack id unless pack.json sets identifier stems
  const { enumName, styleType, initLabel, initDecorative, uiKitFactory } = names
  const dirFor = (style) => path.join(sources, identifiers(pack, pack.names[0], style.id).swift.product)
  const coreDir = single ? dirFor(pack.styles[0]) : path.join(sources, names.core)
  const assets = assetNames(pack.names)
  const catalog = (style) => path.join(dirFor(style), 'Resources/Assets.xcassets')
  const svgFile = (style, name) => path.join(catalog(style), `${assets.get(name)}.imageset`, `${assets.get(name)}.svg`)
  const enumFile = path.join(coreDir, `${enumName}.swift`)
  const apiFile = path.join(coreDir, single ? `${enumName}Image.swift` : `${styleType}.swift`)
  const t = (title) => `${packId}: ${title}`
  const partial = names.partial // partial style id -> { enumName, styleType }: Tabler filled

  test(t('expected counts are known'), () => {
    assert.ok(expect, `add an EXPECT row for ${packId}`)
    assert.equal(pack.names.length, expect.icons)
  })

  test(t('catalog holds exactly names x styles imagesets'), () => {
    let total = 0
    for (const style of pack.styles) {
      const entries = fs.readdirSync(catalog(style)).filter((e) => e.endsWith('.imageset')).sort()
      assert.deepEqual(entries, pack.namesIn(style.id).map((n) => `${assets.get(n)}.imageset`).sort(), style.id)
      total += entries.length
    }
    assert.equal(total, pack.styles.reduce((sum, s) => sum + pack.namesIn(s.id).length, 0))
    assert.equal(total, expect.imagesets)
  })

  test(t('every Contents.json is valid, vector-preserving and template'), () => {
    for (const style of pack.styles) {
      const top = JSON.parse(readText(path.join(catalog(style), 'Contents.json')))
      assert.deepEqual(top.info, { author: 'xcode', version: 1 })
      for (const name of pack.namesIn(style.id)) {
        const asset = assets.get(name)
        const dir = path.join(catalog(style), `${asset}.imageset`)
        assert.deepEqual(fs.readdirSync(dir).sort(), ['Contents.json', `${asset}.svg`].sort())
        const c = JSON.parse(readText(path.join(dir, 'Contents.json')))
        assert.deepEqual(c.images, [{ filename: `${asset}.svg`, idiom: 'universal' }])
        assert.equal(c.properties['preserves-vector-representation'], true)
        assert.equal(c.properties['template-rendering-intent'], 'template')
      }
    }
  })

  test(t('every SVG equals the IR serialization and renders like the upstream source'), async () => {
    const options = { ...literalOptions(pack), mode: 'literal' }
    for (const style of pack.styles) {
      for (const name of pack.namesIn(style.id)) {
        assert.equal(readText(svgFile(style, name)), irToSvg(pack.ir(name, style.id), options) + '\n', `${style.id}/${name}`)
      }
    }
    let checked = 0
    const worst = []
    for (const style of pack.styles) {
      // every `sample`-th icon of the icons the style has (a partial style has fewer than the pack)
      const subset = pack.namesIn(style.id).filter((_, i) => i % expect.sample === 0)
      const r = await compareToUpstream(
        pack,
        (icon, name, styleId) => readText(svgFile(pack.styles.find((x) => x.id === styleId), name)),
        { size: 48, tolerance: 16, names: subset, styles: [style.id] },
      )
      checked += r.checked
      worst.push(...r.worst)
    }
    assert.ok(checked > 0)
    for (const w of worst) assert.ok(w.diff <= 6, `${w.icon}: ${w.diff} pixels differ from upstream`)
    if (single) assert.deepEqual(worst, [], 'a single-style pack is rendered pixel-identical to upstream')
  })

  test(t('every SVG is drawn on its style\'s grid and sized at its design size'), () => {
    for (const style of pack.styles) {
      const { viewBox, display } = pack.sizeOf(style.id)
      const { x, y } = pack.originOf(style.id) // 0 0 except Material Symbols (0 -960): the SVG keeps the source's viewBox, coordinates are never rewritten
      for (const name of pack.namesIn(style.id)) {
        const head = readText(svgFile(style, name)).match(/^<svg [^>]*>/)[0]
        assert.ok(head.includes(` width="${display}" height="${display}" viewBox="${x} ${y} ${viewBox} ${viewBox}"`), `${style.id}/${name}: ${head}`)
      }
    }
  })

  test(t('no SVG contains var( (Xcode ignores CSS variables)'), () => {
    for (const style of pack.styles) {
      for (const name of pack.namesIn(style.id)) assert.ok(!readText(svgFile(style, name)).includes('var('), `${style.id}/${name}`)
    }
  })

  test(t('opacity: duotone SVGs carry a literal secondary opacity, other styles none'), () => {
    for (const style of pack.styles) {
      let withOpacity = 0
      const opacity = new RegExp(`opacity="${pack.meta.secondaryOpacity}"`)
      for (const name of pack.namesIn(style.id)) if (opacity.test(readText(svgFile(style, name)))) withOpacity += 1
      if (style.duotone) assert.ok(withOpacity > 1000, `${style.id}: ${withOpacity}`)
      else assert.equal(withOpacity, 0, style.id)
    }
  })

  test(t('filled-and-stroked shapes keep both paints in the SVG'), () => {
    let both = 0
    for (const name of pack.names) {
      for (const el of readText(svgFile(pack.styles[0], name)).matchAll(/<(?:circle|path|rect|ellipse)\b[^>]*>/g)) {
        if (/fill="currentColor"/.test(el[0]) && /stroke="currentColor"/.test(el[0])) both += 1
      }
    }
    assert.equal(both, expect.both)
  })

  test(t('Swift enum has every name with the right raw value'), () => {
    const src = readText(enumFile)
    assert.match(src, new RegExp(`public enum ${enumName}: String, CaseIterable, Sendable`))
    const cases = [...src.matchAll(/^ {4}case (`?[A-Za-z0-9_]+`?)(?: = "([a-z0-9-]+)")?$/gm)]
    assert.equal(cases.length, pack.names.length)
    const byName = new Map(cases.map((m) => [m[2] ?? m[1].replaceAll('`', ''), m[1]]))
    for (const name of pack.names) assert.equal(byName.get(name), swiftCase(name), name)
    for (const kw of expect.keywords) assert.equal(byName.get(kw), swiftCase(kw))
    for (const kw of expect.backticked) assert.equal(byName.get(kw), `\`${kw}\``)
  })

  test(t('a partial style has its own enum with exactly the icons it covers, and conversions to and from the full enum'), { skip: pack.partialStyles.length === 0 && 'no partial style' }, () => {
    for (const style of pack.partialStyles) {
      const { enumName: partialEnum, styleType: partialStyle } = partial[style]
      const src = readText(path.join(coreDir, `${partialEnum}.swift`))
      assert.match(src, new RegExp(`public enum ${partialEnum}: String, CaseIterable, Sendable`))
      const cases = [...src.matchAll(/^ {4}case (`?[A-Za-z0-9_]+`?)(?: = "([a-z0-9-]+)")?$/gm)]
      assert.deepEqual(
        cases.map((m) => m[2] ?? m[1].replaceAll('`', '')),
        pack.namesIn(style),
        'the cases are exactly the names that exist in the style, in order',
      )
      assert.ok(cases.length < pack.names.length, 'a partial style covers fewer icons than the pack has')
      assert.match(src, new RegExp(`public var outline: ${enumName} \\{`))
      assert.match(src, new RegExp(`public init\\?\\(_ icon: ${enumName}\\) \\{\\n\\s+self\\.init\\(rawValue: icon\\.rawValue\\)`))
      // a missing icon is not a case of the partial enum, and no catalog of the style holds it
      const missing = pack.names.filter((n) => !pack.has(n, style))
      assert.ok(missing.length > 0)
      const imagesets = new Set(fs.readdirSync(catalog(pack.styles.find((x) => x.id === style))))
      for (const n of missing) {
        assert.ok(!cases.some((m) => (m[2] ?? m[1]) === n), `${n} is a case of ${partialEnum}`)
        assert.ok(!imagesets.has(`${assets.get(n)}.imageset`), `${n} has an imageset in ${style}`)
      }
      // overloads: the partial type takes only the partial style type, so the compiler picks by the second argument
      const api = readText(apiFile)
      for (const form of [`public init(${initLabel} icon: ${partialEnum}, _ style: ${partialStyle})`, `public init(${initLabel} icon: ${partialEnum}, _ style: ${partialStyle}, label: Text)`, `public init(${initDecorative} icon: ${partialEnum}, _ style: ${partialStyle})`, `public static func ${uiKitFactory}(_ icon: ${partialEnum}, _ style: ${partialStyle}) -> UIImage`, `public static func ${uiKitFactory}(_ icon: ${partialEnum}, _ style: ${partialStyle}) -> NSImage`]) {
        assert.ok(api.includes(form), form)
      }
      // the mismatched pairings are unavailable with an explanation (the compiler would otherwise fail to produce a diagnostic)
      assert.equal([...api.matchAll(/@available\(\*, unavailable, message: "[^"]+"\)/g)].length, 12)
      assert.ok(api.includes(`public init(${initLabel} icon: ${enumName}, _ style: ${partialStyle}) { fatalError() }`))
      assert.ok(api.includes(`public init(${initLabel} icon: ${partialEnum}, _ style: ${styleType}) { fatalError() }`))
      // the style constant exists on the partial style type only
      const swift = readText(path.join(dirFor(pack.styles.find((x) => x.id === style)), 'Style.swift'))
      assert.match(swift, new RegExp(`extension ${partialStyle} \\{`))
      for (const other of pack.styles.filter((x) => x.id !== style)) {
        assert.ok(!readText(path.join(dirFor(other), 'Style.swift')).includes(partialStyle), `${other.id} must not declare a ${partialStyle}`)
      }
    }
  })

  test(t('a partial style has toggle forms that take the partial icon enum and a Bool, and its target depends on the full style target'), { skip: pack.partialStyles.length === 0 && 'no partial style' }, () => {
    const full = pack.styles.find((x) => !pack.isPartial(x.id))
    const fullProduct = identifiers(pack, pack.names[0], full.id).swift.product
    const manifest = readText(path.join(root, 'Package.swift'))
    for (const style of pack.partialStyles) {
      const { enumName: partialEnum, styleType: partialStyle } = partial[style]
      const product = identifiers(pack, pack.names[0], style).swift.product
      const label = style.replace(/-(\w)/g, (_, c) => c.toUpperCase()) // the Bool label is the style id
      const toggle = readText(path.join(sources, product, 'Toggle.swift'))
      assert.ok(toggle.includes(`import ${fullProduct}`), 'the toggle sees both bundles')
      for (const form of [
        `public init(${initLabel} icon: ${partialEnum}, ${label} isOn: Bool)`,
        `public init(${initLabel} icon: ${partialEnum}, ${label} isOn: Bool, label: Text)`,
        `public init(${initDecorative} icon: ${partialEnum}, ${label} isOn: Bool)`,
        `public init(_ title: LocalizedStringKey, ${initLabel} icon: ${partialEnum}, ${label} isOn: Bool)`,
        `public static func ${uiKitFactory}(_ icon: ${partialEnum}, ${label} isOn: Bool) -> UIImage`,
        `public static func ${uiKitFactory}(_ icon: ${partialEnum}, ${label} isOn: Bool) -> NSImage`,
      ]) assert.ok(toggle.includes(form), form)
      // the full icon enum is the wrong type here: unavailable with an explanation, so the compiler does not fail without a diagnostic
      assert.equal([...toggle.matchAll(/@available\(\*, unavailable, message: "[^"]+"\)/g)].length, 6)
      assert.ok(toggle.includes(`public init(${initLabel} icon: ${enumName}, ${label} isOn: Bool) { fatalError() }`))
      assert.ok(toggle.includes(`public static func ${uiKitFactory}(_ icon: ${enumName}, ${label} isOn: Bool) -> NSImage { fatalError() }`))
      // only the partial style's target gets the dependency (the full style's target stays free of the partial one)
      assert.match(manifest, new RegExp(`name: "${product}",\\n\\s+dependencies: \\["${names.core}", "${fullProduct}"\\]`))
      assert.match(manifest, new RegExp(`name: "${fullProduct}",\\n\\s+dependencies: \\["${names.core}"\\],`))
      assert.ok(!fs.existsSync(path.join(sources, fullProduct, 'Toggle.swift')))
    }
  })

  test(t('Package.swift: products, platforms, package name from config'), () => {
    const manifest = readText(path.join(root, 'Package.swift'))
    const products = [...manifest.matchAll(/\.library\(name: "(\w+)"/g)].map((m) => m[1])
    for (const style of pack.styles) assert.ok(products.includes(identifiers(pack, 'x', style.id).swift.product), style.id)
    assert.match(manifest, new RegExp(`name: "${config.swiftPackage}",\\n    platforms`))
    assert.match(manifest, new RegExp(`\\.iOS\\(\\.v${config.apple.iOS.split('.')[0]}\\)`))
    assert.match(manifest, new RegExp(`\\.macOS\\(\\.v${config.apple.macOS.split('.')[0]}\\)`))
    assert.match(manifest, new RegExp(`name: "${names.testTarget}",\\n            dependencies: \\[[^\\]]*\\],\\n            path: "apple/Tests/${names.testTarget}"`))
    assert.ok(fs.existsSync(path.join(root, 'apple/Tests', names.testTarget)), 'the hand-written test target exists')
    if (single) {
      assert.equal(products.filter((p) => p.startsWith(Pack)).join(), names.collection, 'one product, no umbrella, no style')
      assert.match(manifest, new RegExp(`\\.target\\(\\n            name: "${names.collection}",\\n            path: "apple/Sources/${names.collection}",`), 'no core dependency')
      assert.ok(!fs.existsSync(path.join(sources, `${Pack}IconsCore`)))
      assert.ok(!fs.existsSync(path.join(coreDir, `${Pack}IconStyle.swift`)))
    } else {
      for (const style of pack.styles) {
        const swift = readText(path.join(dirFor(style), 'Style.swift'))
        assert.match(swift, new RegExp(`@_exported import ${names.core}`))
        assert.match(swift, new RegExp(`static let ${identifiers(pack, 'x', style.id).swift.style} =`))
      }
    }
  })

  test(t('public API: no style anywhere for a single-style pack, package-only style initializer otherwise'), () => {
    const api = readText(apiFile)
    if (single) {
      assert.ok(!/IconStyle|_ style|style\./.test(api), 'no style type, argument or property')
      assert.match(api, /Bundle\.module/)
      assert.ok(!/public init\(name/.test(api))
      assert.equal(initLabel, packId)
      assert.equal(initDecorative, `decorative${Pack}`)
      for (const f of fs.readdirSync(coreDir)) assert.ok(!/style/i.test(f), f)
    } else {
      for (const style of pack.styles) {
        const swift = readText(path.join(dirFor(style), 'Style.swift'))
        assert.match(swift, new RegExp(`${partial[style.id]?.styleType ?? styleType}\\(name: "${style.id}", bundle: \\.module\\)`))
      }
      assert.match(api, /^ {4}package init\(name: String, bundle: Bundle\)/m)
      assert.ok(!/public init\(name/.test(api))
      for (const p of Object.values(partial)) assert.match(api, new RegExp(`public struct ${p.styleType}: Sendable, Hashable`))
    }
  })

  test(t('accessibility: three Image forms, Label icon is decorative, label is humane'), () => {
    const api = readText(apiFile)
    const style = single ? '' : `, _ style: ${styleType}`
    const bundle = single ? 'Bundle.module' : 'style.bundle'
    const use = single ? '' : ', style'
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    assert.match(api, new RegExp(`public init\\(${initLabel} icon: ${enumName}${esc(style)}\\) \\{\\n\\s+self\\.init\\(icon\\.assetName, bundle: ${esc(bundle)}, label: Text\\(verbatim: icon\\.accessibilityLabel\\)\\)`))
    assert.match(api, new RegExp(`public init\\(${initLabel} icon: ${enumName}${esc(style)}, label: Text\\)`))
    assert.match(api, new RegExp(`public init\\(${initDecorative} icon: ${enumName}${esc(style)}\\) \\{\\n\\s+self\\.init\\(decorative: icon\\.assetName`))
    assert.match(api, new RegExp(`Image\\(${initDecorative}: icon${esc(use)}\\)\\n\\s+\\}\\n\\s+\\}`))
    assert.match(api, new RegExp(`public static func ${uiKitFactory}\\(_ icon: ${enumName}${esc(style)}\\) -> UIImage`))
    assert.match(api, new RegExp(`public static func ${uiKitFactory}\\(_ icon: ${enumName}${esc(style)}\\) -> NSImage`))
    assert.match(readText(enumFile), /rawValue\.replacingOccurrences\(of: "-", with: " "\)/)
  })

  test(t('no two catalog assets generate the same Xcode symbol (the "already exists" build warning)'), () => {
    const onDisk = [...assets.values()]
    assert.equal(new Set(onDisk).size, onDisk.length)
    assert.equal(new Set(onDisk.map(assetSymbol)).size, onDisk.length)
    const renamed = Object.fromEntries([...assets].filter(([n, a]) => n !== a))
    assert.deepEqual(renamed, expect.renamed)
    const src = readText(enumFile)
    for (const [name, asset] of Object.entries(expect.renamed)) {
      assert.match(src, new RegExp(`case \\.${name.replace(/-(\w)/g, (_, c) => c.toUpperCase())}: return "${asset}"`))
    }
  })

  test(t('former names never reach Apple identifiers'), () => {
    const src = readText(enumFile)
    const former = [...new Set(pack.icons.flatMap((i) => i.formerNames))].filter((n) => !pack.names.includes(n))
    assert.equal(former.length, expect.former, 'the pack\'s former-name count changed: update EXPECT after checking the pack')
    const aliasOnly = [...new Set(pack.icons.flatMap((i) => i.aliases))].filter((n) => !pack.names.includes(n)) // synonyms that are no icon either
    for (const style of pack.styles) {
      const imagesets = new Set(fs.readdirSync(catalog(style)))
      for (const n of [...former, ...aliasOnly]) {
        assert.ok(!src.includes(`"${n}"`), `${n} in the enum`)
        assert.ok(!imagesets.has(`${n}.imageset`) && !imagesets.has(`${assets.get(n) ?? n}.imageset`), `${n} has no imageset in ${style.id}`)
      }
    }
  })
}

test('asset collision model handles other shapes generically', () => {
  assert.equal(assetSymbol('file-image'), 'file')
  assert.equal(assetSymbol('image'), 'image') // never strips to an empty symbol
  assert.equal(assetSymbol('cart-large-2'), 'cartLarge2')
  const m = assetNames(['a', 'a-image', 'a-image-icon', 'b-image', 'b', 'c'])
  assert.equal(m.get('a'), 'a')
  assert.equal(m.get('c'), 'c')
  assert.equal(m.get('b'), 'b')
  assert.notEqual(m.get('a-image'), 'a-image')
  assert.notEqual(m.get('b-image'), 'b-image')
  const symbols = [...m.values()].map(assetSymbol)
  assert.equal(new Set(symbols).size, symbols.length)
  assert.deepEqual([...assetNames(['x', 'y']).entries()], [['x', 'x'], ['y', 'y']])
})

test('identifiers() refuses a bare pack id', () => {
  assert.throws(() => identifiers('lucide', 'heart', 'regular'), /pass the loaded pack/)
})

test('root NOTICE covers every configured pack', async () => {
  const packs = []
  for (const id of config.packs) packs.push(await loadPack(id))
  assert.equal(readText(path.join(root, 'NOTICE')), noticeText(packs, { subject: 'repository' }))
})

test('re-running gen writes 0 files', () => {
  const out = execFileSync('node', ['tools/cli.mjs', 'gen', '--only', 'apple'], { cwd: root, encoding: 'utf8' })
  assert.match(out, /\(0 written, 0 removed\)/)
})

// The opt-in compile check of the skill's Swift snippets (ICONKIT_SWIFT=1) lives in tools/test/skill.test.mjs.

// Pack-wide files (Package.swift) cover every configured pack whichever subset is generated.
test('a subset run (gen --pack <first> --only apple) leaves the tree byte-identical', () => {
  const snapshot = () => {
    const hash = crypto.createHash('sha256')
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const full = path.join(dir, e.name)
        if (e.isDirectory()) walk(full)
        else hash.update(`${path.relative(root, full)}\0`).update(fs.readFileSync(full))
      }
    }
    walk(sources)
    hash.update(fs.readFileSync(path.join(root, 'Package.swift'))).update(fs.readFileSync(path.join(root, 'NOTICE')))
    return hash.digest('hex')
  }
  const before = snapshot()
  for (const id of config.packs) {
    execFileSync('node', ['tools/cli.mjs', 'gen', '--pack', id, '--only', 'apple'], { cwd: root, stdio: 'pipe' })
    assert.equal(snapshot(), before, `gen --pack ${id} --only apple changed the tree`)
  }
})

// Heroicons: identifier stems (Heroicon / Heroicons, never HeroiconsIcons) and one design size per style.
test('heroicons: public Swift names come from the identifier stems', async () => {
  const hero = await loadPack('heroicons')
  const n = packLevelNames(hero, config).swift
  assert.deepEqual(
    { enumName: n.enumName, styleType: n.styleType, core: n.core, testTarget: n.testTarget, initLabel: n.initLabel, initDecorative: n.initDecorative, uiKitFactory: n.uiKitFactory },
    { enumName: 'Heroicon', styleType: 'HeroiconStyle', core: 'HeroiconsCore', testTarget: 'HeroiconsTests', initLabel: 'heroicon', initDecorative: 'decorativeHeroicon', uiKitFactory: 'heroicon' },
  )
  assert.deepEqual(n.products, { outline: 'HeroiconsOutline', solid: 'HeroiconsSolid', mini: 'HeroiconsMini', micro: 'HeroiconsMicro' })
  const manifest = readText(path.join(root, 'Package.swift'))
  for (const product of Object.values(n.products)) assert.match(manifest, new RegExp(`\\.library\\(name: "${product}", targets: \\["${product}"\\]\\)`))
  assert.match(manifest, /\.target\(name: "HeroiconsCore", path: "apple\/Sources\/HeroiconsCore"\)/)
  const api = readText(path.join(sources, 'HeroiconsCore/HeroiconStyle.swift'))
  for (const form of ['public init(heroicon icon: Heroicon, _ style: HeroiconStyle)', 'public init(decorativeHeroicon icon: Heroicon, _ style: HeroiconStyle)', 'heroicon icon: Heroicon, _ style: HeroiconStyle) {', 'public static func heroicon(_ icon: Heroicon, _ style: HeroiconStyle) -> UIImage', 'public static func heroicon(_ icon: Heroicon, _ style: HeroiconStyle) -> NSImage']) {
    assert.ok(api.includes(form), form)
  }
  assert.ok(api.includes('`HeroiconsOutline`') && api.includes('Image(heroicon: icon, style)'), 'doc comments use the Heroicons spelling')
  // no HeroiconsIcons anywhere in what this emitter generated for the pack (nor in Package.swift)
  const offenders = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) walk(full)
      else if (!e.name.endsWith('.svg') && readText(full).includes('HeroiconsIcons')) offenders.push(path.relative(root, full))
    }
  }
  for (const d of fs.readdirSync(sources)) if (d.startsWith('Heroicons')) walk(path.join(sources, d))
  assert.deepEqual(offenders, [])
  assert.ok(!manifest.includes('HeroiconsIcons'))
  assert.ok(!fs.existsSync(path.join(sources, 'HeroiconsIcons')))
})

test('heroicons: four styles with three design sizes (24, 24, 20, 16 pt)', async () => {
  const hero = await loadPack('heroicons')
  const sizes = { outline: 24, solid: 24, mini: 20, micro: 16 }
  assert.deepEqual(hero.styles.map((s) => s.id), Object.keys(sizes))
  assert.deepEqual([...new Set(Object.values(sizes))].sort((a, b) => a - b), [16, 20, 24])
  for (const [style, side] of Object.entries(sizes)) {
    const dir = path.join(sources, packLevelNames(hero, config).swift.products[style], 'Resources/Assets.xcassets')
    for (const name of ['heart', 'bars-3', 'arrow-path']) {
      const svg = readText(path.join(dir, `${name}.imageset`, `${name}.svg`))
      assert.ok(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"`), `${style}/${name}`)
    }
  }
  // outline is the only stroke style: it is not filled, the others are not stroked
  const outline = readText(path.join(sources, 'HeroiconsOutline/Resources/Assets.xcassets/heart.imageset/heart.svg'))
  assert.ok(outline.includes('stroke-width="1.5"') && outline.includes('stroke="currentColor"'))
  for (const style of ['solid', 'mini', 'micro']) {
    const solid = readText(path.join(sources, `Heroicons${style[0].toUpperCase()}${style.slice(1)}/Resources/Assets.xcassets/heart.imageset/heart.svg`))
    assert.ok(!solid.includes('stroke'), style)
  }
})

test('heroicons: the hand-written test target exists and covers every style', () => {
  const src = readText(path.join(root, 'apple/Tests/HeroiconsTests/HeroiconsTests.swift'))
  for (const product of ['HeroiconsOutline', 'HeroiconsSolid', 'HeroiconsMini', 'HeroiconsMicro']) assert.ok(src.includes(`import ${product}`), product)
  assert.ok(src.includes('Heroicon.allCases.count, 316'))
})

// Phosphor: drawn on a 256 grid, shown at 24 pt; six weights, one of them duotone.
test('phosphor: public Swift names are the default stems', async () => {
  const phosphor = await loadPack('phosphor')
  const n = packLevelNames(phosphor, config).swift
  assert.deepEqual(
    { enumName: n.enumName, styleType: n.styleType, core: n.core, testTarget: n.testTarget, initLabel: n.initLabel, initDecorative: n.initDecorative, uiKitFactory: n.uiKitFactory },
    { enumName: 'PhosphorIcon', styleType: 'PhosphorIconStyle', core: 'PhosphorIconsCore', testTarget: 'PhosphorIconsTests', initLabel: 'phosphor', initDecorative: 'decorativePhosphor', uiKitFactory: 'phosphor' },
  )
  assert.deepEqual(n.products, { thin: 'PhosphorIconsThin', light: 'PhosphorIconsLight', regular: 'PhosphorIconsRegular', bold: 'PhosphorIconsBold', fill: 'PhosphorIconsFill', duotone: 'PhosphorIconsDuotone' })
})

test('phosphor: SVGs are 24 pt wide with a 256 viewBox and the duotone secondary layer is first at 0.2', async () => {
  const phosphor = await loadPack('phosphor')
  for (const style of phosphor.styles) {
    const dir = path.join(sources, packLevelNames(phosphor, config).swift.products[style.id], 'Resources/Assets.xcassets')
    for (const name of ['heart', 'shopping-cart', 'cell-signal-none', 'wifi-none']) {
      const svg = readText(path.join(dir, `${name}.imageset`, `${name}.svg`))
      assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 256 256"'), `${style.id}/${name}`)
      assert.ok(!svg.includes('stroke'), `${style.id}/${name}: Phosphor has no stroke`)
      const secondary = svg.includes('opacity="0.2"')
      if (style.id === 'duotone' && !['cell-signal-none', 'wifi-none'].includes(name)) {
        assert.match(svg, /<svg [^>]*><path d="[^"]*" fill="currentColor" opacity="0\.2"\/><path /, `${style.id}/${name}: secondary path first`)
      } else assert.ok(!secondary, `${style.id}/${name}`)
    }
  }
})

test('phosphor: the hand-written test target exists and covers every style', () => {
  const src = readText(path.join(root, 'apple/Tests/PhosphorIconsTests/PhosphorIconsTests.swift'))
  for (const product of ['Thin', 'Light', 'Regular', 'Bold', 'Fill', 'Duotone']) assert.ok(src.includes(`import PhosphorIcons${product}`), product)
  assert.ok(src.includes('PhosphorIcon.allCases.count, 1512'))
})

// Tabler: the full-coverage style keeps the usual enum, the partial one has its own; one icon has a constant opacity.
test('tabler: public Swift names', async () => {
  const tabler = await loadPack('tabler')
  const n = packLevelNames(tabler, config).swift
  assert.deepEqual(
    { enumName: n.enumName, styleType: n.styleType, core: n.core, testTarget: n.testTarget, initLabel: n.initLabel, initDecorative: n.initDecorative, uiKitFactory: n.uiKitFactory, partial: n.partial },
    { enumName: 'TablerIcon', styleType: 'TablerIconStyle', core: 'TablerIconsCore', testTarget: 'TablerIconsTests', initLabel: 'tabler', initDecorative: 'decorativeTabler', uiKitFactory: 'tabler', partial: { filled: { enumName: 'TablerFilledIcon', styleType: 'TablerFilledIconStyle' } } },
  )
  assert.deepEqual(n.products, { outline: 'TablerIconsOutline', filled: 'TablerIconsFilled' })
  const manifest = readText(path.join(root, 'Package.swift'))
  for (const product of Object.values(n.products)) assert.match(manifest, new RegExp(`\\.library\\(name: "${product}", targets: \\["${product}"\\]\\)`))
  assert.match(manifest, /\.target\(name: "TablerIconsCore", path: "apple\/Sources\/TablerIconsCore"\)/)
})

test('tabler: the only icon with a constant opacity keeps it in the outline SVG, nothing else has one', async () => {
  const tabler = await loadPack('tabler')
  const dir = (product) => path.join(sources, product, 'Resources/Assets.xcassets')
  const svg = readText(path.join(dir('TablerIconsOutline'), 'brand-parsinta.imageset/brand-parsinta.svg'))
  assert.equal([...svg.matchAll(/opacity="0\.5"/g)].length, 1)
  const withOpacity = []
  for (const [product, style] of [['TablerIconsOutline', 'outline'], ['TablerIconsFilled', 'filled']]) {
    for (const name of tabler.namesIn(style)) if (readText(path.join(dir(product), `${name}.imageset/${name}.svg`)).includes('opacity=')) withOpacity.push(`${style}/${name}`)
  }
  assert.deepEqual(withOpacity, ['outline/brand-parsinta'])
})

test('tabler: strokes are 2 wide with round caps and joins in the outline, the filled style has no stroke', async () => {
  const tabler = await loadPack('tabler')
  const read = (product, name) => readText(path.join(sources, product, 'Resources/Assets.xcassets', `${name}.imageset/${name}.svg`))
  for (const name of ['heart', 'shopping-cart', 'a-b']) {
    const svg = read('TablerIconsOutline', name)
    assert.ok(svg.includes('stroke-width="2"') && svg.includes('stroke-linecap="round"') && svg.includes('stroke-linejoin="round"'), name)
  }
  for (const name of tabler.namesIn('filled')) assert.ok(!read('TablerIconsFilled', name).includes('stroke'), name)
})

test('tabler: the hand-written test target exists and covers both styles', () => {
  const src = readText(path.join(root, 'apple/Tests/TablerIconsTests/TablerIconsTests.swift'))
  for (const product of ['TablerIconsOutline', 'TablerIconsFilled']) assert.ok(src.includes(`import ${product}`), product)
  assert.ok(src.includes('TablerIcon.allCases.count, 5525') && src.includes('TablerFilledIcon.allCases.count, 1056'))
})

// Tabler: the compiler rejects a filled icon that does not exist, with a message that says why. Opt-in (builds a consumer package):
//   ICONKIT_SWIFT=1 node --test tools/test/apple.test.mjs
test('tabler: a consumer compiles every valid form and rejects an icon without a filled version', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, async (t) => {
  const tabler = await loadPack('tabler')
  const without = tabler.names.find((n) => !tabler.has(n, 'filled'))
  assert.equal(without, 'a-b')
  const dir = tempDir(t, 'iconkit-consumer-')
  const write = (target, file, text) => {
    fs.mkdirSync(path.join(dir, 'Sources', target), { recursive: true })
    fs.writeFileSync(path.join(dir, 'Sources', target, file), text)
  }
  write('Good', 'good.swift', `import SwiftUI
import AppKit
import TablerIconsOutline
import TablerIconsFilled
@MainActor func good(isSelected: Bool, icon: TablerIcon) -> some View {
    VStack {
        Image(tabler: .aB, .outline)
        Image(tabler: .heart, .outline)
        Image(tabler: .heart, .filled)
        Image(tabler: .heart, .filled, label: Text("Yêu thích"))
        Image(decorativeTabler: .heart, .filled)
        Label("Yêu thích", tabler: .heart, .filled)
        Label("Cài đặt", tabler: .settings, .outline)
        Image(nsImage: NSImage.tabler(.heart, .filled))
        Image(nsImage: NSImage.tabler(.aB, .outline))
        Image(tabler: TablerFilledIcon.heart.outline, .outline)
        Image(tabler: TablerFilledIcon(.heart) ?? .heart, .filled)
        // the toggle forms: filled when true, outline when false
        Image(tabler: .heart, filled: isSelected)
        Image(tabler: .heart, filled: isSelected, label: Text("Yêu thích"))
        Image(decorativeTabler: .heart, filled: isSelected)
        Label("Yêu thích", tabler: .heart, filled: isSelected)
        Image(nsImage: NSImage.tabler(.heart, filled: isSelected))
        if let filledIcon = TablerFilledIcon(icon) { Image(tabler: filledIcon, filled: isSelected) } else { Image(tabler: icon, .outline) }
    }
}
`)
  write('Bad', 'bad.swift', `import SwiftUI
import TablerIconsOutline
import TablerIconsFilled
@MainActor func bad() -> some View {
    Image(tabler: .aB, .filled)
}
`)
  write('Bad2', 'bad2.swift', `import SwiftUI
import TablerIconsOutline
import TablerIconsFilled
@MainActor func bad2() -> some View {
    Image(tabler: TablerFilledIcon.heart, .outline)
}
`)
  // Toggle with a missing filled icon: readable error. A variable of the full enum: the same error, with the way out.
  write('Bad3', 'bad3.swift', `import SwiftUI
import TablerIconsOutline
import TablerIconsFilled
@MainActor func bad3(isSelected: Bool) -> some View {
    Image(tabler: .aB, filled: isSelected)
}
`)
  write('Bad4', 'bad4.swift', `import SwiftUI
import TablerIconsOutline
import TablerIconsFilled
@MainActor func bad4(isSelected: Bool, icon: TablerIcon) -> some View {
    Image(tabler: icon, filled: isSelected)
}
`)
  // Recorded negative case: a ternary on the style argument has no single type (two icon enums, two style types). The compiler
  // answers "failed to produce diagnostic" (Swift 6.x); this test documents that it does not compile, which is why the skill shows the Bool form.
  write('Bad5', 'bad5.swift', `import SwiftUI
import TablerIconsOutline
import TablerIconsFilled
@MainActor func bad5(isSelected: Bool) -> some View {
    Image(tabler: .heart, isSelected ? .filled : .outline)
}
`)
  // The toggle needs only the filled product: it depends on the outline one, so one import and one dependency are enough.
  write('Only', 'only.swift', `import SwiftUI
import AppKit
import TablerIconsFilled
@MainActor func only(isSelected: Bool) -> some View {
    VStack {
        Image(tabler: .heart, filled: isSelected)
        Image(nsImage: NSImage.tabler(.heart, filled: isSelected))
    }
}
`)
  const products = ['TablerIconsOutline', 'TablerIconsFilled'].map((p) => `.product(name: "${p}", package: ${JSON.stringify(path.basename(root))})`).join(', ')
  fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Good"])],
    dependencies: [.package(path: ${JSON.stringify(root)})],
    targets: [
        .target(name: "Good", dependencies: [${products}]),
        .target(name: "Only", dependencies: [.product(name: "TablerIconsFilled", package: ${JSON.stringify(path.basename(root))})]),
        .target(name: "Bad", dependencies: [${products}]),
        .target(name: "Bad2", dependencies: [${products}]),
        .target(name: "Bad3", dependencies: [${products}]),
        .target(name: "Bad4", dependencies: [${products}]),
        .target(name: "Bad5", dependencies: [${products}]),
    ]
)
`)
  const build = (target) => {
    const cmd = consumerCommand(['swift', 'build', '--target', target], dir) // build products stay inside dir, which tempDir removes
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
    return { status: r.status, text: (r.stdout + r.stderr).replace(/\u001b\[[0-9;]*m/g, '') } // without the terminal colours swift adds
  }
  const good = build('Good')
  assert.equal(good.status, 0, good.text.split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
  const only = build('Only')
  assert.equal(only.status, 0, only.text.split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
  const bad = build('Bad')
  assert.notEqual(bad.status, 0, 'an icon without a filled version must not compile')
  assert.match(bad.text, /error: 'init\(tabler:_:\)' is unavailable: This icon is not in TablerFilledIcon, so it has no filled version/)
  assert.ok(!/failed to produce diagnostic/.test(bad.text), 'the diagnostic must say what is wrong')
  const bad2 = build('Bad2')
  assert.notEqual(bad2.status, 0)
  assert.match(bad2.text, /TablerFilledIcon only has the filled style/)
  const bad3 = build('Bad3')
  assert.notEqual(bad3.status, 0, 'the toggle needs an icon that has a filled version')
  assert.match(bad3.text, /error: 'init\(tabler:filled:\)' is unavailable: This icon is not in TablerFilledIcon, so it has no filled version/)
  assert.ok(!/failed to produce diagnostic/.test(bad3.text))
  const bad4 = build('Bad4')
  assert.notEqual(bad4.status, 0)
  assert.match(bad4.text, /error: 'init\(tabler:filled:\)' is unavailable: .*use TablerFilledIcon\(icon\) when the icon may be missing/)
  // Recorded: the ternary on the style argument does not compile. The diagnostic itself is the compiler's own (today "failed to produce
  // diagnostic"); only the failure is asserted, so a better message in a later Swift does not break the test.
  const bad5 = build('Bad5')
  assert.notEqual(bad5.status, 0, 'a ternary on the style argument must not compile (two icon enums); use Image(tabler: .heart, filled: isSelected)')
  assert.match(bad5.text, /error:/)
})

// Bootstrap Icons: a single-style pack drawn at 16 with names that start with a digit, 701 outline/-fill twins and one icon with a constant opacity.
test('bootstrap: public Swift names', async () => {
  const bootstrap = await loadPack('bootstrap')
  const n = packLevelNames(bootstrap, config).swift
  assert.deepEqual(
    { enumName: n.enumName, collection: n.collection, testTarget: n.testTarget, initLabel: n.initLabel, initDecorative: n.initDecorative, uiKitFactory: n.uiKitFactory },
    { enumName: 'BootstrapIcon', collection: 'BootstrapIcons', testTarget: 'BootstrapIconsTests', initLabel: 'bootstrap', initDecorative: 'decorativeBootstrap', uiKitFactory: 'bootstrap' },
  )
  const manifest = readText(path.join(root, 'Package.swift'))
  assert.match(manifest, /\.library\(name: "BootstrapIcons", targets: \["BootstrapIcons"\]\)/)
})

test('bootstrap: a name that starts with a digit gets one underscore in the enum case only', async () => {
  const bootstrap = await loadPack('bootstrap')
  const src = readText(path.join(sources, 'BootstrapIcons', 'BootstrapIcon.swift'))
  for (const [raw, swift] of [['0-circle', '_0Circle'], ['1-square-fill', '_1SquareFill'], ['123', '_123'], ['heart-fill', 'heartFill'], ['heart', 'heart']]) {
    assert.ok(src.includes(`    case ${swift} = "${raw}"`) || (raw === 'heart' && src.includes('    case heart\n')), `${raw} -> ${swift}`)
  }
  const digits = bootstrap.names.filter((x) => /^\d/.test(x))
  assert.equal(digits.length, 41)
  // no enum case, Swift file or generated identifier starts with a digit; every asset keeps the canonical name (no underscore)
  for (const m of src.matchAll(/^ {4}case (`?)([A-Za-z0-9_]+)\1/gm)) assert.ok(!/^\d/.test(m[2]), `case ${m[2]}`)
  for (const f of fs.readdirSync(path.join(sources, 'BootstrapIcons'))) assert.ok(!/^\d/.test(f), f)
  const catalog = path.join(sources, 'BootstrapIcons/Resources/Assets.xcassets')
  for (const name of digits) assert.ok(fs.existsSync(path.join(catalog, `${assetNames(bootstrap.names).get(name)}.imageset`)), name)
  assert.ok(fs.existsSync(path.join(catalog, '0-circle.imageset/0-circle.svg')))
  assert.ok(!fs.readdirSync(catalog).some((e) => e.startsWith('_')), 'the asset keeps the canonical name')
})

test('bootstrap: outline and -fill twins are ordinary cases; every icon is drawn at 16 pt', async () => {
  const bootstrap = await loadPack('bootstrap')
  const src = readText(path.join(sources, 'BootstrapIcons', 'BootstrapIcon.swift'))
  for (const [outline, filled] of bootstrap.twinPairs) {
    assert.ok(src.includes(`= "${outline}"`) || new RegExp(`case \`?${swiftCase(outline).replaceAll('`', '')}\`?$`, 'm').test(src), outline)
    assert.ok(src.includes(`= "${filled}"`) || new RegExp(`case \`?${swiftCase(filled).replaceAll('`', '')}\`?$`, 'm').test(src), filled)
  }
  const catalog = path.join(sources, 'BootstrapIcons/Resources/Assets.xcassets')
  for (const name of ['heart', 'heart-fill', '0-circle', '123', 'geo-alt', 'opencollective']) {
    assert.ok(readText(path.join(catalog, `${name}.imageset/${name}.svg`)).startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"'), name)
  }
  assert.ok(!/IconStyle|_ style|style\./.test(readText(path.join(root, 'apple/Sources/BootstrapIcons/BootstrapIconImage.swift'))), 'no style anywhere')
})

test('bootstrap: the only icon with a constant opacity keeps it in its SVG; even-odd fills reach the SVG', async () => {
  const bootstrap = await loadPack('bootstrap')
  const catalog = path.join(sources, 'BootstrapIcons/Resources/Assets.xcassets')
  const withOpacity = []
  let evenOdd = 0
  for (const name of bootstrap.names) {
    const svg = readText(path.join(catalog, `${assetNames(bootstrap.names).get(name)}.imageset/${assetNames(bootstrap.names).get(name)}.svg`))
    if (svg.includes('opacity=')) withOpacity.push(name)
    if (svg.includes('fill-rule="evenodd"')) evenOdd += 1
    assert.ok(!svg.includes('stroke'), `${name}: no stroke`)
  }
  assert.deepEqual(withOpacity, ['opencollective'])
  assert.equal(evenOdd, bootstrap.names.filter((x) => bootstrap.readSvg(x, 'regular').includes('fill-rule="evenodd"')).length)
})

test('bootstrap: the hand-written test target covers the digit rule and the twins', () => {
  const src = readText(path.join(root, 'apple/Tests/BootstrapIconsTests/BootstrapIconsTests.swift'))
  assert.ok(src.includes('import BootstrapIcons') && src.includes('BootstrapIcon.allCases.count, 2078'))
  assert.ok(src.includes('._0Circle') && src.includes('._1SquareFill') && src.includes('._123') && src.includes('.heartFill'))
})

// Opt-in (builds a consumer package): the digit-leading case and the -fill twin compile in every API form.
//   ICONKIT_SWIFT=1 node --test tools/test/apple.test.mjs
test('bootstrap: a consumer compiles every form with a digit-leading icon and a -fill twin', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, async (t) => {
  const dir = tempDir(t, 'iconkit-consumer-')
  fs.mkdirSync(path.join(dir, 'Sources', 'Good'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'Sources', 'Good', 'good.swift'), `import SwiftUI
import AppKit
import BootstrapIcons
@MainActor func good(isSelected: Bool) -> some View {
    VStack {
        Image(bootstrap: .heart)
        Image(bootstrap: .heartFill)
        Image(bootstrap: .heartFill, label: Text("Yêu thích"))
        Image(bootstrap: ._0Circle)
        Image(bootstrap: ._1SquareFill)
        Image(bootstrap: ._123)
        Image(decorativeBootstrap: .gear)
        Label("Cài đặt", bootstrap: .gear)
        Label("Số không", bootstrap: ._0Circle)
        Image(nsImage: NSImage.bootstrap(.heart))
        Image(nsImage: NSImage.bootstrap(._0CircleFill))
        Image(bootstrap: isSelected ? .heartFill : .heart)
        Image(bootstrap: BootstrapIcon(rawValue: "0-circle") ?? .heart)
    }
}
`)
  fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Good"])],
    dependencies: [.package(path: ${JSON.stringify(root)})],
    targets: [
        .target(name: "Good", dependencies: [.product(name: "BootstrapIcons", package: ${JSON.stringify(path.basename(root))})]),
    ]
)
`)
  const cmd = consumerCommand(['swift', 'build', '--target', 'Good'], dir)
  const r = spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
  const text = (r.stdout + r.stderr).replace(/\u001b\[[0-9;]*m/g, '')
  assert.equal(r.status, 0, text.split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
})

// Material Symbols: six full-coverage styles drawn on a 960 grid whose viewBox starts at 0 -960, shown at 24 pt, 67 names that start with a digit.
test('material: public Swift names come from the identifier stems', async () => {
  const material = await loadPack('material')
  const n = packLevelNames(material, config).swift
  assert.deepEqual(
    { enumName: n.enumName, styleType: n.styleType, core: n.core, testTarget: n.testTarget, initLabel: n.initLabel, initDecorative: n.initDecorative, uiKitFactory: n.uiKitFactory },
    { enumName: 'MaterialSymbol', styleType: 'MaterialSymbolStyle', core: 'MaterialSymbolsCore', testTarget: 'MaterialSymbolsTests', initLabel: 'materialSymbol', initDecorative: 'decorativeMaterialSymbol', uiKitFactory: 'materialSymbol' },
  )
  assert.deepEqual(n.products, {
    outlined: 'MaterialSymbolsOutlined',
    'outlined-fill': 'MaterialSymbolsOutlinedFill',
    rounded: 'MaterialSymbolsRounded',
    'rounded-fill': 'MaterialSymbolsRoundedFill',
    sharp: 'MaterialSymbolsSharp',
    'sharp-fill': 'MaterialSymbolsSharpFill',
  })
  const manifest = readText(path.join(root, 'Package.swift'))
  for (const product of Object.values(n.products)) assert.match(manifest, new RegExp(`\\.library\\(name: "${product}", targets: \\["${product}"\\]\\)`))
  const api = readText(path.join(sources, 'MaterialSymbolsCore/MaterialSymbolStyle.swift'))
  for (const form of ['public init(materialSymbol icon: MaterialSymbol, _ style: MaterialSymbolStyle)', 'public init(decorativeMaterialSymbol icon: MaterialSymbol, _ style: MaterialSymbolStyle)', 'public static func materialSymbol(_ icon: MaterialSymbol, _ style: MaterialSymbolStyle) -> UIImage']) {
    assert.ok(api.includes(form), form)
  }
  for (const product of Object.values(n.products)) {
    const style = readText(path.join(sources, product, 'Style.swift'))
    assert.match(style, new RegExp(`public static let ${product.replace('MaterialSymbols', '').replace(/^./, (c) => c.toLowerCase())} = MaterialSymbolStyle\\(name: "[a-z-]+", bundle: \\.module\\)`))
  }
})

test('material: a name that starts with a digit gets one underscore in the enum case only, in every style', async () => {
  const material = await loadPack('material')
  const src = readText(path.join(sources, 'MaterialSymbolsCore', 'MaterialSymbol.swift'))
  for (const [raw, swift] of [['3d-rotation', '_3dRotation'], ['10k', '_10k'], ['123', '_123'], ['360', '_360'], ['home', 'home'], ['format-color-fill', 'formatColorFill']]) {
    assert.ok(src.includes(`    case ${swift} = "${raw}"`) || (raw === 'home' && src.includes('    case home\n')), `${raw} -> ${swift}`)
  }
  const digits = material.names.filter((x) => /^\d/.test(x))
  assert.equal(digits.length, 67)
  for (const m of src.matchAll(/^ {4}case (`?)([A-Za-z0-9_]+)\1/gm)) assert.ok(!/^\d/.test(m[2]), `case ${m[2]}`)
  for (const d of fs.readdirSync(sources).filter((e) => e.startsWith('MaterialSymbols'))) {
    for (const f of fs.readdirSync(path.join(sources, d))) assert.ok(!/^\d/.test(f), `${d}/${f}`)
  }
  const assets = assetNames(material.names)
  for (const style of material.styles) {
    const catalog = path.join(sources, packLevelNames(material, config).swift.products[style.id], 'Resources/Assets.xcassets')
    for (const name of digits) assert.ok(fs.existsSync(path.join(catalog, `${assets.get(name)}.imageset`)), `${style.id}/${name}`)
    assert.ok(fs.existsSync(path.join(catalog, '3d-rotation.imageset/3d-rotation.svg')))
    assert.ok(!fs.readdirSync(catalog).some((e) => e.startsWith('_')), 'the asset keeps the canonical name')
  }
})

test('material: every SVG keeps the source viewBox "0 -960 960 960" at 24 pt, one path filled with the tint colour; no style suffix leaks into an asset name', async () => {
  const material = await loadPack('material')
  const assets = assetNames(material.names)
  const products = packLevelNames(material, config).swift.products
  for (const style of material.styles) {
    const catalog = path.join(sources, products[style.id], 'Resources/Assets.xcassets')
    for (const name of material.names) {
      const svg = readText(path.join(catalog, `${assets.get(name)}.imageset/${assets.get(name)}.svg`))
      assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 -960 960 960"'), `${style.id}/${name}`)
      assert.equal(svg.match(/<path /g).length, 1, `${style.id}/${name}`)
      assert.ok(svg.includes('fill="currentColor"') && !svg.includes('stroke') && !svg.includes('transform'), `${style.id}/${name}`)
    }
    // -fill is a style here: `home` exists in outlined-fill under the name "home", and the only icon whose name ends in -fill is format-color-fill
    assert.ok(fs.existsSync(path.join(catalog, 'home.imageset/home.svg')), style.id)
    assert.ok(!fs.readdirSync(catalog).some((e) => e === 'home-fill.imageset'), style.id)
    assert.ok(fs.existsSync(path.join(catalog, 'format-color-fill.imageset')), style.id)
  }
  assert.deepEqual(material.names.filter((x) => x.endsWith('-fill')), ['format-color-fill'])
})

test('material: the hand-written test target covers the digit rule, the six styles and the viewBox origin', () => {
  const src = readText(path.join(root, 'apple/Tests/MaterialSymbolsTests/MaterialSymbolsTests.swift'))
  for (const product of ['MaterialSymbolsOutlined', 'MaterialSymbolsOutlinedFill', 'MaterialSymbolsRounded', 'MaterialSymbolsRoundedFill', 'MaterialSymbolsSharp', 'MaterialSymbolsSharpFill']) assert.ok(src.includes(`import ${product}\n`), product)
  assert.ok(src.includes('MaterialSymbol.allCases.count, 3945') && src.includes('._3dRotation') && src.includes('._10k') && src.includes('._123'))
  assert.ok(src.includes('testViewBoxOriginIsHonoured'))
})

// Opt-in (builds a consumer package): a digit-leading icon and a -fill style compile in every API form, from two different style products.
//   ICONKIT_SWIFT=1 node --test tools/test/apple.test.mjs
test('material: a consumer compiles every form with a digit-leading icon and a -fill style', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, async (t) => {
  const dir = tempDir(t, 'iconkit-consumer-')
  fs.mkdirSync(path.join(dir, 'Sources', 'Good'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'Sources', 'Good', 'good.swift'), `import SwiftUI
import AppKit
import MaterialSymbolsOutlined
import MaterialSymbolsOutlinedFill
@MainActor func good(isSelected: Bool) -> some View {
    VStack {
        Image(materialSymbol: .home, .outlined)
        Image(materialSymbol: .favorite, .outlinedFill, label: Text("Yêu thích"))
        Image(decorativeMaterialSymbol: .settings, .outlined)
        Label("Cài đặt", materialSymbol: .settings, .outlined)
        Image(materialSymbol: ._3dRotation, .outlined)
        Image(materialSymbol: ._10k, .outlinedFill)
        Image(materialSymbol: ._123, .outlined)
        Image(materialSymbol: .home, isSelected ? .outlinedFill : .outlined)
        Image(nsImage: NSImage.materialSymbol(.home, .outlined))
        Image(nsImage: NSImage.materialSymbol(._3dRotation, .outlinedFill))
        Image(materialSymbol: MaterialSymbol(rawValue: "3d-rotation") ?? .home, .outlined)
    }
}
`)
  const pkg = JSON.stringify(path.basename(root))
  fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Good"])],
    dependencies: [.package(path: ${JSON.stringify(root)})],
    targets: [
        .target(name: "Good", dependencies: [.product(name: "MaterialSymbolsOutlined", package: ${pkg}), .product(name: "MaterialSymbolsOutlinedFill", package: ${pkg})]),
    ]
)
`)
  const cmd = consumerCommand(['swift', 'build', '--target', 'Good'], dir)
  const r = spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
  const text = (r.stdout + r.stderr).replace(/\u001b\[[0-9;]*m/g, '')
  assert.equal(r.status, 0, text.split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
})

// The Apple gallery's detail screen prints SwiftUI, UIKit and AppKit snippets from hand-written Swift templates (IconDetailView.swift).
// The skill CLI prints the same call for the same icon and style, so a user can take either: this test evaluates the Swift templates
// (a fixed set of interpolations, anything else fails) for Material and checks the CLI's lines are in them: its `import` lines exactly, in
// order, and its call as written (the gallery adds the surrounding code: tint, label forms, accessibility).
test('material: the gallery detail snippets (SwiftUI, UIKit, AppKit) contain what the skill CLI prints, for a plain icon, a digit-leading icon and every style', async () => {
  const material = await loadPack('material')
  const detail = readText(path.join(root, 'samples/apple/IconGallery/IconDetailView.swift'))
  const styleSwift = readText(path.join(root, 'samples/apple/IconGallery/GalleryStyle.swift'))
  const cli = path.join(root, 'skills/icon-kit/scripts/icons.mjs')
  const camel = (id) => id.replace(/-(\w)/g, (_, c) => c.toUpperCase())
  const upper = (s) => s[0].toUpperCase() + s.slice(1)
  // the helpers the interpolations below mirror: if one changes, this test has to be looked at
  for (const line of [
    'private var module: String { style.module }',
    'private var args: String { icon.pack.hasStyles ? ", .\\(style.rawValue)" : "" }',
    'private var factory: String { icon.pack.label }',
  ]) assert.ok(detail.includes(line), line)
  assert.ok(styleSwift.includes('case .material: "MaterialSymbols" + rawValue.prefix(1).uppercased() + rawValue.dropFirst()'), 'GalleryStyle.module changed')
  assert.ok(styleSwift.includes('case .material: "materialSymbol"') && styleSwift.includes('case .material: "MaterialSymbol"'), 'GalleryPack.label / enumName changed')
  assert.ok(styleSwift.includes('var decorativeLabel: String { "decorative" + label.prefix(1).uppercased() + label.dropFirst() }'), 'decorativeLabel changed')
  assert.ok(styleSwift.includes('var accessibilityLabel: String { name.replacingOccurrences(of: "-", with: " ") }'), 'accessibilityLabel changed')
  const styleList = /case \.material: raw = \[([^\]]*)\]/.exec(styleSwift)
  assert.ok(styleList, 'GalleryStyle.all lists no Material styles')
  assert.deepEqual([...styleList[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]), material.styles.map((s) => camel(s.id)), 'the gallery lists the six styles of the pack, in order')
  // enum case names as the Swift package declares them (what String(describing:) prints)
  const enumSource = readText(path.join(sources, 'MaterialSymbolsCore/MaterialSymbol.swift'))
  const caseOf = (name) => {
    const explicit = new RegExp(`^    case (\`?\\w+\`?) = "${name}"$`, 'm').exec(enumSource)
    if (explicit) return explicit[1].replaceAll('`', '')
    const bare = camel(name)
    assert.ok(enumSource.split('\n').includes(`    case ${bare}`), `no enum case for ${name}`)
    return bare
  }
  const templates = {}
  for (const m of detail.matchAll(/private var (swiftUISnippet|uiKitSnippet|appKitSnippet): String \{\n {8}"""\n([\s\S]*?)\n {8}"""\n/g)) templates[m[1]] = m[2].split('\n').map((l) => l.slice(8)).join('\n')
  assert.deepEqual(Object.keys(templates).sort(), ['appKitSnippet', 'swiftUISnippet', 'uiKitSnippet'])
  const platforms = { swiftui: 'swiftUISnippet', uikit: 'uiKitSnippet', appkit: 'appKitSnippet' }
  let compared = 0
  for (const style of material.styles) {
    for (const name of ['home', '3d-rotation', '123']) {
      assert.ok(material.names.includes(name), name)
      const swiftName = caseOf(name)
      const known = {
        module: `MaterialSymbols${upper(camel(style.id))}`,
        'icon.accessibilityLabel': name.replaceAll('-', ' '),
        factory: 'materialSymbol',
        'icon.swiftName': swiftName,
        args: `, .${camel(style.id)}`,
        'icon.pack.decorativeLabel': 'decorativeMaterialSymbol',
        'style.enumName': 'MaterialSymbol',
        'style.rawValue': camel(style.id),
      }
      for (const [platform, key] of Object.entries(platforms)) {
        const gallery = templates[key].replace(/\\\(([^)]+)\)/g, (_, expr) => {
          assert.ok(Object.hasOwn(known, expr), `${key}: unknown interpolation \\(${expr}): teach the test about it`)
          return known[expr]
        })
        assert.ok(!/\\\(/.test(gallery), `${key}: an interpolation the test does not evaluate`)
        const where = `material/${style.id}/${name}/${platform}`
        const text = execFileSync('node', [cli, 'get', name, '--pack', 'material', '--style', style.id, '--platform', platform], { cwd: root, encoding: 'utf8' })
        const start = text.indexOf('\n') + 1
        const end = text.indexOf('\n\ndependency')
        assert.ok(end > start, `${where}: no dependency block in the CLI output`)
        const lines = text.slice(start, end).split('\n')
        const call = lines.at(-1)
        const imports = lines.filter((l) => l.startsWith('import '))
        assert.equal(lines.length, imports.length + 1, `${where}: the CLI prints imports and one call, got ${JSON.stringify(lines)}`)
        const galleryLines = gallery.split('\n')
        const galleryImports = galleryLines.filter((l) => imports.includes(l))
        assert.deepEqual(galleryImports, imports, `${where}: the gallery snippet has the CLI's import lines, in order`)
        assert.ok(galleryLines.some((l) => l.includes(call)), `${where}: the gallery snippet lacks the CLI call ${call}`)
        compared++
      }
    }
  }
  assert.equal(compared, 6 * 3 * 3)
})
