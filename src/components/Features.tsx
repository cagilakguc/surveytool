import { useTranslation } from "../i18n/language"
import FeatureCard from "./FeatureCard"

import {
  FileText,
  Globe,
  Mountain,
  ScanLine,
  MapPinned,
  ClipboardList,
  Database,
  MapPin,
  Sigma,
  Ruler,
  Shapes,
  Spline,
} from "lucide-react"

import type { LucideIcon } from "lucide-react"

type Feature = {
  icon: LucideIcon
  title: string
  description: string
  to?: string
}

const features: Feature[] = [
  { icon: Spline, title: "Auto Linework", description: "Join coded survey shots into strings, outlines and manhole circles, even when they were picked up out of order.", to: "/tools/auto-linework" },
  { icon: Shapes, title: "DXF Hatch & Road Markings", description: "Convert AutoCAD hatches, filled road arrows, symbols and line markings into Trimble TSC5-compatible polylines and linework.", to: "/tools/dxf-hatch-converter" },
  { icon: Database, title: "Leica DBX → DXF", description: "Open a DBX job, review stored points and codes, and choose NZVD2016 or Auckland 1946 heights for supported NZ jobs.", to: "/tools/dbx-to-dxf" },
  { icon: FileText, title: "Trimble JXL → DXF", description: "Convert calculated JobXML grid points to DXF with point labels, feature-code layers and classification filters.", to: "/tools/jxl-to-dxf" },
  { icon: Mountain, title: "Contours to 3D Terrain", description: "Build a terrain surface from reviewed DXF contours, inspect it in 3D and export LandXML or a CAD TIN.", to: "/tools/contours-to-terrain" },
  { icon: ClipboardList, title: "As-built vs Design", description: "Check every measured point against a design TIN, apply tolerances and export PDF, Excel or CSV reports.", to: "/tools/as-built-check" },
  { icon: Sigma, title: "Network Adjustment (3D)", description: "Adjust a total-station traverse from a Leica or Trimble raw file with heights, closure checks and CSV export.", to: "/tools/network-adjustment" },
  { icon: Ruler, title: "Levelling Adjustment", description: "Calculate differential levelling from backsights and foresights. Distribute closure by setup count or route distance and export the adjusted levels.", to: "/tools/levelling" },
  { icon: MapPin, title: "Observation Plan", description: "Plan view of a total-station job from an all-observations CSV, drawn with the coordinates held at the time of each measurement.", to: "/tools/observation-plan" },
  {
    icon: FileText,
    title: "CSV / TXT → DXF",
    description:
      "Create CAD-ready survey points with configurable labels, elevations and feature-code layers.",
    to: "/tools/csv-to-dxf",
  },
  {
    icon: Globe,
    title: "LandXML Viewer",
    description:
      "Open and inspect LandXML files instantly without desktop software.",
    to: "/tools/landxml-viewer",
  },
  {
    icon: Mountain,
    title: "Surface Compare",
    description:
      "Compare LandXML TIN surfaces with cut, fill and thickness results.",
    to: "/tools/surface-compare",
  },
  {
    icon: ScanLine,
    title: "Cross Section & Chainage",
    description:
      "Draw a section through TIN surfaces and compare CSV, TXT or DXF as-built points.",
    to: "/tools/cross-section",
  },
  {
    icon: MapPinned,
    title: "Global Coordinate & File Converter",
    description:
      "Choose a country, grid or EPSG code to convert coordinates and export CSV, TXT, DXF, KML or GeoJSON.",
    to: "/tools/coordinate-converter",
  },
  {
    icon: Database,
    title: "Point, Line & Polygon GIS Export",
    description:
      "Export points, lines and polygons to Shapefile or GeoPackage using global coordinate systems.",
    to: "/tools/gis-export",
  },
  {
    icon: ClipboardList,
    title: "Pavement Conformance",
    description:
      "Check asbuilt points against FSL, show alignment chainages and offsets, and report pavement thickness conformance.",
    to: "/tools/pavement-conformance",
  },
]

export default function Features() {
  const tr = useTranslation()
  return (
    <section
      id="tools"
      className="relative z-10 mx-auto max-w-7xl scroll-mt-24 px-6 pb-28"
    >
      <div className="mb-12 text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">
          {tr("Tools")}
        </p>

        <h2 className="mt-4 text-4xl font-bold tracking-tight md:text-5xl">
          {tr("Powerful tools for modern surveyors")}
        </h2>

        <p className="mx-auto mt-5 max-w-2xl text-slate-400">
          {tr("Fast, browser-based utilities for the jobs surveyors repeat every week.")}
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {features.map((feature) => (
          <FeatureCard
            key={feature.title}
            icon={feature.icon}
            title={feature.title}
            description={feature.description}
            to={feature.to}
          />
        ))}
      </div>
    </section>
  )
}
