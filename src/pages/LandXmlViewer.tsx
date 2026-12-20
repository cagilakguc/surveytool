import { useTranslation, useLanguage } from "../i18n/language"
import { trackToolAction } from "../lib/toolUsage"
import ProjectPanel from "../components/ProjectPanel"
import { assertDocument } from "../lib/projectWorkspace"
import { mapProjectKey } from "../lib/useMapProject"
import { readMapSettings } from "../lib/mapCoordinates"
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type {
  ChangeEvent,
  DragEvent,
} from "react"
import { Link } from "react-router-dom"
import {
  ArrowLeft,
  Eye,
  FileCode2,
  Layers3,
  MapPin,
  Mountain,
  Route,
  ShieldCheck,
  Upload,
} from "lucide-react"

import LandXmlPreview from "../components/LandXmlPreview"
import PageSeo from "../components/PageSeo"
import MapSettings from "../components/MapSettings"
import { useMapProject } from "../lib/useMapProject"
import { parseLandXml } from "../lib/landxml"
import type { LandXmlDocument } from "../lib/landxml"
import {
  countLandXmlGeometry,
  parseLandXmlFile,
} from "../lib/landxmlAsync"

const maximumFileSize = 100 * 1024 * 1024
const SurveyMap = lazy(() => import("../components/SurveyMap"))
const LandXml3DView = lazy(() => import("../components/LandXml3DView"))
const automaticPreviewFaceLimit = 20_000
const maximumInteractiveFaceLimit = 300_000

const demoLandXml = `<?xml version="1.0" encoding="UTF-8"?>
<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="2026-07-10">
  <Project name="SurveyTool Demo Project" />
  <CoordinateSystem name="NZTM2000" epsgCode="2193" />
  <Application name="SurveyTool.io" manufacturer="SurveyTool" />
  <Units><Metric linearUnit="meter" /></Units>
  <CgPoints>
    <CgPoint name="BM01">5912906 1761406 12.450</CgPoint>
    <CgPoint name="BM02">5912988 1761492 13.180</CgPoint>
  </CgPoints>
  <Surfaces>
    <Surface name="Demo Existing Surface">
      <Definition surfType="TIN">
        <Pnts>
          <P id="1">5912900 1761400 12.100</P>
          <P id="2">5912900 1761500 12.800</P>
          <P id="3">5913000 1761500 13.600</P>
          <P id="4">5913000 1761400 12.900</P>
          <P id="5">5912950 1761450 13.150</P>
        </Pnts>
        <Faces><F>1 2 5</F><F>2 3 5</F><F>3 4 5</F><F>4 1 5</F></Faces>
      </Definition>
    </Surface>
  </Surfaces>
  <Alignments>
    <Alignment name="Demo Centreline" length="141.421" staStart="0.000">
      <CoordGeom>
        <Line><Start>5912910 1761410</Start><End>5912950 1761450</End></Line>
        <Line><Start>5912950 1761450</Start><End>5912990 1761490</End></Line>
      </CoordGeom>
    </Alignment>
  </Alignments>
</LandXML>`

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-NZ").format(value)
}

function formatLevel(value: number | null) {
  return value === null ? "—" : value.toFixed(3)
}

export default function LandXmlViewer() {
  const tr = useTranslation()
  const turkish = useLanguage() === "tr"
  const inputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [document, setDocument] = useState<LandXmlDocument | null>(null)
  const [error, setError] = useState("")
  const [isDragging, setIsDragging] = useState(false)
  const [isReading, setIsReading] = useState(false)
  const [progress, setProgress] = useState({ stage: "", percent: 0 })
  const [showPreview, setShowPreview] = useState(false)
  const [previewMode, setPreviewMode] = useState<"plan" | "map" | "3d">("map")
  const mapFiles = useMemo(() => document ? [{ id: "file", label: "LandXML file", document }] : [], [document])
  const mapProject = useMapProject(mapFiles)
  const selectedCrs = mapProject.selections[0]?.crs
  const mapIsVisible = previewMode === "map" && !!selectedCrs

  useEffect(
    () => () => abortRef.current?.abort(),
    [],
  )

  function applyDocument(parsed: LandXmlDocument) {
    const geometry = countLandXmlGeometry(parsed)
    setDocument(parsed)
    setShowPreview(geometry.faces <= automaticPreviewFaceLimit)
    setError("")
  }

  function loadDemo() {
    abortRef.current?.abort()
    applyDocument(parseLandXml(demoLandXml, "surveytool-demo.xml"))
    setIsReading(false)
    setProgress({ stage: "", percent: 0 })
    trackToolAction("landxml", "demo_open", { source: "demo" })
  }

  async function loadFile(file: File) {
    if (file.size > maximumFileSize) {
      setError("Please choose a LandXML file smaller than 100 MB.")
      return
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setIsReading(true)
    setError("")
    setShowPreview(false)
    setProgress({ stage: "Opening file", percent: 2 })
    setDocument(null)

    try {
      const parsed = await parseLandXmlFile(file, {
        signal: controller.signal,
        onProgress: (stage, percent) => setProgress({ stage, percent }),
      })
      if (controller.signal.aborted) return
      applyDocument(parsed)
      trackToolAction("landxml", "import_complete", { source: "upload", format: "xml" })
    } catch (caughtError) {
      if (
        caughtError instanceof DOMException &&
        caughtError.name === "AbortError"
      ) {
        return
      }
      setDocument(null)
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "The selected LandXML file could not be opened.",
      )
    } finally {
      if (!controller.signal.aborted) {
        setIsReading(false)
        setProgress({ stage: "", percent: 0 })
      }
    }
  }

  function choosePreviewMode(mode: "plan" | "map" | "3d") {
    setPreviewMode(mode)
    trackToolAction("landxml", "preview_mode", { mode })
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file) void loadFile(file)
    event.target.value = ""
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void loadFile(file)
  }

  const geometry = document
    ? countLandXmlGeometry(document)
    : { points: 0, faces: 0 }
  const previewIsTooLarge = geometry.faces > maximumInteractiveFaceLimit

  return (
    <div className="relative z-10 min-h-screen px-6 py-20 md:py-24">
      <PageSeo
        title={tr("LandXML Viewer Online for Surveyors | SurveyTool.io")}
        description={tr("View LandXML surfaces online in full-detail plan, background map and interactive 3D. Inspect TIN faces, alignments and COGO points privately in your browser.")}
        canonicalUrl="https://www.surveytool.io/tools/landxml-viewer"
      />

      <div className="mx-auto max-w-7xl">
        <Link
          to="/"
          className="mb-10 inline-flex items-center gap-2 text-sm font-semibold text-slate-400 transition hover:text-cyan-300"
        >
          <ArrowLeft size={18} />
          {tr("Back to home")}
        </Link>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">
              SurveyTool
            </p>
            <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
              {tr("LandXML Viewer")}
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-8 text-slate-400">
              {tr("Inspect surfaces, alignments and points in sharp plan, map and 3D views. Your file is processed locally in your browser.")}
            </p>
            {!document && <Link to="/conformance-demo/viewer" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-cyan-200 underline-offset-4 hover:underline">
              {turkish ? "Ölçülen kotları bir LandXML yüzeyiyle karşılaştır. Örneği aç" : "Check as-built levels against a LandXML surface. Try the sample"} <span aria-hidden="true">→</span>
            </Link>}
          </div>

          <div className="inline-flex w-fit items-center gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-200">
            <ShieldCheck size={20} />
            {tr("Processed privately in your browser")}
          </div>
        </div>

        <ProjectPanel tool="landxml" disabled={isReading} state={{document,previewMode,showPreview,mapSettings:mapProject.settings}} onRestore={(state)=>{
          if(state.document!==null)assertDocument(state.document)
          const next=state.document as LandXmlDocument|null
          if(!["plan","map","3d"].includes(String(state.previewMode)))throw new Error("Invalid saved preview mode.")
          if(next){const key=mapProjectKey([{id:"file",label:"LandXML file",document:next}]);mapProject.restoreSettings(key,readMapSettings("restore",{getItem:()=>JSON.stringify(state.mapSettings)}))}
          setDocument(next);setPreviewMode(state.previewMode as "plan"|"map"|"3d");setShowPreview(state.showPreview===true);setError("")
        }}/>

        <div
          onDragEnter={(event) => {
            event.preventDefault()
            setIsDragging(true)
          }}
          onDragOver={(event) => {
            event.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`mt-10 rounded-3xl border border-dashed px-8 py-14 text-center transition md:py-16 ${
            isDragging
              ? "border-cyan-300 bg-cyan-400/10"
              : "border-white/20 bg-white/5 hover:border-cyan-400/70"
          }`}
        >
          <Upload size={42} className="mx-auto text-cyan-300" />
          <h2 className="mt-5 text-2xl font-semibold">
            {isReading ? progress.stage || "Reading LandXML…" : tr("Drop your LandXML file here")}
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-slate-400">
            {tr("Supports .xml and .landxml files up to 100 MB. The file never leaves your device.")}
          </p>

          {isReading && (
            <div className="mx-auto mt-6 max-w-xl">
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-cyan-400 transition-[width] duration-200"
                  style={{ width: `${Math.max(3, progress.percent)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {progress.percent}{tr("% · You can cancel by choosing another file")}
              </p>
            </div>
          )}

          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-full bg-cyan-400 px-7 py-3 font-semibold text-slate-950 transition hover:bg-cyan-300"
            >
              {isReading ? tr("Choose another file") : tr("Choose LandXML file")}
            </button>
            <button
              type="button"
              disabled={isReading}
              onClick={loadDemo}
              className="rounded-full border border-white/15 px-7 py-3 font-semibold text-white transition hover:bg-white/10 disabled:opacity-50"
            >
              {tr("Load demo")}
            </button>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".xml,.landxml,text/xml,application/xml"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-2xl border border-rose-400/20 bg-rose-400/10 p-5 text-rose-200"
          >
            <strong className="block">{tr("Could not open this file")}</strong>
            <span className="mt-1 block text-sm text-rose-200/80">{error}</span>
          </div>
        )}

        {document && (
          <div className="mt-8 space-y-8">
            <section className="rounded-3xl border border-cyan-400/20 bg-cyan-400/5 p-6">
              <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                <div className="flex items-start gap-4">
                  <div className="rounded-2xl bg-cyan-400/10 p-3 text-cyan-300">
                    <FileCode2 size={28} />
                  </div>
                  <div>
                    <p className="text-sm text-slate-400">{tr("Loaded file")}</p>
                    <h2 className="mt-1 break-all text-xl font-semibold">
                      {document.fileName}
                    </h2>
                    <p className="mt-1 text-sm text-slate-400">
                      {document.projectName} · LandXML {document.version} · {document.units}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold transition hover:bg-white/10"
                >
                  {tr("Open another file")}
                </button>
              </div>
            </section>

            <section>
              <h2 className="text-xl font-semibold">{tr("File summary")}</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <SummaryCard icon={Mountain} value={document.surfaces.length} label={tr("Surfaces")} />
                <SummaryCard icon={Layers3} value={geometry.points} label={tr("TIN points")} />
                <SummaryCard icon={Layers3} value={geometry.faces} label={tr("TIN faces")} />
                <SummaryCard icon={Route} value={document.alignments.length} label={tr("Alignments")} />
                <SummaryCard icon={MapPin} value={document.cogoPoints.length} label={tr("COGO points")} />
              </div>
            </section>

            {document.warnings.length > 0 && (
              <section className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5 text-sm text-amber-200">
                <h2 className="font-semibold">{tr("File notes")}</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-amber-200/80">
                  {document.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
              </section>
            )}

            <MapSettings project={mapProject} />

            {showPreview ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2" aria-label={tr("Preview mode")}>
                  <button type="button" aria-pressed={previewMode !== "3d" && !mapIsVisible} onClick={() => choosePreviewMode("plan")} className={`rounded-full border px-5 py-2 text-sm font-semibold ${previewMode !== "3d" && !mapIsVisible ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200" : "border-white/15 text-slate-300"}`}>{tr("Plan view")}</button>
                  <button type="button" aria-pressed={mapIsVisible} disabled={!selectedCrs} onClick={() => choosePreviewMode("map")} className={`rounded-full border px-5 py-2 text-sm font-semibold disabled:opacity-40 ${mapIsVisible ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200" : "border-white/15 text-slate-300"}`}>{tr("Map view")}</button>
                  <button type="button" aria-pressed={previewMode === "3d"} disabled={!document.surfaces.some(surface => surface.faces.length > 0)} onClick={() => choosePreviewMode("3d")} className={`rounded-full border px-5 py-2 text-sm font-semibold disabled:opacity-40 ${previewMode === "3d" ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200" : "border-white/15 text-slate-300"}`}>{tr("3D view")}</button>
                  {!selectedCrs && <span className="text-xs text-slate-400">{tr("Select a coordinate system to enable the background map.")}</span>}
                </div>
                {previewMode === "3d" ? <Suspense fallback={<p role="status" className="p-6 text-sm text-slate-400">{tr("Preparing full-detail 3D surface…")}</p>}><LandXml3DView key={document.fileName} document={document} /></Suspense> : mapIsVisible && selectedCrs ? (
                  <Suspense fallback={<p role="status" className="p-6 text-sm text-slate-400">{tr("Loading survey map…")}</p>}>
                    <SurveyMap fullDetail document={document} crs={selectedCrs} basemap={mapProject.settings.basemap} opacity={mapProject.settings.opacity} />
                  </Suspense>
                ) : <LandXmlPreview document={document} />}
              </div>
            ) : (
              <section className="rounded-3xl border border-white/10 bg-white/5 p-7 text-center">
                <Eye size={34} className="mx-auto text-cyan-300" />
                <h2 className="mt-4 text-xl font-semibold">
                  {previewIsTooLarge ? tr("Map preview safely paused") : tr("Preview ready when you are")}
                </h2>
                <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-slate-400">
                  {previewIsTooLarge
                    ? `This TIN contains ${formatNumber(geometry.faces)} faces. Building a full interactive index could exhaust browser memory, so the summary remains available without rendering it.`
                    : `This file contains ${formatNumber(geometry.faces)} faces. The map is not built automatically, which keeps the initial upload responsive.`}
                </p>
                {!previewIsTooLarge && (
                  <button
                    type="button"
                    onClick={() => setShowPreview(true)}
                    className="mt-5 rounded-full bg-cyan-400 px-6 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
                  >
                    {tr("Build interactive preview")}
                  </button>
                )}
              </section>
            )}

            <section className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
                <h2 className="text-xl font-semibold">{tr("Surfaces")}</h2>
                {document.surfaces.length > 0 ? (
                  <div className="mt-5 space-y-3">
                    {document.surfaces.map((surface, index) => (
                      <div
                        key={`${surface.name}-${index}`}
                        className="rounded-2xl border border-white/10 bg-slate-950/40 p-4"
                      >
                        <h3 className="font-semibold">{surface.name}</h3>
                        <div className="mt-3 grid grid-cols-2 gap-3 text-sm text-slate-400">
                          <span>{formatNumber(Object.keys(surface.points).length)} {tr("points")}</span>
                          <span>{formatNumber(surface.faces.length)} {tr("faces")}</span>
                          <span>{tr("Min RL")} {formatLevel(surface.minElevation)}</span>
                          <span>{tr("Max RL")} {formatLevel(surface.maxElevation)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 text-slate-400">{tr("No surfaces found in this file.")}</p>
                )}
              </div>

              <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
                <h2 className="text-xl font-semibold">{tr("Alignments")}</h2>
                {document.alignments.length > 0 ? (
                  <div className="mt-5 space-y-3">
                    {document.alignments.map((alignment, index) => (
                      <div
                        key={`${alignment.name}-${index}`}
                        className="rounded-2xl border border-white/10 bg-slate-950/40 p-4"
                      >
                        <h3 className="font-semibold">{alignment.name}</h3>
                        <div className="mt-3 grid grid-cols-2 gap-3 text-sm text-slate-400">
                          <span>{tr("Length")} {alignment.length?.toFixed(3) ?? "—"}</span>
                          <span>{tr("Start CH")} {alignment.startStation?.toFixed(3) ?? "—"}</span>
                          <span className="col-span-2">
                            {formatNumber(alignment.points.length)} {tr("preview vertices")}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 text-slate-400">{tr("No alignments found in this file.")}</p>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

type SummaryCardProps = {
  icon: typeof Mountain
  value: number
  label: string
}

function SummaryCard({ icon: Icon, value, label }: SummaryCardProps) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
      <Icon size={23} className="text-cyan-300" />
      <div className="mt-4 text-3xl font-bold">{formatNumber(value)}</div>
      <div className="mt-1 text-sm text-slate-400">{label}</div>
    </div>
  )
}
