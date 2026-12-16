import { useTranslation } from "../i18n/language"
import { trackToolAction } from "../lib/toolUsage"
import ProjectPanel from "../components/ProjectPanel"
import ReportDownloads from "../components/ReportDownloads"
import type { SurveyReport } from "../lib/surveyReports"
import { assertDocument } from "../lib/projectWorkspace"
import { mapProjectKey } from "../lib/useMapProject"
import { readMapSettings } from "../lib/mapCoordinates"
import {
  lazy,
  Suspense,
  useMemo,
  useRef,
  useState,
} from "react"
import type { ChangeEvent } from "react"
import { Link } from "react-router-dom"
import {
  ArrowLeft,
  FileUp,
  Layers3,
  Play,
  Scale,
  ShieldCheck,
} from "lucide-react"

import PageSeo from "../components/PageSeo"
import { parseLandXml } from "../lib/landxml"
import type { LandXmlDocument } from "../lib/landxml"
import { parseLandXmlFile } from "../lib/landxmlAsync"
import { compareSurfaces } from "../lib/surfaceCompare"
import type { SurfaceComparison } from "../lib/surfaceCompare"
import MapSettings from "../components/MapSettings"
import { useMapProject } from "../lib/useMapProject"
import { crsUnitScale, metresPerLinearUnit } from "../lib/mapCoordinates"
import { comparisonCoordinateError, metricSurfaceComparison } from "../lib/surfaceMapAnalysis"

const SurveyMap = lazy(() => import("../components/SurveyMap"))

const maximumFileSize = 100 * 1024 * 1024

function demoXml(name: string, offset: number) {
  return `<?xml version="1.0"?><LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Project name="Surface Compare Demo"/><CoordinateSystem name="NZTM2000" epsgCode="2193"/><Units><Metric linearUnit="meter"/></Units><Surfaces><Surface name="${name}"><Definition surfType="TIN"><Pnts><P id="1">5912900 1761400 ${12.1 + offset}</P><P id="2">5912900 1761500 ${12.8 + offset * 0.4}</P><P id="3">5913000 1761500 ${13.6 + offset}</P><P id="4">5913000 1761400 ${12.9 - offset * 0.3}</P><P id="5">5912950 1761450 ${13.15 + offset * 0.7}</P></Pnts><Faces><F>1 2 5</F><F>2 3 5</F><F>3 4 5</F><F>4 1 5</F></Faces></Definition></Surface></Surfaces></LandXML>`
}

function format(value: number, digits = 2) {
  return new Intl.NumberFormat("en-NZ", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value)
}

type FilePanelProps = {
  label: string
  document: LandXmlDocument | null
  isLoading: boolean
  progress: { stage: string; percent: number }
  onFile: (file: File) => void
}

function FilePanel({
  label,
  document,
  isLoading,
  progress,
  onFile,
}: FilePanelProps) {
  const tr = useTranslation()
  const input = useRef<HTMLInputElement>(null)

  return (
    <section className="rounded-3xl border border-white/10 bg-white/5 p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-300">
        {label}
      </p>
      <div className="mt-5 flex items-center gap-4">
        <div className="rounded-2xl bg-cyan-400/10 p-3 text-cyan-300">
          <FileUp size={25} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            {isLoading
              ? progress.stage || "Reading LandXML…"
              : document?.fileName ?? tr("Choose a LandXML file")}
          </p>
          <p className="mt-1 text-sm text-slate-400">
            {document
              ? `${document.surfaces.length} surface${document.surfaces.length === 1 ? "" : "s"}`
              : tr("XML or LandXML · up to 100 MB")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="rounded-full border border-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/10"
        >
          {isLoading ? tr("Replace") : tr("Browse")}
        </button>
      </div>

      {isLoading && (
        <div className="mt-4">
          <div className="h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-cyan-400 transition-[width]"
              style={{ width: `${Math.max(3, progress.percent)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">{progress.percent}%</p>
        </div>
      )}

      <input
        ref={input}
        className="hidden"
        type="file"
        accept=".xml,.landxml,text/xml,application/xml"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const file = event.target.files?.[0]
          if (file) onFile(file)
          event.target.value = ""
        }}
      />
    </section>
  )
}

type SurfaceSelectProps = {
  label: string
  document: LandXmlDocument
  value: number
  onChange: (value: number) => void
}

function SurfaceSelect({
  label,
  document,
  value,
  onChange,
}: SurfaceSelectProps) {
  const tr = useTranslation()
  return (
    <label className="block text-sm font-medium text-slate-300">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-white"
      >
        {document.surfaces.map((surface, index) => (
          <option key={`${surface.name}-${index}`} value={index}>
            {surface.name} · {surface.faces.length.toLocaleString("en-NZ")} {tr("faces")}
          </option>
        ))}
      </select>
    </label>
  )
}

function DifferenceMap({ comparison }: { comparison: SurfaceComparison }) {
  const tr = useTranslation()
  const width = 900
  const height = 520
  const spanE = Math.max(comparison.bounds.maxE - comparison.bounds.minE, 0.001)
  const spanN = Math.max(comparison.bounds.maxN - comparison.bounds.minN, 0.001)
  const maximum = Math.max(
    Math.abs(comparison.minDifference),
    Math.abs(comparison.maxDifference),
    0.001,
  )
  const cellWidth = (comparison.cellSize / spanE) * width + 0.6
  const cellHeight = (comparison.cellSize / spanN) * height + 0.6

  return (
    <div className="overflow-hidden rounded-3xl border border-white/10 bg-slate-950 p-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={tr("Cut and fill difference map")}
      >
        <rect width={width} height={height} fill="#07111f" />
        {comparison.cells.map((cell, index) => {
          const intensity = Math.min(1, Math.abs(cell.difference) / maximum)
          const fill = cell.difference < 0
            ? `rgba(251,113,133,${0.2 + intensity * 0.8})`
            : `rgba(34,211,238,${0.2 + intensity * 0.8})`
          const x = ((cell.easting - comparison.bounds.minE) / spanE) * width
          const y = height - ((cell.northing - comparison.bounds.minN) / spanN) * height

          return (
            <rect
              key={index}
              x={x - cellWidth / 2}
              y={y - cellHeight / 2}
              width={cellWidth}
              height={cellHeight}
              fill={fill}
            >
              <title>
                {`E ${cell.easting.toFixed(3)} · N ${cell.northing.toFixed(3)} · Δ ${cell.difference.toFixed(3)}`}
              </title>
            </rect>
          )
        })}
      </svg>
      <div className="flex flex-wrap items-center justify-between gap-3 px-2 py-3 text-xs text-slate-400">
        <span>{tr("Rose: cut / design lower")}</span>
        <span>{tr("Hover cells for thickness")}</span>
        <span>{tr("Cyan: fill / design higher")}</span>
      </div>
    </div>
  )
}

export default function SurfaceCompare() {
  const tr = useTranslation()
  const abortRef = useRef<AbortController | null>(null)
  const [existing, setExisting] = useState<LandXmlDocument | null>(null)
  const [design, setDesign] = useState<LandXmlDocument | null>(null)
  const [existingIndex, setExistingIndex] = useState(0)
  const [designIndex, setDesignIndex] = useState(0)
  const [resolution, setResolution] = useState(90)
  const [analysisVersion, setAnalysisVersion] = useState(0)
  const [loadingTarget, setLoadingTarget] = useState<"existing" | "design" | null>(null)
  const [progress, setProgress] = useState({ stage: "", percent: 0 })
  const [error, setError] = useState("")
  const mapFiles = useMemo(() => [
    ...(existing ? [{ id: "existing", label: "Existing surface", document: existing }] : []),
    ...(design ? [{ id: "design", label: "Design surface", document: design }] : []),
  ], [existing, design])
  const mapProject = useMapProject(mapFiles)
  const existingSelection = mapProject.selections.find((file) => file.id === "existing")
  const designSelection = mapProject.selections.find((file) => file.id === "design")
  const coordinateError = existing && design ? comparisonCoordinateError(existing, design, existingSelection?.code ?? "", designSelection?.code ?? "", existingSelection?.crs ?? null, designSelection?.crs ?? null) : ""
  const linearScale = metresPerLinearUnit(existing?.units ?? "") ?? (existingSelection?.crs ? crsUnitScale(existingSelection.crs) : null) ?? 1

  async function load(file: File, target: "existing" | "design") {
    if (file.size > maximumFileSize) {
      setError("Please choose a LandXML file smaller than 100 MB.")
      return
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoadingTarget(target)
    setProgress({ stage: "Opening file", percent: 2 })
    setAnalysisVersion(0)
    setError("")

    try {
      const parsed = await parseLandXmlFile(file, {
        signal: controller.signal,
        onProgress: (stage, percent) => setProgress({ stage, percent }),
      })
      if (!parsed.surfaces.length) {
        throw new Error("No surfaces were found in this file.")
      }
      if (target === "existing") {
        setExisting(parsed)
        setExistingIndex(0)
      } else {
        setDesign(parsed)
        setDesignIndex(0)
      }
      trackToolAction("surface_compare", "import_complete", { source: "upload", format: "xml" })
    } catch (caughtError) {
      if (
        caughtError instanceof DOMException &&
        caughtError.name === "AbortError"
      ) {
        return
      }
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "The LandXML file could not be read.",
      )
    } finally {
      if (!controller.signal.aborted) {
        setLoadingTarget(null)
        setProgress({ stage: "", percent: 0 })
      }
    }
  }

  const comparisonResult = useMemo(() => {
    if (!existing || !design || analysisVersion === 0) {
      return { comparison: null, message: "" }
    }

    try {
      if (coordinateError) return { comparison: null, message: coordinateError }
      return {
        comparison: metricSurfaceComparison(compareSurfaces(
          existing.surfaces[existingIndex],
          design.surfaces[designIndex],
          resolution,
        ), linearScale),
        message: "",
      }
    } catch (caughtError) {
      return {
        comparison: null,
        message:
          caughtError instanceof Error
            ? caughtError.message
            : "The surfaces could not be compared.",
      }
    }
  }, [analysisVersion, design, designIndex, existing, existingIndex, resolution, coordinateError, linearScale])

  const comparison = comparisonResult.comparison
  const visibleError = error || coordinateError || comparisonResult.message

  const report = useMemo<SurveyReport|null>(()=>comparison&&existing&&design?{
    title:"Surface Compare Report",project:existing.projectName,createdAt:new Date().toISOString(),
    metadata:[["Existing file",existing.fileName],["Design file",design.fileName],["Existing surface",existing.surfaces[existingIndex].name],["Design surface",design.surfaces[designIndex].name],["Existing CRS",existingSelection?.code||"Not specified"],["Design CRS",designSelection?.code||"Not specified"],["Source grid units",existing.units],["Resolution",resolution]],
    summary:[["Compared area (m²)",comparison.comparedArea],["Cut volume (m³)",comparison.cutVolume],["Fill volume (m³)",comparison.fillVolume],["Net volume (m³)",comparison.netVolume],["Minimum difference (m)",comparison.minDifference],["Maximum difference (m)",comparison.maxDifference],["Mean difference (m)",comparison.averageDifference],["Samples",comparison.sampleCount]],
    columns:["Cell easting (source grid)","Cell northing (source grid)","Design - existing (m)"],rows:comparison.cells.map((cell)=>[cell.easting,cell.northing,cell.difference]),
    notes:["Volumes are sampled grid estimates, not exact TIN intersection volumes. Results use metres, square metres and cubic metres; X/Y and cell spacing stay in the source grid.","Both surfaces must share a compatible horizontal grid, linear units and vertical datum. No vertical datum transformation is applied.",...existing.warnings,...design.warnings],
    plot:{points:comparison.cells.map((cell)=>({easting:cell.easting,northing:cell.northing,colour:cell.difference<0?"#fb7185":"#22d3ee"})),legend:{CUT:"#fb7185",FILL:"#22d3ee"}},
  }:null,[comparison,existing,design,existingIndex,designIndex,existingSelection?.code,designSelection?.code,resolution])

  function loadDemo() {
    abortRef.current?.abort()
    setExisting(parseLandXml(demoXml("Existing Ground", 0), "demo-existing.xml"))
    setDesign(parseLandXml(demoXml("Design Surface", 0.65), "demo-design.xml"))
    setExistingIndex(0)
    setDesignIndex(0)
    setAnalysisVersion(1)
    setLoadingTarget(null)
    setError("")
  }

  return (
    <div className="relative z-10 min-h-screen px-6 py-20 md:py-24">
      <PageSeo
        title={tr("LandXML Surface Compare & Cut Fill Calculator | SurveyTool.io")}
        description={tr("Compare two LandXML TIN surfaces online. Calculate cut and fill volumes, net volume, thickness statistics and inspect a visual difference map.")}
        canonicalUrl="https://www.surveytool.io/tools/surface-compare"
      />
      <div className="mx-auto max-w-7xl">
        <Link
          to="/"
          className="mb-10 inline-flex items-center gap-2 text-sm font-semibold text-slate-400 hover:text-cyan-300"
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
              {tr("LandXML Surface Compare")}
            </h1>
            <p className="mt-4 max-w-3xl text-lg leading-8 text-slate-400">
              {tr("Load both TINs in the background, choose the surfaces and start the comparison when ready.")}
            </p>
          </div>
          <div className="inline-flex w-fit items-center gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-200">
            <ShieldCheck size={20} />
            {tr("Processed privately in your browser")}
          </div>
        </div>

        <ProjectPanel tool="surfaces" disabled={loadingTarget!==null} state={{existing,design,existingIndex,designIndex,resolution,mapSettings:mapProject.settings}} onRestore={(state)=>{
          for(const key of ["existing","design"])if(state[key]!==null)assertDocument(state[key])
          const a=state.existing as LandXmlDocument|null,b=state.design as LandXmlDocument|null,ai=Number(state.existingIndex),bi=Number(state.designIndex),r=Number(state.resolution)
          if(!Number.isInteger(ai)||!Number.isInteger(bi)||ai<0||bi<0||(a&&ai>=a.surfaces.length)||(b&&bi>=b.surfaces.length)||!Number.isFinite(r)||r<10||r>300)throw new Error("Invalid saved surface settings.")
          const files=[...(a?[{id:"existing",label:"Existing surface",document:a}]:[]),...(b?[{id:"design",label:"Design surface",document:b}]:[])]
          mapProject.restoreSettings(mapProjectKey(files),readMapSettings("restore",{getItem:()=>JSON.stringify(state.mapSettings)}))
          setExisting(a);setDesign(b);setExistingIndex(ai);setDesignIndex(bi);setResolution(r);setAnalysisVersion(0);setError("")
        }}/>
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <FilePanel
            label={tr("1 · Existing surface file")}
            document={existing}
            isLoading={loadingTarget === "existing"}
            progress={progress}
            onFile={(file) => void load(file, "existing")}
          />
          <FilePanel
            label={tr("2 · Design surface file")}
            document={design}
            isLoading={loadingTarget === "design"}
            progress={progress}
            onFile={(file) => void load(file, "design")}
          />
        </div>

        <div className="mt-5 flex justify-center">
          <button
            type="button"
            disabled={loadingTarget !== null}
            onClick={loadDemo}
            className="rounded-full border border-white/15 px-6 py-2.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-50"
          >
            {tr("Load comparison demo")}
          </button>
        </div>

        {mapFiles.length > 0 && <div className="mt-6"><MapSettings project={mapProject} /></div>}

        {visibleError && (
          <div
            role="alert"
            className="mt-6 rounded-2xl border border-rose-400/20 bg-rose-400/10 p-5 text-rose-200"
          >
            {visibleError}
          </div>
        )}

        {existing && design && (
          <div className="mt-8 space-y-8">
            <section className="grid gap-5 rounded-3xl border border-white/10 bg-white/5 p-6 lg:grid-cols-[1fr_1fr_260px]">
              <SurfaceSelect
                label={tr("Existing TIN")}
                document={existing}
                value={existingIndex}
                onChange={(value) => {
                  setExistingIndex(value)
                  setAnalysisVersion(0)
                }}
              />
              <SurfaceSelect
                label={tr("Design TIN")}
                document={design}
                value={designIndex}
                onChange={(value) => {
                  setDesignIndex(value)
                  setAnalysisVersion(0)
                }}
              />
              <label className="block text-sm font-medium text-slate-300">
                {tr("Analysis resolution")}
                <input
                  type="range"
                  min="30"
                  max="160"
                  step="10"
                  value={resolution}
                  onChange={(event) => {
                    setResolution(Number(event.target.value))
                    setAnalysisVersion(0)
                  }}
                  className="mt-4 w-full accent-cyan-400"
                />
                <span className="mt-2 block text-xs text-slate-400">
                  {resolution} {tr("cells across longest side")}
                </span>
              </label>
            </section>

            {analysisVersion === 0 && (
              <section className="rounded-3xl border border-cyan-400/20 bg-cyan-400/5 p-7 text-center">
                <Play size={34} className="mx-auto text-cyan-300" />
                <h2 className="mt-4 text-xl font-semibold">{tr("Surfaces are ready")}</h2>
                <p className="mt-2 text-sm text-slate-400">
                  {tr("The analysis starts only when you press the button, preventing the second upload from locking the page.")}
                </p>
                <button
                  type="button"
                  onClick={() => setAnalysisVersion((value) => value + 1)}
                  disabled={!!coordinateError || mapProject.loading || loadingTarget !== null}
                  className="mt-5 rounded-full bg-cyan-400 px-7 py-3 font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-40"
                >
                  {tr("Run surface comparison")}
                </button>
              </section>
            )}

            {comparison && (
              <>
                <section>
                  <div className="flex items-end justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
                        {tr("Results")}
                      </p>
                      <h2 className="mt-2 text-2xl font-semibold">{tr("Cut, fill and thickness")}</h2>
                      <div className="mt-4"><ReportDownloads report={report}/></div>
                    </div>
                    <span className="hidden items-center gap-2 text-sm text-slate-400 sm:flex">
                      <Scale size={18} />
                      {format(comparison.comparedArea)} {tr("m² compared")}
                    </span>
                  </div>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <ResultCard label={tr("Cut volume")} value={`${format(comparison.cutVolume)} m³`} tone="rose" />
                    <ResultCard label={tr("Fill volume")} value={`${format(comparison.fillVolume)} m³`} tone="cyan" />
                    <ResultCard label={tr("Net volume")} value={`${comparison.netVolume >= 0 ? "+" : ""}${format(comparison.netVolume)} m³`} tone="white" />
                    <ResultCard label={tr("Average thickness")} value={`${comparison.averageDifference >= 0 ? "+" : ""}${format(comparison.averageDifference, 3)} m`} tone="white" />
                  </div>
                </section>

                <section className="grid gap-6 xl:grid-cols-[1fr_310px]">
                  {existingSelection?.crs ? (
                    <Suspense fallback={<div role="status" className="rounded-3xl border border-white/10 p-8 text-sm text-slate-400">{tr("Loading survey map…")}</div>}>
                      <SurveyMap crs={existingSelection.crs} basemap={mapProject.settings.basemap} opacity={mapProject.settings.opacity} comparison={comparison} fallback={<DifferenceMap comparison={comparison} />} />
                    </Suspense>
                  ) : (
                    <div className="min-w-0 space-y-3">
                      <p className="text-sm text-slate-400">{tr("Choose a recognised coordinate system above to add a background map.")}</p>
                      <DifferenceMap comparison={comparison} />
                    </div>
                  )}
                  <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
                    <Layers3 className="text-cyan-300" />
                    <h3 className="mt-4 text-lg font-semibold">{tr("Thickness check")}</h3>
                    <dl className="mt-5 space-y-3 text-sm">
                      <Stat label={tr("Minimum")} value={`${format(comparison.minDifference, 3)} m`} />
                      <Stat label={tr("Maximum")} value={`${format(comparison.maxDifference, 3)} m`} />
                      <Stat label={tr("Grid size")} value={`${format(comparison.cellSize * linearScale, 2)} m`} />
                      <Stat label={tr("Valid samples")} value={comparison.sampleCount.toLocaleString("en-NZ")} />
                    </dl>
                    <button
                      type="button"
                      onClick={() => setAnalysisVersion(0)}
                      className="mt-6 w-full rounded-full border border-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/10"
                    >
                      {tr("Change settings")}
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function ResultCard({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone: "rose" | "cyan" | "white"
}) {
  const colour = tone === "rose"
    ? "text-rose-300"
    : tone === "cyan"
      ? "text-cyan-300"
      : "text-white"

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
      <p className="text-sm text-slate-400">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${colour}`}>{value}</p>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-slate-400">{label}</dt>
      <dd className="font-semibold text-white">{value}</dd>
    </div>
  )
}
