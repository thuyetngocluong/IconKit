import type { CatalogStyle } from './catalog'
import type { PackDef } from './packs'

export interface Tuning {
  /** Pixels, or null: the style's own design size (what an icon is shown at when no size is passed). */
  size: number | null
  color: string
  strokeWidth: number
  secondaryColor: string | null
  secondaryOpacity: number
}

export const defaults = (pack: PackDef): Tuning => ({ size: null, color: 'currentColor', strokeWidth: pack.defaultStroke ?? 0, secondaryColor: null, secondaryOpacity: pack.defaultSecondaryOpacity })
/** What the gallery starts with (and Reset returns to) for a pack: 32 px, or each style's design size where styles differ in size. */
export const galleryDefaults = (pack: PackDef): Tuning => ({ ...defaults(pack), color: '#e11d48', size: pack.designSizes ? null : 32 })

// An identifier never starts with a digit: Bootstrap's `0-circle` is exported as `_0CircleIcon` (paths, svg files and sprite ids keep `0-circle`).
const digitSafe = (id: string) => (/^[0-9]/.test(id) ? `_${id}` : id)
const camel = (name: string) => digitSafe(name.replace(/-(.)/g, (_, c: string) => c.toUpperCase()))
const pascal = (name: string) => digitSafe(name.replace(/-(.)/g, (_, c: string) => c.toUpperCase()).replace(/^./, (c) => c.toUpperCase()))

/** Props that differ from the defaults (irrelevant ones are left out). */
function changed(pack: PackDef, t: Tuning, stroke: boolean, duotone: boolean, design: number) {
  const base = defaults(pack)
  const out: [string, string | number][] = []
  // size: an icon is shown at its design size unless a size is passed, so only a different one is written
  if (t.size !== null && t.size !== design) out.push(['size', t.size])
  if (t.color !== base.color) out.push(['color', t.color])
  if (stroke && t.strokeWidth !== base.strokeWidth) out.push(['strokeWidth', t.strokeWidth])
  if (duotone && t.secondaryColor) out.push(['secondaryColor', t.secondaryColor])
  if (duotone && t.secondaryOpacity !== base.secondaryOpacity) out.push(['secondaryOpacity', t.secondaryOpacity])
  return out
}

/**
 * Copyable code for one icon. `single`: the pack has one style, so no style segment appears anywhere and the
 * identifiers end in "Icon" (heartIcon, HeartIcon, #lucide-heart).
 */
export function snippets(pack: PackDef, name: string, style: CatalogStyle, single: boolean, t: Tuning, design = 24) {
  const changes = changed(pack, t, style.kind === 'stroke' && pack.defaultStroke !== null, style.duotone, design)
  const component = single ? `${pascal(name)}Icon` : pascal(name) + pascal(style.id)
  const data = single ? `${camel(name)}Icon` : camel(name) + pascal(style.id)

  const jsxProps = changes.map(([k, v]) => ` ${k}=${typeof v === 'number' ? `{${v}}` : `"${v}"`}`).join('')
  const react = `import { ${component} } from '${pack.npm}/react/${single ? 'icons' : style.id}'\n\n<${component}${jsxProps} />`

  const objProps = changes.map(([k, v]) => `${k}: ${typeof v === 'number' ? v : `'${v}'`}`).join(', ')
  const vanilla =
    `import ${data} from '${pack.npm}/${single ? 'icons' : style.id}/${name}'\nimport { toElement } from '${pack.npm}'\n\n` +
    `el.append(toElement(${data}${objProps ? `, { ${objProps} }` : ''}))`

  const vars: string[] = []
  const base = defaults(pack)
  if (t.color !== base.color) vars.push(`color: ${t.color}`)
  if (style.kind === 'stroke' && pack.defaultStroke !== null && t.strokeWidth !== base.strokeWidth) vars.push(`--icon-stroke-width: ${t.strokeWidth}`)
  if (style.duotone && t.secondaryColor) vars.push(`--icon-secondary-color: ${t.secondaryColor}`)
  if (style.duotone && t.secondaryOpacity !== base.secondaryOpacity) vars.push(`--icon-secondary-opacity: ${t.secondaryOpacity}`)
  const sprite =
    `<svg width="${t.size ?? design}" height="${t.size ?? design}"${vars.length ? ` style="${vars.join('; ')}"` : ''}>\n` +
    `  <use href="${single ? '/sprite.svg' : `/sprite/${style.id}.svg`}#${pack.id}-${name}${single ? '' : `-${style.id}`}" />\n</svg>`

  return { react, vanilla, sprite }
}
