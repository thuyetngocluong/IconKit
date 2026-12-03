// One place for every identifier convention, so all platforms and the AI
// skill agree on how a canonical kebab-case icon name is spelled.
//
//   canonical      cart-large-2          (style: bold-duotone)
//   camel          cartLarge2            Swift enum case, web data export stem
//   pascal         CartLarge2            Compose accessor, React component stem
//   (a name that starts with a digit: 0-circle -> _0Circle, see digitSafe; snake and flat never get the prefix)
//   snake          cart_large_2          Android resource stem
//   flat           cartlarge2            package / namespace segment (styles: boldduotone)
//
// A single-style pack (pack.json lists exactly one style, e.g. Lucide) never
// shows its style in a public identifier. identifiers() and packNames() are the
// one place every emitter and the skill take those names from:
//
//                  multi-style (Solar, bold-duotone)      single-style (Lucide)
//   swift icon     .cartLarge2                            .cartLarge2
//   swift type     SolarIcon / product SolarIconsBold...  LucideIcon / product LucideIcons
//   android res    solar_cart_large_2_bold_duotone        lucide_cart_large_2
//   compose        SolarIcons.BoldDuotone.CartLarge2      LucideIcons.CartLarge2
//   web data       cartLarge2BoldDuotone                  cartLarge2Icon
//   web component  CartLarge2BoldDuotone                  CartLarge2Icon
//   web symbol     solar-cart-large-2-bold-duotone        lucide-cart-large-2
//
// Three public names of a pack are spelled from "identifier stems" (pack.json
// "identifiers", see identifierStems): collection (Swift product/module stem and
// the Compose object), icon (the Swift enum; its style type is <icon>Style) and
// label (Swift argument label and static function; decorative<Label>). The
// defaults (<Pack>Icons, <Pack>Icon, the pack id) reproduce the names above;
// Heroicons sets Heroicons / Heroicon / heroicon. Everything keyed by the pack
// id (Gradle modules, drawable prefix, Kotlin package, npm package, sprite ids,
// the skill's --pack) never uses a stem.

// A canonical name may start with a digit (Bootstrap Icons: 0-circle, 1-square-fill, 123). Identifiers are spelled by digitSafe() below.
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function assertKebab(name) {
  if (!KEBAB.test(name)) throw new Error(`[naming] "${name}" is not a canonical kebab-case name`)
}

const segments = (name) => name.split('-')
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * The one rule for names that start with a digit: an identifier that would start with a digit gets a single underscore prefix, and
 * nothing else about it changes (0-circle -> _0Circle, 123 -> _123, heart -> heart). Swift (._0Circle), Kotlin (`object`
 * member, file and JVM class names: _0Circle, _0CircleKt) and JavaScript (_0CircleIcon) all accept a leading underscore. It is applied
 * to the identifier forms only (camel, pascal); the Android resource name (snake: bootstrap_0_circle, the pack prefix leads), the web
 * deep imports, svg files and sprite ids keep the canonical spelling and never get the prefix.
 */
export const digitSafe = (id) => (/^[0-9]/.test(id) ? `_${id}` : id)
/** True for a canonical name whose identifier forms get the underscore prefix. */
export const startsWithDigit = (name) => /^[0-9]/.test(name)

export const camel = (name) => {
  const [first, ...rest] = segments(name)
  return digitSafe(first + rest.map(cap).join(''))
}
export const pascal = (name) => digitSafe(segments(name).map(cap).join(''))
export const snake = (name) => segments(name).join('_')
/** Separator-free lowercase form, for package/namespace segments: bold-duotone -> boldduotone. */
export const flat = (name) => segments(name).join('')

// Swift keywords that need backticks when used as an enum case name.
// (`.heart` style member access never needs them at the call site.)
export const SWIFT_KEYWORDS = new Set([
  'associatedtype', 'class', 'deinit', 'enum', 'extension', 'fileprivate', 'func', 'import', 'init', 'inout',
  'internal', 'let', 'open', 'operator', 'private', 'precedencegroup', 'protocol', 'public', 'rethrows', 'static',
  'struct', 'subscript', 'typealias', 'var', 'break', 'case', 'catch', 'continue', 'default', 'defer', 'do', 'else',
  'fallthrough', 'for', 'guard', 'if', 'in', 'repeat', 'return', 'throw', 'switch', 'where', 'while', 'Any', 'as',
  'await', 'false', 'is', 'nil', 'self', 'Self', 'super', 'throws', 'true', 'try', 'Type', 'Protocol',
])

/** Swift enum case declaration name, backtick-escaped when it is a keyword. */
export const swiftCase = (name) => {
  const id = camel(name)
  return SWIFT_KEYWORDS.has(id) ? `\`${id}\`` : id
}

const STEM_KEYS = ['collection', 'icon', 'label']

/** Checks the shape of a pack.json "identifiers" block. Throws "[naming] ..." messages. */
export function validateIdentifierStems(block) {
  const fail = (msg) => {
    throw new Error(`[naming] "identifiers": ${msg}`)
  }
  if (block === null || typeof block !== 'object' || Array.isArray(block)) fail('must be an object')
  for (const key of Object.keys(block)) if (!STEM_KEYS.includes(key)) fail(`unknown key "${key}" (expected ${STEM_KEYS.join(', ')})`)
  for (const key of ['collection', 'icon']) {
    if (block[key] !== undefined && (typeof block[key] !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(block[key]))) fail(`"${key}" must be a PascalCase identifier such as Heroicons (got ${JSON.stringify(block[key])})`)
  }
  if (block.label !== undefined) {
    if (typeof block.label !== 'string' || !/^[a-z][A-Za-z0-9]*$/.test(block.label)) fail(`"label" must be a lowerCamelCase identifier such as heroicon (got ${JSON.stringify(block.label)})`)
    if (SWIFT_KEYWORDS.has(block.label)) fail(`"label" ${JSON.stringify(block.label)} is a Swift keyword`)
  }
}

/**
 * The identifier stems of a pack: pack.json "identifiers" with the defaults filled in.
 * Accepts a loaded Pack, a parsed pack.json, or a bare `{ id }` (tests).
 * @returns {{ collection: string, icon: string, label: string }}
 */
export function identifierStems(pack) {
  const given = pack.meta?.identifiers ?? pack.identifiers ?? {}
  validateIdentifierStems(given)
  const Pack = pascal(pack.id)
  return { collection: given.collection ?? `${Pack}Icons`, icon: given.icon ?? `${Pack}Icon`, label: given.label ?? pack.id }
}

/** The decorative initializer / factory label for a label stem: heroicon -> decorativeHeroicon. */
export const decorativeLabel = (label) => `decorative${cap(label)}`

/** True for a pack whose pack.json lists exactly one style (accepts a loaded Pack or a parsed pack.json). */
export const isSingleStyle = (pack) => pack.styles.length === 1

/**
 * Identifier set for one icon, for every platform.
 *
 * `pack` must be a loaded Pack (or any object with `id` and `styles`): that is
 * what selects the single-style shape. A bare pack id is refused, because it
 * cannot say whether the style belongs in the identifier and would silently
 * produce `lucide_heart_regular`. In the single-style shape `style` is ignored
 * and the result has `style: null`.
 *
 * @param {{ id: string, styles: object[] }} pack   a loaded Pack
 * @param {string} name   canonical icon name
 * @param {string} [style]  canonical style id, e.g. 'bold-duotone' (ignored for single-style packs)
 */
export function identifiers(pack, name, style) {
  if (typeof pack === 'string') throw new Error(`[naming] identifiers("${pack}", ...): pass the loaded pack, not its id; the pack decides whether the style is part of the identifiers`)
  if (isSingleStyle(pack)) return singleStyleIdentifiers(pack, name)
  if (style === undefined) throw new Error(`[naming] identifiers(${pack.id}, ${name}): a style is required for a multi-style pack`)
  const stems = identifierStems(pack)
  pack = pack.id
  return {
    name,
    style,
    swift: {
      icon: camel(name), // .cartLarge2
      style: camel(style), // .boldDuotone
      product: `${stems.collection}${pascal(style)}`, // SolarIconsBoldDuotone
    },
    android: {
      drawable: `${snake(pack)}_${snake(name)}_${snake(style)}`, // solar_cart_large_2_bold_duotone
      composeObject: `${stems.collection}.${pascal(style)}`, // SolarIcons.BoldDuotone
      composeName: pascal(name), // CartLarge2
    },
    web: {
      data: camel(name) + pascal(style), // cartLarge2BoldDuotone
      component: pascal(name) + pascal(style), // CartLarge2BoldDuotone
      symbol: `${pack}-${name}-${style}`, // solar-cart-large-2-bold-duotone
    },
  }
}

function singleStyleIdentifiers(loaded, name) {
  const stems = identifierStems(loaded)
  const pack = loaded.id
  return {
    name,
    style: null,
    swift: {
      icon: camel(name), // .cartLarge2
      enumName: stems.icon, // LucideIcon
      product: stems.collection, // LucideIcons: the one product / module
    },
    android: {
      drawable: `${snake(pack)}_${snake(name)}`, // lucide_cart_large_2
      composeObject: stems.collection, // LucideIcons
      composeName: pascal(name), // CartLarge2
    },
    web: {
      data: `${camel(name)}Icon`, // cartLarge2Icon (the suffix keeps map/image/import/delete from shadowing globals or keywords)
      component: `${pascal(name)}Icon`, // CartLarge2Icon
      symbol: `${pack}-${name}`, // lucide-cart-large-2
    },
  }
}

/**
 * Pack-level names of a single-style pack: modules, artifacts, packages.
 * Multi-style packs keep their per-style layout in the emitters.
 * @param {{ id: string, styles: object[] }} pack
 * @param {{ npmScope: string, mavenGroup: string, swiftPackage: string }} config
 */
export function packNames(pack, config) {
  if (!isSingleStyle(pack)) throw new Error(`[naming] packNames: ${pack.id} has ${pack.styles.length} styles; only single-style packs have one set of pack-level names`)
  const stems = identifierStems(pack)
  const composePackage = `${config.mavenGroup}.${pack.id}.compose`
  return {
    swift: {
      package: config.swiftPackage, // Package.swift name (shared by every pack)
      product: stems.collection, // import LucideIcons
      enumName: stems.icon, // LucideIcon
      initLabel: stems.label, // Image(lucide: .heart)
      initDecorative: decorativeLabel(stems.label), // Image(decorativeLucide: .heart)
      uiKitFactory: stems.label, // UIImage.lucide(.heart)
    },
    android: {
      drawableModule: `${pack.id}-drawable`,
      composeModule: `${pack.id}-compose`,
      drawableNamespace: `${config.mavenGroup}.${pack.id}`,
      composePackage, // import dev.iconkit.lucide.compose.Heart
      composeObject: stems.collection, // import dev.iconkit.lucide.compose.LucideIcons
      drawablePrefix: `${snake(pack.id)}_`, // @drawable/lucide_heart
    },
    web: {
      npmName: `${config.npmScope}/icons-${pack.id}`, // @iconkit/icons-lucide
      dir: `icons-${pack.id}`, // web/icons-lucide
      symbolPrefix: `${pack.id}-`, // sprite ids
    },
  }
}

/**
 * Pack-level public names of any pack (single- or multi-style), spelled from its identifier
 * stems and id. packNames() above is the single-style subset the emitters used first; this one
 * also covers multi-style packs, so a platform emitter can take every module, product, type and
 * label from one place.
 *
 *   Solar    swift: collection SolarIcons,  enumName SolarIcon,    styleType SolarIconStyle,    initLabel solar,    products { bold: SolarIconsBold, ... }, core SolarIconsCore, tests SolarIconsTests
 *   Heroicons swift: collection Heroicons,   enumName Heroicon,     styleType HeroiconStyle,     initLabel heroicon, products { outline: HeroiconsOutline, ... }, core HeroiconsCore, tests HeroiconsTests
 *   Lucide   swift: collection LucideIcons, enumName LucideIcon,   product (= collection) LucideIcons, core null
 *
 * @param {{ id: string, styles: object[] }} pack   a loaded Pack
 * @param {{ npmScope: string, mavenGroup: string, swiftPackage: string }} config
 */
export function packLevelNames(pack, config) {
  const stems = identifierStems(pack)
  const single = isSingleStyle(pack)
  const id = pack.id
  const styleIds = pack.styles.map((s) => s.id)
  const group = config.mavenGroup
  return {
    stems,
    single,
    swift: {
      package: config.swiftPackage,
      collection: stems.collection,
      enumName: stems.icon,
      styleType: `${stems.icon}Style`,
      initLabel: stems.label,
      initDecorative: decorativeLabel(stems.label),
      uiKitFactory: stems.label,
      /** style id -> SwiftPM product / module (a single-style pack: its one product under every style id) */
      products: Object.fromEntries(styleIds.map((s) => [s, single ? stems.collection : `${stems.collection}${pascal(s)}`])),
      core: single ? null : `${stems.collection}Core`,
      testTarget: `${stems.collection}Tests`,
      /** partial style id -> its own icon enum and style type (Tabler filled: TablerFilledIcon / TablerFilledIconStyle); empty when every style covers every icon */
      partial: Object.fromEntries(
        pack.styles
          .filter((s) => s.coverage === 'partial')
          .map((s) => {
            const enumName = stems.icon.endsWith('Icon') ? `${stems.icon.slice(0, -4)}${pascal(s.id)}Icon` : `${stems.icon}${pascal(s.id)}`
            return [s.id, { enumName, styleType: `${enumName}Style` }]
          }),
      ),
    },
    android: {
      composeObject: stems.collection,
      composePackage: `${group}.${id}.compose`,
      drawablePrefix: `${snake(id)}_`,
      /** style id -> Gradle module (a single-style pack: the one module under every style id) */
      drawableModules: Object.fromEntries(styleIds.map((s) => [s, single ? `${id}-drawable` : `${id}-drawable-${s}`])),
      composeModules: Object.fromEntries(styleIds.map((s) => [s, single ? `${id}-compose` : `${id}-compose-${s}`])),
      composeCoreModule: single ? null : `${id}-compose-core`,
    },
    web: {
      npmName: `${config.npmScope}/icons-${id}`,
      dir: `icons-${id}`,
      symbolPrefix: `${id}-`,
    },
  }
}

/**
 * Cross-pack check: two packs of one repository must not end up with the same public name.
 * Run it on every configured pack, after all of them are loaded (loadPack sees one pack only).
 * Covers the Swift modules/targets/types (one namespace: a module and a type of the same name
 * shadow each other), the Swift argument labels and static functions, the Compose objects, the
 * Gradle modules, the Kotlin packages and namespaces, and the npm package names. Names that are
 * spelled from the pack id are included too, so a hand-written pack id cannot collide either.
 * @param {{ id: string, styles: object[] }[]} packs
 * @param {{ npmScope: string, mavenGroup: string, swiftPackage: string }} config
 */
export function assertPacksCompatible(packs, config) {
  const spaces = {}
  const claim = (space, name, owner) => {
    const seen = (spaces[space] ??= new Map())
    if (seen.has(name)) {
      const other = seen.get(name)
      throw new Error(`[naming] ${space} collision: ${other} and ${owner} both become "${name}"`)
    }
    seen.set(name, owner)
  }
  for (const pack of packs) {
    const n = packLevelNames(pack, config)
    const who = (what) => `${pack.id} (${what})`
    const single = n.single
    claim('Swift module/type', n.swift.collection, who('collection'))
    if (!single) {
      for (const [style, product] of Object.entries(n.swift.products)) claim('Swift module/type', product, who(`product of ${style}`))
      claim('Swift module/type', n.swift.core, who('core target'))
    }
    claim('Swift module/type', n.swift.testTarget, who('test target'))
    claim('Swift module/type', n.swift.enumName, who('icon enum'))
    claim('Swift module/type', n.swift.styleType, who('style type'))
    for (const [style, p] of Object.entries(n.swift.partial)) {
      claim('Swift module/type', p.enumName, who(`icon enum of the partial style ${style}`))
      claim('Swift module/type', p.styleType, who(`style type of the partial style ${style}`))
    }
    claim('Swift label', n.swift.initLabel, who('label'))
    claim('Swift label', n.swift.initDecorative, who('decorative label'))
    claim('Compose object', n.android.composeObject, who('collection'))
    for (const m of [...Object.values(n.android.drawableModules), ...Object.values(n.android.composeModules), n.android.composeCoreModule]) {
      if (m) claim('Gradle module', m, who('module'))
    }
    claim('Kotlin package', n.android.composePackage, who('compose package'))
    for (const s of pack.styles) {
      if (!single) {
        claim('Kotlin package', `${n.android.composePackage}.${flat(s.id)}`, who(`compose package of ${s.id}`))
        claim('Kotlin package', `${config.mavenGroup}.${pack.id}.${flat(s.id)}`, who(`drawable namespace of ${s.id}`))
      }
    }
    if (single) claim('Kotlin package', `${config.mavenGroup}.${pack.id}`, who('drawable namespace'))
    claim('npm package', n.web.npmName, who('package'))
    claim('Android drawable prefix', n.android.drawablePrefix, who('prefix'))
  }
}

/**
 * One file stem per icon that stays unique on case-insensitive file systems
 * (macOS and Windows would fold `LetterS.kt` and `Letters.kt` into one file, and
 * the compiler would overwrite `LetterSKt.class` with `LettersKt.class`).
 * The stem is `pascal(name)` unless another name differs from it only by case;
 * every member of such a group becomes `Pascal_snake` (`LetterS_letter_s`,
 * `Letters_letters`), independent of the order the names arrive in.
 * @param {string[]} names
 * @returns {Map<string, string>} name -> stem
 */
export function fileStems(names) {
  const groups = new Map()
  for (const name of names) {
    const key = pascal(name).toLowerCase()
    groups.set(key, [...(groups.get(key) ?? []), name])
  }
  const out = new Map()
  for (const group of groups.values()) {
    for (const name of group) out.set(name, group.length === 1 ? pascal(name) : `${pascal(name)}_${snake(name)}`)
  }
  return out
}

// Members every generated Swift enum already has; an icon with one of these
// camel names would not compile.
const SWIFT_RESERVED_MEMBERS = new Set(['allCases', 'rawValue', 'hashValue', 'init', 'self', 'Type', 'Protocol', 'accessibilityLabel', 'assetName'])

// Words that cannot be an identifier without the "Icon" suffix or backticks on
// some platform. Suffixed web names (heartIcon) and PascalCase Kotlin names
// (Heart) cannot hit these; the checks below make that explicit instead of lucky.
export const JS_RESERVED = new Set([
  'arguments', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'enum', 'eval', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'implements', 'import',
  'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package', 'private', 'protected', 'public', 'return',
  'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield',
])
export const KOTLIN_KEYWORDS = new Set([
  'as', 'break', 'class', 'continue', 'do', 'else', 'false', 'for', 'fun', 'if', 'in', 'interface', 'is', 'null',
  'object', 'package', 'return', 'super', 'this', 'throw', 'true', 'try', 'typealias', 'typeof', 'val', 'var', 'when', 'while',
])
// Members of the generated `object LucideIcons` / Kotlin Any that an accessor named like them would shadow.
const KOTLIN_RESERVED_MEMBERS = new Set(['Companion', 'toString', 'hashCode', 'equals'])

/**
 * Throws when two canonical names collapse to the same identifier under any
 * convention, or when a name cannot be an identifier on some platform.
 * Run for every pack on every generation.
 * @param {string[]} names
 * @param {{ flat?: boolean }} [options]  flat: also check the separator-free form (style ids)
 */
export function assertNoCollisions(names, options = {}) {
  const conventions = [['camel', camel], ['pascal', pascal], ['snake', snake]]
  if (options.flat) conventions.push(['flat', flat])
  for (const [label, fn] of conventions) {
    const seen = new Map()
    for (const name of names) {
      assertKebab(name)
      const id = fn(name)
      if (seen.has(id)) {
        throw new Error(`[naming] ${label} collision: "${seen.get(id)}" and "${name}" both become "${id}"`)
      }
      seen.set(id, name)
    }
  }
  for (const name of names) {
    if (SWIFT_RESERVED_MEMBERS.has(camel(name))) {
      throw new Error(`[naming] "${name}" becomes "${camel(name)}", which clashes with a built-in Swift member`)
    }
  }
  if (options.singleStyle) assertSingleStyleIdentifiers(names, options.pack ?? 'pack')
}

/**
 * Cross-style collisions of a multi-style pack: the style is part of the public identifier of an icon, so two (name, style) pairs of one pack must not
 * spell the same Android resource name, web data export, web component or sprite symbol (an icon `home` in the style `outlined-fill` is
 * `material_home_outlined_fill`; an icon `home-outlined` in a style `fill` would be the same). assertNoCollisions checks the names of one style only.
 * Run for every multi-style pack on every load.
 * @param {{ id: string, styles: { id: string }[] }} pack   a loaded Pack or parsed pack.json (must have `styles`)
 * @param {string[]} names
 */
export function assertNoCrossStyleCollisions(pack, names) {
  if (isSingleStyle(pack)) return
  const families = {
    'android drawable': (ids) => ids.android.drawable,
    'web data export': (ids) => ids.web.data,
    'web component': (ids) => ids.web.component,
    'sprite symbol': (ids) => ids.web.symbol,
  }
  const seen = Object.fromEntries(Object.keys(families).map((label) => [label, new Map()]))
  for (const style of pack.styles) {
    for (const name of names) {
      const ids = identifiers(pack, name, style.id)
      for (const [label, pick] of Object.entries(families)) {
        const id = pick(ids)
        const other = seen[label].get(id)
        if (other !== undefined) throw new Error(`[naming] ${pack.id} ${label} collision: ${other} and ${name} (${style.id}) both become "${id}"`)
        seen[label].set(id, `${name} (${style.id})`)
      }
    }
  }
}

/**
 * Checks the identifiers of a single-style pack exactly as emitters spell them
 * (see singleStyleIdentifiers): per platform namespace they must be unique and
 * must not be a reserved word where the platform has no escape. Names that
 * differ only in letter case (Lucide: letter-s / letters -> LetterS / Letters)
 * are legal identifiers but cannot share a file name on a case-insensitive file
 * system; emitters that write one file per icon take their stems from fileStems().
 */
function assertSingleStyleIdentifiers(names, pack) {
  const families = {
    'swift case': (ids) => ids.swift.icon,
    'android drawable': (ids) => ids.android.drawable,
    'compose accessor': (ids) => ids.android.composeName,
    'web data export': (ids) => ids.web.data,
    'web component': (ids) => ids.web.component,
    'sprite symbol': (ids) => ids.web.symbol,
  }
  const all = names.map((name) => identifiers({ id: pack, styles: [{}] }, name))
  for (const [label, pick] of Object.entries(families)) {
    const seen = new Map()
    for (const ids of all) {
      const id = pick(ids)
      if (seen.has(id)) {
        throw new Error(`[naming] ${pack} ${label} collision: "${seen.get(id)}" and "${ids.name}" both become "${id}"`)
      }
      seen.set(id, ids.name)
    }
  }
  for (const ids of all) {
    if (JS_RESERVED.has(ids.web.data) || JS_RESERVED.has(ids.web.component)) {
      throw new Error(`[naming] "${ids.name}" becomes a reserved JavaScript word (${ids.web.data})`)
    }
    if (KOTLIN_KEYWORDS.has(ids.android.composeName) || KOTLIN_RESERVED_MEMBERS.has(ids.android.composeName)) {
      throw new Error(`[naming] "${ids.name}" becomes the Kotlin name "${ids.android.composeName}", which clashes with a keyword or built-in member`)
    }
    for (const [what, id] of [['Swift case', ids.swift.icon], ['Compose accessor', ids.android.composeName], ['web data export', ids.web.data], ['web component', ids.web.component]]) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) throw new Error(`[naming] "${ids.name}" becomes the ${what} "${id}", which is not a valid identifier (a leading digit gets one underscore prefix, see digitSafe)`)
    }
    if (!/^[a-z][a-z0-9_]*$/.test(ids.android.drawable)) {
      throw new Error(`[naming] "${ids.name}" becomes the Android resource name "${ids.android.drawable}", which is not a valid resource name`)
    }
  }
}
