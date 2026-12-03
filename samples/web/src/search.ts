import type { CatalogIcon } from './catalog'

// Ranking shared by the three sample galleries (same rules in GallerySearch.kt and GallerySearch.swift):
//   0 the name is the query   1 the name starts with it   2 it is a whole hyphen separated word of the name
//   3 it is any other part of the name   4 every query word starts a word of the name, a tag, a category, an alias
//   or a former name (so an old name like "alert-circle" finds the current icon, and "map" does not match a tag like "roadmap")
// Inside a tier the icons are alphabetical. Use cases are not searched: a sentence like "recreation maps"
// must not make a basketball a result for "map".

/** Lowercase, and every run of hyphens, underscores and spaces becomes one space, so "map-pin" and "map pin" are the same query. */
const norm = (s: string) => s.toLowerCase().replace(/[-_\s]+/g, ' ').trim()

interface Prepared {
  name: string
  /** Name and every term, space separated and with a leading space: a word starts wherever " " + text occurs. */
  blob: string
}
const prepared = new WeakMap<CatalogIcon, Prepared>()
function prepare(icon: CatalogIcon): Prepared {
  let p = prepared.get(icon)
  if (!p) {
    const terms = [icon.name, icon.category, ...(icon.categories ?? []), ...icon.tags, ...(icon.aliases ?? []), ...(icon.formerNames ?? [])]
    p = { name: norm(icon.name), blob: ' ' + terms.map(norm).join(' ') }
    prepared.set(icon, p)
  }
  return p
}

/** 0..4 as above, or -1 when the icon does not match. `q` is already normalised and not empty. */
export function rank(icon: CatalogIcon, q: string): number {
  const { name, blob } = prepare(icon)
  if (name === q) return 0
  if (name.startsWith(q)) return 1
  if ((' ' + name + ' ').includes(' ' + q + ' ')) return 2
  if (name.includes(q)) return 3
  return q.split(' ').every((w) => blob.includes(' ' + w)) ? 4 : -1
}

/** Icons matching `query`, best first; an empty query returns `icons` unchanged. */
export function search(icons: CatalogIcon[], query: string): CatalogIcon[] {
  const q = norm(query)
  if (!q) return icons
  const scored: [number, CatalogIcon][] = []
  for (const icon of icons) {
    const r = rank(icon, q)
    if (r >= 0) scored.push([r, icon])
  }
  return scored.sort((a, b) => a[0] - b[0] || (a[1].name < b[1].name ? -1 : a[1].name > b[1].name ? 1 : 0)).map(([, icon]) => icon)
}
