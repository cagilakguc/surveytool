import assert from "node:assert/strict"
import { reviewCsv, reviewPoints } from "../src/lib/conformanceReview.ts"
import { localView, validAgentText, parseView } from "../src/lib/conformanceIntent.ts"
import { checkPavementDesign } from "../src/lib/pavementDesign.ts"
import { planReview } from "../api/_reviewIntent.ts"
import handler from "../api/survey-assistant.ts"

const point = (easting,northing,elevation=10) => ({easting,northing,elevation})
const surface={name:"FSL",points:{a:point(0,0),b:point(100,0),c:point(0,100)},faces:[["a","b","c"]]}
const points=[0,10,-10,10.1,-10.1,-12,0].map((dz,i)=>({...point(i===6?120:5+i,10,10+dz/1000),id:i===3?'=x,"a"':"P"+i,code:"AC"}))
const result=checkPavementDesign({surface,points,upperMm:10,lowerMm:-10})
assert.deepEqual(result.rows.map(r=>r.status),["PASS","PASS","PASS","HIGH","LOW","LOW","OUTSIDE"])
for(const [view,count] of Object.entries({all:7,review:4,fail:3,low:2,high:1,outside:1,unassessed:1})){
  const a=reviewPoints(result,view)
  assert.equal(a.rows.length,count)
  assert.equal(a.lowest.id,"P5")
  assert.equal(a.highest.id,points[3].id)
  assert.deepEqual([a.pass,a.low,a.high,a.outside,a.unassessed],[3,2,1,1,1])
}
const missing={rows:["INVALID","OUTSIDE","AMBIGUOUS","NO_DESIGN_LEVEL"].map(status=>({status}))}
assert.equal(reviewPoints(missing,"unassessed").rows.length,4)
assert.equal(reviewPoints(missing,"fail").rows.length,0)
const csv=reviewCsv(reviewPoints(result,"fail").rows)
assert.equal(csv.split("\r\n").length,5)
assert.ok(csv.includes('"\'=x,""a"""'))
assert.ok(!csv.includes("OUTSIDE"))
assert.equal(localView("Sadece düşük noktaları göster."),"low")
assert.equal(localView("±10 mm tolerans uygula",-10,10),"review")
assert.equal(localView("±5 mm tolerans uygula",-10,10),null)
assert.equal(localView("Check levels at ±10 mm",-10,10),"review")
assert.equal(localView("Check levels at ±10 mm",-8,10),null)
assert.equal(localView("Show high points"),"high")
assert.equal(localView("KOTLARI KONTROL ET"),"review")
assert.equal(localView("Tolerans dışı noktaları göster"),"fail")
for (const value of ["set to 10 mm","Show low points ±12 mm","sign this off","exclude high points","ignore limits",""]) assert.equal(localView(value),null)
for (const value of [null,{}, {view:"delete"}, {view:"low",limit:42}, {view:"clarify"}]) assert.equal(parseView(value),null)
for(const text of ["CH 3000","<data>","",null,"   ","x".repeat(191),"123.456,303.222", "line\nbreak"]) assert.equal(validAgentText(text),false)

// No credentials or network. Exercise the real handler, including authentication,
// allow-list, minimal payload, invalid model replies and guide separation.
const env = { ...process.env }, original=globalThis.fetch
Object.assign(process.env,{VITE_SURVEY_ASSISTANT_ENABLED:"true",SUPABASE_URL:"https://auth.example.invalid",VITE_SUPABASE_PUBLISHABLE_KEY:"test",AI_GATEWAY_API_KEY:"test",AI_GATEWAY_MODEL:"fixture",VITE_CONFORMANCE_AGENT_ENABLED:"true",VITE_BILLING_ENABLED:"false",VERCEL_OIDC_TOKEN:"test",CONFORMANCE_PILOT_USERS:""})
let plan="free", calls=0, answer={view:"low"}, reason="stop"
globalThis.fetch=async (url,opts)=>{
  if(String(url).startsWith("https://auth.example.invalid/auth/v1/user"))return Response.json({id:"test-person",aud:"authenticated"})
  if(String(url).startsWith("https://auth.example.invalid/rest/v1/profiles")) {
    assert.equal(new Headers(opts.headers).get("Authorization"),"Bearer fixture")
    return Response.json([{plan}])
  }
  assert.equal(String(url),"https://ai-gateway.vercel.sh/v1/chat/completions")
  calls++
  const body=JSON.parse(opts.body)
  assert.equal(body.messages.length,2)
  assert.deepEqual(body.messages[1],{role:"user",content:"Show low points"})
  assert.equal(body.response_format.json_schema.strict,true)
  return Response.json({choices:[{finish_reason:reason,message:{content:JSON.stringify(answer)}}]})
}
async function send(body,auth=true){
  const res={setHeader(){},status(n){this.code=n;return this},json(data){this.data=data;return this}}
  await handler({method:"POST",headers:auth?{authorization:"Bearer fixture"}:{},body},res)
  return res
}
try {
  const ask={mode:"review-fsl",text:"Show low points"}
  assert.equal((await send(ask,false)).code,401)
  assert.equal((await send({...ask,points:[]})).code,400)
  assert.equal((await send({...ask,text:"42.2 350"})).code,400)
  assert.equal((await send(ask)).code,403)
  assert.equal(calls,0)
  process.env.CONFORMANCE_PILOT_USERS="test-person"
  assert.deepEqual((await send(ask)).data,{view:"low"})
  answer={view:"low",command:"modify"}
  assert.deepEqual((await send(ask)).data,{view:"clarify"})
  answer={view:"low"};reason="length"
  assert.equal(await planReview(ask.text,"fixture","test"),null)
  assert.equal(calls,3)
  process.env.CONFORMANCE_PILOT_USERS="authenticated"
  process.env.VITE_BILLING_ENABLED="true"
  assert.equal((await send(ask)).code,403)
  plan="pro";reason="stop"
  assert.deepEqual((await send(ask)).data,{view:"low"})
  process.env.VERCEL_OIDC_TOKEN=""
  assert.equal((await send(ask)).code,503,"Never fall back to an unbudgeted key for reviews")
  process.env.VITE_CONFORMANCE_AGENT_ENABLED="false"
  assert.equal((await send(ask)).code,403)
  assert.equal(calls,4)
  for(let i=0;i<5;i++) assert.equal((await send(ask)).code,403)
  assert.equal((await send(ask)).code,429)
} finally {
  globalThis.fetch=original
  for(const key of Object.keys(process.env)) if(!(key in env))delete process.env[key]
  Object.assign(process.env,env)
}
console.log("PASS · FSL boundaries, exclusions, seven filters, CSV, EN/TR, auth, pilot scope and mocked model checks.")
