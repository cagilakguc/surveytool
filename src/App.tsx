import LineworkGate from "./components/LineworkGate"
import { useTranslation } from "./i18n/language"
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
import { signupPaths } from "./lib/accountLinks"
import EmailPreferences from "./pages/EmailPreferences"
import Help from "./pages/Help"
import HelpFeedbackButton from "./components/HelpFeedbackButton"
import { AuthProvider } from "./context/AuthContext"
import { OfflineNotice } from "./components/OfflineStatus"
import VisitorAnalytics from "./components/VisitorAnalytics"
import ToolUsageAnalytics from "./components/ToolUsageAnalytics"
import ProGate from "./components/ProGate"

const LineworkDemo = lazy(() => import("./pages/LineworkDemo"))
const ConformanceDemo = lazy(() => import("./pages/ConformanceDemo"))
const AsBuiltCheck = lazy(() => import("./pages/AsBuiltCheck"))
const LocalProjects = lazy(() => import("./pages/LocalProjects"))
const GisExporter = lazy(() => import("./pages/GisExporter"))
const ContourTerrain = lazy(() => import("./pages/ContourTerrain"))
const JobXmlToDxf = lazy(() => import("./pages/JobXmlToDxf"))
const DbxToDxf = lazy(() => import("./pages/DbxToDxf"))
const NetworkAdjustment = lazy(() => import("./pages/NetworkAdjustment"))
/** Network Adjustment is open to every signed-in account for one week after the robust-model update (to the end of 29 Dec 2026, NZ time). */
const NETWORK_ADJUSTMENT_FREE_UNTIL = "2026-12-29T23:59:59+13:00"
const Levelling = lazy(() => import("./pages/Levelling"))
const ObservationPlan = lazy(() => import("./pages/ObservationPlan"))
const InstallApp = lazy(() => import("./pages/InstallApp"))
const DxfHatchConverter = lazy(() => import("./pages/DxfHatchConverter"))
const AutoLinework = lazy(() => import("./pages/AutoLinework"))
const Downloads = lazy(() => import("./pages/Downloads"))
const Legal = lazy(() => import("./pages/Legal"))

function App() {
  const tr = useTranslation()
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
            <Route path="/tools/observation-plan" element={<ProGate tool={tr("Observation Plan")}><Suspense fallback={<p role="status" className="relative z-10 px-6 py-24 text-center text-slate-400">{tr("Loading observation plan…")}</p>}><ObservationPlan /></Suspense></ProGate>} />
            <Route path="/tools/jxl-to-dxf" element={<ProGate tool={tr("JobXML to DXF")}><Suspense fallback={<p role="status" className="p-12 text-cyan-200">{tr("Loading JobXML converter…")}</p>}><JobXmlToDxf /></Suspense></ProGate>} />
            <Route path="/tools/auto-linework" element={<LineworkGate><Suspense fallback={<p role="status" className="p-12 text-cyan-200">{tr("Loading auto linework…")}</p>}><AutoLinework /></Suspense></LineworkGate>} />
            <Route path="/tools/dbx-to-dxf" element={<ProGate tool={tr("Leica DBX to DXF")}><Suspense fallback={<p role="status" className="p-12 text-cyan-200">{tr("Loading Leica DBX converter…")}</p>}><DbxToDxf /></Suspense></ProGate>} />
            <Route path="/tools/contours-to-terrain" element={<ProGate tool={tr("Contours to Terrain")}><Suspense fallback={<p role="status" className="p-12 text-cyan-200">{tr("Loading terrain builder…")}</p>}><ContourTerrain /></Suspense></ProGate>} />
            <Route path="/tools/as-built-check" element={<ProGate tool={tr("As-Built Check")}><Suspense fallback={<p className="p-12">{tr("Loading design check…")}</p>}><AsBuiltCheck /></Suspense></ProGate>} />
            <Route path="/projects" element={<Suspense fallback={<p className="p-12">{tr("Loading projects…")}</p>}><LocalProjects /></Suspense>} />
            <Route path="/linework-demo" element={<Suspense fallback={<p role="status" className="p-12">SurveyTool…</p>}><LineworkDemo /></Suspense>} />
            {["/conformance-demo", "/conformance-demo/viewer", "/conformance-demo/linkedin-en", "/conformance-demo/linkedin-tr"].map(path =>
              <Route key={path} path={path} element={<Suspense fallback={<p role="status" className="p-12">SurveyTool…</p>}><ConformanceDemo /></Suspense>} />
            )}
            <Route path="/email-preferences" element={<EmailPreferences />} />
            <Route path="/help" element={<Help />} />
            <Route path="/terms" element={<Suspense fallback={null}><Legal doc="terms" /></Suspense>} />
            <Route path="/privacy" element={<Suspense fallback={null}><Legal doc="privacy" /></Suspense>} />
            <Route path="/refunds" element={<Suspense fallback={null}><Legal doc="refunds" /></Suspense>} />
            <Route path="/downloads" element={<Suspense fallback={<p role="status" className="p-12 text-cyan-200">{tr("Loading downloads…")}</p>}><Downloads /></Suspense>} />
            <Route path="/app" element={<Suspense fallback={<p role="status" className="p-12 text-cyan-200">{tr("Loading app install guide…")}</p>}><InstallApp /></Suspense>} />
            <Route path="/" element={<Home />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/auth" element={<Auth />} />
            {signupPaths.map(path => <Route key={path} path={path} element={<Auth />} />)}
            <Route path="/tools/network-adjustment" element={<ProGate tool={tr("Network Adjustment")} freeUntil={NETWORK_ADJUSTMENT_FREE_UNTIL}><Suspense fallback={<p role="status" className="relative z-10 px-6 py-24 text-center text-slate-400">{tr("Loading network adjustment…")}</p>}><NetworkAdjustment /></Suspense></ProGate>} />
            <Route path="/tools/levelling" element={<ProGate tool={tr("Levelling")}><Suspense fallback={<p role="status" className="relative z-10 px-6 py-24 text-center text-slate-400">{tr("Loading levelling…")}</p>}><Levelling /></Suspense></ProGate>} />
            <Route path="/tools/csv-to-dxf" element={<CsvToDxf />} />
            <Route path="/tools/dxf-hatch-converter" element={<ProGate tool={tr("DXF Hatch Converter")}><Suspense fallback={<p role="status" className="p-12 text-cyan-200">{tr("Loading hatch converter…")}</p>}><DxfHatchConverter /></Suspense></ProGate>} />
            <Route
              path="/tools/coordinate-converter"
              element={<ProGate tool={tr("Coordinate Converter")}><CoordinateConverter /></ProGate>}
            />
            <Route
              path="/tools/gis-export"
              element={<ProGate tool={tr("GIS Export")}><Suspense fallback={<p role="status" className="relative z-10 px-6 py-24 text-center text-slate-400">{tr("Loading GIS export…")}</p>}><GisExporter /></Suspense></ProGate>}
            />
            <Route
              path="/tools/landxml-viewer"
              element={<ProGate tool={tr("LandXML Viewer")}><LandXmlViewer /></ProGate>}
            />
            <Route
              path="/tools/surface-compare"
              element={<ProGate tool={tr("Surface Compare")}><SurfaceCompare /></ProGate>}
            />
            <Route
              path="/tools/cross-section"
              element={<ProGate tool={tr("Cross Sections")}><CrossSectionTool /></ProGate>}
            />
            <Route
              path="/tools/pavement-conformance"
              element={<ProGate tool={tr("Pavement Conformance")}><PavementConformance /></ProGate>}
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

