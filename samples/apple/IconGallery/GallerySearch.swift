import Foundation

/// Search ranking shared by the three sample galleries (the same rules as samples/web/src/search.ts and
/// android/sample/.../GallerySearch.kt):
///   0 the name is the query   1 the name starts with it   2 it is a whole hyphen separated word of the name
///   3 it is any other part of the name   4 every query word starts a word of the name, a tag, a category,
///   an alias or a former name (so an old name like "alert-circle" finds the current icon)
/// Inside a tier the icons are alphabetical. Use cases are not searched (they are sentences).
/// The tags come from SearchCatalog/<pack>-catalog.tsv, generated next to the other outputs (tools/emit/apple.mjs).
struct GallerySearchEntry {
    let name: String
    private let normalizedName: String
    private let paddedName: String
    /// Name and every term, space separated with a leading space: a word starts wherever " " + text occurs.
    private let blob: String

    init(name: String, category: String = "", terms: [String] = []) {
        self.name = name
        normalizedName = GallerySearch.normalize(name)
        paddedName = " \(normalizedName) "
        blob = " " + ([name, category] + terms).map(GallerySearch.normalize).joined(separator: " ")
    }

    /// 0...4 as above, or nil when the icon does not match. `query` is normalized and not empty; `words` are its words.
    func rank(query: String, words: [String]) -> Int? {
        if normalizedName == query { return 0 }
        if normalizedName.hasPrefix(query) { return 1 }
        if paddedName.contains(" \(query) ") { return 2 }
        if normalizedName.contains(query) { return 3 }
        if words.allSatisfy({ blob.contains(" \($0)") }) { return 4 }
        return nil
    }
}

enum GallerySearch {
    /// Lowercase, and every run of hyphens, underscores and spaces becomes one space ("map-pin" and "map pin" are the same).
    static func normalize(_ text: String) -> String {
        text.lowercased()
            .split(whereSeparator: { $0 == "-" || $0 == "_" || $0.isWhitespace })
            .joined(separator: " ")
    }

    /// `items` that match `query`, best first; a blank query returns `items` unchanged.
    static func ranked<T>(_ items: [T], query: String, name: (T) -> String, entry: (T) -> GallerySearchEntry?) -> [T] {
        let q = normalize(query)
        if q.isEmpty { return items }
        let words = q.split(separator: " ").map(String.init)
        var hits: [(rank: Int, name: String, item: T)] = []
        for item in items {
            let n = name(item)
            let e = entry(item) ?? GallerySearchEntry(name: n)
            if let rank = e.rank(query: q, words: words) { hits.append((rank, n, item)) }
        }
        hits.sort { $0.rank != $1.rank ? $0.rank < $1.rank : $0.name < $1.name }
        return hits.map(\.item)
    }

    /// The search data of one pack from the bundled catalog (name, category, comma separated terms per line).
    /// Without the file the search still works on names alone.
    static func loadEntries(pack: GalleryPack) -> [String: GallerySearchEntry] {
        let file = "\(pack.rawValue)-catalog"
        guard let url = Bundle.main.url(forResource: file, withExtension: "tsv")
            ?? Bundle.main.url(forResource: file, withExtension: "tsv", subdirectory: "SearchCatalog"),
            let text = try? String(contentsOf: url, encoding: .utf8)
        else { return [:] }
        var entries: [String: GallerySearchEntry] = [:]
        for line in text.split(separator: "\n") {
            let cells = line.split(separator: "\t", omittingEmptySubsequences: false).map(String.init)
            guard let name = cells.first, !name.isEmpty else { continue }
            let terms = cells.count > 2 ? cells[2].split(separator: ",").map(String.init) : []
            entries[name] = GallerySearchEntry(name: name, category: cells.count > 1 ? cells[1] : "", terms: terms)
        }
        return entries
    }
}
