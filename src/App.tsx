import { BrowserRouter, Routes, Route } from "react-router-dom"
import { lazy, Suspense } from "react"

import Home from "./pages/Home"
import Dashboard from "./pages/Dashboard"
import CsvToDxf from "./pages/CsvToDxf"
import LandXmlViewer from "./pages/LandXmlViewer"
import SurfaceCompare from "./pages/SurfaceCompare"
import CrossSectionTool from "./pages/CrossSectionTool"
import PavementConformance from "./pages/PavementConformance"
import CoordinateConverter from "./pages/CoordinateConverter"
import NotFound from "./pages/NotFound"
import Auth from "./pages/Auth"
import Help from "./pages/Help"
import HelpFeedbackButton from "./components/HelpFeedbackButton"
import { AuthProvider } from "./context/AuthContext"
import { OfflineNotice } from "./components/OfflineStatus"
import VisitorAnalytics from "./components/VisitorAnalytics"
import ToolUsageAnalytics from "./components/ToolUsageAnalytics"
import ProGate from "./components/ProGate"

const AsBuiltCheck = lazy(() => import("./pages/AsBuiltCheck"))
const LocalProjects = lazy(() => import("./pages/LocalProjects"))
const GisExporter = lazy(() => import("./pages/GisExporter"))
const ContourTerrain = lazy(() => import("./pages/ContourTerrain"))
const JobXmlToDxf = lazy(() => import("./pages/JobXmlToDxf"))
const DbxToDxf = lazy(() => import("./pages/DbxToDxf"))
const NetworkAdjustment = lazy(() => import("./pages/NetworkAdjustment"))
const Levelling = lazy(() => import("./pages/Levelling"))
const ObservationPlan = lazy(() => import("./pages/ObservationPlan"))
const InstallApp = lazy(() => import("./pages/InstallApp"))
const DxfHatchConverter = lazy(() => import("./pages/DxfHatchConverter"))
const Downloads = lazy(() => import("./pages/Downloads"))
const Legal = lazy(() => import("./pages/Legal"))

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <main className="relative min-h-screen overflow-hidden bg-slate-950 text-white">
          {/* Background */}
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute left-1/2 top-0 h-[500px] w-[500px] -translate-x-1/2 rounded-full bg-cyan-400/20 blur-[140px]" />
            <div className="absolute right-0 top-1/3 h-[350px] w-[350px] rounded-full bg-blue-500/10 blur-[120px]" />
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:80px_80px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
          </div>

          <Routes>
            <Route path="/tools/observation-plan" element={<ProGate tool="Observation Plan"><Suspense fallback={<p role="status" className="relative z-10 px-6 py-24 text-center text-slate-400">Loading observation plan…</p>}><ObservationPlan /></Suspense></ProGate>} />
            <Route path="/tools/jxl-to-dxf" element={<ProGate tool="JobXML to DXF"><Suspense fallback={<p role="status" className="p-12 text-cyan-200">Loading JobXML converter…</p>}><JobXmlToDxf /></Suspense></ProGate>} />
            <Route path="/tools/dbx-to-dxf" element={<ProGate tool="Leica DBX to DXF"><Suspense fallback={<p role="status" className="p-12 text-cyan-200">Loading Leica DBX converter…</p>}><DbxToDxf /></Suspense></ProGate>} />
            <Route path="/tools/contours-to-terrain" element={<ProGate tool="Contours to Terrain"><Suspense fallback={<p role="status" className="p-12 text-cyan-200">Loading terrain builder…</p>}><ContourTerrain /></Suspense></ProGate>} />
            <Route path="/tools/as-built-check" element={<ProGate tool="As-Built Check"><Suspense fallback={<p className="p-12">Loading design check…</p>}><AsBuiltCheck /></Suspense></ProGate>} />
            <Route path="/projects" element={<Suspense fallback={<p className="p-12">Loading projects…</p>}><LocalProjects /></Suspense>} />
            <Route path="/help" element={<Help />} />
            <Route path="/terms" element={<Suspense fallback={null}><Legal doc="terms" /></Suspense>} />
            <Route path="/privacy" element={<Suspense fallback={null}><Legal doc="privacy" /></Suspense>} />
            <Route path="/refunds" element={<Suspense fallback={null}><Legal doc="refunds" /></Suspense>} />
            <Route path="/downloads" element={<Suspense fallback={<p role="status" className="p-12 text-cyan-200">Loading downloads…</p>}><Downloads /></Suspense>} />
            <Route path="/app" element={<Suspense fallback={<p role="status" className="p-12 text-cyan-200">Loading app install guide…</p>}><InstallApp /></Suspense>} />
            <Route path="/" element={<Home />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/tools/network-adjustment" element={<ProGate tool="Network Adjustment"><Suspense fallback={<p role="status" className="relative z-10 px-6 py-24 text-center text-slate-400">Loading network adjustment…</p>}><NetworkAdjustment /></Suspense></ProGate>} />
            <Route path="/tools/levelling" element={<ProGate tool="Levelling"><Suspense fallback={<p role="status" className="relative z-10 px-6 py-24 text-center text-slate-400">Loading levelling…</p>}><Levelling /></Suspense></ProGate>} />
            <Route path="/tools/csv-to-dxf" element={<CsvToDxf />} />
            <Route path="/tools/dxf-hatch-converter" element={<ProGate tool="DXF Hatch Converter"><Suspense fallback={<p role="status" className="p-12 text-cyan-200">Loading hatch converter…</p>}><DxfHatchConverter /></Suspense></ProGate>} />
            <Route
              path="/tools/coordinate-converter"
              element={<ProGate tool="Coordinate Converter"><CoordinateConverter /></ProGate>}
            />
            <Route
              path="/tools/gis-export"
              element={<ProGate tool="GIS Export"><Suspense fallback={<p role="status" className="relative z-10 px-6 py-24 text-center text-slate-400">Loading GIS export…</p>}><GisExporter /></Suspense></ProGate>}
            />
            <Route
              path="/tools/landxml-viewer"
              element={<ProGate tool="LandXML Viewer"><LandXmlViewer /></ProGate>}
            />
            <Route
              path="/tools/surface-compare"
              element={<ProGate tool="Surface Compare"><SurfaceCompare /></ProGate>}
            />
            <Route
              path="/tools/cross-section"
              element={<ProGate tool="Cross Sections"><CrossSectionTool /></ProGate>}
            />
            <Route
              path="/tools/pavement-conformance"
              element={<ProGate tool="Pavement Conformance"><PavementConformance /></ProGate>}
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
          <HelpFeedbackButton />
          <OfflineNotice />
          <VisitorAnalytics />
          <ToolUsageAnalytics />
        </main>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
