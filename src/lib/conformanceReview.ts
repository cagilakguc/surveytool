import type { ReviewView } from "./conformanceIntent"
import type { PavementDesignResult, PavementDesignRow } from "./pavementDesign"
import { csvCell } from "./surveyReports"

export function reviewPoints(result: PavementDesignResult, view: ReviewView) {
  let pass = 0, high = 0, low = 0, unassessed = 0, outside = 0
  let lowest: PavementDesignRow | null = null, highest: PavementDesignRow | null = null
  const rows: PavementDesignRow[] = []
  for (const row of result.rows) {
    const status = row.status
    const fail = status === "HIGH" || status === "LOW"
    const missing = !fail && status !== "PASS"
    if (status === "HIGH" && row.differenceMm !== null && (highest?.differenceMm == null || row.differenceMm > highest.differenceMm)) highest = row
    if (status === "LOW" && row.differenceMm !== null && (lowest?.differenceMm == null || row.differenceMm < lowest.differenceMm)) lowest = row
    if (status === "PASS") pass++
    else if (status === "HIGH") high++
    else if (status === "LOW") low++
    else {
      unassessed++
      if (status === "OUTSIDE") outside++
    }
    if (view === "all" || (view === "review" && status !== "PASS") ||
        (view === "fail" && fail) || (view === "unassessed" && missing) ||
        status === view.toUpperCase()) rows.push(row)
  }
  return { pass, high, low, unassessed, outside, highest, lowest, rows }
}

export function reviewCsv(rows: PavementDesignRow[]) {
  // Reuse the app's quoting and spreadsheet formula escaping. Emit a flat point list.
  const columns = ["Point ID","Easting","Northing","Asbuilt RL","Code","FSL RL","Delta (mm)","Status","Chainage (m)","Offset (+L/-R, m)"]
  const data = rows.map(p=>[p.id,p.easting,p.northing,p.elevation,p.code,p.designLevel,p.differenceMm===null?null:Number(p.differenceMm.toFixed(6)),p.status,p.chainage,p.offset])
  return "\uFEFF" + [columns, ...data].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n"
}
