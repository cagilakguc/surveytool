import { buildLinework } from "../lib/autoLinework"
import type { ControlCodes, LineEdit, LinePoint, LineRules } from "../lib/autoLinework"
let points: LinePoint[] = []
type Request = { points?: LinePoint[]; id: number; rules: LineRules; multiple: boolean; known: Set<string>; control?: ControlCodes; edits: LineEdit[] }
self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.points) points = data.points
  try { self.postMessage({ id: data.id, result: buildLinework(points, data.rules, data) }) }
  catch (error) { self.postMessage({ id: data.id, error: error instanceof Error ? error.message : "The lines could not be drawn." }) }
}
