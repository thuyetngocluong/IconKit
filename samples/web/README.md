# Web sample

Part of [IconKit](https://github.com/thuyetngocluong/IconKit). Run it from a clone (`git clone https://github.com/thuyetngocluong/IconKit.git`, then `pnpm install`): it links the seven packages of the clone's own pnpm workspace, and nothing is on npm.

A Vite + React app that exercises the seven packs of this workspace: `@iconkit/icons-solar` (six styles),
`@iconkit/icons-lucide` (one style), `@iconkit/icons-heroicons` (four styles on three grids), `@iconkit/icons-phosphor`
(six filled weights drawn on a 256 grid and shown at 24) and `@iconkit/icons-tabler` (`outline` with every icon, `filled` with only 1,056 of the 5,525) and `@iconkit/icons-bootstrap` (one style of filled shapes, 2,078 icons drawn and shown at 16, 41 of them with a name that starts with a digit)
and `@iconkit/icons-material` (Material Symbols: six styles of filled shapes, 3,945 icons each, drawn on a 960 grid whose viewBox starts at `0 -960` and shown at 24, 67 of them with a name that starts with a digit),
each linked as `"workspace:*"`.

| Page | File | Shows |
|---|---|---|
| Gallery | `index.html`, `src/App.tsx` | A pack menu (a `<select>`, so it stays one control wide with any number of packs, also at iPhone width) and, for a pack with styles, a style switcher. All icons of the selected pack and style (Solar 1,692 per style, Lucide 2,151, Heroicons 316, Phosphor 1,512, Tabler 5,525 in outline and 1,056 in filled, Bootstrap Icons 2,078 with no style picker, Material Symbols 3,945 in each of its six styles); search (name, tag, category, former names); color, size, stroke width (not for Phosphor and Bootstrap Icons, which have none; for Tabler on `outline` only, default 2), and for the duotone styles of Solar and Phosphor the secondary color and opacity (default 0.5 and 0.2); for Heroicons, Phosphor and Bootstrap Icons a "Design size" box (on by default: the size the package renders at when none is passed, 24 for Phosphor, 16 for Bootstrap Icons); a style that has only some of the pack's icons (Tabler `filled`) lists just those and says so ("filled has 1056 of the 5525 icons"); a detail panel with copyable React, vanilla and sprite snippets in the shape of the selected pack |
| No framework | `vanilla.html`, `src/vanilla.ts` | `toElement()` (DOM, `createElementNS`) and `toSvg()` (string), deep imports of single icons, one section per pack, each with the package's own renderer; the Heroicons section passes no size, so every style comes out at its design size; the Phosphor section passes none either (24 on a 256 grid) and has secondary colour and opacity controls for its duotone icons, no stroke; the Tabler section shows outline and filled icons (the stroke control reaches the outline ones only) and `brand-parsinta`, whose one half-opacity shape is part of the drawing; the Bootstrap section passes no size either (16), has no stroke and no secondary controls, and shows `heart` / `heart-fill` and the digit-leading `0-circle` and `123` The Material section passes no size (24 on a 960 grid whose viewBox starts at `0 -960`) and imports a digit-leading icon (`3d-rotation`, `10k`) by its plain deep path under an underscore identifier. |
| Sprite | `sprite.html`, `src/sprite.ts` | Solar `<use href="sprite/linear.svg#solar-heart-linear">`, Lucide `<use href="sprite.svg#lucide-heart">` Heroicons `<use href="sprite/mini.svg#heroicons-heart-mini">` Phosphor `<use href="sprite/duotone.svg#phosphor-heart-duotone">` (symbols on a 256 grid, shown at 24) and Tabler `<use href="sprite/filled.svg#tabler-heart-filled">` (the filled sprite holds 1,056 symbols, the outline one 5,525) and Bootstrap `<use href="sprite.svg#bootstrap-heart-fill">` (one sprite of 2,078 symbols on a 16 grid; `bootstrap-0-circle` keeps its digit), with color and the CSS variables set on the outer `<svg>`; a pack select and a style select (the styles of the selected pack) on the grid Material Symbols `<use href="sprite/outlined-fill.svg#material-favorite-outlined-fill">` (one sprite per style, symbols with the viewBox `0 -960 960 960`, shown at 24; `material-3d-rotation-sharp` starts with a digit in the name only). |

## Run

The package's `dist/` is generated and not committed, so generate it first.

```sh
pnpm install
pnpm gen:web                          # writes the dist of every package under web/ (solar, lucide, heroicons, phosphor, tabler, bootstrap, material)
pnpm --filter icons-solar-sample-web dev        # http://localhost:5173
pnpm --filter icons-solar-sample-web build      # production build in samples/web/dist
pnpm --filter icons-solar-sample-web preview    # serves the production build
pnpm --filter icons-solar-sample-web typecheck
pnpm --filter icons-solar-sample-web e2e        # real-Chrome check; starts its own preview on a free port (BASE=<url> to use a running server)
```

Deep links: `/?pack=solar&style=bold-duotone&q=heart&icon=heart`, `/?pack=lucide&q=heart&icon=heart` (a single-style pack has no `style` parameter), `/?pack=heroicons&style=mini&q=heart&icon=heart`, `/?pack=phosphor&style=duotone&q=heart&icon=heart`, `/?pack=tabler&style=filled&q=heart&icon=heart`, `/?pack=bootstrap&q=0-circle&icon=0-circle` (a single-style pack: no `style` parameter), `/?pack=material&style=outlined-fill&q=3d-rotation&icon=3d-rotation`.

## Design notes

- **One chunk per pack and style.** The gallery loads a pack's catalog and a style's icon data with dynamic `import()` the
  first time they are needed (`src/packs.ts`). A Solar style is 1.3-3.5 MB of icon data (260 KB-1 MB gzip) and the whole
  Lucide pack 1.2 MB (130 KB gzip), so loading everything up front would ship about 12,000 icons to look at 1,692. The
  production build shows one chunk per Solar style, one for Lucide, and one catalog chunk per pack; the entry chunk (React,
  the UI) does not contain any icon data. The `import()` calls are written out because a bundler can only split on string
  literals.
- **Single-style pack, no style anywhere.** Lucide has no style picker, no `style` URL parameter, no style in its import
  paths (`@iconkit/icons-lucide/react/icons`), names (`HeartIcon`, `heartIcon`) or sprite ids (`lucide-heart`), and no
  secondary-color controls, because the pack has no duotone style. The controls are hidden, not greyed out.
- **Each pack brings its own renderer.** The packages ship the same runtime with different defaults (stroke width 1.5 for
  Solar and Heroicons, 2 for Lucide; Heroicons also reads each icon's own `size`), so a Lucide icon is drawn with Lucide's
  `<Icon>` / `toElement`, and switching pack resets the stroke slider to that pack's default.
- **A pack menu, not a row of buttons.** The pack control is a `<select>`: it is one control wide whether there are three
  packs or seven, and `e2e/check.mjs` checks at 390 px that every control fits the viewport and the page never scrolls sideways.
- **Design sizes (Heroicons).** `outline` and `solid` are drawn at 24, `mini` at 20 and `micro` at 16, and the package renders
  each at that size unless a size is passed. The gallery therefore starts in "design size" (no size is imposed; the CSS leaves
  the `width` / `height` attributes alone) for a pack whose styles differ in size, and at 32 px for the others; moving the slider
  or unchecking the box switches to a fixed size, Reset returns. The React snippet only writes `size` when it differs from the
  style's design size. Do not scale `mini` / `micro` up: pick `outline` / `solid` for bigger icons.
- **A drawing grid that is not the display size (Phosphor).** Phosphor is drawn on 256 and shown at 24 (`width="24" height="24" viewBox="0 0 256 256"`).
  The gallery therefore also starts in "design size" for it (no size is imposed), and the detail panel's default-size specimen and sprite
  snippet say 24. There is **no stroke width** in this pack: the Stroke control is not rendered at all (not greyed out), nothing sets
  `--icon-stroke-width`, and the React snippet never writes `strokeWidth`. Its duotone weight draws the secondary layer at opacity 0.2
  (Solar: 0.5), so the secondary opacity control starts there (`defaultSecondaryOpacity` in `src/packs.ts`) and the snippets only write
  `secondaryOpacity` when it differs.
- **A style that covers only part of the icons (Tabler `filled`).** The catalog says which style is partial (`coverage: "partial"`, `count`) and
  which styles each icon has (`styles`). The `filled` barrel (`@iconkit/icons-tabler/filled`) exports exactly the 1,056 icons that have it, so the grid lists
  only those (the count line reads `1056 of 5525`) and a line above it says how many; an icon without a filled form is simply not there. The same rule holds
  on the other pages: the vanilla page imports `filled/heart`, never a filled form of an icon that has none (a missing deep import fails when the bundler
  resolves it), and the sprite page's name list uses icons that exist in both styles. The Stroke control is greyed out on `filled` and the snippets pass no
  stroke for it.
- **A pack of filled shapes on a 16 grid, with twins and digit names (Bootstrap Icons).** One style, so no style picker; no stroke width and no secondary layer, so
  neither control is rendered (`defaultStroke: null`, like Phosphor). Icons are drawn and shown at 16: the gallery starts in "design size" (`defaultSize: 16` in
  `src/packs.ts`) and the snippets write `size` only when it differs from 16. `heart-fill` is the filled twin of `heart`, an icon of its own (`HeartFillIcon`).
  A name that starts with a digit is exported with one underscore (`0-circle` is `_0CircleIcon`, `123` is `_123Icon`): the React and vanilla snippets spell it so
  (`src/snippets.ts`), while the deep import path (`icons/0-circle`), the svg file and the sprite id (`bootstrap-0-circle`) keep the plain name.
- **A pack of filled shapes on a 960 grid with a viewBox origin, six styles and digit names (Material Symbols).** The upstream files are drawn with `viewBox="0 -960 960 960"`:
  the origin is not 0 0 and the coordinates are the source's, so every output (data, React, svg files, sprite symbols) carries that viewBox and is shown at 24
  (`defaultSize: 24`, `designSizes: true` in `src/packs.ts`, so the gallery starts in "design size"). No stroke width and no secondary layer, so neither control is rendered.
  The six styles are three families (`outlined`, `rounded`, `sharp`) each with a `-fill` style: `outlined` is the idle state and `outlined-fill` the selected state of the same icon,
  and the sprite page shows both. The sprite of a style holds 3,945 symbols (`material-<name>-<style>`), so each style is its own `?url` file. A name that starts with a digit is
  exported with one underscore (`3d-rotation` in `outlined` is `_3dRotationOutlined`); the deep path, the svg file and the symbol id keep the plain name. The snippets and the
  `e2e` check cover a digit-leading name in a `-fill` style (`_3dRotationOutlinedFill`).
- **Tuning with CSS variables, not props.** The grid sets `color`, `--icon-stroke-width` (and, for Solar,
  `--icon-secondary-color` and `--icon-secondary-opacity`) on one element. Moving a slider repaints every icon without
  re-rendering any of them, and it is the same mechanism a stylesheet or parent component would use. The detail panel uses
  the React props (`size`, `color`, `strokeWidth`, and for duotone styles `secondaryColor`, `secondaryOpacity`) instead.
- **Sprites are imported with `?url`.** Vite emits the file and returns its address. A sprite is far above the inline
  limit, and a `data:` URI cannot be addressed with `#fragment` from `<use>` anyway. `<use>` also requires the sprite to
  be same-origin.
- **Tree shaking.** The vanilla page imports seven Solar, six Lucide, six Heroicons, six Phosphor, six Tabler, five Bootstrap and five Material icons through deep paths; its bundle contains those
  icons and the renderers, nothing else.
- Stroke width applies to Solar's `linear`, `broken` and `line-duotone`, to every Lucide icon and to Heroicons' `outline` and Tabler's `outline`
  (`solid`, `mini`, `micro` and Tabler's `filled` are filled; every Phosphor weight is a filled outline, and Bootstrap Icons has no stroke at all); the secondary controls apply to Solar's `bold-duotone` and `line-duotone` and to Phosphor's `duotone` and are only shown for a pack that has them. The controls grey out for a Solar
  style they do not apply to (the catalog tells the sample which style is which).
- Some Lucide icons (29 shapes in 13 icons, for example `tag`) draw a dot that is filled and stroked; the e2e check verifies
  both paints.

Icon artwork: Solar by 480 Design, CC BY 4.0 (credit required). Lucide by Lucide Icons and Contributors, ISC (no credit
required; keep the licence text when you redistribute the icons). Heroicons by Tailwind Labs, Inc., MIT (no visible credit
required; keep the licence text with the icons). Phosphor by Phosphor Icons, MIT (no visible credit required; keep the licence text with
the icons; its brand logos are trademarks of their owners). Tabler by Paweł Kuna, MIT (no visible credit required; keep the licence text with the icons; its 378 `brand-*` logos are trademarks of their owners). Bootstrap Icons by The Bootstrap Authors, MIT (no visible credit required; keep the licence text with the icons; its brand logos are trademarks of their owners). Material Symbols by Google (weight 400 files repackaged by marella), Apache-2.0 (no visible credit required; keep the licence text with the icons, and say what was changed). See each package's README and NOTICE.
