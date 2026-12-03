// TypeScript declarations for the package's shared modules.

/**
 * @param {{ Icon: string, styles: string[], names: string[], single?: boolean, defaultStrokeWidth: number }} options
 *   single: the pack has one style, which is internal: no style type, no `style` field on icon data, no duotone options.
 */
export function dtsTypes({ Icon, styles, names, partial = {}, single = false, defaultStrokeWidth, sizes = null, size = 24, grid = size, duotone = true, secondaryOpacity = 0.5, fillOnly = false, displayName = 'Solar' }) {
  const union = (items) => items.map((i) => `  | '${i}'`).join('\n')
  const styleType = single ? '' : `export type ${Icon}Style =\n${union(styles)}\n\n`
  const styleField = single ? '' : `  style: ${Icon}Style\n`
  // One size per pack: the data has no size field. Several (Heroicons): each icon carries the size it is shown at.
  const sizeDoc = sizes
    ? `  /** Width and height. Default: the icon's design size, \`IconData.size\` (${sizes.map((s) => `${s.display} for ${s.style}`).join(', ')}). */`
    : grid !== size
      ? `  /** Width and height. Default: ${size} (the icons are drawn on a ${grid} x ${grid} grid and scaled to this size). */`
      : `  /** Width and height. Default: the icon grid size (${size}). */`
  const sizeField = sizes
    ? `  /** The size the icon is shown at when no \`size\` option is given (its style's design size). */
  size: number
  /** The grid the icon is drawn on; only present when it differs from \`size\`. */
  viewBox?: number
`
    : ''
  const strokeDoc = single
    ? `  /** Stroke width of the outline. Default ${defaultStrokeWidth}. Sets --icon-stroke-width on the <svg>. */`
    : `  /** Only affects stroke styles. Default ${defaultStrokeWidth}. Sets --icon-stroke-width on the <svg>. */`
  // A pack with no stroke style advertises no stroke width at all.
  const strokeField = fillOnly ? '' : `${strokeDoc}\n  strokeWidth?: number | string\n`
  const duotoneOptions = single || !duotone
    ? ''
    : `  /** Only affects duotone styles. Sets --icon-secondary-color on the <svg>. */
  secondaryColor?: string
  /** Only affects duotone styles. Default ${secondaryOpacity}. Sets --icon-secondary-opacity on the <svg>. */
  secondaryOpacity?: number | string
`
  const idsDoc = single
    ? 'Only icons that define ids use it: no icon of this pack does,\n   * but the option exists for every pack. Must be'
    : `Only icons that define ids use it: none in the ${displayName} pack today,\n   * but a future pack may. Must be`
  // A style that covers only some icons also gets its own name type (TablerIconFilledName), which the barrel of that style is checked against.
  const partialTypes = Object.entries(partial).map(([style, list]) => `/** The ${list.length} icons that exist in \`${style}\`. */\nexport type ${Icon}${style[0].toUpperCase()}${style.slice(1)}Name =\n${union(list)}\n\n`).join('')
  return `${styleType}export type ${Icon}Name =\n${union(names)}\n${partialTypes ? `\n${partialTypes.slice(0, -1)}` : ''}
/** [tag, attributes, children]. */
export type IconNode = [tag: string, attrs: Record<string, string>, children?: IconNode[]]

export interface IconData {
  name: ${Icon}Name
${styleField}${sizeField}  nodes: IconNode[]
}

export interface RenderOptions {
${sizeDoc}
  size?: number | string
  /** Any CSS colour. Default: currentColor. */
  color?: string
${strokeField}${duotoneOptions}  /**
   * With a title the <svg> gets role="img" and an accessible name; without one (or with "") it is aria-hidden,
   * unless ariaLabel / ariaLabelledby is given.
   */
  title?: string
  /** Accessible name without a <title>: sets aria-label and role="img" and leaves out aria-hidden. */
  ariaLabel?: string
  /** Accessible name from other elements: sets aria-labelledby and role="img" and leaves out aria-hidden. */
  ariaLabelledby?: string
  /** class attribute of the <svg>. */
  className?: string
  /**
   * Prefix for the ids an icon defines (clip paths). ${idsDoc} unique per rendered instance in one document and match /^[A-Za-z_][\\w-]*$/.
   * Default: a process-wide counter ("ik0-", "ik1-", ...). That is unique, but a server render and its hydration
   * count differently, so pass your own prefix when you inject toSvg() output into server-rendered markup.
   */
  idPrefix?: string
}

/**
 * Values of ${fillOnly ? (duotone ? 'color, secondaryColor and secondaryOpacity end' : 'color ends') : single || !duotone ? 'color and strokeWidth end' : 'color, strokeWidth, secondaryColor and secondaryOpacity end'} up in a style attribute. A value that contains
 * ";", "{", "}", "/*" or a line break throws a TypeError, so an option can never add a declaration.
 */
`
}

export function dtsIndex({ Icon, single = false, partial = {} }) {
  const partialExports = Object.keys(partial).map((style) => `, ${Icon}${style[0].toUpperCase()}${style.slice(1)}Name`).join('')
  const styleExport = (single ? '' : `, ${Icon}Style`) + partialExports
  return `export type { IconNode, IconData, RenderOptions, ${Icon}Name${styleExport} } from './types.js'
import type { IconData, RenderOptions } from './types.js'

/** Serialise an icon to an SVG string. Works anywhere (SSR, workers, templates). */
export declare function toSvg(icon: IconData, options?: RenderOptions): string

/** Build an <svg> element with createElementNS. Browser/DOM only. */
export declare function toElement(icon: IconData, options?: RenderOptions): SVGSVGElement
`
}

export function dtsReact({ single = false, defaultStrokeWidth, sizes = null, size = 24, grid = size, duotone = true, secondaryOpacity = 0.5, fillOnly = false, strokeStyles = [], sample = 'heartBold' } = {}) {
  const strokeDoc = single
    ? `Stroke width of the outline. Default ${defaultStrokeWidth}.`
    : `Only affects stroke styles (${strokeStyles.join(', ')}). Default ${defaultStrokeWidth}.`
  const duotoneProps = single || !duotone
    ? ''
    : `  /** Only affects duotone styles. */
  secondaryColor?: string
  /** Only affects duotone styles. Default ${secondaryOpacity}. */
  secondaryOpacity?: number | string
`
  return `import type { ForwardRefExoticComponent, RefAttributes, SVGProps } from 'react'
import type { IconData } from '../types.js'

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, ${fillOnly ? "'color' | 'strokeWidth'" : "'color'"}> {
  /** Width and height. ${sizes ? "Default: the icon's design size (" + sizes.map((s) => `${s.display} for ${s.style}`).join(', ') + ')' : 'Default ' + size}${grid !== size ? ` (drawn on a ${grid} grid)` : ''}. */
  size?: number | string
  /** Default currentColor. */
  color?: string
${fillOnly ? '' : `  /** ${strokeDoc} */\n  strokeWidth?: number | string\n`}${duotoneProps}  /**
   * With a title: role="img" and an accessible name. Without one (or with ""): aria-hidden, unless the icon has an
   * aria-label or aria-labelledby, which gives it role="img" and no aria-hidden.
   */
  title?: string
  /**
   * Prefix for ids the icon defines (clip paths). Only icons with ids use it; by default React's useId() supplies one,
   * so most code never sets this. Children are rendered inside the <svg> after the icon's own nodes.
   */
  idPrefix?: string
}

/** One icon as a component. Accepts every IconProps and a ref to the <svg>. */
export type IconComponent = ForwardRefExoticComponent<Omit<IconProps, 'ref'> & RefAttributes<SVGSVGElement>>

/** Generic component: <Icon icon={${single ? 'heartIcon' : sample}} />. */
export declare const Icon: ForwardRefExoticComponent<Omit<IconProps, 'ref'> & RefAttributes<SVGSVGElement> & { icon: IconData }>

/** Build a component for an icon's data. Used by the per-icon modules. */
export declare function createIcon(icon: IconData, displayName?: string): IconComponent
`
}

/** Declaration of every `<pkg>/<style>/<name>` deep import: the default export is the icon's data. */
export function dtsDeepData() {
  return `import type { IconData } from './types.js'\ndeclare const icon: IconData\nexport default icon\n`
}

/** Declaration of every `<pkg>/react/<style>/<name>` deep import: the default export is a component. */
export function dtsDeepReact() {
  return `import type { IconComponent } from './index.js'\ndeclare const component: IconComponent\nexport default component\n`
}
