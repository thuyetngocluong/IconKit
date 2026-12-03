## {{name}} (`{{id}}`, {{count}} icons, single style)

Package `{{package}}`, ESM only, `sideEffects: false`, TypeScript types included. React is an optional peer dependency. No style segment anywhere: there is one style.

{{webInstall}}

### Entry points

| Import path | Gives |
|---|---|
| `{{package}}/icons/<name>` | one icon's data (default export) |
| `{{package}}/icons` | barrel: `heartIcon`, `mapPinIcon`, ... |
| `{{package}}` | `toSvg`, `toElement`, types |
| `{{package}}/react/icons/<name>` | one React component (default export) |
| `{{package}}/react/icons` | barrel of components: `HeartIcon`, `MapPinIcon`, ... |
| `{{package}}/react` | generic `<Icon>`, `IconProps`, `createIcon` |
| `{{package}}/svg/<name>.svg` | optimised SVG file |
| `{{package}}/sprite.svg` | sprite, symbol id `{{id}}-<name>` |
| `{{package}}/catalog.json` | names, categories, tags |

Identifiers: React component `PascalName` + `Icon` (`MapPinIcon`); data export `camelName` + `Icon` (`mapPinIcon`); sprite id `{{id}}-map-pin`. The `Icon` suffix is deliberate: {{name}} has icons called {{shadowNames}}, and a bare name would shadow a global or be a reserved word.

### React

```tsx
import { HeartIcon, MapPinIcon } from '{{package}}/react/icons'

<HeartIcon />                                   // 24px, currentColor, stroke width {{strokeWidth}}
<MapPinIcon size={20} color="#e11d48" strokeWidth={1.5} />
<HeartIcon title="Favorite" className="text-rose-500" />
```

```ts
interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'color'> {
  size?: number | string          // default 24
  color?: string                  // default currentColor
  strokeWidth?: number | string   // default {{strokeWidth}}
  title?: string                  // with title: role="img"; without: aria-hidden
}
```

No duotone options exist for this pack. No hooks or context, so components are SSR-safe and forward `ref` to the `<svg>`. Icon-only control: `aria-label` (or `title`) gives it an accessible name.

### No framework

```ts
import heartIcon from '{{package}}/icons/heart'
import { toSvg, toElement } from '{{package}}'

document.body.append(toElement(heartIcon, { size: 20, color: 'crimson' }))
const html = toSvg(heartIcon, { size: 20 })   // string for SSR / templates
```

Icon data is a node tree (no `innerHTML` needed).

### Sprite (plain HTML)

```html
<svg width="24" height="24" style="color: crimson; --icon-stroke-width: 1.5">
  <use href="/sprite.svg#{{id}}-heart" />
</svg>
```

Serve the file the package resolves for `{{package}}/sprite.svg` (on disk `node_modules/{{package}}/dist/sprite.svg`) at a public path such as `/sprite.svg`. The CSS variable `--icon-stroke-width` tunes the stroke.

### Bundling

- Prefer **deep imports** (`.../react/icons/heart`) or the **barrel** (`.../react/icons`). One icon adds a few hundred bytes of data (plus a shared runtime of a couple of KB) when the bundler honours `sideEffects: false`.
- A bundler that ignores `sideEffects` drags in the whole pack (about a megabyte) from a barrel: switch that file to deep imports.
- Never `import * as Icons`; for dynamic names use the sprite or `catalog.json`.
