import { defaultLidSize, defaultLineGap, defaultPieces } from "./autoLinework"
import type { ControlCodes, LineRule } from "./autoLinework"

export type MapCode = { key: string; name: string; colour: string; rule: LineRule }
export type CodeMap = { fileName: string; codes: Record<string, MapCode>; unclear?: string[]; repeated?: string[]; control?: ControlCodes }

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }
const decode = (text: string) => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name: string) => {
  if (name[0] !== "#") return entities[name] ?? whole
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
})

const layerName = /PAVEMENT|BASE ?COURSE|SUB ?BASE|SUB ?GRADE|FINISHED SURFACE|UNDERCUT/
const lineWords = /EDGE|LINE|MARKING|JOINT|KERB|EXTENT/
const singleName = /SPOT|FLOOR LEVEL|\b(TREE|POLE|POST|SIGN|BOLLARD|HYDRANT|VALVE|METER|CONTROL|PEG)\b|TRAFFIC LIGHT|BENCH ?MARK|BOREHOLE|DOWN ?PIPE|RODD?ING EYE/
/** Levels on a surface and single objects have nothing to be joined to. */
export const isPointFeature = (name: string) => { const text = name.toUpperCase(); return !lineWords.test(text) && (layerName.test(text) || singleName.test(text)) }

/** The map file only says line or point. The feature name tells circles and small outlines apart. */
export function mapCodeRule(name: string, breakline: string): LineRule {
  const text = name.toUpperCase(), has = (pattern: RegExp) => pattern.test(text)
  const pieces = defaultPieces(text)
  const rule = (shape: LineRule["shape"], gap = defaultLineGap): LineRule => ({ shape, gap, order: "shortest", ...pieces !== "separate" && (shape === "open" || shape === "auto") ? { pieces } : {} })
  if (breakline.trim().toLowerCase() !== "line" || has(/\bCEN(TRE|TER)?$/) || layerName.test(text) && !lineWords.test(text)) return rule("points")
  if (has(/\b(\w*MH|MANHOLE)\b/)) return has(/CHAMBER/) ? rule("circle", 3) : rule("circle", defaultLidSize)
  if (has(/^PILE$/)) return rule("circle", 3)
  if (has(/ANCHOR BLOCK|^COLUMN$|PENETRATION/)) return rule("closed", 4)
  if (has(/PIPE|CONDUIT|CABLE|OVERHEAD|DRAIN|WIRE|CULVERT|WATER MAIN|^COMMS (VODAFONE|VDF|VECTOR|CHORUS)$|SIGNAL/)) return rule("open", 50)
  if (has(/KERB|CHANNEL|CROWN|BARRIER|GUARD RAIL|TRACK|BALLAST|BREAKLINE|WHITE LINE|YELLOW LINE|PAINT LINE|FENCE|GATE|\b\w*WALL\b|BANK|CHANGE OF GRADE|STEPS? LINE|\bRIDGE/)) return rule("open")
  if (has(/\b(PIT|LID|GRATE|BOX|CABINET|TRANSFORMER|PLINTH|CHAMBER|GULLY TRAP|BLOCK)\b/)) return rule("closed", 4)
  return rule("auto")
}

export function parseMapFile(text: string, fileName: string): CodeMap {
  const data = text.match(/<map_data>([\s\S]*?)<\/map_data>/)?.[1]
  if (!data) throw new Error("This is not a 12d XML map file. In 12d Model, save the map file as XML and try again.")
  const codes: Record<string, MapCode> = {}, plain = new Set<string>()
  for (const [, item] of data.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const special = /<attributes>/.test(item), body = item.replace(/<attributes>[\s\S]*?<\/attributes>/, "")
    const field = (tag: string) => decode(body.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? "").trim()
    const key = field("key").toUpperCase().replace(/\*+$/, "")
    // Entries that depend on an attribute are exceptions; the plain entry describes the code itself.
    if (!key || plain.has(key) || special && codes[key]) continue
    if (!special) plain.add(key)
    const name = field("name") || key
    codes[key] = { key, name, colour: field("colour").toLowerCase(), rule: mapCodeRule(name, field("breakline")) }
  }
  if (!Object.keys(codes).length) throw new Error("No codes were found in this map file.")
  return { fileName, codes }
}

const cadColours: Record<string, number> = { red: 1, yellow: 2, green: 3, cyan: 4, blue: 5, magenta: 6, white: 7, grey: 8, gray: 8, orange: 30, brown: 34, purple: 200, "off yellow": 51, "dark green": 96 }
/** Nearest standard CAD colour, or undefined for colours that only 12d knows. */
export const cadColour = (colour: string | undefined): number | undefined => {
  const number = Number(colour)
  return !colour ? undefined : Number.isInteger(number) && number > 0 && number < 256 ? number : cadColours[colour.toLowerCase()]
}
