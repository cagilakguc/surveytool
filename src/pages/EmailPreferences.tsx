import { useState } from "react"
import type { FormEvent } from "react"
import { Link } from "react-router-dom"
import { useLanguage } from "../i18n/language"
import Navbar from "../components/Navbar"
import Footer from "../components/Footer"
import PageSeo from "../components/PageSeo"

function RequestForm({ anonymous }: { anonymous: boolean }) {
  const tr = useLanguage() === "tr"
  const [busy, setBusy] = useState(false)
  const [reference, setReference] = useState("")
  const [failed, setFailed] = useState(false)
  const title = anonymous ? (tr ? "Anonim şikâyet" : "Report an email anonymously") : (tr ? "Tanıtım e-postalarını durdur" : "Unsubscribe from marketing emails")
  const style = "mt-2 w-full rounded-xl border border-slate-600 bg-slate-950 p-3 text-white focus:outline-cyan-300"
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const value = String(new FormData(event.currentTarget).get("value") || "").trim()
    setBusy(true)
    setFailed(false)
    try {
      const result = await fetch("/api/feedback", {
        method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(anonymous ? { emailRequest: "complaint", message: value } : { emailRequest: "unsubscribe", email: value }),
        signal: AbortSignal.timeout(15000)
      })
      if (!result.ok) throw new Error()
      const data = await result.json()
      if (!data.received || !data.id) throw new Error()
      setReference(data.id)
    } catch { setFailed(true) }
    finally { setBusy(false) }
  }
  return <section className="rounded-2xl border border-white/15 bg-slate-900 p-6">
    <h2 className="text-xl font-semibold">{title}</h2>
    <p className="mt-3 text-sm leading-6 text-slate-300">{anonymous
      ? (tr ? "Adını, e-posta adresini veya proje bilgilerini yazma. Adresini bilmediğimiz için bu form gönderimleri durdurmaz." : "Leave out names, email addresses and project details. This form cannot unsubscribe you because it does not identify your address.")
      : (tr ? "Adresini yalnızca gönderim listesinden çıkarmak için kaydederiz. Hesap e-postaların devam eder." : "We keep your address only to stop marketing emails. You will still receive account messages.")}</p>
    {reference ? <div role="status" className="mt-6 break-words text-emerald-300">
      <p>{tr ? "Talebin kaydedildi." : "Your request has been recorded."}</p>
      <p className="mt-2 text-sm">{tr ? "Takip numarası" : "Reference"} · {reference}</p>
    </div> : <form onSubmit={submit} className="mt-6">
      <label className="block text-sm font-medium">{anonymous ? (tr ? "Ne oldu? (5–1000 karakter)" : "What happened? (5–1,000 characters)") : (tr ? "E-posta adresin" : "Email address")}
        {anonymous ? <textarea className={style} required minLength={5} maxLength={1000} rows={4} name="value" autoComplete="off"/> :
          <input className={style} type="email" required maxLength={254} name="value" autoComplete="email"/>}
      </label>
      <button disabled={busy} className="mt-4 rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 hover:bg-cyan-200 disabled:opacity-60">
        {busy ? (tr ? "Kaydediliyor…" : "Saving…") : anonymous ? (tr ? "Şikâyeti gönder" : "Submit report") : (tr ? "Abonelikten çık" : "Unsubscribe")}
      </button>
      {failed && <p role="alert" className="mt-3 text-amber-200">{tr ? "Talebini doğrulayamadık. Bilgileri kontrol edip tekrar dene." : "We could not confirm your request. Check your entry and try again."}</p>}
    </form>}
  </section>
}

export default function EmailPreferences() {
  const tr = useLanguage() === "tr"
  const title = tr ? "E-posta tercihleri ve şikâyetler" : "Email preferences and complaints"
  return <>
    <PageSeo title={title + " | SurveyTool.io"} description={title} canonicalUrl="https://www.surveytool.io/email-preferences" />
    <Navbar />
    <div className="relative z-10 mx-auto max-w-5xl px-6 py-16 text-white">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="mt-3 text-slate-300">{tr ? "Oturum açman gerekmez. Tanıtım e-postasına DUR yazarak da yanıt verebilirsin." : "No sign-in required. You can also reply STOP to any marketing email."}</p>
      <div className="my-8 grid gap-6 md:grid-cols-2"><RequestForm anonymous={false}/><RequestForm anonymous/></div>
      <p className="text-sm leading-7 text-slate-300">{tr ? "Şikâyetler için " : "For complaints, email "}
        <a className="text-cyan-300 underline" href="mailto:abuse@surveytool.io">abuse@surveytool.io</a>. {tr ? "E-posta gönderirsen adresini görürüz." : "Emailing us reveals your address."} <Link className="text-cyan-300 underline" to="/privacy">{tr ? "Gizlilik" : "Privacy policy"}</Link>
      </p>
    </div>
    <Footer />
  </>
}
