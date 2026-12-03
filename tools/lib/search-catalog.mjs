// The search data the two native sample galleries (Android assets, Apple bundle) read.
//
// One tab separated row per icon: name, category, search terms. The terms are every tag, category, alias and
// former (deprecated upstream) name joined by commas. Use cases are left out on purpose: they are sentences
// ("Marking basketball courts on recreation maps"), and a sentence matched "map" for icons that have nothing
// to do with maps. The web sample reads web/*/dist/catalog.json instead, which holds the same terms.
//
// The three galleries rank the same way (see samples/web/src/search.ts, GallerySearch.kt, GallerySearch.swift).

export const searchCatalogName = (pack) => `${pack.id}-catalog.tsv`

export function searchCatalogTsv(pack) {
  return (
    pack.icons
      .map((icon) => {
        const words = [icon.category, ...icon.categories, ...icon.tags, ...icon.categoryTags, ...icon.aliases, ...icon.formerNames]
        return [icon.name, icon.category, [...new Set(words)].join(',')].join('\t')
      })
      .join('\n') + '\n'
  )
}
