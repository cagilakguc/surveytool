import { useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { ArrowLeft, Download, Save, Upload } from "lucide-react"
import { useTranslation } from "../i18n/language"
import PageSeo from "../components/PageSeo"
import LineworkPreview from "../components/LineworkPreview"
import { defaultLidSize, defaultLineGap, defaultLineRule, exampleLinePoints, featureVertices, listLineCodes, pointLineCodes, splitLineCode } from "../lib/autoLinework"
import type { LineEdit, LineFeature, LineIssue, LinePoint, LineRule, LineRules, LineShape } from "../lib/autoLinework"
import { decodeArchive, parseArchive } from "../lib/lineworkArchive"
import { decodeJobXml, parseJobXml } from "../lib/jobXml"
import { createPointDxf } from "../lib/pointDxf"
import type { DxfLinework } from "../lib/pointDxf"
import { guessLineColumns, readLinePoints } from "../lib/lineworkFile"
import type { LineColumns } from "../lib/lineworkFile"
import { codeListTemplate, createSetup, parseCodeRows, readSetup } from "../lib/lineworkCodeList"
import { parseFxl } from "../lib/lineworkFxl"
import { cadColour, parseMapFile } from "../lib/lineworkMapFile"
import type { CodeMap } from "../lib/lineworkMapFile"
import { parsePointFileText } from "../lib/pointFile"
import { downloadReportBlob } from "../lib/surveyReports"
import { readXlsxRows } from "../lib/xlsxRows"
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
  const [fixed, setFixed] = useState<{ points: LinePoint[]; skipped: number; codes?: CodeMap["codes"] } | null>(null)
  const [custom, setCustom] = useState<LineRules>(savedRules), [map, setMap] = useState<CodeMap | null>(savedMap), [multiple, setMultiple] = useState(false)
  const [edits, setEdits] = useState<LineEdit[]>([]), [search, setSearch] = useState(""), [codeError, setCodeError] = useState("")
  const [drawn, setDrawn] = useState<{ points: LinePoint[]; features: LineFeature[]; issues: LineIssue[] } | null>(null)
  const [layers, setLayers] = useState<"base" | "string">("base"), [flat, setFlat] = useState(false), [withPoints, setWithPoints] = useState(true), [withIds, setWithIds] = useState(true)
  const worker = useRef<Worker | null>(null), request = useRef(0), sent = useRef<LinePoint[] | null>(null)

  const codeOptions = useMemo(() => ({ multiple, known: new Set(Object.keys(map?.codes ?? {})), control: map?.control }), [map, multiple])
  const loaded = useMemo(() => fixed ?? (table ? readLinePoints(table.rows, table.header, table.columns) : null), [fixed, table])
  const points = loaded?.points ?? null
  const codes = useMemo(() => points ? listLineCodes(points, codeOptions) : [], [points, codeOptions])
  const rules = useMemo<LineRules>(() => Object.fromEntries(codes.map(({ base }) => [base, custom[base] ?? map?.codes[base]?.rule ?? fixed?.codes?.[base]?.rule ?? defaultLineRule(base)])), [codes, custom, map, fixed])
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
    worker.current.postMessage({ id, rules, ...codeOptions, edits, points: sent.current === points ? undefined : points })
    sent.current = points
  }, [points, rules, codeOptions, edits])
  const current = drawn && drawn.points === points ? drawn : null

  function reset(name: string) { setFileName(name); setError(""); setTable(null); setFixed(null); setEdits([]); setDrawn(null) }
  async function openFile(file: File) {
    reset(file.name)
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error("Choose a file smaller than 50 MB.")
      if (/\.12daz?$/i.test(file.name)) setFixed(parseArchive(await decodeArchive(await file.arrayBuffer())))
      else if (/\.(jxl|xml)$/i.test(file.name)) {
        const job = parseJobXml(decodeJobXml(await file.arrayBuffer()), file.name)
        setFixed({ points: job.points.map(({ id, easting, northing, elevation, code }) => ({ id, easting, northing, elevation, code })), skipped: job.omittedCount })
      } else {
        const { rows } = parsePointFileText(await file.text())
        if (!rows.length || Math.max(...rows.slice(0, 20).map((row) => row.length)) < 4) throw new Error("The file needs point ID, northing, easting and code columns.")
        setTable({ rows, ...guessLineColumns(rows) })
      }
      trackToolAction("auto_linework", "import_complete", { source: "upload", format: /\.12daz?$/i.test(file.name) ? "12da" : /\.(jxl|xml)$/i.test(file.name) ? "jxl" : "csv" })
    } catch (caught) { setError(caught instanceof Error ? caught.message : "The file could not be read.") }
  }
  const ruleFor = (base: string) => custom[base] ?? map?.codes[base]?.rule ?? fixed?.codes?.[base]?.rule ?? defaultLineRule(base)
  function changeRule(base: string, change: Partial<LineRule>) {
    const before = ruleFor(base), next = { ...before, ...change }
    const small = (shape: LineShape) => shape === "circle" || shape === "rectangle"
    if (change.shape && small(change.shape) !== small(before.shape)) next.gap = small(change.shape) ? defaultLidSize : defaultLineGap
    const all = { ...custom, [base]: next }
    setCustom(all)
    store(rulesKey, all)
  }
  function applyCodes(list: CodeMap, replaceAll: boolean) {
    // Only FXL files define start, end and close codes, so a map file opened later keeps them.
    const next = { ...list, control: list.control ?? (replaceAll ? undefined : map?.control) }
    // The new list takes over for its own codes; choices for other codes stay.
    const kept = replaceAll ? {} : Object.fromEntries(Object.entries(custom).filter(([base]) => !Object.hasOwn(next.codes, base)))
    setMap(next); setCustom(kept); setEdits([]); setSearch(""); store(mapKey, next); store(rulesKey, kept)
  }
  async function openCodes(file: File) {
    setCodeError("")
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("Choose a file smaller than 20 MB.")
      const buffer = await file.arrayBuffer(), bytes = new Uint8Array(buffer)
      if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error("This is an old .xls file. Save it as .xlsx or CSV and try again.")
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) { applyCodes(parseCodeRows(await readXlsxRows(buffer), file.name), false); return }
      const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8"
      const text = new TextDecoder(encoding).decode(bytes).trim()
      if (text.startsWith("{")) { const setup = readSetup(text, file.name); applyCodes(setup.map, true); setMultiple(setup.multiple); setLayers(setup.layers) }
      else if (/\.fxl$/i.test(file.name) || /<FeatureCodingDefinitions\b/.test(text.slice(0, 5000))) applyCodes(parseFxl(text, file.name), false)
      else if (text.startsWith("<") || /\.mapfile$/i.test(file.name)) applyCodes(parseMapFile(text, file.name), false)
      else if (!text) throw new Error("This file is empty.")
      else applyCodes(parseCodeRows(parsePointFileText(text).rows, file.name), false)
    } catch (caught) { setCodeError(caught instanceof Error ? caught.message : "The file could not be read.") }
  }
  function saveSetup() {
    const name = (map?.fileName ?? "").replace(/\.[^.]+$/, "").replace(/-setup$/, "").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 80) || "linework"
    downloadReportBlob(createSetup(map, custom, multiple, layers), "application/json", `${name}-setup.json`)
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
      const colour = cadColour(map?.codes[base]?.colour ?? fixed?.codes?.[base]?.colour)
      if (colour) for (const name of layers === "base" ? [base] : strings) layerColours[name] = colour
    }
    const content = createPointDxf(current.points.map((point, i) => {
      const first = pointLineCodes(point.code, codeOptions)[0]
      return { rowNumber: i + 1, pointId: point.id, easting: point.easting, northing: point.northing, elevation: point.elevation, code: point.code, valid: true, layer: first && (layers === "base" ? first.base : first.key) }
    }), { includePoint: withPoints, includePointId: withIds, includeElevation: false, includeCode: false, layerByCode: true, textHeight: .25 }, { flatten: flat, linework, layerColours })
    const name = fileName.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 100) || "survey"
    downloadReportBlob(content, "application/dxf", `${name}-linework.dxf`)
    trackToolAction("auto_linework", "export_prepared", { format: "dxf" })
  }
  const missing = map ? bases.filter((base) => !Object.hasOwn(map.codes, base)) : []
  const listed = useMemo(() => { const term = search.trim().toLowerCase(); return Object.values(map?.codes ?? {}).filter((code) => !term || code.key.toLowerCase().includes(term) || code.name.toLowerCase().includes(term)) }, [map, search])
  const columnTotal = table ? Math.max(...table.rows.slice(0, 20).map((row) => row.length)) : 0
  const count = (kind: LineFeature["kind"]) => current?.features.filter((feature) => feature.kind === kind).length ?? 0

  return <div className="relative z-10 min-h-screen px-5 py-16 md:px-8 md:py-24">
    <PageSeo title={tr("Auto Linework from Survey Codes | SurveyTool.io")} description={tr("Join coded survey points into strings, outlines, circles and rectangles in any pickup order, then download a 3D DXF.")} canonicalUrl="https://www.surveytool.io/tools/auto-linework" />
    <div className="mx-auto max-w-6xl">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 hover:text-cyan-300"><ArrowLeft size={18} />{tr("Back to home")}</Link>
      <header className="my-10"><h1 className="text-4xl font-bold md:text-5xl">{tr("Auto Linework")}</h1><p className="mt-4 max-w-3xl leading-7 text-slate-400">{tr("Join coded shots into lines, outlines and circles, even when they were picked up out of order. Files stay on this device.")}</p></header>
      <section className="rounded-3xl border border-white/15 bg-white/5 p-5 md:p-8">
        <h2 className="text-xl font-semibold">{tr("1. Upload your code list")}</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">{tr("The list says what each code draws. It is remembered on this device, so you only do this once. You can skip it and choose for each code later.")}</p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-3 rounded-full bg-cyan-400 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-300"><Upload size={20} />{map ? tr("Change code list") : tr("Choose code list")}<input aria-label={tr("Code list file")} type="file" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void openCodes(file) }} /></label>
          <button type="button" onClick={() => downloadReportBlob(codeListTemplate, "text/csv;charset=utf-8", "code-list-template.csv")} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 text-sm font-semibold text-slate-300"><Download size={18} />{tr("Download template")}</button>
          {(map || Object.keys(custom).length > 0) && <button type="button" onClick={saveSetup} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 text-sm font-semibold text-slate-300"><Save size={18} />{tr("Save setup to share")}</button>}
        </div>
        <p className="mt-3 text-sm text-slate-400">{tr("Trimble FXL, 12d map file (XML), Excel (.xlsx), CSV, or a saved setup file.")}</p>
        {codeError && <p role="alert" className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm leading-6 text-amber-200">{tr(codeError)}</p>}
        {map && <>
          <p role="status" className="mt-4 break-words text-sm text-cyan-200">{map.fileName} · {Object.keys(map.codes).length} {tr("codes")} <button type="button" onClick={() => { setMap(null); setEdits([]); store(mapKey, null) }} className="ml-2 text-slate-400 underline">{tr("Remove")}</button></p>
          {map.control && map.control.start.length + map.control.end.length + map.control.close.length > 0 && <p className="mt-2 break-words text-sm text-slate-300">{tr("Field codes used for lines:")} {([["start", "start"], ["end", "end"], ["close", "close"]] as const).filter(([kind]) => map.control![kind].length).map(([kind, label]) => `${map.control![kind].join(", ")} = ${tr(label)}`).join(" · ")}</p>}
          {map.control && map.control.other.length > 0 && <p className="mt-2 break-words text-sm text-amber-200">{tr("These field codes are ignored for now:")} {map.control.other.join(", ")}</p>}
          {map.unclear && map.unclear.length > 0 && <p className="mt-2 break-words text-sm text-amber-200">{tr("The Draw column was not understood for these codes, so check them:")} {map.unclear.slice(0, 20).join(", ")}{map.unclear.length > 20 ? "…" : ""}</p>}
          {map.repeated && map.repeated.length > 0 && <p className="mt-2 break-words text-sm text-amber-200">{tr("These codes are listed more than once. The first one is used:")} {map.repeated.slice(0, 20).join(", ")}{map.repeated.length > 20 ? "…" : ""}</p>}
          <details className="mt-4 rounded-xl border border-white/10 p-4"><summary className="cursor-pointer text-sm font-semibold text-slate-200">{tr("Check the codes")}</summary>
            <input aria-label={tr("Search codes")} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tr("Search code or name")} className={`${field} mt-4`} />
            <div className="mt-4 max-h-[32rem] space-y-3 overflow-y-auto">{listed.slice(0, 300).map((code) => <CodeRow key={code.key} base={code.key} name={code.name} rule={ruleFor(code.key)} onChange={changeRule} />)}</div>
            {!listed.length && <p className="mt-3 text-sm text-slate-400">{tr("No codes match.")}</p>}
            {listed.length > 300 && <p className="mt-3 text-sm text-slate-400">{tr("Showing the first 300. Search to find the rest.")}</p>}
          </details></>}
      </section>
      <section className={card}>
        <h2 className="text-xl font-semibold">{tr("2. Open your points")}</h2>
        <div className="mt-5 flex flex-wrap items-center gap-4"><label className="inline-flex cursor-pointer items-center gap-3 rounded-full bg-cyan-400 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-300"><Upload size={20} />{tr("Choose CSV, TXT, JXL or 12da")}<input aria-label={tr("Coded point file")} type="file" accept=".csv,.txt,.jxl,.xml,.12da,.12daz" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void openFile(file) }} /></label>
          <button type="button" onClick={() => { reset("example"); setFixed({ points: exampleLinePoints(), skipped: 0 }); trackToolAction("auto_linework", "demo_open", { source: "demo" }) }} className="rounded-full border border-white/20 px-5 py-3 text-sm font-semibold text-slate-300">{tr("Load example")}</button></div>
        <p className="mt-4 text-sm leading-6 text-slate-400">{tr("Shots with the same full code are joined together. RKL and RKL1 are two separate strings of the same feature.")}</p>
        {table && <><div className="mt-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">{columnNames.map(([key, name]) => <label key={key} className="space-y-2 text-sm text-slate-300"><span>{tr(name)}</span><select value={table.columns[key]} onChange={(event) => { setTable({ ...table, columns: { ...table.columns, [key]: Number(event.target.value) } }); setEdits([]) }} className={field}>{key === "elevation" && <option value={-1}>{tr("Not included")}</option>}{Array.from({ length: columnTotal }, (_, i) => <option key={i} value={i}>{i + 1}: {table.header ? table.rows[0][i] : table.rows[0][i]?.slice(0, 18)}</option>)}</select></label>)}</div>
          <label className="mt-3 flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={table.header} onChange={(event) => { setTable({ ...table, header: event.target.checked }); setEdits([]) }} />{tr("First row is a heading")}</label></>}
        {loaded && <p role="status" className="mt-4 break-words text-sm text-cyan-200">{fileName} · {loaded.points.length.toLocaleString()} {tr("points")}{loaded.skipped > 0 && <span className="text-amber-200"> · {loaded.skipped.toLocaleString()} {tr("rows skipped")}</span>}</p>}
        {table && <p className="mt-2 text-sm text-slate-400">{tr("Check that Northing and Easting are the right way round, or the drawing will be mirrored.")}</p>}
      </section>
      {error && <p role="alert" className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/10 p-4 leading-6 text-amber-200">{tr(error)}</p>}
      {points && points.length > 0 && <>
        <section className={card}><h2 className="text-xl font-semibold">{tr("3. Check what each code draws")}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">{tr("Your choices are remembered on this device for the next job.")}</p>
          {missing.length > 0 && <p className="mt-3 break-words rounded-xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-200">{tr("Not in your code list:")} {missing.slice(0, 20).join(", ")}{missing.length > 20 ? "…" : ""}</p>}
          {!codes.length && <p className="mt-4 text-sm text-amber-200">{tr("No codes were found. Check the Feature Code column.")}</p>}
          <div className="mt-5 max-h-[32rem] space-y-3 overflow-y-auto">{codes.map(({ base, strings, count: shots }) => <CodeRow key={base} base={base} name={map ? map.codes[base]?.name ?? null : undefined} rule={rules[base]} shots={shots} strings={strings} onChange={changeRule} />)}</div>
          <label className="mt-4 flex items-start gap-2 text-sm text-slate-300"><input type="checkbox" className="mt-1" checked={multiple} onChange={(event) => { setMultiple(event.target.checked); setEdits([]) }} />{tr("One shot can carry several codes separated by spaces, such as RKL1 FP2")}</label>
        </section>
        <section className={card}><h2 className="text-xl font-semibold">{tr("4. Check and fix the lines")}</h2>
          {current ? <><p className="mt-2 text-sm text-slate-300">{count("line")} {tr("lines")} · {count("circle")} {tr("circles")} · {count("rectangle")} {tr("rectangles")}</p>
            {codes.length > 0 && Object.values(rules).every((rule) => rule.shape === "points") && <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-200">{tr("Every code in this file is set to points only, so no lines are drawn. Change Draw as above if you want lines.")}</p>}
            <LineworkPreview points={current.points} features={current.features} bases={bases} edits={edits} onEdits={setEdits} keyOf={(index) => pointLineCodes(current.points[index].code, codeOptions)[0]?.key ?? splitLineCode("JOINED").key} />
            {current.issues.length > 0 && <details open className="mt-4 rounded-xl border border-amber-400/20 p-4 text-sm"><summary className="cursor-pointer text-amber-200">{current.issues.length} {tr("to check")}</summary><ul className="mt-3 max-h-60 space-y-2 overflow-y-auto text-slate-300">{current.issues.slice(0, 100).map((issue, i) => <li key={i} className="break-words"><b>{issue.key}</b> {issue.pointIds.slice(0, 8).join(", ")}{issue.pointIds.length > 8 ? "…" : ""}: {tr(issue.message)}</li>)}</ul></details>}</> : <p role="status" className="mt-4 text-cyan-200">{tr("Drawing lines…")}</p>}
        </section>
        <section className={card}><h2 className="text-xl font-semibold">{tr("5. Download the drawing")}</h2>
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

/** name: undefined without a code list, null when the list does not have this code. */
function CodeRow({ base, name, rule, shots, strings = [], onChange }: { base: string; name?: string | null; rule: LineRule; shots?: number; strings?: string[]; onChange: (base: string, change: Partial<LineRule>) => void }) {
  const tr = useTranslation()
  const round = rule.shape === "circle" || rule.shape === "rectangle"
  return <div className="grid grid-cols-2 items-end gap-3 rounded-2xl border border-white/10 bg-slate-950/40 p-4 md:grid-cols-4">
    <div className="col-span-2 min-w-0 md:col-span-1"><p className="break-words font-semibold">{base}</p>{name !== undefined && <p className={`break-words text-xs ${name ? "text-cyan-200" : "text-amber-200"}`}>{name ?? tr("Not in your code list")}</p>}{shots !== undefined && <p className="truncate text-xs text-slate-400" title={strings.join(", ")}>{shots} {tr("shots")} · {strings.slice(0, 6).join(", ")}{strings.length > 6 ? "…" : ""}</p>}</div>
    <label className="space-y-1 text-xs text-slate-400"><span>{tr("Draw as")}</span><select aria-label={`${base} ${tr("Draw as")}`} value={rule.shape} onChange={(event) => onChange(base, { shape: event.target.value as LineShape })} className={field}>{shapes.map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}</select></label>
    {rule.shape !== "points" && <label className="space-y-1 text-xs text-slate-400"><span>{rule.shape === "circle" ? tr("Largest diameter (m)") : tr("Largest gap (m)")}</span><input key={`${rule.shape}${rule.gap}`} aria-label={`${base} ${tr("Largest gap (m)")}`} type="number" inputMode="decimal" min="0.1" step="any" defaultValue={rule.gap} onBlur={(event) => { const gap = Number(event.target.value); if (gap > 0 && gap !== rule.gap) onChange(base, { gap }); else event.target.value = String(rule.gap) }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur() }} className={field} /></label>}
    {rule.shape !== "points" && !round && <label className="col-span-2 space-y-1 text-xs text-slate-400 md:col-span-1"><span>{tr("Join order")}</span><select value={rule.order} onChange={(event) => onChange(base, { order: event.target.value as LineRule["order"] })} className={field}><option value="shortest">{tr("Work it out")}</option><option value="surveyed">{tr("As picked up")}</option></select></label>}
  </div>
}
