import type { LinePoint } from "./autoLinework"
import { mapCodeRule } from "./lineworkMapFile"
import type { MapCode } from "./lineworkMapFile"
import { unzip } from "./xlsxRows"

const sizeLimit = 200 * 1024 * 1024

/** Opens a .12da file, or the one inside a .12daz. */
export async function decodeArchive(buffer: ArrayBuffer) {
  let bytes = new Uint8Array(buffer)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const open = await unzip(buffer, sizeLimit), name = open.names.find((entry) => /\.12da$/i.test(entry)) ?? open.names[0]
    bytes = await open.bytes(name ?? "")
  }
  return new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : "utf-8").decode(bytes)
}

/**
 * Reads the surveyed shots out of a 12d archive, in pickup order. The strings already drawn in it are
 * not used, only their names, which say what each code is.
 */
export function parseArchive(text: string): { points: LinePoint[]; skipped: number; codes: Record<string, MapCode> } {
  const found: { point: LinePoint; time: string }[] = [], codes: Record<string, MapCode> = {}, seen = new Set<string>()
  let skipped = 0
  const quoted = (line: string) => [...line.matchAll(/"([^"]*)"/g)].map((match) => match[1])
  let string: { name: string; breakline: string; colour: string; xyz: string[][]; ids: string[]; shots: Record<string, string>[] } | null = null
  const finish = () => {
    if (!string) return
    const { name, breakline, colour, xyz, ids, shots } = string
    // Lines added by hand carry no shots.
    if (shots.length) xyz.forEach((row, i) => {
      const shot = shots[i] ?? {}, code = shot["Code text"]?.trim(), easting = Number(row[0]), northing = Number(row[1]), height = row[2] === undefined || row[2] === "null" ? NaN : Number(row[2])
      if (!code || !Number.isFinite(easting) || !Number.isFinite(northing)) { skipped++; return }
      const id = ids[i] || shot["Name text"] || String(found.length + 1), same = `${id}|${code}|${easting}|${northing}`
      if (seen.has(same)) return
      seen.add(same)
      found.push({ time: shot.TimeStamp ?? "", point: { id, easting, northing, elevation: Number.isFinite(height) && height !== -999 ? height : null, code } })
      const base = (shot.Name || code).toUpperCase().replace(/(\D)\d+$/, "$1")
      codes[base] ??= { key: base, name: name || base, colour: colour.toLowerCase(), rule: mapCodeRule(name || base, breakline) }
    })
    string = null
  }
  const path: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith("//")) continue
    if (line === "}") { path.pop(); if (!path.length) finish(); continue }
    if (line.endsWith("{")) {
      const block = line.slice(0, -1).trim()
      path.push(block)
      if (path.length === 1 && block.startsWith("string")) string = { name: "", breakline: "line", colour: "", xyz: [], ids: [], shots: [] }
      else if (string && path.length === 3 && path[1] === "vertex_attribute_data") string.shots.push({})
      continue
    }
    if (!string) continue
    if (path.length === 1) {
      const [, word, value] = line.match(/^(\w+)\s+"?([^"]*)"?$/) ?? []
      if (word === "name" || word === "breakline" || word === "colour") string[word] = value.trim()
    } else if (path[1] === "data_3d" || path[1] === "data_2d") string.xyz.push(line.split(/\s+/))
    else if (path[1] === "point_data") string.ids.push(...quoted(line))
    else if (path[1] === "vertex_attribute_data" && line.startsWith("text")) {
      const [key, value] = quoted(line), shot = string.shots[string.shots.length - 1]
      // The first value is the record's own. Feature attributes repeat the same labels further down.
      if (shot && (key === "Code text" || key === "Name text" || key === "TimeStamp" || key === "Name") && !Object.hasOwn(shot, key)) shot[key] = value
    }
  }
  if (!found.length) throw new Error("This 12d archive has no Trimble field codes on its points. Export the survey with its attributes, or use CSV or JXL.")
  // Array sorting is stable, so shots without a time keep the file order.
  if (found.every(({ time }) => time)) found.sort((a, b) => a.time.localeCompare(b.time))
  return { points: found.map(({ point }) => point), skipped, codes }
}
