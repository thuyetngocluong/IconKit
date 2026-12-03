import { useState } from 'react'
import { SINGLE_STYLE, type CatalogIcon, type CatalogStyle } from './catalog'
import { designSize, type IconData, type PackDef } from './packs'
import { snippets, type Tuning } from './snippets'

type Tab = 'react' | 'vanilla' | 'sprite'
const TABS: [Tab, string][] = [
  ['react', 'React'],
  ['vanilla', 'Vanilla'],
  ['sprite', 'Sprite'],
]

export function Detail({ pack, icon, meta, style, tuning, onClose }: { pack: PackDef; icon: IconData; meta: CatalogIcon; style: CatalogStyle | null; tuning: Tuning; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('react')
  const [copied, setCopied] = useState(false)
  const single = style === null
  const design = designSize(icon, pack)
  const code = snippets(pack, icon.name, style ?? SINGLE_STYLE, single, tuning, design)[tab]
  const { Icon } = pack

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    } catch {
      // Clipboard access can be denied (insecure context, permissions); the snippet stays selectable.
    }
  }

  // Props the pack does not have (a secondary layer in Lucide) are not passed at all.
  const props = {
    color: tuning.color,
    ...(pack.defaultStroke === null ? {} : { strokeWidth: tuning.strokeWidth }),
    ...(style?.duotone ? { secondaryColor: tuning.secondaryColor ?? undefined, secondaryOpacity: tuning.secondaryOpacity } : {}),
  }

  return (
    <aside className="detail" aria-label={`Details for ${icon.name}`}>
      <div className="detail-head">
        <h2>{icon.name}</h2>
        <button type="button" onClick={onClose} aria-label="Close details">
          Close
        </button>
      </div>
      <div className="preview">
        <Icon icon={icon} size={96} {...props} title={icon.name} />
      </div>
      <div className="sizes">
        {[16, 20, 24, 32, 48].map((size) => (
          <Icon key={size} icon={icon} size={size} {...props} />
        ))}
        {pack.designSizes && <Icon icon={icon} {...props} data-design="true" />}
      </div>
      <p className="meta">
        {pack.title} · {meta.category}
        {style ? ` · ${style.id}` : ''}
        {pack.designSizes ? ` · design size ${design}` : ''}
      </p>
      {meta.categories && meta.categories.length > 1 && <p className="tags">Also in: {meta.categories.slice(1).join(', ')}</p>}
      {meta.tags.length > 0 && <p className="tags">{meta.tags.join(', ')}</p>}
      {meta.aliases && <p className="tags">Also: {meta.aliases.join(', ')}</p>}
      {meta.formerNames && <p className="tags">Formerly: {meta.formerNames.join(', ')}</p>}
      <div className="tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <pre className="code">
        <code>{code}</code>
      </pre>
      <button type="button" className="copy" onClick={copy}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </aside>
  )
}
