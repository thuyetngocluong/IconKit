// Draws the icon preview shown at the top of README.md: one row per pack, the same ten
// concepts in each, in a light and a dark variant (docs/preview-light.svg, docs/preview-dark.svg).
//
//   node tools/readme-preview.mjs
//
// The icons are taken from the same IR the platform emitters use, so the picture shows what the
// library ships. It is a hand-run script, not part of `gen`: run it again when a pack, a count or a
// style changes, and commit the two files. It fails if a named icon or style does not exist.

import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadConfig, loadPack } from './lib/pack.mjs'
import { irToSvg } from './lib/svg.mjs'

// The style a row shows, and the icon each pack has for: home, search, heart, user, settings,
// bell, cart, calendar, camera, star (the top answer of `icons.mjs search <word> --pack <id>`).
const ROWS = {
  solar: { style: 'bold-duotone', names: ['home', 'magnifier', 'heart', 'user', 'settings', 'bell', 'cart', 'calendar', 'camera', 'star'] },
  lucide: { style: 'regular', names: ['house', 'search', 'heart', 'user', 'settings', 'bell', 'shopping-cart', 'calendar', 'camera', 'star'] },
  heroicons: { style: 'solid', names: ['home', 'magnifying-glass', 'heart', 'user', 'cog-6-tooth', 'bell', 'shopping-cart', 'calendar', 'camera', 'star'] },
  phosphor: { style: 'duotone', names: ['house', 'magnifying-glass', 'heart', 'user', 'gear', 'bell', 'shopping-cart', 'calendar', 'camera', 'star'] },
  tabler: { style: 'outline', names: ['home', 'search', 'heart', 'user', 'settings', 'bell', 'shopping-cart', 'calendar', 'camera', 'star'] },
  bootstrap: { style: 'regular', names: ['house', 'search', 'heart', 'person', 'gear', 'bell', 'cart', 'calendar', 'camera', 'star'] },
  material: { style: 'rounded', names: ['home', 'search', 'favorite', 'person', 'settings', 'notifications', 'shopping-cart', 'calendar-month', 'photo-camera', 'star'] },
}

// One accent per pack (the icon tint); text and surfaces per theme. The accents were chosen to read on both backgrounds.
const ACCENT = { solar: '#f59e0b', lucide: '#f56565', heroicons: '#8b5cf6', phosphor: '#22a06b', tabler: '#3b82f6', bootstrap: '#e0457b', material: '#e8710a' }
const THEMES = {
  light: { card: '#f6f8fa', border: '#d0d7de', title: '#1f2328', muted: '#59636e' },
  dark: { card: '#161b22', border: '#30363d', title: '#f0f6fc', muted: '#9198a1' },
}

const WIDTH = 880
const ROW = 64
const GAP = 8
const PAD = 1
const LABEL = 236 // width of the text column
const ICON = 30
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif"

const fmt = (n) => n.toLocaleString('en-US')
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function rowMarkup(pack, row, index, theme) {
  const y = PAD + index * (ROW + GAP)
  const styleCount = pack.styles.length
  const subtitle = `${fmt(pack.names.length)} icons · ${styleCount === 1 ? '1 style' : `${styleCount} styles`}`
  const step = (WIDTH - PAD - LABEL - 20) / row.names.length
  const icons = row.names.map((name, i) => {
    if (!pack.has(name, row.style)) throw new Error(`[readme-preview] ${pack.id}: no icon "${name}" in style "${row.style}"`)
    const x = LABEL + i * step + (step - ICON) / 2
    return irToSvg(pack.ir(name, row.style), {
      defaultStrokeWidth: pack.meta.defaultStrokeWidth,
      secondaryOpacity: pack.meta.secondaryOpacity,
      color: ACCENT[pack.id],
      idPrefix: `${pack.id}-${name}-`,
      width: ICON,
      height: ICON,
      rootAttrs: { x: x.toFixed(1), y: String(y + (ROW - ICON) / 2) },
    })
  })
  return [
    `<rect x="${PAD}" y="${y}" width="${WIDTH - 2 * PAD}" height="${ROW}" rx="12" fill="${theme.card}" stroke="${theme.border}"/>`,
    `<rect x="${PAD + 16}" y="${y + 20}" width="4" height="${ROW - 40}" rx="2" fill="${ACCENT[pack.id]}"/>`,
    `<text x="${PAD + 32}" y="${y + 28}" font-size="15" font-weight="600" fill="${theme.title}">${esc(pack.displayName)}</text>`,
    `<text x="${PAD + 32}" y="${y + 47}" font-size="12" fill="${theme.muted}">${esc(subtitle)}</text>`,
    ...icons,
  ].join('\n')
}

async function main() {
  const config = loadConfig()
  const packs = []
  for (const id of config.packs) {
    if (!ROWS[id]) throw new Error(`[readme-preview] no preview row for pack "${id}": add it to ROWS`)
    packs.push(await loadPack(id))
  }
  const height = PAD * 2 + packs.length * ROW + (packs.length - 1) * GAP
  const total = packs.reduce((n, p) => n + p.names.length, 0)
  const outDir = path.join(ROOT, 'docs')
  fs.mkdirSync(outDir, { recursive: true })
  for (const [themeName, theme] of Object.entries(THEMES)) {
    const body = packs.map((pack, i) => rowMarkup(pack, ROWS[pack.id], i, theme)).join('\n')
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="${FONT}" role="img" ` +
      `aria-label="${esc(`Ten sample icons from each of the ${packs.length} icon sets in IconKit (${fmt(total)} icons in total)`)}">\n${body}\n</svg>\n`
    const file = path.join(outDir, `preview-${themeName}.svg`)
    fs.writeFileSync(file, svg)
    console.log(`[readme-preview] ${path.relative(ROOT, file)}: ${packs.length} rows, ${(svg.length / 1024).toFixed(1)} KB`)
  }
}

main().catch((error) => {
  console.error(error.stack ?? String(error))
  process.exit(1)
})
