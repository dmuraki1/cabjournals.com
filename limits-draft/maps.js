"use strict";
// CAB Limits hunt forecast: the Map tab. Wind, gusts and rain amount are the National Weather Service's own forecast
// maps (NDFD, the same forecast the score reads for the pin), drawn by digital.weather.gov. Radar is NOAA's live
// mosaic from nowCOAST. One picture per frame, sized to the screen, so a frame costs one or two small downloads.
const WX={map:null,fill:null,barbs:null,dot:null,mode:"wind",frames:[],i:0,timer:null,seq:0,spot:"",ok:{},moveT:null};
const WX_R=20037508.342789244;
const wxRegion=sp=>sp&&sp.lat>50?"alaska":sp&&sp.lat<30&&sp.lon<-150?"hawaii":"conus";
const wxNdfd=sp=>`https://digital.weather.gov/ndfd.${wxRegion(sp)}/wms`;
const WX_RADAR="https://nowcoast.noaa.gov/geoserver/weather_radar/wms";
// Colors read off the Weather Service maps against its own grid numbers (mph, and inches per 6 hours).
const WX_KEYS={
  wind:[["Under 5","#c7b2bd"],["8","#fb99f9"],["12","#d26ed7"],["15","#963ebf"],["20","#5002a3"],["25","#04cce9"],["30","#01d9a2"],["35","#01cc02"],["40","#ffc500"],["45+","#ff4f05"]],
  rain:[["Trace","#dfebe0"],["0.05","#d3ecce"],["0.1","#c8eebc"],["0.25","#9cf474"],["0.5+","#56ff04"]],
  radar:[["Light","#04e9e7"],["","#019ff4"],["Moderate","#02fd02"],["","#01c501"],["Heavy","#fdf802"],["","#fd9500"],["Severe","#fd0000"]]};
WX_KEYS.gust=WX_KEYS.wind;
const WX_MODES={
  wind:{layer:"windspd",unit:"mph",note:"Arrows point the way the wind is blowing, and the number on each is the speed in mph. The orange arrow is your spot. Color is wind speed across the area. All of it is the Weather Service's hourly forecast, the same one your score is built on."},
  gust:{layer:"windgust",unit:"mph",note:"Color is the forecast peak gust. Arrows point the way the wind is blowing, with the steady wind speed in mph on each. The orange arrow is your spot. Weather Service hourly forecast."},
  radar:{unit:"",note:"Live NOAA radar, last 2 hours. Radar only shows what has already fallen. For what is coming, tap Rain."},
  rain:{layer:"qpf",unit:"in. per 6 hrs",note:"Weather Service rain forecast: how much falls in each 6-hour block, out 3 days. No color means no rain forecast."}};
const wxTz=()=>(typeof RES!=="undefined"&&RES&&RES.tz)||undefined;
const wxClock=(t,o)=>{try{return new Date(t).toLocaleString([],Object.assign({weekday:"short",hour:"numeric",timeZone:wxTz()},o||{}))}catch(e){return new Date(t).toString().slice(0,21)}};
const wxIso=t=>new Date(t).toISOString();

// The frames for a layer: each is {t, label, fill?, barbs?} where fill and barbs are WMS time values.
function wxFrames(mode){
  const now=Date.now(), out=[];
  if(mode==="radar"){const end=Math.floor((now-4*6e4)/6e5)*6e5; // newest finished 10 minute window; scans take a few minutes to post
    for(let i=11;i>=0;i--){const e=end-i*6e5, ago=Math.round((now-e)/6e4);
      out.push({t:e,radar:wxIso(e-6e5).slice(0,19)+"Z/"+wxIso(e).slice(0,19)+"Z",label:`${wxClock(e,{minute:"2-digit"})}, ${ago<60?ago+" min ago":Math.floor(ago/60)+" hr "+(ago%60)+" min ago"}`})}
    return out}
  if(mode==="rain"){const first=Math.ceil((now+36e5)/216e5)*216e5; // blocks end at 00, 06, 12 and 18 UTC
    for(let i=0;i<12;i++){const e=first+i*216e5; out.push({t:e,fill:wxIso(e).slice(0,16),label:`${wxClock(e-216e5)} to ${wxClock(e,{weekday:undefined})}`})}
    return out}
  const h0=Math.floor(now/36e5)*36e5; // hourly for the first 36 hours, which is as fine as the forecast goes
  for(let i=0;i<=36;i++){const t=h0+i*36e5; out.push({t,fill:wxIso(t).slice(0,16),barbs:wxIso(t).slice(0,16),label:(i===0?"Now, ":"")+wxClock(t)})}
  return out}

// One picture covering the screen plus a margin, in the map's own projection so it lines up exactly.
function wxView(){const m=WX.map, b=m.getBounds().pad(.2), s=m.getSize();
  const sw=L.CRS.EPSG3857.project(b.getSouthWest()), ne=L.CRS.EPSG3857.project(b.getNorthEast());
  const x0=Math.max(sw.x,-WX_R), x1=Math.min(ne.x,WX_R), y0=Math.max(sw.y,-WX_R), y1=Math.min(ne.y,WX_R);
  const w=Math.min(900,Math.round(s.x*1.4)), h=Math.max(64,Math.round(w*(y1-y0)/(x1-x0)));
  return {bbox:[x0,y0,x1,y1].map(v=>v.toFixed(0)).join(","),w,h,
    bounds:L.latLngBounds(L.CRS.EPSG3857.unproject(L.point(x0,y0)),L.CRS.EPSG3857.unproject(L.point(x1,y1)))}}
function wxUrl(base,layer,timeKey,time,v,scale){
  const p=new URLSearchParams({SERVICE:"WMS",REQUEST:"GetMap",VERSION:"1.3.0",LAYERS:layer,STYLES:"",FORMAT:"image/png",TRANSPARENT:"true",
    WIDTH:String(Math.round(v.w*scale)),HEIGHT:String(Math.round(v.h*scale)),BBOX:v.bbox,CRS:"EPSG:3857"});
  p.set(timeKey,time); return base+"?"+p}
function wxFrameUrls(f,v){const sp=spot(), r=wxRegion(sp), M=WX_MODES[WX.mode];
  if(WX.mode==="radar")return {fill:wxUrl(WX_RADAR,(r==="conus"?"conus":r)+"_base_reflectivity_mosaic","TIME",f.radar,v,1)};
  const u={fill:wxUrl(wxNdfd(sp),`ndfd.${r}.${M.layer}`,"vtit",f.fill,v,.5)}; // a smooth field: half size is plenty and loads fast
  if(M.barbs)u.barbs=wxUrl(wxNdfd(sp),`ndfd.${r}.windspd.windbarbs.english`,"vtit",f.barbs,v,1);
  return u}
const wxLoad=url=>WX.ok[url]||(WX.ok[url]=new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(url);im.onerror=()=>{delete WX.ok[url];rej(new Error("map"))};im.src=url}));

async function wxShow(i,quiet){
  if(!WX.map||!WX.frames.length)return; WX.i=Math.max(0,Math.min(WX.frames.length-1,i));
  const f=WX.frames[WX.i], v=WX.view||(WX.view=wxView()), u=wxFrameUrls(f,v), my=++WX.seq;
  $("wxSlide").value=WX.i; $("wxTime").textContent=f.label; wxArrows(); for(const b of $("wxHours").children)b.classList.toggle("on",+b.dataset.f===WX.i); if(!quiet)$("wxMsg").textContent="Loading...";
  try{await Promise.all([wxLoad(u.fill),u.barbs?wxLoad(u.barbs):null]);
    if(my!==WX.seq)return; // a newer frame was asked for while this one loaded
    WX.fill.setUrl(u.fill); WX.fill.setBounds(v.bounds); WX.fill.setOpacity(WX.mode==="radar"?.85:WX.mode==="rain"?.8:.62);
    if(u.barbs){WX.barbs.setUrl(u.barbs); WX.barbs.setBounds(v.bounds); WX.barbs.setOpacity(1)}else WX.barbs.setOpacity(0);
    $("wxMsg").textContent=""}
  catch(e){if(my===WX.seq){$("wxMsg").textContent=navigator.onLine===false?"No signal. The map needs a connection.":"This map frame did not load. Try another time or tap the layer again."; wxStop()}}}
function wxStop(){if(WX.timer){clearInterval(WX.timer);WX.timer=null}const b=$("wxPlay");b.textContent="Play";b.setAttribute("aria-pressed","false");b.disabled=false}
async function wxPlay(){
  if(WX.timer){wxStop();return} if(!WX.frames.length)return;
  const b=$("wxPlay"), v=WX.view||(WX.view=wxView()), n=WX.frames.length, my=WX.seq; b.disabled=true; let done=0;
  // Fetch every frame first so the loop plays smooth, four at a time to stay light on a weak signal.
  const jobs=WX.frames.map(f=>()=>{const u=wxFrameUrls(f,v);return Promise.all([wxLoad(u.fill),u.barbs?wxLoad(u.barbs):null]).catch(()=>{}).then(()=>{b.textContent=`Loading ${++done}/${n}`})});
  let k=0; await Promise.all([0,1,2,3].map(async()=>{while(k<jobs.length)await jobs[k++]()}));
  if(my!==WX.seq||$("v-map").hidden){wxStop();return} // moved the map, switched layer or left the tab while loading
  b.disabled=false; b.textContent="Stop"; b.setAttribute("aria-pressed","true");
  let i=WX.i>=n-1?0:WX.i, laps=0; const step=()=>{wxShow(i,true); if(++i>=n){i=0; if(++laps>=3){wxStop()}}};
  step(); WX.timer=setInterval(step,WX.mode==="radar"?450:600)}

// The pin's own numbers under the map: the live station reading, then this hour and the next 12 from the forecast.
// The columns line up with the map's hourly frames, so tapping one moves the map to that hour.
function wxHours(){
  const box=$("wxHrBox"), hs=typeof RES!=="undefined"&&RES&&RES.spotId===S.active&&RES.wind12||[], on=(WX.mode==="wind"||WX.mode==="gust")&&hs.length>1;
  box.hidden=!on; if(!on)return;
  const o=RES.obs; $("wxNow").textContent=o?`Right now: ${Math.round(o.wind)} mph from the ${o.dir!=null?compass(o.dir):"?"}${o.gust?`, gusts ${Math.round(o.gust)}`:""}, measured at ${o.name} (${o.id}), ${fmtTime(o.at,RES.tz)}.`:"No nearby Weather Service station reported wind on the last pull.";
  const hb=$("wxHours"), top=Math.max(15,...hs.map(h=>Math.max(h.w||0,h.g||0))); hb.textContent="";
  const fk=WX.frames.map(f=>localKey(new Date(f.t),RES.tz).slice(0,13)); let shown=0;
  hs.forEach(h=>{const i=fk.indexOf(h.t); if(i<0||shown>=13)return; shown++; // an hour already past (older pull) has no frame
    const c=el("button","hr"+((h.w||0)<6?" lt":"")+(i===WX.i?" on":"")); c.type="button"; c.dataset.f=i;
    const col=el("div","col"), gu=el("i","gu"), ba=el("i");
    gu.style.height=Math.round(100*(h.g||0)/top)+"%"; ba.style.height=Math.max(2,Math.round(100*(h.w||0)/top))+"%"; col.append(gu,ba);
    c.append(el("span","mph",Math.round(h.w||0)),col,arrow(h.d||0),el("span","t",i===0?"Now":hr12(h.h)));
    c.setAttribute("aria-label",`${i===0?"Now":hr12(h.h)}: ${Math.round(h.w||0)} mph from the ${compass(h.d||0)}, gusts ${Math.round(h.g||0)}. Show on the map.`);
    c.onclick=()=>{if(WX.timer)wxStop();wxShow(i)}; hb.appendChild(c)});
  $("wxHrCap").textContent=`Miles per hour. Solid bar is steady wind, faded bar is gusts, the arrow shows where the wind is headed. Tap an hour to see it on the map. Source: ${hs.some(h=>h.wsrc==="nws")?"National Weather Service hourly forecast for your pin":"model backup, the Weather Service grid did not load"}, pulled ${fmtTime(RES.at,RES.tz)}.`}
// ---------- wind arrows ----------
// Plain arrows instead of weather-map barbs. The orange one is the pin, from the same forecast the score reads. The dark
// ones are the Weather Service hourly forecast for eight points around the pin, fetched once and reused for every hour.
const WXA={key:"",at:0,pts:[],marks:[]};
const WX_DIRS=["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
const wxArrowSvg=(deg,cls)=>`<svg viewBox="0 0 40 40" class="${cls}" aria-hidden="true"><path d="M20 37 L8 21 L15.5 21 L15.5 4 L24.5 4 L24.5 21 L32 21 Z" transform="rotate(${Math.round(deg)} 20 20)"/></svg>`; // points down at 0: a north wind heads south
function wxArrowsLoad(sp){
  const key=sp.id+":"+sp.lat+","+sp.lon; if(WXA.key===key&&Date.now()-WXA.at<45*6e4)return; WXA.key=key; WXA.at=Date.now(); WXA.pts=[];
  for(const dy of [-1,0,1])for(const dx of [-1,0,1]){if(!dx&&!dy)continue; const la=sp.lat+dy*.55, lo=sp.lon+dx*.8;
    getJSON(`https://api.weather.gov/points/${la.toFixed(4)},${lo.toFixed(4)}`).then(p=>getJSON(p.properties.forecastHourly,20000)).then(j=>{const m={};
      for(const q of j.properties.periods||[]){const n=(String(q.windSpeed).match(/\d+/g)||[]).map(Number), d=WX_DIRS.indexOf(q.windDirection);
        m[new Date(q.startTime).toISOString().slice(0,13)]={w:n.length?Math.max(...n):0,d:d<0?null:d*22.5}}
      if(WXA.key===key){WXA.pts.push({la,lo,m});wxArrows()}}).catch(()=>{})}} // open water or a point with no forecast: no arrow there
function wxArrows(){
  for(const k of WXA.marks)WX.map.removeLayer(k); WXA.marks=[];
  const f=WX.frames[WX.i], at=$("wxAt"), on=(WX.mode==="wind"||WX.mode==="gust")&&f&&WX.map; if(!on){at.hidden=true;return}
  const put=(la,lo,w,d,me)=>{const html=(d==null||w<1?'<span class="calm"></span>':wxArrowSvg(d,me?"me":""))+`<b>${Math.round(w)}</b>`;
    WXA.marks.push(L.marker([la,lo],{interactive:false,keyboard:false,zIndexOffset:me?500:0,icon:L.divIcon({className:"wxarrow"+(me?" me":""),html,iconSize:me?[56,70]:[40,54],iconAnchor:me?[28,28]:[20,20]})}).addTo(WX.map))};
  const utc=wxIso(f.t).slice(0,13); for(const p of WXA.pts){const v=p.m[utc]; if(v)put(p.la,p.lo,v.w,v.d,false)}
  const sp=spot(), hs=typeof RES!=="undefined"&&RES&&RES.spotId===S.active&&RES.wind12||[], h=sp&&hs.find(x=>x.t===localKey(new Date(f.t),RES.tz).slice(0,13));
  if(!h||h.w==null){at.hidden=true;return}
  put(sp.lat,sp.lon,h.w,h.d,true); at.hidden=false; at.innerHTML="";
  const ic=el("span","ic"); ic.innerHTML=h.w<1?"":wxArrowSvg(h.d||0,"me");
  const from=compass(h.d||0), to=compass((h.d||0)+180);
  at.append(ic,el("span","big",h.w<1?"Calm":`${from} ${Math.round(h.w)} mph`),el("span","sub",h.w<1?"at your spot":`at your spot${h.g?`, gusts ${Math.round(h.g)}`:""}. Blowing from the ${from} toward the ${to}.`))}

function wxKey(){const k=$("wxKey"), M=WX_MODES[WX.mode]; k.textContent="";
  for(const [t,c] of WX_KEYS[WX.mode]){const s=el("span","k");const sw=el("i");sw.style.background=c;s.append(sw,el("b",null,t));k.appendChild(s)}
  if(M.unit)k.appendChild(el("span","u",M.unit)); $("wxNote").textContent=M.note}
function wxMode(m){wxStop(); WX.mode=m; WX.seq++;
  for(const b of document.querySelectorAll("#wxModes button"))b.setAttribute("aria-pressed",b.dataset.m===m?"true":"false");
  WX.frames=wxFrames(m); const s=$("wxSlide"); s.max=WX.frames.length-1; s.setAttribute("aria-label",m==="radar"?"Radar time":"Forecast time");
  if((m==="wind"||m==="gust")&&spot())wxArrowsLoad(spot()); wxKey(); wxHours(); wxShow(m==="radar"?WX.frames.length-1:0)}

function wxRun(){
  const sp=spot(); $("wxNone").hidden=!!sp; $("wxBox").hidden=!sp; if(!sp)return;
  if(!window.L){$("wxBox").hidden=true;$("wxNone").hidden=false;$("wxNone").textContent="The map did not load. Check your signal, then reopen this tab.";return}
  if(!WX.map){
    WX.map=L.map("wxMap",{zoomControl:true,attributionControl:true,scrollWheelZoom:false,minZoom:4,maxZoom:10});
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:10,attribution:"&copy; OpenStreetMap contributors"}).addTo(WX.map);
    const blank="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==", world=[[0,-1],[1,0]];
    WX.fill=L.imageOverlay(blank,world,{opacity:0,interactive:false,attribution:"Forecast maps: NWS NDFD. Radar: NOAA nowCOAST"}).addTo(WX.map);
    WX.barbs=L.imageOverlay(blank,world,{opacity:0,interactive:false}).addTo(WX.map);
    // Panning or zooming needs a fresh picture for the new view. Wait until the map settles.
    WX.map.on("movestart",()=>{if(WX.timer)wxStop()});
    WX.map.on("moveend",()=>{clearTimeout(WX.moveT);WX.moveT=setTimeout(()=>{WX.view=null;WX.ok={};WX.seq++;wxShow(WX.i)},350)})}
  const key=sp.id+":"+sp.lat+","+sp.lon, fresh=key!==WX.spot; WX.spot=key;
  if(fresh){WX.map.setView([sp.lat,sp.lon],7,{animate:false});
    if(WX.dot)WX.dot.setLatLng([sp.lat,sp.lon]);else WX.dot=L.marker([sp.lat,sp.lon],{interactive:false,icon:L.divIcon({className:"",html:'<div class="pin"></div>',iconSize:[22,22],iconAnchor:[11,11]})}).addTo(WX.map)}
  setTimeout(()=>{WX.map.invalidateSize(); WX.view=null; WX.ok={}; wxMode(WX.mode)},60)}

for(const b of document.querySelectorAll("#wxModes button"))b.onclick=()=>wxMode(b.dataset.m);
$("wxPlay").onclick=wxPlay;
$("wxSlide").oninput=e=>{if(WX.timer)wxStop(); wxShow(+e.target.value)};
$("wxHome").onclick=()=>{const sp=spot(); if(sp&&WX.map)WX.map.setView([sp.lat,sp.lon],7)};
