// Framework-free usage: plain imports, toElement() for DOM, toSvg() for strings.
// Deep imports keep the bundle to exactly these icons. Each package brings its own toElement / toSvg (same code,
// its own default stroke width), so a Lucide icon is rendered with Lucide's and a Solar icon with Solar's.
// A Heroicons icon carries its own design size (24, 24, 20, 16), which is its size when none is passed.
// Bootstrap Icons: one style of filled shapes drawn on 16 and shown at 16 when no size is passed; no stroke width, no secondary layer. A name that starts with a digit is exported with an underscore
// (`_0CircleIcon` from '@iconkit/icons-bootstrap/icons'); its deep path keeps the name (`icons/0-circle`).
// Material Symbols: six styles of filled shapes drawn on a 960 grid (viewBox 0 -960 960 960) and shown at 24 when no size is passed; no stroke width, no secondary layer. A name that starts with a digit is exported with an underscore
// (`_3dRotationOutlined` from '@iconkit/icons-material/outlined'); its deep path keeps the name (`outlined/3d-rotation`).
// Phosphor is drawn on a 256 grid and comes out at 24 when no size is passed; it has no stroke width and a duotone secondary layer at 0.2.
import { toElement as toBootstrapElement, toSvg as toBootstrapSvg } from '@iconkit/icons-bootstrap'
import githubBootstrap from '@iconkit/icons-bootstrap/icons/github'
import heartBootstrap from '@iconkit/icons-bootstrap/icons/heart'
import heartFillBootstrap from '@iconkit/icons-bootstrap/icons/heart-fill'
import numbersBootstrap from '@iconkit/icons-bootstrap/icons/123'
import zeroCircleBootstrap from '@iconkit/icons-bootstrap/icons/0-circle'
import { toElement as toHeroElement, toSvg as toHeroSvg } from '@iconkit/icons-heroicons'
import heartMicro from '@iconkit/icons-heroicons/micro/heart'
import heartMini from '@iconkit/icons-heroicons/mini/heart'
import bars3Mini from '@iconkit/icons-heroicons/mini/bars-3'
import cog6ToothOutline from '@iconkit/icons-heroicons/outline/cog-6-tooth'
import heartOutline from '@iconkit/icons-heroicons/outline/heart'
import heartSolid from '@iconkit/icons-heroicons/solid/heart'
import { toElement as toLucideElement, toSvg as toLucideSvg, type IconData as LucideIconData } from '@iconkit/icons-lucide'
import circleAlertIcon from '@iconkit/icons-lucide/icons/circle-exclamation-point'
import heartIcon from '@iconkit/icons-lucide/icons/heart'
import houseIcon from '@iconkit/icons-lucide/icons/house'
import mapPinIcon from '@iconkit/icons-lucide/icons/map-pin'
import qrCodeIcon from '@iconkit/icons-lucide/icons/qr-code'
import shoppingCartIcon from '@iconkit/icons-lucide/icons/shopping-cart'
import { toElement as toMaterialElement, toSvg as toMaterialSvg } from '@iconkit/icons-material'
import favoriteOutlinedFill from '@iconkit/icons-material/outlined-fill/favorite'
import favoriteOutlined from '@iconkit/icons-material/outlined/favorite'
import homeRoundedFill from '@iconkit/icons-material/rounded-fill/home'
import rotation3dSharp from '@iconkit/icons-material/sharp/3d-rotation'
import tenKSharpFill from '@iconkit/icons-material/sharp-fill/10k'
import { toElement as toPhosphorElement, toSvg as toPhosphorSvg } from '@iconkit/icons-phosphor'
import heartBoldPhosphor from '@iconkit/icons-phosphor/bold/heart'
import gearThin from '@iconkit/icons-phosphor/thin/gear'
import heartDuotone from '@iconkit/icons-phosphor/duotone/heart'
import heartFill from '@iconkit/icons-phosphor/fill/heart'
import heartRegular from '@iconkit/icons-phosphor/regular/heart'
import shoppingCartDuotone from '@iconkit/icons-phosphor/duotone/shopping-cart'
import { toElement as toTablerElement, toSvg as toTablerSvg } from '@iconkit/icons-tabler'
import brandGithubTabler from '@iconkit/icons-tabler/outline/brand-github'
import brandParsintaTabler from '@iconkit/icons-tabler/outline/brand-parsinta'
import heartFilledTabler from '@iconkit/icons-tabler/filled/heart'
import heartOutlineTabler from '@iconkit/icons-tabler/outline/heart'
import settingsFilledTabler from '@iconkit/icons-tabler/filled/settings'
import settingsOutlineTabler from '@iconkit/icons-tabler/outline/settings'
import { toElement, toSvg, type IconData } from '@iconkit/icons-solar'
import heartBold from '@iconkit/icons-solar/bold/heart'
import homeBoldDuotone from '@iconkit/icons-solar/bold-duotone/home'
import bellBroken from '@iconkit/icons-solar/broken/bell'
import heartLineDuotone from '@iconkit/icons-solar/line-duotone/heart'
import cartLinear from '@iconkit/icons-solar/linear/cart-large-2'
import qrCodeLinear from '@iconkit/icons-solar/linear/qr-code'
import settingsOutline from '@iconkit/icons-solar/outline/settings'

const icons: IconData[] = [heartBold, homeBoldDuotone, bellBroken, heartLineDuotone, cartLinear, qrCodeLinear, settingsOutline]
const lucideIcons: LucideIconData[] = [heartIcon, houseIcon, mapPinIcon, circleAlertIcon, shoppingCartIcon, qrCodeIcon]
const phosphorIcons = [heartRegular, heartBoldPhosphor, heartFill, heartDuotone, gearThin, shoppingCartDuotone]
// Tabler: outline for every icon, filled only where it exists (a deep import of a missing one fails when the bundler resolves it); brand-parsinta draws one shape at half opacity.
const tablerIcons = [heartOutlineTabler, heartFilledTabler, settingsOutlineTabler, settingsFilledTabler, brandGithubTabler, brandParsintaTabler]
// Bootstrap: heart / heart-fill are an outline and its filled twin (use the twin for a selected state); 0-circle and 123 start with a digit.
const bootstrapIcons = [heartBootstrap, heartFillBootstrap, zeroCircleBootstrap, numbersBootstrap, githubBootstrap]
// Material: favorite / favorite outlined-fill are the idle and the selected state of one icon; 3d-rotation and 10k start with a digit.
const materialIcons = [favoriteOutlined, favoriteOutlinedFill, homeRoundedFill, rotation3dSharp, tenKSharpFill]
const heroIcons = [heartOutline, heartSolid, heartMini, heartMicro, cog6ToothOutline, bars3Mini]
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

function update() {
  const options = {
    size: Number($<HTMLInputElement>('size').value),
    color: $<HTMLInputElement>('color').value,
    strokeWidth: Number($<HTMLInputElement>('stroke').value),
    secondaryColor: $<HTMLInputElement>('secondary').value,
  }
  $('size-out').textContent = String(options.size)
  $('stroke-out').textContent = String(options.strokeWidth)

  const row = $('elements')
  row.replaceChildren(
    ...icons.map((icon) => {
      const figure = document.createElement('figure')
      const caption = document.createElement('figcaption')
      caption.textContent = `${icon.name} (${icon.style})`
      figure.append(toElement(icon, { ...options, title: icon.name }), caption)
      return figure
    }),
  )
  $('markup').textContent = toSvg(heartLineDuotone, options)

  // Lucide: one style, no secondary layer, its own stroke width (default 2).
  const lucideOptions = { size: options.size, color: options.color, strokeWidth: Number($<HTMLInputElement>('stroke-lucide').value) }
  $('stroke-lucide-out').textContent = String(lucideOptions.strokeWidth)
  $('elements-lucide').replaceChildren(
    ...lucideIcons.map((icon) => {
      const figure = document.createElement('figure')
      const caption = document.createElement('figcaption')
      caption.textContent = icon.name
      figure.append(toLucideElement(icon, { ...lucideOptions, title: icon.name }), caption)
      return figure
    }),
  )
  $('markup-lucide').textContent = toLucideSvg(heartIcon, lucideOptions)

  // Heroicons: no size passed (each icon is shown at its own design size) unless the box is unchecked; stroke width is for outline only.
  const designSize = $<HTMLInputElement>('design-heroicons').checked
  const heroStroke = Number($<HTMLInputElement>('stroke-heroicons').value)
  const heroOptions = { ...(designSize ? {} : { size: options.size }), color: options.color }
  // strokeWidth only means something for the stroked style: a filled icon has no stroke to tune, so it is not passed
  const heroOptionsOf = (icon: (typeof heroIcons)[number]) => (icon.style === 'outline' ? { ...heroOptions, strokeWidth: heroStroke } : heroOptions)
  $('stroke-heroicons-out').textContent = String(heroStroke)
  $('elements-heroicons').replaceChildren(
    ...heroIcons.map((icon) => {
      const figure = document.createElement('figure')
      const caption = document.createElement('figcaption')
      caption.textContent = `${icon.name} (${icon.style}, ${icon.size})`
      figure.append(toHeroElement(icon, { ...heroOptionsOf(icon), title: icon.name }), caption)
      return figure
    }),
  )
  $('markup-heroicons').textContent = toHeroSvg(heartMini, heroOptionsOf(heartMini))

  // Phosphor: no size passed while the box is checked (24 on the 256 grid); no stroke width exists; the secondary layer only on duotone.
  const phosphorDefault = $<HTMLInputElement>('design-phosphor').checked
  const phosphorOptions = {
    ...(phosphorDefault ? {} : { size: options.size }),
    color: options.color,
    secondaryColor: $<HTMLInputElement>('secondary-phosphor').value,
    secondaryOpacity: Number($<HTMLInputElement>('opacity-phosphor').value),
  }
  $('opacity-phosphor-out').textContent = String(phosphorOptions.secondaryOpacity)
  $('elements-phosphor').replaceChildren(
    ...phosphorIcons.map((icon) => {
      const figure = document.createElement('figure')
      const caption = document.createElement('figcaption')
      caption.textContent = `${icon.name} (${icon.style})`
      figure.append(toPhosphorElement(icon, { ...phosphorOptions, title: icon.name }), caption)
      return figure
    }),
  )
  $('markup-phosphor').textContent = toPhosphorSvg(heartDuotone, phosphorOptions)

  // Bootstrap: no size passed while the box is checked (16); there is no stroke width and no secondary layer to pass.
  const bootstrapDefault = $<HTMLInputElement>('design-bootstrap').checked
  const bootstrapOptions = { ...(bootstrapDefault ? {} : { size: options.size }), color: options.color }
  $('elements-bootstrap').replaceChildren(
    ...bootstrapIcons.map((icon) => {
      const figure = document.createElement('figure')
      const caption = document.createElement('figcaption')
      caption.textContent = icon.name
      figure.append(toBootstrapElement(icon, { ...bootstrapOptions, title: icon.name }), caption)
      return figure
    }),
  )
  $('markup-bootstrap').textContent = toBootstrapSvg(heartFillBootstrap, bootstrapOptions)

  // Material: no size passed while the box is checked (24 on the 960 grid); there is no stroke width and no secondary layer to pass.
  const materialDefault = $<HTMLInputElement>('design-material').checked
  const materialOptions = { ...(materialDefault ? {} : { size: options.size }), color: options.color }
  $('elements-material').replaceChildren(
    ...materialIcons.map((icon) => {
      const figure = document.createElement('figure')
      const caption = document.createElement('figcaption')
      caption.textContent = `${icon.name} (${icon.style})`
      figure.append(toMaterialElement(icon, { ...materialOptions, title: icon.name }), caption)
      return figure
    }),
  )
  $('markup-material').textContent = toMaterialSvg(favoriteOutlinedFill, materialOptions)

  // Tabler: strokeWidth (default 2) is for outline only; a filled icon has no stroke to tune, so it is not passed.
  const tablerStroke = Number($<HTMLInputElement>('stroke-tabler').value)
  const tablerOptionsOf = (icon: (typeof tablerIcons)[number]) => ({ size: options.size, color: options.color, ...(icon.style === 'outline' ? { strokeWidth: tablerStroke } : {}) })
  $('stroke-tabler-out').textContent = String(tablerStroke)
  $('elements-tabler').replaceChildren(
    ...tablerIcons.map((icon) => {
      const figure = document.createElement('figure')
      const caption = document.createElement('figcaption')
      caption.textContent = `${icon.name} (${icon.style})`
      figure.append(toTablerElement(icon, { ...tablerOptionsOf(icon), title: icon.name }), caption)
      return figure
    }),
  )
  $('markup-tabler').textContent = toTablerSvg(heartFilledTabler, tablerOptionsOf(heartFilledTabler))
}

for (const id of ['size', 'color', 'stroke', 'secondary', 'stroke-lucide', 'stroke-heroicons', 'stroke-tabler', 'design-bootstrap', 'design-material', 'design-heroicons', 'design-phosphor', 'secondary-phosphor', 'opacity-phosphor']) $(id).addEventListener('input', update)
update()
