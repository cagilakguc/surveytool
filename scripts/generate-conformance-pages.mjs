// Give crawlers and link previews usable titles before the SPA starts.
import { readFile, writeFile } from "node:fs/promises"

const shell = await readFile("dist/index.html","utf8")
const url = "https://www.surveytool.io/conformance-demo"
for (const tr of [false,true]) {
  const title = tr ? "LandXML ile kot kontrolü | SurveyTool.io" : "As-built vs LandXML level check | SurveyTool.io"
  const message = tr
    ? "18 örnek noktayı LandXML proje yüzeyiyle ±10 mm toleransta karşılaştır. Kilometraj, ofset ve kot farklarını CSV olarak indir."
    : "Check 18 sample as-built points against a LandXML surface at ±10 mm. Review chainages, offsets and level differences. Export the exceptions to CSV."
  const about = tr
    ? "Yüzey dışında kalan bir nokta için proje kotu hesaplanamaz. Yüzey kapsamını kontrol et."
    : "A point outside the TIN has no design level. Check coverage before requesting a new shot."
  const html = shell
    .replace('<html lang="en">',tr ? '<html lang="tr">' : '<html lang="en">')
    .replace(/<title>[^<]*<\/title>/, "<title>" + title + "</title>")
    .replace(/((?:property="og:title"|name="twitter:title")\s+content=")[^"]+"/g, '$1' + title + '"')
    .replace(/((?:property="og:description"|name="(?:twitter:)?description")\s+content=")[^"]+"/g, '$1' + message + '"')
    .replace(/((?:property="og:url"\s+content|rel="canonical"\s+href)=")[^"]+"/g, '$1' + url + '"')
    .replace('<div id="root"></div>', '<div id="root"><article><h1>' + title + '</h1><p>' + message + '</p><p>' + about + '</p><a href="/tools/pavement-conformance">Pavement Conformance</a></article></div>')
  for (const [value,n] of [[title,4],[message,4],[url,2]]) {
    if (html.split(value).length - 1 !== n) throw Error("Check demo metadata in the app shell.")
  }
  await writeFile(tr ? "dist/conformance-tr.html" : "dist/conformance.html",html)
}

{
  const title = "Auto linework demo: survey codes to CAD lines | SurveyTool.io"
  const message = "Watch coded survey shots become kerb lines, footpaths, ducts and manhole circles, then download the sample DXF. No sign-in or upload."
  const html = shell
    .replace(/<title>[^<]*<\/title>/, "<title>" + title + "</title>")
    .replace(/((?:property="og:title"|name="twitter:title")\s+content=")[^"]+"/g, '$1' + title + '"')
    .replace(/((?:property="og:description"|name="(?:twitter:)?description")\s+content=")[^"]+"/g, '$1' + message + '"')
    .replace(/((?:property="og:url"\s+content|rel="canonical"\s+href)=")[^"]+"/g, '$1https://www.surveytool.io/linework-demo"')
    .replace('<div id="root"></div>', '<div id="root"><article><h1>' + title + '</h1><p>' + message + '</p><a href="/tools/auto-linework">Auto Linework</a></article></div>')
  for (const [value, n] of [[title, 4], [message, 4], ["surveytool.io/linework-demo", 2]]) {
    if (html.split(value).length - 1 !== n) throw Error("Check linework demo metadata in the app shell.")
  }
  await writeFile("dist/linework.html", html)
}
