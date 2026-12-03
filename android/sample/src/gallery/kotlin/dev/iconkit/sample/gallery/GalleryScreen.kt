package dev.iconkit.sample.gallery

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.iconkit.solar.compose.SolarIcons
import dev.iconkit.solar.compose.linear.CloseCircle
import dev.iconkit.solar.compose.linear.Copy
import dev.iconkit.solar.compose.linear.Magnifier

/** Milliseconds of silence in the search field before the grid is re-ranked. */
private const val SEARCH_DEBOUNCE_MS = 120L

/** Result of the last ranking, with the style it was made for. */
private class RankedResult(val style: GalleryStyle, val entries: List<GalleryEntry>)

private val Swatches = listOf(
    Color(0xFFE91E63), Color(0xFFFF9800), Color(0xFF4CAF50), Color(0xFF2196F3), Color(0xFF9C27B0),
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun GalleryScreen(
    packs: List<GalleryPack>,
    initial: GalleryInitialState,
    onOpenViewScreen: () -> Unit,
) {
    val context = LocalContext.current
    var packId by rememberSaveable { mutableStateOf(initial.packId ?: packs.first().id) }
    val pack = packs.firstOrNull { it.id == packId } ?: packs.first()
    val styles = pack.styles
    // The search catalog of the pack (about 0.5 MB for Tabler) is read off the main thread; null while it loads.
    var loadedCatalog by remember { mutableStateOf<Pair<GalleryPack, Map<String, IconInfo>>?>(null) }
    LaunchedEffect(pack) {
        if (loadedCatalog?.first !== pack) {
            val map = withContext(Dispatchers.Default) { loadCatalog(context, pack.catalogAsset) }
            loadedCatalog = pack to map
        }
    }
    val catalog = loadedCatalog?.takeIf { it.first === pack }?.second

    var styleId by rememberSaveable { mutableStateOf(initial.styleId ?: styles.first().id) }
    var query by rememberSaveable { mutableStateOf(initial.query) }
    var drawableMode by rememberSaveable { mutableStateOf(initial.drawableMode) }
    var tintArgb by rememberSaveable { mutableIntStateOf(initial.tint ?: 0) } // 0 = follow the theme
    var sizeDp by rememberSaveable { mutableIntStateOf(initial.sizeDp) }
    var selected by rememberSaveable { mutableStateOf(initial.detail) }

    val style = styles.firstOrNull { it.id == styleId } ?: styles.first()
    val tint = if (tintArgb != 0) Color(tintArgb) else MaterialTheme.colorScheme.onSurface
    // Icons of the pack (its fullest style): a style with fewer entries covers only part of them.
    val packTotal = pack.styles.maxOf { it.count }
    val partial = style.count < packTotal
    // Ranking up to 5,525 icons takes tens of milliseconds, so it runs off the main thread, after a short pause in typing
    // (the grid keeps showing the previous result of the same style meanwhile). The result is the same as ranking on the main thread.
    var ranked by remember { mutableStateOf<RankedResult?>(null) }
    LaunchedEffect(style, query, catalog) {
        if (query.isBlank()) {
            ranked = null
            return@LaunchedEffect
        }
        val info = catalog ?: return@LaunchedEffect // wait for the catalog: ranking without it would give another result
        if (ranked?.style === style) delay(SEARCH_DEBOUNCE_MS)
        val result = withContext(Dispatchers.Default) { rankedSearch(style.entries, query, { it.name }, { info[it.name]?.search }) }
        ranked = RankedResult(style, result)
    }
    val visible = when {
        query.isBlank() -> style.entries
        ranked?.style === style -> ranked!!.entries
        else -> emptyList()
    }

    // The grid goes back to the top whenever the list it shows is another one (pack, style or query changed): items are keyed by name, so
    // without this the grid would keep the position of the icon it was on (after Solar, Material opened at its "9k+" and hid the digit-leading
    // icons; the best matches of a new query sat off screen). Opening or closing the detail sheet changes no list, so the position stays.
    val gridState = rememberLazyGridState()
    var firstList by remember { mutableStateOf(true) }
    LaunchedEffect(visible) {
        if (firstList) firstList = false else gridState.scrollToItem(0)
    }

    Scaffold(containerColor = MaterialTheme.colorScheme.background) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(pack.heading, style = MaterialTheme.typography.titleLarge)
                    Text(
                        when {
                            // a style that covers only some icons of the pack (Tabler filled) says so: the grid holds just those
                            partial -> "${visible.size} of ${style.count} in ${style.label}: only ${style.count} of the $packTotal icons in ${pack.title} have this style"
                            style.hasStyles -> "${visible.size} of ${style.count} in ${style.label}"
                            else -> "${visible.size} of ${style.count}"
                        },
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                TextButton(onClick = onOpenViewScreen) { Text("View screen") }
            }

            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                singleLine = true,
                placeholder = { Text("Search name, tag or category") },
                leadingIcon = { Icon(SolarIcons.Linear.Magnifier, contentDescription = null) },
                trailingIcon = {
                    if (query.isNotEmpty()) {
                        IconButton(onClick = { query = "" }) { Icon(SolarIcons.Linear.CloseCircle, contentDescription = "Clear") }
                    }
                },
                keyboardOptions = KeyboardOptions.Default,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            )

            // Pack switcher: one chip per icon pack, in a horizontally scrolling row so it stays usable with any number of packs
            // (seven are planned) on a phone-width screen. The chip of the selected pack is scrolled into view.
            val packChips = androidx.compose.foundation.lazy.rememberLazyListState()
            LaunchedEffect(pack.id) { packChips.animateScrollToItem(packs.indexOfFirst { it.id == pack.id }.coerceAtLeast(0)) }
            LazyRow(
                state = packChips,
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
            ) {
                items(packs, key = { it.id }) { p ->
                    FilterChip(
                        selected = p.id == pack.id,
                        onClick = {
                            packId = p.id
                            styleId = p.styles.first().id
                        },
                        label = { Text(p.title) },
                        modifier = Modifier.testTag("pack-${p.id}"),
                    )
                }
            }

            // A pack with one style (Lucide) has nothing to pick: no style chips.
            if (style.hasStyles) {
                LazyRow(
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(top = 8.dp),
                ) {
                    items(styles, key = { it.id }) { s ->
                        FilterChip(selected = s.id == style.id, onClick = { styleId = s.id }, label = { Text(s.label) })
                    }
                }
            }

            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                FilterChip(selected = !drawableMode, onClick = { drawableMode = false }, label = { Text("Compose") })
                FilterChip(selected = drawableMode, onClick = { drawableMode = true }, label = { Text("Drawable") })
                Spacer(Modifier.weight(1f))
                Swatch(color = MaterialTheme.colorScheme.onSurface, selected = tintArgb == 0) { tintArgb = 0 }
                Swatches.forEach { c ->
                    Swatch(color = c, selected = tintArgb == c.toArgbInt()) { tintArgb = c.toArgbInt() }
                }
            }

            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Size ${sizeDp}dp", style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(end = 12.dp))
                Slider(
                    value = sizeDp.toFloat(),
                    onValueChange = { sizeDp = it.toInt() },
                    valueRange = 16f..64f,
                    modifier = Modifier.weight(1f),
                )
            }

            LazyVerticalGrid(
                state = gridState,
                columns = GridCells.Adaptive(minSize = (sizeDp + 40).dp),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                items(visible, key = { it.name }) { entry ->
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier
                            .padding(4.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { selected = entry.name }
                            .padding(vertical = 10.dp, horizontal = 4.dp),
                    ) {
                        EntryIcon(entry, drawableMode, tint, sizeDp)
                        Text(
                            entry.name,
                            fontSize = 10.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                    }
                }
            }
        }
    }

    val detail = selected?.let { name -> style.entries.firstOrNull { it.name == name } }
    if (detail != null) {
        ModalBottomSheet(
            onDismissRequest = { selected = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        ) {
            DetailSheet(style, detail, catalog?.get(detail.name), drawableMode, tint)
        }
    }
}

@Composable
private fun EntryIcon(entry: GalleryEntry, drawableMode: Boolean, tint: Color, sizeDp: Int) {
    if (drawableMode) {
        Icon(painterResource(entry.drawable), contentDescription = entry.name, tint = tint, modifier = Modifier.size(sizeDp.dp))
    } else {
        Icon(entry.vector(), contentDescription = entry.name, tint = tint, modifier = Modifier.size(sizeDp.dp))
    }
}

@Composable
private fun Swatch(color: Color, selected: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .size(28.dp)
            .clip(CircleShape)
            .background(color)
            .border(BorderStroke(if (selected) 3.dp else 1.dp, MaterialTheme.colorScheme.outline), CircleShape)
            .clickable(onClick = onClick),
    )
}

private fun Color.toArgbInt(): Int = this.toArgb()

@Composable
private fun DetailSheet(style: GalleryStyle, entry: GalleryEntry, info: IconInfo?, drawableMode: Boolean, tint: Color) {
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            EntryIcon(entry, drawableMode, tint, 72)
            Column {
                Text(entry.name, style = MaterialTheme.typography.titleLarge)
                Text(if (style.hasStyles) "${style.label} · ${info?.category.orEmpty()}" else "${style.packName} · ${info?.category.orEmpty()}", style = MaterialTheme.typography.bodyMedium)
            }
        }
        if (info != null && info.words.isNotEmpty()) {
            Text(info.words.take(10).joinToString(", "), style = MaterialTheme.typography.bodySmall)
        }
        CodeBlock("XML", Snippets.xml(style, entry.name))
        CodeBlock("View (Kotlin)", Snippets.view(style, entry.name))
        CodeBlock("Compose", Snippets.compose(style, entry.name))
        CodeBlock("Gradle", Snippets.dependencies(style))
    }
}

@Composable
private fun CodeBlock(title: String, code: String) {
    val context = LocalContext.current
    var copied by remember { mutableStateOf(false) }
    LaunchedEffect(copied) {
        if (copied) {
            kotlinx.coroutines.delay(1500)
            copied = false
        }
    }
    Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
        Column(Modifier.fillMaxWidth().padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f))
                TextButton(onClick = {
                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    clipboard.setPrimaryClip(ClipData.newPlainText(title, code))
                    copied = true
                }) {
                    Icon(SolarIcons.Linear.Copy, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(6.dp))
                    Text(if (copied) "Copied" else "Copy")
                }
            }
            Spacer(Modifier.height(4.dp))
            Text(code, fontFamily = FontFamily.Monospace, fontSize = 11.sp, lineHeight = 15.sp)
        }
    }
}
