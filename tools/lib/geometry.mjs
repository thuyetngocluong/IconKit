// Small 2D helpers for reasoning about path outlines at generation time.
// Curves are flattened to polylines; that is accurate enough for the yes/no
// questions asked here (all comparisons carry an explicit tolerance).

const COMMAND = /[MmLlHhVvCcSsQqTtZzAa]/
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y
const CURVE_STEPS = 16

/**
 * Flatten SVG path data into subpaths of [x, y] points.
 * Returns null for anything it does not handle (arcs, malformed data), so
 * callers can fall back instead of guessing.
 * @param {string} d
 * @returns {{ points: number[][], closed: boolean }[] | null}
 */
export function flattenPath(d) {
  const subpaths = []
  let current = null
  let i = 0
  let command = null
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  let lastControl = null // [x, y, 'C' | 'Q']

  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i])) i += 1
  }
  const number = () => {
    skip()
    NUMBER.lastIndex = i
    const m = NUMBER.exec(d)
    if (!m) return null
    i = NUMBER.lastIndex
    return Number(m[0])
  }
  const numbers = (count) => {
    const out = []
    for (let k = 0; k < count; k += 1) {
      const n = number()
      if (n === null) return null
      out.push(n)
    }
    return out
  }
  const lineTo = (nx, ny) => {
    current.points.push([nx, ny])
    x = nx
    y = ny
  }
  const curve = (p0, p1, p2, p3) => {
    for (let s = 1; s <= CURVE_STEPS; s += 1) {
      const t = s / CURVE_STEPS
      const u = 1 - t
      current.points.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ])
    }
    x = p3[0]
    y = p3[1]
  }

  for (;;) {
    skip()
    if (i >= d.length) break
    if (COMMAND.test(d[i])) {
      command = d[i]
      i += 1
    } else if (command === null || command === 'Z' || command === 'z') {
      return null
    } else if (command === 'M') {
      command = 'L' // implicit lineto after a moveto
    } else if (command === 'm') {
      command = 'l'
    }
    const relative = command === command.toLowerCase()
    const ox = relative ? x : 0
    const oy = relative ? y : 0
    switch (command.toUpperCase()) {
      case 'M': {
        const a = numbers(2)
        if (!a) return null
        current = { points: [[ox + a[0], oy + a[1]]], closed: false }
        subpaths.push(current)
        x = startX = ox + a[0]
        y = startY = oy + a[1]
        lastControl = null
        break
      }
      case 'Z':
        if (!current) return null
        current.closed = true
        x = startX
        y = startY
        // A new subpath starts implicitly at the same point if drawing continues.
        current = { points: [[x, y]], closed: false }
        subpaths.push(current)
        lastControl = null
        break
      case 'L': {
        const a = numbers(2)
        if (!a || !current) return null
        lineTo(ox + a[0], oy + a[1])
        lastControl = null
        break
      }
      case 'H': {
        const a = numbers(1)
        if (!a || !current) return null
        lineTo(ox + a[0], y)
        lastControl = null
        break
      }
      case 'V': {
        const a = numbers(1)
        if (!a || !current) return null
        lineTo(x, oy + a[0])
        lastControl = null
        break
      }
      case 'C': {
        const a = numbers(6)
        if (!a || !current) return null
        const c2 = [ox + a[2], oy + a[3]]
        curve([x, y], [ox + a[0], oy + a[1]], c2, [ox + a[4], oy + a[5]])
        lastControl = [...c2, 'C']
        break
      }
      case 'S': {
        const a = numbers(4)
        if (!a || !current) return null
        const c1 = lastControl?.[2] === 'C' ? [2 * x - lastControl[0], 2 * y - lastControl[1]] : [x, y]
        const c2 = [ox + a[0], oy + a[1]]
        curve([x, y], c1, c2, [ox + a[2], oy + a[3]])
        lastControl = [...c2, 'C']
        break
      }
      case 'Q': {
        const a = numbers(4)
        if (!a || !current) return null
        const q = [ox + a[0], oy + a[1]]
        const end = [ox + a[2], oy + a[3]]
        curve([x, y], [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y)], [end[0] + (2 / 3) * (q[0] - end[0]), end[1] + (2 / 3) * (q[1] - end[1])], end)
        lastControl = [...q, 'Q']
        break
      }
      case 'T': {
        const a = numbers(2)
        if (!a || !current) return null
        const q = lastControl?.[2] === 'Q' ? [2 * x - lastControl[0], 2 * y - lastControl[1]] : [x, y]
        const end = [ox + a[0], oy + a[1]]
        curve([x, y], [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y)], [end[0] + (2 / 3) * (q[0] - end[0]), end[1] + (2 / 3) * (q[1] - end[1])], end)
        lastControl = [...q, 'Q']
        break
      }
      default:
        return null // arcs
    }
  }
  return subpaths.filter((s) => s.points.length > 1)
}

/** The single closed outline of a path, or null when it is not exactly one closed subpath. */
function closedOutline(d) {
  const subpaths = flattenPath(d)
  if (!subpaths || subpaths.length !== 1 || !subpaths[0].closed) return null
  return subpaths[0].points
}

function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

function distanceToOutline(p, outline) {
  let best = Infinity
  for (let k = 0; k < outline.length; k += 1) {
    best = Math.min(best, distanceToSegment(p, outline[k], outline[(k + 1) % outline.length]))
  }
  return best
}

function insideOutline(p, outline) {
  let inside = false
  for (let k = 0, j = outline.length - 1; k < outline.length; j = k, k += 1) {
    const a = outline[k]
    const b = outline[j]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}

/** True when both paths are single closed outlines tracing the same curve (any start point or direction). */
export function sameOutline(dA, dB, tolerance = 0.02) {
  const a = closedOutline(dA)
  const b = closedOutline(dB)
  if (!a || !b) return false
  return a.every((p) => distanceToOutline(p, b) <= tolerance) && b.every((p) => distanceToOutline(p, a) <= tolerance)
}

/**
 * True when every point inside the closed outline lies within `halfWidth` of
 * the outline itself, i.e. a stroke of width 2 * halfWidth centred on the
 * outline covers the whole interior. Conservative: sampling error is added to
 * the measured distance, so a borderline shape answers false.
 */
export function strokeCoversInterior(d, halfWidth, grid = 48) {
  const outline = closedOutline(d)
  if (!outline) return false
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [px, py] of outline) {
    minX = Math.min(minX, px)
    minY = Math.min(minY, py)
    maxX = Math.max(maxX, px)
    maxY = Math.max(maxY, py)
  }
  const stepX = (maxX - minX) / grid
  const stepY = (maxY - minY) / grid
  if (!(stepX > 0) || !(stepY > 0)) return false
  const samplingError = Math.hypot(stepX, stepY) / 2
  let insideCount = 0
  for (let gx = 0; gx < grid; gx += 1) {
    for (let gy = 0; gy < grid; gy += 1) {
      const p = [minX + (gx + 0.5) * stepX, minY + (gy + 0.5) * stepY]
      if (!insideOutline(p, outline)) continue
      insideCount += 1
      if (distanceToOutline(p, outline) + samplingError > halfWidth) return false
    }
  }
  return insideCount > 0
}
