## {{name}} (`{{id}}`, {{count}} icons x {{styleCount}} styles)

Package `{{package}}`, ESM only, `sideEffects: false`, TypeScript types included. React is an optional peer dependency.

{{webInstall}}

### Entry points

| Import path | Gives |
|---|---|
| `{{package}}/<style>/<name>` | one icon's data (default export) |
| `{{package}}/<style>` | barrel for a style: `heart{{exBPascal}}`, ... |
| `{{package}}` | `toSvg`, `toElement`, types |
| `{{package}}/react/<style>/<name>` | one React component (default export) |
| `{{package}}/react/<style>` | barrel of components: `Heart{{exBPascal}}`, ... |
| `{{package}}/react` | generic `<Icon>`, `IconProps` |
| `{{package}}/svg/<style>/<name>.svg` | optimised SVG file |
| `{{package}}/sprite/<style>.svg` | sprite, symbol id `{{id}}-<name>-<style>` |
| `{{package}}/catalog.json` | names, categories, tags |

{{webImports}}

{{webIdentifierRule}}

### React

```tsx
{{webReactExample}}
```

```ts
{{webPropsInterface}}
```

No hooks or context, so components are SSR-safe and forward `ref` to the `<svg>`.

### No framework

```ts
import heart{{exBPascal}} from '{{package}}/{{exB}}/heart'
import { toSvg, toElement } from '{{package}}'

document.body.append(toElement(heart{{exBPascal}}, { size: 20, color: 'crimson' }))
const html = toSvg(heart{{exBPascal}}, { size: 20 })   // string for SSR / templates
```

Icon data is a node tree (no `innerHTML` needed).

### Sprite (plain HTML)

```html
<svg width="{{webSpriteSize}}" height="{{webSpriteSize}}" style="{{webSpriteStyleAttr}}">
  <use href="/sprite/{{webSpriteStyle}}.svg#{{id}}-heart-{{webSpriteStyle}}" />
</svg>
```

Serve the file the package resolves for `{{package}}/sprite/<style>.svg` (on disk `node_modules/{{package}}/dist/sprite/<style>.svg`) at a public path such as `/sprite/<style>.svg`. {{webCssVars}}

### Bundling

- Prefer **deep imports** (`.../react/{{exB}}/heart`) or the **per-style barrel** (`.../react/{{exB}}`). {{bundleNote}}
- A bundler that ignores `sideEffects` drags in the whole style from a barrel: switch that file to deep imports.
- {{webToggleRule}}
- Never `import * as Icons`; never import more than one barrel's worth just to pick icons by string. For dynamic names use the sprite or `catalog.json`.
- {{webOnlyProps}}{{partialWeb}}
