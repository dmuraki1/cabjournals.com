// Packs the web app in ../limits into www/ for the phone apps. The limits/ folder stays the one source of truth: this
// only copies it, swaps the CDN links for local copies (so the app opens with no signal), drops the web-only
// service worker and install manifest, adds native.js, and builds the background check (www/runners/hunt.js).
import {readFileSync as rd, writeFileSync as wr, mkdirSync, rmSync, cpSync, readdirSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
const here=dirname(fileURLToPath(import.meta.url)), root=join(here,".."), hunt=join(root,"..","limits"), www=join(root,"www"), nm=join(root,"node_modules");
rmSync(www,{recursive:true,force:true}); mkdirSync(join(www,"vendor","fonts"),{recursive:true}); mkdirSync(join(www,"runners"));
for(const f of ["app.css","core.js","feeds.js","app.js","members.js","privacy.html","icon-192.png","icon-512.png","logo.png","logo-mark.png"])cpSync(join(hunt,f),join(www,f));
cpSync(join(root,"native","native.js"),join(www,"native.js"));
// Leaflet, same version the web app loads from the CDN.
cpSync(join(nm,"leaflet","dist","leaflet.js"),join(www,"vendor","leaflet.js"));
cpSync(join(nm,"leaflet","dist","leaflet.css"),join(www,"vendor","leaflet.css"));
cpSync(join(nm,"leaflet","dist","images"),join(www,"vendor","images"),{recursive:true});
// Fonts (SIL Open Font License), latin only, the weights the app uses.
let fontCss="";
for(const [pkg,fam,weights] of [["public-sans","Public Sans",[400,500,700,800]],["oswald","Oswald",[500,600,700]],["alfa-slab-one","Alfa Slab One",[400]]]){
  const files=readdirSync(join(nm,"@fontsource",pkg,"files"));
  for(const w of weights){const f=`${pkg}-latin-${w}-normal.woff2`;if(!files.includes(f))throw new Error("missing font "+f);
    cpSync(join(nm,"@fontsource",pkg,"files",f),join(www,"vendor","fonts",f));
    fontCss+=`@font-face{font-family:'${fam}';font-style:normal;font-display:swap;font-weight:${w};src:url(fonts/${f}) format('woff2')}\n`}}
wr(join(www,"vendor","fonts.css"),fontCss);
// index.html: local copies instead of CDNs, no web manifest, native.js last.
let html=rd(join(hunt,"index.html"),"utf8");
const swap=(from,to)=>{if(!html.includes(from))throw new Error("index.html changed, update build-web.mjs: "+from);html=html.replace(from,to)};
swap('<link rel="preconnect" href="https://fonts.googleapis.com">\n','');
swap('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n','');
html=html.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>/,'<link rel="stylesheet" href="vendor/fonts.css">');
swap('<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">','<link rel="stylesheet" href="vendor/leaflet.css">');
swap('<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>','<script src="vendor/leaflet.js"></script>');
swap('<link rel="manifest" href="manifest.webmanifest">\n','');
const shots=process.env.SHOTS==="1"; // store screenshot build: demo spot + timed screen tour, never shipped
if(shots)cpSync(join(root,"native","shots.js"),join(www,"shots.js"));
swap('<script src="members.js"></script>','<script src="members.js"></script>\n<script src="native.js"></script>'+(shots?'\n<script src="shots.js"></script>':''));
if(/googleapis|cdnjs/.test(html))throw new Error("a CDN link is still in index.html");
wr(join(www,"index.html"),html);
// Background check: shim + scoring + feeds + runner, one file (the runner engine has no modules).
const bundle=[join(root,"runner","intl-shim.js"),join(hunt,"core.js"),join(hunt,"feeds.js"),join(root,"runner","main.js")]
  .map(f=>`// ---- ${f.split("/").slice(-2).join("/")} ----\n`+rd(f,"utf8").replace(/^"use strict";\n/,"")).join("\n");
wr(join(www,"runners","hunt.js"),bundle);
console.log("www built:",readdirSync(www).join(" "));
