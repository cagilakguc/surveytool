import { useTranslation } from "../i18n/language"
import { trackToolAction } from "../lib/toolUsage"
import { useMemo, useState } from "react"
import type { ChangeEvent } from "react"
import { Link } from "react-router-dom"
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileWarning,
  Layers3,
  Upload,
} from "lucide-react"

import DxfExportSettings from "../components/DxfExportSettings"
import type { DxfSettings } from "../components/DxfExportSettings"
import PageSeo from "../components/PageSeo"
import { parsePointFileText } from "../lib/pointFile"
import { createPointDxf } from "../lib/pointDxf"
import type { PointDxfPoint as SurveyPoint } from "../lib/pointDxf"

type ColumnMapping = {
  pointId: number
  easting: number
  northing: number
  elevation: number | null
  code: number | null
}

type MappingKey = keyof ColumnMapping

type MappingField = {
  key: MappingKey
  label: string
  optional: boolean
}

function parseNumber(value: string | undefined) {
  const trimmed = value?.trim()

  if (!trimmed) {
    return null
  }

  const number = Number(trimmed)

  return Number.isFinite(number) ? number : null
}

export default function CsvToDxf() {
  const tr = useTranslation()
  const [fileName, setFileName] = useState("")
  const [rows, setRows] = useState<string[][]>([])
  const [hasHeader, setHasHeader] = useState(false)
  const [detectedFormat, setDetectedFormat] = useState("")
  const [fileError, setFileError] = useState("")

  const [mapping, setMapping] = useState<ColumnMapping>({
    pointId: 0,
    easting: 1,
    northing: 2,
    elevation: null,
    code: null,
  })

  const [settings, setSettings] = useState<DxfSettings>({
    includePoint: true,
    includePointId: true,
    includeElevation: false,
    includeCode: false,
    layerByCode: true,
    textHeight: 0.4,
  })

  function looksLikeHeader(row: string[]) {
    const joined = row.join(" ").toLowerCase()

    return (
      joined.includes("point") ||
      joined.includes("easting") ||
      joined.includes("northing") ||
      joined.includes("elevation") ||
      joined.includes("level") ||
      joined.includes("code")
    )
  }

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0]

    if (!file) {
      return
    }

    setFileName(file.name)
    setFileError("")

    const reader = new FileReader()

    reader.onload = () => {
      const text = reader.result

      if (typeof text !== "string") {
        return
      }

      const parsedFile = parsePointFileText(text)
      const parsedRows = parsedFile.rows

      if (parsedRows.length === 0) {
        setRows([])
        setDetectedFormat("")
        setFileError("The selected file does not contain any data rows.")
        return
      }

      const headerDetected =
        parsedRows.length > 0 &&
        looksLikeHeader(parsedRows[0])

      const columnCount = parsedRows[0]?.length ?? 0

      if (columnCount < 3) {
        setRows([])
        setDetectedFormat(parsedFile.delimiterLabel)
        setFileError(
          "At least three columns are required: Point ID, Easting and Northing.",
        )
        return
      }

      setHasHeader(headerDetected)
      setRows(parsedRows)
      setDetectedFormat(parsedFile.delimiterLabel)

      setMapping({
        pointId: 0,
        easting: columnCount > 1 ? 1 : 0,
        northing: columnCount > 2 ? 2 : 0,
        elevation: columnCount > 3 ? 3 : null,
        code: columnCount > 4 ? 4 : null,
      })
    }

    reader.readAsText(file)
  }

  function updateMapping(
    key: MappingKey,
    value: string,
  ) {
    const nextValue =
      value === "" ? null : Number(value)

    setMapping((current) => ({
      ...current,
      [key]: nextValue,
    }))
  }

  function getColumnName(index: number) {
    if (hasHeader && rows[0]?.[index]) {
      return rows[0][index]
    }

    return `Column ${index + 1}`
  }

  function getColumnExample(index: number) {
    const exampleRowIndex = hasHeader ? 1 : 0

    return rows[exampleRowIndex]?.[index] ?? ""
  }

  const columnCount = rows[0]?.length ?? 0

  const columnIndexes = Array.from(
    { length: columnCount },
    (_, index) => index,
  )

  const dataRows = hasHeader ? rows.slice(1) : rows
  const previewRows = dataRows.slice(0, 10)

  const surveyPoints = useMemo<SurveyPoint[]>(() => {
    const sourceRows = hasHeader
      ? rows.slice(1)
      : rows

    return sourceRows.map((row, index) => {
      const pointId =
        row[mapping.pointId]?.trim() ?? ""

      const easting =
        parseNumber(row[mapping.easting]) ??
        Number.NaN

      const northing =
        parseNumber(row[mapping.northing]) ??
        Number.NaN

      const elevation =
        mapping.elevation === null
          ? null
          : parseNumber(row[mapping.elevation])

      const code =
        mapping.code === null
          ? ""
          : row[mapping.code]?.trim() ?? ""

      const valid =
        pointId.length > 0 &&
        Number.isFinite(easting) &&
        Number.isFinite(northing) &&
        (
          mapping.elevation === null ||
          elevation !== null
        )

      return {
        rowNumber: index + (hasHeader ? 2 : 1),
        pointId,
        easting,
        northing,
        elevation,
        code,
        valid,
      }
    })
  }, [rows, hasHeader, mapping])

  const validPoints = surveyPoints.filter(
    (point) => point.valid,
  )

  const invalidPoints = surveyPoints.filter(
    (point) => !point.valid,
  )

  const uniqueCodes = new Set(
    validPoints
      .map((point) => point.code)
      .filter((code) => code.length > 0),
  )

  const hasElevation =
    mapping.elevation !== null

  const hasCode =
    mapping.code !== null

  const hasExportContent =
    settings.includePoint ||
    settings.includePointId ||
    (
      settings.includeElevation &&
      hasElevation
    ) ||
    (
      settings.includeCode &&
      hasCode
    )

  function handleDownloadDxf() {
    if (
      validPoints.length === 0 ||
      !hasExportContent
    ) {
      return
    }

    const content = createPointDxf(
      validPoints,
      settings,
    )

    const blob = new Blob([content], {
      type: "application/dxf;charset=utf-8",
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")

    const baseName =
      fileName.replace(/\.[^/.]+$/, "") ||
      "survey-points"

    link.href = url
    link.download = `${baseName}.dxf`

    document.body.appendChild(link)
    link.click()
    link.remove()
    trackToolAction("csv_dxf", "export_prepared", { format: "dxf" })

    window.setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 1000)
  }

  const mappingFields: MappingField[] = [
    {
      key: "pointId",
      label: "Point ID",
      optional: false,
    },
    {
      key: "easting",
      label: "Easting",
      optional: false,
    },
    {
      key: "northing",
      label: "Northing",
      optional: false,
    },
    {
      key: "elevation",
      label: "Elevation",
      optional: true,
    },
    {
      key: "code",
      label: "Feature Code",
      optional: true,
    },
  ]

  return (
    <div className="relative z-10 min-h-screen px-6 py-24">
      <PageSeo
        title={tr("CSV & TXT to DXF Converter Online | SurveyTool.io")}
        description={tr("Convert CSV and TXT survey point files to DXF online. Automatically detect delimiters, map point columns and download a CAD-ready DXF file.")}
        canonicalUrl="https://www.surveytool.io/tools/csv-to-dxf"
      />

      <div className="mx-auto max-w-6xl">
        <Link
          to="/"
          className="mb-10 inline-flex items-center gap-2 text-sm font-semibold text-slate-400 transition hover:text-cyan-300"
        >
          <ArrowLeft size={18} />
          {tr("Back to home")}
        </Link>

        <div className="mb-10">
          <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">
            SurveyTool
          </p>

          <h1 className="mt-4 text-5xl font-bold">
            CSV / TXT → DXF
          </h1>

          <p className="mt-4 max-w-2xl text-slate-400">
            {tr("Upload a CSV or TXT survey point file, map its columns, choose the DXF settings and download the finished drawing.")}
          </p>
          <p className="mt-3 max-w-2xl text-sm text-slate-400">{tr("Coordinates stay in their source grid. To change country grids or coordinate systems, use the")} <Link to="/tools/coordinate-converter" className="font-semibold text-cyan-300 underline underline-offset-4">{tr("Global Coordinate & File Converter")}</Link>.</p>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-3xl border border-dashed border-white/20 bg-white/5 px-8 py-20 transition hover:border-cyan-400">
          <Upload
            size={40}
            className="mb-5 text-cyan-300"
          />

          <div className="text-xl font-semibold">
            {tr("Choose CSV or TXT File")}
          </div>

          <div className="mt-2 text-slate-400">
            {tr("Comma, tab, semicolon and whitespace supported")}
          </div>

          <input
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="hidden"
            onChange={handleFileChange}
          />
        </label>

        {fileName && (
          <div className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-5">
            <strong>{tr("Selected File:")}</strong>{" "}
            {fileName}
            {detectedFormat && (
              <span className="ml-3 text-sm text-cyan-300">
                {detectedFormat}
              </span>
            )}
          </div>
        )}

        {fileError && (
          <div
            role="alert"
            className="mt-6 rounded-2xl border border-rose-400/20 bg-rose-400/10 p-5 text-rose-200"
          >
            {fileError}
          </div>
        )}

        {rows.length > 0 && (
          <>
            <div className="mt-8 rounded-3xl border border-cyan-500/20 bg-cyan-500/10 p-6">
              <h2 className="text-xl font-semibold">
                {tr("Column Mapping")}
              </h2>

              <p className="mt-2 text-sm text-slate-400">
                {tr("Elevation and Feature Code are optional. Select “Not included” when they are not present in the point file.")}
              </p>

              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {mappingFields.map((field) => (
                  <label
                    key={field.key}
                    className="rounded-2xl border border-white/10 bg-slate-950/40 p-4"
                  >
                    <span className="mb-2 block text-sm text-slate-300">
                      {tr(field.label)}
                      {field.optional && (
                        <span className="ml-2 text-slate-500">
                          {tr("Optional")}
                        </span>
                      )}
                    </span>

                    <select
                      value={
                        mapping[field.key] ?? ""
                      }
                      onChange={(event) =>
                        updateMapping(
                          field.key,
                          event.target.value,
                        )
                      }
                      className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-cyan-400"
                    >
                      {field.optional && (
                        <option value="">
                          {tr("Not included")}
                        </option>
                      )}

                      {columnIndexes.map((index) => (
                        <option
                          key={index}
                          value={index}
                        >
                          {getColumnName(index)}
                          {getColumnExample(index)
                            ? ` — ${getColumnExample(index)}`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>

            <div className="mt-8">
              <h2 className="text-xl font-semibold">
                {tr("Data Check")}
              </h2>

              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                  <Layers3
                    className="text-cyan-300"
                    size={24}
                  />

                  <div className="mt-4 text-3xl font-bold">
                    {surveyPoints.length}
                  </div>

                  <div className="mt-1 text-sm text-slate-400">
                    {tr("Total records")}
                  </div>
                </div>

                <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-5">
                  <CheckCircle2
                    className="text-emerald-300"
                    size={24}
                  />

                  <div className="mt-4 text-3xl font-bold">
                    {validPoints.length}
                  </div>

                  <div className="mt-1 text-sm text-slate-400">
                    {tr("Valid points")}
                  </div>
                </div>

                <div className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5">
                  <FileWarning
                    className="text-amber-300"
                    size={24}
                  />

                  <div className="mt-4 text-3xl font-bold">
                    {invalidPoints.length}
                  </div>

                  <div className="mt-1 text-sm text-slate-400">
                    {tr("Invalid points")}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                  <Layers3
                    className="text-cyan-300"
                    size={24}
                  />

                  <div className="mt-4 text-3xl font-bold">
                    {uniqueCodes.size}
                  </div>

                  <div className="mt-1 text-sm text-slate-400">
                    {tr("Feature codes")}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <DxfExportSettings
  settings={settings}
  onChange={setSettings}
  hasElevation={hasElevation}
  hasCode={hasCode}
/>
            </div>

            <div className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-semibold">
                    {tr("Generate DXF")}
                  </h2>

                  <p className="mt-2 text-sm text-slate-400">
                    {tr("Export")} {validPoints.length} {tr("valid survey points using the selected settings.")}
                  </p>

                  {!hasElevation && (
                    <p className="mt-2 text-sm text-cyan-300">
                      {tr("No elevation selected. Points will be exported at Z = 0.")}
                    </p>
                  )}

                  {!hasCode && (
                    <p className="mt-2 text-sm text-cyan-300">
                      {tr("No feature code selected. Points will use the SURVEY_POINTS layer.")}
                    </p>
                  )}

                  {!hasExportContent && (
                    <p className="mt-2 text-sm text-amber-300">
                      {tr("Select at least one available export option.")}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={
                    validPoints.length === 0 ||
                    !hasExportContent
                  }
                  onClick={handleDownloadDxf}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-cyan-400 px-7 py-3 font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Download size={20} />
                  {tr("Download DXF")}
                </button>
              </div>
            </div>

            <div className="mt-8 overflow-x-auto rounded-2xl border border-white/10">
              <table className="min-w-full text-left">
                <thead className="bg-white/5 text-sm text-slate-400">
                  <tr>
                    {columnIndexes.map((index) => (
                      <th
                        key={index}
                        className="whitespace-nowrap px-5 py-4 font-medium"
                      >
                        {getColumnName(index)}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {previewRows.map(
                    (row, rowIndex) => (
                      <tr
                        key={rowIndex}
                        className="border-t border-white/10"
                      >
                        {columnIndexes.map(
                          (columnIndex) => (
                            <td
                              key={columnIndex}
                              className="whitespace-nowrap px-5 py-4"
                            >
                              {row[columnIndex] ?? ""}
                            </td>
                          ),
                        )}
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
