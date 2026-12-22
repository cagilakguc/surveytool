import assert from "node:assert/strict";
import { parseStarnetRaw } from "../src/lib/starnetRaw.ts";
import {
  buildNetworkInput,
  parseAliases,
  parseCoordinateTable,
} from "../src/lib/networkFromRaw.ts";
import { adjustNetwork } from "../src/lib/networkAdjustment.ts";
import { preAnalyse } from "../src/lib/networkPreAnalysis.ts";

const HI = 1.5;
const HT = 1.6;
const precision = { distanceConstantM: 0.001, distancePpm: 2, angleStdDevSec: 5 };

// Truth in metres and heights.
const truth = {
  A: { e: 0, n: 0, h: 10, fixed: true },
  B: { e: 300, n: 0, h: 12, fixed: true },
  C: { e: 150, n: 260, h: 11, fixed: true },
  D: { e: 120, n: 90, h: 10.5, fixed: false },
  E: { e: 200, n: 130, h: 12.2, fixed: false },
  F: { e: 90, n: 200, h: 11.4, fixed: false },
};
const ids = Object.keys(truth);
const toGon = (deg) => (deg * 400) / 360;

const azimuthRad = (a, b) => Math.atan2(b.e - a.e, b.n - a.n);
const horizontal = (a, b) => Math.hypot(b.e - a.e, b.n - a.n);
const verticalDiff = (a, b) => b.h + HT - (a.h + HI);

/**
 * Writes a Starnet-style raw text. Every setup observes every other point in two faces.
 * `rename` maps a raw target name to an alternative spelling used only in the text.
 */
function rawText({ rename = {} } = {}) {
  const lines = ["# Starnet Traverse", "#  Job:  TEST JOB     Date: 01/01/2026       Time 10:00 hrs"];
  for (const setup of ids) {
    lines.push(`DB     ${rename[setup] ?? setup}`);
    for (const target of ids) {
      if (target === setup) continue;
      const a = truth[setup];
      const b = truth[target];
      const hd = horizontal(a, b);
      const sd = Math.hypot(hd, verticalDiff(a, b));
      const vzDeg = (Math.atan2(hd, verticalDiff(a, b)) * 180) / Math.PI;
      let hzDeg = (azimuthRad(a, b) * 180) / Math.PI;
      hzDeg = ((hzDeg % 360) + 360) % 360;
      const hzGon = toGon(hzDeg);
      const vzGon = toGon(vzDeg);
      const name = (rename[target] ?? target).padEnd(8);
      // Face I
      lines.push(
        `DM  ${name} ${hzGon.toFixed(6).padStart(10)}  ${sd.toFixed(4).padStart(10)}  ${vzGon.toFixed(6).padStart(10)}       ${HI.toFixed(3)}/${HT.toFixed(3)}      #      Round Prism`,
      );
      // Face II
      const hz2 = (hzGon + 200) % 400;
      const vz2 = 400 - vzGon;
      lines.push(
        `DM  ${name} ${hz2.toFixed(6).padStart(10)}  ${sd.toFixed(4).padStart(10)}  ${vz2.toFixed(6).padStart(10)}       ${HI.toFixed(3)}/${HT.toFixed(3)}      #      Round Prism`,
      );
    }
  }
  return lines.join("\r\n");
}

// 1. Parsing and face reduction.
{
  const raw = parseStarnetRaw(rawText());
  assert.equal(raw.qc.job, "TEST JOB");
  assert.equal(raw.readings.length, ids.length * (ids.length - 1) * 2);
  assert.equal(raw.pairs.length, ids.length * (ids.length - 1));
  assert.equal(raw.qc.unpairedFaces.length, 0);
  assert.equal(raw.qc.skippedLines.length, 0);
  // Both faces reduced to the same direction: spread should be essentially zero.
  for (const pair of raw.pairs) {
    assert.ok(pair.hzSpreadMgon < 1e-3, `hz spread ${pair.hzSpreadMgon}`);
  }
}

// 2. Full chain: raw text → network observations → adjustment recovers the truth.
{
  const raw = parseStarnetRaw(rawText());
  const coordinates = ids.map((id) => {
    const t = truth[id];
    const free = !t.fixed;
    return {
      id,
      easting: t.e + (free ? 4 : 0),
      northing: t.n + (free ? -3 : 0),
      elevation: t.h + (free ? 0.5 : 0),
      fixedHorizontal: t.fixed,
      fixedHeight: t.fixed,
    };
  });
  const built = buildNetworkInput(raw, {
    aliases: new Map(),
    excludedSetups: new Set(),
    coordinates,
    precision,
  });
  const result = adjustNetwork(built.points, built.observations, precision);
  for (const point of result.points) {
    const t = truth[point.id];
    assert.ok(Math.abs(point.easting - t.e) < 1e-4, `${point.id} E ${point.easting - t.e}`);
    assert.ok(Math.abs(point.northing - t.n) < 1e-4, `${point.id} N ${point.northing - t.n}`);
    assert.ok(Math.abs(point.elevation - t.h) < 1e-4, `${point.id} H ${point.elevation - t.h}`);
  }
}

// 3. Alias: a target written as "D_A" in the raw file is mapped back to "D".
{
  const raw = parseStarnetRaw(rawText({ rename: { D: "D_A" } }));
  const coordinates = ids.map((id) => ({
    id,
    easting: truth[id].e + (truth[id].fixed ? 0 : 3),
    northing: truth[id].n + (truth[id].fixed ? 0 : -2),
    elevation: truth[id].h + (truth[id].fixed ? 0 : 0.3),
    fixedHorizontal: truth[id].fixed,
    fixedHeight: truth[id].fixed,
  }));
  const aliases = parseAliases("D_A = D");
  const built = buildNetworkInput(raw, {
    aliases,
    excludedSetups: new Set(),
    coordinates,
    precision,
  });
  const result = adjustNetwork(built.points, built.observations, precision);
  const d = result.points.find((p) => p.id === "D");
  assert.ok(Math.abs(d.easting - truth.D.e) < 1e-4);
  assert.ok(Math.abs(d.elevation - truth.D.h) < 1e-4);
}

// 4. Excluded setups are reported; a point missing from the coordinate table is added
//    automatically as a free point with computed approximate coordinates.
{
  const raw = parseStarnetRaw(rawText());
  const coordinates = ids
    .filter((id) => id !== "F")
    .map((id) => ({
      id,
      easting: truth[id].e,
      northing: truth[id].n,
      elevation: truth[id].h,
      fixedHorizontal: true,
      fixedHeight: true,
    }));
  const built = buildNetworkInput(raw, {
    aliases: new Map(),
    excludedSetups: new Set(["E"]),
    coordinates,
    precision,
  });
  assert.ok(built.dropped.some((d) => d.includes("excluded by user")));
  assert.deepEqual(built.autoPoints, ["F"]);
  assert.ok(built.warnings.some((w) => w.includes("F")));
  assert.ok(!built.observations.some((o) => (o.from ?? o.station) === "E"));
  const f = built.points.find((p) => p.id === "F");
  assert.ok(f && !f.fixedHorizontal && Math.hypot(f.easting - truth.F.e, f.northing - truth.F.n) < 1e-3, "F approximated");
  const result = adjustNetwork(built.points, built.observations, precision, { fixedOrientationSet: built.fixedOrientationSet });
  const fAdj = result.points.find((p) => p.id === "F");
  assert.ok(Math.hypot(fAdj.easting - truth.F.e, fAdj.northing - truth.F.n) < 1e-4 && Math.abs(fAdj.elevation - truth.F.h) < 1e-4);
}

// 5. Coordinate table parsing.
{
  const points = parseCoordinateTable("id,easting,northing,elevation,fixed\nA,0,0,10,XYZ\nD,120,90,10.5,\nB,300,0,12,Z");
  assert.equal(points.length, 3);
  assert.equal(points[0].fixedHorizontal, true);
  assert.equal(points[0].fixedHeight, true);
  assert.equal(points[1].fixedHorizontal, false);
  assert.equal(points[2].fixedHorizontal, false);
  assert.equal(points[2].fixedHeight, true);
}

// 6. A measurement glued onto the end of a "#" column-header line is read, not skipped.
{
  const lines = rawText().split("\r\n");
  const at = lines.findIndex((l) => l.startsWith("DM"));
  const glued = `#       Point               HZ            SD              VZ            HI / HT          #         Prism     Const   ATR   Scale       EDM Mode  | ${lines[at]}`;
  lines[at] = glued;
  const raw = parseStarnetRaw(lines.join("\r\n"));
  assert.equal(raw.readings.length, ids.length * (ids.length - 1) * 2, "glued reading kept");
  assert.deepEqual(raw.qc.recoveredLines, [at + 1]);
}

// 7. No coordinates at all: the first setup becomes a local datum and the shape is exact.
{
  const raw = parseStarnetRaw(rawText());
  const built = buildNetworkInput(raw, { aliases: new Map(), excludedSetups: new Set(), coordinates: [], precision });
  assert.deepEqual(built.datumPoints, ["A"]);
  assert.equal(built.autoPoints.length, ids.length);
  const result = adjustNetwork(built.points, built.observations, precision, { fixedOrientationSet: built.fixedOrientationSet });
  const p = Object.fromEntries(result.points.map((q) => [q.id, q]));
  for (const [x, y] of [["A", "B"], ["B", "E"], ["C", "F"], ["D", "E"]]) {
    const d = Math.hypot(p[x].easting - p[y].easting, p[x].northing - p[y].northing);
    const t = Math.hypot(truth[x].e - truth[y].e, truth[x].n - truth[y].n);
    assert.ok(Math.abs(d - t) < 1e-4, `${x}-${y} distance ${d - t}`);
    assert.ok(Math.abs((p[y].elevation - p[x].elevation) - (truth[y].h - truth[x].h)) < 1e-4, `${x}-${y} height`);
  }
  // Raw values are rounded to 0.1 mm and 1e-6 gon, so σ0 is small but not zero.
  assert.ok(result.sigma0 < 0.1, `sigma0 ${result.sigma0}`);
}

// 8. Robust estimation isolates a single 5 cm distance blunder.
{
  const lines = rawText().split("\r\n");
  const at = lines.findIndex((l) => l.startsWith("DM"));
  const parts = lines[at].split(/\s+/);
  const sdIndex = parts.findIndex((x, i) => i > 2 && /^\d+\.\d{4}$/.test(x));
  lines[at] = lines[at].replace(parts[sdIndex], (Number(parts[sdIndex]) + 0.05).toFixed(4));
  const raw = parseStarnetRaw(lines.join("\r\n"));
  const coordinates = ids.map((id) => ({ id, easting: truth[id].e, northing: truth[id].n, elevation: truth[id].h, fixedHorizontal: truth[id].fixed, fixedHeight: truth[id].fixed }));
  const built = buildNetworkInput(raw, { aliases: new Map(), excludedSetups: new Set(), coordinates, precision });
  const result = adjustNetwork(built.points, built.observations, precision, { robust: "danish" });
  const bad = result.observations.filter((o) => o.weightFactor < 0.1);
  assert.equal(bad.length, 1, `one observation down-weighted, got ${bad.length}`);
  assert.equal(bad[0].source, `${at + 1}:s`);
  // Residual is observed − adjusted, so a distance read 5 cm long gives +0.05 m.
  assert.ok(bad[0].flagged && Math.abs(bad[0].residual - 0.05) < 2e-3);
  for (const point of result.points) {
    const t = truth[point.id];
    assert.ok(Math.hypot(point.easting - t.e, point.northing - t.n) < 1e-3, `${point.id} robust position`);
  }
}

// 9. Earth curvature and refraction: zeniths that include them are fitted exactly with refractionK.
{
  const k = 0.13, R = 6378000;
  const observations = [];
  for (const from of ids) for (const to of ids) {
    if (from === to) continue;
    const a = truth[from], b = truth[to];
    const hd = horizontal(a, b);
    const dz = verticalDiff(a, b) - ((1 - k) * hd * hd) / (2 * R);
    observations.push({ kind: "zenith", from, to, instrumentHeight: HI, targetHeight: HT, zenithDeg: (Math.atan2(hd, dz) * 180) / Math.PI });
    observations.push({ kind: "slope", from, to, instrumentHeight: HI, targetHeight: HT, slopeDistance: Math.hypot(hd, dz) });
  }
  const points = ids.map((id) => ({ id, easting: truth[id].e, northing: truth[id].n, elevation: truth[id].h + (truth[id].fixed ? 0 : 0.2), fixedHorizontal: true, fixedHeight: truth[id].fixed }));
  const flat = adjustNetwork(points, observations, precision);
  const curved = adjustNetwork(points, observations, precision, { refractionK: k });
  assert.ok(curved.sigma0 < 1e-4, `curved sigma0 ${curved.sigma0}`);
  assert.ok(flat.sigma0 > curved.sigma0);
  for (const point of curved.points) assert.ok(Math.abs(point.elevation - truth[point.id].h) < 1e-5);
}

// 10. Pre-analysis: a wrongly recorded target height and a reflectorless shot are found.
{
  const readings = [];
  for (let i = 0; i < 6; i++) {
    readings.push({ key: `a${i}`, setup: "S", target: "T", rawSetup: "S", rawTarget: "T", hz: 50 + i * 1e-5, vz: 99.5, sd: 120 + i * 1e-4, hi: 1.5, ht: 1.6 });
  }
  // Same zenith, but recorded with a 38 mm lower target height.
  for (let i = 0; i < 4; i++) {
    readings.push({ key: `b${i}`, setup: "S", target: "T", rawSetup: "S", rawTarget: "TA", hz: 50 + i * 1e-5, vz: 99.5, sd: 120, hi: 1.5, ht: 1.562 });
  }
  readings.push({ key: "c", setup: "S", target: "T", rawSetup: "S", rawTarget: "T", hz: 50, vz: 99.5, sd: 37.2, hi: 1.5, ht: 1.6 });
  const check = preAnalyse(readings, { angleSec: 1, zenithSec: 1, distanceConstantM: 0.001, distancePpm: 1.5, centeringM: 0.001, heightM: 0.001 });
  assert.equal(check.grossCount, 1);
  assert.equal(check.lines[0].gross[0].key, "c");
  assert.ok(check.lines[0].gross[0].components.includes("s"));
  const group = check.lines[0].heightGroups.find((g) => g.label.includes("TA"));
  assert.ok(group && group.suspicious && Math.abs(group.recordedDifferenceMm - 38) < 0.5, "height record suspected");
}

console.log("Starnet import validation passed.");
