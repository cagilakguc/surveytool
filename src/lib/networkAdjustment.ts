/**
 * Least-squares adjustment of a 3D total-station network.
 *
 * Observations are the raw total-station quantities:
 *   - horizontal directions (one Hz reading, with an orientation unknown per
 *     instrument session), or horizontal angles (backsight to foresight)
 *   - slope distances from station to target, with instrument and target heights
 *   - zenith angles from station to target, with instrument and target heights
 *
 * Unknowns are the easting, northing and elevation of every point, except for
 * components marked as fixed, plus one Hz orientation for every direction set.
 * Gauss–Newton iteration minimises Σ f_i (v_i / s_i)², where s_i is the a-priori
 * standard deviation of observation i and f_i a weight factor (1 unless robust
 * estimation lowers it). Partial derivatives are taken numerically so each
 * observation model stays a short, readable function.
 *
 * Optional extras: earth curvature and refraction in the height difference,
 * centring and height-measurement errors in the weights, and robust estimation
 * (Danish method) so that one blunder does not spread over the whole network.
 */

export type NetworkPoint = {
  id: string;
  easting: number;
  northing: number;
  /** Elevation in metres. */
  elevation: number;
  /** When true, easting and northing are held fixed. */
  fixedHorizontal: boolean;
  /** When true, elevation is held fixed. */
  fixedHeight: boolean;
};

export type InstrumentPrecision = {
  /** Constant distance error in metres, e.g. 0.001 for ±1 mm. */
  distanceConstantM: number;
  /** Distance error proportional to length, in parts per million. */
  distancePpm: number;
  /** Horizontal direction / angle standard deviation in arc-seconds. */
  angleStdDevSec: number;
  /** Zenith angle standard deviation in arc-seconds. Defaults to angleStdDevSec. */
  zenithStdDevSec?: number;
  /** Instrument centring error in metres (added to directions and distances). */
  instrumentCenteringM?: number;
  /** Target / prism centring error in metres (added to directions and distances). */
  targetCenteringM?: number;
  /** Error of each measured instrument or target height, metres (added to zenith angles). */
  heightStdDevM?: number;
};

type Tagged = {
  /** Free text that lets the caller map a result back to its source, e.g. a raw line number. */
  source?: string;
};

export type AngleObservation = Tagged & {
  kind: "angle";
  station: string;
  backsight: string;
  foresight: string;
  /** Clockwise horizontal angle in decimal degrees, 0 ≤ angle < 360. */
  angleDeg: number;
  /** Optional override of the instrument-derived standard deviation, in arc-seconds. */
  stdDevSec?: number;
};

export type DirectionObservation = Tagged & {
  kind: "direction";
  station: string;
  target: string;
  /**
   * Direction set: all readings taken in one instrument session share one Hz
   * orientation unknown. Use a different set for every new setup.
   */
  set: string;
  /** Hz circle reading in decimal degrees, 0 ≤ direction < 360 (face I equivalent). */
  directionDeg: number;
  stdDevSec?: number;
};

export type SlopeObservation = Tagged & {
  kind: "slope";
  from: string;
  to: string;
  /** Instrument height above the station mark, metres. */
  instrumentHeight: number;
  /** Target height above the target mark, metres. */
  targetHeight: number;
  /** Slope distance in metres. */
  slopeDistance: number;
  /** Optional override of the instrument-derived standard deviation, in metres. */
  stdDevM?: number;
};

export type ZenithObservation = Tagged & {
  kind: "zenith";
  from: string;
  to: string;
  instrumentHeight: number;
  targetHeight: number;
  /** Zenith angle in decimal degrees, 0 < angle < 180. */
  zenithDeg: number;
  /** Optional override of the instrument-derived standard deviation, in arc-seconds. */
  stdDevSec?: number;
};

export type NetworkObservation =
  | AngleObservation
  | DirectionObservation
  | SlopeObservation
  | ZenithObservation;

export type AdjustmentOptions = {
  /** Maximum Gauss–Newton iterations. Default 25. */
  maxIterations?: number;
  /** Absolute standardised residual above which an observation is flagged. Default 3. */
  outlierThreshold?: number;
  /**
   * Coefficient of refraction. When set, earth curvature and refraction are
   * applied to slope distances and zenith angles (0.13 is the usual value).
   * Leave undefined to use a flat-earth model.
   */
  refractionK?: number;
  /** "danish" lowers the weight of observations that disagree with the rest. Default "none". */
  robust?: "none" | "danish";
  /** Optional starting weight factors (0–1), one per observation, e.g. from a pre-check. */
  initialWeights?: number[];
  /**
   * Direction set whose orientation is held at its approximate value. Needed when
   * fewer than two points are fixed horizontally, to fix the rotation of the network.
   */
  fixedOrientationSet?: string;
};

export type AdjustedPoint = NetworkPoint & {
  eastingStdDev: number;
  northingStdDev: number;
  elevationStdDev: number;
  /** Semi-axes (metres, 1σ) and bearing (degrees from north) of the horizontal error ellipse. */
  ellipseMajor: number;
  ellipseMinor: number;
  ellipseBearingDeg: number;
};

export type ObservationResult = {
  /** Index into the observation list passed to adjustNetwork. */
  index: number;
  kind: NetworkObservation["kind"];
  source?: string;
  /** Residual v = observed − adjusted. Metres for slope distances, arc-seconds for angles. */
  residual: number;
  unit: "m" | "arcsec";
  /** A-priori standard deviation in the same unit as the residual. */
  stdDev: number;
  /** Standardised residual w = v / σv, using the a-priori σ. Null when the observation has no redundancy. */
  standardized: number | null;
  /** Partial redundancy r_i, between 0 and 1. The sum over all observations equals the degrees of freedom. */
  redundancy: number;
  /** Weight factor used in the final solution (1 unless robust estimation lowered it). */
  weightFactor: number;
  /** Minimal detectable bias (α 0.1 %, β 80 %) in the residual unit; null when not checkable. */
  minimalDetectableBias: number | null;
  flagged: boolean;
};

export type NetworkAdjustmentResult = {
  points: AdjustedPoint[];
  observations: ObservationResult[];
  iterations: number;
  observationCount: number;
  unknownCount: number;
  degreesOfFreedom: number;
  /** A-posteriori unit-weight standard deviation. Close to 1 when the precision values are realistic. */
  sigma0: number;
  /** Two-sided 95 % χ² test of σ0²: "pass", "high" (worse than expected) or "low" (better than expected). */
  globalTest: "pass" | "high" | "low";
  flaggedCount: number;
  /** Adjusted orientation of every direction set, degrees. */
  orientations: Record<string, number>;
  warnings: string[];
};

type Coord = { e: number; n: number; h: number };

type ResolvedObservation = {
  kind: NetworkObservation["kind"];
  /** station / from */
  a: number;
  /** target / to / backsight */
  b: number;
  /** foresight (angles only) */
  c: number;
  set: number;
  instrumentHeight: number;
  targetHeight: number;
  value: number;
  stdDev: number;
  /** Unknown columns this observation depends on. */
  columns: number[];
  factor: number;
};

const TWO_PI = 2 * Math.PI;
const DEG = Math.PI / 180;
const ARCSEC = DEG / 3600;
const EARTH_RADIUS = 6378000;
const COORDINATE_STEP = 1e-3;
const ORIENTATION_STEP = 1e-7;
const CONVERGENCE_METRES = 1e-9;
const SINGULAR_RELATIVE_TOLERANCE = 1e-10;
/** Non-centrality for α = 0.1 % and β = 80 % (Baarda). */
const LAMBDA0 = 17.07;
const SINGULAR_MESSAGE =
  "The network is not fully determined. Check that every free coordinate is connected by observations to enough fixed points, and that a height datum is fixed.";

const wrapTwoPi = (angle: number) => ((angle % TWO_PI) + TWO_PI) % TWO_PI;
const wrapPi = (angle: number) => wrapTwoPi(angle + Math.PI) - Math.PI;
const median = (values: number[]) => {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

function azimuth(from: Coord, to: Coord) {
  return Math.atan2(to.e - from.e, to.n - from.n);
}

function isAngular(kind: NetworkObservation["kind"]) {
  return kind !== "slope";
}

function validateInput(
  points: NetworkPoint[],
  observations: NetworkObservation[],
  precision: InstrumentPrecision,
) {
  const indexById = new Map<string, number>();
  points.forEach((point, index) => {
    if (indexById.has(point.id)) {
      throw new Error(`Point "${point.id}" is defined more than once.`);
    }
    if (
      !Number.isFinite(point.easting) ||
      !Number.isFinite(point.northing) ||
      !Number.isFinite(point.elevation)
    ) {
      throw new Error(`Point "${point.id}" has invalid coordinates.`);
    }
    indexById.set(point.id, index);
  });

  const requirePoint = (id: string, role: string, position: number) => {
    const index = indexById.get(id);
    if (index === undefined) {
      throw new Error(
        `Observation ${position + 1} refers to unknown ${role} point "${id}".`,
      );
    }
    return index;
  };

  if (
    !(precision.distanceConstantM >= 0) ||
    !(precision.distancePpm >= 0) ||
    !(precision.angleStdDevSec > 0) ||
    (precision.zenithStdDevSec !== undefined && !(precision.zenithStdDevSec > 0)) ||
    [precision.instrumentCenteringM, precision.targetCenteringM, precision.heightStdDevM].some(
      (value) => value !== undefined && !(value >= 0),
    )
  ) {
    throw new Error(
      "Instrument precision must be non-negative for distance and positive for angles.",
    );
  }

  observations.forEach((observation, position) => {
    if (observation.kind === "angle") {
      const station = requirePoint(observation.station, "station", position);
      const backsight = requirePoint(observation.backsight, "backsight", position);
      const foresight = requirePoint(observation.foresight, "foresight", position);
      if (station === backsight || station === foresight) {
        throw new Error(
          `Observation ${position + 1} uses the station as a sight point.`,
        );
      }
      if (!(observation.angleDeg >= 0 && observation.angleDeg < 360)) {
        throw new Error(
          `Observation ${position + 1} must have an angle from 0 up to 360 degrees.`,
        );
      }
    } else if (observation.kind === "direction") {
      const station = requirePoint(observation.station, "station", position);
      const target = requirePoint(observation.target, "target", position);
      if (station === target) {
        throw new Error(`Observation ${position + 1} connects a point to itself.`);
      }
      if (!(observation.directionDeg >= 0 && observation.directionDeg < 360)) {
        throw new Error(
          `Observation ${position + 1} must have a direction from 0 up to 360 degrees.`,
        );
      }
      if (!observation.set) {
        throw new Error(`Observation ${position + 1} needs a direction set name.`);
      }
    } else {
      const from = requirePoint(observation.from, "from", position);
      const to = requirePoint(observation.to, "to", position);
      if (from === to) {
        throw new Error(
          `Observation ${position + 1} connects a point to itself.`,
        );
      }
      if (
        !Number.isFinite(observation.instrumentHeight) ||
        !Number.isFinite(observation.targetHeight)
      ) {
        throw new Error(
          `Observation ${position + 1} needs instrument and target heights.`,
        );
      }
      if (observation.kind === "slope") {
        if (!(observation.slopeDistance > 0)) {
          throw new Error(
            `Observation ${position + 1} must have a slope distance greater than zero.`,
          );
        }
      } else if (!(observation.zenithDeg > 0 && observation.zenithDeg < 180)) {
        throw new Error(
          `Observation ${position + 1} must have a zenith angle between 0 and 180 degrees.`,
        );
      }
    }
    if (
      observation.kind === "slope"
        ? observation.stdDevM !== undefined && !(observation.stdDevM > 0)
        : observation.stdDevSec !== undefined && !(observation.stdDevSec > 0)
    ) {
      throw new Error(
        `Observation ${position + 1} must have a standard deviation greater than zero.`,
      );
    }
  });

  return indexById;
}

/** Cholesky factor of a symmetric positive-definite matrix stored row-major; null when singular. */
function cholesky(matrix: Float64Array, size: number): Float64Array | null {
  const lower = new Float64Array(size * size);
  for (let j = 0; j < size; j++) {
    // Relative to the column's own diagonal: orientation unknowns carry far larger
    // weights than the height of a distant point, so one global scale would be wrong.
    const diagonal0 = matrix[j * size + j];
    let sum = diagonal0;
    for (let k = 0; k < j; k++) sum -= lower[j * size + k] ** 2;
    if (!(diagonal0 > 0) || !(sum > SINGULAR_RELATIVE_TOLERANCE * diagonal0)) return null;
    const diagonal = Math.sqrt(sum);
    lower[j * size + j] = diagonal;
    for (let i = j + 1; i < size; i++) {
      let value = matrix[i * size + j];
      for (let k = 0; k < j; k++) value -= lower[i * size + k] * lower[j * size + k];
      lower[i * size + j] = value / diagonal;
    }
  }
  return lower;
}

function choleskySolve(lower: Float64Array, size: number, rhs: Float64Array): Float64Array {
  const y = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    let sum = rhs[i];
    for (let k = 0; k < i; k++) sum -= lower[i * size + k] * y[k];
    y[i] = sum / lower[i * size + i];
  }
  for (let i = size - 1; i >= 0; i--) {
    let sum = y[i];
    for (let k = i + 1; k < size; k++) sum -= lower[k * size + i] * y[k];
    y[i] = sum / lower[i * size + i];
  }
  return y;
}

/** Wilson–Hilferty approximation of the χ² quantile. */
function chiSquareQuantile(dof: number, upper: boolean) {
  const z = upper ? 1.959964 : -1.959964;
  const a = 2 / (9 * dof);
  return dof * (1 - a + z * Math.sqrt(a)) ** 3;
}

function danishWeight(absoluteW: number) {
  const c = 2.5;
  return absoluteW <= c ? 1 : Math.max(Math.exp(1 - (absoluteW / c) ** 2), 1e-10);
}

export function adjustNetwork(
  points: NetworkPoint[],
  observations: NetworkObservation[],
  precision: InstrumentPrecision,
  options: AdjustmentOptions = {},
): NetworkAdjustmentResult {
  const maxIterations = options.maxIterations ?? 25;
  const outlierThreshold = options.outlierThreshold ?? 3;
  const refractionK = options.refractionK;
  const robust = options.robust ?? "none";
  const indexById = validateInput(points, observations, precision);

  const hasDirections = observations.some((o) => o.kind === "direction");
  const fixedHorizontalCount = points.filter((p) => p.fixedHorizontal).length;
  const orientationHeld =
    options.fixedOrientationSet !== undefined &&
    observations.some((o) => o.kind === "direction" && o.set === options.fixedOrientationSet);
  if (fixedHorizontalCount === 0 || (fixedHorizontalCount < 2 && !(hasDirections && orientationHeld))) {
    throw new Error(
      hasDirections
        ? "At least one point with fixed easting and northing is needed, plus either a second fixed point or a held orientation, to fix the position and rotation of the network."
        : "At least two points with fixed easting and northing are needed. One fixed point cannot fix the rotation of the network.",
    );
  }
  if (!points.some((p) => p.fixedHeight)) {
    throw new Error(
      "At least one point with a fixed elevation is needed to define the height datum.",
    );
  }

  const coords: Coord[] = points.map((point) => ({
    e: point.easting,
    n: point.northing,
    h: point.elevation,
  }));

  // Direction sets and their approximate orientations (median of azimuth − reading).
  const setNames: string[] = [];
  const setIndex = new Map<string, number>();
  for (const observation of observations) {
    if (observation.kind === "direction" && !setIndex.has(observation.set)) {
      setIndex.set(observation.set, setNames.length);
      setNames.push(observation.set);
    }
  }
  const orientation = setNames.map((name) => {
    const differences: number[] = [];
    let reference: number | null = null;
    for (const observation of observations) {
      if (observation.kind !== "direction" || observation.set !== name) continue;
      const value = azimuth(
        coords[indexById.get(observation.station)!],
        coords[indexById.get(observation.target)!],
      ) - observation.directionDeg * DEG;
      if (reference === null) reference = value;
      differences.push(wrapPi(value - reference));
    }
    return wrapTwoPi((reference ?? 0) + median(differences));
  });

  // Unknowns: every free orientation, then every coordinate component that is not fixed.
  type Unknown = { point: number; component: "e" | "n" | "h" } | { set: number };
  const unknowns: Unknown[] = [];
  const columnOf = new Map<string, number>();
  // Orientations first: a set with a single direction would otherwise cancel to a
  // near-zero pivot at the end of the Cholesky factorisation.
  setNames.forEach((name, index) => {
    if (name === options.fixedOrientationSet) return;
    columnOf.set(`o${index}`, unknowns.length);
    unknowns.push({ set: index });
  });
  points.forEach((point, index) => {
    if (!point.fixedHorizontal) {
      columnOf.set(`${index}e`, unknowns.length);
      unknowns.push({ point: index, component: "e" });
      columnOf.set(`${index}n`, unknowns.length);
      unknowns.push({ point: index, component: "n" });
    }
    if (!point.fixedHeight) {
      columnOf.set(`${index}h`, unknowns.length);
      unknowns.push({ point: index, component: "h" });
    }
  });
  const unknownCount = unknowns.length;
  if (unknownCount === 0) {
    throw new Error("Every coordinate is fixed, so there is nothing to adjust.");
  }

  const observationCount = observations.length;
  const degreesOfFreedom = observationCount - unknownCount;
  if (degreesOfFreedom <= 0) {
    throw new Error(
      `Not enough observations: ${observationCount} observations for ${unknownCount} unknowns. Add observations so there is at least one redundant measurement.`,
    );
  }

  const centring2 = (precision.instrumentCenteringM ?? 0) ** 2 + (precision.targetCenteringM ?? 0) ** 2;
  const height2 = 2 * (precision.heightStdDevM ?? 0) ** 2;
  const horizontalLength = (a: number, b: number) =>
    Math.max(Math.hypot(coords[b].e - coords[a].e, coords[b].n - coords[a].n), 0.5);

  const resolved: ResolvedObservation[] = observations.map((observation, i) => {
    const columnsFor = (pointIds: number[], set?: number) => {
      const columns: number[] = [];
      for (const p of pointIds) {
        for (const c of ["e", "n", "h"]) {
          const column = columnOf.get(`${p}${c}`);
          if (column !== undefined && !columns.includes(column)) columns.push(column);
        }
      }
      if (set !== undefined) {
        const column = columnOf.get(`o${set}`);
        if (column !== undefined) columns.push(column);
      }
      return columns;
    };
    const factor = Math.min(1, Math.max(1e-10, options.initialWeights?.[i] ?? 1));
    const empty = { instrumentHeight: 0, targetHeight: 0, c: -1, set: -1, factor };
    if (observation.kind === "angle") {
      const a = indexById.get(observation.station)!;
      const b = indexById.get(observation.backsight)!;
      const c = indexById.get(observation.foresight)!;
      const base = (observation.stdDevSec ?? precision.angleStdDevSec) * ARCSEC;
      const stdDev = observation.stdDevSec !== undefined ? base : Math.sqrt(base ** 2 + centring2 / horizontalLength(a, c) ** 2);
      return { ...empty, kind: "angle", a, b, c, value: observation.angleDeg * DEG, stdDev, columns: columnsFor([a, b, c]) };
    }
    if (observation.kind === "direction") {
      const a = indexById.get(observation.station)!;
      const b = indexById.get(observation.target)!;
      const set = setIndex.get(observation.set)!;
      const base = (observation.stdDevSec ?? precision.angleStdDevSec) * ARCSEC;
      const stdDev = observation.stdDevSec !== undefined ? base : Math.sqrt(base ** 2 + centring2 / horizontalLength(a, b) ** 2);
      return { ...empty, kind: "direction", a, b, set, value: observation.directionDeg * DEG, stdDev, columns: columnsFor([a, b], set) };
    }
    const a = indexById.get(observation.from)!;
    const b = indexById.get(observation.to)!;
    const common = {
      ...empty,
      a,
      b,
      instrumentHeight: observation.instrumentHeight,
      targetHeight: observation.targetHeight,
      columns: columnsFor([a, b]),
    };
    if (observation.kind === "slope") {
      const stdDev =
        observation.stdDevM ??
        Math.sqrt(
          precision.distanceConstantM ** 2 +
            (precision.distancePpm * 1e-6 * observation.slopeDistance) ** 2 +
            centring2,
        );
      return { ...common, kind: "slope", value: observation.slopeDistance, stdDev };
    }
    const base = (observation.stdDevSec ?? precision.zenithStdDevSec ?? precision.angleStdDevSec) * ARCSEC;
    const stdDev = observation.stdDevSec !== undefined ? base : Math.sqrt(base ** 2 + height2 / horizontalLength(a, b) ** 2);
    return { ...common, kind: "zenith", value: observation.zenithDeg * DEG, stdDev };
  });

  const predict = (observation: ResolvedObservation): number => {
    const station = coords[observation.a];
    if (observation.kind === "angle") {
      return wrapTwoPi(azimuth(station, coords[observation.c]) - azimuth(station, coords[observation.b]));
    }
    if (observation.kind === "direction") {
      return wrapTwoPi(azimuth(station, coords[observation.b]) - orientation[observation.set]);
    }
    const to = coords[observation.b];
    const horizontal = Math.hypot(to.e - station.e, to.n - station.n);
    let verticalDifference =
      to.h + observation.targetHeight - (station.h + observation.instrumentHeight);
    if (refractionK !== undefined) {
      // Curvature lowers the target, refraction lifts the line of sight.
      verticalDifference -= ((1 - refractionK) * horizontal * horizontal) / (2 * EARTH_RADIUS);
    }
    if (observation.kind === "slope") return Math.hypot(horizontal, verticalDifference);
    return Math.atan2(horizontal, verticalDifference);
  };

  const misclosureOf = (observation: ResolvedObservation) => {
    const difference = observation.value - predict(observation);
    return isAngular(observation.kind) && observation.kind !== "zenith" ? wrapPi(difference) : difference;
  };

  const getUnknown = (column: number) => {
    const unknown = unknowns[column];
    return "set" in unknown ? orientation[unknown.set] : coords[unknown.point][unknown.component];
  };
  const setUnknown = (column: number, value: number) => {
    const unknown = unknowns[column];
    if ("set" in unknown) orientation[unknown.set] = value;
    else coords[unknown.point][unknown.component] = value;
  };

  /** Row of the design matrix for one observation, over its own columns only. */
  const designRow = (observation: ResolvedObservation) =>
    observation.columns.map((column) => {
      const original = getUnknown(column);
      const step = "set" in unknowns[column] ? ORIENTATION_STEP : COORDINATE_STEP;
      setUnknown(column, original + step);
      const plus = predict(observation);
      setUnknown(column, original - step);
      const minus = predict(observation);
      setUnknown(column, original);
      const difference = observation.kind === "angle" || observation.kind === "direction" ? wrapPi(plus - minus) : plus - minus;
      return difference / (2 * step);
    });

  let lower: Float64Array | null = null;
  let iterations = 0;

  const solve = () => {
    let converged = false;
    for (let iteration = 0; iteration < maxIterations; iteration++) {
      const normal = new Float64Array(unknownCount * unknownCount);
      const rhs = new Float64Array(unknownCount);
      for (const observation of resolved) {
        const row = designRow(observation);
        const weight = observation.factor / (observation.stdDev * observation.stdDev);
        const misclosure = misclosureOf(observation);
        for (let x = 0; x < row.length; x++) {
          const cx = observation.columns[x];
          rhs[cx] += row[x] * weight * misclosure;
          for (let y = 0; y < row.length; y++) {
            normal[cx * unknownCount + observation.columns[y]] += row[x] * weight * row[y];
          }
        }
      }
      lower = cholesky(normal, unknownCount);
      if (!lower) throw new Error(SINGULAR_MESSAGE);
      const correction = choleskySolve(lower, unknownCount, rhs);
      let largest = 0;
      for (let column = 0; column < unknownCount; column++) {
        setUnknown(column, getUnknown(column) + correction[column]);
        const size = "set" in unknowns[column] ? Math.abs(correction[column]) * 100 : Math.abs(correction[column]);
        largest = Math.max(largest, size);
      }
      iterations++;
      // A weakly determined coordinate (e.g. the height of a far point seen from one setup)
      // can jitter at the 0.01 mm level from rounding; that is converged for survey purposes.
      if (largest < CONVERGENCE_METRES || (iteration >= 8 && largest < 1e-4)) {
        converged = true;
        break;
      }
    }
    if (!converged) {
      throw new Error(
        `The adjustment did not converge after ${maxIterations} iterations. Check the approximate coordinates and heights of the free points, and the observations for blunders.`,
      );
    }
  };

  type Statistics = { cofactor: Float64Array[]; rows: number[][]; misclosure: number[]; w: number[]; projected: number[] };
  const statistics = (): Statistics => {
    const cofactor: Float64Array[] = [];
    for (let column = 0; column < unknownCount; column++) {
      const unit = new Float64Array(unknownCount);
      unit[column] = 1;
      cofactor.push(choleskySolve(lower!, unknownCount, unit));
    }
    const rows = resolved.map(designRow);
    const misclosure = resolved.map(misclosureOf);
    const projected = resolved.map((observation, i) => {
      const row = rows[i];
      let sum = 0;
      for (let x = 0; x < row.length; x++) {
        for (let y = 0; y < row.length; y++) {
          sum += row[x] * cofactor[observation.columns[x]][observation.columns[y]] * row[y];
        }
      }
      return sum;
    });
    // σv² ≈ σ² − qa(2f − 1): σ² − qa at full weight, σ² + qa for a fully down-weighted observation.
    const w = resolved.map((observation, i) => {
      const variance = observation.stdDev ** 2;
      const residualVariance = Math.max(variance - projected[i] * (2 * observation.factor - 1), 1e-12 * variance);
      return misclosure[i] / Math.sqrt(residualVariance);
    });
    return { cofactor, rows, misclosure, w, projected };
  };

  solve();
  let robustNote = "";
  if (robust === "danish") {
    let changed = Infinity;
    for (let round = 0; round < 12 && changed > 0.03; round++) {
      const { w } = statistics();
      // Robust scale (MAD) so that a too-optimistic σ set does not down-weight everything at once.
      const scale = Math.max(1, 1.4826 * median(w.map(Math.abs)));
      changed = 0;
      resolved.forEach((observation, i) => {
        let factor = danishWeight(Math.abs(w[i]) / scale);
        if (round >= 2) factor = (factor + observation.factor) / 2;
        changed = Math.max(changed, Math.abs(factor - observation.factor));
        observation.factor = factor;
      });
      solve();
    }
    const lowered = resolved.filter((o) => o.factor < 0.5).length;
    if (lowered) robustNote = `Robust estimation lowered the weight of ${lowered} observation(s) that disagree with the rest of the network.`;
  }

  const { cofactor, rows, misclosure, w, projected } = statistics();

  let weightedSquares = 0;
  resolved.forEach((observation, i) => {
    weightedSquares += (observation.factor * misclosure[i] ** 2) / observation.stdDev ** 2;
  });
  const sigma0 = Math.sqrt(weightedSquares / degreesOfFreedom);
  const chiSquare = sigma0 ** 2 * degreesOfFreedom;
  const globalTest =
    chiSquare > chiSquareQuantile(degreesOfFreedom, true)
      ? "high"
      : chiSquare < chiSquareQuantile(degreesOfFreedom, false)
        ? "low"
        : "pass";

  const warnings: string[] = [];
  if (sigma0 > 3) {
    warnings.push(
      `A-posteriori sigma0 is ${sigma0.toFixed(2)}, well above 1. The observations disagree more than the precision values predict. Check the instrument settings and look for blunders.`,
    );
  } else if (sigma0 < 0.3) {
    warnings.push(
      `A-posteriori sigma0 is ${sigma0.toFixed(2)}, well below 1. The precision values may be too pessimistic for this instrument.`,
    );
  }
  if (robustNote) warnings.push(robustNote);

  const observationResults: ObservationResult[] = resolved.map((observation, i) => {
    const variance = observation.stdDev ** 2;
    const redundancy = Math.min(1, Math.max(0, 1 - (observation.factor * projected[i]) / variance));
    const isCheckable = redundancy > 1e-6 || observation.factor < 0.5;
    const standardized = isCheckable ? w[i] : null;
    const toUnit = isAngular(observation.kind) ? 1 / ARCSEC : 1;
    return {
      index: i,
      kind: observation.kind,
      source: observations[i].source,
      residual: misclosure[i] * toUnit,
      unit: isAngular(observation.kind) ? "arcsec" : "m",
      stdDev: observation.stdDev * toUnit,
      standardized,
      redundancy,
      weightFactor: observation.factor,
      minimalDetectableBias: redundancy > 0.01 ? (Math.sqrt(LAMBDA0) * observation.stdDev * toUnit) / Math.sqrt(redundancy) : null,
      flagged: standardized !== null && Math.abs(standardized) > outlierThreshold,
    };
  });
  void rows;

  const columnFor = (pointIndex: number, component: "e" | "n" | "h") => columnOf.get(`${pointIndex}${component}`);
  const variance = (a?: number, b?: number) => (a === undefined || b === undefined ? 0 : cofactor[a][b]);

  const adjustedPoints: AdjustedPoint[] = points.map((point, pointIndex) => {
    const e = columnFor(pointIndex, "e");
    const n = columnFor(pointIndex, "n");
    const h = columnFor(pointIndex, "h");
    const s2 = sigma0 * sigma0;
    const qee = variance(e, e) * s2;
    const qnn = variance(n, n) * s2;
    const qen = variance(e, n) * s2;
    const mean = (qee + qnn) / 2;
    const spread = Math.sqrt(((qee - qnn) / 2) ** 2 + qen ** 2);
    return {
      ...point,
      easting: coords[pointIndex].e,
      northing: coords[pointIndex].n,
      elevation: coords[pointIndex].h,
      eastingStdDev: Math.sqrt(qee),
      northingStdDev: Math.sqrt(qnn),
      elevationStdDev: Math.sqrt(variance(h, h) * s2),
      ellipseMajor: Math.sqrt(Math.max(mean + spread, 0)),
      ellipseMinor: Math.sqrt(Math.max(mean - spread, 0)),
      ellipseBearingDeg: ((0.5 * Math.atan2(2 * qen, qnn - qee)) / DEG + 360) % 180,
    };
  });

  const orientations: Record<string, number> = {};
  setNames.forEach((name, index) => {
    orientations[name] = wrapTwoPi(orientation[index]) / DEG;
  });

  return {
    points: adjustedPoints,
    observations: observationResults,
    iterations,
    observationCount,
    unknownCount,
    degreesOfFreedom,
    sigma0,
    globalTest,
    flaggedCount: observationResults.filter((result) => result.flagged).length,
    orientations,
    warnings,
  };
}
