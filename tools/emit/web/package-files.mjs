// package.json and README.md for a generated npm package.
import { attributionRequired, licenseInfo, spdxExpression } from '../../lib/notice.mjs'
import { shadowNames } from './shadow-names.mjs'

/**
 * The Install section of a package README, from the same installPlan data the skill prints (so the two cannot disagree):
 * the plain `npm install` while the package is on the registry, otherwise a plain statement that it is not, and the routes that work from a clone.
 * @param {{published:boolean, note:string|null, lines:string[]}} install  installPlan(...).npm
 */
export function installSection(install) {
  if (install.published) return `## Install\n\n\`\`\`sh\n${install.lines.join('\n')}\n\`\`\`\n`
  // The note starts with the skill's "NOT PUBLISHED: " label; in a README the sentence itself is what matters.
  const note = install.note.replace(/^NOT PUBLISHED: /, '')
  return `## Install\n\n${note}\n\n\`\`\`text\n${install.lines.join('\n')}\n\`\`\`\n`
}

/** "Lucide" -> "Lucide icons"; a name that already ends in "Icons" (Bootstrap Icons) is left as it is. */
const iconsNoun = (displayName) => (/ Icons$/.test(displayName) ? displayName : `${displayName} icons`)

export function buildPackageJson({ config, pack, pkgName, styles, GENERATED, spdx, directory }) {
  const project = config.project
  const entry = (file) => ({ types: `./dist/${file}.d.ts`, default: `./dist/${file}.js` })
  const exports = {
    '.': entry('index'),
    './react': entry('react/index'),
  }
  // Explicit per-style entries instead of a catch-all "./*": a catch-all would
  // also expose dist/core.js and shadow ./catalog.json and ./package.json.
  // A single-style pack has no style segment: ./icons, ./react/icons, ./sprite.svg.
  const dirs = pack.singleStyle ? ['icons'] : styles
  for (const style of dirs) {
    exports[`./${style}`] = entry(style)
    exports[`./${style}/*`] = { types: './dist/icon.d.ts', default: `./dist/${style}/*.js` }
  }
  for (const style of dirs) {
    exports[`./react/${style}`] = entry(`react/${style}`)
    exports[`./react/${style}/*`] = { types: './dist/react/icon.d.ts', default: `./dist/react/${style}/*.js` }
  }
  exports['./svg/*'] = './dist/svg/*'
  if (pack.singleStyle) exports['./sprite.svg'] = './dist/sprite.svg'
  else exports['./sprite/*'] = './dist/sprite/*'
  exports['./catalog.json'] = './dist/catalog.json'
  exports['./package.json'] = './package.json'

  return {
    '//': GENERATED,
    name: pkgName,
    version: config.version,
    description: `${iconsNoun(pack.displayName)} as tree-shakeable data, React components, SVG files and sprites.`,
    license: spdx,
    ...(project
      ? {
          author: project.author,
          repository: { type: 'git', url: `git+${project.repository}.git`, directory },
          homepage: project.homepage,
          bugs: { url: project.bugs },
        }
      : {}),
    type: 'module',
    sideEffects: false,
    main: './dist/index.js',
    module: './dist/index.js',
    types: './dist/index.d.ts',
    exports,
    files: ['dist', 'README.md', 'LICENSE', 'NOTICE'],
    keywords: ['icons', 'svg', pack.id, 'react', 'sprite', 'icon-set', 'iconkit'],
    peerDependencies: { react: '>=18' },
    peerDependenciesMeta: { react: { optional: true } },
  }
}

export function buildReadme(options) {
  return options.pack.singleStyle ? buildSingleStyleReadme(options) : buildMultiStyleReadme(options)
}

function buildMultiStyleReadme({ install, config, pack, fillOnly = false, identifiers = null, attribution, pkgName, styles, names, counts = null, partial = [], sizes, iconBytes, minify, rawPathBytes, minPathBytes, distFiles, distBytes, GENERATED }) {
  const stems = pack.stems
  const kindOf = (id) => pack.styles.find((x) => x.id === id)
  // Example styles: Solar's bold (filled), linear (stroked) and bold-duotone; another pack takes its first filled / stroked / duotone style.
  const pickStyle = (preferred, test) => (styles.includes(preferred) ? preferred : styles.find((x) => test(kindOf(x))))
  // A pack with no stroke style (Phosphor) shows its default weight, a second filled weight in the place of the stroked
  // example, and says nothing about stroke widths.
  const sFill = pickStyle(fillOnly ? (styles.includes('outlined') ? 'outlined' : 'regular') : 'bold', (x) => x.kind === 'fill' && !x.duotone)
  const sStroke = fillOnly
    ? pickStyle(styles.includes('outlined-fill') ? 'outlined-fill' : 'bold', (x) => x.kind === 'fill' && !x.duotone && x !== sFill)
    : pickStyle('linear', (x) => x.kind === 'stroke' && !x.duotone)
  const secondaryOpacity = pack.meta.secondaryOpacity
  const sDuo = pickStyle('bold-duotone', (x) => x.duotone)
  const hasDuotone = pack.styles.some((x) => x.duotone)
  const sizeOfStyle = (id) => pack.sizeOf(id).display
  const sizeSet = [...new Set(styles.map(sizeOfStyle))]
  const perStyleSize = sizeSet.length > 1
  const sizeText = perStyleSize ? styles.map((x) => `${x} ${sizeOfStyle(x)}`).join(', ') : String(sizeSet[0])
  const gridNote = pack.sizeOf(styles[0]).viewBox !== pack.sizeOf(styles[0]).display
  const o = pack.originOf(styles[0])
  const boxAttr = `${o.x} ${o.y} ${pack.sizeOf(styles[0]).viewBox} ${pack.sizeOf(styles[0]).viewBox}`
  const strokeStyleList = [...pack.styles.filter((x) => x.kind === 'stroke').map((x) => x.id)].sort((a, b) => (b === 'linear') - (a === 'linear'))
  const { license } = pack.meta
  const spdx = spdxExpression([pack])
  const count = names.length
  const perStyle = (style) => counts?.[style] ?? count
  const fmt = (n) => n.toLocaleString('en-US')
  // Some style covers only part of the icons (Tabler `filled`): say how many, and what a missing icon does.
  const coverageText = partial.length ? styles.map((x) => `\`${x}\` ${partial.includes(x) ? `${fmt(perStyle(x))} of them` : 'all'}`).join(', ') : ''
  const fewerFiles = (() => {
    const n = 2 * styles.reduce((sum, x) => sum + perStyle(x), 0)
    return (n >= 10000 ? Math.round(n / 1000) * 1000 : Math.round(n / 100) * 100).toLocaleString('en-US')
  })()
  const Style = (s) => s.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('')
  // The examples must be spelled as written: a name that starts with a digit (Material `10k`) is not an identifier, so the sample is the first name that does not.
  const sample = names.includes('heart') ? 'heart' : names.includes('home') ? 'home' : names.find((n) => !/^\d/.test(n))
  const digitSample = names.find((n) => /^\d/.test(n))
  const digitData = digitSample && identifiers ? identifiers(digitSample).data : null
  const digitComponent = digitSample && identifiers ? identifiers(digitSample).component : null
  const Sample = sample.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('')
  const camelSample = Sample[0].toLowerCase() + Sample.slice(1)
  const kb = (n) => `${(n / 1024).toFixed(0)} KB`
  const kbRange = (values, digits = 1) => {
    const lo = Math.min(...values)
    const hi = Math.max(...values)
    const f = (n) => (n / 1024).toFixed(digits)
    return f(lo) === f(hi) ? `${f(lo)} KB` : `${f(lo)}-${f(hi)} KB`
  }
  const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
  // A typical icon: the median module size of each style, as a range over the styles. Computed, not claimed.
  const typicalIcon = kbRange(styles.map((s) => median(iconBytes[s])))
  const mbRange = (() => {
    const all = styles.map((s) => sizes[s].data / 1048576)
    const lo = Math.min(...all).toFixed(1)
    const hi = Math.max(...all).toFixed(1)
    return lo === hi ? `${lo} MB` : `${lo}-${hi} MB`
  })()
  const sizeRows = styles
    // No gzip column: the committed README must be the same on every machine, and gzip output depends on the zlib build (web.mjs logs it instead).
    .map((s) => `| \`${s}\` | ${kb(sizes[s].data)} | ${kb(sizes[s].sprite)} |`)
    .join('\n')
  const saved = (((rawPathBytes - minPathBytes) / rawPathBytes) * 100).toFixed(0)
  return `<!-- ${GENERATED} -->
# ${pkgName}

${pack.displayName} icons for the web: ${count} icons in ${styles.length} styles (${styles.map((s) => `\`${s}\``).join(', ')}), version ${config.version}.${partial.length ? `
Coverage: ${coverageText}. An icon a style does not have does not exist in it: its deep import fails when the bundler resolves it, and its barrel name does not type-check.` : ''}
ESM only, \`"sideEffects": false\`, TypeScript declarations included. React is an optional peer dependency.

${installSection(install)}
## Imports

| Import | What you get |
|---|---|
| \`${pkgName}\` | \`toSvg\`, \`toElement\`, types (\`IconData\`, \`IconNode\`, \`RenderOptions\`, \`${stems.icon}Name\`, \`${stems.icon}Style\`) |
| \`${pkgName}/<style>/<name>\` | one icon's data (default export) |
| \`${pkgName}/<style>\` | barrel of a style, named exports like \`${camelSample}${Style(sFill)}\` |
| \`${pkgName}/react\` | \`<Icon icon={...} />\`, \`IconProps\` |
| \`${pkgName}/react/<style>/<name>\` | one React component (default export) |
| \`${pkgName}/react/<style>\` | barrel of components, named exports like \`${Sample}${Style(sFill)}\` |
| \`${pkgName}/svg/<style>/<name>.svg\` | standalone optimized SVG file |
| \`${pkgName}/sprite/<style>.svg\` | one sprite per style, symbol ids \`${pack.id}-<name>-<style>\` |
| \`${pkgName}/catalog.json\` | names, categories, tags |
${digitSample ? `
A name that starts with a digit (\`${digitSample}\`) gets one leading underscore in its export (${[...new Set([digitData, digitComponent])].map((x) => `\`${x}\``).join(', ')}): an identifier cannot start with a digit.
Deep import paths (\`${pkgName}/${styles[0]}/${digitSample}\`), \`.svg\` file names and sprite ids (\`${pack.id}-${digitSample}-${styles[0]}\`) keep the plain name.
` : ''}${pack.id === 'material' ? `
Styles: \`outlined\` is the default family; \`rounded\` and \`sharp\` are the same icons with other corners (use one family per product);
the \`-fill\` style of a family (\`outlined-fill\`, \`rounded-fill\`, \`sharp-fill\`) is the filled variant of the same icon, for selected states.
Weight 400 only (optical size and grade are fixed): this is the icon set drawn as static vectors, not the variable font.
` : ''}
## React

\`\`\`tsx
import { ${Sample}${Style(sFill)} } from '${pkgName}/react/${sFill}'
import { ${Sample}${Style(sStroke)} } from '${pkgName}/react/${sStroke}'${hasDuotone ? `
import { ${Sample}${Style(sDuo)} } from '${pkgName}/react/${sDuo}'` : ''}

export function Example() {
  return (
    <>
      {/* ${perStyleSize ? `design size of the style (${sizeText})` : `${sizeSet[0]}px`}, currentColor */}
      <${Sample}${Style(sFill)} />
      <${Sample}${Style(sStroke)} size={20} color="#e11d48"${fillOnly ? '' : ' strokeWidth={2}'} />${hasDuotone ? `
      <${Sample}${Style(sDuo)} secondaryColor="#93c5fd" secondaryOpacity={1} />` : ''}
      <${Sample}${Style(sFill)} title="Label" className="text-rose-500" />
      {/* icon-only button: aria-label gives the icon role="img" and an accessible name */}
      <button type="button"><${Sample}${Style(sFill)} aria-label="Delete" /></button>
    </>
  )
}
\`\`\`

Props: \`size\` (${perStyleSize ? `the style's design size: ${sizeText}` : sizeSet[0]}), \`color\` (\`currentColor\`),${fillOnly ? '' : ` \`strokeWidth\` (${strokeStyleList.join(', ')} only; ${pack.meta.defaultStrokeWidth}),`}
${hasDuotone ? `\`secondaryColor\` / \`secondaryOpacity\` (duotone styles only; ${secondaryOpacity}), ` : ''}\`title\`, \`idPrefix\`, any SVG prop (children are rendered inside the \`<svg>\`), and a \`ref\` to the \`<svg>\`.
With a non-empty \`title\`, or an \`aria-label\` / \`aria-labelledby\`, the icon is \`role="img"\` with that accessible name; otherwise it is \`aria-hidden\`.
${gridNote ? `The icons are drawn on a ${pack.sizeOf(styles[0]).viewBox} x ${pack.sizeOf(styles[0]).viewBox} grid and shown at ${sizeSet[0]} by default (\`viewBox="${boxAttr}"\`${pack.hasViewBoxOrigin ? ' - the origin is not 0 0, the coordinates are the source\'s' : ''}, \`width\` and \`height\` ${sizeSet[0]}); \`size\` changes only the rendered size.\n${fillOnly ? 'There is no stroke width: every style is a filled outline, so \`strokeWidth\` does not exist for this pack.\n' : ''}` : ''}${perStyleSize ? 'The styles are drawn on different grids, so pick the style by the size you will render it at; do not scale a smaller style up (each style\'s design size is its default \`size\`).\n' : ''}Colour${fillOnly && !hasDuotone ? ' and size' : fillOnly ? ', size and secondary-colour' : ', size and stroke'} values may not contain \`;\`, \`{\`, \`}\`, \`/*\` or a line break (they end up in a \`style\` attribute): such a value throws a \`TypeError\`.

The components use no context, and ordinary icons use no hooks, so they work with \`react-dom/server\` and in React Server Components.
Only an icon whose data defines ids (a clip path; no icon of this pack does) calls \`useId()\`, so two instances never share an id.
Nothing is injected through \`dangerouslySetInnerHTML\`.

## Without a framework

\`\`\`ts
import ${camelSample}${Style(sFill)} from '${pkgName}/${sFill}/${sample}'
import { toSvg, toElement } from '${pkgName}'

const el = document.querySelector('#icon')!

el.append(toElement(${camelSample}${Style(sFill)}, { size: 20, color: 'crimson' }))   // SVGSVGElement (DOM only)
const html = toSvg(${camelSample}${Style(sFill)}, { size: 20 })                       // string, for SSR and templates
const button = toSvg(${camelSample}${Style(sFill)}, { ariaLabel: 'Delete' })          // role="img" + aria-label, no aria-hidden
\`\`\`

An icon is plain data, \`{ name, style, ${perStyleSize ? 'size, ' : ''}nodes }\`, where each node is \`[tag, attrs, children?]\`.
If an icon defines ids (a clip path; none in this pack), \`toSvg\`/\`toElement\` give every call its own prefix (\`ik0-\`, \`ik1-\`, ...)
or use \`idPrefix\` when you pass one. Pass your own when the string is injected into server-rendered markup, because a
server and a browser count calls differently.

## Sprite and CSS variables

\`\`\`html
<svg width="${sizeOfStyle(sStroke)}" height="${sizeOfStyle(sStroke)}" style="${fillOnly ? (hasDuotone ? 'color: crimson; --icon-secondary-color: gold' : 'color: crimson') : 'color: crimson; --icon-stroke-width: 2'}">
  <use href="/sprite/${fillOnly && hasDuotone ? sDuo : sStroke}.svg#${pack.id}-${sample}-${fillOnly && hasDuotone ? sDuo : sStroke}" />
</svg>
\`\`\`

${fillOnly ? `${hasDuotone ? 'Two CSS custom properties tune the duotone style at runtime, in markup from \`toSvg\`/\`toElement\`/React and through \`<use>\`:\n\`--icon-secondary-color\` and \`--icon-secondary-opacity\` (' + secondaryOpacity + '). Set them on the \`<svg>\` or any ancestor.' : 'No CSS custom property tunes these icons: they take \`color\`.'}\nEvery style is a filled outline, so there is no stroke width to set.` : hasDuotone ? 'Three CSS custom properties tune every icon at runtime, in markup from \`toSvg\`/\`toElement\`/React and through \`<use>\`:\n\`--icon-stroke-width\`, \`--icon-secondary-color\`, \`--icon-secondary-opacity\`. Set them on the \`<svg>\` or any ancestor.' : `\`--icon-stroke-width\` tunes the stroked style${strokeStyleList.length > 1 ? 's' : ''} (${strokeStyleList.join(', ')}) at runtime, in markup from \`toSvg\`/\`toElement\`/React and through \`<use>\`:\nset it on the \`<svg>\` or any ancestor. The filled styles have no stroke to tune.`}
A sprite referenced by URL must be same-origin (a limit of \`<use>\`). The standalone \`.svg\` files and sprites render
correctly without any variables set.

## Tree shaking

The package declares \`"sideEffects": false\` and every icon is its own module. A bundler that honours that flag
(Vite, Rollup, webpack 5, esbuild, Rspack) keeps only the icons you import, also from a barrel such as
\`${pkgName}/${sFill}\`. One icon is about ${typicalIcon} in a bundle either way (median module size per style).

A tool that ignores \`sideEffects\` has to include the whole barrel (${mbRange} of icon data for one style). Deep imports
(\`${pkgName}/${sFill}/${sample}\`) are immune to that, so prefer them in dev servers and in toolchains you do not control.
Each style is a separate entry point; styles you never import are never loaded.

## Size

What a consumer downloads for a whole style (${partial.length ? styles.map((x) => `\`${x}\` ${fmt(perStyle(x))} icons`).join(', ') : `all ${count} icons`}), by style:

| Style | Data | Sprite |
|---|---|---|
${sizeRows}

Sizes are uncompressed. The gzip size is not recorded here because it depends on the zlib build (it differs by a percent or two between machines); \`node tools/cli.mjs gen --only web\` prints it for the machine it runs on.

The whole package is ${distFiles} files, ${(distBytes / 1048576).toFixed(0)} MB unpacked (every icon exists as data, as a React module and as an SVG file${partial.length ? ' in each style that has it' : ''}; sprites add one file per style).
${minify ? `Path data is minified without changing a single coordinate (relative commands, H/V and smooth-curve shorthands, no redundant separators),
${saved}% smaller than the source. ${pack.id === 'solar' ? 'Rounding coordinates to 3 decimals would save about twice as much, but it shifts\nanti-aliasing (measured with resvg: up to five coverage steps on a few stroke icons), so it is not done. ' : ''}` : 'Path data is kept exactly as drawn upstream (it is already compact), so nothing is rewritten. '}In practice you import single icons and pay about ${typicalIcon} each.

## TypeScript

Declarations are included. All deep imports of one kind share a single declaration (\`${pkgName}/<style>/<name>\` is typed
as \`IconData\`, \`${pkgName}/react/<style>/<name>\` as a component) instead of one file per icon, which keeps the package
about ${fewerFiles} files smaller. The catch: TypeScript cannot tell a misspelt deep import from a real one, so a typo such as
\`${pkgName}/${sFill}/hart\` is not a compile error (your bundler or Node still fails on it when it resolves the module).
The barrels (\`${pkgName}/${sFill}\`, \`${pkgName}/react/${sFill}\`) are checked per name: a misspelt named import does not compile.
${partial.length ? partial.map((x) => `\nThe \`${x}\` style has only ${fmt(perStyle(x))} of the ${fmt(count)} icons. \`${pkgName}/${x}\` and \`${pkgName}/react/${x}\` export exactly those (a name that does not exist there fails type-checking), \`${pkgName}/${x}/<name>\` has a file only for them (a missing one fails at bundle time), and \`${stems.icon}${x[0].toUpperCase()}${x.slice(1)}Name\` is the union of their names. \`catalog.json\` lists the styles of every icon.\n`).join('') : ''}
## Attribution and licence

${attributionRequired(pack) ? `${attribution}
The original artwork is by ${license.artworkAuthor} (${license.artworkUrl}) and is licensed under
${licenseInfo(license.artwork).longName} (${license.artwork}): ${licenseInfo(license.artwork).url}.
**The artwork in this package was converted and modified**: the SVG sources were turned mechanically into data modules,
React components, standalone SVG files and sprites (paint attributes resolved, duotone layers parameterised with CSS
variables, definitions cleaned up, path data minified without changing coordinates). The licence asks you to indicate
changes, so keep this note when you redistribute.

${license.packagedBy ? `The SVG files come from ${pack.meta.source.package}@${pack.meta.source.version}, packaged by ${license.packagedBy.author} (${license.packagedBy.url}) under the ${licenseInfo(license.packagedBy.license).name} licence; ` : ''}the code in this
package is MIT. The MIT text and the artwork notice (with the licence files of ${pack.meta.source.package}@${pack.meta.source.version}) ship in this package as \`LICENSE\` and \`NOTICE\`.
The package's SPDX expression is \`${spdx}\`. If you ship these icons, credit ${license.artworkAuthor}.` : `${attribution}
No credit is required in an app that uses these icons. The artwork is by ${license.artworkAuthor} (${license.artworkUrl}) and is
licensed under the ${licenseInfo(license.artwork).longName} (${license.artwork}): ${licenseInfo(license.artwork).url}.
When you redistribute the icons themselves (as files, or inside a library), keep the licence text with them: it ships in this
package as \`NOTICE\` (with the verbatim licence of ${pack.meta.source.package}@${pack.meta.source.version}).

${license.changes.join(' ')}
The code in this package is MIT (\`LICENSE\`). The package's SPDX expression is \`${spdx}\`.`}
`
}

/** README of a single-style pack (Lucide): no style in any import path, name or sprite id. */
function buildSingleStyleReadme({ install, config, pack, fillOnly = false, minify = true, identifiers = null, displaySize = 24, attribution, pkgName, names, sizes, iconBytes, rawPathBytes, minPathBytes, distFiles, distBytes, GENERATED }) {
  const { license } = pack.meta
  const spdx = spdxExpression([pack])
  const count = names.length
  const style = pack.styles[0].id
  const Pack = pack.id[0].toUpperCase() + pack.id.slice(1)
  const sample = names.includes('heart') ? 'heart' : names[0]
  const pascal = (n) => n.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('')
  const Sample = pascal(sample)
  const camelSample = Sample[0].toLowerCase() + Sample.slice(1)
  const second = names.includes('map-pin') ? 'map-pin' : names[1]
  const Second = pascal(second)
  // Public names come from naming.identifiers (a name that starts with a digit gets one underscore: `_0CircleFillIcon`); without it, the plain spelling.
  const idOf = (name) => (identifiers ? identifiers(name) : { data: `${pascal(name)[0].toLowerCase()}${pascal(name).slice(1)}Icon`, component: `${pascal(name)}Icon` })
  const camelSampleIcon = idOf(sample).data
  const SampleIcon = idOf(sample).component
  const SecondIcon = idOf(second).component
  const secondData = idOf(second).data
  const digitSample = names.find((n) => /^\d/.test(n))
  const kb = (n) => `${(n / 1024).toFixed(0)} KB`
  const f = (n) => (n / 1024).toFixed(1)
  const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
  const typicalIcon = `${f(median(iconBytes[style]))} KB`
  const mb = `${(sizes[style].data / 1048576).toFixed(1)} MB`
  const saved = (((rawPathBytes - minPathBytes) / rawPathBytes) * 100).toFixed(0)
  const art = licenseInfo(license.artwork)
  const extras = (license.additional ?? []).map((a) => `${a.scope} (${a.copyright}) are ${licenseInfo(a.spdx).name}-licensed`).join('; ')
  return `<!-- ${GENERATED} -->
# ${pkgName}

${iconsNoun(pack.displayName)} for the web: ${count} icons, version ${config.version}.
ESM only, \`"sideEffects": false\`, TypeScript declarations included. React is an optional peer dependency.

${installSection(install)}
## Imports

| Import | What you get |
|---|---|
| \`${pkgName}\` | \`toSvg\`, \`toElement\`, types (\`IconData\`, \`IconNode\`, \`RenderOptions\`, \`${Pack}IconName\`) |
| \`${pkgName}/icons/<name>\` | one icon's data (default export) |
| \`${pkgName}/icons\` | barrel, named exports like \`${camelSampleIcon}\`, \`${secondData}\` |
| \`${pkgName}/react\` | \`<Icon icon={...} />\`, \`IconProps\`, \`createIcon\` |
| \`${pkgName}/react/icons/<name>\` | one React component (default export) |
| \`${pkgName}/react/icons\` | barrel of components, named exports like \`${SampleIcon}\`, \`${SecondIcon}\` |
| \`${pkgName}/svg/<name>.svg\` | standalone optimized SVG file |
| \`${pkgName}/sprite.svg\` | one sprite, symbol ids \`${pack.id}-<name>\` |
| \`${pkgName}/catalog.json\` | names, categories, tags |

Every export ends in \`Icon\` on purpose: ${pack.displayName} has icons called ${shadowNames(names)},
and a bare name would shadow a global or be a reserved word.${digitSample ? `
A name that starts with a digit (\`${digitSample}\`) gets one leading underscore in its export (${[...new Set([idOf(digitSample).component, idOf(digitSample).data])].map((x) => `\`${x}\``).join(', ')}): an identifier cannot start with a digit.
Deep import paths (\`icons/${digitSample}\`), \`.svg\` file names and sprite ids (\`${pack.id}-${digitSample}\`) keep the plain name.` : ''}

## React

\`\`\`tsx
import { ${SampleIcon}, ${SecondIcon} } from '${pkgName}/react/icons'

export function Example() {
  return (
    <>
      {/* ${displaySize}px, currentColor${fillOnly ? '' : ', stroke width 2'} */}
      <${SampleIcon} />
      <${SecondIcon} size={20} color="#e11d48"${fillOnly ? '' : ' strokeWidth={1.5}'} />
      <${SampleIcon} title="Label" className="text-rose-500" />
      {/* icon-only button: aria-label gives the icon role="img" and an accessible name */}
      <button type="button"><${SampleIcon} aria-label="Delete" /></button>
    </>
  )
}
\`\`\`

Props: \`size\` (${displaySize}), \`color\` (\`currentColor\`), ${fillOnly ? '' : `\`strokeWidth\` (${pack.meta.defaultStrokeWidth}), `}\`title\`, \`idPrefix\`, any SVG prop (children are rendered inside the \`<svg>\`), and a \`ref\` to the \`<svg>\`.
With a non-empty \`title\`, or an \`aria-label\` / \`aria-labelledby\`, the icon is \`role="img"\` with that accessible name; otherwise it is \`aria-hidden\`.
Colour${fillOnly ? ' and size' : ', size and stroke'} values may not contain \`;\`, \`{\`, \`}\`, \`/*\` or a line break (they end up in a \`style\` attribute): such a value throws a \`TypeError\`.

The components use no context, and ordinary icons use no hooks, so they work with \`react-dom/server\` and in React Server Components.
Nothing is injected through \`dangerouslySetInnerHTML\`.

## Without a framework

\`\`\`ts
import ${camelSampleIcon} from '${pkgName}/icons/${sample}'
import { toSvg, toElement } from '${pkgName}'

const el = document.querySelector('#icon')!

el.append(toElement(${camelSampleIcon}, { size: 20, color: 'crimson' }))   // SVGSVGElement (DOM only)
const html = toSvg(${camelSampleIcon}, { size: 20 })                       // string, for SSR and templates
const button = toSvg(${camelSampleIcon}, { ariaLabel: 'Delete' })          // role="img" + aria-label, no aria-hidden
\`\`\`

An icon is plain data, \`{ name, nodes }\`, where each node is \`[tag, attrs, children?]\`.

## Sprite${fillOnly ? '' : ' and CSS variable'}

\`\`\`html
<svg width="${displaySize}" height="${displaySize}" style="color: crimson${fillOnly ? '' : '; --icon-stroke-width: 1.5'}">
  <use href="/sprite.svg#${pack.id}-${sample}" />
</svg>
\`\`\`

${fillOnly ? `The icons take \`color\` (\`currentColor\`) and nothing else: every one is made of filled shapes, so there is no stroke width and no CSS variable to set.
A sprite referenced by URL must be same-origin (a limit of \`<use>\`).` : `\`--icon-stroke-width\` tunes every icon at runtime, in markup from \`toSvg\`/\`toElement\`/React and through \`<use>\`:
set it on the \`<svg>\` or any ancestor. A sprite referenced by URL must be same-origin (a limit of \`<use>\`).
The standalone \`.svg\` files and the sprite render correctly without the variable set.`}

## Tree shaking

The package declares \`"sideEffects": false\` and every icon is its own module. A bundler that honours that flag
(Vite, Rollup, webpack 5, esbuild, Rspack) keeps only the icons you import, also from the barrel
\`${pkgName}/icons\`. One icon is about ${typicalIcon} in a bundle either way (median module size).

A tool that ignores \`sideEffects\` has to include the whole barrel (${mb} of icon data). Deep imports
(\`${pkgName}/icons/${sample}\`) are immune to that, so prefer them in dev servers and in toolchains you do not control.

## Size

What a consumer downloads for the whole pack (all ${count} icons):

| Data | Sprite |
|---|---|
| ${kb(sizes[style].data)} | ${kb(sizes[style].sprite)} |

Sizes are uncompressed. The gzip size is not recorded here because it depends on the zlib build (it differs by a percent or two between machines); \`node tools/cli.mjs gen --only web\` prints it for the machine it runs on.

The whole package is ${distFiles} files, ${(distBytes / 1048576).toFixed(0)} MB unpacked (every icon exists as data, as a React module and as an SVG file; the sprite is one more file).
${fillOnly && !minify ? 'Path data is kept exactly as drawn upstream (it is already compact), so nothing is rewritten.' : `Path data is minified without changing a single coordinate (relative commands, H/V and smooth-curve shorthands, no redundant separators),
${saved}% smaller than the source.`} In practice you import single icons and pay about ${typicalIcon} each.

## TypeScript

Declarations are included. All deep imports of one kind share a single declaration (\`${pkgName}/icons/<name>\` is typed
as \`IconData\`, \`${pkgName}/react/icons/<name>\` as a component) instead of one file per icon, which keeps the package
about ${(2 * count).toLocaleString('en-US')} files smaller. The catch: TypeScript cannot tell a misspelt deep import from a real one, so a typo such as
\`${pkgName}/icons/hart\` is not a compile error (your bundler or Node still fails on it when it resolves the module).
The barrels (\`${pkgName}/icons\`, \`${pkgName}/react/icons\`) are checked per name: a misspelt named import does not compile.

## Licence

${attribution}
No credit is required in an app that uses these icons. The artwork is by ${license.artworkAuthor} (${license.artworkUrl}) and is
licensed under the ${art.longName} (${license.artwork}): ${art.url}.${extras ? ` ${extras.charAt(0).toUpperCase() + extras.slice(1)}.` : ''}
When you redistribute the icons themselves (as files, or inside a library), keep the licence text with them: it ships in this
package as \`NOTICE\` (with the verbatim licence of ${pack.meta.source.package}@${pack.meta.source.version}).

The SVG sources were converted mechanically into data modules, React components, standalone SVG files and a sprite
(${fillOnly ? 'inherited paint attributes resolved, the class attribute on the root of every file dropped, path data kept as drawn' : 'inherited paint attributes resolved, \`<line>\`, \`<polyline>\` and \`<polygon>\` rewritten as paths with the same outline, path data\nminified without changing coordinates'}). The code in this package is MIT (\`LICENSE\`). The package's SPDX expression is \`${spdx}\`.
`
}
