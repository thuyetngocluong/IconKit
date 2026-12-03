// Path-data minifier for the web target.
//
// Solar paths use only absolute M, L, H, V, C and Z with 4-7 decimals. This
// rewrites them with relative commands, H/V and smooth-curve (S) shorthands, implicit command
// repetition, no leading zeros and no redundant separators.
//
// Lossless by construction: every path is rounded to the number of decimals
// it already has (its longest number), and deltas are computed from the
// position the decoder holds to the exact target, so the decoder lands on the
// source coordinate after every segment. No coordinate changes. A lossy
// precision (3 decimals) saves roughly twice as much but perturbs
// anti-aliasing in the rasteriser (up to 5 coverage steps on a few stroke
// icons), which is why it is not used. See the size section of the package README.

/**
 * Tokenise "M12 22C17.5 22" into [{cmd, args}] groups with explicit repetition expanded.
 * Anything that is not a supported command, a number or a separator (whitespace, comma) throws, as does a Z with
 * arguments: nothing is ever dropped silently. A leading "+" on a number is valid SVG and is accepted.
 */
function parse(d) {
  const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, Z: 0 }
  const out = []
  const re = /([a-zA-Z])|([+-]?(?:\d+\.?\d*|\.\d+))|[\t\n\r ,]+|([\s\S])/gy
  let cmd = null
  let args = []
  const flush = () => {
    if (cmd === null) return
    const n = ARGS[cmd]
    if (n === 0) {
      if (args.length) throw new Error(`[path] Z takes no arguments, found ${args.length} in "${d}"`)
      out.push({ cmd, args: [] })
    } else {
      if (args.length === 0 || args.length % n !== 0) throw new Error(`[path] bad argument count for ${cmd} in "${d}"`)
      for (let i = 0; i < args.length; i += n) {
        // Repeated pairs after M are implicit L.
        out.push({ cmd: i > 0 && cmd === 'M' ? 'L' : cmd, args: args.slice(i, i + n) })
      }
    }
    args = []
  }
  for (let m = re.exec(d); m; m = re.exec(d)) {
    if (m[3] !== undefined) throw new Error(`[path] unexpected character ${JSON.stringify(m[3])} at ${m.index} in "${d}"`)
    if (m[1] !== undefined) {
      flush()
      if (!(m[1] in ARGS)) throw new Error(`[path] unsupported command "${m[1]}" in "${d}"`)
      cmd = m[1]
    } else if (m[2] !== undefined) {
      if (cmd === null) throw new Error(`[path] number before command in "${d}"`)
      args.push(Number(m[2]))
    }
  }
  flush()
  return out
}

/** Rounding and number formatting for paths with at most `decimals` decimals. */
function codec(decimals) {
  const round = (n) => {
    const r = Number(n.toFixed(decimals))
    return r === 0 ? 0 : r // normalise -0
  }
  /** Shortest decimal text: ".5", "-.25", "12". */
  const fmt = (n) => {
    let s = String(n)
    if (s.includes('e')) s = n.toFixed(decimals).replace(/0+$/, '').replace(/\.$/, '') // 1e-7 style
    if (s.startsWith('0.')) s = s.slice(1)
    else if (s.startsWith('-0.')) s = '-' + s.slice(2)
    return s
  }
  /**
   * Number list text. `prev` is the last token already emitted, so a separator
   * is added only where the parser needs one.
   */
  const join = (nums, prev = '') => {
    let out = ''
    for (const n of nums) {
      const t = fmt(n)
      if (prev === '') out += t
      else if (t.startsWith('-')) out += t
      else if (t.startsWith('.') && prev.includes('.')) out += t
      else out += ' ' + t
      prev = t
    }
    return out
  }
  return { round, fmt, join }
}

/** Longest decimal part among the numbers in a path string. */
const decimalsOf = (d) => {
  let max = 0
  for (const m of d.matchAll(/\.(\d+)/g)) if (m[1].length > max) max = m[1].length
  return max
}

/**
 * @param {string} d absolute path data (M L H V C Z)
 * @returns {string}
 */
export function minifyPath(d) {
  if (/\d[eE][-+]?\d/.test(d)) throw new Error(`[path] exponent notation is not supported: "${d}"`)
  const segs = parse(d)
  const { round, fmt, join } = codec(decimalsOf(d))
  let x = 0 // position the decoder holds
  let y = 0
  let sx = 0 // subpath start as the decoder holds it
  let sy = 0
  let esx = 0 // subpath start in exact source coordinates
  let esy = 0
  let ex = 0 // exact source position
  let ey = 0
  let out = ''
  let pcx = null // second control point of the previous curve as the decoder holds it (null: previous segment is no curve)
  let pcy = null
  let last = '' // last emitted command letter
  let prevTok = '' // last emitted number token ('' right after a command letter)

  /** Text for `letter` + numbers, omitting the letter when it repeats (never for m/M: that would turn into l/L). */
  const text = (letter, nums) => {
    // A letter can be omitted when it repeats, except m/M (the repeat would mean l/L) and z (takes no numbers).
    const repeat = letter === last && !'mMzZ'.includes(letter)
    return repeat ? join(nums, prevTok) : letter + join(nums)
  }
  const commit = (letter, nums) => {
    out += text(letter, nums)
    last = letter
    prevTok = nums.length ? fmt(nums[nums.length - 1]) : ''
  }

  for (const { cmd, args } of segs) {
    if (cmd === 'Z') {
      commit('z', [])
      x = sx
      y = sy
      ex = esx
      ey = esy
      pcx = null
      continue
    }
    const prevCx = pcx
    const prevCy = pcy
    pcx = null
    let tx = ex
    let ty = ey
    if (cmd === 'H') tx = args[0]
    else if (cmd === 'V') ty = args[0]
    else {
      tx = args[args.length - 2]
      ty = args[args.length - 1]
    }
    ex = tx
    ey = ty
    const rx = round(tx)
    const ry = round(ty)
    // Deltas run from the decoder's position to the ROUNDED target, so the
    // decoder lands exactly on round(source) after every segment: identical
    // source coordinates stay identical (no hairline seams between touching
    // subpaths) and nothing drifts.
    const dx = round(rx - x)
    const dy = round(ry - y)

    // Chooses the shorter of the absolute and relative spelling.
    const pick = (absLetter, absNums, relLetter, relNums) => {
      const a = text(absLetter, absNums)
      const r = text(relLetter, relNums)
      if (a.length < r.length) {
        commit(absLetter, absNums)
        return true
      }
      commit(relLetter, relNums)
      return false
    }

    if (cmd === 'M') {
      if (out === '') {
        commit('M', [rx, ry])
        x = rx
        y = ry
      } else if (pick('M', [rx, ry], 'm', [dx, dy])) {
        x = rx
        y = ry
      } else {
        x = round(x + dx)
        y = round(y + dy)
      }
      sx = x
      sy = y
      esx = tx
      esy = ty
    } else if (cmd === 'C') {
      const abs = args.map(round)
      const rel = [
        round(abs[0] - x), round(abs[1] - y),
        round(abs[2] - x), round(abs[3] - y),
        round(abs[4] - x), round(abs[5] - y),
      ]
      // Smooth shorthand: the first control point mirrors the previous curve's second one about the
      // current point (or sits on the current point when the previous segment is no curve).
      const smoothX = round(prevCx === null ? x : 2 * x - prevCx)
      const smoothY = round(prevCx === null ? y : 2 * y - prevCy)
      const smooth = abs[0] === smoothX && abs[1] === smoothY
      const cands = [
        ['C', abs, true],
        ['c', rel, false],
      ]
      if (smooth) {
        cands.push(['S', abs.slice(2), true])
        cands.push(['s', rel.slice(2), false])
      }
      let best = cands[0]
      let bestText = text(best[0], best[1])
      for (const cand of cands.slice(1)) {
        const t = text(cand[0], cand[1])
        if (t.length < bestText.length) {
          best = cand
          bestText = t
        }
      }
      commit(best[0], best[1])
      if (best[2]) {
        x = abs[4]
        y = abs[5]
      } else {
        x = round(x + rel[4])
        y = round(y + rel[5])
      }
      pcx = abs[2]
      pcy = abs[3]
    } else if (cmd === 'H' || (cmd === 'L' && dy === 0)) {
      if (pick('H', [rx], 'h', [dx])) x = rx
      else x = round(x + dx)
    } else if (cmd === 'V' || (cmd === 'L' && dx === 0)) {
      if (pick('V', [ry], 'v', [dy])) y = ry
      else y = round(y + dy)
    } else if (pick('L', [rx, ry], 'l', [dx, dy])) {
      x = rx
      y = ry
    } else {
      x = round(x + dx)
      y = round(y + dy)
    }
  }
  return out
}

/** The only commands minifyPath understands: absolute M L H V C Z. */
const MINIFIABLE = /^[MLHVCZ\d\s.,+-]*$/

/** True when every path of the given list sticks to the subset minifyPath understands (Solar). */
export const canMinify = (paths) => paths.every((d) => MINIFIABLE.test(d))

/**
 * Syntax check for path data that is kept verbatim (a pack whose paths already use relative commands and arcs, such as
 * Lucide's): only SVG path commands, numbers and separators, every command with a whole number of argument groups.
 * Nothing is rewritten; anything else throws instead of being passed on.
 * @param {string} d
 * @returns {string} d, unchanged
 */
export function validatePath(d) {
  const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
  const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y
  const SEP = /[\t\n\r ,]*/y
  const fail = (msg) => {
    throw new Error(`[path] ${msg} in "${d}"`)
  }
  if (typeof d !== 'string' || !/^\s*[Mm]/.test(d)) fail('path data must start with a moveto')
  let i = 0
  const skip = () => {
    SEP.lastIndex = i
    SEP.exec(d)
    i = SEP.lastIndex
  }
  while (i < d.length) {
    skip()
    if (i >= d.length) break
    const cmd = d[i]
    const n = ARGS[cmd.toUpperCase()]
    if (n === undefined) fail(`unsupported or unexpected character ${JSON.stringify(cmd)} at ${i}`)
    i += 1
    if (n === 0) continue
    let groups = 0
    for (;;) {
      skip()
      if (i >= d.length || /[a-zA-Z]/.test(d[i])) break
      for (let k = 0; k < n; k += 1) {
        skip()
        // The two flags of an arc are single digits and may be glued to what follows ("a2 2 0 00-2-2").
        if (cmd.toUpperCase() === 'A' && (k === 3 || k === 4)) {
          if (d[i] !== '0' && d[i] !== '1') fail(`bad arc flag at ${i}`)
          i += 1
        } else {
          NUMBER.lastIndex = i
          if (!NUMBER.exec(d)) fail(`expected a number at ${i} for ${cmd}`)
          i = NUMBER.lastIndex
        }
      }
      groups += 1
    }
    if (groups === 0) fail(`${cmd} has no arguments`)
  }
  return d
}
