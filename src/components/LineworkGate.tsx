import { useEffect, useState } from "react"
import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import { useLanguage } from "../i18n/language"
import Navbar from "./Navbar"

type Access = { access: "loading" | "available" | "expired" | "error" | "pro" }
  | { access: "trial"; end: number; remaining: number }

export default function LineworkGate({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  if (loading) return null
  return <AccountGate key={session?.user.id ?? "guest"} token={session?.access_token}>{children}</AccountGate>
}

function AccountGate({ token, children }: { token?: string; children: ReactNode }) {
  const tr = useLanguage() === "tr"
  const [status, setStatus] = useState<Access>({ access: "loading" })
  const [attempt, setAttempt] = useState(0)
  const [starting, setStarting] = useState(false)
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    const signal = controller.signal
    async function check() {
      try {
        const response = await fetch("/api/linework-trial", {
          method: starting ? "POST" : "GET", headers: { Authorization: `Bearer ${token}` }, signal, cache: "no-store",
        })
        if (!response.ok) throw new Error()
        const result: Access = await response.json()
        if (!signal.aborted) setStatus(result)
      } catch {
        if (!signal.aborted) setStatus({ access: "error" })
      }
    }
    void check()
    return () => controller.abort()
  }, [token, starting, attempt])
  useEffect(() => {
    if (status.access !== "trial") return
    const timer = window.setTimeout(() => setAttempt(n => n + 1), status.remaining + 100)
    return () => window.clearTimeout(timer)
  }, [status])

  if (status.access === "pro") return <>{children}</>
  if (status.access === "trial") return <>
    <div className="fixed bottom-24 left-4 z-40 rounded-xl bg-slate-900 px-3 py-2 text-xs text-cyan-100 shadow-lg sm:bottom-5">
      {tr ? "Auto Linework deneme bitişi " : "Auto Linework trial ends "}
      {new Date(status.end).toLocaleString(tr ? "tr-TR" : "en-NZ", { dateStyle: "medium", timeStyle: "short" })}
    </div>
    {children}
  </>
  const action = "inline-block rounded-full bg-cyan-300 px-5 py-3 font-semibold text-slate-950"
  return <div className="relative z-10 min-h-screen">
    <Navbar />
    <main className="mx-auto max-w-xl px-6 pt-36">
      <section className="space-y-5 rounded-3xl border border-cyan-300/20 bg-slate-900 p-8 text-slate-100">
        <h1 className="text-3xl font-bold">Auto Linework</h1>
        {!token || status.access === "available" ? <>
          <p>{tr ? "Kendi ölçü dosyalarınla 7 gün ücretsiz çalış. Süre denemeyi başlattığında başlar. Kart gerekmez, otomatik ücret alınmaz." : "Use your own survey files free for 7 days. Your trial starts when you choose to begin. No card or automatic charges."}</p>
          {token ? <button className={action} onClick={() => { setStatus({ access: "loading" }); setStarting(true) }}>
            {tr ? "7 günlük denemeyi başlat" : "Start 7-day trial"}
          </button> : <Link className={action} to="/auth?next=%2Ftools%2Fauto-linework">{tr ? "Giriş yap veya hesap oluştur" : "Sign in or create an account"}</Link>}
        </> : status.access === "expired" ? <>
          <p>{tr ? "7 günlük Auto Linework denemen sona erdi. Pro ile devam edebilirsin." : "Your 7-day Auto Linework trial has ended. Continue with Pro."}</p>
          <Link className={action} to="/dashboard">{tr ? "Pro planlarını incele" : "View Pro plans"}</Link>
        </> : status.access === "error" ? <>
          <p role="alert">{tr ? "Erişim kontrol edilemedi." : "Could not check access."}</p>
          <button className={action} onClick={() => { setStarting(false); setAttempt(n => n + 1) }}>{tr ? "Tekrar dene" : "Retry"}</button>
        </> : <p role="status">{tr ? "Erişim kontrol ediliyor…" : "Checking access…"}</p>}
        <Link className="block text-cyan-200 underline" to="/linework-demo">{tr ? "Ücretsiz örnek demoyu aç" : "Open the free sample demo"}</Link>
      </section>
    </main>
  </div>
}
