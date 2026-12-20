import { useEffect, useMemo, useRef, useState } from "react"
import type { PavementDesignResult } from "../lib/pavementDesign"
import { formatChainage } from "../lib/alignmentStationing"
import { localView, parseView, validAgentText, views } from "../lib/conformanceIntent"
import type { ReviewView } from "../lib/conformanceIntent"
import { reviewPoints, reviewCsv } from "../lib/conformanceReview"
import { downloadReportBlob } from "../lib/surveyReports"
import "./ConformanceAgent.css"

type Props = {
  tr: boolean; ready: boolean; busy: boolean; scope: string
  lower: number; upper: number; result: PavementDesignResult | null
  warnings?: number; signInHint?: boolean; token?: string; onRun: () => void; onExport?: () => void
}
const statusTr: Record<string,string> = {
  LOW:"Düşük", HIGH:"Yüksek", PASS:"Uygun", OUTSIDE:"Yüzey dışı", INVALID:"Geçersiz",
  AMBIGUOUS:"Çakışan kotlar", NO_DESIGN_LEVEL:"Proje kotu yok",
}
const labels = {
  en: { review:"For review", all:"All", fail:"Out of tolerance", high:"High", low:"Low", unassessed:"Unassessed", outside:"Outside TIN" },
  tr: { review:"İncelenecek", all:"Tümü", fail:"Tolerans dışı", high:"Yüksek", low:"Düşük", unassessed:"Değerlendirilemedi", outside:"Yüzey dışı" }
}

export default function ConformanceAgent(props: Props) {
  const { scope, lower, upper, ready, tr, token } = props
  // A new check starts with no previous AI suggestion or active request.
  const key = JSON.stringify([scope, lower, upper, ready, tr, Boolean(token)])
  return <ReviewPanel key={key} {...props} />
}

function ReviewPanel({ tr, ready, busy, scope, lower, upper, result, warnings = 0, signInHint, token, onRun, onExport }: Props) {
  const t = (en: string, turkish: string) => tr ? turkish : en
  const label = labels[tr ? "tr" : "en"]
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState(false)
  const [hint, setHint] = useState("")
  const [view, setView] = useState<ReviewView>("review")
  const [proposal, setProposal] = useState<ReviewView | null>(null)
  const controller = useRef<AbortController | null>(null)
  const summary = useMemo(()=>result ? reviewPoints(result, view) : null, [result, view])
  const allowed = !busy && !pending && ready && Number.isFinite(lower) && Number.isFinite(upper) && lower <= upper
  const starter = t("Check levels","Kotları kontrol et")
  const example = t("Show low points","Düşük noktaları göster")
  const clarify = t("Try “Check levels” or “Show low points”. Set numerical limits in the form.", "“Kotları kontrol et” veya “Düşük noktaları göster” yaz. Sayısal sınırları formdan gir.")
  useEffect(() => () => { controller.current?.abort(); controller.current = null }, [])
  function run(next: ReviewView) {
    if (!allowed) return
    setView(next); setProposal(null); setDraft(""); setHint("")
    if (!result) onRun()
  }
  function local() {
    if (!allowed) return
    const goal = localView(draft || starter, lower, upper)
    if (goal) run(goal)
    else { setProposal(null); setHint(/\d/.test(draft) ? t("Check the limits in the form. Enter a matching ± value in mm, or choose a filter.","Formdaki sınırları doğrula. Aynı ± değeri mm olarak gir veya bir filtre seç.") : clarify) }
  }
  async function ask() {
    if (!allowed || !token || controller.current) return
    if (!validAgentText(draft)) { setHint(t("Use words only. Keep numbers and project details out of the AI request.","Yalnızca kelime kullan. AI isteğine sayı veya proje bilgisi ekleme.")); return }
    const request = new AbortController()
    controller.current = request
    const timer = setTimeout(()=>request.abort(),21000)
    setPending(true); setHint(""); setProposal(null)
    try {
      const response = await fetch("/api/survey-assistant", {
        method:"POST", signal:request.signal, headers:{"Content-Type":"application/json", Authorization:"Bearer "+token},
        body:JSON.stringify({mode:"review-fsl", text:draft.trim()})
      })
      if (!response.ok) throw new Error("Planner unavailable")
      const next = parseView(await response.json())
      if (request !== controller.current) return
      if (!next) setHint(clarify)
      else setProposal(next)
    } catch {
      if (request === controller.current) setHint(t("AI unavailable. Use a local command.", "AI kullanılamıyor. Yerel komut kullan."))
    } finally {
      clearTimeout(timer)
      if (request === controller.current) { controller.current=null; setPending(false) }
    }
  }
  function save() {
    if (!summary?.rows.length) return
    downloadReportBlob(reviewCsv(summary.rows),"text/csv;charset=utf-8","surveytool-"+view+".csv")
    onExport?.()
  }

  return <section className="sc-review" aria-label="Conformance Engineer">
    <div className="sc-head"><strong>Conformance Engineer</strong><span>Beta</span></div>
    <p className="sc-meta">{scope} · {lower} / {upper>0 ? "+" : ""}{upper} mm</p>
    <form className="sc-form" onSubmit={e=>{e.preventDefault();local()}}>
      <input aria-label={t("Command","Komut")} maxLength={190} value={draft} placeholder={result ? t("Choose a filter", "Filtre seç") : starter} title={example}
        disabled={pending || busy} onChange={e=>{setDraft(e.target.value); setHint(""); setProposal(null)}}/>
      <button className="sc-go" type="submit" disabled={!allowed}>{busy ? t("Checking…","Kontrol…") : result ? t("Filter","Filtrele") : t("Run check","Kontrol et")}</button>
    </form>
    {!ready && <p className="sc-note">{t("Select the inputs and confirm matching grids, units and datums first.","Önce verileri seçip koordinat sistemi, birim ve kot datumunun ortak olduğunu doğrula.")}</p>}
    {lower > upper && <p role="alert">{t("Check the tolerance order.","Tolerans sırasını kontrol et.")}</p>}
    {warnings > 0 && <p className="sc-note" role="alert">{t("Check file and surface notes before using these results.","Sonuçları kullanmadan önce dosya ve yüzey uyarılarını kontrol et.")} ({warnings})</p>}
    {signInHint && <p className="sc-foot">{t("Local commands work here. Sign in to ask AI for a filter suggestion.", "Yerel komutları kullanabilirsin. AI filtre önerisi için giriş yap.")}</p>}
    {token && <details><summary>{t("Ask AI to interpret a request","Komutu yapay zekâ ile yorumla")}</summary>
      <p>{t("Only the text above is sent to the AI service. Omit file names, coordinates and private information. Check the proposed filter before running.","Yalnızca yukarıdaki metin AI servisine gönderilir. Dosya adı, koordinat ve özel bilgi yazma. Önerilen filtreyi çalıştırmadan önce kontrol et.")}</p>
      <button type="button" disabled={!allowed || !draft.trim()} onClick={ask}>{pending ? "…" : t("Send text to AI", "Metni AI’a gönder")}</button>
      {proposal && <button type="button" className="sc-go" disabled={!allowed} onClick={()=>run(proposal)}>{t("Apply","Uygula")} · {label[proposal]}</button>}
    </details>}
    {hint && <p className="sc-note" role="alert">{hint}</p>}
    {summary && result && <>
      <div className="sc-metrics" aria-live="polite">
        {([[summary.pass,t("Pass","Uygun"),"PASS"], [summary.high,t("High","Yüksek"),"HIGH"], [summary.low,t("Low","Düşük"),"LOW"], [summary.unassessed,t("Unassessed","Belirsiz"),"OTHER"]] as const).map(([n,name,status])=>
          <div key={status} data-status={status}><strong>{n}</strong><span>{name}</span></div>)}
      </div>
      <p className="sc-verdict">{tr ? `${result.rows.length} noktadan ${summary.high+summary.low} tanesi tolerans dışında. ${summary.unassessed} nokta değerlendirilemedi.` : `${summary.high+summary.low} of ${result.rows.length} points are out of tolerance. ${summary.unassessed} unassessed.`}</p>
      {(view === "review" || view === "all" || view === "fail") && <div className="sc-exceptions">
        {[summary.lowest, summary.highest].map(row => {
          if (!row || row.differenceMm === null) return null
          const below = row.status === "LOW"
          const beyond = below ? lower - row.differenceMm : row.differenceMm - upper
          const mm = beyond < .01 ? "<0.01" : String(Number(beyond.toFixed(2)))
          return <p key={row.status} data-status={row.status}><strong>{row.id}</strong> · {mm} mm {below ? t("below lower limit","alt sınırın altında") : t("above upper limit","üst sınırın üstünde")}</p>
        })}
      </div>}
      {summary.outside > 0 && <p className="sc-note">{tr ? `${summary.outside} nokta TIN dışında. Yüzey kapsamını kontrol et.` : `${summary.outside} outside the TIN. Check design coverage.`}</p>}
      {!!result.rejectedFaces && <p className="sc-note" role="alert">{t("Invalid TIN faces ignored","Atlanan geçersiz üçgenler")} · {result.rejectedFaces}</p>}
      <div className="sc-views" aria-label={t("Filters","Filtreler")}>{views.map(v=><button key={v} type="button" disabled={!allowed} aria-pressed={view===v} onClick={()=>run(v)}>{label[v]}</button>)}</div>
      <div className="sc-title"><strong>{label[view]} · {summary.rows.length}</strong>
        <button type="button" disabled={!allowed || !summary.rows.length} onClick={save}>{t("Export list","Listeyi indir")} ↓ CSV</button>
      </div>
      {summary.rows.length>0 && <div className="sc-scroll"><table>
        <thead><tr><th>{t("Point","Nokta")}</th><th>CH</th><th>{t("Offset","Ofset")} (m)</th><th>Δ mm</th><th>{t("Status","Durum")}</th></tr></thead>
        <tbody>{summary.rows.slice(0,100).map((row,i)=><tr key={i}>
          <td>{row.id}</td><td>{row.chainage==null ? "—":formatChainage(row.chainage)}</td>
          <td>{row.offset==null?"—":row.offset.toFixed(3)}</td>
          <td>{row.differenceMm==null?"—":(row.differenceMm>0?"+":"")+Number(row.differenceMm.toFixed(3))}</td>
          <td data-status={row.status}>{tr ? statusTr[row.status] ?? row.status : row.status.replaceAll("_"," ")}</td>
        </tr>)}</tbody>
      </table></div>}
      {summary.rows.length>100 && <p>{t("First 100 shown. CSV contains the full selection.","İlk 100 satır gösteriliyor. CSV tüm seçimi içerir.")}</p>}
      <p className="sc-foot">{t("Δ = as-built − FSL. Offset is positive left. Review before field use.","Δ = ölçülen kot − FSL. Pozitif ofset solda. Sahada kullanmadan önce doğrula.")}</p>
    </>}
  </section>
}
