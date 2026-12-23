#!/usr/bin/env node
// Rebuilds ask/hunt-results.json from the California Department of Fish and Wildlife's public
// "Waterfowl Hunt Results" PDFs (wildlife.ca.gov/Hunting/Waterfowl). Needs pdftotext (poppler-utils).
// Usage: node tools/hunt-results/build.mjs            read the live CDFW page and PDFs
//        node tools/hunt-results/build.mjs --dir DIR  reuse PDFs already saved in DIR as <DocumentID>.pdf
import fs from "fs";import os from "os";import path from "path";import {execFileSync} from "child_process";import {fileURLToPath} from "url";
import {parseResults,seasonOf} from "./parse.mjs";import {AREAS,GROUPS,areaId} from "./areas.mjs";
const PAGE="https://wildlife.ca.gov/Hunting/Waterfowl", DOC=id=>`https://nrm.dfg.ca.gov/FileHandler.ashx?DocumentID=${id}`;
const FIRST_SEASON=2022; // older season files use a different table layout this reader does not handle yet
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../.."), out=path.join(root,"ask/hunt-results.json");
const argDir=process.argv.includes("--dir")?process.argv[process.argv.indexOf("--dir")+1]:null;
const dir=argDir||fs.mkdtempSync(path.join(os.tmpdir(),"cdfw-"));
const get=async url=>{const r=await fetch(url,{headers:{"User-Agent":"hunt-results-reader"}});if(!r.ok)throw new Error(r.status+" "+url);return Buffer.from(await r.arrayBuffer())};

const html=fs.existsSync(path.join(dir,"page.html"))&&argDir?fs.readFileSync(path.join(dir,"page.html"),"utf8"):(await get(PAGE)).toString("utf8");
const docs=[]; // every link whose text says "Waterfowl Hunt Results": the weekly sheets and the whole-season files
for(const m of html.matchAll(/<a[^>]*DocumentID=(\d+)[^>]*>([^<]*Waterfowl Hunt Results[^<]*)</gi)){
  const s=/^\s*(20\d\d)\s*-\s*20\d\d/.exec(m[2]); if(s&&+s[1]<FIRST_SEASON)continue;
  if(!docs.some(d=>d.id===m[1]))docs.push({id:m[1],label:m[2].trim().replace(/\s+/g," ")});
}
if(docs.length<3)throw new Error("CDFW page layout changed: found "+docs.length+" result links");

const byKey=new Map(), unknown=new Set(); let conflicts=0, badLines=0;
for(const d of docs){
  const f=path.join(dir,d.id+".pdf"); if(!fs.existsSync(f)){fs.writeFileSync(f,await get(DOC(d.id)));await new Promise(r=>setTimeout(r,400))}
  const text=execFileSync("pdftotext",["-layout",f,"-"],{encoding:"utf8",maxBuffer:64<<20,stdio:["ignore","pipe","ignore"]});
  const season=seasonOf(text,d.label); if(!season){console.warn("skip (no season):",d.label);continue}
  const {rows,bad}=parseResults(text,season); badLines+=bad.length;
  if(!rows.length)console.warn("no rows read from:",d.label);
  for(const r of rows){
    const id=areaId(r.area); if(!id){unknown.add(r.area);continue}
    const k=id+"|"+r.date+"|"+r.kind, v=[r.date,r.hunters,r.ducks,r.geese,r.sp[0]||"",r.sp[1]||"",r.kind], old=byKey.get(k);
    if(old){if(old.v[1]!==v[1]||old.v[2]!==v[2]||old.v[3]!==v[3])conflicts++;continue} // weekly sheets are read first, so they win over the season file
    byKey.set(k,{id,v});
  }
}
if(unknown.size)console.warn("Area names not in areas.mjs (rows left out):",[...unknown].join("; "));
const rows={}; for(const {id,v} of byKey.values())(rows[id]=rows[id]||[]).push(v[6]?v:v.slice(0,6));
let through=""; for(const id in rows){rows[id].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);const l=rows[id][rows[id].length-1][0];if(l>through)through=l}
const total=Object.values(rows).reduce((n,a)=>n+a.length,0);
if(total<3000)throw new Error("Only "+total+" rows read; refusing to overwrite the data file");
const data={source:"California Department of Fish and Wildlife, Waterfowl Hunt Results",sourceUrl:PAGE,through,firstSeason:FIRST_SEASON,
  areas:AREAS.filter(a=>rows[a.id]).map(a=>({id:a.id,name:a.name,...(a.at?{at:a.at}:{}),ask:a.ask||[a.name.toLowerCase().replace(/\(.*?\)|,/g,"").trim()]})),groups:GROUPS,rows};
fs.mkdirSync(path.dirname(out),{recursive:true});
fs.writeFileSync(out,JSON.stringify(data).replace(/"rows":\{/,'"rows":{\n').replace(/\]\],"/g,']],\n"')+"\n");
console.log(`${total} shoot days, ${Object.keys(rows).length} areas, through ${through}. ${docs.length} files, ${conflicts} conflicting repeats, ${badLines} unreadable lines.`);
