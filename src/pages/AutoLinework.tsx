import { useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { ArrowLeft, Download, Upload } from "lucide-react"
import { useTranslation } from "../i18n/language"
import PageSeo from "../components/PageSeo"
import LineworkPreview from "../components/LineworkPreview"
import { defaultLidSize, defaultLineGap, defaultLineRule, exampleLinePoints, featureVertices, listLineCodes, pointLineCodes, splitLineCode } from "../lib/autoLinework"
import type { LineEdit, LineFeature, LineIssue, LinePoint, LineRule, LineRules, LineShape } from "../lib/autoLinework"
import { decodeJobXml, parseJobXml } from "../lib/jobXml"
import { createPointDxf } from "../lib/pointDxf"
import type { DxfLinework } from "../lib/pointDxf"
import { guessLineColumns, readLinePoints } from "../lib/lineworkFile"
import type { LineColumns } from "../lib/lineworkFile"
import { cadColour, parseMapFile } from "../lib/lineworkMapFile"
import type { CodeMap } from "../lib/lineworkMapFile"
import { parsePointFileText } from "../lib/pointFile"
import { downloadReportBlob } from "../lib/surveyReports"
import { trackToolAction } from "../lib/toolUsage"

const field = "w-full rounded-xl border border-white/15 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus:border-cyan-300"
const card = "mt-6 rounded-3xl border border-white/10 bg-white/5 p-5 md:p-6"
const rulesKey = "surveytool-linework-rules-v1"
const mapKey = "surveytool-linework-map-v1"
const shapes: [LineShape, string][] = [["auto", "Auto: line or outline"], ["open", "Line"], ["closed", "Closed outline"], ["circle", "Circle"], ["rectangle", "Rectangle"], ["points", "Points only"]]
const columnNames: [keyof LineColumns, string][] = [["id", "Point ID"], ["northing", "Northing"], ["easting", "Easting"], ["elevation", "Elevation"], ["code", "Feature Code"]]

function savedRules(): LineRules {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(rulesKey) ?? "{}")
    if (!value || typeof value !== "object") return {}
    return Object.fromEntries(Object.entries(value as LineRules).filter(([, rule]) => rule && shapes.some(([shape]) => shape === rule.shape) && rule.gap > 0 && ["shortest", "surveyed"].includes(rule.order)))
  } catch { return {} }
}

function savedMap(): CodeMap | null {
  try {
    const value = JSON.parse(localStorage.getItem(mapKey) ?? "null") as CodeMap | null
    return value && typeof value.fileName === "string" && value.codes && Object.values(value.codes).every((code) => code?.name && code.rule?.gap > 0) ? value : null
  } catch { return null }
}
function store(key: string, value: unknown) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)) } catch { /* Keep the choice for this visit. */ }
}

export default function AutoLinework() {
  const tr = useTranslation()
  const [fileName, setFileName] = useState(""), [error, setError] = useState("")
  const [table, setTable] = useState<{ rows: string[][]; header: boolean; columns: LineColumns } | null>(null)
  const [fixed, setFixed] = useState<{ points: LinePoint[]; skipped: number } | null>(null)
  const [custom, setCustom] = useState<LineRules>(savedRules), [map, setMap] = useState<CodeMap | null>(savedMap), [multiple, setMultiple] = useState(false)
  const [edits, setEdits] = useState<LineEdit[]>([])
  const [drawn, setDrawn] = useState<{ points: LinePoint[]; features: LineFeature[]; issues: LineIssue[] } | null>(null)
  const [layers, setLayers] = useState<"base" | "string">("base"), [flat, setFlat] = useState(false), [withPoints, setWithPoints] = useState(true), [withIds, setWithIds] = useState(true)
  const worker = useRef<Worker | null>(null), request = useRef(0), sent = useRef<LinePoint[] | null>(null)

  const loaded = useMemo(() => fixed ?? (table ? readLinePoints(table.rows, table.header, table.columns) : null), [fixed, table])
  const points = loaded?.points ?? null
  const codes = useMemo(() => points ? listLineCodes(points, multiple) : [], [points, multiple])
  const rules = useMemo<LineRules>(() => Object.fromEntries(codes.map(({ base }) => [base, custom[base] ?? map?.codes[base]?.rule ?? defaultLineRule(base)])), [codes, custom, map])
  const bases = useMemo(() => codes.map(({ base }) => base), [codes])

  useEffect(() => () => { worker.current?.terminate(); worker.current = null; sent.current = null }, [])
  useEffect(() => {
    if (!points?.length) return
    const id = ++request.current
    if (!worker.current) worker.current = new Worker(new URL("../workers/autoLinework.worker.ts", import.meta.url), { type: "module" })
    worker.current.onmessage = ({ data }) => {
      if (data.id !== request.current) return
      if (data.error) setError(data.error)
      else setDrawn({ points, ...data.result })
    }
    worker.current.onerror = () => setError("The lines could not be drawn.")
    worker.current.postMessage({ id, rules, multiple, edits, points: sent.current === points ? undefined : points })
    sent.current = points
  }, [points, rules, multiple, edits])
  const current = drawn && drawn.points === points ? drawn : null

  function reset(name: string) { setFileName(name); setError(""); setTable(null); setFixed(null); setEdits([]); setDrawn(null) }
  async function openFile(file: File) {
    reset(file.name)
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error("Choose a file smaller than 50 MB.")
      if (/\.(jxl|xml)$/i.test(file.name)) {
        const job = parseJobXml(decodeJobXml(await file.arrayBuffer()), file.name)
        setFixed({ points: job.points.map(({ id, easting, northing, elevation, code }) => ({ id, easting, northing, elevation, code })), skipped: job.omittedCount })
      } else {
        const { rows } = parsePointFileText(await file.text())
        if (!rows.length || Math.max(...rows.slice(0, 20).map((row) => row.length)) < 4) throw new Error("The file needs point ID, northing, easting and code columns.")
        setTable({ rows, ...guessLineColumns(rows) })
      }
      trackToolAction("auto_linework", "import_complete", { source: "upload", format: /\.(jxl|xml)$/i.test(file.name) ? "jxl" : "csv" })
    } catch (caught) { setError(caught instanceof Error ? caught.message : "The file could not be read.") }
  }
  function changeRule(base: string, change: Partial<LineRule>) {
    const before = rules[base], next = { ...before, ...change }
    const small = (shape: LineShape) => shape === "circle" || shape === "rectangle"
    if (change.shape && small(change.shape) !== small(before.shape)) next.gap = small(change.shape) ? defaultLidSize : defaultLineGap
    const all = { ...custom, [base]: next }
    setCustom(all)
    store(rulesKey, all)
  }
  async function openMap(file: File) {
    setError("")
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("Choose a file smaller than 20 MB.")
      const bytes = new Uint8Array(await file.arrayBuffer())
      const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8"
      const next = parseMapFile(new TextDecoder(encoding).decode(bytes), file.name)
      // The map file takes over for its own codes; choices for other codes stay.
      const kept = Object.fromEntries(Object.entries(custom).filter(([base]) => !next.codes[base]))
      setMap(next); setCustom(kept); setEdits([]); store(mapKey, next); store(rulesKey, kept)
    } catch (caught) { setError(caught instanceof Error ? caught.message : "The file could not be read.") }
  }
  const noHeight = current?.features.some((feature) => feature.kind === "circle" ? feature.centre.elevation === null : featureVertices(feature, current.points).some((v) => v.elevation === null)) ?? false
  function exportDxf() {
    if (!current) return
    const layer = (feature: LineFeature) => layers === "base" ? feature.base : feature.key
    const linework = current.features.map((feature): DxfLinework => feature.kind === "circle"
      ? { kind: "circle", layer: layer(feature), centre: feature.centre, radius: feature.radius }
      : { kind: "polyline", layer: layer(feature), vertices: featureVertices(feature, current.points), closed: feature.kind === "rectangle" || feature.closed })
    const layerColours: Record<string, number> = {}
    for (const { base, strings } of codes) {
      const colour = cadColour(map?.codes[base]?.colour)
      if (colour) for (const name of layers === "base" ? [base] : strings) layerColours[name] = colour
    }
    const content = createPointDxf(current.points.map((point, i) => {
      const first = pointLineCodes(point.code, multiple)[0]
      return { rowNumber: i + 1, pointId: point.id, easting: point.easting, northing: point.northing, elevation: point.elevation, code: point.code, valid: true, layer: first && (layers === "base" ? first.base : first.key) }
    }), { includePoint: withPoints, includePointId: withIds, includeElevation: false, includeCode: false, layerByCode: true, textHeight: .25 }, { flatten: flat, linework, layerColours })
    const name = fileName.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 100) || "survey"
    downloadReportBlob(content, "application/dxf", `${name}-linework.dxf`)
    trackToolAction("auto_linework", "export_prepared", { format: "dxf" })
  }
  const columnTotal = table ? Math.max(...table.rows.slice(0, 20).map((row) => row.length)) : 0
  const count = (kind: LineFeature["kind"]) => current?.features.filter((feature) => feature.kind === kind).length ?? 0

  return <div className="relative z-10 min-h-screen px-5 py-16 md:px-8 md:py-24">
    <PageSeo title={tr("Auto Linework from Survey Codes | SurveyTool.io")} description={tr("Join coded survey points into strings, outlines, circles and rectangles in any pickup order, then download a 3D DXF.")} canonicalUrl="https://www.surveytool.io/tools/auto-linework" />
    <div className="mx-auto max-w-6xl">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 hover:text-cyan-300"><ArrowLeft size={18} />{tr("Back to home")}</Link>
      <header className="my-10"><h1 className="text-4xl font-bold md:text-5xl">{tr("Auto Linework")}</h1><p className="mt-4 max-w-3xl leading-7 text-slate-400">{tr("Join coded shots into lines, outlines and circles, even when they were picked up out of order. Files stay on this device.")}</p></header>
      <section className="rounded-3xl border border-white/15 bg-white/5 p-5 md:p-8">
        <h2 className="text-xl font-semibold">{tr("1. Open your points")}</h2>
        <div className="mt-5 flex flex-wrap items-center gap-4"><label className="inline-flex cursor-pointer items-center gap-3 rounded-full bg-cyan-400 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-300"><Upload size={20} />{tr("Choose CSV, TXT or JXL")}<input aria-label={tr("Coded point file")} type="file" accept=".csv,.txt,.jxl,.xml" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void openFile(file) }} /></label>
          <button type="button" onClick={() => { reset("example"); setFixed({ points: exampleLinePoints(), skipped: 0 }); trackToolAction("auto_linework", "demo_open", { source: "demo" }) }} className="rounded-full border border-white/20 px-5 py-3 text-sm font-semibold text-slate-300">{tr("Load example")}</button></div>
        <p className="mt-4 text-sm leading-6 text-slate-400">{tr("Shots with the same full code are joined together. RKL and RKL1 are two separate strings of the same feature.")}</p>
        {table && <><div className="mt-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">{columnNames.map(([key, name]) => <label key={key} className="space-y-2 text-sm text-slate-300"><span>{tr(name)}</span><select value={table.columns[key]} onChange={(event) => { setTable({ ...table, columns: { ...table.columns, [key]: Number(event.target.value) } }); setEdits([]) }} className={field}>{key === "elevation" && <option value={-1}>{tr("Not included")}</option>}{Array.from({ length: columnTotal }, (_, i) => <option key={i} value={i}>{i + 1}: {table.header ? table.rows[0][i] : table.rows[0][i]?.slice(0, 18)}</option>)}</select></label>)}</div>
          <label className="mt-3 flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={table.header} onChange={(event) => { setTable({ ...table, header: event.target.checked }); setEdits([]) }} />{tr("First row is a heading")}</label></>}
        {loaded && <p role="status" className="mt-4 break-words text-sm text-cyan-200">{fileName} · {loaded.points.length.toLocaleString()} {tr("points")}{loaded.skipped > 0 && <span className="text-amber-200"> · {loaded.skipped.toLocaleString()} {tr("rows skipped")}</span>}</p>}
        {table && <p className="mt-2 text-sm text-slate-400">{tr("Check that Northing and Easting are the right way round, or the drawing will be mirrored.")}</p>}
      </section>
      {error && <p role="alert" className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/10 p-4 leading-6 text-amber-200">{tr(error)}</p>}
      {points && points.length > 0 && <>
        <section className={card}><h2 className="text-xl font-semibold">{tr("2. Choose what each code draws")}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">{tr("Your choices are remembered on this device for the next job.")}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3"><label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-cyan-300/40 px-5 py-3 text-sm font-semibold text-cyan-200 hover:bg-cyan-400/10"><Upload size={18} />{map ? tr("Change 12d map file") : tr("Use a 12d map file")}<input aria-label={tr("12d map file")} type="file" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void openMap(file) }} /></label>
            {map && <><span className="min-w-0 break-words text-sm text-slate-300">{map.fileName} · {Object.keys(map.codes).length} {tr("codes")}</span><button type="button" onClick={() => { setMap(null); store(mapKey, null) }} className="text-sm text-slate-400 underline">{tr("Remove")}</button></>}</div>
          <p className="mt-3 text-sm leading-6 text-slate-400">{tr("The map file sets line or point for each code and the layer colours. Circles and small outlines are worked out from the feature names.")}</p>
          {!codes.length && <p className="mt-4 text-sm text-amber-200">{tr("No codes were found. Check the Feature Code column.")}</p>}
          <div className="mt-5 max-h-[32rem] space-y-3 overflow-y-auto">{codes.map(({ base, strings, count: shots }) => { const rule = rules[base], round = rule.shape === "circle" || rule.shape === "rectangle"; return <div key={base} className="grid grid-cols-2 items-end gap-3 rounded-2xl border border-white/10 bg-slate-950/40 p-4 md:grid-cols-4">
            <div className="col-span-2 min-w-0 md:col-span-1"><p className="break-words font-semibold">{base}</p>{map && <p className={`break-words text-xs ${map.codes[base] ? "text-cyan-200" : "text-amber-200"}`}>{map.codes[base]?.name ?? tr("Not in the map file")}</p>}<p className="truncate text-xs text-slate-400" title={strings.join(", ")}>{shots} {tr("shots")} · {strings.slice(0, 6).join(", ")}{strings.length > 6 ? "…" : ""}</p></div>
            <label className="space-y-1 text-xs text-slate-400"><span>{tr("Draw as")}</span><select aria-label={`${base} ${tr("Draw as")}`} value={rule.shape} onChange={(event) => changeRule(base, { shape: event.target.value as LineShape })} className={field}>{shapes.map(([value, name]) => <option key={value} value={value}>{tr(name)}</option>)}</select></label>
            {rule.shape !== "points" && <label className="space-y-1 text-xs text-slate-400"><span>{rule.shape === "circle" ? tr("Largest diameter (m)") : tr("Largest gap (m)")}</span><input key={`${rule.shape}${rule.gap}`} aria-label={`${base} ${tr("Largest gap (m)")}`} type="number" inputMode="decimal" min="0.1" step="any" defaultValue={rule.gap} onBlur={(event) => { const gap = Number(event.target.value); if (gap > 0 && gap !== rule.gap) changeRule(base, { gap }); else event.target.value = String(rule.gap) }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur() }} className={field} /></label>}
            {rule.shape !== "points" && !round && <label className="col-span-2 space-y-1 text-xs text-slate-400 md:col-span-1"><span>{tr("Join order")}</span><select value={rule.order} onChange={(event) => changeRule(base, { order: event.target.value as LineRule["order"] })} className={field}><option value="shortest">{tr("Work it out")}</option><option value="surveyed">{tr("As picked up")}</option></select></label>}
          </div> })}</div>
          <label className="mt-4 flex items-start gap-2 text-sm text-slate-300"><input type="checkbox" className="mt-1" checked={multiple} onChange={(event) => { setMultiple(event.target.checked); setEdits([]) }} />{tr("One shot can carry several codes separated by spaces, such as RKL1 FP2")}</label>
        </section>
        <section className={card}><h2 className="text-xl font-semibold">{tr("3. Check and fix the lines")}</h2>
          {current ? <><p className="mt-2 text-sm text-slate-300">{count("line")} {tr("lines")} · {count("circle")} {tr("circles")} · {count("rectangle")} {tr("rectangles")}</p>
            {codes.length > 0 && Object.values(rules).every((rule) => rule.shape === "points") && <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-200">{tr("Every code in this file is set to points only, so no lines are drawn. Change Draw as above if you want lines.")}</p>}
            <LineworkPreview points={current.points} features={current.features} bases={bases} edits={edits} onEdits={setEdits} keyOf={(index) => pointLineCodes(current.points[index].code, multiple)[0]?.key ?? splitLineCode("JOINED").key} />
            {current.issues.length > 0 && <details open className="mt-4 rounded-xl border border-amber-400/20 p-4 text-sm"><summary className="cursor-pointer text-amber-200">{current.issues.length} {tr("to check")}</summary><ul className="mt-3 max-h-60 space-y-2 overflow-y-auto text-slate-300">{current.issues.slice(0, 100).map((issue, i) => <li key={i} className="break-words"><b>{issue.key}</b> {issue.pointIds.slice(0, 8).join(", ")}{issue.pointIds.length > 8 ? "…" : ""}: {tr(issue.message)}</li>)}</ul></details>}</> : <p role="status" className="mt-4 text-cyan-200">{tr("Drawing lines…")}</p>}
        </section>
        <section className={card}><h2 className="text-xl font-semibold">{tr("4. Download the drawing")}</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="space-y-2 text-sm text-slate-300"><span>{tr("Layers")}</span><select value={layers} onChange={(event) => setLayers(event.target.value as "base" | "string")} className={field}><option value="base">{tr("One layer per feature (RKL)")}</option><option value="string">{tr("One layer per string (RKL, RKL1)")}</option></select></label>
            <label className="space-y-2 text-sm text-slate-300"><span>{tr("Drawing elevations")}</span><select value={flat ? "2d" : "3d"} onChange={(event) => setFlat(event.target.value === "2d")} className={field}><option value="3d">{tr("3D, using point heights")}</option><option value="2d">{tr("2D, flat at zero")}</option></select></label></div>
          <div className="mt-4 flex flex-wrap gap-5 text-sm text-slate-300"><label className="flex items-center gap-2"><input type="checkbox" checked={withPoints} onChange={(event) => setWithPoints(event.target.checked)} />{tr("Point markers")}</label><label className="flex items-center gap-2"><input type="checkbox" checked={withIds} onChange={(event) => setWithIds(event.target.checked)} />{tr("Point numbers")}</label></div>
          {noHeight && !flat && <p className="mt-4 text-sm text-amber-200">{tr("Some shots have no height and will be drawn at zero. Choose 2D if you do not need heights.")}</p>}
          <button type="button" disabled={!current} onClick={exportDxf} className="mt-5 inline-flex items-center gap-2 rounded-full bg-cyan-400 px-6 py-3 font-semibold text-slate-950 disabled:opacity-40"><Download size={18} />{tr("Download DXF")}</button>
          <p className="mt-4 text-sm leading-6 text-slate-400">{tr("Lines are straight between shots. Coordinates are not changed.")}</p>
        </section>
      </>}
    </div>
  </div>
}
