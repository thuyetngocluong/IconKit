import { memo, useDeferredValue, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { styleInfo, type Catalog, type CatalogIcon } from './catalog'
import { Detail } from './Detail'
import { PACKS, PACK_IDS, designSize, galleryHeading, isPackId, loadIcons, type IconData, type IconMap, type PackDef, type PackId } from './packs'
import { search } from './search'
import { galleryDefaults, type Tuning } from './snippets'

// Why dynamic imports and why one per style: the point of the library is that you pay for what you use. Loading
// all six Solar styles up front would ship ~10,000 icons (about 9 MB of data) to look at 1,692, and Lucide's
// 2,151 icons are not needed until its pack is chosen. Each pack's catalog and each style is its own chunk,
// fetched when first selected and cached afterwards (see packs.ts).

const params = new URLSearchParams(location.search)
const initialPack: PackId = isPackId(params.get('pack')) ? (params.get('pack') as PackId) : 'solar'

const Cell = memo(function Cell({ Icon, icon, selected, onSelect }: { Icon: PackDef['Icon']; icon: IconData; selected: boolean; onSelect: (name: string) => void }) {
  return (
    <button type="button" className={selected ? 'cell selected' : 'cell'} onClick={() => onSelect(icon.name)} title={icon.name}>
      <Icon icon={icon} />
      <span>{icon.name}</span>
    </button>
  )
})

export function App() {
  const [packId, setPackId] = useState<PackId>(initialPack)
  const pack = PACKS[packId]
  const [style, setStyle] = useState(params.get('style') ?? PACKS[initialPack].defaultStyle)
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [selected, setSelected] = useState<string | null>(params.get('icon'))
  const [tuning, setTuning] = useState<Tuning>(galleryDefaults(PACKS[initialPack]))
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [icons, setIcons] = useState<IconMap | null>(null)
  const [error, setError] = useState<string | null>(null)

  // The pack decides whether there is a style to choose: a single-style pack has no `styles` in its catalog.
  const styles = catalog?.styles
  const single = catalog !== null && styles === undefined
  const activeStyle = styles ? (styles.some((s) => s.id === style) ? style : styles.find((s) => s.id === pack.defaultStyle)?.id ?? styles[0].id) : ''
  const info = catalog ? styleInfo(catalog, activeStyle) : null
  const hasDuotone = styles?.some((s) => s.duotone) ?? false
  // A style that has only some of the pack's icons (Tabler filled): the grid shows just those, and says how many.
  const partial = info?.coverage === 'partial' ? info : null
  // A pack with no stroke at all (Phosphor) has no stroke control, not a greyed-out one.
  const hasStroke = pack.defaultStroke !== null

  const choosePack = (id: PackId) => {
    if (id === packId) return
    setPackId(id)
    setCatalog(null)
    setIcons(null)
    setSelected(null)
    setTuning(galleryDefaults(PACKS[id])) // each pack's own default stroke width
  }

  useEffect(() => {
    let live = true
    setError(null)
    PACKS[packId].loadCatalog().then(
      (c) => live && setCatalog(c),
      (e: unknown) => live && setError(String(e)),
    )
    return () => {
      live = false
    }
  }, [packId])

  useEffect(() => {
    if (!catalog) return
    let live = true
    setIcons(null)
    loadIcons(pack, activeStyle).then(
      (map) => live && setIcons(map),
      (e: unknown) => live && setError(String(e)),
    )
    return () => {
      live = false
    }
  }, [catalog, pack, activeStyle])

  useEffect(() => {
    const next = new URLSearchParams()
    next.set('pack', packId)
    if (styles) next.set('style', activeStyle)
    if (query) next.set('q', query)
    if (selected) next.set('icon', selected)
    history.replaceState(null, '', `?${next}`)
  }, [packId, styles, activeStyle, query, selected])

  const deferredQuery = useDeferredValue(query)
  const matches: CatalogIcon[] = useMemo(() => (catalog ? search(catalog.icons, deferredQuery) : []), [catalog, deferredQuery])
  const shown = useMemo(() => (icons ? matches.filter((m) => icons.has(m.name)) : []), [icons, matches])
  const set = <K extends keyof Tuning>(key: K, value: Tuning[K]) => setTuning((t) => ({ ...t, [key]: value }))

  // The grid is tuned through CSS custom properties on one element, the same
  // mechanism a stylesheet or a parent component would use. Dragging a slider
  // therefore repaints the icons without re-rendering any of them.
  const gridStyle = {
    color: tuning.color,
    // null: no size is imposed, every icon is shown at its own design size (the width and height the package writes)
    ...(tuning.size === null ? {} : { '--cell-icon-size': `${tuning.size}px` }),
    ...(hasStroke ? { '--icon-stroke-width': tuning.strokeWidth } : {}),
    ...(hasDuotone && tuning.secondaryColor ? { '--icon-secondary-color': tuning.secondaryColor } : {}),
    ...(hasDuotone ? { '--icon-secondary-opacity': tuning.secondaryOpacity } : {}),
  } as CSSProperties

  // what the size slider shows while the size is the style's own: the first icon's design size
  const sampleDesign = icons ? designSize(icons.values().next().value ?? {}, pack) : 24
  const loading = !error && (!catalog || !icons)
  return (
    <div className="app">
      <header className="topbar">
        <h1>{galleryHeading(pack)}</h1>
        <span className="count">{catalog && icons ? `${shown.length} of ${catalog.icons.length}` : 'loading'}</span>
        <nav>
          <a href="./vanilla.html">No framework</a>
          <a href="./sprite.html">Sprite</a>
        </nav>
      </header>

      <section className="controls" aria-label="Controls">
        {/* A menu, not a row of buttons: it stays one control wide however many packs there are, also on a phone. */}
        <label className="pack-menu">
          Pack
          <select value={packId} onChange={(e) => choosePack(e.target.value as PackId)} aria-label="Pack" data-testid="pack-menu">
            {PACK_IDS.map((id) => (
              <option key={id} value={id}>
                {PACKS[id].title}
              </option>
            ))}
          </select>
        </label>
        {styles && (
          <div className="segmented" role="radiogroup" aria-label="Style">
            {styles.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={s.id === activeStyle} className={s.id === activeStyle ? 'on' : ''} onClick={() => setStyle(s.id)}>
                {s.id}
              </button>
            ))}
          </div>
        )}
        <input className="search" type="search" placeholder="Search name, tag or category" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search" />
        <label>
          Color <input type="color" value={tuning.color} onChange={(e) => set('color', e.target.value)} />
        </label>
        <label>
          Size <input type="range" min="16" max="64" value={tuning.size ?? sampleDesign} onChange={(e) => set('size', Number(e.target.value))} aria-label="Size" /> <output>{tuning.size ?? `design (${sampleDesign})`}</output>
        </label>
        {pack.designSizes && (
          <label title="Show the icons at the size the package renders them at when none is passed">
            <input type="checkbox" checked={tuning.size === null} onChange={(e) => set('size', e.target.checked ? null : 32)} aria-label="Design size" /> Design size
          </label>
        )}
        {hasStroke && (
          <label className={info && info.kind !== 'stroke' ? 'off' : ''} title={info && info.kind !== 'stroke' ? 'Stroke width only applies to stroked styles' : ''}>
            Stroke <input type="range" min="0.5" max="3" step="0.25" value={tuning.strokeWidth} disabled={info?.kind !== 'stroke'} onChange={(e) => set('strokeWidth', Number(e.target.value))} aria-label="Stroke width" /> <output>{tuning.strokeWidth}</output>
          </label>
        )}
        {hasDuotone && (
          <label className={info?.duotone ? '' : 'off'} title={info?.duotone ? '' : 'Secondary color only applies to the duotone styles'}>
            Secondary <input type="color" value={tuning.secondaryColor ?? '#38bdf8'} disabled={!info?.duotone} onChange={(e) => set('secondaryColor', e.target.value)} aria-label="Secondary color" />
            <input type="range" min="0" max="1" step="0.05" value={tuning.secondaryOpacity} disabled={!info?.duotone} onChange={(e) => set('secondaryOpacity', Number(e.target.value))} aria-label="Secondary opacity" /> <output>{tuning.secondaryOpacity}</output>
          </label>
        )}
        <button type="button" onClick={() => setTuning(galleryDefaults(pack))}>
          Reset
        </button>
      </section>

      <div className="layout">
        <main>
          {error && <p className="error">Could not load {pack.title}: {error}</p>}
          {loading && <p className="status">Loading {pack.title}...</p>}
          {partial && catalog && (
            <p className="status coverage" data-testid="coverage">
              {activeStyle} has {partial.count} of the {catalog.icons.length} icons; the grid shows only those.
            </p>
          )}
          {icons && shown.length === 0 && <p className="status">No icon matches "{query}".</p>}
          <div className={tuning.size === null ? 'grid design' : 'grid'} style={gridStyle} data-pack={packId}>
            {shown.map((m) => (
              <Cell key={m.name} Icon={pack.Icon} icon={icons!.get(m.name)!} selected={m.name === selected} onSelect={setSelected} />
            ))}
          </div>
          <p className="license">{pack.license}</p>
        </main>
        {selected && icons?.get(selected) && catalog && (
          <Detail
            key={`${packId}/${activeStyle}/${selected}`}
            pack={pack}
            icon={icons.get(selected)!}
            meta={catalog.icons.find((i) => i.name === selected)!}
            style={single ? null : (info ?? null)}
            tuning={tuning}
            onClose={() => setSelected(null)}
          />
        )}
      </div>
    </div>
  )
}
