import assert from "node:assert/strict"
import { demoJoins, demoShots, drawDemo, shuffleShots } from "../src/lib/lineworkDemo.ts"
import { parseArchive } from "../src/lib/lineworkArchive.ts"
import { buildLinework, defaultLineRule, exampleLinePoints, fitCircle, listLineCodes, shortestOrder, splitLineCode } from "../src/lib/autoLinework.ts"

import { guessLineColumns, readLinePoints } from "../src/lib/lineworkFile.ts"
import { createPointDxf } from "../src/lib/pointDxf.ts"
import { cadColour, parseMapFile } from "../src/lib/lineworkMapFile.ts"
import { codeListTemplate, createSetup, parseCodeRows, readSetup } from "../src/lib/lineworkCodeList.ts"
import { parsePointFileText } from "../src/lib/pointFile.ts"
import { parseFxl } from "../src/lib/lineworkFxl.ts"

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
assert.deepEqual(listLineCodes(numbered, { known }).map((c) => c.base), ["KB", "KB1"])
// Trimble feature library, with start, end and close codes.
const fxl = parseFxl(`<?xml version="1.0"?><FeatureCodingDefinitions><LayerDefinitions><LayerDefinition><Name>K &amp; C</Name><Color>FFFF0000</Color></LayerDefinition></LayerDefinitions>
<ControlCodeDefinitions><ControlCodeDefinition Type="Start" Description="x" Code="ST" /><ControlCodeDefinition Type="End" Code="END" /><ControlCodeDefinition Type="Close" Code="CLOSE" /><ControlCodeDefinition Type="StartArc" Code="PC" /></ControlCodeDefinitions>
<FeatureDefinitions><LineFeatureDefinition Code="RKL" Name=" KERB LIP" Color="FE000000" Layer="K &amp; C" /><LineFeatureDefinition Code="L" Name="SWMH LID" Color="FF0000FF" Layer="0"><Attributes/></LineFeatureDefinition><LineFeatureDefinition Code="P" Name="PAINT LINE WHITE" Color="FF000000" Layer="" /><PointFeatureDefinition Code="RPBC" Name="PAVEMENT BASECOURSE" Color="FFFFFFFF" Layer="" /><PolygonFeatureDefinition Code="LAWN" Name="LAWN" Color="FF00FF00" Layer="" /></FeatureDefinitions></FeatureCodingDefinitions>`, "x.fxl")
assert.deepEqual(Object.values(fxl.codes).map((c) => `${c.key}:${c.name}:${c.rule.shape}:${c.colour}`), ["RKL:KERB LIP:open:1", "L:SWMH LID:circle:5", "P:PAINT LINE WHITE:open:7", "RPBC:PAVEMENT BASECOURSE:points:7", "LAWN:LAWN:closed:3"])
assert.deepEqual(fxl.control, { start: ["ST"], end: ["END"], close: ["CLOSE"], other: ["PC"] }); assert.throws(() => parseFxl("<a/>", "x"), /feature library/)
assert.deepEqual(readSetup(createSetup(fxl, {}, false, "base"), "s").map.control, fxl.control)
const marked = (points, change) => buildLinework(points, rulesFor(points, change), { control: fxl.control })
const join = (codes, xy) => marked(codes.map((c, i) => point(c, ...xy[i], i))).features
// Two kerbs 5 m apart under one code stay separate because of ST and END.
const apart = join(["RKL ST", "RKL", "RKL END", "RKL ST", "RKL", "RKL END"], [[0, 0], [10, 0], [20, 0], [20, 5], [10, 5], [0, 5]])
assert.deepEqual(apart.map((l) => l.points), [[0, 1, 2], [3, 4, 5]]); assert.equal(apart[0].base, "RKL")
assert.ok(join(["KB", "KB", "KB CLOSE"], [[0, 0], [10, 0], [10, 8]])[0].closed)
const pads = join(["PAD ST", "PAD", "PAD", "PAD CLOSE", "PAD ST", "PAD", "PAD CLOSE"], [[0, 0], [5, 0], [5, 5], [0, 5], [7, 0], [9, 0], [9, 5]])
assert.deepEqual(pads.map((l) => [l.points.length, l.closed]), [[4, true], [3, true]])
// One start and one end do not force the pickup order.
assert.deepEqual(join(["RKL1 ST", "RKL1 END", "RKL1"], [[0, 0], [20, 0], [10, 0]])[0].points, [0, 2, 1])
assert.equal(buildLinework([point("RKL1 ST FP2 END", 0, 0, 0), point("RKL1", 9, 0, 1), point("FP2", 0, 9, 2)], {}, { multiple: true, control: fxl.control }).features.length, 2)
// DXF structure: every polyline is closed off and circles keep their size.
const settings = { includePoint: true, includePointId: true, includeElevation: false, includeCode: false, layerByCode: true, textHeight: .25 }
const v = (e, n, z) => ({ easting: e, northing: n, elevation: z }), linework = [{ kind: "polyline", layer: "FP", closed: true, vertices: [v(0, 0, 1), v(5, 0, 2), v(5, 2, 3)] }, { kind: "circle", layer: "MH", centre: v(1, 1, 4), radius: .3 }]
for (const metres of [false, true]) {
  const dxf = createPointDxf([], settings, { metres, linework })
  assert.equal(dxf.match(/\r\nVERTEX\r\n/g).length, 3); assert.equal(dxf.match(/\r\nSEQEND\r\n/g).length, 1); assert.match(dxf, /\r\n40\r\n0\.3\r\n/); assert.match(dxf, /\r\n70\r\n9\r\n/)
}
// Numbered strings: a conduit picked up in parts is one run, the conduit beside it is not.
const pieced = (rows, change) => { const all = rows.map(([c, e, n], i) => point(c, e, n, i)); return buildLinework(all, rulesFor(all, change)) }
const run = { shape: "open", gap: 50, pieces: "join" }, area = { shape: "auto", gap: 25, pieces: "outline" }
const ducts = [["D1", 0, 0], ["D1", 10, 0], ["D2", 10, .3], ["D2", 6, .3], ["D3", 3, .3], ["D3", 0, .3], ["D4", 0, 30], ["D4", 10, 30]]
const linked = pieced(ducts, { D: run })
assert.deepEqual(linked.features.map((l) => l.points), [[0, 1], [2, 3, 4, 5], [6, 7]]); assert.equal(linked.issues.length, 1)
assert.equal(pieced(ducts, { D: { ...run, pieces: "separate" } }).features.length, 4)
// Footpath edges that meet at one end are one outline. Edges that only run side by side stay two lines.
const meeting = pieced([["FP", 0, 0], ["FP", 10, 0], ["FP", 20, 0], ["FP1", 0, 2], ["FP1", 10, 2], ["FP1", 20, .2]], { FP: area }).features
assert.equal(meeting.length, 1); assert.ok(meeting[0].closed); assert.equal(meeting[0].points.length, 6)
assert.deepEqual(pieced([["FP", 0, 0], ["FP", 10, 0], ["FP", 20, 0], ["FP1", 0, 2], ["FP1", 10, 2], ["FP1", 20, 2]], { FP: area }).features.map((l) => l.closed), [false, false])
// Shooting the first corner again closes the shape without a tiny extra side.
const again = pieced([["T", 0, 0], ["T", 3, 0], ["T", 3, 1], ["T", 0, 1], ["T", .003, .002]]).features[0]
assert.ok(again.closed); assert.equal(again.points.length, 4)
// 12d archive: shots come back in pickup order, and the string name says what the code is.
const vertexOf = (id, code, time) => `attributes {\n group {\n attributes {\n text "TimeStamp" "${time}"\n text "Name text" "${id}"\n text "Code text" "${code}"\n text "Name text" "Diameter"\n }\n }\n }`
const archive = parseArchive(`// x\nmodel "M"\nstring super {\n name "ITS CONDUIT OR CABLE"\n breakline line\n colour magenta\n data_3d {\n 5 6 null\n 1 2 3\n }\n point_data {\n "b" "a"\n }\n vertex_attribute_data {\n ${vertexOf("b", "UX1", "2026-01-01T10:00:09")}\n ${vertexOf("a", "UX1", "2026-01-01T10:00:01")}\n }\n}\nstring super {\n name "BY HAND"\n data_3d {\n 1 2 3\n 5 6 7\n }\n}`)
assert.deepEqual(archive.points, [{ id: "a", easting: 1, northing: 2, elevation: 3, code: "UX1" }, { id: "b", easting: 5, northing: 6, elevation: null, code: "UX1" }])
assert.equal(archive.skipped, 0); assert.equal(archive.codes.UX.rule.pieces, "join"); assert.throws(() => parseArchive("model"), /field codes/)
// The public demo promises the same drawing in any order.
const street = demoShots(), outline = (shots) => drawDemo(shots).flatMap((f) => {
  const ids = f.points.map((i) => shots[i].id)
  return f.kind === "line" ? [...ids.slice(1).map((id, i) => [ids[i], id]), ...(f.closed ? [[ids.at(-1), ids[0]]] : [])].map((pair) => pair.sort().join("-")) : [f.kind + ids.sort()]
}).sort()
assert.equal(drawDemo(street).length, 9); assert.deepEqual(demoJoins(street).map((pair) => pair.map((p) => p.code).sort().join()), ["FP,FP1", "FP,FP1", "DUCT1,DUCT2", "DUCT2,DUCT3"])
// The tactile corner shot twice may use either shot.
const twice = street.filter((p) => p.code === "TP").map((p) => p.id), steady = (list) => list.map((name) => name.replaceAll(twice[4], twice[0]).split("-").sort().join("-")).sort()
for (let seed = 2; seed < 202; seed++) assert.deepEqual(steady(outline(shuffleShots(street, seed))), steady(outline(street)), `demo order ${seed}`)
const started = performance.now()
const big = shuffle(Array.from({ length: 1200 }, (_, i) => ({ x: i * 5, y: 40 * Math.sin(i / 30) }))), order = shortestOrder(big, false).map((i) => big[i].x)
const length = order.reduce((s, x, i) => s + (i ? Math.abs(x - order[i - 1]) : 0), 0)
assert.equal(length, 1199 * 5)
console.log(`Auto linework checks passed (1,200-shot string sorted in ${Math.round(performance.now() - started)} ms)`)
