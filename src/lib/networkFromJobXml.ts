/**
 * Network adjustment input from a JobXML field book.
 *
 * Each occupation (one setup of the instrument) is its own direction set with its own
 * Hz orientation, so repeated occupations of the same station add their readings
 * instead of being dropped, and orientations never mix.
 *
 * Coordinates are fixed only where the coordinate table says so. Points that are not in
 * the table take the controller's stored coordinates as approximate starting values and
 * stay free; points the controller has no coordinates for are computed from the readings.
 */

import type { ObservationData, JobObservation } from "./observationModel"
import type { NetworkPoint } from "./networkAdjustment"
import { buildNetworkInput } from "./networkFromRaw"
import type { BuildOptions, BuiltNetwork } from "./networkFromRaw"
import { averageReadings } from "./starnetRaw"
import type { RawQc, RawReading, RawTraverse } from "./starnetRaw"

const RAD = Math.PI / 180
const DEG = 180 / Math.PI

/** Circular mean of angles in degrees, result in [0, 360). */
export function circularMeanDeg(values: number[]): number {
  let sin = 0
  let cos = 0
  for (const value of values) {
    sin += Math.sin(value * RAD)
    cos += Math.cos(value * RAD)
  }
  return (((Math.atan2(sin, cos) * DEG) % 360) + 360) % 360
}


/** Face I equivalent horizontal and zenith angles, both in degrees. */
function faceOneEquivalent(o: JobObservation): { hzDeg: number; vDeg: number } {
  if (o.face === "Face2") {
    return { hzDeg: (o.hzDeg + 180) % 360, vDeg: 360 - o.vDeg }
  }
  return { hzDeg: o.hzDeg, vDeg: o.vDeg }
}

/** Coordinates the controller stored for each name. Used only as approximate values. */
export function approximatePoints(data: ObservationData): NetworkPoint[] {
  const found = new Map<string, NetworkPoint>()
  const add = (id: string, easting: number | null, northing: number | null, elevation: number | null) => {
    if (!id || found.has(id) || easting === null || northing === null || elevation === null) return
    found.set(id, { id, easting, northing, elevation, fixedHorizontal: false, fixedHeight: false })
  }
  for (const setup of data.setups) add(setup.name, setup.easting, setup.northing, setup.elevation)
  for (const o of data.observations) add(o.target, o.targetE, o.targetN, o.targetZ)
  return [...found.values()]
}

/** Coordinate table entries win. Approximate points are added only for names not in the table. */
export function mergeCoordinates(table: NetworkPoint[], approximate: NetworkPoint[]): NetworkPoint[] {
  const ids = new Set(table.map((p) => p.id))
  return [...table, ...approximate.filter((p) => !ids.has(p.id))]
}

/**
 * Turns a field book into the same reading list as a Starnet or CSV raw file, so that
 * a JXL goes through exactly the same model: every single reading, one Hz orientation
 * per occupation, approximate coordinates, pre-check and robust estimation.
 * Angles are converted to gon and face II readings are reduced to face I.
 */
export function jobXmlToRaw(data: ObservationData, includeDeleted = false): RawTraverse {
  const qc: RawQc = {
    job: "",
    readingCount: 0,
    headerCorrectionAnomalies: [],
    skippedLines: [],
    unpairedFaces: [],
    recoveredLines: [],
  }
  const session = new Map<string, number>()
  const readings: RawReading[] = []
  const toGon = 400 / 360
  data.observations.forEach((o, index) => {
    if (o.deleted && !includeDeleted) return
    if (!o.setupName || !o.target) return
    if (![o.hzDeg, o.vDeg, o.instrumentHeightM, o.targetHeightM].every(Number.isFinite)) {
      qc.skippedLines.push({ lineNumber: o.observationNumber || index + 1, text: `${o.setupName} → ${o.target}: angle or height missing` })
      return
    }
    if (!session.has(o.setupRecordId)) session.set(o.setupRecordId, session.size + 1)
    const reduced = faceOneEquivalent(o)
    readings.push({
      setup: o.setupName,
      target: o.target,
      hz: ((reduced.hzDeg % 360) + 360) % 360 * toGon,
      vz: reduced.vDeg * toGon,
      sd: Number.isFinite(o.slopeM) && o.slopeM > 0 ? o.slopeM : 0,
      hi: o.instrumentHeightM,
      ht: o.targetHeightM,
      face: o.face === "Face2" ? 2 : 1,
      ppm: null,
      // Unique key shown in the readings table: the field book observation number when it has one.
      lineNumber: o.observationNumber || index + 1,
      session: session.get(o.setupRecordId)!,
    })
  })
  const seen = new Set<number>()
  if (readings.some((r) => (seen.has(r.lineNumber) ? true : (seen.add(r.lineNumber), false)))) {
    readings.forEach((r, i) => { r.lineNumber = i + 1 })
  }
  qc.readingCount = readings.length
  return { readings, pairs: averageReadings(readings, qc), qc }
}

/**
 * Builds network adjustment observations from a JobXML field book with the same model
 * as raw Starnet / CSV files. Table entries win; the controller's stored coordinates
 * are used as free approximate values for everything else.
 */
export function networkFromJobXml(
  data: ObservationData,
  options: BuildOptions & { includeDeleted: boolean },
): BuiltNetwork {
  const raw = jobXmlToRaw(data, options.includeDeleted)
  return buildNetworkInput(raw, options)
}
