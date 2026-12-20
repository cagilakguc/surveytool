import { useTranslation, useLanguage } from "../i18n/language"
import { Link } from "react-router-dom"
import { useAuth } from "../context/AuthContext"

export default function Hero() {
  const tr = useTranslation()
  const language = useLanguage()
  const turkish = language === "tr"
  const { configured, loading, user } = useAuth()
  const showSignup = configured && !loading && !user
  return (
    <section className="relative z-10 mx-auto flex min-h-screen max-w-7xl flex-col items-center justify-center px-6 pt-20 text-center">
      <div className="mb-6 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-300">
        {tr("SurveyTool.io · Online tools for modern surveyors")}
      </div>

      <h1 className="max-w-5xl text-5xl font-bold tracking-tight md:text-7xl">
        {tr("Surveying tools that work straight from your browser.")}
      </h1>

      <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">
        {tr("Create DXFs, inspect LandXML files, compare surfaces, calculate volumes and generate reports without installing heavy software.")}
      </p>

      <div className="mt-10 flex flex-col flex-wrap justify-center gap-4 sm:flex-row">
        {showSignup && (
          <Link
            to={`/auth?mode=signup&lang=${language}`}
            className="rounded-full bg-cyan-400 px-8 py-3 font-semibold text-slate-900 transition hover:scale-105 hover:bg-cyan-300"
          >
            {tr("Create a free account")}
          </Link>
        )}
        <Link
          to="/tools/csv-to-dxf"
          className={showSignup
            ? "rounded-full border border-white/15 px-8 py-3 font-semibold transition hover:bg-white/10"
            : "rounded-full bg-cyan-400 px-8 py-3 font-semibold text-slate-900 transition hover:scale-105 hover:bg-cyan-300"}
        >
          {tr("Start with CSV / TXT to DXF")}
        </Link>

        <Link to="/app" className="rounded-full border border-cyan-400/50 px-8 py-3 font-semibold text-cyan-200 transition hover:bg-cyan-300/10">{tr("Get the SurveyTool App")}</Link>

        <a
          href="#tools"
          className="rounded-full border border-white/15 px-8 py-3 font-semibold transition hover:bg-white/10"
        >
          {tr("View Tools")}
        </a>
      </div>
      <Link to="/conformance-demo" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-cyan-200 underline-offset-4 hover:underline">
        {turkish ? "18 örnek noktayla LandXML kot kontrolünü dene" : "Try a LandXML level check with 18 sample points"} <span aria-hidden="true">→</span>
      </Link>
      <Link to="/linework-demo" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-cyan-200 underline-offset-4 hover:underline">
        {turkish ? "Otomatik Çizim nasıl çalışır, örnek demoyu izle" : "See how Auto Linework works in a sample demo"} <span aria-hidden="true">→</span>
      </Link>
    </section>
  )
}
