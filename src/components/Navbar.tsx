import LanguageSwitch from "./LanguageSwitch"
import { useTranslation } from "../i18n/language"
import { Link } from "react-router-dom"
import { useEffect, useState } from "react"

import LogoMark from "./LogoMark"

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

export default function Navbar() {
  const tr = useTranslation()
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent) }
    const onInstalled = () => setInstallPrompt(null)
    window.addEventListener("beforeinstallprompt", onPrompt)
    window.addEventListener("appinstalled", onInstalled)
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled) }
  }, [])
  async function installApp() {
    if (!installPrompt) return
    try { await installPrompt.prompt(); await installPrompt.userChoice }
    finally { setInstallPrompt(null) }
  }

  return (
    <header className="fixed top-0 z-50 w-full border-b border-white/5 bg-[#050816]/70 backdrop-blur-xl">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-1 px-2 sm:px-6 lg:px-8">
        <Link
          to="/"
          aria-label={tr("SurveyTool home")}
          className="flex items-center gap-2"
        >
          <LogoMark />

          <div className="hidden min-[365px]:block">
            <div className="text-lg font-bold">
              SurveyTool
            </div>

            <div className="text-xs text-slate-400">
              surveytool.io
            </div>
          </div>
        </Link>

        <nav
          aria-label={tr("Primary navigation")}
          className="hidden items-center gap-3 text-xs text-slate-300 xl:flex"
        >
          <Link className="transition hover:text-white" to="/#tools">
            {tr("Tools")}
          </Link>
          <Link
            className="transition hover:text-white"
            to="/tools/csv-to-dxf"
          >
            {tr("CSV / TXT to DXF")}
          </Link>
          <Link className="transition hover:text-white" to="/tools/dxf-hatch-converter">{tr("Hatch / Line Markings")}</Link>
          <Link
            className="transition hover:text-white"
            to="/tools/landxml-viewer"
          >
            {tr("LandXML Viewer")}
          </Link>
          <Link className="transition hover:text-white" to="/tools/contours-to-terrain">{tr("3D Terrain")}</Link>
          <Link className="transition hover:text-white" to="/projects">{tr("Projects")}</Link>
          <Link className="transition hover:text-white" to="/downloads">{tr("Downloads")}</Link>
          <Link className="transition hover:text-white" to="/help">{tr("Help & Feedback")}</Link>
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <LanguageSwitch />
        {installPrompt && <button type="button" onClick={() => void installApp()} className="hidden md:inline-flex xl:hidden rounded-full border border-cyan-300/50 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-300/10">{tr("Install App")}</button>}
        <Link to="/app" className="hidden min-[480px]:inline-flex rounded-full border border-cyan-300/40 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-300/10 sm:text-sm">{tr("Get App")}</Link>
        <Link
          to="/dashboard"
          className="rounded-full bg-cyan-400 px-3 py-2 text-sm font-semibold text-slate-950 transition hover:scale-105 hover:bg-cyan-300 sm:px-4"
        >
          {tr("Dashboard")}
        </Link>
        </div>
      </div>
    </header>
  )
}
