/** Reads the first worksheet of an .xlsx file as plain text rows, without loading a spreadsheet library. */
const decodeXml = (text: string) => text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, name: string) => {
  if (name[0] === "#") { const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1)); return code <= 0x10ffff ? String.fromCodePoint(code) : "" }
  return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[name.toLowerCase()]
})
const textOf = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((part) => decodeXml(part[1])).join("")
const attribute = (tag: string, name: string) => decodeXml(tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? "")
const limit = 30 * 1024 * 1024

/** Minimal ZIP reader, shared with 12d archives. */
export async function unzip(buffer: ArrayBuffer, most = limit) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer)
  let end = buffer.byteLength - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error("This compressed file could not be read. Save it again and retry.")
  const entries = new Map<string, { method: number; size: number; start: number }>()
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0 && view.getUint32(at, true) === 0x02014b50; left--) {
    const nameLength = view.getUint16(at + 28, true)
    entries.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) })
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  const read = async (name: string) => {
    const entry = entries.get(name)
    if (!entry) return new Uint8Array(0)
    const start = entry.start + 30 + view.getUint16(entry.start + 26, true) + view.getUint16(entry.start + 28, true)
    const packed = bytes.slice(start, start + entry.size)
    if (entry.method === 0) return packed
    const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), parts: Uint8Array<ArrayBuffer>[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > most) { void reader.cancel(); throw new Error("This compressed file is too large to open here.") }
      parts.push(value)
    }
    const all = new Uint8Array(total)
    let at = 0
    for (const part of parts) { all.set(part, at); at += part.byteLength }
    return all
  }
  return Object.assign(async (name: string) => new TextDecoder().decode(await read(name)), { bytes: read, names: [...entries.keys()] })
}

export async function readXlsxRows(buffer: ArrayBuffer): Promise<string[][]> {
  const open = await unzip(buffer)
  const id = attribute((await open("xl/workbook.xml")).match(/<sheet\b[^>]*>/)?.[0] ?? "", "r:id")
  const link = [...(await open("xl/_rels/workbook.xml.rels")).matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((tag) => attribute(tag, "Id") === id)
  const target = link ? attribute(link, "Target") : "worksheets/sheet1.xml"
  const sheet = await open(target.startsWith("/") ? target.slice(1) : `xl/${target}`)
  if (!sheet) throw new Error("This Excel file could not be read. Save it as .xlsx or CSV and try again.")
  const shared = [...(await open("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]))
  const rows: string[][] = []
  for (const [, body] of sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row: string[] = []
    for (const [, head, inner = ""] of (body ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const column = [...(attribute(head, "r").match(/^[A-Z]+/)?.[0] ?? "")].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1
      const place = column >= 0 ? column : row.length
      if (place > 200) continue
      while (row.length < place) row.push("")
      const raw = decodeXml(inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1] ?? ""), type = attribute(head, "t")
      row[place] = (type === "s" ? shared[Number(raw)] ?? "" : type === "inlineStr" ? textOf(inner) : raw).trim()
    }
    if (row.some(Boolean)) rows.push(row)
  }
  return rows
}
