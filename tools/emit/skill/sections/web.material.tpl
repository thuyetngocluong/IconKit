## {{name}} (`{{id}}`, {{count}} icons x {{styleCount}} styles)

Package `{{package}}`, ESM only, `sideEffects: false`, TypeScript types included. React is an optional peer dependency.

{{webInstall}}

### Entry points

| Import path | Gives |
|---|---|
| `{{package}}/<style>/<name>` | one icon's data (default export) |
| `{{package}}/<style>` | barrel for a style: `home{{exBPascal}}`, ... |
| `{{package}}` | `toSvg`, `toElement`, types |
| `{{package}}/react/<style>/<name>` | one React component (default export) |
| `{{package}}/react/<style>` | barrel of components: `Home{{exBPascal}}`, ... |
| `{{package}}/react` | generic `<Icon>`, `IconProps` |
| `{{package}}/svg/<style>/<name>.svg` | optimised SVG file |
| `{{package}}/sprite/<style>.svg` | sprite, symbol id `{{id}}-<name>-<style>` |
| `{{package}}/catalog.json` | names, categories, tags |

{{webImports}}

{{webIdentifierRule}}

A name that starts with a digit (`{{dName}}`) gets one underscore in front of its export (`{{dDataA}}`, `{{dComponentB}}`); deep import paths, `.svg` file names and sprite ids (`{{dSpriteB}}`) keep the plain name: `import {{dDataA}} from '{{package}}/{{exA}}/{{dName}}'`. The SVG output keeps `viewBox="0 -960 960 960"` (the origin is not 0 0) and renders at {{sizeA}} unless you pass `size`.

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
import home{{exBPascal}} from '{{package}}/{{exB}}/home'
import { toSvg, toElement } from '{{package}}'

document.body.append(toElement(home{{exBPascal}}, { size: 20, color: 'crimson' }))
const html = toSvg(home{{exBPascal}}, { size: 20 })   // string for SSR / templates
```

Icon data is a node tree (no `innerHTML` needed).

### Sprite (plain HTML)

```html
<svg width="{{webSpriteSize}}" height="{{webSpriteSize}}" style="{{webSpriteStyleAttr}}">
  <use href="/sprite/{{webSpriteStyle}}.svg#{{id}}-home-{{webSpriteStyle}}" />
</svg>
```

Serve the file the package resolves for `{{package}}/sprite/<style>.svg` (on disk `node_modules/{{package}}/dist/sprite/<style>.svg`) at a public path such as `/sprite/<style>.svg`. {{webCssVars}}

### Bundling

- Prefer **deep imports** (`.../react/{{exB}}/home`) or the **per-style barrel** (`.../react/{{exB}}`). {{bundleNote}}
- A bundler that ignores `sideEffects` drags in the whole style from a barrel: switch that file to deep imports.
- {{webToggleRule}}
- Never `import * as Icons`; never import more than one barrel's worth just to pick icons by string. For dynamic names use the sprite or `catalog.json`.
- {{webOnlyProps}}{{partialWeb}}
