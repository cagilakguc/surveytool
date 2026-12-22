/**
 * Turns parsed Starnet raw data into adjustment and closure inputs.
 *
 * Point names are normalised through an alias table, so that the same physical
 * point observed under two names (for example TRAV69A and TRAV69) is treated as
 * one point. Setups listed as excluded are ignored completely.
 */

import type {
  InstrumentPrecision,
  NetworkObservation,
  NetworkPoint,
} from "./networkAdjustment";
import type { TraverseClosureInput, TraverseStation } from "./traverseClosure";
import { gonToDegrees, type RawPair, type RawReading, type RawTraverse } from "./starnetRaw";

export type BuildOptions = {
  /** Raw name → canonical name. */
  aliases: Map<string, string>;
  /** Setup names to ignore, as written in the raw file. */
  excludedSetups: Set<string>;
  coordinates: NetworkPoint[];
  precision: InstrumentPrecision;
  /**
   * Single readings or parts of readings to leave out, as "<line>:h" (Hz),
   * "<line>:v" (zenith) or "<line>:s" (slope distance).
   */
  excludedReadings?: Set<string>;
  /** Refraction coefficient used for the approximate heights. Default 0.13. */
  refractionK?: number;
};

export type BuiltNetwork = {
  points: NetworkPoint[];
  observations: NetworkObservation[];
  /** Setups and targets that were dropped, with the reason. */
  dropped: string[];
  warnings: string[];
  /** Direction set whose orientation is held, when fewer than two points are fixed horizontally. */
  fixedOrientationSet?: string;
  /** Points that were not in the coordinate table and got computed approximate coordinates. */
  autoPoints: string[];
  /** Points held only to define a local datum (no control given). */
  datumPoints: string[];
  /** Readings after aliases and setup exclusion, keyed by raw line number. */
  readings: Array<RawReading & { key: string; rawSetup: string; rawTarget: string; set: string }>;
};

const canonical = (name: string, aliases: Map<string, string>) =>
  aliases.get(name) ?? name;

/** Parses lines such as "TRAV69A = TRAV69" or "TRAV69A,TRAV69". */
export function parseAliases(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/[=,;\t]/).map((part) => part.trim());
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error(`Alias line "${line}" must look like "RAW_NAME = NAME".`);
    }
    map.set(parts[0], parts[1]);
  }
  return map;
}

/**
 * Parses a coordinate table: id, easting, northing, elevation, fixed.
 * The fixed column is blank (free), "XY" (horizontal fixed), "Z" (height fixed)
 * or "XYZ" (all fixed). A header line is allowed.
 */
export function parseCoordinateTable(text: string): NetworkPoint[] {
  const points: NetworkPoint[] = [];
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  lines.forEach((raw, index) => {
    const parts = raw.split(/[,;\t]/).map((part) => part.trim());
    if (index === 0 && isNaN(Number(parts[1]))) return; // header
    if (parts.length < 4) {
      throw new Error(`Coordinate line ${index + 1} needs id, easting, northing and elevation.`);
    }
    const [id, e, n, h, fixed = ""] = parts;
    const easting = Number(e);
    const northing = Number(n);
    const elevation = Number(h);
    if (!id || !Number.isFinite(easting) || !Number.isFinite(northing) || !Number.isFinite(elevation)) {
      throw new Error(`Coordinate line ${index + 1} has an invalid id or value.`);
    }
    const flag = fixed.toUpperCase();
    points.push({
      id,
      easting,
      northing,
      elevation,
      fixedHorizontal: flag.includes("X") || flag.includes("Y"),
      fixedHeight: flag.includes("Z"),
    });
  });
  return points;
}

const EARTH_RADIUS = 6378000;
const GON = Math.PI / 200;
const TWO_PI = 2 * Math.PI;
const wrapPi = (a: number) => ((((a + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
const median = (values: number[]) => {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const medianAngle = (values: number[]) => values[0] + median(values.map((v) => wrapPi(v - values[0])));
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/**
 * Builds direction, zenith and slope observations from every single reading.
 *
 * Each instrument session (setup line) is its own direction set with an
 * orientation unknown, so repeated rounds and re-setups are all used.
 * Points that are not in the coordinate table get approximate coordinates
 * from the observations (free-station resection and polar points). When no
 * control is given, the first setup becomes a local datum.
 */
export function buildNetworkInput(raw: RawTraverse, options: BuildOptions): BuiltNetwork {
  const { aliases, excludedSetups, coordinates } = options;
  const excluded = options.excludedReadings ?? new Set<string>();
  const k = options.refractionK ?? 0.13;
  const dropped: string[] = [];
  const warnings: string[] = [];

  const excludedSeen = new Set<string>();
  const readings: BuiltNetwork["readings"] = [];
  for (const reading of raw.readings) {
    if (excludedSetups.has(reading.setup)) {
      if (!excludedSeen.has(reading.setup)) dropped.push(`setup ${reading.setup} excluded by user`);
      excludedSeen.add(reading.setup);
      continue;
    }
    const setup = canonical(reading.setup, aliases);
    const target = canonical(reading.target, aliases);
    if (setup === target) continue;
    const session = reading.session ?? 0;
    readings.push({
      ...reading,
      setup,
      target,
      rawSetup: reading.setup,
      rawTarget: reading.target,
      key: String(reading.lineNumber),
      set: `${setup} #${session}`,
    });
  }

  // Working coordinates: the table first, then approximations.
  type Work = { e: number | null; n: number | null; h: number | null; fixedHorizontal: boolean; fixedHeight: boolean };
  const work = new Map<string, Work>();
  for (const p of coordinates) {
    work.set(p.id, { e: p.easting, n: p.northing, h: p.elevation, fixedHorizontal: p.fixedHorizontal, fixedHeight: p.fixedHeight });
  }
  const autoPoints: string[] = [];
  const datumPoints: string[] = [];
  for (const r of readings) {
    for (const name of [r.setup, r.target]) {
      if (!work.has(name)) {
        work.set(name, { e: null, n: null, h: null, fixedHorizontal: false, fixedHeight: false });
        autoPoints.push(name);
      }
    }
  }

  const hasXY = (name: string) => work.get(name)!.e !== null;
  const hasZ = (name: string) => work.get(name)!.h !== null;
  const horizontal = (r: RawReading) => r.sd * Math.sin(r.vz * GON);
  const curvature = (r: RawReading) => ((1 - k) * horizontal(r) ** 2) / (2 * EARTH_RADIUS);
  const sets = [...new Set(readings.map((r) => r.set))];
  const stationOf = new Map(readings.map((r) => [r.set, r.setup]));
  const orientation = new Map<string, number>();
  let fixedOrientationSet: string | undefined;

  const usedNames = new Set(readings.flatMap((r) => [r.setup, r.target]));
  const fixedXY = [...work.entries()].filter(([name, p]) => p.fixedHorizontal && usedNames.has(name)).map(([name]) => name);
  const firstSet = sets[0];
  const firstSetup = firstSet ? stationOf.get(firstSet)! : undefined;
  if (firstSetup && fixedXY.length === 0) {
    const p = work.get(firstSetup)!;
    if (p.e === null) {
      p.e = 1000;
      p.n = 5000;
    }
    p.fixedHorizontal = true;
    datumPoints.push(firstSetup);
    fixedOrientationSet = firstSet;
    orientation.set(firstSet, 0);
    warnings.push(
      `No point is fixed horizontally, so ${firstSetup} is held as a local datum (E ${p.e!.toFixed(3)}, N ${p.n!.toFixed(3)}, orientation = Hz reading). Coordinates are local; residuals and tests are not affected.`,
    );
  } else if (fixedXY.length === 1) {
    const fixed = fixedXY[0];
    const set = sets.find((s) => stationOf.get(s) === fixed) ?? readings.find((r) => r.target === fixed)?.set;
    if (set) {
      fixedOrientationSet = set;
      orientation.set(set, 0);
      warnings.push(
        `Only ${fixed} is fixed horizontally, so the orientation of setup ${set} is held at its Hz reading. Bearings are local.`,
      );
    }
  }
  if (firstSetup && ![...work.entries()].some(([name, p]) => p.fixedHeight && usedNames.has(name))) {
    const p = work.get(firstSetup)!;
    if (p.h === null) p.h = 100;
    p.fixedHeight = true;
    if (!datumPoints.includes(firstSetup)) datumPoints.push(firstSetup);
    warnings.push(`No elevation is fixed, so ${firstSetup} is held at ${p.h!.toFixed(3)} m as the height datum.`);
  }

  // Approximate coordinates, repeated until nothing new can be computed.
  for (let pass = 0, changed = true; changed && pass < 60; pass++) {
    changed = false;
    for (const set of sets) {
      const station = stationOf.get(set)!;
      const own = readings.filter((r) => r.set === set && r.sd > 0);
      const byTarget = (keep: (r: RawReading & { target: string }) => boolean) => {
        const groups = new Map<string, typeof own>();
        for (const r of own) {
          if (!keep(r)) continue;
          const g = groups.get(r.target);
          if (g) g.push(r);
          else groups.set(r.target, [r]);
        }
        return groups;
      };
      const s = work.get(station)!;
      if (!hasXY(station)) {
        const known = byTarget((r) => hasXY(r.target));
        const o = orientation.get(set);
        if (o !== undefined && known.size) {
          const es: number[] = [];
          const ns: number[] = [];
          for (const [target, list] of known) {
            const t = work.get(target)!;
            for (const r of list) {
              const a = r.hz * GON + o;
              es.push(t.e! - horizontal(r) * Math.sin(a));
              ns.push(t.n! - horizontal(r) * Math.cos(a));
            }
          }
          s.e = median(es);
          s.n = median(ns);
          changed = true;
        } else if (known.size >= 2) {
          // Free-station resection: 2D similarity transform from the local polar frame.
          const local = [...known.entries()].map(([target, list]) => ({
            x: median(list.map((r) => horizontal(r) * Math.sin(r.hz * GON))),
            y: median(list.map((r) => horizontal(r) * Math.cos(r.hz * GON))),
            e: work.get(target)!.e!,
            n: work.get(target)!.n!,
          }));
          const mx = mean(local.map((p) => p.x)), my = mean(local.map((p) => p.y));
          const me = mean(local.map((p) => p.e)), mn = mean(local.map((p) => p.n));
          let a = 0, b = 0, q = 0;
          for (const p of local) {
            const dx = p.x - mx, dy = p.y - my, de = p.e - me, dn = p.n - mn;
            a += dx * de + dy * dn;
            b += dy * de - dx * dn;
            q += dx * dx + dy * dy;
          }
          if (q > 0) {
            const c = a / q, d = b / q;
            s.e = me - c * mx - d * my;
            s.n = mn + d * mx - c * my;
            orientation.set(set, Math.atan2(d, c));
            changed = true;
          }
        }
      }
      if (hasXY(station) && !orientation.has(set)) {
        const known = readings.filter((r) => r.set === set && hasXY(r.target));
        if (known.length) {
          orientation.set(set, medianAngle(known.map((r) => {
            const t = work.get(r.target)!;
            return Math.atan2(t.e! - s.e!, t.n! - s.n!) - r.hz * GON;
          })));
          changed = true;
        }
      }
      const o = orientation.get(set);
      if (hasXY(station) && o !== undefined) {
        for (const [target, list] of byTarget((r) => !hasXY(r.target))) {
          const t = work.get(target)!;
          t.e = median(list.map((r) => s.e! + horizontal(r) * Math.sin(r.hz * GON + o)));
          t.n = median(list.map((r) => s.n! + horizontal(r) * Math.cos(r.hz * GON + o)));
          changed = true;
        }
      }
      if (!hasZ(station)) {
        const known = own.filter((r) => hasZ(r.target));
        if (known.length) {
          s.h = median(known.map((r) => work.get(r.target)!.h! + r.ht - (r.sd * Math.cos(r.vz * GON) + curvature(r)) - r.hi));
          changed = true;
        }
      }
      if (hasZ(station)) {
        for (const [target, list] of byTarget((r) => !hasZ(r.target))) {
          work.get(target)!.h = median(list.map((r) => s.h! + r.hi + r.sd * Math.cos(r.vz * GON) + curvature(r) - r.ht));
          changed = true;
        }
      }
    }
  }

  const missing = [...work.entries()].filter(([name, p]) => usedNames.has(name) && (p.e === null || p.h === null)).map(([name]) => name);
  if (missing.length) {
    throw new Error(
      `Approximate coordinates could not be computed for ${missing.join(", ")}. Give them in the coordinate table, or observe them with distances from known points.`,
    );
  }
  if (autoPoints.length) {
    warnings.push(`${autoPoints.length} point(s) were not in the coordinate table and are adjusted as free points from computed approximate coordinates: ${autoPoints.join(", ")}.`);
  }
  const recovered = raw.qc.recoveredLines?.length ?? 0;
  if (recovered) {
    warnings.push(`${recovered} measurement line(s) were glued onto the end of a "#" comment line in the raw file and were read from after the "|" (lines ${raw.qc.recoveredLines!.join(", ")}).`);
  }

  const observations: NetworkObservation[] = [];
  for (const r of readings) {
    const line = r.key;
    if (!excluded.has(`${line}:h`)) {
      observations.push({ kind: "direction", station: r.setup, target: r.target, set: r.set, directionDeg: gonToDegrees(r.hz), source: `${line}:h` });
    }
    if (!excluded.has(`${line}:v`)) {
      observations.push({ kind: "zenith", from: r.setup, to: r.target, instrumentHeight: r.hi, targetHeight: r.ht, zenithDeg: gonToDegrees(r.vz), source: `${line}:v` });
    }
    if (r.sd > 0 && !excluded.has(`${line}:s`)) {
      observations.push({ kind: "slope", from: r.setup, to: r.target, instrumentHeight: r.hi, targetHeight: r.ht, slopeDistance: r.sd, source: `${line}:s` });
    }
  }
  if (observations.length === 0) {
    warnings.push("No observations were found. Check the raw file, the point names and the excluded setups.");
  }

  const points: NetworkPoint[] = [...work.entries()]
    .filter(([name, p]) => usedNames.has(name) || p.fixedHorizontal || p.fixedHeight)
    .filter(([name]) => usedNames.has(name))
    .map(([id, p]) => ({ id, easting: p.e!, northing: p.n!, elevation: p.h!, fixedHorizontal: p.fixedHorizontal, fixedHeight: p.fixedHeight }));
  for (const p of coordinates) {
    if (!usedNames.has(p.id) && !aliases.has(p.id)) dropped.push(`point ${p.id} has no observations and is left out`);
  }

  return { points, observations, dropped, warnings, fixedOrientationSet, autoPoints, datumPoints, readings };
}

export type ClosureOptions = {
  /** Ordered traverse: start station, intermediate stations, end station. */
  sequence: string[];
  startBacksight: string;
  endBacksight: string;
  /** Setups and their observations are taken from the same options as the network build. */
  angleStdDevSec: number;
  minimumPrecisionDenominator?: number;
};

/**
 * Builds the traverse closure input from the observed directions and distances
 * of the listed stations. Stations must be observed in sequence: each one sees
 * the previous and the next station.
 */
export function buildClosureInput(
  raw: RawTraverse,
  options: BuildOptions,
  closure: ClosureOptions,
): TraverseClosureInput {
  const { aliases, excludedSetups, coordinates } = options;
  const { sequence, startBacksight, endBacksight } = closure;
  if (sequence.length < 3) {
    throw new Error("A traverse needs at least three stations: start, one intermediate and end.");
  }
  const point = (name: string) => {
    const found = coordinates.find((p) => p.id === name);
    if (!found) throw new Error(`Traverse point "${name}" has no coordinates.`);
    return found;
  };
  const names = sequence.map((name) => canonical(name, aliases));

  // Directions and distances observed from each traverse station.
  const pairsFrom = (station: string) =>
    raw.pairs.filter(
      (pair) =>
        !excludedSetups.has(pair.setup) &&
        canonical(pair.setup, aliases) === station,
    );
  const find = (station: string, target: string): RawPair => {
    const pair = pairsFrom(station).find(
      (p) => canonical(p.target, aliases) === target,
    );
    if (!pair) {
      throw new Error(`Traverse needs an observation from ${station} to ${target}.`);
    }
    return pair;
  };

  const stations: TraverseStation[] = [];
  for (let i = 0; i < names.length - 1; i++) {
    const station = names[i];
    const next = names[i + 1];
    const previous = i === 0 ? canonical(startBacksight, aliases) : names[i - 1];
    const toPrevious = find(station, previous);
    const toNext = find(station, next);
    // Clockwise from the backsight (previous) to the forward station (next).
    const angleGon = (((toNext.hz - toPrevious.hz) % 400) + 400) % 400;
    const horizontal = toNext.sd * Math.sin((toNext.vz * Math.PI) / 200);
    stations.push({ angleDeg: gonToDegrees(angleGon), distance: Math.abs(horizontal) });
  }

  // Angle at the end station, from the last traverse station to the end backsight.
  const endName = names[names.length - 1];
  const endBack = canonical(endBacksight, aliases);
  const last = names[names.length - 2];
  const atEndToBack = find(endName, endBack);
  const atEndToLast = find(endName, last);
  const endAngleGon = (((atEndToBack.hz - atEndToLast.hz) % 400) + 400) % 400;

  const startPoint = point(names[0]);
  const backsightPoint = point(canonical(startBacksight, aliases));
  return {
    start: { e: startPoint.easting, n: startPoint.northing },
    startBacksight: { e: backsightPoint.easting, n: backsightPoint.northing },
    stations,
    end: { e: point(endName).easting, n: point(endName).northing },
    endBacksight: { e: point(endBack).easting, n: point(endBack).northing },
    endAngleDeg: gonToDegrees(endAngleGon),
    angleStdDevSec: closure.angleStdDevSec,
    minimumPrecisionDenominator: closure.minimumPrecisionDenominator,
  };
}
