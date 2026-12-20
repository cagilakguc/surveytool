import LanguageSwitch from "./LanguageSwitch"
import { useTranslation } from "../i18n/language"
import { MessageCircle } from "lucide-react"
import { lazy, Suspense } from "react"
import { Link, useLocation } from "react-router-dom"

const SurveyAssistant = lazy(() => import("./SurveyAssistant"))
const assistantEnabled = import.meta.env.VITE_SURVEY_ASSISTANT_ENABLED === "true"

export default function HelpFeedbackButton() {
  const tr = useTranslation()
  const { pathname } = useLocation()
  const demo = pathname.startsWith("/conformance-demo") || pathname === "/linework-demo"
  const showHelpLink = pathname !== "/help"
  if (!showHelpLink && !assistantEnabled) return null
  return (
    <div className={`fixed bottom-5 right-5 z-50 flex-col-reverse items-end gap-2 sm:flex-row sm:items-center ${demo ? "hidden sm:flex" : "flex"}`}>
      {!demo && !["/", "/help", "/downloads", "/app", "/terms", "/privacy", "/refunds", "/tools/levelling", "/tools/observation-plan", "/tools/network-adjustment"].includes(pathname) && <LanguageSwitch />}
      {showHelpLink && (
        <Link to="/help" aria-label={tr("Help and feedback")} className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-slate-900 px-4 py-3 text-sm font-semibold text-cyan-200 shadow-xl shadow-black/30 transition hover:border-cyan-300 hover:bg-slate-800">
          <MessageCircle aria-hidden="true" size={19} />
          <span className="hidden sm:inline">{tr("Help & Feedback")}</span>
        </Link>
      )}
      {assistantEnabled && <Suspense fallback={null}><SurveyAssistant /></Suspense>}
    </div>
  )
}
