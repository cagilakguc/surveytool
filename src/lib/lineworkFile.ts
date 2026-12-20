import type { LinePoint } from "./autoLinework"
export type LineColumns = { id: number; northing: number; easting: number; elevation: number; code: number }
const number = (value: string | undefined) => value?.trim() ? Number(value) : NaN

/** Finds columns from headings, or from the values when there are none. */
export function guessLineColumns(rows: string[][]): { header: boolean; columns: LineColumns } {
  const head = (rows[0] ?? []).map((cell) => cell.trim().toLowerCase())
  const find = (pattern: RegExp) => head.findIndex((cell) => pattern.test(cell))
  const northing = find(/^(n|y|north|northing|kuzey)\b/), easting = find(/^(e|x|east|easting|dogu|doğu)\b/)
  if (northing >= 0 && easting >= 0 && rows.length > 1 && !Number.isFinite(number(rows[0][northing]))) {
    const elevation = find(/^(z|rl|h|elev|elevation|height|level|kot)\b/), code = find(/code|feature|desc|kod/)
    return { header: true, columns: { id: Math.max(0, find(/^(point|pt|id|name|no|nokta)/)), northing, easting, elevation, code: code >= 0 ? code : head.length - 1 } }
  }
  const header = rows.length > 1 && !Number.isFinite(number(rows[0][1])) && Number.isFinite(number(rows[1][1]))
  const body = rows.slice(header ? 1 : 0, 200), middle = (column: number) => {
    const values = body.map((row) => Math.abs(number(row[column]))).filter(Number.isFinite).sort((a, b) => a - b)
    return values[values.length >> 1] ?? 0
  }
  const width = Math.max(...body.map((row) => row.length))
  // In New Zealand grids the northing is the larger value. Without a clear difference keep the Trimble P,N,E,Z,code order.
  const swapped = middle(2) > middle(1) * 1.2
  return { header, columns: { id: 0, northing: swapped ? 2 : 1, easting: swapped ? 1 : 2, elevation: width > 4 ? 3 : -1, code: Math.min(width - 1, width > 4 ? 4 : 3) } }
}

export function readLinePoints(rows: string[][], header: boolean, columns: LineColumns) {
  const points: LinePoint[] = []
  let skipped = 0
  for (const row of header ? rows.slice(1) : rows) {
    const easting = number(row[columns.easting]), northing = number(row[columns.northing]), elevation = number(row[columns.elevation])
    if (!Number.isFinite(easting) || !Number.isFinite(northing)) { skipped++; continue }
    points.push({ id: row[columns.id]?.trim() || String(points.length + 1), easting, northing, elevation: Number.isFinite(elevation) ? elevation : null, code: row[columns.code]?.trim() ?? "" })
  }
  return { points, skipped }
}
