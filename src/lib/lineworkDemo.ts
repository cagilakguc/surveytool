import { buildLinework } from "./autoLinework"
import type { LinePoint, LineRules } from "./autoLinework"

/** An invented street, listed in the order a surveyor could pick it up. */
export function demoShots(): LinePoint[] {
  const shots: [string, number, number][] = [], bend = (x: number) => 1.5 * Math.sin(x / 13)
  const add = (code: string, xy: number[][]) => { for (const [x, y] of xy) shots.push([code, x, y]) }
  const along = (from: number, to: number, count: number, level: number) => Array.from({ length: count }, (_, i) => { const x = from + (to - from) * i / (count - 1); return [x, level + bend(x)] })
  add("KL", along(1, 33, 11, 8))
  add("KL1", along(33, 1, 11, 1.2))
  add("FP", along(2, 31, 9, 12.6))
  add("FP1", [[31.3, 12.5 + bend(31.3)], ...along(31, 2, 9, 9.6)])
  add("TP", [[14, 10.1 + bend(14)], [17, 10.1 + bend(17)], [17, 11 + bend(17)], [14, 11 + bend(14)], [14.004, 10.1 + bend(14)]])
  for (const [code, x, y] of [["ML", 10, 4.8], ["ML1", 24, 5.4]] as const) add(code, [.3, 2.2, 4.5].map((a) => [x + .34 * Math.cos(a), y + .34 * Math.sin(a)]))
  add("CG", [[20, 6.9 + bend(20)], [21, 6.9 + bend(21)], [21, 7.5 + bend(21)], [20, 7.5 + bend(20)]])
  add("DUCT", along(2, 32, 7, 14.4))
  add("DUCT1", along(32, 22, 3, 15.1)); add("DUCT2", along(18, 11, 3, 15.1)); add("DUCT3", along(7, 2, 2, 15.1))
  return shots.map(([code, x, y], i) => ({ id: String(101 + i), code, easting: +(1000 + x).toFixed(3), northing: +(5000 + y).toFixed(3), elevation: +(20 + x * .02 + (y > 8 ? .12 : 0)).toFixed(3) }))
}

export const demoRules: LineRules = {
  KL: { shape: "open", gap: 25, order: "shortest" },
  FP: { shape: "auto", gap: 25, order: "shortest", pieces: "outline" },
  TP: { shape: "auto", gap: 25, order: "shortest" },
  ML: { shape: "circle", gap: 1.5, order: "shortest" },
  CG: { shape: "rectangle", gap: 1.5, order: "shortest" },
  DUCT: { shape: "open", gap: 50, order: "shortest", pieces: "join" },
}

/** Repeatable shuffle, so every try of the demo can be tested. */
export function shuffleShots(points: LinePoint[], seed: number) {
  let state = seed * 7919 + 17
  const list = [...points]
  for (let i = list.length - 1; i > 0; i--) { state = state * 16807 % 2147483647; const j = state % (i + 1); [list[i], list[j]] = [list[j], list[i]] }
  return list
}

export const drawDemo = (points: LinePoint[]) => buildLinework(points, demoRules).features

/** The joins between different strings, which the tool asks the user to check. */
export const demoJoins = (points: LinePoint[]) => buildLinework(points, demoRules).issues.map((issue) => issue.pointIds.map((id) => points.find((p) => p.id === id)!))
