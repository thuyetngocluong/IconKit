package dev.iconkit.sample.gallery

import android.content.Context
import androidx.annotation.DrawableRes
import androidx.compose.ui.graphics.vector.ImageVector

/**
 * Where the ImageVector of an icon comes from: generated, one per index file, as a `when` over the position of the icon in that file.
 * (A lambda per icon would be a class per icon to load; the gallery has tens of thousands of icons.)
 */
fun interface VectorSource {
    fun vector(index: Int): ImageVector
}

/** One icon of one style. The ImageVector is only built when [vector] is called. */
class GalleryEntry(
    val name: String,
    @DrawableRes val drawable: Int,
    private val source: VectorSource,
    private val index: Int,
) {
    fun vector(): ImageVector = source.vector(index)
}

/** One icon pack with its styles (a single-style pack has exactly one). Generated, in configuration order. */
class GalleryPack(
    val id: String,
    val title: String,
    /** Name of the search catalog in the sample's assets. */
    val catalogAsset: String,
    val styles: List<GalleryStyle>,
) {
    /** Screen heading: "Solar icons"; a name that already ends in "icons" or "symbols" ("Heroicons", "Material Symbols") is not doubled. */
    val heading: String get() = if (title.endsWith("icons", ignoreCase = true) || title.endsWith("symbols", ignoreCase = true)) title else "$title icons"
}

/**
 * One style of a pack. Instances are generated (see tools/emit/android/sample.mjs) together
 * with the index of all icons, so every name below follows icons.config.json.
 *
 * This index is the name -> icon lookup the libraries refuse to ship: it keeps every icon
 * reachable, which is exactly why it lives in the sample's `gallery` flavor only. The metadata is cheap; the entries are built lazily, per style.
 */
class GalleryStyle(
    val id: String,
    val label: String,
    val duotone: Boolean,
    /** False for a single-style pack (Lucide): there is nothing to pick, the style chips are hidden. */
    val hasStyles: Boolean,
    val composeObject: String,
    /** Package of the `<Pack>Icons` object (the part of [composePackage] before the style). */
    val corePackage: String,
    /** Name used in `import ... as <alias>` of the drawable R class, e.g. "Solar". */
    val packName: String,
    val composePackage: String,
    val composeCoordinate: String,
    val drawableNamespace: String,
    val drawableCoordinate: String,
    val drawablePrefix: String,
    val drawableSuffix: String,
    /** Size in dp the drawable and the ImageVector have by themselves (the style's design size: 24, 24, 20 or 16 for Heroicons). */
    val designSize: Int,
    /** Number of icons of the style, a constant of the generated index: counts shown in the UI never build [entries]. */
    val count: Int,
    entriesOf: () -> List<GalleryEntry>,
) {
    /** Built the first time the style is shown, not before (nothing of a pack or style that is not shown is built). */
    val entries: List<GalleryEntry> by lazy(entriesOf)
}

/** What the gallery knows about an icon besides its drawing: category, tags and the like, and the data its search ranks on. */
class IconInfo(val name: String, val category: String, val words: List<String>) {
    val search = SearchEntry(name, category, words)
}

/** Search data from the generated assets/<pack>-catalog.tsv ([GalleryPack.catalogAsset]): name, category, comma separated terms. */
fun loadCatalog(context: Context, asset: String): Map<String, IconInfo> =
    context.assets.open(asset).bufferedReader().useLines { lines ->
        lines.filter { it.isNotBlank() }.map { line ->
            val cells = line.split('\t')
            IconInfo(cells[0], cells.getOrElse(1) { "" }, cells.getOrElse(2) { "" }.split(',').filter { it.isNotBlank() })
        }.associateBy { it.name }
    }
