// Sprite usage: one file per style, referenced by URL. The ?url suffix makes the
// bundler emit the file and hand back its address; sprites are large, so they
// are never inlined as data: URIs (which <use> cannot address by fragment).
import bootstrapSprite from '@iconkit/icons-bootstrap/sprite.svg?url'
import heroMicro from '@iconkit/icons-heroicons/sprite/micro.svg?url'
import heroMini from '@iconkit/icons-heroicons/sprite/mini.svg?url'
import heroOutline from '@iconkit/icons-heroicons/sprite/outline.svg?url'
import heroSolid from '@iconkit/icons-heroicons/sprite/solid.svg?url'
import lucideSprite from '@iconkit/icons-lucide/sprite.svg?url'
import materialOutlined from '@iconkit/icons-material/sprite/outlined.svg?url'
import materialOutlinedFill from '@iconkit/icons-material/sprite/outlined-fill.svg?url'
import materialRounded from '@iconkit/icons-material/sprite/rounded.svg?url'
import materialRoundedFill from '@iconkit/icons-material/sprite/rounded-fill.svg?url'
import materialSharp from '@iconkit/icons-material/sprite/sharp.svg?url'
import materialSharpFill from '@iconkit/icons-material/sprite/sharp-fill.svg?url'
import phosphorBold from '@iconkit/icons-phosphor/sprite/bold.svg?url'
import phosphorDuotone from '@iconkit/icons-phosphor/sprite/duotone.svg?url'
import phosphorFill from '@iconkit/icons-phosphor/sprite/fill.svg?url'
import phosphorLight from '@iconkit/icons-phosphor/sprite/light.svg?url'
import phosphorRegular from '@iconkit/icons-phosphor/sprite/regular.svg?url'
import phosphorThin from '@iconkit/icons-phosphor/sprite/thin.svg?url'
import tablerOutline from '@iconkit/icons-tabler/sprite/outline.svg?url'
import tablerFilled from '@iconkit/icons-tabler/sprite/filled.svg?url'
import boldBoldDuotone from '@iconkit/icons-solar/sprite/bold-duotone.svg?url'
import bold from '@iconkit/icons-solar/sprite/bold.svg?url'
import broken from '@iconkit/icons-solar/sprite/broken.svg?url'
import lineDuotone from '@iconkit/icons-solar/sprite/line-duotone.svg?url'
import linear from '@iconkit/icons-solar/sprite/linear.svg?url'
import outline from '@iconkit/icons-solar/sprite/outline.svg?url'

const sprites: Record<string, string> = {
  bold,
  'bold-duotone': boldBoldDuotone,
  broken,
  'line-duotone': lineDuotone,
  linear,
  outline,
}

// Heroicons: one sprite per style, symbol "heroicons-<name>-<style>". Each style is drawn on its own grid, so the symbol
// carries its viewBox (0 0 24 24, 0 0 20 20, 0 0 16 16) and the <svg> that uses it is given that size.
const heroSprites: Record<string, string> = { outline: heroOutline, solid: heroSolid, mini: heroMini, micro: heroMicro }
const HERO_SIZE: Record<string, number> = { outline: 24, solid: 24, mini: 20, micro: 16 }

// Phosphor: one sprite per weight, symbol "phosphor-<name>-<style>"; every symbol is drawn on a 256 grid (viewBox 0 0 256 256) and the <svg>
// that uses it is 24 wide by default. There is no stroke width; the secondary variables reach the duotone weight only.
const phosphorSprites: Record<string, string> = { thin: phosphorThin, light: phosphorLight, regular: phosphorRegular, bold: phosphorBold, fill: phosphorFill, duotone: phosphorDuotone }

// Tabler: one sprite per style, symbol "tabler-<name>-<style>". `filled` has only 1,056 of the 5,525 icons, so a symbol of an icon without it does not exist there.
const tablerSprites: Record<string, string> = { outline: tablerOutline, filled: tablerFilled }

// Material Symbols: one sprite per style, symbol "material-<name>-<style>"; every symbol is drawn on a 960 grid with the viewBox "0 -960 960 960" and the <svg> that uses it is 24 wide by default.
// A name that starts with a digit keeps it in the symbol id (material-3d-rotation-outlined); there is no stroke width and no secondary layer.
const materialSprites: Record<string, string> = { outlined: materialOutlined, 'outlined-fill': materialOutlinedFill, rounded: materialRounded, 'rounded-fill': materialRoundedFill, sharp: materialSharp, 'sharp-fill': materialSharpFill }

type PackId = 'solar' | 'lucide' | 'heroicons' | 'phosphor' | 'tabler' | 'bootstrap' | 'material'

const SVG_NS = 'http://www.w3.org/2000/svg'
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

// Solar: one sprite per style, symbol "solar-<name>-<style>". Lucide: one sprite, symbol "lucide-<name>".
function href(pack: PackId, style: string, name: string): string {
  if (pack === 'bootstrap') return `${bootstrapSprite}#bootstrap-${name}` // one sprite, symbol "bootstrap-<name>" (a name that starts with a digit keeps it: bootstrap-0-circle)
  if (pack === 'lucide') return `${lucideSprite}#lucide-${name}`
  if (pack === 'material') return `${materialSprites[style]}#material-${name}-${style}`
  if (pack === 'heroicons') return `${heroSprites[style]}#heroicons-${name}-${style}`
  if (pack === 'phosphor') return `${phosphorSprites[style]}#phosphor-${name}-${style}`
  if (pack === 'tabler') return `${tablerSprites[style]}#tabler-${name}-${style}`
  return `${sprites[style]}#solar-${name}-${style}`
}

function sprite(style: string, name: string, size: number, css = '', pack: PackId = 'solar'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('aria-hidden', 'true')
  if (css) svg.setAttribute('style', css)
  const use = document.createElementNS(SVG_NS, 'use')
  use.setAttribute('href', href(pack, style, name))
  svg.append(use)
  return svg
}

function figure(svg: SVGSVGElement, label: string, id?: string) {
  const el = document.createElement('figure')
  const caption = document.createElement('figcaption')
  caption.textContent = label
  if (id) svg.id = id
  el.append(svg, caption)
  return el
}

// Fixed demo: the variables are declared on the outer <svg> only.
$('demo').replaceChildren(
  figure(sprite('linear', 'heart', 64, 'color:#e11d48;--icon-stroke-width:0.75'), 'stroke 0.75', 'stroke-thin'),
  figure(sprite('linear', 'heart', 64, 'color:#e11d48'), 'stroke 1.5 (default)', 'stroke-default'),
  figure(sprite('linear', 'heart', 64, 'color:#e11d48;--icon-stroke-width:3'), 'stroke 3', 'stroke-thick'),
  figure(sprite('line-duotone', 'heart', 64, 'color:#1d4ed8'), 'secondary follows color', 'secondary-default'),
  figure(sprite('line-duotone', 'heart', 64, 'color:#1d4ed8;--icon-secondary-color:#f59e0b;--icon-secondary-opacity:1'), 'secondary #f59e0b', 'secondary-custom'),
  figure(sprite('bold-duotone', 'heart', 64, 'color:#1d4ed8;--icon-secondary-color:#f59e0b;--icon-secondary-opacity:1'), 'bold-duotone', 'secondary-bold'),
  figure(sprite('linear', 'qr-code', 64, 'color:#0f172a'), 'qr-code', 'qr'),
)

// Lucide through the same <use> boundary, with its own default stroke width (2).
$('demo-lucide').replaceChildren(
  figure(sprite('', 'heart', 64, 'color:#e11d48;--icon-stroke-width:1', 'lucide'), 'stroke 1', 'lucide-stroke-thin'),
  figure(sprite('', 'heart', 64, 'color:#e11d48', 'lucide'), 'stroke 2 (default)', 'lucide-stroke-default'),
  figure(sprite('', 'heart', 64, 'color:#e11d48;--icon-stroke-width:3', 'lucide'), 'stroke 3', 'lucide-stroke-thick'),
  figure(sprite('', 'map-pin', 64, 'color:#0f172a', 'lucide'), 'map-pin (filled dot and stroke)', 'lucide-pin'),
  figure(sprite('', 'qr-code', 64, 'color:#0f172a', 'lucide'), 'qr-code', 'lucide-qr'),
)

// Heroicons through the same <use> boundary: every style at its design size (24, 24, 20, 16), and the stroke variable on outline.
$('demo-heroicons').replaceChildren(
  figure(sprite('outline', 'heart', HERO_SIZE.outline, 'color:#e11d48', 'heroicons'), 'outline 24', 'hero-outline'),
  figure(sprite('solid', 'heart', HERO_SIZE.solid, 'color:#e11d48', 'heroicons'), 'solid 24', 'hero-solid'),
  figure(sprite('mini', 'heart', HERO_SIZE.mini, 'color:#e11d48', 'heroicons'), 'mini 20', 'hero-mini'),
  figure(sprite('micro', 'heart', HERO_SIZE.micro, 'color:#e11d48', 'heroicons'), 'micro 16', 'hero-micro'),
  figure(sprite('outline', 'heart', 64, 'color:#e11d48;--icon-stroke-width:0.75', 'heroicons'), 'outline, stroke 0.75 at 64', 'hero-stroke-thin'),
  figure(sprite('outline', 'heart', 64, 'color:#e11d48', 'heroicons'), 'outline, stroke 1.5 (default) at 64', 'hero-stroke-default'),
  figure(sprite('outline', 'heart', 64, 'color:#e11d48;--icon-stroke-width:3', 'heroicons'), 'outline, stroke 3 at 64', 'hero-stroke-thick'),
)

// Phosphor through the same <use> boundary: every weight at 24 (the default), colour, and the secondary variables on duotone.
$('demo-phosphor').replaceChildren(
  figure(sprite('thin', 'heart', 24, 'color:#e11d48', 'phosphor'), 'thin 24', 'phosphor-thin'),
  figure(sprite('regular', 'heart', 24, 'color:#e11d48', 'phosphor'), 'regular 24', 'phosphor-regular'),
  figure(sprite('bold', 'heart', 24, 'color:#e11d48', 'phosphor'), 'bold 24', 'phosphor-bold'),
  figure(sprite('fill', 'heart', 24, 'color:#e11d48', 'phosphor'), 'fill 24', 'phosphor-fill'),
  figure(sprite('duotone', 'heart', 64, 'color:#1d4ed8', 'phosphor'), 'duotone, secondary follows color (0.2) at 64', 'phosphor-duo-default'),
  figure(sprite('duotone', 'heart', 64, 'color:#1d4ed8;--icon-secondary-color:#f59e0b;--icon-secondary-opacity:1', 'phosphor'), 'duotone, secondary #f59e0b at 1', 'phosphor-duo-custom'),
  figure(sprite('duotone', 'cell-signal-none', 64, 'color:#1d4ed8;--icon-secondary-color:#f59e0b;--icon-secondary-opacity:1', 'phosphor'), 'cell-signal-none: no secondary layer', 'phosphor-duo-none'),
)

// Tabler through the same <use> boundary: outline with the stroke variable (default 2), filled without any stroke.
$('demo-tabler').replaceChildren(
  figure(sprite('outline', 'heart', 64, 'color:#e11d48;--icon-stroke-width:1', 'tabler'), 'outline, stroke 1', 'tabler-stroke-thin'),
  figure(sprite('outline', 'heart', 64, 'color:#e11d48', 'tabler'), 'outline, stroke 2 (default)', 'tabler-stroke-default'),
  figure(sprite('outline', 'heart', 64, 'color:#e11d48;--icon-stroke-width:3', 'tabler'), 'outline, stroke 3', 'tabler-stroke-thick'),
  figure(sprite('filled', 'heart', 64, 'color:#e11d48', 'tabler'), 'filled', 'tabler-filled'),
  figure(sprite('outline', 'brand-parsinta', 64, 'color:#0f172a', 'tabler'), 'brand-parsinta: one shape at half opacity', 'tabler-opacity'),
)

// Bootstrap Icons through the same <use> boundary: one sprite, drawn and shown at 16; colour only (no stroke, no secondary layer). heart-fill is the filled twin of heart; 0-circle starts with a digit.
$('demo-bootstrap').replaceChildren(
  figure(sprite('', 'heart', 16, 'color:#e11d48', 'bootstrap'), 'heart 16', 'bootstrap-heart'),
  figure(sprite('', 'heart-fill', 16, 'color:#e11d48', 'bootstrap'), 'heart-fill 16', 'bootstrap-heart-fill'),
  figure(sprite('', '0-circle', 16, 'color:#1d4ed8', 'bootstrap'), '0-circle 16', 'bootstrap-0-circle'),
  figure(sprite('', 'heart-fill', 64, 'color:#e11d48', 'bootstrap'), 'heart-fill at 64', 'bootstrap-heart-fill-64'),
  figure(sprite('', 'github', 64, 'color:#0f172a', 'bootstrap'), 'github at 64', 'bootstrap-github'),
)

// Material Symbols through the same <use> boundary: outlined when idle, outlined-fill when selected (the same icon); 3d-rotation starts with a digit (symbol id material-3d-rotation-outlined).
$('demo-material').replaceChildren(
  figure(sprite('outlined', 'favorite', 24, 'color:#e11d48', 'material'), 'outlined 24', 'material-outlined'),
  figure(sprite('outlined-fill', 'favorite', 24, 'color:#e11d48', 'material'), 'outlined-fill 24', 'material-outlined-fill'),
  figure(sprite('rounded-fill', 'home', 24, 'color:#1d4ed8', 'material'), 'rounded-fill 24', 'material-rounded-fill'),
  figure(sprite('sharp', '3d-rotation', 24, 'color:#1d4ed8', 'material'), '3d-rotation (digit) sharp 24', 'material-3d-rotation'),
  figure(sprite('outlined-fill', 'favorite', 64, 'color:#e11d48', 'material'), 'outlined-fill at 64', 'material-outlined-fill-64'),
)

const NAMES = ['heart', 'home', 'user', 'settings', 'cart-large-2', 'bell', 'camera', 'calendar', 'lock', 'star', 'folder', 'download', 'wallet', 'gallery', 'map-point', 'music-note', 'chat-round', 'shield-check']
const HERO_NAMES = ['heart', 'home', 'user', 'cog-6-tooth', 'shopping-cart', 'bell', 'camera', 'calendar', 'lock-closed', 'star', 'folder', 'arrow-down-tray', 'wallet', 'photo', 'map-pin', 'musical-note', 'chat-bubble-left', 'shield-check']
const LUCIDE_NAMES = ['heart', 'house', 'user', 'settings', 'shopping-cart', 'bell', 'camera', 'calendar', 'lock', 'star', 'folder', 'download', 'wallet', 'image', 'map-pin', 'headphones', 'message-circle', 'shield-check']
const PHOSPHOR_NAMES = ['heart', 'house', 'user', 'gear', 'shopping-cart', 'bell', 'camera', 'calendar', 'lock', 'star', 'folder', 'download', 'wallet', 'image', 'map-pin', 'music-note', 'chat-circle', 'shield-check']
// (names that exist in both styles: a symbol of an icon without a filled form is not in the filled sprite)
const TABLER_NAMES = ['heart', 'home', 'user', 'settings', 'shopping-cart', 'bell', 'camera', 'calendar', 'lock', 'star', 'folder', 'download', 'mail', 'photo', 'map-pin', 'bookmark', 'message-circle', 'shield-check']
const BOOTSTRAP_NAMES = ['heart', 'house', 'person', 'gear', 'cart', 'bell', 'camera', 'calendar', 'lock', 'star', 'folder', 'download', 'wallet', 'image', 'geo-alt', 'music-note', 'chat', 'shield-check', '0-circle', '1-square-fill', '123']
const MATERIAL_NAMES = ['favorite', 'home', 'person', 'settings', 'shopping-cart', 'notifications', 'photo-camera', 'calendar-month', 'lock', 'star', 'folder', 'download', 'wallet', 'image', 'location-on', 'music-note', 'chat', 'verified-user', '3d-rotation', '10k', '123']
const styleSelect = $<HTMLSelectElement>('style')
const packSelect = $<HTMLSelectElement>('pack')
const STYLES: Record<PackId, { ids: string[]; first: string }> = {
  solar: { ids: Object.keys(sprites), first: 'linear' },
  lucide: { ids: [], first: '' },
  heroicons: { ids: Object.keys(heroSprites), first: 'outline' },
  phosphor: { ids: Object.keys(phosphorSprites), first: 'regular' },
  tabler: { ids: Object.keys(tablerSprites), first: 'outline' },
  bootstrap: { ids: [], first: '' },
  material: { ids: Object.keys(materialSprites), first: 'outlined' },
}
/** The style menu lists the styles of the selected pack. */
function fillStyles(pack: PackId) {
  styleSelect.replaceChildren(...STYLES[pack].ids.map((id) => new Option(id, id, false, id === STYLES[pack].first)))
}
fillStyles('solar')

let shownPack: PackId = 'solar'
function renderGrid() {
  const grid = $('grid')
  const pack = packSelect.value as PackId
  if (pack !== shownPack) {
    shownPack = pack
    fillStyles(pack)
  }
  // A single-style pack has no style to choose; only Solar and Phosphor have a secondary layer; Phosphor has no stroke width.
  const single = pack === 'lucide' || pack === 'bootstrap'
  styleSelect.disabled = single
  $('style-label').hidden = single
  $('secondary-label').hidden = pack !== 'solar' && pack !== 'phosphor'
  $('stroke-label').hidden = pack === 'phosphor' || pack === 'bootstrap' || pack === 'material'
  grid.style.color = $<HTMLInputElement>('color').value
  grid.style.setProperty('--icon-stroke-width', $<HTMLInputElement>('stroke').value)
  grid.style.setProperty('--icon-secondary-color', $<HTMLInputElement>('secondary').value)
  if (pack === 'phosphor') grid.style.setProperty('--icon-secondary-opacity', '0.2')
  else grid.style.removeProperty('--icon-secondary-opacity')
  $('stroke-out').textContent = $<HTMLInputElement>('stroke').value
  // Heroicons at the style's design size, Bootstrap Icons at its own 16; the other packs at 40.
  const size = pack === 'heroicons' ? HERO_SIZE[styleSelect.value] : pack === 'bootstrap' ? 16 : pack === 'material' ? 24 : 40
  grid.replaceChildren(...(pack === 'lucide' ? LUCIDE_NAMES : pack === 'heroicons' ? HERO_NAMES : pack === 'phosphor' ? PHOSPHOR_NAMES : pack === 'tabler' ? TABLER_NAMES : pack === 'bootstrap' ? BOOTSTRAP_NAMES : pack === 'material' ? MATERIAL_NAMES : NAMES).map((name) => figure(sprite(styleSelect.value, name, size, '', pack), name)))
}
for (const id of ['pack', 'style', 'color', 'stroke', 'secondary']) $(id).addEventListener('input', renderGrid)
renderGrid()
