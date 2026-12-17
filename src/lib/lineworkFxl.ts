import { mapCodeRule } from "./lineworkMapFile"
import type { CodeMap, MapCode } from "./lineworkMapFile"
import type { ControlCodes } from "./autoLinework"

const decode = (text: string) => text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, name: string) => {
  if (name[0] === "#") { const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1)); return code <= 0x10ffff ? String.fromCodePoint(code) : "" }
  return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[name.toLowerCase()]
})
const attribute = (tag: string, name: string) => decode(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? "").trim()

const palette: [number, number, number, number][] = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 255, 255, 255], [8, 128, 128, 128], [9, 192, 192, 192], [30, 255, 127, 0], [34, 153, 76, 0], [200, 127, 0, 255], [94, 0, 127, 0]]
/** Nearest standard CAD colour for an AARRGGBB value. Black draws as CAD white, which flips with the background. */
function nearestColour(argb: string) {
  if (!/^[\da-f]{8}$/i.test(argb)) return ""
  const [r, g, b] = [2, 4, 6].map((i) => parseInt(argb.slice(i, i + 2), 16))
  if (r + g + b === 0) return "7"
  const score = ([, x, y, z]: typeof palette[number]) => (x - r) ** 2 + (y - g) ** 2 + (z - b) ** 2
  return String(palette.reduce((best, item) => score(item) < score(best) ? item : best)[0])
}

/** Reads codes, line or point, colours and start/end/close codes from a Trimble feature library. */
export function parseFxl(text: string, fileName: string): CodeMap {
  if (!/<FeatureCodingDefinitions\b/.test(text)) throw new Error("This is not a Trimble feature library (FXL) that can be read.")
  const body = text.replace(/<!--[\s\S]*?-->/g, "")
  const layers = new Map([...body.matchAll(/<LayerDefinition>([\s\S]*?)<\/LayerDefinition>/g)].map(([, item]) => {
    const value = (tag: string) => decode(item.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1] ?? "").trim()
    return [value("Name"), value("Color")] as const
  }))
  const codes: Record<string, MapCode> = {}, repeated: string[] = []
  for (const [tag, kind] of body.matchAll(/<(Line|Point|Polygon)FeatureDefinition\b[^>]*>/g)) {
    const key = attribute(tag, "Code").toUpperCase().replace(/\s+/g, " ")
    if (!key) continue
    if (Object.hasOwn(codes, key)) { repeated.push(key); continue }
    const name = attribute(tag, "Name") || key, own = attribute(tag, "Color")
    const rule = mapCodeRule(name, kind === "Point" ? "point" : "line")
    // FE000000 is Trimble's "by layer".
    const colour = nearestColour(/^FE000000$/i.test(own) ? layers.get(attribute(tag, "Layer")) ?? "" : own)
    codes[key] = { key, name, colour, rule: kind === "Polygon" && (rule.shape === "open" || rule.shape === "auto") ? { ...rule, shape: "closed" } : rule }
  }
  if (!Object.keys(codes).length) throw new Error("No codes were found in this feature library.")
  const control: ControlCodes = { start: [], end: [], close: [], other: [] }
  for (const [tag] of body.matchAll(/<ControlCodeDefinition\b[^>]*>/g)) {
    const code = attribute(tag, "Code").toUpperCase(), type = attribute(tag, "Type").toLowerCase()
    if (code) control[type === "start" || type === "end" || type === "close" ? type : "other"].push(code)
  }
  return { fileName, codes, repeated, control }
}
