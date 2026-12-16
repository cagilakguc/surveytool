import assert from "node:assert/strict"
import { buildLinework, defaultLineRule, exampleLinePoints, fitCircle, listLineCodes, shortestOrder, splitLineCode } from "../src/lib/autoLinework.ts"

import { guessLineColumns, readLinePoints } from "../src/lib/lineworkFile.ts"
import { createPointDxf } from "../src/lib/pointDxf.ts"
import { cadColour, parseMapFile } from "../src/lib/lineworkMapFile.ts"
import { codeListTemplate, createSetup, parseCodeRows, readSetup } from "../src/lib/lineworkCodeList.ts"
import { parsePointFileText } from "../src/lib/pointFile.ts"

let seed = 11
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
const point = (code, e, n, id, elevation = 10) => ({ id: String(id), code, easting: 1757000 + e, northing: 5920000 + n, elevation })
const rulesFor = (points, change = {}) => Object.fromEntries(listLineCodes(points).map(({ base }) => [base, { ...defaultLineRule(base), ...change[base] }]))
const build = (points, change, options) => buildLinework(points, rulesFor(points, change), options)
/** Ids in drawn order, forwards. */
const ids = (line, points) => { const out = line.points.map((i) => +points[i].id); return out[0] > out.at(-1) ? out.reverse() : out }
const sameRing = (line, points, n) => { const r = line.points.map((i) => +points[i].id); return r.length === n && r.every((v, i) => [1, n - 1].includes(Math.abs(v - r[(i + 1) % n]))) }

assert.deepEqual(["rkl", "RKL1", "RKL 2", "RKL-3", "MH", "100"].map((c) => splitLineCode(c).base), ["RKL", "RKL", "RKL", "RKL", "MH", "100"])

// Curved, straight and bent strings come back in true order from shuffled shots.
const shapes = {
  straight: (i) => [i * 10, i * 2],
  curve: (i) => [60 * Math.sin(i / 14), 60 * (1 - Math.cos(i / 14))],
  bend: (i) => i < 12 ? [i * 8, 0] : [88, (i - 11) * 8],
  reverse: (i) => [i * 6, 14 * Math.sin(i / 4)],
}
for (const [name, f] of Object.entries(shapes)) for (const n of [5, 24, 40]) for (let trial = 0; trial < 5; trial++) {
  const p = shuffle(Array.from({ length: n }, (_, i) => point("RKL", ...f(i), i)))
  const { features } = build(p)
  assert.equal(features.length, 1, name); assert.equal(features[0].closed, false, `${name} ${n}`)
  assert.deepEqual(ids(features[0], p), Array.from({ length: n }, (_, i) => i), `${name} ${n}`)
}
// Same-code footpath outlines: thin, unequal shots, curved. Auto must close them without zigzags.
for (const width of [.9, 1.2, 1.8, 3]) for (const curve of [0, 1]) for (let trial = 0; trial < 5; trial++) {
  const side = (s, o) => curve ? [(70 + o) * Math.sin(s / 70), 70 - (70 + o) * Math.cos(s / 70)] : [s, o]
  const ring = []
  for (let i = 0; i <= 7; i++) ring.push(side(i * 9, 0))
  for (let i = 6; i >= 0; i--) ring.push(side(i * 10.5, width))
  const p = shuffle(ring.map((xy, i) => point("FP", ...xy, i)))
  const { features } = build(p)
  assert.equal(features.length, 1); assert.ok(features[0].closed && sameRing(features[0], p, ring.length), `footpath ${width} ${curve}`)
}
const square = shuffle([[0, 0], [9, 0], [9, 6], [0, 6]].map((xy, i) => point("BLDG", ...xy, i)))
assert.ok(build(square).features[0].closed)
// A kerb with ordinary pickup scatter stays one open line.
for (let trial = 0; trial < 30; trial++) {
  const p = shuffle(Array.from({ length: 20 }, (_, i) => point("RKL", i * 6, 12 * Math.sin(i / 6) + (random() - .5) * .2, i)))
  assert.equal(build(p).features[0].closed, false); assert.deepEqual(ids(build(p).features[0], p), Array.from({ length: 20 }, (_, i) => i))
}
// Paving levels stay as points in Auto, whatever the row spacing; a real line or outline does not trip this.
for (const step of [5, 10, 20]) for (const across of [[0, 4, 8], [0, .5, 4, 7.5, 8], [0, .5, 3, 6, 9, 9.5]]) {
  const p = shuffle(Array.from({ length: 15 }, (_, r) => across.map((o) => [r * step + random() * .3, o + 10 * Math.sin(r / 5)])).flat().map((xy, i) => point("LVL2X", ...xy, i)))
  const r = build(p); assert.equal(r.features.length, 0, `levels ${step} ${across}`); assert.match(r.issues[0].message, /surface levels/)
  assert.ok(build(p, { LVL2X: { shape: "open" } }).features.length)
}
const house = [[0, 0], [8, 0], [8, 3], [12, 3], [12, 0], [18, 0], [18, 9], [13, 9], [13, 12], [6, 12], [6, 9], [0, 9]].map((xy, i) => point("BLDG", ...xy, i))
// The same building with extra shots along its walls.
const walls = house.flatMap((p, i) => { const b = house[(i + 1) % house.length]; return [p, { ...p, id: `${i}b`, easting: (p.easting + b.easting) / 2, northing: (p.northing + b.northing) / 2 }] })
assert.ok(build(shuffle(walls)).features[0]?.closed)
assert.ok(build(shuffle(house)).features[0]?.closed); assert.equal(build(shuffle(house)).features[0].points.length, 12)
// Numbered strings never mix, even side by side.
const pair = shuffle(Array.from({ length: 20 }, (_, i) => point(i % 2 ? "FP1" : "FP2", Math.floor(i / 2) * 8, i % 2 * 1.5, i)))
const two = build(pair).features
assert.equal(two.length, 2); assert.ok(two.every((l) => !l.closed && l.points.length === 10)); assert.deepEqual(two.map((l) => l.key).sort(), ["FP1", "FP2"])
// A gap longer than the limit breaks the line.
assert.equal(build([0, 10, 20, 80, 90].map((e, i) => point("RKL", e, 0, i))).features.length, 2)
assert.equal(build([0, 10, 20, 80, 90].map((e, i) => point("RKL", e, 0, i)), { RKL: { gap: 70 } }).features.length, 1)

// Several lids under one code, three to six shots each, with 3 mm noise.
const lids = []
for (let k = 0; k < 12; k++) for (let i = 0, n = 3 + k % 4; i < n; i++) { const a = i * 2 * Math.PI / n + k; lids.push(point("MH", k * 4 + .3 * Math.cos(a) + (random() - .5) * .006, (k % 3) * 3 + .3 * Math.sin(a) + (random() - .5) * .006, lids.length)) }
const circles = build(shuffle(lids))
assert.equal(circles.features.length, 12); assert.equal(circles.issues.length, 0)
for (const c of circles.features) { assert.equal(c.kind, "circle"); assert.ok(Math.abs(c.radius - .3) < .01); const k = Math.round((c.centre.easting - 1757000) / 4); assert.ok(Math.hypot(c.centre.easting - 1757000 - k * 4, c.centre.northing - 5920000 - (k % 3) * 3) < .01) }
const short = build([point("MH", 0, 0, 1), point("MH", .6, 0, 2)]); assert.equal(short.features.length, 0); assert.match(short.issues[0].message, /three shots/)
const misfit = build([[0, 0], [.6, 0], [.6, .6], [0, .6], [.3, .3]].map((xy, i) => point("MH", ...xy, i))); assert.ok(misfit.issues.length)
assert.equal(fitCircle([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }]), null)

// Rectangles: four corners, and three corners completed.
for (const n of [4, 3]) {
  const t = .4, corners = [[0, 0], [.9, 0], [.9, .45], [0, .45]].map(([x, y]) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)])
  const r = build(shuffle(corners.slice(0, n).map((xy, i) => point("SUMP", ...xy, i, 10 + i * .01))), { SUMP: { shape: "rectangle", gap: 2 } })
  assert.equal(r.features.length, 1); assert.equal(r.issues.length, 0)
  for (const [x, y] of corners) assert.ok(r.features[0].corners.some((c) => Math.hypot(c.easting - 1757000 - x, c.northing - 5920000 - y) < 1e-6), `${n} corners`)
}
// Manual edits.
const row = [0, 10, 20, 30].map((e, i) => point("RKL", e, 0, i))
assert.deepEqual(build(row, {}, { edits: [{ type: "cut", key: "RKL", a: 1, b: 2 }] }).features.map((l) => l.points.length), [2, 2])
assert.equal(build(row, {}, { edits: [{ type: "cut", key: "RKL", a: 1, b: 2 }, { type: "join", key: "RKL", a: 2, b: 1 }] }).features.length, 1)
assert.ok(build(row, {}, { edits: [{ type: "join", key: "RKL", a: 0, b: 3 }] }).features[0].closed)
// Shots with two codes belong to both strings.
const shared = [point("RKL1 FP1", 0, 0, 0), point("RKL1", 10, 0, 1), point("FP1", 0, 10, 2)]
assert.equal(buildLinework(shared, {}, { multiple: true }).features.length, 2)
assert.equal(buildLinework([point("", 0, 0, 1), point("", 1, 0, 2), point("GL", 3, 0, 3), point("GL", 4, 0, 4)], {}).features.length, 0)
assert.deepEqual(build([3, 0, 2, 1].map((e) => point("RKL", e, 0, e)), { RKL: { order: "surveyed" } }).features[0].points, [0, 1, 2, 3])
const demo = exampleLinePoints(), shown = build(demo, { SUMP: { gap: 2 } })
assert.deepEqual(shown.features.map((f) => `${f.key}:${f.kind}${f.closed ? ":closed" : ""}`).sort(), ["FP:line:closed", "MH:circle", "MH:circle", "RKL1:line", "RKL:line", "SUMP:line:closed"])
assert.equal(shown.issues.length, 0)
// Files: both column orders, with and without headings.
for (const text of ["1,5920000,1757000,10,RKL", "1,1757000,5920000,10,RKL", "Point,Easting,Northing,RL,Code\n1,1757000,5920000,10,RKL", "Point,N,E,Z,Code\n1,5920000,1757000,10,RKL"]) {
  const rows = text.split("\n").map((row) => row.split(",")), guess = guessLineColumns(rows), { points, skipped } = readLinePoints(rows, guess.header, guess.columns)
  assert.equal(skipped, 0); assert.deepEqual(points, [{ id: "1", easting: 1757000, northing: 5920000, elevation: 10, code: "RKL" }], text)
}
// 12d map files: line or point comes from the file, the shape from the feature name.
const entry = (key, name, breakline, extra = "") => `<item><key>${key}</key>${extra}<name>${name}</name><colour>RED</colour><breakline>${breakline}</breakline></item>`
const special = "<attributes><text><name>Status</name><value>Disconnection</value></text></attributes>"
const codeMap = parseMapFile(`<xml12d><map_data>${[["P", "PIPE &amp; DC", "point", special], ["P", "SW PIPE", "line"], ["L", "SWMH LID", "line"], ["LC", "SWMH LID CENTRE", "point"], ["C", "SWMH CHAMBER", "line"], ["K", "CHANNEL", "LINE"], ["F", "FOOTPATH", "line"], ["T", "COMMS PIT LID", "line"], ["B", "BOLLARD CENTRE", "line"], ["S", "BRIDGE SETTLEMENT SLAB", "line"], ["A", "ANCHOR BLOCK WATER MAIN", "line"], ["R", "PAVEMENT BASECOURSE", "point"]].map((row) => entry(...row)).join("")}</map_data></xml12d>`, "test")
assert.deepEqual(Object.values(codeMap.codes).map((c) => `${c.key}:${c.rule.shape}`), ["P:open", "L:circle", "LC:points", "C:circle", "K:open", "F:auto", "T:closed", "B:points", "S:auto", "A:closed", "R:points"])
assert.equal(codeMap.codes.P.name, "SW PIPE"); assert.equal(cadColour(codeMap.codes.K.colour), 1); assert.equal(cadColour("vis sky"), undefined)
assert.throws(() => parseMapFile("KEY NAME", "old"), /XML/)
assert.match(createPointDxf([], { layerByCode: true, textHeight: .25 }, { layerColours: { MH: 5 }, linework: [{ kind: "circle", layer: "MH", centre: { easting: 0, northing: 0, elevation: 0 }, radius: 1 }] }), /2\r\nMH\r\n70\r\n0\r\n62\r\n5/)
// Simple code lists, the template and the shareable setup.
const shapesOf = (map) => Object.values(map.codes).map((c) => `${c.key}:${c.rule.shape}:${c.rule.gap}`)
const template = parseCodeRows(parsePointFileText(codeListTemplate).rows, "template.csv")
assert.deepEqual(shapesOf(template), ["KB:open:25", "FP:closed:25", "MHL:circle:1.5", "SUMP:rectangle:1.5", "TREE:points:25", "EDGE:auto:25"])
const loose = parseCodeRows([["Description", "Code", "Shape"], ["Channel", "rkl", ""], ["SWMH LID", "L", ""], ["Thing", "T", "wiggle"], ["Again", "RKL", "points"], ["", "", ""]], "x")
assert.deepEqual(shapesOf(loose), ["RKL:open:25", "L:circle:1.5", "T:auto:25"]); assert.deepEqual([loose.unclear, loose.repeated], [["T"], ["RKL"]])
assert.deepEqual(shapesOf(parseCodeRows([["KB", "Kerb", "line"], ["MH", "Manhole", "circle"]], "x")), ["KB:open:25", "MH:circle:1.5"])
assert.deepEqual(Object.values(parseCodeRows([["A", "Pavement basecourse"], ["B", "Street sign"], ["C", "Edge of pavement"], ["D", "Tree dripline"], ["E", "Fence post"], ["F", "Fence"]], "x").codes).map((c) => c.rule.shape), ["points", "points", "auto", "auto", "points", "open"])
assert.throws(() => parseCodeRows([["Code", "Name"]], "x"), /No codes/)
const setup = readSetup(createSetup(template, { KB: { shape: "closed", gap: 9, order: "surveyed" }, NEW: { shape: "points", gap: 25, order: "shortest" } }, true, "string"), "s.json")
assert.deepEqual(setup.map.codes.KB, { key: "KB", name: "Back of kerb", colour: "green", rule: { shape: "closed", gap: 9, order: "surveyed" } })
assert.equal(setup.map.codes.NEW.rule.shape, "points"); assert.equal(Object.keys(setup.map.codes).length, 7); assert.ok(setup.multiple && setup.layers === "string")
for (const text of ["{}", "nope", '{"type":"surveytool-linework-setup","version":1,"codes":[{}]}']) assert.throws(() => readSetup(text, "x"), /setup file/)
// Codes listed with a number are features of their own; other numbers still mean strings.
const known = new Set(["KB", "KB1"]), numbered = [point("KB1", 0, 0, 1), point("KB2", 0, 5, 2)]
assert.deepEqual(listLineCodes(numbered, false, known).map((c) => c.base), ["KB", "KB1"])
// DXF structure: every polyline is closed off and circles keep their size.
const settings = { includePoint: true, includePointId: true, includeElevation: false, includeCode: false, layerByCode: true, textHeight: .25 }
const v = (e, n, z) => ({ easting: e, northing: n, elevation: z }), linework = [{ kind: "polyline", layer: "FP", closed: true, vertices: [v(0, 0, 1), v(5, 0, 2), v(5, 2, 3)] }, { kind: "circle", layer: "MH", centre: v(1, 1, 4), radius: .3 }]
for (const metres of [false, true]) {
  const dxf = createPointDxf([], settings, { metres, linework })
  assert.equal(dxf.match(/\r\nVERTEX\r\n/g).length, 3); assert.equal(dxf.match(/\r\nSEQEND\r\n/g).length, 1); assert.match(dxf, /\r\n40\r\n0\.3\r\n/); assert.match(dxf, /\r\n70\r\n9\r\n/)
}
const started = performance.now()
const big = shuffle(Array.from({ length: 1200 }, (_, i) => ({ x: i * 5, y: 40 * Math.sin(i / 30) }))), order = shortestOrder(big, false).map((i) => big[i].x)
const length = order.reduce((s, x, i) => s + (i ? Math.abs(x - order[i - 1]) : 0), 0)
assert.equal(length, 1199 * 5)
console.log(`Auto linework checks passed (1,200-shot string sorted in ${Math.round(performance.now() - started)} ms)`)
