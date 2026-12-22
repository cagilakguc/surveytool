import { useLanguage, useTranslation } from "../i18n/language"
import { useEffect, useState } from "react"
import type { ReactNode } from "react"
import { Link, useLocation } from "react-router-dom"
import { Check, Lock, Zap } from "lucide-react"

import Navbar from "./Navbar"
import { useAuth } from "../context/AuthContext"
import { TRIAL_DAYS, billingEnabled, openBilling, proPrices } from "../lib/billing"
import type { BillingInterval } from "../lib/billing"

/**
 * Shows the tool to Pro (or trialling) accounts and an upgrade card to everyone else.
 * With `freeUntil` (an ISO date-time) the tool is open to every signed-in account until
 * that moment, with a short banner saying so; visitors are asked to create a free account.
 */
export default function ProGate({ tool, children, freeUntil }: { tool: string; children: ReactNode; freeUntil?: string }) {
  const tr = useTranslation()
  const freeEnds = freeUntil ? new Date(freeUntil) : null
  const isFreeWeek = freeEnds !== null && Date.now() < freeEnds.getTime()
  const { configured, loading, profile, refreshProfile, user } = useAuth()
  const location = useLocation()
  const justPaid = new URLSearchParams(location.search).get("upgrade") === "success"
  const [waited, setWaited] = useState(0)

  // Stripe tells the server about the payment a few seconds after checkout; re-check the plan until it arrives.
  useEffect(() => {
    if (!justPaid || !user || profile?.plan === "pro" || waited >= 10) return
    const timer = window.setTimeout(() => { void refreshProfile(); setWaited((n) => n + 1) }, 2000)
    return () => window.clearTimeout(timer)
  }, [justPaid, user, profile?.plan, waited, refreshProfile])

  if (!configured) return <>{children}</>
  if (isFreeWeek && !loading && !user) return <FreeSignup tool={tool} ends={freeEnds} returnPath={location.pathname} />
  if (isFreeWeek && user && profile?.plan !== "pro") return <><FreeBanner tool={tool} ends={freeEnds} />{children}</>
  if (!billingEnabled) return <>{children}</>
  if (loading || (user && !profile)) return <p role="status" className="relative z-10 p-12 text-cyan-200">{tr("Checking your plan…")}</p>
  if (profile?.plan === "pro") return <>{children}</>
  if (justPaid && waited < 10) return <p role="status" className="relative z-10 p-12 text-cyan-200">{tr("Activating SurveyTool Pro…")}</p>

  return <Paywall tool={tool} signedIn={Boolean(user)} returnPath={location.pathname} />
}

function FreeBanner({ tool, ends }: { tool: string; ends: Date }) {
  const tr = useTranslation()
  const language = useLanguage()
  const date = ends.toLocaleDateString(language === "tr" ? "tr-TR" : "en-NZ", { day: "numeric", month: "long", year: "numeric", timeZone: "Pacific/Auckland" })
  return (
    <div className="relative z-20 border-b border-emerald-300/30 bg-emerald-400/10 px-6 py-2.5 text-center text-sm text-emerald-100">
      <b>{tool}</b> · {tr("Free for signed-in accounts until")} {date} · {tr("No card needed.")}
    </div>
  )
}

/** Visitors during a free week: one step, create a free account (or sign in) and come straight back. */
function FreeSignup({ tool, ends, returnPath }: { tool: string; ends: Date; returnPath: string }) {
  const tr = useTranslation()
  const language = useLanguage()
  const date = ends.toLocaleDateString(language === "tr" ? "tr-TR" : "en-NZ", { day: "numeric", month: "long", year: "numeric", timeZone: "Pacific/Auckland" })
  return (
    <div className="relative z-10 min-h-screen">
      <Navbar />
      <section className="mx-auto max-w-3xl px-6 pb-20 pt-32">
        <div className="rounded-3xl border border-emerald-300/30 bg-slate-900/80 p-8 sm:p-10">
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-400/10 px-4 py-1.5 text-sm text-emerald-200"><Zap size={14} /> {tr("Free week")}</span>
          <h1 className="mt-5 text-3xl font-bold">{tool}: {tr("free for registered users until")} {date}</h1>
          <p className="mt-3 leading-7 text-slate-300">{tr("Create a free account or sign in to use it. No card needed, and nothing is charged.")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to={`/auth?mode=signup&next=${encodeURIComponent(returnPath)}`} className="rounded-full bg-emerald-400 px-6 py-3 font-semibold text-slate-950 hover:bg-emerald-300">{tr("Create free account")}</Link>
            <Link to={`/auth?next=${encodeURIComponent(returnPath)}`} className="rounded-full border border-white/15 px-6 py-3 text-slate-200 hover:bg-white/5">{tr("Sign in")}</Link>
          </div>
        </div>
      </section>
    </div>
  )
}

function Paywall({ tool, signedIn, returnPath }: { tool: string; signedIn: boolean; returnPath: string }) {
  const tr = useTranslation()
  const [busy, setBusy] = useState<BillingInterval | null>(null)
  const [message, setMessage] = useState("")

  async function subscribe(interval: BillingInterval) {
    setBusy(interval); setMessage("")
    try { await openBilling("create-checkout", { interval, returnPath }) }
    catch (error) { setMessage(error instanceof Error ? error.message : "Checkout could not be opened."); setBusy(null) }
  }

  return (
    <div className="relative z-10 min-h-screen">
      <Navbar />
      <section className="mx-auto max-w-3xl px-6 pb-20 pt-32">
        <div className="rounded-3xl border border-cyan-400/20 bg-slate-900/80 p-8 sm:p-10">
          <span className="inline-flex items-center gap-2 rounded-full bg-cyan-400/10 px-4 py-1.5 text-sm text-cyan-200"><Lock size={14} /> SurveyTool Pro</span>
          <h1 className="mt-5 text-3xl font-bold">{tool} {tr("is part of SurveyTool Pro")}</h1>
          <p className="mt-3 leading-7 text-slate-300">{tr("Try every Pro tool free for")} {TRIAL_DAYS} {tr("days. Cancel any time before the trial ends and you won't be charged.")}</p>
          <ul className="mt-5 space-y-2 text-sm text-slate-300">
            {["All survey tools, including network adjustment, as-built checks and surface compare", "Unlimited saved projects and files up to 250 MB", "CSV to DXF and Auto Resection stay free for everyone"].map((line) => <li key={line} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-cyan-300" />{line}</li>)}
          </ul>
          {signedIn ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {(Object.keys(proPrices) as BillingInterval[]).map((interval) => {
                const option = proPrices[interval]
                return <button key={interval} type="button" disabled={busy !== null} onClick={() => void subscribe(interval)} className="rounded-2xl border border-cyan-400/30 bg-cyan-400/5 p-5 text-left hover:bg-cyan-400/10 disabled:opacity-50">
                  <span className="text-2xl font-bold">{option.price}</span><span className="text-slate-400"> / {option.per}</span>
                  {option.note && <span className="ml-2 rounded-full bg-emerald-400/10 px-2 py-0.5 text-xs text-emerald-200">{option.note}</span>}
                  <span className="mt-3 flex items-center gap-2 font-semibold text-cyan-200"><Zap size={16} />{busy === interval ? tr("Opening checkout…") : `Start ${TRIAL_DAYS}-day free trial`}</span>
                </button>
              })}
            </div>
          ) : (
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={`/auth?mode=signup&next=${encodeURIComponent(returnPath)}`} className="rounded-full bg-cyan-400 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-300">{tr("Create account to start free trial")}</Link>
              <Link to={`/auth?next=${encodeURIComponent(returnPath)}`} className="rounded-full border border-white/15 px-6 py-3 text-slate-200 hover:bg-white/5">{tr("Sign in")}</Link>
            </div>
          )}
          <p className="mt-4 text-xs leading-5 text-slate-400">{tr("Your card is charged automatically when the trial ends unless you cancel first. By starting a trial you agree to the")} <Link to="/terms" className="underline hover:text-white">{tr("Terms")}</Link> {tr("and")} <Link to="/refunds" className="underline hover:text-white">{tr("Refund & Cancellation Policy")}</Link>.</p>
          {returnPath === "/tools/auto-linework" && <p className="mt-5 text-sm"><Link to="/linework-demo" className="text-cyan-300 hover:underline">{tr("See the free demo first")}</Link></p>}
          {message && <p role="alert" className="mt-5 text-sm text-amber-200">{message}</p>}
          <p className="mt-8 text-sm text-slate-400"><Link to="/tools/csv-to-dxf" className="text-cyan-300 hover:underline">{tr("CSV to DXF")}</Link> {tr("and")} <Link to="/downloads" className="text-cyan-300 hover:underline">{tr("Auto Resection")}</Link> {tr("are free without an account.")}</p>
        </div>
      </section>
    </div>
  )
}

