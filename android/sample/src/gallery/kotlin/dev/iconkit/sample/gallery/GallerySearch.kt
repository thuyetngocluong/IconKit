package dev.iconkit.sample.gallery

// Ranking shared by the three sample galleries (the same rules as samples/web/src/search.ts and
// samples/apple/IconGallery/GallerySearch.swift):
//   0 the name is the query   1 the name starts with it   2 it is a whole hyphen separated word of the name
//   3 it is any other part of the name   4 every query word starts a word of the name, a tag, a category,
//   an alias or a former name (so an old name like "alert-circle" finds the current icon)
// Inside a tier the icons are alphabetical. Use cases are not searched (they are sentences).
// Pure Kotlin, no Android types: the sample has no JVM test source set, so this is covered by the gallery screenshot only.

private val separators = Regex("[-_\\s]+")

/** Lowercase, and every run of hyphens, underscores and spaces becomes one space ("map-pin" and "map pin" are the same). */
fun normalizeSearch(text: String): String = text.lowercase().replace(separators, " ").trim()

/** What the ranking needs of one icon, built once when the catalog loads. */
class SearchEntry(val name: String, category: String, terms: List<String>) {
    private val normalizedName = normalizeSearch(name)
    private val paddedName = " $normalizedName "

    /** Name and every term, space separated with a leading space: a word starts wherever " " + text occurs. */
    private val blob = " " + (listOf(name, category) + terms).joinToString(" ") { normalizeSearch(it) }

    /** 0..4 as above, or -1 when the icon does not match. [q] is normalized (see [normalizeSearch]) and not empty. */
    fun rank(q: String, words: List<String>): Int = when {
        normalizedName == q -> 0
        normalizedName.startsWith(q) -> 1
        paddedName.contains(" $q ") -> 2
        normalizedName.contains(q) -> 3
        words.all { blob.contains(" $it") } -> 4
        else -> -1
    }
}

/** [items] that match [query], best first; a blank query returns [items] unchanged. [entryOf] gives the search data of an item. */
fun <T> rankedSearch(items: List<T>, query: String, nameOf: (T) -> String, entryOf: (T) -> SearchEntry?): List<T> {
    val q = normalizeSearch(query)
    if (q.isEmpty()) return items
    val words = q.split(' ')
    val ranked = ArrayList<Pair<Int, T>>()
    for (item in items) {
        val rank = (entryOf(item) ?: SearchEntry(nameOf(item), "", emptyList())).rank(q, words)
        if (rank >= 0) ranked.add(rank to item)
    }
    return ranked.sortedWith(compareBy<Pair<Int, T>> { it.first }.thenBy { nameOf(it.second) }).map { it.second }
}
