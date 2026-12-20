import { useMemo, useRef, useState } from "react"
import type { PointerEvent } from "react"
import { useTranslation } from "../i18n/language"
import { featureVertices } from "../lib/autoLinework"
import type { LineEdit, LineFeature, LinePoint } from "../lib/autoLinework"

const colours = ["#22d3ee", "#fb923c", "#a3e635", "#f472b6", "#facc15", "#a78bfa", "#34d399", "#f87171", "#60a5fa", "#e879f9"]
type View = { x: number; y: number; w: number }
type Mode = "move" | "cut" | "join"
const ratio = 0.7

export default function LineworkPreview({ points, features, bases, edits, onEdits, keyOf }: {
  points: LinePoint[]; features: LineFeature[]; bases: string[]; edits: LineEdit[]
  onEdits: (edits: LineEdit[]) => void; keyOf: (index: number) => string
}) {
  const tr = useTranslation()
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ x: number; y: number; view: View } | null>(null)
  const [mode, setMode] = useState<Mode>("move"), [first, setFirst] = useState<number | null>(null), [labels, setLabels] = useState(true)
  const plan = useMemo(() => {
    let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity
    for (const p of points) { w = Math.min(w, p.easting); e = Math.max(e, p.easting); s = Math.min(s, p.northing); n = Math.max(n, p.northing) }
    const width = Math.max(e - w, (n - s) / ratio, 1) * 1.12
    return { originE: w, originN: n, home: { x: (e - w - width) / 2, y: (n - s - width * ratio) / 2, w: width } }
  }, [points])
  const [view, setView] = useState<View | null>(null)
  const [viewed, setViewed] = useState(points)
  if (viewed !== points) { setViewed(points); setView(null); setFirst(null) }
  const at = view ?? plan.home, unit = at.w / 1000
  const x = (easting: number) => easting - plan.originE, y = (northing: number) => plan.originN - northing
  const colour = (base: string) => colours[Math.max(0, bases.indexOf(base)) % colours.length]
  const zoom = (factor: number) => setView({ x: at.x + at.w * (1 - factor) / 2, y: at.y + at.w * ratio * (1 - factor) / 2, w: at.w * factor })

  function pan(event: PointerEvent<SVGSVGElement>) {
    if (!drag.current || !svg.current) return
    const scale = drag.current.view.w / svg.current.clientWidth
    setView({ ...drag.current.view, x: drag.current.view.x - (event.clientX - drag.current.x) * scale, y: drag.current.view.y - (event.clientY - drag.current.y) * scale })
  }
  function pick(index: number) {
    if (first === null) { setFirst(index); return }
    if (first !== index) onEdits([...edits, { type: "join", key: keyOf(first), a: first, b: index }])
    setFirst(null)
  }
  const button = (on: boolean) => `rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40 ${on ? "border-cyan-300 bg-cyan-400 text-slate-950" : "border-white/15 text-slate-200"}`
  const visible = points.map((point, index) => ({ point, index })).filter(({ point }) => { const px = x(point.easting), py = y(point.northing); return px >= at.x && px <= at.x + at.w && py >= at.y && py <= at.y + at.w * ratio })
  return <div>
    <div className="mt-5 flex flex-wrap gap-2">
      {([["move", "Move"], ["cut", "Break a line"], ["join", "Join two points"]] as const).map(([value, name]) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => { setMode(value); setFirst(null) }} className={button(mode === value)}>{tr(name)}</button>)}
      <button type="button" disabled={!edits.length} onClick={() => onEdits(edits.slice(0, -1))} className={button(false)}>{tr("Undo")}</button>
      <button type="button" aria-label={tr("Zoom in")} onClick={() => zoom(.6)} className={button(false)}>+</button>
      <button type="button" aria-label={tr("Zoom out")} onClick={() => zoom(1 / .6)} className={button(false)}>−</button>
      <button type="button" onClick={() => setView(null)} className={button(false)}>{tr("Fit")}</button>
      <label className="flex items-center gap-2 px-2 text-sm text-slate-300"><input type="checkbox" checked={labels} onChange={(event) => setLabels(event.target.checked)} />{tr("Labels")}</label>
    </div>
    <p role="status" className="mt-3 text-sm text-cyan-200">{mode === "cut" ? tr("Tap the piece of line you want to remove.") : mode === "join" ? first === null ? tr("Tap the first point.") : `${points[first].id} · ${tr("Now tap the point to join it to.")}` : tr("Drag to move. Use + and − to zoom.")}</p>
    <svg ref={svg} viewBox={`${at.x} ${at.y} ${at.w} ${at.w * ratio}`} role="img" aria-label={tr("Linework preview")} className="mt-3 block w-full touch-none select-none rounded-xl border border-white/10 bg-slate-950/70"
      onPointerDown={(event) => { if (mode === "move") { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY, view: at } } }} onPointerMove={pan} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
      {features.map((feature, i) => {
        if (feature.kind === "circle") return <circle key={i} cx={x(feature.centre.easting)} cy={y(feature.centre.northing)} r={feature.radius} fill="none" stroke={colour(feature.base)} strokeWidth={unit * 3} />
        const d = featureVertices(feature, points).map((v, k) => `${k ? "L" : "M"}${x(v.easting)} ${y(v.northing)}`).join("")
        return <path key={i} d={d + (feature.kind === "rectangle" || feature.closed ? "Z" : "")} fill="none" stroke={colour(feature.base)} strokeWidth={unit * 3} strokeLinejoin="round" />
      })}
      {visible.map(({ point, index }) => <circle key={index} cx={x(point.easting)} cy={y(point.northing)} r={unit * (first === index ? 10 : 4)} fill={first === index ? "#fff" : "#cbd5e1"}><title>{point.id} · {point.code}</title></circle>)}
      {labels && visible.length <= 250 && visible.map(({ point, index }) => <text key={index} x={x(point.easting) + unit * 8} y={y(point.northing) - unit * 8} fontSize={unit * 17} fill="#94a3b8">{point.id} {point.code}</text>)}
      {mode === "cut" && features.flatMap((feature, i) => feature.kind !== "line" ? [] : feature.points.map((a, k) => {
        const last = k === feature.points.length - 1
        if (last && !feature.closed) return null
        const b = feature.points[last ? 0 : k + 1], p = points[a], q = points[b]
        return <line key={`${i}-${k}`} data-cut={`${p.id}-${q.id}`} x1={x(p.easting)} y1={y(p.northing)} x2={x(q.easting)} y2={y(q.northing)} stroke="transparent" strokeWidth={unit * 30} className="cursor-pointer hover:stroke-rose-400/50" onClick={() => onEdits([...edits, { type: "cut", key: feature.key, a, b }])} />
      }))}
      {mode === "join" && visible.map(({ point, index }) => <circle key={index} data-point={point.id} cx={x(point.easting)} cy={y(point.northing)} r={unit * 24} fill="transparent" className="cursor-pointer hover:fill-white/20" onClick={() => pick(index)} />)}
    </svg>
  </div>
}
