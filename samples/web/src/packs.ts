// The packs the sample shows. Everything pack-specific lives here: where the data comes from, which React
// <Icon> to use (each package's renderer carries its own default stroke width), and how its icons are named.
// Catalogs and icon data are loaded with dynamic import() so a pack you never open is never downloaded; the
// calls are written out because a bundler can only split on string literals.
import { Icon as BootstrapIcon } from '@iconkit/icons-bootstrap/react'
import { Icon as HeroiconsIcon } from '@iconkit/icons-heroicons/react'
import { Icon as LucideIcon } from '@iconkit/icons-lucide/react'
import { Icon as MaterialIcon } from '@iconkit/icons-material/react'
import { Icon as PhosphorIcon } from '@iconkit/icons-phosphor/react'
import { Icon as SolarIcon } from '@iconkit/icons-solar/react'
import { Icon as TablerIcon } from '@iconkit/icons-tabler/react'
import type { IconData as SolarIconData } from '@iconkit/icons-solar'
import type { Catalog } from './catalog'

export type PackId = 'solar' | 'lucide' | 'heroicons' | 'phosphor' | 'tabler' | 'bootstrap' | 'material'
/**
 * Icon data of any pack. `size` exists only in a pack whose styles are drawn at different sizes (Heroicons: 24, 24, 20, 16):
 * it is the size the icon is shown at when nothing says otherwise. Solar and Lucide draw everything at 24 and carry no field.
 */
export type IconData = SolarIconData & { size?: number }
export type IconMap = Map<string, IconData>

/** Page heading of a pack: "Solar icons"; "Heroicons" and "Material Symbols" stay as they are (the name already ends in "icons" or "symbols"). */
export const galleryHeading = (pack: { title: string }): string => (/(icons|symbols)$/i.test(pack.title) ? pack.title : `${pack.title} icons`)

/** The size an icon is shown at when no size is passed: its own, else the pack's (Bootstrap: 16), else 24. */
export const designSize = (icon: { size?: number }, pack?: { defaultSize?: number }): number => icon.size ?? pack?.defaultSize ?? 24

export interface PackDef {
  id: PackId
  title: string
  npm: string
  /** The package's own React <Icon>: its default stroke width and grid are the pack's. */
  Icon: typeof SolarIcon
  /** Stroke width the renderer uses when nothing is set; null for a pack with no stroke at all (Phosphor: every weight is a filled outline). */
  defaultStroke: number | null
  /** Opacity of the secondary layer of a duotone style when nothing is set (Solar 0.5, Phosphor 0.2). */
  defaultSecondaryOpacity: number
  /** Style the gallery opens on (a pack with styles). */
  defaultStyle: string
  /**
   * Does the pack show its icons at a size of their own? Then the gallery starts at that size instead of a fixed one: Heroicons' styles differ
   * (24, 24, 20, 16), Phosphor draws on a 256 grid and shows every weight at 24.
   */
  designSizes: boolean
  /** The size the pack's icons are shown at when nothing says otherwise, when it is not 24 (Bootstrap Icons: 16). */
  defaultSize?: number
  /** What using the pack asks of the product. */
  license: string
  loadCatalog: () => Promise<Catalog>
  /** Barrel of a style (Solar, Heroicons) or of the whole pack (Lucide, where `style` is ignored). */
  loadData: (style: string) => Promise<object>
}

const solarLoaders: Record<string, () => Promise<object>> = {
  bold: () => import('@iconkit/icons-solar/bold'),
  'bold-duotone': () => import('@iconkit/icons-solar/bold-duotone'),
  broken: () => import('@iconkit/icons-solar/broken'),
  'line-duotone': () => import('@iconkit/icons-solar/line-duotone'),
  linear: () => import('@iconkit/icons-solar/linear'),
  outline: () => import('@iconkit/icons-solar/outline'),
}

const phosphorLoaders: Record<string, () => Promise<object>> = {
  thin: () => import('@iconkit/icons-phosphor/thin'),
  light: () => import('@iconkit/icons-phosphor/light'),
  regular: () => import('@iconkit/icons-phosphor/regular'),
  bold: () => import('@iconkit/icons-phosphor/bold'),
  fill: () => import('@iconkit/icons-phosphor/fill'),
  duotone: () => import('@iconkit/icons-phosphor/duotone'),
}

// Tabler: outline has every icon, filled only 1,056 of them (its barrel exports exactly those).
const tablerLoaders: Record<string, () => Promise<object>> = {
  outline: () => import('@iconkit/icons-tabler/outline'),
  filled: () => import('@iconkit/icons-tabler/filled'),
}

// Material Symbols: three families, each with a regular and a -fill style (weight 400 only); every style has all 3,945 icons.
const materialLoaders: Record<string, () => Promise<object>> = {
  outlined: () => import('@iconkit/icons-material/outlined'),
  'outlined-fill': () => import('@iconkit/icons-material/outlined-fill'),
  rounded: () => import('@iconkit/icons-material/rounded'),
  'rounded-fill': () => import('@iconkit/icons-material/rounded-fill'),
  sharp: () => import('@iconkit/icons-material/sharp'),
  'sharp-fill': () => import('@iconkit/icons-material/sharp-fill'),
}

const heroiconsLoaders: Record<string, () => Promise<object>> = {
  outline: () => import('@iconkit/icons-heroicons/outline'),
  solid: () => import('@iconkit/icons-heroicons/solid'),
  mini: () => import('@iconkit/icons-heroicons/mini'),
  micro: () => import('@iconkit/icons-heroicons/micro'),
}

export const PACKS: Record<PackId, PackDef> = {
  solar: {
    id: 'solar',
    title: 'Solar',
    npm: '@iconkit/icons-solar',
    Icon: SolarIcon,
    defaultStroke: 1.5,
    defaultSecondaryOpacity: 0.5,
    defaultStyle: 'linear',
    designSizes: false,
    license: 'Icon artwork: Solar by 480 Design, CC BY 4.0. Credit is required in a product that ships it.',
    loadCatalog: async () => (await import('@iconkit/icons-solar/catalog.json')).default as unknown as Catalog,
    loadData: (style) => solarLoaders[style](),
  },
  lucide: {
    id: 'lucide',
    title: 'Lucide',
    npm: '@iconkit/icons-lucide',
    // Same renderer, different package: the icon data type of Lucide has no `style`, which the generic <Icon> never reads.
    Icon: LucideIcon as unknown as typeof SolarIcon,
    defaultStroke: 2,
    defaultSecondaryOpacity: 0.5,
    defaultStyle: '',
    designSizes: false,
    license: 'Icon artwork: Lucide by Lucide Icons and Contributors, ISC. No credit is required; keep the licence text when you redistribute the icons.',
    loadCatalog: async () => (await import('@iconkit/icons-lucide/catalog.json')).default as unknown as Catalog,
    loadData: () => import('@iconkit/icons-lucide/icons'),
  },
  heroicons: {
    id: 'heroicons',
    title: 'Heroicons',
    npm: '@iconkit/icons-heroicons',
    Icon: HeroiconsIcon as unknown as typeof SolarIcon,
    defaultStroke: 1.5,
    defaultSecondaryOpacity: 0.5,
    defaultStyle: 'outline',
    designSizes: true,
    license: 'Icon artwork: Heroicons by Tailwind Labs, Inc., MIT. No credit is required; keep the licence text when you redistribute the icons.',
    loadCatalog: async () => (await import('@iconkit/icons-heroicons/catalog.json')).default as unknown as Catalog,
    loadData: (style) => heroiconsLoaders[style](),
  },
  phosphor: {
    id: 'phosphor',
    title: 'Phosphor',
    npm: '@iconkit/icons-phosphor',
    Icon: PhosphorIcon as unknown as typeof SolarIcon,
    defaultStroke: null,
    defaultSecondaryOpacity: 0.2,
    defaultStyle: 'regular',
    designSizes: true,
    license: 'Icon artwork: Phosphor by Phosphor Icons, MIT. No credit is required; keep the licence text when you redistribute the icons. The brand logos in it are trademarks of their owners: their use is subject to the brand guidelines of the owners.',
    loadCatalog: async () => (await import('@iconkit/icons-phosphor/catalog.json')).default as unknown as Catalog,
    loadData: (style) => phosphorLoaders[style](),
  },
  tabler: {
    id: 'tabler',
    title: 'Tabler',
    npm: '@iconkit/icons-tabler',
    Icon: TablerIcon as unknown as typeof SolarIcon,
    defaultStroke: 2,
    defaultSecondaryOpacity: 0.5,
    defaultStyle: 'outline',
    designSizes: false,
    license: 'Icon artwork: Tabler Icons by Pawel Kuna, MIT. No credit is required; keep the licence text when you redistribute the icons. The brand logos in it (brand-*) are trademarks of their owners: their use is subject to the brand guidelines of the owners. The filled style exists for only part of the icons.',
    loadCatalog: async () => (await import('@iconkit/icons-tabler/catalog.json')).default as unknown as Catalog,
    loadData: (style) => tablerLoaders[style](),
  },
  bootstrap: {
    id: 'bootstrap',
    title: 'Bootstrap Icons',
    npm: '@iconkit/icons-bootstrap',
    // One style, filled shapes only: no stroke width, no secondary layer. Icons are drawn and shown at 16.
    Icon: BootstrapIcon as unknown as typeof SolarIcon,
    defaultStroke: null,
    defaultSecondaryOpacity: 0.5,
    defaultStyle: '',
    designSizes: true,
    defaultSize: 16,
    license: 'Icon artwork: Bootstrap Icons by The Bootstrap Authors, MIT. No credit is required; keep the licence text when you redistribute the icons. The brand logos in it (github, apple, ...) are trademarks of their owners: their use is subject to the brand guidelines of the owners. Most icons come as an outline and a -fill twin (heart, heart-fill): use the outline by default and the twin for a selected state.',
    loadCatalog: async () => (await import('@iconkit/icons-bootstrap/catalog.json')).default as unknown as Catalog,
    loadData: () => import('@iconkit/icons-bootstrap/icons'),
  },
  material: {
    id: 'material',
    title: 'Material Symbols',
    npm: '@iconkit/icons-material',
    // Six styles of filled shapes, drawn on a 960 grid whose viewBox starts at 0 -960 and shown at 24: no stroke width, no secondary layer.
    Icon: MaterialIcon as unknown as typeof SolarIcon,
    defaultStroke: null,
    defaultSecondaryOpacity: 0.5,
    defaultStyle: 'outlined',
    designSizes: true,
    defaultSize: 24,
    license: 'Icon artwork: Material Symbols by Google (weight 400 files repackaged by marella), Apache-2.0. No credit is required; keep the licence text when you redistribute the icons. Names are often jargon (camera is a lens aperture, the camera button is photo-camera). The -fill style of a family is for selected states; use one family per product.',
    loadCatalog: async () => (await import('@iconkit/icons-material/catalog.json')).default as unknown as Catalog,
    loadData: (style) => materialLoaders[style](),
  },
}

export const PACK_IDS = Object.keys(PACKS) as PackId[]
export const isPackId = (value: string | null): value is PackId => value !== null && value in PACKS

const cache = new Map<string, Promise<IconMap>>()
/** One map (canonical name -> icon data) per pack and style, loaded the first time and cached afterwards. */
export function loadIcons(pack: PackDef, style: string): Promise<IconMap> {
  const key = `${pack.id}/${style}`
  let promise = cache.get(key)
  if (!promise) {
    // Barrel members are named heartBold / heartIcon, ...; the data carries the canonical name.
    promise = pack.loadData(style).then((mod) => {
      const icons = (Object.values(mod) as unknown[]).filter((value): value is IconData => typeof value === 'object' && value !== null && 'nodes' in value)
      return new Map(icons.map((icon) => [icon.name, icon]))
    })
    cache.set(key, promise)
  }
  return promise
}
