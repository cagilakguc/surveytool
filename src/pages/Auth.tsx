import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom"
import { ArrowLeft, LockKeyhole, Mail, UserPlus } from "lucide-react"

import PageSeo from "../components/PageSeo"
import { useAuth } from "../context/AuthContext"
import { useLanguage, useTranslation } from "../i18n/language"
import { supabase } from "../lib/supabase"
import { accountLink, emailRedirectTo, isSignup, returnPath } from "../lib/accountLinks"
import type { AccountMode } from "../lib/accountLinks"

const unavailable = "Account services are temporarily unavailable. Please try again later."
const deliveryBlocked = "We can't send a confirmation email to this address right now. If the address is correct, contact support."
const emailLimit = "The email sending limit has been reached. Please try again later."
const linkStyle = "mt-3 block rounded-lg py-2 text-center text-sm font-semibold text-cyan-200 underline underline-offset-4 hover:text-white"

export default function Auth() {
  const tr = useTranslation()
  const language = useLanguage()
  const { user, configured } = useAuth()
  const [params] = useSearchParams()
  const { pathname } = useLocation()
  const signup = isSignup(pathname, params)
  const resend = !signup && params.get("mode") === "resend"
  const mode = signup ? "signup" : resend ? "resend" : "signin"
  const expired = resend && params.get("reason") === "expired"
  const requested = params.get("next")
  if (user) return <Navigate to={returnPath(requested)} replace />

  return <div className="relative z-10 min-h-screen px-6 py-16">
    <PageSeo
      title={resend ? tr("Confirm your email | SurveyTool.io") : signup ? tr("Create a free account | SurveyTool.io") : tr("Sign in | SurveyTool.io")}
      description={tr("Sign in to save SurveyTool projects, files and analysis results.")}
      canonicalUrl={signup ? "https://www.surveytool.io/auth?mode=signup" : "https://www.surveytool.io/auth"}
    />
    <div className="mx-auto max-w-md">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 hover:text-cyan-300">
        <ArrowLeft size={18} /> {tr("Back to home")}
      </Link>
      <div className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6 shadow-2xl shadow-cyan-950/20 sm:p-7">
        <div className="w-fit rounded-2xl bg-cyan-400/10 p-3 text-cyan-300">{resend ? <Mail /> : signup ? <UserPlus /> : <LockKeyhole />}</div>
        <h1 className="mt-5 text-3xl font-bold">
          {expired ? tr("This link is invalid or has expired") : resend ? tr("Confirm your email") : signup ? tr("Create your account") : tr("Welcome back")}
        </h1>
        <p className="mt-2 text-slate-300">
          {resend ? tr("Already confirmed? Sign in below. Otherwise, enter the email you used to sign up.") :
            signup ? tr("Free account. No payment card required.") : tr("Save projects, files and previous survey results.")}
        </p>
        {!configured && <p role="status" className="mt-5 rounded-xl border border-amber-300/20 bg-amber-300/5 p-4 text-sm text-amber-200">
          {tr(unavailable)}
        </p>}
        <AccountForm key={mode} mode={mode} configured={configured} />
        <Link to={accountLink(mode === "signin" ? "signup" : "signin", language, requested)} className={linkStyle}>
          {resend ? tr("Sign in") : signup ? tr("Already have an account? Sign in") : tr("New to SurveyTool? Create an account")}
        </Link>
        {!resend && <Link to={accountLink("resend", language, requested)} className={linkStyle}>
          {tr("Need a new confirmation link?")}
        </Link>}
      </div>
    </div>
  </div>
}

function AccountForm({ mode, configured }: { mode: AccountMode; configured: boolean }) {
  const tr = useTranslation()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const signup = mode === "signup"
  const resend = mode === "resend"

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown(value => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase || busy || cooldown > 0) return
    setBusy(true)
    setMessage("")
    try {
      const address = email.trim()
      const options = { emailRedirectTo }
      const result = resend
        ? await supabase.auth.resend({ type: "signup", email: address, options })
        : signup
          ? await supabase.auth.signUp({ email: address, password, options })
          : await supabase.auth.signInWithPassword({ email: address, password })
      const error = result.error
      if (error) {
        setSent(false)
        if (error.code === "email_address_not_authorized" || /email address not authorized/i.test(error.message)) {
          setMessage(deliveryBlocked)
        } else if (error.code === "over_email_send_rate_limit" || /email rate limit exceeded/i.test(error.message)) {
          setMessage(emailLimit)
          setCooldown(60)
        } else if (error.status === 429) {
          setMessage("Too many attempts. Please wait before trying again.")
          setCooldown(60)
        } else if (error.code === "email_not_confirmed" || error.message === "Email not confirmed") {
          setMessage("Confirm your email first. You can request a new link below.")
        } else {
          setMessage(resend ? unavailable : error.message)
        }
      } else if (resend || (signup && "session" in result.data && !result.data.session)) {
        setSent(true)
        setPassword("")
        if (resend) setCooldown(60)
      }
    } catch {
      setSent(false)
      setMessage(unavailable)
    } finally {
      setBusy(false)
    }
  }

  const notice = <div role="status" className="mt-6 rounded-xl border border-cyan-400/30 bg-cyan-400/5 p-4 text-sm leading-6 text-cyan-100">
    <p>{tr("Already confirmed? Sign in below. You don't need a new email.")}</p>
    <p className="mt-2">{tr("If your account still needs confirmation, check your inbox for a new link.")}</p>
    <p>{tr("Use only the latest email. Check your spam folder too.")}</p>
    {signup && <button type="button" className="mt-3 cursor-pointer underline" onClick={() => setSent(false)}>{tr("Change email address")}</button>}
  </div>
  if (signup && sent) return notice

  return <form className="mt-6 space-y-5" onSubmit={event => void submit(event)}>
    <label className="block text-sm font-medium text-slate-300">
      {tr("Email")}
      <span className="relative mt-2 block">
        <Mail size={18} aria-hidden="true" className="absolute top-3.5 left-4 text-slate-500" />
        <input required autoComplete="email" name="email" type="email" value={email} disabled={busy}
          onChange={event => { setEmail(event.target.value); setSent(false); setMessage("") }}
          className="w-full rounded-xl border border-white/10 bg-slate-900 py-3 pr-4 pl-11 text-base outline-none focus:border-cyan-400" />
      </span>
    </label>
    {!resend && <label className="block text-sm font-medium text-slate-300">
      {tr("Password")}
      <input required minLength={signup ? 8 : undefined} autoComplete={signup ? "new-password" : "current-password"} name="password"
        type="password" value={password} aria-describedby={signup ? "password-help" : undefined}
        onChange={event => setPassword(event.target.value)}
        className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-base outline-none focus:border-cyan-400" />
    </label>}
    {signup && <p className="-mt-3 text-xs text-slate-400" id="password-help">{tr("Use at least 8 characters.")}</p>}
    {message && <p role="alert" className="text-sm text-amber-200">{tr(message)}
      {(message === deliveryBlocked || message === emailLimit) && <Link to="/help" className="mt-2 block font-semibold underline">{tr("Help & Feedback")}</Link>}
    </p>}
    {sent && notice}
    {signup && <p className="text-xs leading-5 text-slate-400">
      {tr("By creating an account you agree to the")} <Link to="/terms" className="underline hover:text-white">{tr("Terms")}</Link> {tr("and")} <Link to="/privacy" className="underline hover:text-white">{tr("Privacy Policy")}</Link>.
    </p>}
    <button type="submit" disabled={busy || !configured || cooldown > 0}
      className="w-full cursor-pointer rounded-full bg-cyan-400 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50">
      {busy ? tr("Please wait…") : cooldown > 0 ? tr("Try again in") + " " + cooldown + " " + tr("seconds") :
        resend ? tr("Send a new confirmation link") : signup ? tr("Create account") : tr("Sign in")}
    </button>
  </form>
}
