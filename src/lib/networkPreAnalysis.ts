/**
 * Checks of repeated total-station readings that need no adjustment.
 *
 * Every line (setup → target) is compared with its own median:
 *   - single readings far from the median (wrong target, reflectorless shot, typo)
 *   - groups with a different recorded instrument/target height but the same
 *     zenith angle (the instrument saw the same height, so the record is wrong)
 * and every pair of marks is checked for consistent height differences between
 * the forward, backward and repeated sets.
 */

const EARTH_RADIUS = 6378000;
const GON = Math.PI / 200;

export type CheckReading = {
  /** Unique key of the reading, e.g. the raw line number. */
  key: string;
  setup: string;
  target: string;
  /** Names as written in the raw file, before aliases. */
  rawSetup: string;
  rawTarget: string;
  /** Face I equivalent Hz and zenith, gon. */
  hz: number;
  vz: number;
  sd: number;
  hi: number;
  ht: number;
};

export type CheckPrecision = {
  angleSec: number;
  zenithSec: number;
  distanceConstantM: number;
  distancePpm: number;
  centeringM: number;
  heightM: number;
};

export type GrossReading = {
  key: string;
  /** Deviation from the line median in σ units, per component. */
  hz: number;
  distance: number;
  height: number;
  /** Components to leave out: "h" (Hz), "s" (distance), "v" (zenith). */
  components: Array<"h" | "s" | "v">;
};

export type HeightRecordGroup = {
  /** "SETUP>TARGET hi/ht" of the group that disagrees. */
  label: string;
  reference: string;
  count: number;
  /** Difference in mark-to-mark height difference against the reference group, mm. */
  heightDifferenceMm: number;
  /** Difference in what the zenith angle alone says, mm. */
  zenithDifferenceMm: number;
  /** Difference in recorded hi − ht, mm. */
  recordedDifferenceMm: number;
  /** True when the zenith is unchanged but the recorded heights are not. */
  suspicious: boolean;
  keys: string[];
};

export type LineCheck = {
  setup: string;
  target: string;
  count: number;
  hzSpreadSec: number;
  distanceSpreadMm: number | null;
  heightSpreadMm: number | null;
  gross: GrossReading[];
  heightGroups: HeightRecordGroup[];
};

export type ReciprocalCheck = {
  a: string;
  b: string;
  distance: number;
  groups: Array<{ label: string; count: number; heightDifference: number }>;
  spreadMm: number;
  toleranceMm: number;
  exceeds: boolean;
};

export type PreAnalysis = {
  lines: LineCheck[];
  reciprocal: ReciprocalCheck[];
  grossCount: number;
  heightRecordCount: number;
};

const GROSS_SIGMA = 8;
const wrapGon = (value: number) => ((((value + 200) % 400) + 400) % 400) - 200;
const median = (values: number[]) => {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const medianGon = (values: number[]) => {
  const reference = values[0];
  return reference + median(values.map((value) => wrapGon(value - reference)));
};

export function preAnalyse(readings: CheckReading[], precision: CheckPrecision, refractionK = 0.13): PreAnalysis {
  const byLine = new Map<string, CheckReading[]>();
  for (const reading of readings) {
    if (reading.setup === reading.target) continue;
    const key = `${reading.setup}\u0000${reading.target}`;
    const list = byLine.get(key);
    if (list) list.push(reading);
    else byLine.set(key, [reading]);
  }

  const horizontalOf = (r: CheckReading) => r.sd * Math.sin(r.vz * GON);
  const markHeightDifference = (r: CheckReading) => {
    const horizontal = horizontalOf(r);
    return r.sd * Math.cos(r.vz * GON) + ((1 - refractionK) * horizontal * horizontal) / (2 * EARTH_RADIUS) + r.hi - r.ht;
  };

  const lines: LineCheck[] = [];
  const pairs = new Map<string, ReciprocalCheck>();

  for (const list of byLine.values()) {
    const horizontals = list.map(horizontalOf);
    const heights = list.map(markHeightDifference);
    const directions = list.map((r) => r.hz);
    const medianHorizontal = median(horizontals);
    const medianDirection = medianGon(directions);
    const length = Math.max(medianHorizontal, 0.5);
    const sigmaAngle = Math.sqrt((precision.angleSec / 206264.8) ** 2 + (2 * precision.centeringM ** 2) / length ** 2);
    const sigmaDistance = Math.sqrt((precision.distanceConstantM + precision.distancePpm * 1e-6 * length) ** 2 + 2 * precision.centeringM ** 2);
    const sigmaHeight = Math.sqrt((length * precision.zenithSec / 206264.8) ** 2 + precision.distanceConstantM ** 2 + 2 * precision.heightM ** 2);

    // Sub-groups: same raw names and same recorded heights.
    const groups = new Map<string, number[]>();
    list.forEach((r, i) => {
      const label = `${r.rawSetup}>${r.rawTarget} ${r.hi.toFixed(3)}/${r.ht.toFixed(3)}`;
      const g = groups.get(label);
      if (g) g.push(i);
      else groups.set(label, [i]);
    });
    const groupStats = [...groups.entries()].map(([label, indices]) => ({
      label,
      indices,
      height: median(indices.map((i) => heights[i])),
      zenith: median(indices.map((i) => list[i].vz)),
      record: list[indices[0]].hi - list[indices[0]].ht,
    }));

    // A group of one or two readings cannot be judged against itself: compare it with the largest group.
    const largest = [...groupStats].sort((x, y) => y.indices.length - x.indices.length)[0];
    const candidates: GrossReading[] = [];
    list.forEach((r, i) => {
      const own = groupStats.find((g) => g.indices.includes(i))!;
      const group = own.indices.length >= 3 ? own : largest;
      const hz = (wrapGon(directions[i] - medianDirection) * GON) / sigmaAngle;
      const distance = (horizontals[i] - medianHorizontal) / sigmaDistance;
      const height = (heights[i] - group.height) / sigmaHeight;
      const components: Array<"h" | "s" | "v"> = [];
      if (Math.abs(hz) > GROSS_SIGMA) components.push("h");
      if (Math.abs(distance) > GROSS_SIGMA) components.push("s");
      if (Math.abs(height) > GROSS_SIGMA) components.push("v");
      if (components.length) candidates.push({ key: r.key, hz, distance, height, components });
    });
    // Only a minority can be gross: when half a line disagrees we cannot tell which half is wrong.
    const gross = list.length >= 3 && candidates.length <= Math.max(1, Math.floor(list.length / 3)) ? candidates : [];

    const heightGroups: HeightRecordGroup[] = [];
    if (groupStats.length > 1) {
      const reference = [...groupStats].sort((x, y) => y.indices.length - x.indices.length)[0];
      for (const group of groupStats) {
        if (group === reference) continue;
        const heightDifferenceMm = (group.height - reference.height) * 1000;
        if (Math.abs(heightDifferenceMm) <= Math.max(8, 4 * sigmaHeight * 1000)) continue;
        const zenithDifferenceMm = (group.zenith - reference.zenith) * GON * length * 1000;
        const recordedDifferenceMm = (group.record - reference.record) * 1000;
        heightGroups.push({
          label: group.label,
          reference: reference.label,
          count: group.indices.length,
          heightDifferenceMm,
          zenithDifferenceMm,
          recordedDifferenceMm,
          suspicious: Math.abs(zenithDifferenceMm) < Math.abs(heightDifferenceMm) / 3 && Math.abs(recordedDifferenceMm) > 5,
          keys: group.indices.map((i) => list[i].key),
        });
      }
    }

    const spread = (values: number[]) => (Math.max(...values) - Math.min(...values)) * 1000;
    lines.push({
      setup: list[0].setup,
      target: list[0].target,
      count: list.length,
      hzSpreadSec: Math.max(...directions.map((d) => Math.abs(wrapGon(d - medianDirection)))) * 2 * GON * 206264.8,
      distanceSpreadMm: spread(horizontals),
      heightSpreadMm: spread(heights),
      gross,
      heightGroups,
    });

    const [a, b] = [list[0].setup, list[0].target].sort();
    const sign = list[0].setup === a ? 1 : -1;
    const pairKey = `${a}\u0000${b}`;
    let pair = pairs.get(pairKey);
    if (!pair) {
      pair = { a, b, distance: medianHorizontal, groups: [], spreadMm: 0, toleranceMm: 0, exceeds: false };
      pairs.set(pairKey, pair);
    }
    for (const group of groupStats) {
      pair.groups.push({ label: group.label, count: group.indices.length, heightDifference: sign * group.height });
    }
  }

  const reciprocal = [...pairs.values()]
    .filter((p) => p.groups.length > 1)
    .map((p) => {
      const values = p.groups.map((g) => g.heightDifference);
      const spreadMm = (Math.max(...values) - Math.min(...values)) * 1000;
      // 5 mm plus a refraction allowance of Δk = 0.3.
      const toleranceMm = 5 + (0.3 * p.distance * p.distance * 1000) / (2 * EARTH_RADIUS);
      return { ...p, spreadMm, toleranceMm, exceeds: spreadMm > toleranceMm };
    })
    .sort((x, y) => y.spreadMm / y.toleranceMm - x.spreadMm / x.toleranceMm);

  return {
    lines,
    reciprocal,
    grossCount: lines.reduce((sum, line) => sum + line.gross.length, 0),
    heightRecordCount: lines.reduce((sum, line) => sum + line.heightGroups.filter((g) => g.suspicious).length, 0),
  };
}
