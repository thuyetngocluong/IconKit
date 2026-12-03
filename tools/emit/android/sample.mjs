// Generated index for the sample gallery (src/gallery of the sample app only).
//
// The libraries deliberately have no name -> icon lookup, because that would
// stop R8 from removing unused icons. A gallery that shows every icon has to
// reference every icon statically, so it keeps that index in the sample module
// where it cannot affect library consumers.
//
// Everything the gallery prints in its code snippets (packages, coordinates,
// resource names) comes from here, i.e. from icons.config.json, not from
// literals in the hand-written sample code.

import { flat } from '../../lib/naming.mjs'
import { kstring as kstr } from './compose.mjs'
import { searchCatalogName as catalogName } from '../../lib/search-catalog.mjs'

const CHUNK = 250 // keeps every generated method far below the 64 KB bytecode limit
// A Kotlin file becomes one JVM class whose constant pool is limited to 65,535 entries ("Class too large"): 2,151 icons (Lucide) fit in one
// file, 5,525 (Tabler outline) do not. A style with more entries than this puts the rest into extra files of the same package.
const MAX_ROWS_PER_FILE = 3000

// The index is lazy twice over, because a debug build pays for every class the process loads:
//  - per pack and style: Gallery<Key>Index.kt holds only the metadata of a style (and its icon count, a constant), and a reference to the function that builds
//    the entries; the entries live in Gallery<Key>Entries[Part<N>].kt, whose classes load when that style is first shown. Nothing of a pack or style that is not shown is built.
//  - per icon: an entry holds a name, a drawable id and a position in a `when`; it does not hold a lambda per icon (every lambda is a class to load: 29,200 of them took seconds).
//    The ImageVector of an icon is looked up by position (VectorSource) when the icon is drawn.

export function galleryIndexFile(pack, style, naming, config, header, indexPackage) {
  return galleryIndexFiles(pack, style, naming, config, header, indexPackage).get(galleryIndexName(pack, style, naming))
}

/**
 * Every file of one style's index: `Gallery<Key>Index.kt` (metadata, constant count), `Gallery<Key>Entries.kt` (the entries) and, when the style has more than
 * MAX_ROWS_PER_FILE icons, `Gallery<Key>EntriesPart<N>.kt` files for the rest.
 */
export function galleryIndexFiles(pack, style, naming, config, header, indexPackage) {
  const { id } = style
  const single = naming.isSingleStyle(pack)
  const names = single ? naming.packNames(pack, config).android : null
  const pascalStyle = galleryKey(pack, style, naming)
  const objectName = naming.identifiers(pack, pack.names[0], id).android.composeObject
  const rows = pack.namesIn(id).map((name) => {
    const ids = naming.identifiers(pack, name, id)
    // imported under an alias: an icon called "r" or "gallery-entry" must not clash with R / GalleryEntry
    return { name, accessor: ids.android.composeName, alias: `i_${naming.snake(name)}`, drawable: ids.android.drawable }
  })
  const first = naming.identifiers(pack, pack.names[0], id).android.drawable
  const drawableSuffix = single ? '' : `_${naming.snake(id)}`
  const drawablePrefix = single ? names.drawablePrefix : first.slice(0, first.indexOf(naming.snake(pack.names[0])))
  const composePkg = single ? names.composePackage : `${config.mavenGroup}.${pack.id}.compose.${flat(id)}`
  const drawablePkg = single ? names.drawableNamespace : `${config.mavenGroup}.${pack.id}.${flat(id)}`
  const key = galleryKey(pack, style, naming)
  const slices = []
  for (let i = 0; i < rows.length; i += MAX_ROWS_PER_FILE) slices.push(rows.slice(i, i + MAX_ROWS_PER_FILE))
  const imports = (slice) => `import ${single ? composePkg : `${config.mavenGroup}.${pack.id}.compose`}.${objectName.split('.')[0]}
import ${drawablePkg}.R
import dev.iconkit.sample.gallery.GalleryEntry
import dev.iconkit.sample.gallery.VectorSource
${slice.map((r) => `import ${composePkg}.${r.accessor} as ${r.alias}`).join('\n')}`
  // One file's code: the entries (name, drawable id, position) in functions of CHUNK rows, and the VectorSource of the file, whose `when` over the position is
  // split into functions of CHUNK rows too. The position is within the file's own rows.
  const body = (slice) => {
    const entries = []
    const vectors = []
    for (let i = 0; i < slice.length; i += CHUNK) {
      const part = slice.slice(i, i + CHUNK)
      entries.push(
        `private fun entries${entries.length}() = listOf(\n` +
          part.map((r, j) => `    GalleryEntry(${kstr(r.name)}, R.drawable.${r.drawable}, vectors, ${i + j}),`).join('\n') +
          `\n)\n`,
      )
      vectors.push(
        `private fun vector${vectors.length}(i: Int) = when (i) {\n` +
          part.map((r, j) => `    ${i + j} -> ${objectName}.${r.alias}`).join('\n') +
          `\n    else -> error("no icon at position $i")\n}\n`,
      )
    }
    const dispatch = vectors.map((_, n) => `        ${n} -> vector${n}(i)`).join('\n')
    return { entries, vectors, source: `private val vectors = VectorSource { i ->\n    when (i / ${CHUNK}) {\n${dispatch}\n        else -> error("no icon at position $i")\n    }\n}\n` }
  }
  const files = new Map()
  const fileOf = (n) => (n === 0 ? `Gallery${key}Entries.kt` : `Gallery${key}EntriesPart${n}.kt`)
  const fnOf = (n) => (n === 0 ? `gallery${key}Entries0` : `gallery${key}Part${n}`)
  slices.forEach((slice, n) => {
    const { entries, vectors, source } = body(slice)
    files.set(
      fileOf(n),
      `// ${header}
package ${indexPackage}

${imports(slice)}

${source}
${entries.join('\n')}
${vectors.join('\n')}
internal fun ${fnOf(n)}(): List<GalleryEntry> = ${entries.map((_, i) => `entries${i}()`).join(' + ')}
`,
    )
  })
  const entriesFile = fileOf(0)
  // the entry point of the style: the first file's list followed by the lists of the extra files
  const entriesFn = `gallery${key}Entries`
  const entriesExpr = slices.map((_, n) => `${fnOf(n)}()`).join(' + ')
  files.set(
    entriesFile,
    files.get(entriesFile) + `\n/** The entries of this style, in index order. Called once, when the style is first shown. */\ninternal fun ${entriesFn}(): List<GalleryEntry> = ${entriesExpr}\n`,
  )
  const label = single ? pack.displayName : id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
  const coordinate = (kind) => `${config.mavenGroup}:${single ? `${pack.id}-${kind}` : `${pack.id}-${kind}-${id}`}:${config.version}`
  const main = `// ${header}
package ${indexPackage}

import dev.iconkit.sample.gallery.GalleryStyle

/** Metadata only: the entries are built by [${entriesFn}] when the style is first shown (see tools/emit/android/sample.mjs). */
internal val gallery${pascalStyle}: GalleryStyle = GalleryStyle(
    id = ${kstr(id)},
    label = ${kstr(label)},
    duotone = ${style.duotone},
    hasStyles = ${!single},
    composeObject = ${kstr(objectName)},
    corePackage = ${kstr(single ? composePkg : `${config.mavenGroup}.${pack.id}.compose`)},
    packName = ${kstr(naming.pascal(pack.id))},
    composePackage = ${kstr(composePkg)},
    composeCoordinate = ${kstr(coordinate('compose'))},
    drawableNamespace = ${kstr(drawablePkg)},
    drawableCoordinate = ${kstr(coordinate('drawable'))},
    drawablePrefix = ${kstr(drawablePrefix)},
    drawableSuffix = ${kstr(drawableSuffix)},
    designSize = ${pack.sizeOf(id).display},
    count = ${rows.length},
    entriesOf = ::${entriesFn},
)
`
  return new Map([[galleryIndexName(pack, style, naming), main], ...files])
}

/** Key of one gallery index: the pack for a single-style pack, pack and style otherwise (two packs can both have an `outline` style). */
const galleryKey = (pack, style, naming) => (naming.isSingleStyle(pack) ? naming.pascal(pack.id) : `${naming.pascal(pack.id)}${naming.pascal(style.id)}`)

/** File name of one generated index: per style for a multi-style pack, per pack for a single-style one. */
export const galleryIndexName = (pack, style, naming) => `Gallery${galleryKey(pack, style, naming)}Index.kt`

/** The list of all packs with their styles, in config order. */
export function galleryPacksFile(packs, naming, header, indexPackage) {
  const variable = (pack, style) => `gallery${galleryKey(pack, style, naming)}`
  return `// ${header}
package ${indexPackage}

import dev.iconkit.sample.gallery.GalleryPack

${packs.map((p) => `/** Name of the generated search catalog of ${p.displayName} in the sample's assets. */\nconst val CATALOG_ASSET_${p.id.toUpperCase()} = ${kstr(catalogName(p))}`).join('\n\n')}

internal val galleryPacks: List<GalleryPack> = listOf(
${packs
  .map(
    (p) => `    GalleryPack(
        id = ${kstr(p.id)},
        title = ${kstr(p.displayName)},
        catalogAsset = CATALOG_ASSET_${p.id.toUpperCase()},
        styles = listOf(${p.styles.map((s) => variable(p, s)).join(', ')}),
    ),`,
  )
  .join('\n')}
)
`
}

export { searchCatalogName as catalogName, searchCatalogTsv as catalogTsv } from '../../lib/search-catalog.mjs'
