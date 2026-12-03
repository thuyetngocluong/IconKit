## {{name}} (`{{id}}`, {{count}} icons, single style)

Package `{{package}}`, ESM only, `sideEffects: false`, TypeScript types included. React is an optional peer dependency. No style segment anywhere: there is one style. Icons are drawn on a {{grid}} x {{grid}} grid and rendered at {{size}} px unless you pass `size`.

{{webInstall}}

### Entry points

| Import path | Gives |
|---|---|
| `{{package}}/icons/<name>` | one icon's data (default export); the path keeps the plain name (`icons/0-circle`) |
| `{{package}}/icons` | barrel: `heartIcon`, `heartFillIcon`, `geoAltIcon`, ... |
| `{{package}}` | `toSvg`, `toElement`, types |
| `{{package}}/react/icons/<name>` | one React component (default export) |
| `{{package}}/react/icons` | barrel of components: `HeartIcon`, `HeartFillIcon`, ... |
| `{{package}}/react` | generic `<Icon>`, `IconProps`, `createIcon` |
| `{{package}}/svg/<name>.svg` | optimised SVG file |
| `{{package}}/sprite.svg` | sprite, symbol id `{{id}}-<name>` (`{{dSprite}}`) |
| `{{package}}/catalog.json` | names, categories, tags |

Identifiers: React component `PascalName` + `Icon` (`GeoAltIcon`); data export `camelName` + `Icon` (`geoAltIcon`); sprite id `{{id}}-geo-alt`. The `Icon` suffix is deliberate: {{name}} has icons called {{shadowNames}}, and a bare name would shadow a global or be a reserved word. **A name that starts with a digit gets one underscore in its export** (an identifier cannot start with a digit): `0-circle` is `{{dData}}` for both the component and the data, `1-square-fill` is `_1SquareFillIcon`, `123` is `_123Icon`; deep import paths, `.svg` file names and sprite ids keep the plain name.

### React

```tsx
import { HeartIcon, HeartFillIcon, GeoAltIcon, {{dData}} } from '{{package}}/react/icons'

<HeartIcon />                                   // {{size}}px, currentColor
<GeoAltIcon size={20} color="#e11d48" />
{selected ? <HeartFillIcon /> : <HeartIcon />}  // outline by default, the -fill twin for the selected / active state
<{{dData}} />                                   // a name that starts with a digit: one underscore
<HeartIcon title="Favorite" className="text-rose-500" />
```

```ts
interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'color' | 'strokeWidth'> {
  size?: number | string          // default {{size}}
  color?: string                  // default currentColor
  title?: string                  // with title: role="img"; without: aria-hidden
}
```

No stroke width and no duotone options exist for this pack (every icon is made of filled shapes). No hooks or context, so components are SSR-safe and forward `ref` to the `<svg>`. Icon-only control: `aria-label` (or `title`) gives it an accessible name.

### No framework

```ts
import heartIcon from '{{package}}/icons/heart'
import heartFillIcon from '{{package}}/icons/heart-fill'
import { toSvg, toElement } from '{{package}}'

document.body.append(toElement(selected ? heartFillIcon : heartIcon, { size: 20, color: 'crimson' }))
const html = toSvg(heartIcon, { size: 20 })   // string for SSR / templates
```

Icon data is a node tree (no `innerHTML` needed).

### Sprite (plain HTML)

```html
<svg width="{{size}}" height="{{size}}" style="color: crimson">
  <use href="/sprite.svg#{{id}}-heart" />
</svg>
```

Serve the file the package resolves for `{{package}}/sprite.svg` (on disk `node_modules/{{package}}/dist/sprite.svg`) at a public path such as `/sprite.svg`. Switch the state by changing the symbol: `use.setAttribute('href', selected ? '/sprite.svg#{{id}}-heart-fill' : '/sprite.svg#{{id}}-heart')`. Colour comes from CSS `color`; there is no stroke variable.

### Bundling

- Prefer **deep imports** (`.../react/icons/heart`) or the **barrel** (`.../react/icons`). One icon adds a few hundred bytes of data (plus a shared runtime of a couple of KB) when the bundler honours `sideEffects: false`.
- A bundler that ignores `sideEffects` drags in the whole pack (about a megabyte) from a barrel: switch that file to deep imports.
- Never `import * as Icons`; for dynamic names use the sprite or `catalog.json`.
