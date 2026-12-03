// Models how Xcode derives Swift symbol names from asset catalog names, so the emitter can avoid
// "The "x" image asset name resolves to the symbol "y" which already exists" warnings in consumers' build logs.
//
// Observed rule (actool generating GeneratedAssetSymbols.swift): the asset name is camel-cased, and a trailing
// "Image" is stripped, so "file-image" -> fileImage -> file, which collides with the asset "file".
// An asset that collides keeps its raw value for the API, but is stored in the catalog under a different
// on-disk name; SolarIcon.assetName (generated) maps one to the other.

import { camel } from '../../lib/naming.mjs'

const STRIPPED_SUFFIX = 'Image'

/** The symbol Xcode generates for an image asset with this on-disk name. */
export function assetSymbol(name) {
  const id = camel(name)
  return id.length > STRIPPED_SUFFIX.length && id.endsWith(STRIPPED_SUFFIX) ? id.slice(0, -STRIPPED_SUFFIX.length) : id
}

/**
 * On-disk catalog name for every icon. Identity unless the name's symbol is taken by another asset;
 * then "<name>-icon" (or "<name>-icon-2", ...) is used, whichever generates a symbol nobody else owns.
 * @param {string[]} names canonical kebab-case names
 * @returns {Map<string, string>} name -> on-disk asset name
 */
export function assetNames(names) {
  const taken = new Set(names.map((n) => camel(n))) // symbols of assets that keep their own name
  const bySymbol = new Map()
  for (const n of names) bySymbol.set(assetSymbol(n), [...(bySymbol.get(assetSymbol(n)) ?? []), n])

  const out = new Map(names.map((n) => [n, n]))
  const used = new Set(names)
  for (const [symbol, group] of bySymbol) {
    if (group.length < 2) continue
    // The asset whose own camel name is the symbol keeps it; every other one in the group is renamed.
    for (const n of group.filter((g) => camel(g) !== symbol)) {
      let candidate = `${n}-icon`
      for (let i = 2; used.has(candidate) || taken.has(assetSymbol(candidate)) || assetSymbol(candidate) !== camel(candidate); i++) {
        candidate = `${n}-icon-${i}`
      }
      used.add(candidate)
      taken.add(assetSymbol(candidate))
      out.set(n, candidate)
    }
  }
  return out
}
