import { useTranslation } from "../i18n/language"
import { trackToolAction } from "../lib/toolUsage"
import ProjectPanel from "../components/ProjectPanel"
import ReportDownloads from "../components/ReportDownloads"
import type { SurveyReport } from "../lib/surveyReports"
import { assertPointLayer, record } from "../lib/projectWorkspace"
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type {
  ChangeEvent,
  DragEvent,
  ReactNode,
} from "react"
import { Link } from "react-router-dom"
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RotateCcw,
  ShieldCheck,
  Upload,
} from "lucide-react"

import PageSeo from "../components/PageSeo"
import CrsPicker from "../components/CrsPicker"
import { loadCrsCatalogue, readMapSettings, saveMapSettings } from "../lib/mapCoordinates"
import type { Basemap, MapCrs, MapProjectSettings } from "../lib/mapCoordinates"
import { buildPavementMapGeometry, defaultPavementWorkspace, filterThicknessPoints, pavementMapKey, pavementThicknessColours, thicknessClass, thicknessFilterLabel, thicknessLegend, restorePavementWorkspace, withPavementDxf, pavementReportLines } from "../lib/pavementMap"
import type { PavementWorkspaceState, ThicknessFilter } from "../lib/pavementMap"
import type { PavementMeasurement } from "../lib/pavementSection"
import type { LandXmlDocument } from "../lib/landxml"
import { horizontalAlignment } from "../lib/alignmentGeometry"
import PavementFieldMap from "../components/PavementFieldMap"
import PavementDxfLayers from "../components/PavementDxfLayers"
import { createReportCsv } from "../lib/surveyReports"
import PavementDesignPanel from "../components/PavementDesignPanel"
import PavementBottomSurfaceInput from "../components/PavementBottomSurfaceInput"
import { defaultPavementBottom, restorePavementBottom } from "../lib/pavementBottomSurface"
import type { PavementBottomState, SurfaceThicknessRow, SurfaceThicknessRequest, SurfaceThicknessResult, UnassessedThicknessPoint } from "../lib/pavementBottomSurface"
import { pavementDesignUnitError } from "../lib/pavementDesign"
import { defaultPavementDesign, restorePavementDesign } from "../lib/pavementDesign"
import type { PavementDesignState } from "../lib/pavementDesign"
import { restoreThicknessRule, thicknessAcceptanceLabel, thicknessColourNote, thicknessCriteriaMetadata, thicknessPasses } from "../lib/pavementThickness"
import type { ThicknessRule } from "../lib/pavementThickness"


type SurveyPoint = {
  id: string
  easting: number
  northing: number
  elevation: number
  code: string
}

type ParsedSurveyFile = {
  name: string
  points: SurveyPoint[]
  warnings: string[]
}

type MatchMode = "auto" | "point-id" | "coordinate"

type ConformanceResult = SurfaceThicknessRow

type MatchSummary = {
  unassessed?: UnassessedThicknessPoint[]
  rejectedFaces?: number
  results: ConformanceResult[]
  unmatchedBottom: number
  unmatchedTop: number
}

const maximumFileSize = 50 * 1024 * 1024
const maximumRows = 250000
const noUnassessed: UnassessedThicknessPoint[] = []

const demoBottom = `Point ID,Easting,Northing,Elevation,Code
BC001,1755000.000,5923000.000,11.750,BASE
BC002,1755010.000,5923000.000,11.780,BASE
BC003,1755020.000,5923000.000,11.810,BASE
BC004,1755030.000,5923000.000,11.840,BASE
BC005,1755040.000,5923000.000,11.870,BASE
BC006,1755050.000,5923000.000,11.900,BASE`

const demoTop = `Point ID,Easting,Northing,Elevation,Code
BC001,1755000.008,5923000.004,12.002,AC20
BC002,1755010.004,5923000.009,12.025,AC20
BC003,1755019.995,5923000.006,12.048,AC20
BC004,1755030.006,5922999.996,12.115,AC20
BC005,1755040.009,5923000.003,12.087,AC20
BC006,1755050.003,5923000.007,12.160,AC20`

const headerAliases = {
  id: [
    "id",
    "pointid",
    "point",
    "pointno",
    "pointnumber",
    "ptno",
    "number",
    "name",
  ],
  easting: [
    "easting",
    "east",
    "x",
    "coordx",
    "xcoordinate",
  ],
  northing: [
    "northing",
    "north",
    "y",
    "coordy",
    "ycoordinate",
  ],
  elevation: [
    "elevation",
    "level",
    "rl",
    "z",
    "height",
    "reducedlevel",
  ],
  code: [
    "code",
    "featurecode",
    "description",
    "desc",
    "layer",
  ],
}

function normaliseHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "")
}

function parseDelimitedLine(line: string, delimiter: string) {
  if (delimiter === "whitespace") {
    return line.trim().split(/\s+/)
  }

  const values: string[] = []
  let value = ""
  let quoted = false

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]

    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"'
        index += 1
      } else {
        quoted = !quoted
      }
      continue
    }

    if (character === delimiter && !quoted) {
      values.push(value.trim())
      value = ""
      continue
    }

    value += character
  }

  values.push(value.trim())
  return values
}

function detectDelimiter(line: string) {
  const candidates = [",", "\t", ";"]
  const best = candidates
    .map((delimiter) => ({
      delimiter,
      columns: parseDelimitedLine(line, delimiter).length,
    }))
    .sort((a, b) => b.columns - a.columns)[0]

  return best && best.columns > 1
    ? best.delimiter
    : "whitespace"
}

function findHeaderIndex(headers: string[], aliases: string[]) {
  return headers.findIndex((header) => aliases.includes(header))
}

function parseSurveyText(
  text: string,
  fileName: string,
): ParsedSurveyFile {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 0 &&
        !line.startsWith("#") &&
        !line.startsWith("//"),
    )

  if (lines.length === 0) {
    throw new Error(`${fileName} does not contain any readable rows.`)
  }

  const delimiter = detectDelimiter(lines[0])
  const rows = lines.slice(0, maximumRows + 1).map((line) =>
    parseDelimitedLine(line, delimiter),
  )
  const firstHeaders = rows[0].map(normaliseHeader)
  const headerIndexes = {
    id: findHeaderIndex(firstHeaders, headerAliases.id),
    easting: findHeaderIndex(
      firstHeaders,
      headerAliases.easting,
    ),
    northing: findHeaderIndex(
      firstHeaders,
      headerAliases.northing,
    ),
    elevation: findHeaderIndex(
      firstHeaders,
      headerAliases.elevation,
    ),
    code: findHeaderIndex(firstHeaders, headerAliases.code),
  }
  const hasHeader =
    headerIndexes.easting >= 0 &&
    headerIndexes.northing >= 0 &&
    headerIndexes.elevation >= 0
  const dataRows = hasHeader ? rows.slice(1) : rows
  const inferredIndexes = hasHeader
    ? headerIndexes
    : dataRows[0]?.length >= 4
      ? {
          id: 0,
          easting: 1,
          northing: 2,
          elevation: 3,
          code: 4,
        }
      : {
          id: -1,
          easting: 0,
          northing: 1,
          elevation: 2,
          code: 3,
        }
  const warnings: string[] = []
  const points: SurveyPoint[] = []
  let skippedRows = 0

  dataRows.forEach((row, index) => {
    const easting = Number(row[inferredIndexes.easting])
    const northing = Number(row[inferredIndexes.northing])
    const elevation = Number(row[inferredIndexes.elevation])

    if (
      !Number.isFinite(easting) ||
      !Number.isFinite(northing) ||
      !Number.isFinite(elevation)
    ) {
      skippedRows += 1
      return
    }

    const rawId =
      inferredIndexes.id >= 0
        ? row[inferredIndexes.id]?.trim()
        : ""

    points.push({
      id: rawId || String(index + 1),
      easting,
      northing,
      elevation,
      code:
        inferredIndexes.code >= 0
          ? row[inferredIndexes.code]?.trim() ?? ""
          : "",
    })
  })

  if (points.length === 0) {
    throw new Error(
      `${fileName} needs readable Easting, Northing and Elevation columns.`,
    )
  }

  if (!hasHeader) {
    warnings.push(
      "No recognised header row was found. Column order was inferred as Point ID, Easting, Northing, Elevation and Code.",
    )
  }

  if (skippedRows > 0) {
    warnings.push(
      `${skippedRows.toLocaleString("en-NZ")} row(s) were skipped because their coordinates or elevation were invalid.`,
    )
  }

  if (lines.length > maximumRows + 1) {
    warnings.push(
      `Only the first ${maximumRows.toLocaleString("en-NZ")} rows were processed.`,
    )
  }

  return {
    name: fileName,
    points,
    warnings,
  }
}

function pointKey(point: SurveyPoint, cellSize: number) {
  return `${Math.floor(point.easting / cellSize)}:${Math.floor(
    point.northing / cellSize,
  )}`
}

function matchSurveyPoints(
  bottom: SurveyPoint[],
  top: SurveyPoint[],
  targetThicknessMm: number,
  toleranceMm: number,
  coordinateTolerance: number,
  mode: MatchMode,
  thicknessRule: ThicknessRule,
): MatchSummary {
  const safeCoordinateTolerance = Math.max(
    coordinateTolerance,
    0.0001,
  )
  const bottomById = new Map<string, number[]>()
  const coordinateGrid = new Map<string, number[]>()

  bottom.forEach((point, index) => {
    const normalisedId = point.id.trim().toLowerCase()
    const existingIds = bottomById.get(normalisedId)

    if (existingIds) {
      existingIds.push(index)
    } else {
      bottomById.set(normalisedId, [index])
    }

    const key = pointKey(point, safeCoordinateTolerance)
    const existingCell = coordinateGrid.get(key)

    if (existingCell) {
      existingCell.push(index)
    } else {
      coordinateGrid.set(key, [index])
    }
  })

  const usedBottom = new Set<number>()
  const results: ConformanceResult[] = []
  let unmatchedTop = 0

  function nearestCoordinateMatch(point: SurveyPoint) {
    const cellX = Math.floor(
      point.easting / safeCoordinateTolerance,
    )
    const cellY = Math.floor(
      point.northing / safeCoordinateTolerance,
    )
    let bestIndex = -1
    let bestDistance = Number.POSITIVE_INFINITY

    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        const candidates =
          coordinateGrid.get(
            `${cellX + offsetX}:${cellY + offsetY}`,
          ) ?? []

        candidates.forEach((candidateIndex) => {
          if (usedBottom.has(candidateIndex)) {
            return
          }

          const candidate = bottom[candidateIndex]
          const distance = Math.hypot(
            point.easting - candidate.easting,
            point.northing - candidate.northing,
          )

          if (
            distance <= safeCoordinateTolerance &&
            distance < bestDistance
          ) {
            bestDistance = distance
            bestIndex = candidateIndex
          }
        })
      }
    }

    return bestIndex >= 0
      ? {
          index: bestIndex,
          distance: bestDistance,
          method: "coordinate" as const,
        }
      : null
  }

  top.forEach((topPoint) => {
    let match: {
      index: number
      distance: number
      method: "point-id" | "coordinate"
    } | null = null

    if (mode !== "coordinate") {
      const idCandidates =
        bottomById.get(topPoint.id.trim().toLowerCase()) ?? []
      const availableIdIndex = idCandidates.find(
        (candidateIndex) => !usedBottom.has(candidateIndex),
      )

      if (availableIdIndex !== undefined) {
        const candidate = bottom[availableIdIndex]
        match = {
          index: availableIdIndex,
          distance: Math.hypot(
            topPoint.easting - candidate.easting,
            topPoint.northing - candidate.northing,
          ),
          method: "point-id",
        }
      }
    }

    if (!match && mode !== "point-id") {
      match = nearestCoordinateMatch(topPoint)
    }

    if (!match) {
      unmatchedTop += 1
      return
    }

    usedBottom.add(match.index)
    const bottomPoint = bottom[match.index]
    const thicknessMm =
      (topPoint.elevation - bottomPoint.elevation) * 1000
    const deviationMm = thicknessMm - targetThicknessMm
    const status =
      thicknessPasses(deviationMm, toleranceMm, thicknessRule)
        ? "pass"
        : "fail"

    results.push({
      id: topPoint.id || bottomPoint.id,
      easting: topPoint.easting,
      northing: topPoint.northing,
      bottomElevation: bottomPoint.elevation,
      bottomEasting: bottomPoint.easting,
      bottomNorthing: bottomPoint.northing,
      topElevation: topPoint.elevation,
      thicknessMm,
      deviationMm,
      status,
      matchMethod: match.method,
      horizontalDifference: match.distance,
      code: topPoint.code || bottomPoint.code,
    })
  })

  return {
    results,
    unmatchedBottom: bottom.length - usedBottom.size,
    unmatchedTop,
  }
}

function downloadText(
  content: string,
  fileName: string,
  mimeType: string,
) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = window.document.createElement("a")
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

function formatLevel(value: number) {
  return value.toFixed(3)
}

function formatMillimetres(value: number) {
  return (Math.abs(value) < 0.05 ? 0 : value).toFixed(1)
}

export default function PavementConformance() {
  const tr = useTranslation()
  const bottomInputRef = useRef<HTMLInputElement>(null)
  const topInputRef = useRef<HTMLInputElement>(null)
  const [bottomFile, setBottomFile] =
    useState<ParsedSurveyFile | null>(null)
  const [topFile, setTopFile] =
    useState<ParsedSurveyFile | null>(null)
  const [bottomState, setBottomState] = useState<PavementBottomState>({ ...defaultPavementBottom })
  const isBottomSurface = bottomState.mode === "surface"
  const bottomSurface = bottomState.document?.surfaces.find((surface) => surface.name === bottomState.surfaceName)
  const bottomDocument = useMemo<LandXmlDocument | undefined>(() => isBottomSurface && bottomState.document && bottomSurface ? { ...bottomState.document, surfaces: [bottomSurface], alignments: [], cogoPoints: [] } : undefined, [isBottomSurface, bottomState.document, bottomSurface])
  const bottomReferenceName = isBottomSurface ? bottomDocument ? `${bottomDocument.fileName} / ${bottomState.surfaceName}` : "" : bottomFile?.name ?? ""
  const bottomReady = isBottomSurface ? Boolean(bottomDocument) : Boolean(bottomFile)
  const [targetThicknessMm, setTargetThicknessMm] =
    useState(75)
  const [thicknessRule, setThicknessRule] = useState<ThicknessRule>("minimum")
  const [toleranceMm, setToleranceMm] = useState(20)
  const [coordinateTolerance, setCoordinateTolerance] =
    useState(0.05)
  const [matchMode, setMatchMode] =
    useState<MatchMode>("auto")
  const [error, setError] = useState("")
  const [designState, setDesignState] = useState<PavementDesignState>({ ...defaultPavementDesign })
  const [designReset, setDesignReset] = useState(0)
  const [workspace, setWorkspace] = useState<PavementWorkspaceState>({ ...defaultPavementWorkspace })
  function updateWorkspace(patch: Partial<PavementWorkspaceState>) { setWorkspace((value) => ({ ...value, ...patch })) }
  const selectedDocument = useMemo<LandXmlDocument | undefined>(() => {
    const base = designState.fslDocument ?? designState.alignmentDocument
    if (!base) return undefined
    const alignment = designState.alignmentDocument?.alignments.find((item) => item.name === designState.alignmentName)
    let preview = alignment
    try { if (alignment) preview = horizontalAlignment(alignment).preview() } catch { /* Keep unsupported geometry as a plan reference. */ }
    return { ...base, surfaces: designState.fslDocument?.surfaces.filter((item) => item.name === designState.surfaceName) ?? [], alignments: preview ? [preview] : [], cogoPoints: [] }
  }, [designState.fslDocument, designState.alignmentDocument, designState.alignmentName, designState.surfaceName])
  const mapKey = pavementMapKey(bottomReferenceName, topFile?.name)
  const savedMapSettings = useMemo(() => readMapSettings(mapKey), [mapKey])
  const [mapUpdates, setMapUpdates] = useState<Record<string, MapProjectSettings>>({})
  const [mapStorageFailed, setMapStorageFailed] = useState(false)
  const mapSettings = mapUpdates[mapKey] ?? savedMapSettings
  function updateMapSettings(settings: MapProjectSettings) {
    setMapUpdates((previous) => ({ ...previous, [mapKey]: settings }))
  }
  useEffect(() => {
    const changed = mapUpdates[mapKey]
    if (changed) setMapStorageFailed(!saveMapSettings(mapKey, changed))
  }, [mapKey, mapUpdates])

  const pointComparison = useMemo(() => {
    if (isBottomSurface || !bottomFile || !topFile) {
      return null
    }

    return matchSurveyPoints(
      bottomFile.points,
      topFile.points,
      targetThicknessMm,
      Math.max(toleranceMm, 0),
      Math.max(coordinateTolerance, 0.0001),
      matchMode,
      thicknessRule,
    )
  }, [
    isBottomSurface,
    bottomFile,
    coordinateTolerance,
    matchMode,
    thicknessRule,
    targetThicknessMm,
    toleranceMm,
    topFile,
  ])

  const bottomUnitError = isBottomSurface ? pavementDesignUnitError(bottomState.document) : ""
  const surfaceRequest = useMemo<SurfaceThicknessRequest | null>(() => isBottomSurface && bottomSurface && bottomState.document && topFile && !bottomUnitError ? { surface: bottomSurface, units: bottomState.document.units, points: topFile.points, targetMm: targetThicknessMm, toleranceMm, rule: thicknessRule } : null, [isBottomSurface, bottomSurface, bottomState.document, topFile, bottomUnitError, targetThicknessMm, toleranceMm, thicknessRule])
  const [surfaceWork, setSurfaceWork] = useState<{ request: SurfaceThicknessRequest; percent: number; result?: SurfaceThicknessResult; error?: string } | null>(null)
  useEffect(() => {
    if (!surfaceRequest) { setSurfaceWork(null); return }
    let active = true
    let worker: Worker | undefined
    setSurfaceWork({ request: surfaceRequest, percent: 0 })
    try {
      worker = new Worker(new URL("../workers/pavementBottomSurface.worker.ts", import.meta.url), { type: "module" })
      worker.onmessage = (event) => {
        if (!active) return
        if (event.data.type === "progress") setSurfaceWork({ request: surfaceRequest, percent: event.data.percent })
        else {
          setSurfaceWork(event.data.type === "result" ? { request: surfaceRequest, percent: 100, result: event.data.result } : { request: surfaceRequest, percent: 0, error: event.data.message })
          worker?.terminate()
        }
      }
      worker.onerror = () => { if (active) setSurfaceWork({ request: surfaceRequest, percent: 0, error: "The bottom surface check stopped. Clip the TIN to the work area and try again." }); worker?.terminate() }
      worker.postMessage(surfaceRequest)
    } catch (error) { worker?.terminate(); setSurfaceWork({ request: surfaceRequest, percent: 0, error: error instanceof Error ? error.message : "The bottom surface check could not start." }) }
    return () => { active = false; worker?.terminate() }
  }, [surfaceRequest])
  const currentSurfaceWork = surfaceWork?.request === surfaceRequest ? surfaceWork : null
  const comparison: MatchSummary | null = isBottomSurface ? currentSurfaceWork?.result ?? null : pointComparison
  const surfaceBusy = Boolean(surfaceRequest && (!currentSurfaceWork || (!currentSurfaceWork.result && !currentSurfaceWork.error)))
  const surfaceError = isBottomSurface ? bottomUnitError || currentSurfaceWork?.error || "" : ""
  const unassessed = comparison?.unassessed ?? noUnassessed
  const visibleUnassessed = workspace.filter === "all" || workspace.filter === "unassessed" ? unassessed : noUnassessed
  const cutoffMm = workspace.cutoffMm ?? targetThicknessMm
  const filteredResults = useMemo(() => filterThicknessPoints(comparison?.results ?? [], workspace.filter, cutoffMm, toleranceMm, thicknessRule), [comparison, workspace.filter, cutoffMm, toleranceMm, thicknessRule])
  const filterLabel = isBottomSurface && workspace.filter === "all" ? "All top / asbuilt points" : thicknessFilterLabel(workspace.filter, cutoffMm, thicknessRule)
  const statistics = useMemo(() => {
    let minimum = Infinity, maximum = -Infinity, sum = 0, passed = 0
    for (const row of filteredResults) {
      minimum = Math.min(minimum, row.thicknessMm); maximum = Math.max(maximum, row.thicknessMm); sum += row.thicknessMm
      if (row.status === "pass") passed++
    }
    return { minimum: filteredResults.length ? minimum : 0, maximum: filteredResults.length ? maximum : 0, average: filteredResults.length ? sum / filteredResults.length : 0, passed, failed: filteredResults.length - passed, compliance: filteredResults.length ? passed / filteredResults.length * 100 : 0 }
  }, [filteredResults])

  async function readFile(
    file: File,
    role: "bottom" | "top",
  ) {
    if (file.size > maximumFileSize) {
      setError(`${file.name} is larger than 50 MB.`)
      return
    }

    try {
      const parsed = parseSurveyText(await file.text(), file.name)

      if (role === "bottom") {
        setBottomFile(parsed)
      } else {
        setTopFile(parsed)
      }
      trackToolAction("pavement", "import_complete", { source: "upload" })
      setError("")
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "The selected survey file could not be read.",
      )
    }
  }

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>,
    role: "bottom" | "top",
  ) {
    const file = event.target.files?.[0]
    if (file) {
      void readFile(file, role)
    }
    event.target.value = ""
  }

  function handleDrop(
    event: DragEvent<HTMLDivElement>,
    role: "bottom" | "top",
  ) {
    event.preventDefault()
    const file = event.dataTransfer.files?.[0]
    if (file) {
      void readFile(file, role)
    }
  }

  function loadDemo() {
    setBottomState({ ...defaultPavementBottom })
    setDesignState({ ...defaultPavementDesign })
    setWorkspace({ ...defaultPavementWorkspace })
    setDesignReset((value) => value + 1)
    setBottomFile(
      parseSurveyText(demoBottom, "demo-bottom-base.csv"),
    )
    setTopFile(
      parseSurveyText(demoTop, "demo-top-ac20.csv"),
    )
    setTargetThicknessMm(250)
    setThicknessRule("minimum")
    setToleranceMm(20)
    setCoordinateTolerance(0.05)
    setMatchMode("auto")
    setMapUpdates((previous) => ({ ...previous, [pavementMapKey("demo-bottom-base.csv", "demo-top-ac20.csv")]: { sourceCrs: {}, defaultCrs: "EPSG:2193", basemap: "street", opacity: 90 } }))
    setError("")
  }

  function reset() {
    setThicknessRule("minimum")
    setTargetThicknessMm(75)
    setBottomFile(null)
    setTopFile(null)
    setBottomState({ ...defaultPavementBottom })
    setDesignState({ ...defaultPavementDesign })
    setWorkspace({ ...defaultPavementWorkspace })
    setDesignReset((value) => value + 1)
    setError("")
  }

  const structuredReport = useMemo<SurveyReport | null>(() => {
    if (!comparison || !bottomReferenceName || !topFile) return null
    const overlay = withPavementDxf({ name: "Reference", format: "DXF", points: [], lines: [], polygons: [], warnings: [] }, workspace.overlays, workspace.hiddenLayers)
    return {
      title: "Pavement Thickness Conformance Report", project: `${bottomReferenceName} / ${topFile.name}`, createdAt: new Date().toISOString(),
      metadata: [["Bottom reference", bottomReferenceName], ["Bottom source type", isBottomSurface ? "LandXML TIN surface" : "Survey points"], ["Bottom surface", isBottomSurface ? bottomState.surfaceName : "Not applicable"], ["Top file", topFile.name], ...thicknessCriteriaMetadata(targetThicknessMm, toleranceMm, thicknessRule), ["Point filter / report scope", filterLabel], ["Filter cutoff (mm)", cutoffMm], ["Coordinate match tolerance (m)", isBottomSurface ? null : coordinateTolerance], ["Assessment method", isBottomSurface ? "Bottom TIN interpolated at original top-point XY" : matchMode], ["CRS", mapSettings.defaultCrs || "Not specified"], ["Common vertical datum", designState.datum || "Confirm a common height datum"], ["Alignment", designState.alignmentName || "None"], ["DXF reference files", workspace.overlays.map((layer) => layer.name).join("; ") || "None"], ["Visible DXF layers", Object.keys(overlay.pointColours ?? {}).join("; ") || "None"]],
      summary: [["Assessed thickness points", comparison.results.length], ["Unassessed top points", unassessed.length], ["Points in report filter", filteredResults.length + visibleUnassessed.length], ["Passing in filter", statistics.passed], ["Failing in filter", statistics.failed], ["Unmatched bottom survey points", isBottomSurface ? null : comparison.unmatchedBottom], ["Unmatched top survey points", isBottomSurface ? null : comparison.unmatchedTop]],
      columns: ["Point ID", "Easting", "Northing", "Bottom RL", "Top RL", "Thickness (mm)", thicknessRule === "minimum" ? "Difference from minimum (mm)" : "Deviation from target (mm)", "Thickness class", "Status", "Assessment method", "Horizontal difference (m)", "Code"],
      rows: [...filteredResults.map((row) => [row.id, row.easting, row.northing, row.bottomElevation, row.topElevation, row.thicknessMm, row.deviationMm, thicknessClass(row, toleranceMm, thicknessRule), row.status.toUpperCase(), row.matchMethod, row.horizontalDifference, row.code]), ...visibleUnassessed.map((row) => [row.id, row.easting, row.northing, null, row.topElevation, null, null, "UNASSESSED", row.reason, "bottom-tin", null, row.code])],
      notes: ["Report scope follows the selected thickness filter. Passing, failing and compliance statistics use assessed points only. Unassessed points have no reliable bottom level and are never counted as passes or assigned a zero thickness.", isBottomSurface ? "Thickness = measured top RL minus the bottom TIN level interpolated at the top point's original Easting/Northing. No matching point IDs are needed. Surface holes, points outside the TIN, missing levels and overlapping triangles with conflicting levels remain unassessed; no extrapolation is applied." : "Thickness = measured top RL minus matched bottom survey RL. Unmatched points are not assessed.", thicknessColourNote(thicknessRule), "All files and DXF references must share a metre grid and common vertical datum. Background imagery is not included; the PDF uses a source-grid plan with visible DXF strings (up to 10,000 line segments).", ...(comparison.rejectedFaces ? [`Ignored ${comparison.rejectedFaces} invalid or degenerate bottom TIN faces.`] : []), ...(isBottomSurface ? bottomState.document?.warnings ?? [] : bottomFile?.warnings ?? []), ...topFile.warnings, ...workspace.overlays.flatMap((layer) => layer.warnings)],
      plot: { points: [...filteredResults.map((row) => ({ easting: row.easting, northing: row.northing, colour: pavementThicknessColours[thicknessClass(row, toleranceMm, thicknessRule)], label: `${row.thicknessMm.toFixed(0)} mm` })), ...visibleUnassessed.map((row) => ({ easting: row.easting, northing: row.northing, colour: "#94a3b8", label: "Unassessed" }))], lines: [...pavementReportLines(overlay), ...(selectedDocument?.alignments ?? []).map((alignment) => ({ points: alignment.points, colour: "#eab308" }))], legend: { ...thicknessLegend(thicknessRule), ...(visibleUnassessed.length ? { UNASSESSED: "#94a3b8" } : {}) } },
    }
  }, [comparison, bottomReferenceName, isBottomSurface, bottomState.document, bottomState.surfaceName, bottomFile, topFile, workspace.overlays, workspace.hiddenLayers, targetThicknessMm, toleranceMm, thicknessRule, filterLabel, cutoffMm, coordinateTolerance, matchMode, mapSettings.defaultCrs, designState.datum, designState.alignmentName, filteredResults, statistics, selectedDocument, unassessed, visibleUnassessed])

  function exportReport() {
    if (!structuredReport) return
    trackToolAction("pavement", "export_prepared", { format: "csv" })
    downloadText(createReportCsv(structuredReport), `pavement-conformance-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv;charset=utf-8")
  }

  return (
    <div className="relative z-10 min-h-screen px-6 py-20 md:py-24">
      <PageSeo
        title={tr("Pavement FSL and Thickness Conformance Report | SurveyTool.io")}
        description={tr("Compare asbuilt pavement points with an FSL LandXML surface, calculate alignment chainages and offsets, check layer thickness and export conformance reports.")}
        canonicalUrl="https://www.surveytool.io/tools/pavement-conformance"
      />

      <div className="mx-auto max-w-7xl">
        <ProjectPanel tool="pavement" state={{bottomFile,topFile,targetThicknessMm,toleranceMm,thicknessRule,coordinateTolerance,matchMode,mapSettings,designState,workspace,bottomState}} onRestore={(state)=>{
          for(const key of ["bottomFile","topFile"])if(state[key]!==null){const file=record(state[key]);assertPointLayer({...file,format:"CSV"})}
          const target=Number(state.targetThicknessMm),tolerance=Number(state.toleranceMm),distance=Number(state.coordinateTolerance)
          if(![target,tolerance,distance].every(Number.isFinite)||target<0||tolerance<0||distance<=0||!["auto","point-id","coordinate"].includes(String(state.matchMode)))throw new Error("Invalid saved pavement settings.")
          const bottom=state.bottomFile as ParsedSurveyFile|null,top=state.topFile as ParsedSurveyFile|null
          const restoredMap=readMapSettings("restore",{getItem:()=>JSON.stringify(state.mapSettings??null)})
          const restoredDesign=restorePavementDesign(state.designState)
          const restoredWorkspace=restorePavementWorkspace(state.workspace)
          const restoredBottom=restorePavementBottom(state.bottomState)
          const restoredThicknessRule=restoreThicknessRule(state.thicknessRule)
          setMapUpdates((previous)=>({...previous,[pavementMapKey(restoredBottom.mode === "surface" ? restoredBottom.document && restoredBottom.surfaceName ? `${restoredBottom.document.fileName} / ${restoredBottom.surfaceName}` : "" : bottom?.name,top?.name)]:restoredMap}))
          setBottomState(restoredBottom);setWorkspace(restoredWorkspace);setDesignState(restoredDesign);setDesignReset((value)=>value+1)
          setBottomFile(state.bottomFile as ParsedSurveyFile|null);setTopFile(state.topFile as ParsedSurveyFile|null);setTargetThicknessMm(target);setToleranceMm(tolerance);setThicknessRule(restoredThicknessRule);setCoordinateTolerance(distance);setMatchMode(state.matchMode as MatchMode);setError("")
        }}/>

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
              {tr("Pavement Conformance Report")}
            </h1>
            <p className="mt-4 max-w-3xl text-lg leading-8 text-slate-400">
              {tr("Check asbuilt pavement levels against the selected FSL design, show alignment chainages and offsets, or compare bottom and top surveys for constructed layer thickness.")}
            </p>
          </div>

          <div className="inline-flex w-fit items-center gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-200">
            <ShieldCheck size={20} />
            {tr("Files stay inside your browser")}
          </div>
        </div>

        <section className="mt-10 grid gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <label className="block text-sm text-slate-300">{tr("Bottom layer input")}<select aria-label={tr("Bottom layer source")} value={bottomState.mode} onChange={(event) => { setBottomState({ ...bottomState, mode: event.target.value as PavementBottomState["mode"] }); if (workspace.filter === "unassessed") updateWorkspace({ filter: "all" }) }} className="ml-3 rounded-xl border border-white/15 bg-slate-950 px-4 py-2.5 text-white"><option value="points">{tr("Survey points · CSV / TXT")}</option><option value="surface">{tr("Surface · LandXML")}</option></select></label>
            {isBottomSurface ? <PavementBottomSurfaceInput key={`bottom-${designReset}`} state={bottomState} onChange={setBottomState} /> : <UploadCard title={tr("1. Bottom layer survey (for thickness)")} description={tr("Subgrade, subbase, basecourse or lower pavement points. You can also choose a LandXML surface above. Optional for the FSL check.")} file={bottomFile} onChoose={() => bottomInputRef.current?.click()} onDrop={(event) => handleDrop(event, "bottom")} />}
          </div>
          <UploadCard
            title={tr("2. Top / asbuilt survey")}
            description={tr("Measured pavement points to compare with the FSL design, or the top of the layer for thickness checks.")}
            file={topFile}
            onChoose={() => topInputRef.current?.click()}
            onDrop={(event) => handleDrop(event, "top")}
          />
        </section>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={loadDemo}
            className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold transition hover:bg-white/10"
          >
            {tr("Load demo data")}
          </button>
          {(bottomFile || topFile || bottomState.document || designState.alignmentDocument || designState.fslDocument) && (
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold transition hover:bg-white/10"
            >
              <RotateCcw size={16} />
              {tr("Start over")}
            </button>
          )}
        </div>

        <input
          ref={bottomInputRef}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          onChange={(event) =>
            handleFileChange(event, "bottom")
          }
          className="hidden"
        />
        <input
          ref={topInputRef}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          onChange={(event) => handleFileChange(event, "top")}
          className="hidden"
        />

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-2xl border border-rose-400/20 bg-rose-400/10 p-5 text-rose-200"
          >
            <strong className="block">{tr("Could not read this file")}</strong>
            <span className="mt-1 block text-sm text-rose-200/80">
              {error}
            </span>
          </div>
        )}

        {(bottomFile?.warnings.length || topFile?.warnings.length) ? (
          <section className="mt-6 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5 text-sm text-amber-200">
            <h2 className="font-semibold">{tr("File notes")}</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-amber-200/80">
              {[
                ...(bottomFile?.warnings ?? []),
                ...(topFile?.warnings ?? []),
              ].map((warning, index) => (
                <li key={`${warning}-${index}`}>{warning}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <PavementDxfLayers key={`dxf-${designReset}`} state={workspace} onChange={updateWorkspace} />
        <PavementDesignPanel workspace={workspace} onWorkspaceChange={updateWorkspace} key={designReset} state={designState} onChange={setDesignState} measured={topFile} mapSettings={mapSettings} onMapChange={updateMapSettings} />

        {bottomReady && topFile && (
          <div className="mt-8 space-y-8">
            <section className="rounded-3xl border border-white/10 bg-white/5 p-6">
              <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">
                    {tr("Conformance settings")}
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold">
                    {tr("Thickness acceptance and point matching")}
                  </h2>
                  {isBottomSurface && <p className="mt-2 text-sm text-slate-400">{tr("Bottom RL comes from the selected TIN at each top/asbuilt point’s XY. Point-ID and nearest-point matching are not used.")}</p>}
                </div>

                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <label className="text-sm text-slate-300"><span className="mb-2 block">{tr("Thickness rule")}</span><select aria-label={tr("Thickness acceptance rule")} value={thicknessRule} onChange={(event) => setThicknessRule(event.target.value as ThicknessRule)} className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-2.5 text-white outline-none focus:border-cyan-400"><option value="minimum">{tr("Minimum only · no upper limit")}</option><option value="target-tolerance">{tr("Target ± tolerance")}</option></select></label>
                  <NumberControl
                    label={thicknessRule === "minimum" ? tr("Minimum thickness (mm)") : tr("Target thickness (mm)")}
                    value={targetThicknessMm}
                    minimum={0}
                    step={1}
                    onChange={setTargetThicknessMm}
                  />
                  {thicknessRule === "target-tolerance" && <NumberControl
                    label={tr("Allowed ± (mm)")}
                    value={toleranceMm}
                    minimum={0}
                    step={1}
                    onChange={setToleranceMm}
                  />}
                  {!isBottomSurface && <>
                  <NumberControl
                    label={tr("XY tolerance (m)")}
                    value={coordinateTolerance}
                    minimum={0.001}
                    step={0.01}
                    onChange={setCoordinateTolerance}
                  />
                  <label className="text-sm text-slate-300">
                    <span className="mb-2 block">{tr("Match points by")}</span>
                    <select
                      value={matchMode}
                      onChange={(event) =>
                        setMatchMode(event.target.value as MatchMode)
                      }
                      className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-2.5 text-white outline-none focus:border-cyan-400"
                    >
                      <option value="auto">{tr("ID, then coordinates")}</option>
                      <option value="point-id">{tr("Point ID only")}</option>
                      <option value="coordinate">{tr("Coordinates only")}</option>
                    </select>
                  </label>
                  </>}
                </div>
              </div>
              <p className="mt-4 text-sm text-cyan-200">{thicknessAcceptanceLabel(targetThicknessMm, toleranceMm, thicknessRule)}. {thicknessRule === "minimum" ? tr("At or above the minimum passes; anything below fails.") : tr("Thickness must fall within the target ± tolerance.")} {tr("FSL point-level conformance uses its separate lower / upper tolerances above.")}</p>
            </section>

            <section className="rounded-3xl border border-white/10 bg-white/5 p-5" aria-label={tr("Thickness point filters")}>
              <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">{tr("Thickness point filters")}</h2><p className="mt-2 text-sm text-slate-400">{tr("Map, table, summary and report downloads follow this filter.")}</p></div><label className="text-sm text-slate-300">{tr("Filter cutoff (mm)")}<input aria-label={tr("Thickness filter cutoff (mm)")} type="number" min="0" step="1" value={cutoffMm} onChange={(event) => { if (Number.isFinite(event.target.valueAsNumber) && event.target.valueAsNumber >= 0) updateWorkspace({ cutoffMm: event.target.valueAsNumber }) }} className="ml-3 w-28 rounded-xl border border-white/15 bg-slate-950 px-3 py-2.5 text-white" /></label></div>
              <div className="mt-4 flex flex-wrap gap-3">{([["all", "All points"], ["below", `Below ${cutoffMm} mm`], ["at-above", `At / above ${cutoffMm} mm`], ["outside", thicknessRule === "minimum" ? "Below required minimum" : "Outside tolerance"], ...(isBottomSurface ? [["unassessed", "Unassessed"]] : [])] as Array<[ThicknessFilter, string]>).map(([value, label]) => <button key={value} type="button" aria-pressed={workspace.filter === value} onClick={() => updateWorkspace({ filter: value })} className={`rounded-full border px-4 py-2 text-sm ${workspace.filter === value ? "border-cyan-300 bg-cyan-300 text-slate-950" : "border-white/20 text-slate-300"}`}>{label}</button>)}{workspace.cutoffMm !== null && <button type="button" className="text-xs text-slate-400 underline" onClick={() => updateWorkspace({ cutoffMm: null })}>{tr("Follow required thickness")}</button>}</div>
              <p className="mt-3 text-xs text-slate-400">{tr("Showing")} {(filteredResults.length + visibleUnassessed.length).toLocaleString()} of {(isBottomSurface ? topFile.points.length : comparison?.results.length ?? 0).toLocaleString()} {isBottomSurface ? tr("top/asbuilt points") : tr("matched points")}. {workspace.cutoffMm === null ? tr("Cutoff follows the required thickness.") : tr("Custom filter cutoff; the thickness acceptance rule is unchanged.")}</p>
            </section>

            {surfaceBusy ? <section role="status" className="rounded-3xl border border-cyan-300/20 bg-cyan-300/5 p-6 text-cyan-100">{tr("Checking top points against bottom TIN…")} {currentSurfaceWork?.percent ?? 0}%</section> : surfaceError ? <section role="alert" className="rounded-3xl border border-amber-400/20 bg-amber-400/5 p-6 text-amber-200">{surfaceError}</section> : comparison && (comparison.results.length > 0 || unassessed.length > 0) && statistics ? (
              <>
                <section>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <h2 className="text-2xl font-semibold">
                        {tr("Thickness summary · current filter")}
                      </h2>
                      <p className="mt-2 text-sm text-slate-400">
                        {thicknessAcceptanceLabel(targetThicknessMm, toleranceMm, thicknessRule)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={exportReport}
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
                    >
                      <Download size={17} />
                      {tr("Download CSV report")}
                    </button>
                  </div>

                  <div className="mt-5"><ReportDownloads report={structuredReport}/></div>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
                    <SummaryCard
                      label={tr("Visible")}
                      value={(filteredResults.length + visibleUnassessed.length).toLocaleString("en-NZ")}
                    />
                    <SummaryCard
                      label={tr("Passed")}
                      value={statistics.passed.toLocaleString("en-NZ")}
                      tone="pass"
                    />
                    <SummaryCard
                      label={tr("Failed")}
                      value={statistics.failed.toLocaleString("en-NZ")}
                      tone="fail"
                    />
                    <SummaryCard
                      label={tr("Compliance")}
                      value={filteredResults.length ? `${statistics.compliance.toFixed(1)}%` : "—"}
                      tone={filteredResults.length && statistics.failed === 0 ? "pass" : "neutral"}
                    />
                    <SummaryCard
                      label={tr("Average")}
                      value={filteredResults.length ? `${statistics.average.toFixed(0)} mm` : "—"}
                    />
                    <SummaryCard
                      label={tr("Range")}
                      value={filteredResults.length ? `${statistics.minimum.toFixed(0)}–${statistics.maximum.toFixed(0)} mm` : "—"}
                    />
                  </div>

                  {!isBottomSurface && (comparison.unmatchedBottom > 0 ||
                    comparison.unmatchedTop > 0) && (
                    <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm text-amber-200">
                      <AlertTriangle size={19} className="mt-0.5 shrink-0" />
                      <span>
                        {comparison.unmatchedBottom.toLocaleString("en-NZ")} {tr("bottom and")} {" "}
                        {comparison.unmatchedTop.toLocaleString("en-NZ")} {tr("top point(s) were not matched. Adjust the matching method or XY tolerance if required.")}
                      </span>
                    </div>
                  )}
                </section>

                {unassessed.length > 0 && <p role="status" className="rounded-2xl border border-slate-400/20 bg-slate-400/5 p-4 text-sm text-slate-300">{unassessed.length.toLocaleString()} {tr("top point(s) have no reliable bottom TIN level and remain unassessed. Grey points are shown under All points or Unassessed; thickness filters exclude them.")}</p>}
                <ConformanceMap unassessed={visibleUnassessed} bottomDocument={bottomDocument} results={filteredResults} settings={mapSettings} onChange={updateMapSettings} storageFailed={mapStorageFailed} workspace={workspace} onWorkspaceChange={updateWorkspace} document={selectedDocument} design={designState} targetMm={targetThicknessMm} toleranceMm={toleranceMm} thicknessRule={thicknessRule} scope={filterLabel} />
                <ResultsTable results={filteredResults} unassessed={visibleUnassessed} thicknessRule={thicknessRule} />
              </>
            ) : (
              <section className="rounded-3xl border border-amber-400/20 bg-amber-400/5 p-6 text-amber-200">
                <h2 className="font-semibold">{tr("No matched points")}</h2>
                <p className="mt-2 text-sm text-amber-200/80">
                  {isBottomSurface ? tr("Select a usable bottom TIN and load the top/asbuilt point file. Points outside the surface are not extrapolated.") : tr("Increase the XY tolerance or switch the matching method. Point ID matching requires the same IDs in both files.")}
                </p>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

type UploadCardProps = {
  title: string
  description: string
  file: ParsedSurveyFile | null
  onChoose: () => void
  onDrop: (event: DragEvent<HTMLDivElement>) => void
}

function UploadCard({
  title,
  description,
  file,
  onChoose,
  onDrop,
}: UploadCardProps) {
  const tr = useTranslation()
  return (
    <div
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
      className="rounded-3xl border border-dashed border-white/20 bg-white/5 p-7 transition hover:border-cyan-400/60"
    >
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-cyan-400/10 p-3 text-cyan-300">
          {file ? <FileSpreadsheet size={27} /> : <Upload size={27} />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            {description}
          </p>

          {file && (
            <div className="mt-4 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-4">
              <p className="truncate font-semibold text-emerald-200">
                {file.name}
              </p>
              <p className="mt-1 text-sm text-emerald-200/70">
                {file.points.length.toLocaleString("en-NZ")} {tr("readable points")}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={onChoose}
            className="mt-5 rounded-full bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
          >
            {file ? tr("Replace file") : tr("Choose CSV or TXT")}
          </button>
        </div>
      </div>
    </div>
  )
}

type NumberControlProps = {
  label: string
  value: number
  minimum: number
  step: number
  onChange: (value: number) => void
}

function NumberControl({
  label,
  value,
  minimum,
  step,
  onChange,
}: NumberControlProps) {
  return (
    <label className="text-sm text-slate-300">
      <span className="mb-2 block">{label}</span>
      <input
        type="number"
        value={value}
        min={minimum}
        step={step}
        onChange={(event) => {
          const nextValue = Number(event.target.value)
          if (Number.isFinite(nextValue)) {
            onChange(Math.max(minimum, nextValue))
          }
        }}
        className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-2.5 text-white outline-none focus:border-cyan-400"
      />
    </label>
  )
}

function SummaryCard({
  label,
  value,
  tone = "neutral",
}: {
  label: string
  value: string
  tone?: "neutral" | "pass" | "fail"
}) {
  const toneClasses = {
    neutral: "border-white/10 bg-white/5 text-white",
    pass: "border-emerald-400/20 bg-emerald-400/5 text-emerald-200",
    fail: "border-rose-400/20 bg-rose-400/5 text-rose-200",
  }

  return (
    <div className={`rounded-2xl border p-5 ${toneClasses[tone]}`}>
      <p className="text-xs uppercase tracking-[0.18em] opacity-60">
        {label}
      </p>
      <p className="mt-3 text-2xl font-bold">{value}</p>
    </div>
  )
}

function ConformanceMap({ unassessed, bottomDocument, results, settings, onChange, storageFailed, workspace, onWorkspaceChange, document, design, targetMm, toleranceMm, thicknessRule, scope }: {
  unassessed: UnassessedThicknessPoint[]; bottomDocument?: LandXmlDocument; results: ConformanceResult[]; settings: MapProjectSettings; onChange: (settings: MapProjectSettings) => void; storageFailed: boolean; workspace: PavementWorkspaceState; onWorkspaceChange: (patch: Partial<PavementWorkspaceState>) => void; document?: LandXmlDocument; design: PavementDesignState; targetMm: number; toleranceMm: number; thicknessRule: ThicknessRule; scope: string
}) {
  const tr = useTranslation()
  const [catalogue, setCatalogue] = useState<MapCrs[]>([]), [catalogueError, setCatalogueError] = useState(""), [retry, setRetry] = useState(0)
  useEffect(() => { let active = true; setCatalogueError(""); loadCrsCatalogue().then((value) => { if (active) setCatalogue(value) }).catch(() => { if (active) setCatalogueError("The coordinate-system catalogue could not load.") }); return () => { active = false } }, [retry])
  const crs = catalogue.find((entry) => entry.code === settings.defaultCrs)
  const geometry = useMemo(() => buildPavementMapGeometry(results, toleranceMm, unassessed, thicknessRule), [results, toleranceMm, unassessed, thicknessRule])
  const points = useMemo<PavementMeasurement[]>(() => [...results.map((row) => ({ id: row.id, easting: row.easting, northing: row.northing, elevation: row.topElevation, code: row.code, thicknessMm: row.thicknessMm, deviationMm: row.deviationMm, status: thicknessClass(row, toleranceMm, thicknessRule), colour: pavementThicknessColours[thicknessClass(row, toleranceMm, thicknessRule)], bottom: { easting: row.bottomEasting, northing: row.bottomNorthing, elevation: row.bottomElevation } })), ...unassessed.map((row) => ({ id: row.id, easting: row.easting, northing: row.northing, elevation: row.topElevation, code: row.code, status: `UNASSESSED · ${row.reason}`, colour: "#94a3b8" }))], [results, toleranceMm, unassessed, thicknessRule])
  return <section className="min-w-0 space-y-5 rounded-3xl border border-white/10 bg-white/5 p-5 md:p-6" aria-label={tr("Pavement thickness map")}>
    <div className="flex flex-wrap items-center justify-between gap-4"><h2 className="text-2xl font-semibold">{tr("Thickness conformance map")}</h2><div className="flex flex-wrap gap-4 text-xs">{Object.entries(geometry.pointColours ?? pavementThicknessColours).map(([label, colour]) => <span key={label} className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: colour }} />{label}</span>)}</div></div>
    <p className="text-sm text-slate-400">{scope}. {thicknessRule === "minimum" ? tr("Blue points meet or exceed the minimum; red points are below it. No upper thickness limit.") : tr("Colour limits use target ± tolerance.")} {tr("Larger red dots indicate a greater thickness shortfall. Numbers show thickness in millimetres.")}</p>
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><CrsPicker label={tr("Pavement survey (both files)")} value={settings.defaultCrs} catalogue={catalogue} loading={!catalogue.length && !catalogueError} onChange={(code) => onChange({ ...settings, defaultCrs: code })} note={tr("Choose the common metre survey grid used by the points, alignment, FSL and DXF strings. No input coordinates or heights are converted.")} /><div className="space-y-4 rounded-2xl border border-white/10 bg-slate-950/40 p-4"><label className="block text-sm text-slate-300">{tr("Background")}<select aria-label={tr("Pavement background")} value={settings.basemap} onChange={(event) => onChange({ ...settings, basemap: event.target.value as Basemap })} className="mt-2 w-full rounded-xl border border-white/15 bg-slate-950 px-3 py-3 text-sm"><option value="street">{tr("Street map")}</option><option value="aerial">{tr("Aerial / satellite (Esri)")}</option><option value="none">{tr("Source-grid plan")}</option></select></label><label className="block text-xs text-slate-300">{tr("Point opacity ·")} {settings.opacity}%<input aria-label={tr("Pavement point opacity")} type="range" min="0" max="100" value={settings.opacity} onChange={(event) => onChange({ ...settings, opacity: Number(event.target.value) })} className="mt-3 w-full accent-cyan-400" /></label><p className="text-xs text-slate-400">{storageFailed ? tr("Map preferences could not be saved on this device.") : tr("Map preferences, DXF layers and filters are included in saved projects.")}</p></div></div>
    {catalogueError && <p role="alert" className="text-sm text-amber-200">{catalogueError} <button type="button" className="underline" onClick={() => setRetry((value) => value + 1)}>{tr("Retry")}</button></p>}
    {results.length === 0 && unassessed.length === 0 && <p role="status" className="text-sm text-amber-200">{tr("No points match this thickness filter. Choose All points or change the cutoff.")}</p>}
    <PavementFieldMap geometry={geometry} document={document} bottomDocument={bottomDocument} points={points} settings={settings} crs={crs} state={workspace} onChange={onWorkspaceChange} alignmentName={design.alignmentName} interval={design.labelInterval} mode="thickness" scope={scope} datum={design.datum} criteria={{ targetMm, toleranceMm, thicknessRule }} />
  </section>
}

function ResultsTable({ results, unassessed, thicknessRule }: { results: ConformanceResult[]; unassessed: UnassessedThicknessPoint[]; thicknessRule: ThicknessRule }) {
  const tr = useTranslation()
  const rows = [...results.map((row) => ({ ...row, reason: "" })), ...unassessed.map((row) => ({ ...row, bottomElevation: null, thicknessMm: null, deviationMm: null, status: "unassessed" }))]
  const displayedResults = rows.slice(0, 500)

  return (
    <section className="rounded-3xl border border-white/10 bg-white/5 p-5 md:p-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">
          {tr("Point results")}
        </p>
        <h2 className="mt-2 text-2xl font-semibold">
          {tr("Pavement point results")}
        </h2>
        <p className="mt-2 text-sm text-slate-400">
          {tr("Showing")} {displayedResults.length.toLocaleString("en-NZ")} of {" "}
          {rows.length.toLocaleString("en-NZ")} {tr("points in the current filter. Report downloads include every point in this filter.")}
          {" "}{tr("Status uses unrounded thickness; displayed thicknesses are rounded to 0.1 mm.")}
        </p>
      </div>

      <div className="mt-5 overflow-x-auto rounded-2xl border border-white/10">
        <table className="min-w-full divide-y divide-white/10 text-left text-sm">
          <thead className="bg-slate-950/80 text-xs uppercase tracking-[0.14em] text-slate-500">
            <tr>
              <TableHeader>{tr("Point")}</TableHeader>
              <TableHeader>{tr("Easting")}</TableHeader>
              <TableHeader>{tr("Northing")}</TableHeader>
              <TableHeader>{tr("Bottom RL")}</TableHeader>
              <TableHeader>{tr("Top RL")}</TableHeader>
              <TableHeader>{tr("Thickness")}</TableHeader>
              <TableHeader>{thicknessRule === "minimum" ? tr("Difference from minimum") : tr("Deviation from target")}</TableHeader>
              <TableHeader>{tr("Status")}</TableHeader>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {displayedResults.map((result, index) => (
              <tr
                key={`${result.id}-${index}`}
                className="bg-white/[0.02] text-slate-300"
              >
                <TableCell>
                  <div className="font-semibold text-white">
                    {result.id}
                  </div>
                  {result.code && (
                    <div className="mt-1 text-xs text-slate-500">
                      {result.code}
                    </div>
                  )}
                </TableCell>
                <TableCell>{result.easting.toFixed(3)}</TableCell>
                <TableCell>{result.northing.toFixed(3)}</TableCell>
                <TableCell>{result.bottomElevation === null ? "—" : formatLevel(result.bottomElevation)}</TableCell>
                <TableCell>{formatLevel(result.topElevation)}</TableCell>
                <TableCell>
                  {result.thicknessMm === null ? "—" : `${formatMillimetres(result.thicknessMm)} mm`}
                </TableCell>
                <TableCell>
                  {result.deviationMm === null ? "—" : `${result.deviationMm >= 0 ? "+" : ""}${formatMillimetres(result.deviationMm)} mm`}
                </TableCell>
                <TableCell>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      result.status === "pass"
                        ? "bg-emerald-400/10 text-emerald-200"
                        : result.status === "fail" ? "bg-rose-400/10 text-rose-200" : "bg-slate-400/10 text-slate-300"
                    }`}
                  >
                    {result.status === "pass" ? (
                      <CheckCircle2 size={14} />
                    ) : (
                      <AlertTriangle size={14} />
                    )}
                    {result.status === "unassessed" ? `UNASSESSED · ${result.reason.replaceAll("_", " ")}` : result.status.toUpperCase()}
                  </span>
                </TableCell>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function TableHeader({ children }: { children: ReactNode }) {
  return <th className="px-4 py-3 font-semibold">{children}</th>
}

function TableCell({ children }: { children: ReactNode }) {
  return <td className="whitespace-nowrap px-4 py-3">{children}</td>
}
