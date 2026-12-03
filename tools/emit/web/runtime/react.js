// React bindings. Ordinary icons use no hooks and no context. Only an icon whose data defines ids (a
// clipped shape; none in the Solar pack) calls useId(), once per instance, so its ids are unique and
// agree between server and client. Both render under react-dom/server and in React Server Components.
// Elements are created with createElement from the same node tree toSvg uses; nothing goes through
// innerHTML / dangerouslySetInnerHTML.

import { createElement, forwardRef, useId } from 'react'
import { buildSvg, parseStyle, usesIds } from '../core.js'

const camelCase = (name) => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())

/** SVG attribute names -> React props (aria-* and data-* keep their hyphens). */
const reactProp = (name) => {
  if (name === 'class') return 'className'
  return name.startsWith('aria-') || name.startsWith('data-') ? name : camelCase(name)
}

const reactStyle = (style) => {
  const out = {}
  // Custom properties keep their name; React sets them with setProperty.
  for (const [name, value] of parseStyle(style)) out[name.startsWith('--') ? name : camelCase(name)] = value
  return out
}

const toReact = (node, key) => {
  if (typeof node === 'string') return node
  const [tag, attrs, children] = node
  const props = { key }
  for (const name in attrs) props[reactProp(name)] = name === 'style' ? reactStyle(attrs[name]) : attrs[name]
  return createElement(tag, props, ...(children ? children.map((child, index) => toReact(child, index)) : []))
}

function renderIcon(icon, props, ref) {
  if (icon == null || !Array.isArray(icon.nodes)) {
    throw new TypeError('[icons] <Icon> needs an icon prop (icon data)')
  }
  const { size, color, strokeWidth, secondaryColor, secondaryOpacity, title, style, idPrefix, children, ...rest } = props
  const [, attrs, nodes] = buildSvg(icon, {
    size, color, strokeWidth, secondaryColor, secondaryOpacity, title, idPrefix,
    ariaLabel: rest['aria-label'], ariaLabelledby: rest['aria-labelledby'],
  })
  const svgProps = { ref }
  for (const name in attrs) svgProps[reactProp(name)] = name === 'style' ? reactStyle(attrs[name]) : attrs[name]
  // Caller props win (width, aria-hidden, className, ...); style merges.
  Object.assign(svgProps, rest)
  if (style) svgProps.style = { ...svgProps.style, ...style }
  const content = nodes.map((child, index) => toReact(child, index))
  // Children (<title>, <desc>, <animate>, ...) follow the icon's own nodes.
  return createElement('svg', svgProps, ...content, ...(children == null ? [] : [children]))
}

/** Per-instance id prefix: the caller's, else React's useId() made safe for an id / url(#...) reference. */
const useIdPrefix = (given) => {
  const generated = useId()
  return given == null || given === '' ? `ik${generated.replace(/[^\w-]/g, '_')}-` : given
}

// An icon with ids is rendered by a component that calls useId(); an icon without ids by one that calls no hook.
const idsRender = (icon) => (props, ref) => renderIcon(icon, { ...props, idPrefix: useIdPrefix(props.idPrefix) }, ref)
const plainRender = (icon) => (props, ref) => renderIcon(icon, props, ref)
const render = (icon) => (usesIds(icon) ? idsRender(icon) : plainRender(icon))

// Components are built through make() so that every call site can be marked
// pure: a bundler may then drop an unused icon from a barrel instead of
// keeping its forwardRef() call (and the whole style with it).
const make = (render, displayName) => {
  const component = forwardRef(render)
  component.displayName = displayName
  return component
}

const IconWithIds = /*#__PURE__*/ make(({ icon, ...props }, ref) => renderIcon(icon, { ...props, idPrefix: useIdPrefix(props.idPrefix) }, ref), 'Icon')

/** Generic component: <Icon icon={heartBold} size={20} />. The hook only runs for an icon that defines ids. */
export const Icon = /*#__PURE__*/ make(({ icon, ...props }, ref) => {
  if (icon != null && Array.isArray(icon.nodes) && usesIds(icon)) return createElement(IconWithIds, { icon, ...props, ref })
  return renderIcon(icon, props, ref)
}, 'Icon')

// Factory used by the per-icon modules (each call site is marked pure).
export const createIcon = (icon, displayName) => make(render(icon), displayName)
