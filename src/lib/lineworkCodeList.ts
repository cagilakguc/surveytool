import { defaultLineGap, defaultLineRule } from "./autoLinework"
import type { ControlCodes, LineRule, LineRules, LineShape } from "./autoLinework"
import { isPointFeature, mapCodeRule } from "./lineworkMapFile"
import type { CodeMap, MapCode } from "./lineworkMapFile"

const shapeWords: [LineShape, RegExp][] = [
  ["points", /^(points?( only)?|symbol|nokta|yalnız nokta)$/], ["circle", /^(circle|round|daire)$/], ["rectangle", /^(rectangle|rect|square|box|dikdörtgen)$/],
  ["closed", /^(outline|closed|closed outline|closed line|polygon|area|kapalı|kapalı alan)$/], ["open", /^(line|open|open line|string|polyline|çizgi)$/], ["auto", /^(auto|automatic|otomatik)$/],
]
const shapeWord: Record<LineShape, string> = { points: "points", circle: "circle", rectangle: "rectangle", closed: "outline", open: "line", auto: "auto" }
export const codeListTemplate = "﻿" + [
  "Code,Name,Draw,Colour,Gap",
  "KB,Back of kerb,line,green,25", "FP,Footpath,outline,white,25", "MHL,Manhole lid,circle,blue,1.5", "SUMP,Sump,rectangle,blue,1.5", "TREE,Tree,points,green,", "EDGE,Edge of seal,auto,yellow,25",
].join("\r\n") + "\r\n"

/** Reads a simple table: code, name, what to draw, colour and largest gap. Only the code is required. */
export function parseCodeRows(rows: string[][], fileName: string): CodeMap {
  const head = (rows[0] ?? []).map((cell) => cell.trim().toLowerCase())
  const find = (pattern: RegExp) => head.findIndex((cell) => pattern.test(cell))
  const code = find(/^(code|codes|key|feature code|point code|kod)$/), headed = code >= 0
  const at = headed
    ? { code, name: find(/^(name|description|desc|feature|feature name|ad|açıklama)$/), draw: find(/^(draw|draw as|shape|type|line type|çizim|şekil)$/), colour: find(/^(colou?r|renk)$/), gap: find(/^(gap|largest gap|size|aralık)/) }
    : { code: 0, name: 1, draw: 2, colour: 3, gap: 4 }
  const codes: Record<string, MapCode> = {}, unclear: string[] = [], repeated: string[] = []
  for (const row of headed ? rows.slice(1) : rows) {
    const cell = (column: number) => column >= 0 ? row[column]?.trim() ?? "" : ""
    const key = cell(at.code).toUpperCase().replace(/\s+/g, " ")
    if (!key) continue
    if (Object.hasOwn(codes, key)) { repeated.push(key); continue }
    const name = cell(at.name) || key, word = cell(at.draw).toLowerCase(), shape = shapeWords.find(([, pattern]) => pattern.test(word))?.[0]
    if (word && !shape) unclear.push(key)
    // Without a clear shape, use the code, then the name.
    const usual = defaultLineRule(key), guess = usual.shape === "auto" ? mapCodeRule(name, isPointFeature(name) ? "point" : "line") : usual
    const small = shape === "circle" || shape === "rectangle"
    const gap = Number(cell(at.gap).replace(",", "."))
    const standard = !shape || shape === guess.shape ? guess.gap : small ? 1.5 : defaultLineGap
    codes[key] = { key, name, colour: cell(at.colour).toLowerCase(), rule: { shape: shape ?? guess.shape, gap: gap > 0 && Number.isFinite(gap) ? gap : standard, order: "shortest", ...guess.pieces ? { pieces: guess.pieces } : {} } }
  }
  if (!Object.keys(codes).length) throw new Error("No codes were found. The first column should hold the codes.")
  return { fileName, codes, unclear, repeated }
}

export type LineworkSetup = { map: CodeMap; multiple: boolean; layers: "base" | "string" }
const setupType = "surveytool-linework-setup"

/** Everything needed to repeat this setup elsewhere. Job points are never included. */
export function createSetup(map: CodeMap | null, custom: LineRules, multiple: boolean, layers: "base" | "string") {
  const keys = [...new Set([...Object.keys(map?.codes ?? {}), ...Object.keys(custom)])].sort()
  const codes = keys.map((key) => { const rule = custom[key] ?? map!.codes[key].rule; return { code: key, name: map?.codes[key]?.name ?? key, colour: map?.codes[key]?.colour ?? "", draw: shapeWord[rule.shape], gap: rule.gap, order: rule.order, pieces: rule.pieces } })
  return JSON.stringify({ type: setupType, version: 1, multiple, layers, control: map?.control, codes }, null, 1)
}

export function readSetup(text: string, fileName: string): LineworkSetup {
  const bad = () => new Error("This is not a SurveyTool linework setup file.")
  let value: { type?: unknown; version?: unknown; multiple?: unknown; layers?: unknown; codes?: unknown; control?: unknown }
  try { value = JSON.parse(text) } catch { throw bad() }
  if (value?.type !== setupType || value.version !== 1 || !Array.isArray(value.codes)) throw bad()
  const codes: Record<string, MapCode> = {}
  for (const item of value.codes.slice(0, 20000) as Record<string, unknown>[]) {
    const key = typeof item?.code === "string" ? item.code.trim().toUpperCase() : "", gap = Number(item?.gap)
    const shape = (Object.keys(shapeWord) as LineShape[]).find((name) => shapeWord[name] === item?.draw)
    if (!key || !shape || !(gap > 0) || !Number.isFinite(gap)) continue
    const order: LineRule["order"] = item.order === "surveyed" ? "surveyed" : "shortest"
    codes[key] = { key, name: typeof item.name === "string" && item.name ? item.name : key, colour: typeof item.colour === "string" ? item.colour : "", rule: { shape, gap, order, ...item.pieces === "join" || item.pieces === "outline" || item.pieces === "separate" ? { pieces: item.pieces } : {} } }
  }
  if (!Object.keys(codes).length) throw bad()
  const marks = value.control as Record<string, unknown> | undefined
  const words = (kind: string) => Array.isArray(marks?.[kind]) ? (marks[kind] as unknown[]).filter((word): word is string => typeof word === "string" && word !== "") : []
  const control: ControlCodes | undefined = marks && typeof marks === "object" ? { start: words("start"), end: words("end"), close: words("close"), other: words("other") } : undefined
  return { map: { fileName, codes, control }, multiple: value.multiple === true, layers: value.layers === "string" ? "string" : "base" }
}
