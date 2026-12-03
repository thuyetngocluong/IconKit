// Catalog shapes shared by the gallery, the detail panel and the snippet builder.
// The catalogs themselves are loaded on demand, per pack (see packs.ts).

export interface CatalogIcon {
  name: string
  category: string
  /** Every category of an icon that has more than one (the first is `category`). */
  categories?: string[]
  tags: string[]
  aliases?: string[]
  formerNames?: string[]
  /** Only in a pack with a partial style (Tabler): the styles this icon exists in. */
  styles?: string[]
}
export interface CatalogStyle {
  id: string
  /** 'stroke' styles honour --icon-stroke-width, 'fill' styles do not. */
  kind: 'fill' | 'stroke'
  /** Duotone styles honour --icon-secondary-color / --icon-secondary-opacity. */
  duotone: boolean
  /** A style that has only some of the pack's icons (Tabler `filled`), and how many. */
  coverage?: 'partial'
  count?: number
}
export interface Catalog {
  pack: string
  /** Absent for a single-style pack: there is no style to choose. */
  styles?: CatalogStyle[]
  categories: string[]
  icons: CatalogIcon[]
}

/** What a single-style pack's icons are, as far as the controls go: stroked, no secondary layer. */
export const SINGLE_STYLE: CatalogStyle = { id: '', kind: 'stroke', duotone: false }

export const styleInfo = (catalog: Catalog, id: string): CatalogStyle => catalog.styles?.find((s) => s.id === id) ?? catalog.styles?.[0] ?? SINGLE_STYLE
