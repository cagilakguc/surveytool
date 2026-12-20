/** Turns coded survey points, in any order, into strings, outlines, circles and rectangles. */
export type LinePoint = { id: string; easting: number; northing: number; elevation: number | null; code: string }
export type LineShape = "auto" | "open" | "closed" | "circle" | "rectangle" | "points"
export type LineRule = { shape: LineShape; /** Largest distance between neighbouring shots, in metres. */ gap: number; order: "shortest" | "surveyed"; /** How numbered strings of one feature, such as DUCT2 and DUCT3, link up. */ pieces?: LinePieces }
/** join: one run picked up in parts. outline: edges that meet around one area. */
export type LinePieces = "join" | "outline" | "separate"
export type LineRules = Record<string, LineRule>
export type Vertex = { easting: number; northing: number; elevation: number | null }
export type LineString = { kind: "line"; base: string; key: string; points: number[]; closed: boolean }
export type LineCircle = { kind: "circle"; base: string; key: string; points: number[]; centre: Vertex; radius: number; rms: number }
export type LineRectangle = { kind: "rectangle"; base: string; key: string; points: number[]; corners: Vertex[] }
export type LineFeature = LineString | LineCircle | LineRectangle
export type LineIssue = { key: string; pointIds: string[]; message: string }
export type LineEdit = { type: "cut" | "join"; key: string; a: number; b: number }
/** Field codes that start, end or close a line. `other` holds ones this tool only ignores. */
export type ControlCodes = { start: string[]; end: string[]; close: string[]; other: string[] }
export type LineCodeOptions = { multiple?: boolean; known?: ReadonlySet<string>; control?: ControlCodes }
export type LineCode = { base: string; strings: string[]; count: number }

export const defaultLineGap = 25
export const defaultLidSize = 1.5
const exactLimit = 10
const orderLimit = 1500

/** RKL, RKL1 and RKL 2 share the base code RKL; the number separates the strings. */
export function splitLineCode(code: string, known?: ReadonlySet<string>) {
  const key = code.trim().toUpperCase().replace(/\s+/g, " ")
  // A code listed with its number, such as KB1, is a feature of its own.
  if (known?.has(key)) return { key, base: key }
  const match = key.match(/^(.*?[^\d\s._-])[\s._-]*\d+$/)
  return { key, base: match ? match[1] : key }
}

export function pointLineCodes(code: string, { multiple, known, control }: LineCodeOptions = {}) {
  type Mark = keyof ControlCodes
  const found: { text: string; marks: Mark[] }[] = [], early: Mark[] = []
  for (const token of code.trim().split(/\s+/)) {
    const word = token.toUpperCase()
    const mark = control && !known?.has(word) ? (Object.keys(control) as Mark[]).find((kind) => control[kind].includes(word)) : undefined
    const last = found[found.length - 1]
    if (mark) (last?.marks ?? early).push(mark)
    else if (last && !multiple) last.text += ` ${token}`
    else found.push({ text: token, marks: found.length ? [] : early })
  }
  const seen = new Set<string>()
  return found.map(({ text, marks }) => ({ ...splitLineCode(text, known), marks })).filter(({ key }) => key && !seen.has(key) && Boolean(seen.add(key)))
}

export function defaultLineRule(base: string): LineRule {
  if (/MH|MANHOLE|LID/.test(base)) return { shape: "circle", gap: defaultLidSize, order: "shortest" }
  if (/^(GL|NS|SPOT|SPT|LVL|LEVEL|CTRL|CONTROL|CP|BM|STN|PEG|TREE)$/.test(base)) return { shape: "points", gap: defaultLineGap, order: "shortest" }
  return { shape: "auto", gap: defaultLineGap, order: "shortest" }
}

/** Used when the code list does not say. */
export function defaultPieces(text: string): LinePieces {
  if (/PIPE|CONDUIT|CABLE|DUCT|WATER MAIN|^U\w+CON$/.test(text)) return "join"
  return /FOOTPATH|DRIVEWAY|\bPATH\b|^R?E?FP$/.test(text) ? "outline" : "separate"
}

export function listLineCodes(points: LinePoint[], options: LineCodeOptions = {}): LineCode[] {
  const found = new Map<string, { strings: Set<string>; count: number }>()
  for (const point of points) for (const { base, key } of pointLineCodes(point.code, options)) {
    const entry = found.get(base) ?? { strings: new Set<string>(), count: 0 }
    entry.strings.add(key); entry.count++; found.set(base, entry)
  }
  return [...found].map(([base, { strings, count }]) => ({ base, strings: [...strings].sort(), count })).sort((a, b) => a.base.localeCompare(b.base))
}

type XY = { x: number; y: number }
const distance = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y)

/** Groups points that are linked by steps no longer than the gap. */
function cluster(xy: XY[], gap: number) {
  const group = new Int32Array(xy.length).fill(-1), groups: number[][] = []
  for (let seed = 0; seed < xy.length; seed++) {
    if (group[seed] >= 0) continue
    const members = [seed]
    group[seed] = groups.length
    for (let head = 0; head < members.length; head++) for (let i = 0; i < xy.length; i++) {
      if (group[i] < 0 && distance(xy[members[head]], xy[i]) <= gap) { group[i] = groups.length; members.push(i) }
    }
    groups.push(members.sort((a, b) => a - b))
  }
  return groups
}

/** Exact shortest tour through every node, starting at the last one. */
function exactTour(n: number, d: (a: number, b: number) => number) {
  const m = n - 1, full = 1 << m
  const cost = new Float64Array(full * m).fill(Infinity), from = new Int8Array(full * m).fill(-1)
  for (let i = 0; i < m; i++) cost[(1 << i) * m + i] = d(m, i)
  for (let set = 1; set < full; set++) for (let last = 0; last < m; last++) {
    const here = cost[set * m + last]
    if (here === Infinity) continue
    for (let next = 0; next < m; next++) {
      if (set & (1 << next)) continue
      const slot = (set | (1 << next)) * m + next, value = here + d(last, next)
      if (value < cost[slot]) { cost[slot] = value; from[slot] = last }
    }
  }
  let best = 0, set = full - 1
  for (let i = 1; i < m; i++) if (cost[set * m + i] + d(i, m) < cost[set * m + best] + d(best, m)) best = i
  const tour = [m]
  for (let at = best; at >= 0;) { tour.push(at); const previous = from[set * m + at]; set ^= 1 << at; at = previous }
  return tour
}

function improve(tour: number[], d: (a: number, b: number) => number, budget: { left: number }) {
  const n = tour.length
  for (let changed = true; changed && budget.left > 0;) {
    changed = false
    for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      budget.left--
      const a = tour[i], b = tour[i + 1], c = tour[j], e = tour[(j + 1) % n]
      if (d(a, c) + d(b, e) < d(a, b) + d(c, e) - 1e-9) {
        for (let l = i + 1, r = j; l < r; l++, r--) { const t = tour[l]; tour[l] = tour[r]; tour[r] = t }
        changed = true
      }
    }
    // Move runs of one to three shots to a better place.
    for (let size = 1; size <= 3 && size < n - 2; size++) for (let i = 0; i < n; i++) {
      const at = (k: number) => tour[(i + k) % n]
      const before = tour[(i - 1 + n) % n], first = at(0), last = at(size - 1), after = at(size)
      const gain = d(before, first) + d(last, after) - d(before, after)
      if (gain <= 1e-9) continue
      let best = 1e-9, place = -1, flip = false
      for (let k = size; k < n - 1; k++) {
        budget.left--
        const p = at(k), q = at(k + 1), base = gain + d(p, q)
        const straight = base - d(p, first) - d(last, q), turned = base - d(p, last) - d(first, q)
        if (straight > best) { best = straight; place = k; flip = false }
        if (turned > best) { best = turned; place = k; flip = true }
      }
      if (place < 0) continue
      const ring = Array.from({ length: n }, (_, k) => at(k)), run = ring.slice(0, size)
      if (flip) run.reverse()
      const next = [...ring.slice(size, place + 1), ...run, ...ring.slice(place + 1)]
      for (let k = 0; k < n; k++) tour[k] = next[k]
      changed = true
    }
  }
}

/** Shortest open path, or shortest closed loop, through all points. */
export function shortestOrder(xy: XY[], closed: boolean, step = (a: number, b: number) => distance(xy[a], xy[b])): number[] {
  const count = xy.length
  if (count < 3) return xy.map((_, i) => i)
  // An open path is a loop through one extra node that costs nothing to reach.
  const n = closed ? count : count + 1
  const d = (a: number, b: number) => a >= count || b >= count ? 0 : step(a, b)
  const length = (tour: number[]) => tour.reduce((sum, at, i) => sum + d(at, tour[(i + 1) % n]), 0)
  let best: number[] = []
  if (n <= exactLimit) best = exactTour(n, d)
  else {
    const budget = { left: 4e7 }
    let shortest = Infinity
    const keep = (tour: number[]) => { const value = length(tour); if (value < shortest - 1e-9) { shortest = value; best = tour.slice(); return true } return false }
    // Start from the extreme points: a string usually ends at one of them.
    const starts = new Set([0])
    for (const score of [(p: XY) => p.x, (p: XY) => -p.x, (p: XY) => p.y, (p: XY) => -p.y, (p: XY) => p.x + p.y, (p: XY) => p.x - p.y]) {
      let top = 0
      xy.forEach((p, i) => { if (score(p) > score(xy[top])) top = i })
      starts.add(top)
    }
    for (const start of [...starts].slice(0, count > 400 ? 2 : 7)) {
      const used = new Uint8Array(n), tour = [start]
      used[start] = 1
      while (tour.length < count) {
        const at = tour[tour.length - 1]
        let next = -1, near = Infinity
        for (let i = 0; i < count; i++) if (!used[i]) { const value = d(at, i); if (value < near) { near = value; next = i } }
        used[next] = 1; tour.push(next)
      }
      if (!closed) tour.push(count)
      improve(tour, d, budget); keep(tour)
      if (budget.left <= 0) break
    }
    // Shake the best answer a few times to get out of local traps. Seeded, so results repeat.
    let seed = 7
    const random = (limit: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * limit) }
    for (let kick = 0; kick < (count <= 300 ? 40 : 0) && budget.left > 0; kick++) {
      const cuts = [1 + random(n - 1), 1 + random(n - 1), 1 + random(n - 1)].sort((a, b) => a - b)
      const tour = [...best.slice(0, cuts[0]), ...best.slice(cuts[1], cuts[2]), ...best.slice(cuts[0], cuts[1]), ...best.slice(cuts[2])]
      improve(tour, d, budget); keep(tour)
    }
  }
  if (closed) { const at = best.indexOf(0); return [...best.slice(at), ...best.slice(0, at)] }
  const at = best.indexOf(count), path = [...best.slice(at + 1), ...best.slice(0, at)]
  return path[0] > path[path.length - 1] ? path.reverse() : path
}

function turning(path: XY[], closed: boolean) {
  let total = 0
  for (let i = closed ? 0 : 1; i < path.length - (closed ? 0 : 1); i++) {
    const a = path[(i - 1 + path.length) % path.length], b = path[i], c = path[(i + 1) % path.length]
    const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y
    total += Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy))
  }
  return total
}

/**
 * Best outline through the shots. On a narrow curved path the plain shortest loop can zigzag between
 * the edges, so a second loop is found where crossing the local run of the shots costs extra.
 */
export function outlineOrder(xy: XY[]): number[] {
  const plain = shortestOrder(xy, true)
  if (xy.length < 5) return plain
  const runs = xy.map((p) => {
    const near = xy.map((q) => ({ q, far: distance(p, q) })).sort((a, b) => a.far - b.far).slice(0, 7)
    const mx = near.reduce((s, { q }) => s + q.x, 0) / near.length, my = near.reduce((s, { q }) => s + q.y, 0) / near.length
    let xx = 0, yy = 0, cross = 0
    for (const { q } of near) { xx += (q.x - mx) ** 2; yy += (q.y - my) ** 2; cross += (q.x - mx) * (q.y - my) }
    const spread = Math.hypot(xx - yy, 2 * cross), angle = Math.atan2(2 * cross, xx - yy) / 2
    return { nx: -Math.sin(angle), ny: Math.cos(angle), weight: 8 * spread / (xx + yy || 1) }
  })
  const along = shortestOrder(xy, true, (a, b) => {
    const dx = xy[b].x - xy[a].x, dy = xy[b].y - xy[a].y
    const across = [runs[a], runs[b]].reduce((s, run) => s + run.weight * (dx * run.nx + dy * run.ny) ** 2 / 2, 0)
    return Math.sqrt(dx * dx + dy * dy + across)
  })
  const ring = (order: number[]) => order.map((i) => xy[i])
  const size = (order: number[]) => ring(order).reduce((s, p, i, all) => s + distance(p, all[(i + 1) % all.length]), 0)
  return size(along) <= size(plain) * 1.1 && turning(ring(along), true) < turning(ring(plain), true) - 1e-6 ? along : plain
}

/**
 * Surface levels cover an area: many shots have neighbours all the way round them. Along a line, or
 * around an outline, one side of every shot is empty.
 */
export function looksLikeLevels(xy: XY[]) {
  if (xy.length < 9) return false
  let surrounded = 0
  for (const p of xy) {
    const near = xy.map((q) => ({ q, far: distance(p, q) })).filter(({ far }) => far > 1e-6).sort((a, b) => a.far - b.far).slice(0, 12)
    const angles = near.map(({ q }) => Math.atan2(q.y - p.y, q.x - p.x)).sort((a, b) => a - b)
    const widest = Math.max(...angles.map((a, i) => i ? a - angles[i - 1] : a - angles[angles.length - 1] + 2 * Math.PI))
    if (widest < 2.45) surrounded++
  }
  if (surrounded < xy.length * (xy.length < 20 ? 0.5 : 0.25)) return false
  // The inner corners of a stepped building also look surrounded, but its outline fills most of the
  // area it covers. A loop forced through a grid of levels has to weave, so it encloses much less.
  const size = (ring: XY[]) => Math.abs(ring.reduce((s, a, i) => { const b = ring[(i + 1) % ring.length]; return s + (a.x - ring[0].x) * (b.y - ring[0].y) - (b.x - ring[0].x) * (a.y - ring[0].y) }, 0)) / 2
  return size(outlineOrder(xy).map((i) => xy[i])) < size(convexHull(xy)) * 0.8
}

/** Decides between a running line and an outline from the shape of the shots. */
export function looksClosed(xy: XY[], open: number[], loop: number[]) {
  if (xy.length < 4) return false
  const path = open.map((i) => xy[i]), ring = loop.map((i) => xy[i])
  // Two edges of a path under one code make an open line zigzag; the outline does not.
  if (turning(path, false) > turning(ring, true) * 1.25) return true
  // On narrow paths the zigzag is shallow: look for shots that step side to side by a real width.
  if (path.length >= 6) {
    let previous = 0, swaps = 0, sideways = 0
    for (let i = 1; i < path.length - 1; i++) {
      const a = path[i - 1], b = path[i], c = path[i + 1]
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
      if (previous * cross < 0) swaps++
      previous = cross; sideways += Math.abs(cross) / (distance(a, c) || 1e-12)
    }
    const saved = turning(path, false) - (turning(ring, true) - 2 * Math.PI)
    if (swaps >= (path.length - 3) * 0.75 && sideways / (path.length - 2) > 0.3 && saved > 1) return true
  }
  let longest = 0, perimeter = 0, area = 0
  for (let i = 1; i < path.length; i++) longest = Math.max(longest, distance(path[i - 1], path[i]))
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; perimeter += distance(p, q); area += (p.x - ring[0].x) * (q.y - ring[0].y) - (q.x - ring[0].x) * (p.y - ring[0].y) })
  return distance(path[0], path[path.length - 1]) <= longest * 1.5 && 2 * Math.PI * Math.abs(area) / perimeter ** 2 > 0.05
}

/** Least-squares circle through three or more points. */
export function fitCircle(xy: XY[]) {
  const n = xy.length, mx = xy.reduce((s, p) => s + p.x, 0) / n, my = xy.reduce((s, p) => s + p.y, 0) / n
  let uu = 0, vv = 0, uv = 0, uz = 0, vz = 0, zz = 0
  for (const p of xy) { const u = p.x - mx, v = p.y - my, z = u * u + v * v; uu += u * u; vv += v * v; uv += u * v; uz += u * z; vz += v * z; zz += z }
  const det = uu * vv - uv * uv
  if (n < 3 || det <= 1e-9 * zz * zz) return null
  let x = (uz * vv - vz * uv) / det / 2, y = (vz * uu - uz * uv) / det / 2, r = Math.sqrt(x * x + y * y + zz / n)
  for (let pass = 0; pass < 15; pass++) { // Gauss-Newton on the true radial misfit
    const N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], t = [0, 0, 0]
    for (const p of xy) {
      const dx = p.x - mx - x, dy = p.y - my - y, h = Math.hypot(dx, dy) || 1e-12, row = [dx / h, dy / h, 1]
      for (let i = 0; i < 3; i++) { t[i] += row[i] * (h - r); for (let j = 0; j < 3; j++) N[i][j] += row[i] * row[j] }
    }
    const det3 = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
    const D = det3(N)
    if (Math.abs(D) < 1e-9) break
    const step = [0, 1, 2].map((k) => det3(N.map((row, i) => row.map((value, j) => j === k ? t[i] : value))) / D)
    x += step[0]; y += step[1]; r += step[2]
    if (Math.hypot(...step) < 1e-7) break
  }
  if (![x, y, r].every(Number.isFinite) || r <= 0) return null
  const rms = Math.sqrt(xy.reduce((s, p) => s + (Math.hypot(p.x - mx - x, p.y - my - y) - r) ** 2, 0) / n)
  return { x: x + mx, y: y + my, radius: r, rms }
}

function convexHull(xy: XY[]) {
  const sorted = [...xy].sort((a, b) => a.x - b.x || a.y - b.y), hull: XY[] = []
  for (const list of [sorted, [...sorted].reverse()]) {
    const start = hull.length
    for (const p of list) {
      while (hull.length >= start + 2) { const a = hull[hull.length - 2], b = hull[hull.length - 1]; if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 1e-12) break; hull.pop() }
      hull.push(p)
    }
    hull.pop()
  }
  return hull
}

function fitRectangle(xy: XY[]): XY[] | null {
  if (xy.length < 3) return null
  if (xy.length === 3) { // Complete the fourth corner opposite the squarest one.
    const score = [0, 1, 2].map((i) => {
      const a = xy[(i + 1) % 3], b = xy[(i + 2) % 3], c = xy[i]
      return Math.abs((a.x - c.x) * (b.x - c.x) + (a.y - c.y) * (b.y - c.y)) / (distance(a, c) * distance(b, c) || 1e-12)
    })
    const i = score.indexOf(Math.min(...score)), a = xy[(i + 1) % 3], b = xy[(i + 2) % 3], c = xy[i]
    if (score[i] > 0.26) return null // more than about 15 degrees from square
    return [a, c, b, { x: a.x + b.x - c.x, y: a.y + b.y - c.y }]
  }
  const hull = convexHull(xy)
  if (hull.length < 3) return null
  let best: XY[] | null = null, smallest = Infinity
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length], h = distance(a, b) || 1e-12, ux = (b.x - a.x) / h, uy = (b.y - a.y) / h
    let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity
    for (const p of hull) { const s = (p.x - a.x) * ux + (p.y - a.y) * uy, t = (p.y - a.y) * ux - (p.x - a.x) * uy; p0 = Math.min(p0, s); p1 = Math.max(p1, s); q0 = Math.min(q0, t); q1 = Math.max(q1, t) }
    const area = (p1 - p0) * (q1 - q0)
    if (area < smallest) { smallest = area; best = [[p0, q0], [p1, q0], [p1, q1], [p0, q1]].map(([s, t]) => ({ x: a.x + s * ux - t * uy, y: a.y + s * uy + t * ux })) }
  })
  return best
}

const pathLength = (path: XY[], closed: boolean) => path.reduce((s, p, i) => s + (i ? distance(path[i - 1], p) : closed ? distance(path[path.length - 1], p) : 0), 0)

/** The pickup order shows small jogs that the shortest order cuts across. Use it when it is as tidy. */
function tidyPickup(xy: XY[], order: number[], closed: boolean) {
  const best = order.map((i) => xy[i])
  const picked = pathLength(xy, closed), shortest = pathLength(best, closed)
  return picked <= shortest + 1e-6 || picked <= shortest * 1.05 && turning(xy, closed) <= turning(best, closed) + 0.2
}

const edgeName = (a: number, b: number) => a < b ? `${a}-${b}` : `${b}-${a}`

/** Follows edges into the longest possible lines. */
function traceEdges(edges: [number, number][]) {
  const near = new Map<number, number[]>(), left = new Set<string>()
  for (const [a, b] of edges) {
    if (a === b || left.has(edgeName(a, b))) continue
    left.add(edgeName(a, b)); near.set(a, [...near.get(a) ?? [], b]); near.set(b, [...near.get(b) ?? [], a])
  }
  const lines: { points: number[]; closed: boolean }[] = []
  const walk = (start: number, next: number) => {
    const points = [start]
    let from = start, at = next
    for (;;) {
      left.delete(edgeName(from, at))
      if (at === start) return { points, closed: true }
      points.push(at)
      const links = near.get(at)!
      const onward = links.length === 2 ? links.find((n) => left.has(edgeName(at, n))) : undefined
      if (onward === undefined) return { points, closed: false }
      from = at; at = onward
    }
  }
  const nodes = [...near.keys()].sort((a, b) => a - b)
  for (const only of [true, false]) for (const node of nodes) {
    if (only && near.get(node)!.length === 2) continue
    for (const next of near.get(node)!) if (left.has(edgeName(node, next))) lines.push(walk(node, next))
  }
  return lines
}

export function buildLinework(points: LinePoint[], rules: LineRules, options: LineCodeOptions & { edits?: LineEdit[] } = {}) {
  const features: LineFeature[] = [], issues: LineIssue[] = []
  type Group = { base: string; members: number[]; marks: Map<number, string[]> }
  const strings = new Map<string, Group>()
  points.forEach((point, index) => {
    for (const { base, key, marks } of pointLineCodes(point.code, options)) {
      const entry: Group = strings.get(key) ?? { base, members: [], marks: new Map() }
      entry.members.push(index); if (marks.length) entry.marks.set(index, marks); strings.set(key, entry)
    }
  })
  const edges = new Map<string, [number, number][]>(), guessed = new Map<string, [number, number]>()
  for (const [key, { base, members, marks }] of strings) {
    let rule = rules[base] ?? defaultLineRule(base)
    if (rule.shape === "points") continue
    const report = (group: number[], message: string) => issues.push({ key, pointIds: group.map((i) => points[i].id), message })
    // Repeat shots of one position would create zero-length lines.
    const unique: number[] = []
    const seen = new Set<string>()
    const same = (a: number, b: number) => Math.hypot(points[a].easting - points[b].easting, points[a].northing - points[b].northing) <= 0.01 && Math.abs((points[a].elevation ?? 0) - (points[b].elevation ?? 0)) <= 0.03
    for (const i of members) { if (members.length <= orderLimit && unique.some((u) => same(u, i))) continue; const spot = `${points[i].easting.toFixed(3)},${points[i].northing.toFixed(3)}`; if (!seen.has(spot)) { seen.add(spot); unique.push(i) } }
    // Going back to the first shot closes the shape.
    if (rule.shape === "auto" && unique.length >= 3 && unique.length < members.length && same(members[0], members[members.length - 1])) rule = { ...rule, shape: "closed" }
    // Work near zero so large grid coordinates keep their precision.
    const originX = points[unique[0]].easting, originY = points[unique[0]].northing
    const all = unique.map((i) => ({ x: points[i].easting - originX, y: points[i].northing - originY }))
    const gap = rule.gap > 0 ? rule.gap : defaultLineGap
    const meanHeight = (group: number[]) => group.every((i) => points[i].elevation !== null) ? group.reduce((s, i) => s + points[i].elevation!, 0) / group.length : null
    if (unique.length > orderLimit && rule.order === "shortest" && rule.shape !== "circle" && rule.shape !== "rectangle") {
      report([], "This string has too many shots to sort, so they are joined in survey order.")
    }
    const list: [number, number][] = edges.get(key) ?? []
    edges.set(key, list)

    const count = (mark: string) => [...marks.values()].filter((all) => all.includes(mark)).length
    if (rule.shape !== "circle" && rule.shape !== "rectangle") {
      // Several starts or ends mean several lines under one code. Only the pickup order says which shot belongs to which.
      if (count("start") > 1 || count("end") > 1 || count("close") > 1 || marks.size && rule.order === "surveyed") {
        let line: number[] = []
        for (const i of members) {
          const here = marks.get(i) ?? []
          if (here.includes("start")) line = []
          if (line.length) list.push([line[line.length - 1], i])
          line.push(i)
          if (here.includes("close") && line.length >= 3) list.push([i, line[0]])
          if (here.includes("close") || here.includes("end")) line = []
        }
        continue
      }
      if (count("close")) rule = { ...rule, shape: "closed" }
      else if (marks.size && rule.shape === "auto") rule = { ...rule, shape: "open" }
    }
    if (rule.order === "surveyed" && rule.shape !== "circle" && rule.shape !== "rectangle" || unique.length > orderLimit && (rule.shape === "auto" || rule.shape === "open" || rule.shape === "closed")) {
      let start = 0
      for (let i = 1; i <= unique.length; i++) {
        if (i < unique.length && distance(all[i - 1], all[i]) <= gap) { list.push([unique[i - 1], unique[i]]); continue }
        if (rule.shape === "closed" && i - start >= 3) list.push([unique[i - 1], unique[start]])
        start = i
      }
      continue
    }
    for (const local of cluster(all, gap)) {
      const group = local.map((i) => unique[i]), xy = local.map((i) => all[i])
      if (rule.shape === "circle") {
        if (group.length < 3) { report(group, "A circle needs at least three shots on the edge."); continue }
        const fit = fitCircle(xy)
        if (!fit || fit.radius * 2 > gap) { report(group, "These shots do not fit a circle within the size limit."); continue }
        if (fit.rms > Math.max(0.02, fit.radius * 0.08)) report(group, "The shots do not fit this circle well. Check for a wrong code or two lids close together.")
        else {
          const angles = xy.map((p) => Math.atan2(p.y - fit.y, p.x - fit.x)).sort((a, b) => a - b)
          const widest = Math.max(...angles.map((a, i) => i ? a - angles[i - 1] : a - angles[angles.length - 1] + 2 * Math.PI))
          if (widest > Math.PI * 1.2) report(group, "All shots are on one side of this circle, so its size is uncertain.")
        }
        features.push({ kind: "circle", base, key, points: group, centre: { easting: fit.x + originX, northing: fit.y + originY, elevation: meanHeight(group) }, radius: fit.radius, rms: fit.rms })
      } else if (rule.shape === "rectangle") {
        const corners = fitRectangle(xy)
        if (!corners) { report(group, group.length < 3 ? "A rectangle needs at least three corner shots." : "These corner shots are not square enough for a rectangle."); continue }
        const heights = corners.map((c, i) => {
          if (group.length === 3 && i === 3) { // plane through the three shot corners
            const z = [0, 1, 2].map((k) => points[group[xy.indexOf(corners[k])]].elevation)
            return z.some((value) => value === null) ? null : z[0]! + z[2]! - z[1]!
          }
          return points[group[xy.reduce((top, p, k) => distance(p, c) < distance(xy[top], c) ? k : top, 0)]].elevation
        })
        const off = Math.max(...xy.map((p) => Math.min(...corners.map((a, i) => {
          const b = corners[(i + 1) % 4], h = distance(a, b) || 1e-12, t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / h ** 2))
          return distance(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
        }))))
        if (off > 0.1) report(group, "Some shots are more than 0.1 m from this rectangle. Consider a closed outline instead.")
        features.push({ kind: "rectangle", base, key, points: group, corners: corners.map((c, i) => ({ easting: c.x + originX, northing: c.y + originY, elevation: heights[i] })) })
      } else {
        if (group.length < 2) { report(group, "This shot is on its own, so there is nothing to join it to."); continue }
        if (rule.shape === "auto" && looksLikeLevels(xy)) { report(group, "These look like surface levels, so they are left as points. Choose Line if they should be joined."); continue }
        const open = rule.shape === "closed" && group.length >= 3 ? [] : shortestOrder(xy, false)
        const loop = rule.shape === "open" || group.length < 3 ? [] : outlineOrder(xy)
        const closed = group.length >= 3 && (rule.shape === "closed" || rule.shape === "auto" && looksClosed(xy, open, loop))
        const best = closed ? loop : open, order = tidyPickup(xy, best, closed) ? xy.map((_, i) => i) : best
        for (let i = 1; i < order.length; i++) list.push([group[order[i - 1]], group[order[i]]])
        if (closed) {
          list.push([group[order[order.length - 1]], group[order[0]]])
          // A guessed outline is opened again at its longest side when it turns out to be part of a bigger one.
          if (rule.shape === "auto") { let widest = 0; for (let i = 1; i < order.length; i++) { const side = (k: number) => distance(xy[order[(k + order.length - 1) % order.length]], xy[order[k]]); if (side(i) > side(widest)) widest = i } guessed.set(key, [group[order[(widest + order.length - 1) % order.length]], group[order[widest]]]) }
        }
      }
    }
  }
  linkPieces()
  for (const edit of options.edits ?? []) {
    const list = edges.get(edit.key) ?? []
    const kept = list.filter(([a, b]) => edgeName(a, b) !== edgeName(edit.a, edit.b))
    if (edit.type === "join" && points[edit.a] && points[edit.b]) kept.push([edit.a, edit.b])
    edges.set(edit.key, kept)
  }
  for (const [key, list] of edges) for (const line of traceEdges(list)) features.push({ kind: "line", base: strings.get(key)?.base ?? splitLineCode(key, options.known).base, key, ...line })
  return { features, issues }

  /** Links numbered strings that are parts of one feature. Every link is reported so it can be checked. */
  function linkPieces() {
    const at = (i: number): XY => ({ x: points[i].easting, y: points[i].northing })
    const far = (a: number, b: number) => distance(at(a), at(b))
    const turn = (a: number, b: number, c: number) => far(b, c) < 1e-6 ? 0 : turning([at(a), at(b), at(c)], false)
    const families = new Map<string, string[]>()
    for (const [key, { base, marks }] of strings) if (!marks.size) families.set(base, [...families.get(base) ?? [], key])
    for (const [base, keys] of families) {
      const rule = rules[base] ?? defaultLineRule(base), pieces = rule.pieces ?? defaultPieces(base)
      if (keys.length < 2 || pieces === "separate" || rule.shape !== "auto" && rule.shape !== "open") continue
      const limit = Math.min(rule.gap > 0 ? rule.gap : defaultLineGap, pieces === "join" ? 10 : 6)
      const parts = keys.flatMap((key) => {
        const list = edges.get(key) ?? [], closing = guessed.get(key)
        const open = closing ? list.filter(([a, b]) => edgeName(a, b) !== edgeName(...closing)) : list, lines = traceEdges(open)
        return lines.length === 1 && !lines[0].closed ? [{ key, number: Number(key.slice(base.length).match(/\d+$/)?.[0] ?? 0), path: lines[0].points, open, closing }] : []
      }).sort((a, b) => a.number - b.number)
      type Part = typeof parts[number]
      const home = new Map(parts.map((part) => [part.key, part.key])), used = new Set<number>()
      const merge = (a: Part, b: Part, links: [number, number][], message: string) => {
        const from = home.get(b.key)!, to = home.get(a.key)!
        const list = [...a.closing ? a.open : edges.get(to)!, ...b.closing ? b.open : edges.get(from)!, ...links]
        if (from !== to) edges.delete(from)
        edges.set(to, list)
        for (const [key, where] of home) if (where === from) home.set(key, to)
        for (const [x, y] of links) { used.add(x); used.add(y); issues.push({ key: to, pointIds: [points[x].id, points[y].id], message }) }
      }
      if (pieces === "join") for (let i = 1; i < parts.length; i++) {
        const a = parts[i - 1], b = parts[i]
        if (b.number !== a.number + 1 || a.closing || b.closing) continue
        let best: [number, number] | null = null, straightest = Infinity
        for (const p of [a.path, [...a.path].reverse()]) for (const q of [b.path, [...b.path].reverse()]) {
          const end = p[p.length - 1], start = q[0], one = turn(p[p.length - 2], end, start), two = turn(end, start, q[1])
          // A run picked up in parts carries on ahead. A neighbour beside it turns sideways or doubles back.
          if (used.has(end) || used.has(start) || far(end, start) > limit || one > Math.PI / 4 || two > Math.PI / 4) continue
          if (one + two < straightest) { straightest = one + two; best = [end, start] }
        }
        if (best) merge(a, b, [best], "Joined to the next numbered string because it carries on in the same direction. Check this join.")
      } else for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
        const a = parts[i], b = parts[j], [a0, a1, b0, b1] = [a.path[0], a.path[a.path.length - 1], b.path[0], b.path[b.path.length - 1]]
        if ([a0, a1, b0, b1].some((end) => used.has(end))) continue
        const pair: [number, number][] = far(a0, b0) + far(a1, b1) <= far(a0, b1) + far(a1, b0) ? [[a0, b0], [a1, b1]] : [[a0, b1], [a1, b0]]
        const gaps = pair.map(([x, y]) => far(x, y))
        // Edges that only run side by side stay two lines. They must meet at one end to be one outline.
        if (Math.min(...gaps) > 0.5 || Math.max(...gaps) > limit || gaps[0] + gaps[1] >= far(a0, a1) + far(b0, b1)) continue
        merge(a, b, pair, "Closed into one outline with another string of the same code, because their ends meet. Check this join.")
      }
    }
  }
}

export function featureVertices(feature: LineString | LineRectangle, points: LinePoint[]): Vertex[] {
  return feature.kind === "rectangle" ? feature.corners : feature.points.map((i) => points[i])
}

/** A small shuffled job, so the tool can be tried without a file. */
export function exampleLinePoints(): LinePoint[] {
  const raw: [string, number, number, number][] = []
  for (let i = 0; i <= 9; i++) { const e = i * 7, n = 12 + 9 * Math.sin(i / 4.5); raw.push(["RKL", e, n, 20 + i * .05], ["RKL1", e + 1, n + 8, 20.1 + i * .05]) }
  for (let i = 0; i <= 5; i++) raw.push(["FP", 4 + i * 8, 36, 21 + i * .04], ["FP", 4 + i * 8, 37.8, 21.03 + i * .04])
  for (const [e, n] of [[20, 24.5], [47, 20]]) for (const a of [.4, 2.3, 4.6]) raw.push(["MH", e + .3 * Math.cos(a), n + .3 * Math.sin(a), 20.4])
  raw.push(["SUMP", 33, 27.4, 20.2], ["SUMP", 33.9, 27.4, 20.2], ["SUMP", 33.9, 27.85, 20.21], ["SUMP", 33, 27.85, 20.21])
  return raw.map((row, i) => ({ row, sort: (i * 37) % 101 })).sort((a, b) => a.sort - b.sort)
    .map(({ row: [code, e, n, z] }, i) => ({ id: String(1001 + i), easting: 1757000 + e, northing: 5920000 + n, elevation: +z.toFixed(3), code }))
}
