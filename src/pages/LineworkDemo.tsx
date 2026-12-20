import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { ArrowRight, Download, RotateCcw, Shuffle, Spline } from "lucide-react"
import Navbar from "../components/Navbar"
import PageSeo from "../components/PageSeo"
import { useLanguage } from "../i18n/language"
import { featureVertices } from "../lib/autoLinework"
import type { LineFeature } from "../lib/autoLinework"
import { demoShots, drawDemo, shuffleShots } from "../lib/lineworkDemo"
import { createPointDxf } from "../lib/pointDxf"
import { downloadReportBlob } from "../lib/surveyReports"
import { trackToolAction } from "../lib/toolUsage"

// This public page only ever draws its own invented street.
const surveyed = demoShots()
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
const action = "inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-cyan-200 underline-offset-4 hover:underline"

function Street({ features, tr }: { features: LineFeature[] | null; tr: boolean }) {
  return <svg viewBox="0 0 34 17.4" role="img" className="block w-full"
    aria-label={features ? (tr ? "Kodlu noktalardan çizilmiş örnek sokak" : "Sample street drawn from its coded shots") : (tr ? "Örnek sokağın çizilmemiş kodlu noktaları" : "Coded shots of a sample street, not joined yet")}>
    <style>{"@keyframes draw-line{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}.draw-line{stroke-dasharray:1;animation:draw-line .9s ease-out both}@media(prefers-reduced-motion:reduce){.draw-line{animation:none}}"}</style>
    {features?.map((feature, i) => {
      const line = { pathLength: 1, className: "draw-line", fill: "none", stroke: look[feature.base].colour, strokeWidth: .13, strokeLinejoin: "round" as const, style: { animationDelay: `${i * 90}ms` } }
      if (feature.kind === "circle") return <circle key={i} {...line} cx={x(feature.centre.easting)} cy={y(feature.centre.northing)} r={feature.radius} />
      const path = featureVertices(feature, surveyed).map((v, k) => `${k ? "L" : "M"}${x(v.easting)} ${y(v.northing)}`).join("")
      return <path key={i} {...line} d={path + (feature.kind === "rectangle" || feature.closed ? "Z" : "")} />
    })}
    {surveyed.map((p) => <circle key={p.id} cx={x(p.easting)} cy={y(p.northing)} r={features ? .11 : .17} fill={look[baseOf(p.code)].colour}><title>{p.id} · {p.code}</title></circle>)}
    {Object.entries(look).map(([code, item]) => <text key={code} x={item.at[0]} y={18 - item.at[1] - 1.5 * Math.sin(item.at[0] / 13)} className="text-[1.25px] sm:text-[.78px]" fontWeight="600" fill={item.colour}>{features ? (tr ? item.tr : item.en) : code}</text>)}
  </svg>
}

export default function LineworkDemo() {
  const tr = useLanguage() === "tr"
  const t = (en: string, turkish: string) => tr ? turkish : en
  const [step, setStep] = useState(0)
  // Shuffled shots go through the same engine. Its answer is mapped back to the surveyed list only to show it.
  const features = useMemo(() => {
    if (!step) return null
    const shots = step > 1 ? shuffleShots(surveyed, step) : surveyed, at = new Map(surveyed.map((p, i) => [p.id, i]))
    return drawDemo(shots).map((feature) => ({ ...feature, points: feature.points.map((i) => at.get(shots[i].id)!) }))
  }, [step])
  function draw() { setStep(1); trackToolAction("auto_linework", "demo_open", { source: "demo" }) }
  function exportDxf() {
    if (!features) return
    const linework = features.map((f) => f.kind === "circle" ? { kind: "circle" as const, layer: f.base, centre: f.centre, radius: f.radius } : { kind: "polyline" as const, layer: f.base, vertices: featureVertices(f, surveyed), closed: f.kind === "rectangle" || f.closed })
    const rows = surveyed.map((p, i) => ({ rowNumber: i + 1, pointId: p.id, easting: p.easting, northing: p.northing, elevation: p.elevation, code: p.code, valid: true, layer: baseOf(p.code) }))
    downloadReportBlob(createPointDxf(rows, { includePoint: true, includePointId: true, includeElevation: false, includeCode: false, layerByCode: true, textHeight: .25 }, { linework, layerColours: Object.fromEntries(Object.entries(look).map(([code, item]) => [code, item.cad])) }), "application/dxf", "sample-street-linework.dxf")
    trackToolAction("auto_linework", "export_prepared", { source: "demo", format: "dxf" })
  }
  const notes = [
    [t("Footpath: two codes, one outline", "Yaya yolu: iki kod, tek alan"), t("FP and FP1 meet at one end, so they close into one shape.", "FP ve FP1 bir uçta buluştuğu için tek kapalı alan olur.")],
    [t("Ducts: three parts, one run", "Kanallar: üç parça, tek hat"), t("DUCT1, 2 and 3 carry on in the same direction, so they join. The duct beside them stays separate.", "DUCT1, 2 ve 3 aynı yönde devam ettiği için birleşir. Yandaki kanal ayrı kalır.")],
    [t("Manhole lids: three shots, one circle", "Rögar kapakları: üç nokta, bir daire"), t("Three shots on the edge give the centre and the diameter.", "Kenardaki üç nokta merkezi ve çapı verir.")],
  ]
  return <>
    <PageSeo title={t("Auto linework demo: survey codes to CAD lines | SurveyTool.io", "Otomatik çizim demosu: arazi kodundan CAD çizgisine | SurveyTool.io")}
      description={t("Watch coded survey shots become kerb lines, footpaths, ducts and manhole circles, then download the sample DXF. No sign-in or upload.", "Kodlu ölçü noktalarının bordür, yaya yolu, kanal ve rögar çizimine dönüşmesini izle, örnek DXF'i indir. Giriş ve yükleme gerekmez.")}
      canonicalUrl="https://www.surveytool.io/linework-demo" />
    <Navbar />
    <div className="relative z-10 mx-auto max-w-4xl px-4 pb-44 pt-28 sm:px-8 sm:pt-32">
      <p className="text-sm font-semibold text-cyan-300">{t("Auto Linework · Free demo", "Otomatik Çizim · Ücretsiz demo")}</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{t("Coded shots in, finished lines out", "Kodlu noktalar girer, bitmiş çizim çıkar")}</h1>
      <p className="mb-5 mt-3 leading-6 text-slate-300">{t(`Here are ${surveyed.length} shots from a sample street. Draw the lines, then shuffle the pickup order and see if it still works.`, `Örnek bir sokaktan ${surveyed.length} nokta. Çizgileri çiz, sonra ölçüm sırasını karıştır ve yine çalışıyor mu gör.`)}</p>
      <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-2 sm:p-5"><Street key={step} features={features} tr={tr} /></div>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        {!features ? <button type="button" onClick={draw} className="inline-flex items-center gap-2 rounded-full bg-cyan-300 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-200"><Spline size={18} />{t("Draw the lines", "Çizgileri çiz")}</button> : <>
          <button type="button" onClick={() => setStep(step + 1)} className="inline-flex items-center gap-2 rounded-full bg-cyan-300 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-200"><Shuffle size={18} />{t("Shuffle the order and redraw", "Sırayı karıştır, yeniden çiz")}</button>
          <button type="button" onClick={exportDxf} className={action}><Download size={16} />{t("Download sample DXF", "Örnek DXF'i indir")}</button>
          <button type="button" onClick={() => setStep(0)} className={action}><RotateCcw size={15} />{t("Reset", "Başa dön")}</button></>}
      </div>
      <p role="status" className="mt-4 min-h-6 text-sm text-slate-300">{!features ? "" : step === 1
        ? t(`${features.length} features drawn from the codes alone.`, `Yalnızca kodlardan ${features.length} detay çizildi.`)
        : t(`Shots shuffled ${step - 1}×. ${features.length} features, same drawing.`, `Noktalar ${step - 1} kez karıştırıldı. ${features.length} detay, aynı çizim.`)}</p>
      {features && <dl className="mt-6 grid gap-6 border-t border-white/10 pt-6 sm:grid-cols-3">{notes.map(([title, text]) => <div key={title}><dt className="font-semibold text-slate-100">{title}</dt><dd className="mt-1 text-sm leading-6 text-slate-400">{text}</dd></div>)}</dl>}
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link to="/tools/auto-linework" className="inline-flex items-center gap-2 rounded-full border border-cyan-300/50 px-5 py-3 text-sm font-semibold text-cyan-100 hover:bg-cyan-300/10">{t("Use it on your own survey", "Kendi ölçünde kullan")} <ArrowRight size={17} /></Link>
        <Link to="/help" className={action}>{t("Suggest an improvement", "Görüşünü paylaş")}</Link>
      </div>
      <p className="mt-6 text-sm leading-6 text-slate-400">{t("The street is invented. The full tool opens CSV, TXT, Trimble JXL and 12da files, uses your own code list, and lets you break or join lines before you download.", "Bu sokak gerçek değildir. Asıl araç CSV, TXT, Trimble JXL ve 12da dosyalarını açar, kendi kod listeni kullanır ve indirmeden önce çizgileri ayırıp birleştirmeni sağlar.")}</p>
    </div>
  </>
}
