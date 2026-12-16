import { useTranslation } from "../i18n/language"
import { trackToolAction } from "../lib/toolUsage"
import { assertSectionSettings } from "../lib/sectionOptions"
import ProjectPanel from "../components/ProjectPanel"
import { assertDocument, assertPointLayer, record } from "../lib/projectWorkspace"
import type { SectionSettings } from "../components/LandXmlCrossSection"
import { useEffect, useRef, useState } from "react"
import type { ChangeEvent, DragEvent } from "react"
import {
  ArrowLeft,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  Layers3,
  Route,
  RotateCcw,
  ShieldCheck,
  Upload,
} from "lucide-react"
import { Link } from "react-router-dom"

import LandXmlCrossSection from "../components/LandXmlCrossSection"
import PageSeo from "../components/PageSeo"
import { parseLandXml } from "../lib/landxml"
import type { LandXmlDocument } from "../lib/landxml"
import { countLandXmlGeometry, parseLandXmlFile } from "../lib/landxmlAsync"
import { parseSurveyPointFile } from "../lib/surveyPoints"
import type { SurveyPointLayer } from "../lib/surveyPoints"
import { parseSurveyGeometryFile } from "../lib/surveyGeometry"
import type { SurveyGeometryLayer } from "../lib/surveyGeometry"

const maximumFileSize = 100 * 1024 * 1024
const automaticWorkspaceFaceLimit = 20_000
const maximumWorkspaceFaceLimit = 300_000
const supportedExtensions = ["xml", "landxml", "csv", "txt", "dxf"]

const demoLandXml = `<?xml version="1.0" encoding="UTF-8"?>
<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="2026-07-22">
  <Project name="SurveyTool Cross Section Demo" />
  <Units><Metric linearUnit="meter" /></Units>
  <CoordinateSystem name="NZTM2000" epsgCode="2193" />
  <Surfaces>
    <Surface name="Finished Surface"><Definition surfType="TIN"><Pnts>
      <P id="1">5923000 1755000 12.000</P><P id="2">5923000 1755100 12.300</P>
      <P id="3">5923100 1755100 13.100</P><P id="4">5923100 1755000 12.800</P>
      <P id="5">5923050 1755050 12.550</P>
    </Pnts><Faces><F>1 2 5</F><F>2 3 5</F><F>3 4 5</F><F>4 1 5</F></Faces></Definition></Surface>
    <Surface name="Pavement Bottom"><Definition surfType="TIN"><Pnts>
      <P id="1">5923000 1755000 11.750</P><P id="2">5923000 1755100 12.050</P>
      <P id="3">5923100 1755100 12.850</P><P id="4">5923100 1755000 12.550</P>
      <P id="5">5923050 1755050 12.300</P>
    </Pnts><Faces><F>1 2 5</F><F>2 3 5</F><F>3 4 5</F><F>4 1 5</F></Faces></Definition></Surface>
  </Surfaces>
  <Alignments><Alignment name="Road Centreline" length="113.137" staStart="1200.000">
    <CoordGeom><Line><Start>5923010 1755010</Start><End>5923090 1755090</End></Line></CoordGeom>
  </Alignment></Alignments>
</LandXML>`

const demoAsbuilt: SurveyPointLayer = {
  name: "demo-asbuilt.csv",
  format: "CSV",
  warnings: [],
  points: Array.from({ length: 12 }, (_, station) => [-5, 0, 5].map((offset, index) => {
    const along = station * 10 / Math.SQRT2
    const easting = 1755010 + along - offset / Math.SQRT2
    const northing = 5923010 + along + offset / Math.SQRT2
    return { id: `AB${station + 1}-${index + 1}`, easting, northing, elevation: 12 + (easting - 1755000) * 0.003 + (northing - 5923000) * 0.008 + [0.005, -0.012, 0.015][index], code: "AC20" }
  })).flat(),
}

function extensionOf(fileName: string) {
  return fileName.toLowerCase().split(".").pop() ?? ""
}

function isLandXml(file: File) {
  return ["xml", "landxml"].includes(extensionOf(file.name))
}

function mergeNamedItems<T extends { name: string }>(existing: T[], incoming: T[]) {
  const merged = new Map(existing.map((item) => [item.name, item]))
  incoming.forEach((item) => merged.set(item.name, item))
  return Array.from(merged.values())
}

function mergeDocuments(current: LandXmlDocument | null, incoming: LandXmlDocument): LandXmlDocument {
  if (!current) return incoming

  const cogoPoints = new Map(
    current.cogoPoints.map((point) => [`${point.name}:${point.easting}:${point.northing}`, point]),
  )
  incoming.cogoPoints.forEach((point) => {
    cogoPoints.set(`${point.name}:${point.easting}:${point.northing}`, point)
  })

  return {
    ...current,
    fileName: `${current.fileName} + ${incoming.fileName}`,
    surfaces: mergeNamedItems(current.surfaces, incoming.surfaces),
    alignments: mergeNamedItems(current.alignments, incoming.alignments),
    cogoPoints: Array.from(cogoPoints.values()),
    warnings: Array.from(new Set([...current.warnings, ...incoming.warnings])),
  }
}

export default function CrossSectionTool() {
  const tr = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const pointInputRef = useRef<HTMLInputElement>(null)
  const lineMarkingInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const documentRef = useRef<LandXmlDocument | null>(null)
  const pointLayersRef = useRef<SurveyPointLayer[]>([])
  const [document, setDocument] = useState<LandXmlDocument | null>(null)
  const [pointLayers, setPointLayers] = useState<SurveyPointLayer[]>([])
  const [lineMarking, setLineMarking] = useState<SurveyGeometryLayer | null>(null)
  const [readingLineMarking, setReadingLineMarking] = useState(false)
  const [xmlFiles, setXmlFiles] = useState<string[]>([])
  const [pointFiles, setPointFiles] = useState<string[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [isReading, setIsReading] = useState(false)
  const [progress, setProgress] = useState({ stage: "", percent: 0 })
  const [error, setError] = useState("")
  const [showWorkspace, setShowWorkspace] = useState(false)
  const [sectionSettings,setSectionSettings]=useState<SectionSettings|null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  async function loadFiles(files: File[]) {
    if (files.length === 0) return

    const unsupported = files.find((file) => !supportedExtensions.includes(extensionOf(file.name)))
    if (unsupported) {
      setError(`${unsupported.name} is not supported. Use LandXML/XML, CSV, TXT or ASCII DXF.`)
      return
    }

    const oversized = files.find((file) => file.size > maximumFileSize)
    if (oversized) {
      setError(`${oversized.name} is larger than the 100 MB browser limit.`)
      return
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setIsReading(true)
    setError("")
    setProgress({ stage: "Opening files", percent: 2 })

    const containsXml = files.some(isLandXml)
    if (containsXml) setShowWorkspace(false)

    try {
      let mergedDocument = documentRef.current
      let mergedPointLayers = [...pointLayersRef.current]
      const acceptedXml: string[] = []
      const acceptedPoints: string[] = []

      for (let index = 0; index < files.length; index += 1) {
        const file = files[index]
        const basePercent = (index / files.length) * 100
        const fileShare = 100 / files.length

        if (isLandXml(file)) {
          const parsed = await parseLandXmlFile(file, {
            signal: controller.signal,
            onProgress: (stage, percent) => {
              setProgress({
                stage: `${file.name}: ${stage}`,
                percent: Math.round(basePercent + (percent / 100) * fileShare),
              })
            },
          })
          if (controller.signal.aborted) return
          mergedDocument = mergeDocuments(mergedDocument, parsed)
          acceptedXml.push(file.name)
        } else {
          setProgress({ stage: `${file.name}: reading survey points`, percent: Math.round(basePercent + fileShare * 0.4) })
          const layer = await parseSurveyPointFile(file)
          const layersByName = new Map(mergedPointLayers.map((item) => [item.name, item]))
          layersByName.set(layer.name, layer)
          mergedPointLayers = Array.from(layersByName.values())
          acceptedPoints.push(file.name)
          setProgress({ stage: `${file.name}: ${layer.points.length.toLocaleString("en-NZ")} points`, percent: Math.round(basePercent + fileShare) })
        }
      }

      documentRef.current = mergedDocument
      pointLayersRef.current = mergedPointLayers
      setDocument(mergedDocument)
      setPointLayers(mergedPointLayers)
      setXmlFiles((current) => Array.from(new Set([...current, ...acceptedXml])))
      setPointFiles((current) => Array.from(new Set([...current, ...acceptedPoints])))

      if (containsXml && mergedDocument) {
        const geometry = countLandXmlGeometry(mergedDocument)
        setShowWorkspace(geometry.faces <= automaticWorkspaceFaceLimit)
      } else if (mergedDocument?.surfaces.length && mergedPointLayers.length > 0) {
        setShowWorkspace((current) => current || countLandXmlGeometry(mergedDocument).faces <= automaticWorkspaceFaceLimit)
      }
      trackToolAction("sections", "import_complete", { source: "upload" })
    } catch (caughtError) {
      if (caughtError instanceof DOMException && caughtError.name === "AbortError") return
      setError(caughtError instanceof Error ? caughtError.message : "The selected files could not be opened.")
    } finally {
      if (!controller.signal.aborted) {
        setIsReading(false)
        setProgress({ stage: "", percent: 0 })
      }
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    void loadFiles(Array.from(event.target.files ?? []))
    event.target.value = ""
  }

  async function handleLineMarkingFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    if (!file.name.toLowerCase().endsWith(".dxf") || file.size > maximumFileSize) {
      setError("Choose an ASCII DXF line-marking file no larger than 100 MB.")
      return
    }
    setReadingLineMarking(true)
    setError("")
    try {
      const layer = await parseSurveyGeometryFile(file)
      if (!layer.lines.length && !layer.points.length && !layer.polygons.length) {
        throw new Error("This DXF contains no supported line, polyline or point geometry.")
      }
      setLineMarking(layer)
    } catch (error) {
      setError(error instanceof Error ? error.message : "The line-marking DXF could not be read.")
    } finally {
      setReadingLineMarking(false)
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    void loadFiles(Array.from(event.dataTransfer.files ?? []))
  }

  function loadDemo() {
    setSectionSettings(null)
    abortRef.current?.abort()
    const parsed = parseLandXml(demoLandXml, "cross-section-demo.xml")
    documentRef.current = parsed
    pointLayersRef.current = [demoAsbuilt]
    setDocument(parsed)
    setPointLayers([demoAsbuilt])
    setLineMarking(null)
    setXmlFiles(["cross-section-demo.xml"])
    setPointFiles(["demo-asbuilt.csv"])
    setShowWorkspace(true)
    setIsReading(false)
    setError("")
  }

  function reset() {
    setSectionSettings(null)
    abortRef.current?.abort()
    documentRef.current = null
    pointLayersRef.current = []
    setDocument(null)
    setPointLayers([])
    setLineMarking(null)
    setXmlFiles([])
    setPointFiles([])
    setShowWorkspace(false)
    setIsReading(false)
    setProgress({ stage: "", percent: 0 })
    setError("")
  }

  const hasFiles = Boolean(document) || pointLayers.length > 0
  const geometry = document ? countLandXmlGeometry(document) : { points: 0, faces: 0 }
  const asbuiltPointCount = pointLayers.reduce((sum, layer) => sum + layer.points.length, 0)
  const workspaceIsTooLarge = geometry.faces > maximumWorkspaceFaceLimit

  return (
    <div className="relative z-10 min-h-screen px-6 py-20 md:py-24">
      <PageSeo
        title={tr("Cross Sections from LandXML, CSV, TXT and DXF | SurveyTool.io")}
        description={tr("Combine LandXML surfaces and alignments with CSV, TXT or DXF as-built survey points, then draw cross sections and compare measured levels against TIN surfaces.")}
        canonicalUrl="https://www.surveytool.io/tools/cross-section"
      />

      <div className="mx-auto max-w-7xl">
        <Link to="/" className="mb-10 inline-flex items-center gap-2 text-sm font-semibold text-slate-400 transition hover:text-cyan-300">
          <ArrowLeft size={18} /> {tr("Back to home")}
        </Link>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">SurveyTool</p>
            <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">{tr("Mixed-format Cross Section")}</h1>
            <p className="mt-4 max-w-3xl text-lg leading-8 text-slate-400">
              {tr("Use LandXML for design surfaces and alignments, then add one or more CSV, TXT or DXF as-built files to plot measured points and level differences in the same section.")}
            </p>
          </div>
          <div className="inline-flex w-fit items-center gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-200">
            <ShieldCheck size={20} /> {tr("Processed privately in your browser")}
          </div>
        </div>

        <ProjectPanel tool="sections" disabled={isReading} state={{document,pointLayers,xmlFiles,pointFiles,sectionSettings,lineMarking}} onRestore={(state)=>{
          if(state.document!==null)assertDocument(state.document)
          if(!Array.isArray(state.pointLayers)||state.pointLayers.length>100)throw new Error("Invalid saved point layers.")
          state.pointLayers.forEach(assertPointLayer)
          const doc=state.document as LandXmlDocument|null,layers=state.pointLayers as SurveyPointLayer[]
          const restoredMarking=state.lineMarking==null?null:record(state.lineMarking)
          if(restoredMarking){
            if(restoredMarking.format!=="DXF"||typeof restoredMarking.name!=="string"||!Array.isArray(restoredMarking.lines)||!Array.isArray(restoredMarking.points)||!Array.isArray(restoredMarking.polygons))throw new Error("Invalid saved line-marking DXF.")
          }
          const saved=state.sectionSettings===null?null:record(state.sectionSettings)
          if(saved)assertSectionSettings(saved)
          documentRef.current=doc;pointLayersRef.current=layers;setDocument(doc);setPointLayers(layers);setXmlFiles(Array.isArray(state.xmlFiles)?state.xmlFiles.filter((x):x is string=>typeof x==="string"):[]);setPointFiles(Array.isArray(state.pointFiles)?state.pointFiles.filter((x):x is string=>typeof x==="string"):[]);setSectionSettings(saved as SectionSettings|null);setLineMarking(restoredMarking as SurveyGeometryLayer|null);setShowWorkspace(true);setError("")
        }}/>
        {!hasFiles ? (
          <UploadPanel
            isDragging={isDragging}
            isReading={isReading}
            progress={progress}
            setIsDragging={setIsDragging}
            onDrop={handleDrop}
            onChoose={() => inputRef.current?.click()}
            onDemo={loadDemo}
          />
        ) : (
          <div className="mt-10 space-y-8">
            <section className="rounded-3xl border border-white/10 bg-white/5 p-6">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-5">
                  <FileList label={tr("LandXML surfaces and alignments")} files={xmlFiles} empty={tr("No LandXML loaded")} tone="cyan" />
                  <FileList label={tr("As-built point files")} files={pointFiles} empty={tr("No CSV, TXT or DXF loaded")} tone="violet" />
                  {isReading && (
                    <div className="max-w-xl">
                      <div className="h-2 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full bg-cyan-400 transition-[width]" style={{ width: `${Math.max(3, progress.percent)}%` }} />
                      </div>
                      <p className="mt-2 text-xs text-slate-500">{progress.stage}</p>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-3 sm:flex-row">
                  <button type="button" onClick={() => inputRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-full bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300">
                    <FilePlus2 size={17} /> {isReading ? tr("Choose more files") : tr("Add source files")}
                  </button>
                  <button type="button" onClick={reset} className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold transition hover:bg-white/10">
                    <RotateCcw size={17} /> {tr("Start over")}
                  </button>
                </div>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Metric icon={Layers3} value={document?.surfaces.length ?? 0} label={tr("TIN surfaces")} />
                <Metric icon={Route} value={document?.alignments.length ?? 0} label={tr("Alignments")} />
                <Metric icon={Layers3} value={geometry.faces} label={tr("TIN faces")} />
                <Metric icon={FileSpreadsheet} value={pointLayers.length} label={tr("As-built layers")} />
                <Metric icon={FileSpreadsheet} value={asbuiltPointCount} label={tr("As-built points")} />
              </div>
            </section>

            {!document?.surfaces.length ? (
              <section className="rounded-3xl border border-amber-400/20 bg-amber-400/5 p-6 text-amber-200">
                <h2 className="font-semibold">{tr("Add a LandXML TIN surface")}</h2>
                <p className="mt-2 text-sm text-amber-200/80">{tr("Your as-built points have been kept. Add the XML containing the design or pavement surface; an alignment XML is optional but required for chainage.")}</p>
              </section>
            ) : showWorkspace ? (
              <LandXmlCrossSection document={document} pointLayers={pointLayers} lineMarking={lineMarking} settings={sectionSettings} onSettingsChange={setSectionSettings} onAddPointFiles={isReading?undefined:()=>pointInputRef.current?.click()} onAddLineMarking={readingLineMarking?undefined:()=>lineMarkingInputRef.current?.click()} onClearLineMarking={()=>setLineMarking(null)} readingLineMarking={readingLineMarking} />
            ) : (
              <section className="rounded-3xl border border-white/10 bg-white/5 p-7 text-center">
                <Eye size={34} className="mx-auto text-cyan-300" />
                <h2 className="mt-4 text-xl font-semibold">{workspaceIsTooLarge ? tr("Cross-section workspace safely paused") : tr("Geometry loaded successfully")}</h2>
                <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-slate-400">
                  {workspaceIsTooLarge
                    ? `The combined TIN contains ${geometry.faces.toLocaleString("en-NZ")} faces. Building the complete section index could exceed browser memory.`
                    : `The TIN contains ${geometry.faces.toLocaleString("en-NZ")} faces and ${asbuiltPointCount.toLocaleString("en-NZ")} measured points. Start the workspace when ready.`}
                </p>
                {!workspaceIsTooLarge && (
                  <button type="button" onClick={() => setShowWorkspace(true)} className="mt-5 rounded-full bg-cyan-400 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300">{tr("Build cross-section workspace")}</button>
                )}
              </section>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="mt-6 rounded-2xl border border-rose-400/20 bg-rose-400/10 p-5 text-rose-200">
            <strong className="block">{tr("Could not add this file")}</strong>
            <span className="mt-1 block text-sm text-rose-200/80">{error}</span>
          </div>
        )}

        <input ref={lineMarkingInputRef} type="file" accept=".dxf,application/dxf" onChange={(event)=>void handleLineMarkingFile(event)} className="hidden" />
        <input ref={pointInputRef} type="file" multiple accept=".csv,.txt,.dxf,text/csv,text/plain,application/dxf" onChange={handleFileChange} className="hidden" />
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".xml,.landxml,.csv,.txt,.dxf,text/xml,application/xml,text/csv,text/plain,application/dxf"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>
    </div>
  )
}

type UploadPanelProps = {
  isDragging: boolean
  isReading: boolean
  progress: { stage: string; percent: number }
  setIsDragging: (value: boolean) => void
  onDrop: (event: DragEvent<HTMLDivElement>) => void
  onChoose: () => void
  onDemo: () => void
}

function UploadPanel({ isDragging, isReading, progress, setIsDragging, onDrop, onChoose, onDemo }: UploadPanelProps) {
  const tr = useTranslation()
  return (
    <div
      onDragEnter={(event) => { event.preventDefault(); setIsDragging(true) }}
      onDragOver={(event) => { event.preventDefault(); setIsDragging(true) }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={onDrop}
      className={`mt-10 rounded-3xl border border-dashed px-8 py-16 text-center transition md:py-20 ${isDragging ? "border-cyan-300 bg-cyan-400/10" : "border-white/20 bg-white/5 hover:border-cyan-400/70"}`}
    >
      <Upload size={42} className="mx-auto text-cyan-300" />
      <h2 className="mt-5 text-2xl font-semibold">{isReading ? progress.stage || "Reading files…" : tr("Drop XML, CSV, TXT and DXF files here")}</h2>
      <p className="mx-auto mt-3 max-w-2xl text-slate-400">{tr("Select multiple files together or add them later. LandXML supplies surfaces and alignments; CSV, TXT and ASCII DXF supply measured as-built points.")}</p>
      {isReading && (
        <div className="mx-auto mt-6 max-w-xl">
          <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-cyan-400 transition-[width]" style={{ width: `${Math.max(3, progress.percent)}%` }} /></div>
          <p className="mt-2 text-xs text-slate-500">{progress.percent}%</p>
        </div>
      )}
      <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <button type="button" onClick={onChoose} className="rounded-full bg-cyan-400 px-7 py-3 font-semibold text-slate-950 transition hover:bg-cyan-300">{isReading ? tr("Choose more files") : tr("Choose source files")}</button>
        <button type="button" disabled={isReading} onClick={onDemo} className="rounded-full border border-white/15 px-7 py-3 font-semibold text-white transition hover:bg-white/10 disabled:opacity-50">{tr("Load mixed-format demo")}</button>
      </div>
    </div>
  )
}

function FileList({ label, files, empty, tone }: { label: string; files: string[]; empty: string; tone: "cyan" | "violet" }) {
  const classes = tone === "cyan" ? "border-cyan-400/20 bg-cyan-400/5 text-cyan-200" : "border-violet-400/20 bg-violet-400/5 text-violet-200"
  return (
    <div>
      <p className="text-sm text-slate-400">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {files.length ? files.map((file) => <span key={file} className={`rounded-full border px-3 py-1.5 text-sm ${classes}`}>{file}</span>) : <span className="text-sm text-slate-600">{empty}</span>}
      </div>
    </div>
  )
}

type MetricProps = { icon: typeof Layers3; value: number; label: string }

function Metric({ icon: Icon, value, label }: MetricProps) {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-950/50 p-4">
      <Icon size={20} className="text-cyan-300" />
      <p className="mt-3 text-2xl font-bold">{value.toLocaleString("en-NZ")}</p>
      <p className="text-sm text-slate-400">{label}</p>
    </div>
  )
}
