import { useEffect, useMemo, useState } from "react"
import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { ArrowRight, Download, Pause, Play, Shuffle } from "lucide-react"
import Navbar from "../components/Navbar"
import PageSeo from "../components/PageSeo"
import { useLanguage } from "../i18n/language"
import { featureVertices } from "../lib/autoLinework"
import type { LineFeature } from "../lib/autoLinework"
import { demoJoins, demoShots, drawDemo, shuffleShots } from "../lib/lineworkDemo"
import { createPointDxf } from "../lib/pointDxf"
import { downloadReportBlob } from "../lib/surveyReports"
import { trackToolAction } from "../lib/toolUsage"

// This public page only ever draws its own invented street.
const surveyed = demoShots(), joins = demoJoins(surveyed)
// Seconds each step stays on screen while the demo plays.
const seconds = [6, 6, 6, 7]
const look: Record<string, { colour: string; cad: number; en: string; tr: string; at: [number, number] }> = {
  DUCT: { colour: "#e879f9", cad: 6, en: "Ducts", tr: "Kanallar", at: [2, 16.4] },
  FP: { colour: "#e2e8f0", cad: 7, en: "Footpath", tr: "Yaya yolu", at: [4, 11.4] },
  TP: { colour: "#facc15", cad: 2, en: "Tactile paving", tr: "Hissedilebilir yüzey", at: [17.5, 11.5] },
  KL: { colour: "#fb7185", cad: 1, en: "Kerb lip", tr: "Bordür", at: [2, 6.7] },
  CG: { colour: "#60a5fa", cad: 5, en: "Cesspit grate", tr: "Izgara", at: [21.6, 6.4] },
  ML: { colour: "#60a5fa", cad: 5, en: "Manhole lid", tr: "Rögar kapağı", at: [10.8, 4.5] },
}
const baseOf = (code: string) => code.replace(/\d+$/, "")
const x = (easting: number) => easting - 1000, y = (northing: number) => 5018 - northing
const action = "inline-flex min-h-11 items-center text-left gap-1.5 text-sm font-medium text-cyan-200 underline-offset-4 hover:underline"

function Street({ step, features, tr }: { step: number; features: LineFeature[]; tr: boolean }) {
  const drawn = step >= 2
  return <svg viewBox="0 0 34 17.4" role="img" className="block w-full"
    aria-label={drawn ? (tr ? "Kodlu noktalardan çizilmiş örnek sokak" : "Sample street drawn from its coded shots") : (tr ? "Örnek sokağın çizilmemiş kodlu noktaları" : "Coded shots of a sample street, not joined yet")}>
    <style>{"@keyframes draw-line{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}@keyframes take-shot{from{opacity:0}to{opacity:1}}.draw-line{stroke-dasharray:1;animation:draw-line .9s ease-out both}.take-shot{animation:take-shot .15s both}@media(prefers-reduced-motion:reduce){.draw-line,.take-shot{animation:none}}"}</style>
    {drawn && features.map((feature, i) => {
      const line = { pathLength: 1, className: step === 2 ? "draw-line" : undefined, fill: "none", stroke: look[feature.base].colour, strokeWidth: .13, strokeLinejoin: "round" as const, style: { animationDelay: `${i * 250}ms` } }
      if (feature.kind === "circle") return <circle key={i} {...line} cx={x(feature.centre.easting)} cy={y(feature.centre.northing)} r={feature.radius} />
      const path = featureVertices(feature, surveyed).map((v, k) => `${k ? "L" : "M"}${x(v.easting)} ${y(v.northing)}`).join("")
      return <path key={i} {...line} d={path + (feature.kind === "rectangle" || feature.closed ? "Z" : "")} />
    })}
    {step === 3 && joins.map(([a, b], i) => <g key={i}>
      <line x1={x(a.easting)} y1={y(a.northing)} x2={x(b.easting)} y2={y(b.northing)} stroke="#fcd34d" strokeWidth=".45" strokeOpacity=".75" strokeLinecap="round" />
      <text x={(x(a.easting) + x(b.easting)) / 2 + (Math.abs(a.easting - b.easting) < 1 ? -.9 : 0)} y={(y(a.northing) + y(b.northing)) / 2 + (Math.abs(a.easting - b.easting) < 1 ? .3 : 1.3)} textAnchor="middle" className="text-[1.25px] sm:text-[.95px]" fontWeight="700" fill="#fcd34d">{i + 1}</text>
    </g>)}
    {surveyed.map((p, i) => <circle key={p.id} className={step === 0 ? "take-shot" : undefined} style={{ animationDelay: `${i * 65}ms` }} cx={x(p.easting)} cy={y(p.northing)} r={drawn ? .11 : .17} fill={look[baseOf(p.code)].colour}><title>{p.id} · {p.code}</title></circle>)}
    {step > 0 && Object.entries(look).map(([code, item]) => <text key={code} x={item.at[0]} y={18 - item.at[1] - 1.5 * Math.sin(item.at[0] / 13)} className="text-[1.25px] sm:text-[.78px]" fontWeight="600" fill={item.colour}>{drawn ? (tr ? item.tr : item.en) : code}</text>)}
  </svg>
}

export default function LineworkDemo() {
  const tr = useLanguage() === "tr"
  const t = (en: string, turkish: string) => tr ? turkish : en
  const [step, setStep] = useState(0), [shuffles, setShuffles] = useState(0)
  const [playing, setPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => { setStep(step + 1); if (step === 3) setPlaying(false) }, seconds[step] * 1000)
    return () => window.clearTimeout(timer)
  }, [playing, step])
  // Shuffled shots go through the same engine. Its answer is mapped back to the surveyed list only to show it.
  const features = useMemo(() => {
    const shots = shuffles ? shuffleShots(surveyed, shuffles + 1) : surveyed, at = new Map(surveyed.map((p, i) => [p.id, i]))
    return drawDemo(shots).map((feature) => ({ ...feature, points: feature.points.map((i) => at.get(shots[i].id)!) }))
  }, [shuffles])
  function go(next: number) { setPlaying(false); setStep(next) }
  function play() {
    if (playing) { setPlaying(false); return }
    if (step === 4) { setStep(0); setShuffles(0) }
    setPlaying(true); trackToolAction("auto_linework", "demo_open", { source: "demo" })
  }
  function exportDxf() {
    const linework = features.map((f) => f.kind === "circle" ? { kind: "circle" as const, layer: f.base, centre: f.centre, radius: f.radius } : { kind: "polyline" as const, layer: f.base, vertices: featureVertices(f, surveyed), closed: f.kind === "rectangle" || f.closed })
    const rows = surveyed.map((p, i) => ({ rowNumber: i + 1, pointId: p.id, easting: p.easting, northing: p.northing, elevation: p.elevation, code: p.code, valid: true, layer: baseOf(p.code) }))
    downloadReportBlob(createPointDxf(rows, { includePoint: true, includePointId: true, includeElevation: false, includeCode: false, layerByCode: true, textHeight: .25 }, { linework, layerColours: Object.fromEntries(Object.entries(look).map(([code, item]) => [code, item.cad])) }), "application/dxf", "sample-street-linework.dxf")
    trackToolAction("auto_linework", "export_prepared", { source: "demo", format: "dxf" })
  }
  const draws: Record<string, string> = { KL: t("line", "çizgi"), FP: t("outline", "kapalı alan"), TP: t("outline", "kapalı alan"), DUCT: t("line", "çizgi"), ML: t("circle", "daire"), CG: t("rectangle", "dikdörtgen") }
  const row = "flex justify-between gap-3 border-b border-white/5 py-1"
  const sample = [0, 11, 22, 37, 41, 47].map((i) => surveyed[i])
  const steps: { name: string; title: string; text: string; panel: ReactNode }[] = [
    { name: t("Survey", "Ölç"), title: t("Code your shots in the field", "Arazide noktaları kodla"),
      text: t("Survey as usual and give every shot a code. A number keeps strings apart: KL is one kerb, KL1 is the other.", "Her zamanki gibi ölç ve her noktaya kod ver. Numara çizgileri ayırır: KL bir bordür, KL1 diğeridir."),
      panel: <div>{sample.map((p) => <p key={p.id} className={row}><span className="text-slate-400">{p.id}</span><b style={{ color: look[baseOf(p.code)].colour }}>{p.code}</b></p>)}</div> },
    { name: t("Open", "Aç"), title: t("Open the point file", "Nokta dosyasını aç"),
      text: t("Open a CSV, TXT, Trimble JXL or 12da file. Your code list tells the tool what each code should draw.", "CSV, TXT, Trimble JXL veya 12da dosyasını aç. Kod listen, her kodun ne çizeceğini söyler."),
      panel: <div>{Object.keys(draws).map((code) => <p key={code} className={row}><b style={{ color: look[code].colour }}>{code}</b><span>{draws[code]}</span></p>)}</div> },
    { name: t("Draw", "Çiz"), title: t("The lines draw themselves", "Çizgiler kendiliğinden çizilir"),
      text: t("Shots with the same code are joined. Three shots on a lid make a circle. Pickup order does not matter, so shuffle it and see.", "Aynı koddaki noktalar birleşir. Kapaktaki üç nokta daire olur. Ölçüm sırası önemli değil, karıştır ve gör."),
      panel: <div><button type="button" onClick={() => { setPlaying(false); setShuffles(shuffles + 1) }} className={action}><Shuffle size={16} />{t("Shuffle the order and redraw", "Sırayı karıştır, yeniden çiz")}</button>
        <p role="status" className="mt-1 text-slate-300">{shuffles ? t(`Shuffled ${shuffles}×. Same ${features.length} features.`, `${shuffles} kez karıştırıldı. Aynı ${features.length} detay.`) : t(`${surveyed.length} shots, ${features.length} features.`, `${surveyed.length} nokta, ${features.length} detay.`)}</p></div> },
    { name: t("Check", "Kontrol"), title: t("Check the joins", "Birleşimleri kontrol et"),
      text: t("When the tool joins two different strings, it lists the join for you to check. Break or join any line with a tap.", "Araç iki farklı çizgiyi birleştirdiğinde bunu kontrol etmen için listeler. Bir dokunuşla çizgi ayır veya birleştir."),
      panel: <ol>{joins.map(([a, b], i) => <li key={i} className={row}><b className="text-amber-300">{i + 1}</b><span>{a.code} → {b.code}</span></li>)}</ol> },
    { name: t("Download", "İndir"), title: t("Download the DXF", "DXF'i indir"),
      text: t("Open it in your CAD. Each feature is on its own layer, in 3D, with your point numbers.", "CAD programında aç. Her detay kendi katmanında, 3B ve nokta numaralarıyla."),
      panel: <button type="button" onClick={exportDxf} className={action}><Download size={16} />{t("Download sample DXF", "Örnek DXF'i indir")}</button> },
  ]
  const now = steps[step]
  return <>
    <PageSeo title={t("Auto linework demo: survey codes to CAD lines | SurveyTool.io", "Otomatik çizim demosu: arazi kodundan CAD çizgisine | SurveyTool.io")}
      description={t("Watch coded survey shots become kerb lines, footpaths, ducts and manhole circles, then download the sample DXF. No sign-in or upload.", "Kodlu ölçü noktalarının bordür, yaya yolu, kanal ve rögar çizimine dönüşmesini izle, örnek DXF'i indir. Giriş ve yükleme gerekmez.")}
      canonicalUrl="https://www.surveytool.io/linework-demo" />
    <Navbar />
    <div className="relative z-10 mx-auto max-w-5xl px-4 pb-44 pt-28 sm:px-8">
      <p className="text-sm font-semibold text-cyan-300">{t("Auto Linework · Sample demo", "Otomatik Çizim · Örnek demo")}</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{t("How Auto Linework works", "Otomatik Çizim nasıl çalışır")}</h1>
      <div className="mt-5 flex items-center gap-2">
        <button type="button" onClick={play} aria-label={playing ? t("Pause demo", "Demoyu duraklat") : t("Play demo", "Demoyu oynat")} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-cyan-300 text-slate-950 hover:bg-cyan-200">{playing ? <Pause size={19} /> : <Play size={19} />}</button>
        <ol className="grid min-w-0 flex-1 grid-cols-5 gap-1 sm:gap-2">{steps.map((item, i) => <li key={item.name}><button type="button" aria-current={i === step ? "step" : undefined} onClick={() => go(i)} className={`min-h-11 w-full border-b-2 text-xs font-semibold sm:text-sm ${i === step ? "border-cyan-300 text-white" : i < step ? "border-cyan-300/40 text-slate-300" : "border-white/15 text-slate-400"}`}>{item.name}</button></li>)}</ol>
      </div>
      <div className="mt-4 sm:min-h-20"><h2 className="text-xl font-semibold">{step + 1}. {now.title}</h2><p className="mt-1 max-w-3xl leading-6 text-slate-300">{now.text}</p></div>
      <div className="mt-4 grid gap-4 rounded-2xl border border-white/10 bg-slate-950/60 p-2 sm:p-5 md:grid-cols-[minmax(0,1fr)_13rem]">
        <Street key={`${step}-${shuffles}`} step={step} features={features} tr={tr} />
        <div className="min-h-48 px-2 pb-2 text-sm md:self-center md:px-0">{now.panel}</div>
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link to="/tools/auto-linework" className="inline-flex items-center gap-2 rounded-full border border-cyan-300/50 px-5 py-3 text-sm font-semibold text-cyan-100 hover:bg-cyan-300/10">{t("Use it on your own survey", "Kendi ölçünde kullan")} <ArrowRight size={17} /></Link>
        <Link to="/help" className={action}>{t("Suggest an improvement", "Görüşünü paylaş")}</Link>
      </div>
      <p className="mt-5 text-sm text-slate-400">{t("The street and its points are invented.", "Sokak ve noktaları gerçek değildir.")}</p>
    </div>
  </>
}
