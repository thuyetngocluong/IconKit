// Licence and attribution text, built from packs/<id>/pack.json so every
// shipped artifact (npm package, Android archives, the AI skill) says the
// same thing. The artwork licences require this notice to travel with the
// icons; the repository's own LICENSE and NOTICE cover the Swift package.
//
// pack.json "license" expresses the shapes the packs use today:
//   Solar   attribution "required" (credit in the product), CC-BY-4.0 artwork by 480 Design, SVG files from a
//           repackaging under MIT ("packagedBy"), two licence files of the pinned source ("textFiles").
//   Lucide  attribution "none", ISC artwork, the licence text taken verbatim from the pinned source ("textFile"),
//           plus "additional" entries for icons under another licence (the Feather icons are MIT).
// No licence text is typed in this generator: every licence text is read from a file of the pinned source package.
// Everything text-shaped is derived from that block here and nowhere else.

import fs from 'node:fs'
import path from 'node:path'
import { brandGlyphs } from '../emit/skill/brand.mjs'

const LICENSES = {
  'CC-BY-4.0': { name: 'CC BY 4.0', longName: 'Creative Commons Attribution 4.0 International', url: 'https://creativecommons.org/licenses/by/4.0/' },
  MIT: { name: 'MIT', longName: 'MIT License', url: 'https://opensource.org/license/mit' },
  ISC: { name: 'ISC', longName: 'ISC License', url: 'https://opensource.org/license/isc-license-txt' },
  'Apache-2.0': { name: 'Apache 2.0', longName: 'Apache License 2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' },
}

/** Display name, long name and URL for an SPDX id (unknown ids fall back to the id itself). */
export function licenseInfo(spdx) {
  return LICENSES[spdx] ?? { name: spdx, longName: spdx, url: '' }
}

/** The licences of a pack's artwork, from its own pack.json, for running text: "MIT", or "ISC/MIT" when part of the icons is under another licence. */
export function licenseNames(pack) {
  const l = pack.meta.license
  return [...new Set([l.artwork, ...(l.additional ?? []).map((extra) => extra.spdx)])].map((spdx) => licenseInfo(spdx).name).join('/')
}

/**
 * The licence block as machine-readable catalogs (web catalog.json, skill catalogs) carry it:
 * pack.json "license" without the NOTICE-only prose ("changes"), and with "attribution"
 * written out only when it is not the default "required". A catalog without the key therefore
 * means "credit required"; this keeps the Solar catalogs byte-identical to what they were
 * before pack.json could express other shapes.
 */
export function catalogLicense(pack) {
  const { changes, attribution, ...rest } = pack.meta.license
  return attribution === 'required' ? rest : { attribution, ...rest }
}

/** True when a product that ships the pack's icons must credit the authors in the product itself. */
export function attributionRequired(pack) {
  return pack.meta.license.attribution === 'required'
}

/**
 * One line a product can put in its acknowledgements screen. When credit is
 * not required the line is still valid, and says so.
 */
export function attributionLine(pack) {
  const l = pack.meta.license
  if (!attributionRequired(pack)) {
    return `Icons: ${pack.displayName} by ${l.artworkAuthor}, licensed under ${licenseInfo(l.artwork).name} (credit optional).`
  }
  const lic = licenseInfo(l.artwork)
  // CC BY 4.0 section 3(a)(1) asks for a link to the licence where reasonably practicable, so the one line carries it.
  return `Icons: ${pack.displayName} Icon Set by ${l.artworkAuthor}, licensed under ${lic.name}${lic.url ? ` (${lic.url})` : ''}.`
}

/** SPDX expression for a package that ships our MIT code plus the packs' artwork (and any additionally licensed icons). */
export function spdxExpression(packs) {
  const ids = [...new Set(['MIT', ...packs.flatMap((p) => [p.meta.license.artwork, ...(p.meta.license.additional ?? []).map((a) => a.spdx)])])]
  return ids.length === 1 ? ids[0] : `(${ids.join(' AND ')})`
}

/** The licence files pack.json names ("textFile" or "textFiles"), as relative paths in the pinned source package. */
export function licenseFileNames(pack) {
  const l = pack.meta.license
  return l.textFiles ?? [l.textFile]
}

/** One licence file of a pack, read from its pinned source package (never retyped): CRLF to LF, without the blank lines around it. */
function readLicenseFile(pack, file) {
  const full = path.join(pack.sourceDir, file)
  let text
  try {
    text = fs.readFileSync(full, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    throw new Error(`[notice] ${pack.id}: licence file "${file}" is missing from the pinned source (${full})`)
  }
  // Only blank lines at the start and the end are dropped: the first line keeps its own indentation (the Apache-2.0 text centres its title).
  return text.replace(/\r\n/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd()
}

/** Every licence file of a pack as {file, text}, in the order pack.json names them. */
export function licenseTexts(pack) {
  return licenseFileNames(pack).map((file) => ({ file, text: readLicenseFile(pack, file) }))
}

/** The licence text of a pack that names exactly one file ("textFile"). A pack with "textFiles" has several: use licenseTexts. */
export function licenseText(pack) {
  const files = licenseTexts(pack)
  if (files.length !== 1) throw new Error(`[notice] ${pack.id}: names ${files.length} licence files; use licenseTexts`)
  return files[0].text
}

/**
 * What a pack ships of other companies' marks, in words for the NOTICE; null when it ships none.
 * Derived from the pack's own icons with the rule the AI skill uses (emit/skill/brand.mjs: the `brands` category, a `logo`
 * name token, and the brand glyphs the tags or brand-words.json mark), so the NOTICE and the skill cannot disagree.
 * The artwork licences cover the drawings and grant no trademark rights, so a NOTICE that lists such a pack names it in
 * the Trademarks section.
 */
export function brandLogoPhrase(pack) {
  const inCategory = pack.icons.filter((i) => i.categories.includes('brands'))
  const glyphs = [...new Set([...brandGlyphs(pack.icons, pack.id), ...pack.icons.filter((i) => i.name.split('-').includes('logo') && !i.categories.includes('brands')).map((i) => i.name)])].sort()
  const parts = []
  if (inCategory.length) parts.push(`logos in its "brands" category${inCategory.every((i) => i.name.startsWith('brand-')) ? ' (names starting with brand-)' : ''}`)
  if (glyphs.length) parts.push(`${glyphs.length === 1 ? 'one brand glyph' : 'brand and product glyphs'}${inCategory.length ? ' outside it' : ''} (${glyphs.join(', ')})`)
  return parts.length ? parts.join(', and ') : null
}

/**
 * The Trademarks section, in every NOTICE: the general paragraph always (Lucide and Heroicons can ship symbols that are
 * trademarks too, such as the Bluetooth and USB marks), and the per-pack list only when the artifact contains a pack with logos.
 */
function trademarkLines(packs) {
  const withLogos = packs.map((p) => [p, brandLogoPhrase(p)]).filter(([, phrase]) => phrase)
  return [
    'Trademarks',
    '==========',
    '',
    ...(withLogos.length
      ? [
          'Some icons are logos of other companies and products:',
          '',
          ...withLogos.map(([p, phrase]) => `- ${p.displayName}: ${phrase}.`),
          '',
          'Other icons may depict symbols that are trademarks too (for example Bluetooth, USB or cast marks), and the same applies to them.',
        ]
      : ['Some icons may depict symbols that are trademarks (for example Bluetooth, USB or cast marks), and the following applies to them.']),
    '',
    'These logos and symbols are trademarks of their respective owners. They are provided for identification only.',
    'Using one may require the owner\'s permission and must follow the owner\'s brand guidelines.',
    'The licences of the icon sets cover the drawings; they do not grant any trademark rights.',
    '',
  ]
}

const indent = (text, by = '  ') => text.split('\n').map((line) => (line ? by + line : '')).join('\n')

/**
 * Full NOTICE file text for an artifact containing the given packs.
 * @param {import('./pack.mjs').Pack[]} packs
 * @param {{ subject?: 'package' | 'repository' }} [options]  what the NOTICE sits in (the repository root NOTICE says "repository")
 */
export function noticeText(packs, options = {}) {
  const subject = options.subject ?? 'package'
  const lines = [
    'Third-party artwork',
    '===================',
    '',
    `The code in this ${subject} is licensed under the MIT License (see LICENSE).`,
    'The icon artwork is licensed separately, as described below.',
    '',
  ]
  for (const pack of packs) {
    const l = pack.meta.license
    const art = licenseInfo(l.artwork)
    const source = pack.meta.source
    const heading = `${pack.displayName} pack`
    lines.push(heading, '-'.repeat(heading.length), `Generated from ${source.package} ${source.version} (${l.upstream}).`, '')
    lines.push(
      `- ${pack.displayName} is by ${l.artworkAuthor} (${l.artworkUrl})`,
      `  and is licensed under the ${art.longName} (${art.name}): ${art.url}`,
      ...(l.packagedBy
        ? [`- The SVG files come from ${source.package} ${source.version}, a repackaging by ${l.packagedBy.author} (${l.packagedBy.url}),`, `  published under the ${licenseInfo(l.packagedBy.license).longName} (${licenseInfo(l.packagedBy.license).name}).`]
        : []),
      ...(l.additional ?? []).flatMap((extra) => [
        `- ${extra.scope} (${extra.copyright}) are licensed under the ${licenseInfo(extra.spdx).longName} (${licenseInfo(extra.spdx).name}).`,
      ]),
    )
    // Each licence file of the pinned source, verbatim, under a line that names the file.
    for (const { file, text } of licenseTexts(pack)) {
      lines.push('', `The licence text shipped with ${source.package} ${source.version} (${file}), verbatim:`, '', indent(text))
    }
    lines.push('', ...l.changes, '')
    // Search metadata that is not part of the upstream package (Material Symbols: Google's public metadata endpoint).
    if (pack.meta.metadataSource?.url) {
      lines.push(
        'Search metadata:',
        `The categories and tags that make these icons searchable (they are not part of the artwork, and not in the npm package above)`,
        `were read from Google's public fonts metadata endpoint, ${pack.meta.metadataSource.url}`,
        'and are carried in the generated search catalogs as search words. We did not find this tag and category',
        'data in Google\'s Apache-2.0 repository (https://github.com/google/material-design-icons), whose own',
        'update script reads the same endpoint, and we found no licence terms stated for the endpoint\'s data itself.',
        'No licence is claimed for it here: the data remains Google\'s, and it is used only to find icons.',
        ...(subject === 'repository'
          ? [
              `This repository keeps a copy of that response in packs/${pack.id}/metadata.json so that generation is reproducible.`,
              'That file is Google\'s data and is not covered by the repository\'s MIT licence.',
            ]
          : []),
        '',
      )
    }
    if (attributionRequired(pack)) {
      lines.push('If you ship these icons in a product, credit the original authors, for example:', '', `    ${attributionLine(pack)}`, '')
    } else {
      lines.push(
        'No credit is required in an app that uses these icons: the licence does not ask for the authors',
        'to be named in the product. It does ask that its copyright and permission notice (the licence',
        'text above) accompany all copies of the icons, so a product or library that ships them lists',
        `them with its other open-source licence notices, like any other ${licenseNames(pack)} dependency.`,
        '',
        `If you want to credit them anyway, for example:`,
        '',
        `    ${attributionLine(pack)}`,
        '',
      )
    }
  }
  lines.push(...trademarkLines(packs))
  return lines.join('\n')
}
