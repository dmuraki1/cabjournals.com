"use strict";
// CAB Limits hunt forecast: data pulls, storage and screens. Scoring lives in core.js.
const $=id=>document.getElementById(id);
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
const KEY="cabhunt1";
// A sign-in link from the member email lands here with the session in the page address. Take it before the spot
// address replaces it; members.js finishes the sign-in.
const AUTH_HASH=/access_token=/.test(location.hash)?location.hash.slice(1):null;
if(AUTH_HASH)history.replaceState(null,"",location.pathname+location.search);
const blank=()=>({spots:[],active:null,reports:{},log:{},scores:{},last:{},cams:{}});
let S=blank();
try{const j=JSON.parse(localStorage.getItem(KEY)||"null");if(j&&Array.isArray(j.spots))S=Object.assign(blank(),j)}catch(e){}
// The active spot also rides in the page address (#spot=lat,lon,name). The part after # never leaves the phone,
// and it brings the spot back when the phone's browser storage is empty: private tabs, links opened inside another
// app, Safari vs home-screen copies, or iOS clearing site data.
const spotHash=sp=>sp?"#spot="+sp.lat.toFixed(5)+","+sp.lon.toFixed(5)+","+encodeURIComponent(sp.name):"";
const setHash=()=>{try{const sp=S.spots.find(s=>s.id===S.active), h=spotHash(sp);
  if(location.hash!==h)history.replaceState(null,"",location.pathname+location.search+h)}catch(e){}};
(function fromHash(){const m=/^#spot=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),?(.*)$/.exec(location.hash||"");if(!m)return;
  const lat=+m[1],lon=+m[2];let name="My blind";try{name=decodeURIComponent(m[3])||name}catch(e){}
  if(!(lat>17&&lat<72&&lon<-64&&lon>-180))return;
  let sp=S.spots.find(s=>Math.abs(s.lat-lat)<1e-4&&Math.abs(s.lon-lon)<1e-4);
  if(!sp){sp={id:"s"+Date.now().toString(36),name:name.slice(0,60),lat,lon};S.spots.push(sp)}
  S.active=sp.id;try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}})();
try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{})}catch(e){}
const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){};setHash()};
const spot=()=>S.spots.find(s=>s.id===S.active)||null;
const todayIn=tz=>{try{return new Date().toLocaleDateString("en-CA",tz?{timeZone:tz}:undefined)}catch(e){return new Date().toLocaleDateString("en-CA")}};
const fmtTime=(d,tz)=>{try{return new Date(d).toLocaleString([], {weekday:"short",hour:"numeric",minute:"2-digit",timeZone:tz||undefined})}catch(e){return ""}};
const hr12=h=>(h%12||12)+(h<12?"a":"p");

// ---------- data ----------
async function getJSON(url,ms){
  const c=new AbortController(), t=setTimeout(()=>c.abort(),ms||15000);
  try{const r=await fetch(url,{signal:c.signal,headers:{Accept:"application/geo+json, application/json"}});if(!r.ok)throw new Error(r.status+" "+url.split("?")[0]);return await r.json()}
  finally{clearTimeout(t)}
}
// Model data: 14 days back for the storm cycle, 7 ahead. Also the backup when the Weather Service is unreachable.
async function fetchModel(lat,lon){
  const j=await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,dew_point_2m,pressure_msl,wind_speed_10m,wind_gusts_10m,wind_direction_10m,visibility,cloud_cover,weather_code,precipitation&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&past_days=14&forecast_days=7`);
  const h=j.hourly, rows=h.time.map((t,i)=>({t:t.slice(0,13),temp:h.temperature_2m[i],dew:h.dew_point_2m[i],p:h.pressure_msl[i],wind:h.wind_speed_10m[i],gust:h.wind_gusts_10m[i],dir:h.wind_direction_10m[i],vis:h.visibility[i],cloud:h.cloud_cover[i],code:h.weather_code[i],rain:h.precipitation[i],windSrc:"model"}));
  return {rows,tz:j.timezone};
}
async function fetchNorth(lat,lon){ // nightly lows about 275 miles north: freeze-up there pushes birds down
  const j=await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${Math.min(lat+4,70).toFixed(3)}&longitude=${lon}&daily=temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&past_days=5&forecast_days=7`);
  const o={};j.daily.time.forEach((t,i)=>o[t]=j.daily.temperature_2m_min[i]);return o;
}
// National Weather Service, read directly: the forecast grid for the pin, fog alerts, and the nearest station's live reading.
async function fetchNws(lat,lon){
  const p=(await getJSON(`https://api.weather.gov/points/${lat},${lon}`)).properties;
  const out={tz:p.timeZone,office:p.gridId,place:p.relativeLocation&&p.relativeLocation.properties?`${p.relativeLocation.properties.city}, ${p.relativeLocation.properties.state}`:""};
  const jobs=[
    getJSON(p.forecastGridData,20000).then(g=>{out.grid=g.properties;out.issued=g.properties.updateTime}),
    getJSON(`https://api.weather.gov/alerts/active?point=${lat},${lon}`).then(a=>{out.alerts={};
      for(const f of a.features||[]){const pr=f.properties;if(!/Fog/i.test(pr.event))continue;
        const s=new Date(pr.onset||pr.effective), e=new Date(pr.ends||pr.expires);
        for(let t=+s,n=0;t<=+e&&n<240;t+=36e5,n++){const d=new Date(t).toLocaleDateString("en-CA",{timeZone:p.timeZone});out.alerts[d]={event:pr.event,dense:/Dense/i.test(pr.event)}}}}),
    getJSON(p.observationStations).then(async st=>{
      for(const f of (st.features||[]).slice(0,3)){ // nearest station first; skip one that is not reporting wind
        try{const o=(await getJSON(`https://api.weather.gov/stations/${f.properties.stationIdentifier}/observations/latest`)).properties;
          if(o.windSpeed&&o.windSpeed.value!=null){out.obs={id:f.properties.stationIdentifier,name:f.properties.name,at:o.timestamp,
            wind:toMph(o.windSpeed.value,o.windSpeed.unitCode),gust:o.windGust&&o.windGust.value!=null?toMph(o.windGust.value,o.windGust.unitCode):null,
            dir:o.windDirection?o.windDirection.value:null,text:o.textDescription||"",visMi:o.visibility&&o.visibility.value!=null?o.visibility.value/1609:null,
            tempF:o.temperature&&o.temperature.value!=null?o.temperature.value*9/5+32:null};break}}catch(e){}}})
  ];
  await Promise.allSettled(jobs);
  return out;
}

// ---------- forecast ----------
let RES=null, SEL=0, BUSY=false;
async function run(){
  const sp=spot(); if(!sp||BUSY)return; BUSY=true;
  const st=$("status"); st.className="status"; st.textContent="Pulling the Weather Service forecast for "+sp.name+"...";
  const lat=sp.lat.toFixed(4), lon=sp.lon.toFixed(4);
  try{
    const [mR,nR,wR]=await Promise.allSettled([fetchModel(lat,lon),fetchNorth(sp.lat,lon),fetchNws(lat,lon)]);
    if(mR.status!=="fulfilled")throw new Error("no model data");
    const nws=wR.status==="fulfilled"?wR.value:null, north=nR.status==="fulfilled"?nR.value:{};
    const tz=mR.value.tz||(nws&&nws.tz);
    const rows=mergeNws(mR.value.rows,nws&&nws.grid,tz), wx=buildDays(rows);
    const dates=Object.keys(wx).sort(), today=todayIn(tz), late=+localKey(new Date(),tz).slice(11,13)>=12; // after noon the morning is over: start with tomorrow
    const i0=Math.max(1,dates.indexOf(today)+(late?1:0));
    const rep=S.reports[sp.id]||null, days=[];
    let pool=null; try{pool=typeof memberPool==="function"?await memberPool(sp,today):null}catch(e){} // other members' reports around this spot, zones only
    for(const d of dates.slice(i0,i0+5)){const r=scoreDay(d,wx,north,rep,nws&&nws.alerts,pool);
      days.push({date:r.date,score:r.score,weatherOnly:r.weatherOnly,low:r.low,high:r.high,note:r.note,coverage:r.coverage,
        f:Object.fromEntries(Object.keys(WEIGHTS).map(k=>[k,r.f[k]?{s:r.f[k].s,why:r.f[k].why}:null])),
        wind:r.m.wind,gust:r.m.gust,dir:r.m.dir,windSrc:r.m.windSrc,fog:r.m.fogRisk?r.m.fogRisk.lvl:"",
        hours:r.m.hours.map(h=>({h:+h.t.slice(11,13),w:h.wind,g:h.gust,d:h.dir}))});
      (S.scores[sp.id]=S.scores[sp.id]||{})[r.date]=r.score}
    RES={at:Date.now(),tz,days,obs:nws&&nws.obs||null,nws:nws?{office:nws.office,issued:nws.issued,place:nws.place,ok:!!nws.grid}:null,spotId:sp.id};
    S.last[sp.id]=RES; persist(); SEL=0; st.textContent=""; render(); if(FOG.times.length&&!FOG.timer)fogShow(FOG.times[FOG.times.length-1]);
  }catch(e){
    st.className="status err";
    const old=S.last[sp.id];
    if(old){RES=old;st.textContent="No signal. Showing the forecast pulled "+fmtTime(old.at,old.tz)+".";render()}
    else st.textContent="Could not reach the weather service. Check your signal and try again.";
  }finally{BUSY=false}
}
const arrow=deg=>{ // points the way the wind is blowing toward
  const s=document.createElementNS("http://www.w3.org/2000/svg","svg");s.setAttribute("viewBox","0 0 16 16");s.setAttribute("class","ar");s.setAttribute("aria-hidden","true");
  const p=document.createElementNS("http://www.w3.org/2000/svg","path");p.setAttribute("d","M8 14 L3.5 4.5 L8 6.5 L12.5 4.5 Z");p.setAttribute("fill","currentColor");
  p.setAttribute("transform",`rotate(${Math.round(deg||0)} 8 8)`);s.appendChild(p);return s};
function render(){
  const sp=spot(); $("spotName").textContent=sp?sp.name:"Pick a spot";
  $("welcome").hidden=!!sp; $("fogP").hidden=!sp;
  const has=!!(RES&&sp&&RES.spotId===sp.id);
  for(const id of ["dayP","nowP","repP"])$(id).hidden=!has;
  const box=$("days"); box.textContent=""; $("src").textContent="";
  if(!has)return;
  const k=bpgFactor(S.log[sp.id]);
  RES.days.forEach((r,i)=>{
    const b=el("button","day"); b.type="button"; b.setAttribute("aria-pressed",i===SEL);
    const dd=new Date(r.date+"T12:00"), g=grade(r.score);
    b.append(el("span","d",i===0&&r.date===todayIn(RES.tz)?"Today":dd.toLocaleDateString([], {weekday:"short",month:"numeric",day:"numeric"})),
      el("span","sc",bpg(r.score,k.k).toFixed(1)),el("span","rg",r.weatherOnly?"birds a gun, weather only":r.low!=null?`birds a gun, could run ${bpg(r.low,k.k).toFixed(1)} to ${bpg(r.high,k.k).toFixed(1)}`:"birds a gun"),
      el("span","pill "+g[1],g[0].split(".")[0]),
      el("span","w",`${compass(r.dir)} ${Math.round(r.wind)} mph${r.gust>r.wind+2?`, gusts ${Math.round(r.gust)}`:""}`),
      el("span","fg",r.fog?`Fog risk ${r.fog}`:""));
    b.onclick=()=>{SEL=i;render()}; box.appendChild(b);
  });
  const r=RES.days[SEL]||RES.days[0], dd=new Date(r.date+"T12:00");
  $("dayH").textContent=dd.toLocaleDateString([], {weekday:"long",month:"long",day:"numeric"})+": "+grade(r.score)[0];
  $("daySum").textContent=`About ${bpg(r.score,k.k).toFixed(1)} birds a gun, 6 AM to noon. ${r.note||""}`.trim();
  const hb=$("hours"); hb.textContent="";
  const top=Math.max(15,...r.hours.map(h=>Math.max(h.w||0,h.g||0)));
  for(const h of r.hours){const c=el("div","hr"+(h.h<6?" out":"")+((h.w||0)<6?" lt":""));
    const col=el("div","col"), gu=el("i","gu"), ba=el("i");
    gu.style.height=Math.round(100*(h.g||0)/top)+"%"; ba.style.height=Math.max(2,Math.round(100*(h.w||0)/top))+"%"; col.append(gu,ba);
    c.append(el("span","mph",Math.round(h.w||0)),col,arrow((h.d||0)+180),el("span","t",hr12(h.h))); c.title=`${hr12(h.h)}: ${Math.round(h.w||0)} mph from the ${compass(h.d||0)}, gusts ${Math.round(h.g||0)}`; hb.appendChild(c)}
  $("hoursCap").textContent=`Miles per hour, 5 AM to noon. Solid bar is steady wind, faded bar is gusts, the arrow shows where the wind is headed. Source: ${r.windSrc==="nws"?"National Weather Service forecast grid":"model backup, the Weather Service grid did not load"}.`;
  const fb=$("factors"); fb.textContent="";
  for(const key of Object.keys(WEIGHTS).sort((a,b)=>WEIGHTS[b]-WEIGHTS[a])){const f=r.f[key], row=el("div","factor"+(f?"":" na"));
    const bar=el("div","fb"), fill=el("i"); fill.style.width=(f?Math.round(f.s*100):0)+"%"; bar.appendChild(fill);
    row.append(el("span","fn",NAMES[key]),el("span","fw",f?`${Math.round(f.s*WEIGHTS[key])} of ${WEIGHTS[key]}`:"no data"),bar,
      el("p","why",f?f.why:key==="local"?"No report yet from you or from members near this spot. Add what you are seeing below and the score sharpens.":"Not available for this pull."));
    fb.appendChild(row)}
  $("cover").textContent=r.f.local?`${r.coverage} of 74 points of the model ran.`:`Weather-only score. Without a bird report the forecast only knows the morning, not how many birds are around, so it assumes average birds and tops out at ${bpg(WEATHER_ONLY_CAP,k.k).toFixed(1)} birds a gun here. Add what you are seeing below to unlock the top of the scale.`;
  const nb=$("now"); nb.textContent="";
  if(RES.obs){const o=RES.obs;
    nb.append(el("span","big",`${Math.round(o.wind)} mph`),el("span",null,`from the ${o.dir!=null?compass(o.dir):"?"}${o.gust?`, gusts ${Math.round(o.gust)}`:""}`),
      el("span","meta",`Measured at ${o.name} (${o.id}), ${fmtTime(o.at,RES.tz)}.${o.text?" "+o.text+".":""}${o.visMi!=null?` Visibility ${o.visMi>=9.5?"10+":o.visMi.toFixed(1)} mi.`:""}${o.tempF!=null?` ${Math.round(o.tempF)}°F.`:""}`))}
  else nb.append(el("span","meta","No nearby Weather Service station reported wind on this pull."));
  const rep=S.reports[sp.id]; $("repLvl").value=rep?rep.lvl:""; $("repDate").value=rep?rep.d:todayIn(RES.tz);
  $("src").textContent=(RES.nws&&RES.nws.ok?`Wind, sky and fog: National Weather Service ${RES.nws.office} forecast grid${RES.nws.place?" near "+RES.nws.place:""}, issued ${fmtTime(RES.nws.issued,RES.tz)}. `:"The Weather Service did not answer, so wind is from the model backup. ")+`Storm history and pressure: Open-Meteo. Pulled ${fmtTime(RES.at,RES.tz)}.`;
}
$("repSave").onclick=()=>{const sp=spot();if(!sp)return;const lvl=$("repLvl").value,d=$("repDate").value||todayIn(RES&&RES.tz);
  if(lvl)S.reports[sp.id]={lvl,d};else delete S.reports[sp.id]; persist();
  $("repMsg").textContent=lvl?"Saved. Rescoring...":"Report cleared. Rescoring..."; run().then(()=>{$("repMsg").textContent=lvl?"Report saved and scores updated.":"Report cleared."})};

// ---------- fog right now: GOES GeoColor map, nearby stations, road cameras ----------
const GIBS="https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
const gibsUrl=(sat,time)=>`${GIBS}GOES-${sat}_ABI_GeoColor/default/${time}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`;
let FOG={spot:null,at:0,map:null,dot:null,layers:{},times:[],timer:null,sat:"West",busy:false};
function tileXY(lat,lon,z){const n=2**z, x=Math.floor((lon+180)/360*n), r=lat*Math.PI/180, y=Math.floor((1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*n);return {x,y}}
function probe(url,ms){return new Promise(res=>{const im=new Image(), t=setTimeout(()=>{im.src="";res(false)},ms);im.onload=()=>{clearTimeout(t);res(true)};im.onerror=()=>{clearTimeout(t);res(false)};im.src=url})}
async function latestFrame(sat,lat,lon){ // ask for the last two hours of frames at once and keep the newest that exists
  const {x,y}=tileXY(lat,lon,7), cand=gibsTimes(Date.now(),13);
  const ok=await Promise.all(cand.map(t=>probe(gibsUrl(sat,t).replace("{z}/{y}/{x}",`7/${y}/${x}`),12000)));
  const i=ok.indexOf(true);return i<0?null:cand[i]}
const fogClock=iso=>{const d=new Date(iso), ago=Math.round((Date.now()-d)/6e4);
  return d.toLocaleTimeString([], {hour:"numeric",minute:"2-digit",timeZone:(RES&&RES.spotId===S.active&&RES.tz)||undefined})+` (${ago<90?ago+" min":Math.floor(ago/60)+" hr "+(ago%60)+" min"} ago)`};
function fogLayer(t){if(!FOG.layers[t])FOG.layers[t]=L.tileLayer(gibsUrl(FOG.sat,t),{maxNativeZoom:7,maxZoom:11,minZoom:4,opacity:0,
  attribution:`Satellite: GOES-${FOG.sat} GeoColor, CIRA/NOAA, via NASA GIBS`}).addTo(FOG.map);return FOG.layers[t]}
function fogShow(t){for(const k in FOG.layers)FOG.layers[k].setOpacity(k===t?.82:0);$("fogTime").textContent=`GOES-${FOG.sat} picture from ${fogClock(t)}.`}
function fogStop(){if(FOG.timer){clearInterval(FOG.timer);FOG.timer=null}$("fogPlay").textContent="Play last 2 hours";$("fogPlay").setAttribute("aria-pressed","false");if(FOG.times.length)fogShow(FOG.times[FOG.times.length-1])}
$("fogPlay").onclick=()=>{if(!FOG.map||!FOG.times.length)return; if(FOG.timer){fogStop();return}
  FOG.times.forEach(fogLayer); let i=0; $("fogPlay").textContent="Stop"; $("fogPlay").setAttribute("aria-pressed","true");
  const step=()=>{fogShow(FOG.times[i%FOG.times.length]);i++;if(i>=FOG.times.length*3)fogStop()}; step(); FOG.timer=setInterval(step,700)};
function fogMapInit(sp){
  if(!window.L){$("fogTime").textContent="The map did not load. Check your signal.";return false}
  if(!FOG.map){FOG.map=L.map("fogMap",{zoomControl:true,attributionControl:true,scrollWheelZoom:false,minZoom:4,maxZoom:11});
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:11,attribution:"&copy; OpenStreetMap contributors"}).addTo(FOG.map)} // shows faintly through the satellite for town names
  for(const k in FOG.layers)FOG.map.removeLayer(FOG.layers[k]); FOG.layers={}; FOG.times=[];
  FOG.map.setView([sp.lat,sp.lon],7);
  if(FOG.dot)FOG.dot.setLatLng([sp.lat,sp.lon]);else FOG.dot=L.marker([sp.lat,sp.lon],{interactive:false,icon:L.divIcon({className:"",html:'<div class="pin"></div>',iconSize:[22,22],iconAnchor:[11,11]})}).addTo(FOG.map);
  setTimeout(()=>FOG.map.invalidateSize(),50); return true}
async function fogStations(lat,lon,tz){
  const p=(await getJSON(`https://api.weather.gov/points/${lat},${lon}`)).properties;
  const st=((await getJSON(p.observationStations)).features||[]).slice(0,6);
  const rows=await Promise.all(st.map(async f=>{try{const o=(await getJSON(`https://api.weather.gov/stations/${f.properties.stationIdentifier}/observations/latest`)).properties;
    const [slon,slat]=f.geometry.coordinates, age=(Date.now()-new Date(o.timestamp))/36e5; if(age>3)return null; // skip stale readings
    return {id:f.properties.stationIdentifier,name:f.properties.name.replace(/,.*$/,"").replace(/\b(Airport|Municipal|Regional|County)\b/g,"").replace(/\s+/g," ").trim(),
      elevFt:f.properties.elevation&&f.properties.elevation.value!=null?Math.round(f.properties.elevation.value*3.281):null,
      mi:milesBetween(+lat,+lon,slat,slon),at:o.timestamp,visMi:o.visibility&&o.visibility.value!=null?o.visibility.value/1609:null,
      ceil:ceilingFt(o.cloudLayers),tempF:o.temperature&&o.temperature.value!=null?Math.round(o.temperature.value*9/5+32):null,text:o.textDescription||""}}catch(e){return null}}));
  return rows.filter(Boolean)}
function fogTable(rows){const t=$("fogObs"); t.textContent="";
  if(!rows.length){$("fogSum").textContent="No nearby Weather Service station has reported in the last 3 hours.";return}
  const r=fogRead(rows); $("fogSum").textContent=r?r.text:"None of these stations measures visibility or cloud height, so use the satellite map for fog here.";
  const hd=el("tr");["Station","Miles","Elev.","Visibility","Ceiling","Temp"].forEach(x=>hd.appendChild(el("th",null,x)));t.appendChild(hd);
  for(const s of rows){const tr=el("tr");
    [s.name,Math.round(s.mi),s.elevFt!=null?s.elevFt.toLocaleString()+" ft":"",s.visMi==null?"":s.visMi>=9.5?"10+ mi":(s.visMi<1?s.visMi.toFixed(2):s.visMi.toFixed(1))+" mi",
     s.ceil==null?"none":s.ceil.toLocaleString()+" ft",s.tempF!=null?s.tempF+"°F":""].forEach(v=>tr.appendChild(el("td",null,v)));
    tr.title=`${s.id}: ${s.text}, ${fmtTime(s.at,RES&&RES.tz)}`; t.appendChild(tr)}}
// Caltrans cameras (California only). The nearest few are found once per spot and kept on the phone for a week.
const inCA=(lat,lon)=>lat>32.4&&lat<42.1&&lon>-124.6&&lon<-114;
async function fogCams(sp){
  S.cams=S.cams||{}; const c=S.cams[sp.id];
  if(c&&c.lat===sp.lat&&c.lon===sp.lon&&Date.now()-c.at<7*864e5)return c.list;
  const all=[]; await Promise.all(Array.from({length:12},(_,i)=>i+1).map(async d=>{const dd=String(d).padStart(2,"0");
    try{const j=await getJSON(`https://cwwp2.dot.ca.gov/data/d${d}/cctv/cctvStatusD${dd}.json`,20000);
      for(const r of j.data||[]){const x=r.cctv;if(!x||x.inService!=="true")continue;const u=x.imageData&&x.imageData.static&&x.imageData.static.currentImageURL;
        if(!u||!/^https?:/.test(u))continue;all.push({lat:+x.location.latitude,lon:+x.location.longitude,name:x.location.locationName,url:u.replace(/^http:/,"https:")})}}catch(e){}}));
  if(!all.length)throw new Error("no camera list");
  const list=nearest(all,sp.lat,sp.lon,3,30); S.cams[sp.id]={lat:sp.lat,lon:sp.lon,at:Date.now(),list}; persist(); return list}
function fogCamsShow(list,err){const box=$("cams"); box.textContent=""; $("camsBox").hidden=false;
  if(err){$("camCap").textContent="Caltrans cameras did not load. Try QuickMap below.";return}
  if(!list.length){$("camCap").textContent="No Caltrans camera within 30 miles of your spot.";return}
  for(const c of list){const f=el("figure"), im=el("img"), a=el("a",null,"open");im.alt="Caltrans camera "+c.name;im.loading="lazy";im.src=c.url+"?t="+Math.floor(Date.now()/6e4);
    im.onerror=()=>{f.hidden=true}; a.href=c.url; a.target="_blank"; a.rel="noopener";
    const cap=el("figcaption",null,`${c.name}, ${Math.round(c.mi)} mi away. `); cap.appendChild(a); f.append(im,cap); box.appendChild(f)}
  $("camCap").textContent="Caltrans highway cameras, refreshed every few minutes. Dark before first light."}
async function fogRun(force){
  const sp=spot(); if(!sp||FOG.busy)return; const same=FOG.spot===sp.id+":"+sp.lat+","+sp.lon;
  if(same&&!force&&Date.now()-FOG.at<8*6e4)return;
  FOG.busy=true; FOG.spot=sp.id+":"+sp.lat+","+sp.lon; FOG.at=Date.now(); fogStop();
  const lat=sp.lat.toFixed(4), lon=sp.lon.toFixed(4), ss=starSector(sp.lat,sp.lon);
  $("fogLinks").innerHTML=""; const lk=(t,u)=>{const a=el("a",null,t);a.href=u;a.target="_blank";a.rel="noopener";$("fogLinks").appendChild(a)};
  lk("Live loop, about 10 min behind (NOAA)",`https://www.star.nesdis.noaa.gov/goes/sector_band.php?sat=${ss.sat}&sector=${ss.sec}&band=GEOCOLOR&length=24`);
  lk("Ceiling and visibility map","https://aviationweather.gov/gfa/#ceil");
  if(inCA(sp.lat,sp.lon))lk("Caltrans QuickMap","https://quickmap.dot.ca.gov/");
  try{
    if(!same||!FOG.map){FOG.sat=goesSat(sp.lon); if(!fogMapInit(sp))return}
    $("fogTime").textContent="Finding the newest satellite picture..."; $("fogPlay").disabled=true;
    const jobs=[latestFrame(FOG.sat,sp.lat,sp.lon).then(t=>{if(!t){$("fogTime").textContent="The satellite picture did not load. Check your signal and reopen the app.";return}
        FOG.times=loopTimes(t,12); fogLayer(t); fogShow(t); $("fogPlay").disabled=false}),
      fogStations(lat,lon).then(fogTable).catch(()=>{$("fogSum").textContent="Weather Service stations did not answer."})];
    if(inCA(sp.lat,sp.lon))jobs.push(fogCams(sp).then(l=>fogCamsShow(l)).catch(()=>fogCamsShow([],true)));else $("camsBox").hidden=true;
    await Promise.allSettled(jobs);
  }finally{FOG.busy=false}
}

// ---------- tabs ----------
function show(v){for(const s of document.querySelectorAll(".view"))s.hidden=s.id!=="v-"+v;
  for(const b of document.querySelectorAll(".tabs button"))b.dataset.v===v?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current");
  window.scrollTo(0,0); if(v==="forecast"&&spot())fogRun(); if(v==="spots")initMap(); if(v==="log")renderLog(); if(v==="birds"&&typeof renderAccount==="function"){renderAccount();memRun()}}
for(const b of document.querySelectorAll(".tabs button"))b.onclick=()=>show(b.dataset.v);
$("spotBtn").onclick=()=>show("spots"); $("startBtn").onclick=()=>show("spots");

// ---------- spots and map ----------
let MAP=null, PIN=null, PICK=null, SAT=null, STREET=null, satOn=true;
function setPick(lat,lon){PICK={lat,lon};
  if(MAP&&window.L){if(PIN)PIN.setLatLng([lat,lon]);else PIN=L.marker([lat,lon],{icon:L.divIcon({className:"",html:'<div class="pin"></div>',iconSize:[22,22],iconAnchor:[11,11]})}).addTo(MAP)}
  $("pinTxt").textContent=`Pin at ${lat.toFixed(4)}, ${lon.toFixed(4)}.`}
function initMap(){
  renderSpots();
  if(!window.L){$("pinTxt").textContent="The map did not load. Check your signal, then reopen this tab.";return}
  if(MAP){setTimeout(()=>MAP.invalidateSize(),50);return}
  const sp=spot();
  MAP=L.map("map",{zoomControl:true,attributionControl:true,minZoom:3}).setView(sp?[sp.lat,sp.lon]:[39.5,-98.35],sp?14:4);
  SAT=L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",{maxNativeZoom:16,maxZoom:18,attribution:"Imagery: USGS The National Map"});
  STREET=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:"&copy; OpenStreetMap contributors"});
  SAT.addTo(MAP);
  let bad=0; SAT.on("tileerror",()=>{if(++bad===4&&satOn)$("layerBtn").click()}); // satellite source down: fall back to the street map
  MAP.on("click",e=>setPick(e.latlng.lat,e.latlng.lng));
  if(sp){setPick(sp.lat,sp.lon);$("spotInput").value=sp.name}
  setTimeout(()=>MAP.invalidateSize(),50);
}
$("layerBtn").onclick=()=>{if(!MAP)return;satOn=!satOn;MAP.removeLayer(satOn?STREET:SAT);(satOn?SAT:STREET).addTo(MAP);$("layerBtn").textContent=satOn?"Street map":"Satellite"};
$("locBtn").onclick=()=>{const m=$("spotMsg");
  if(!navigator.geolocation){m.textContent="This phone will not share location. Tap the map instead.";return}
  m.textContent="Finding you...";
  navigator.geolocation.getCurrentPosition(p=>{m.textContent="";if(MAP)MAP.setView([p.coords.latitude,p.coords.longitude],15);setPick(p.coords.latitude,p.coords.longitude)},
    ()=>{m.textContent="Location is off for this page. Tap the map to drop the pin instead."},{enableHighAccuracy:true,timeout:12000})};
$("spotSave").onclick=()=>{const m=$("spotMsg"), name=$("spotInput").value.trim()||"My blind";
  if(!PICK){m.textContent="Tap the map to drop a pin first.";return}
  if(PICK.lat<17||PICK.lat>72||PICK.lon>-64||PICK.lon<-180){m.textContent="That pin is outside National Weather Service coverage. Pick a spot in the United States.";return}
  let sp=S.spots.find(s=>s.name.toLowerCase()===name.toLowerCase());
  if(sp){sp.lat=PICK.lat;sp.lon=PICK.lon;delete S.last[sp.id]}else{sp={id:"s"+Date.now().toString(36),name,lat:PICK.lat,lon:PICK.lon};S.spots.push(sp)}
  S.active=sp.id; persist(); if(typeof cloudSpotSaved==="function")cloudSpotSaved(sp).then(persist); RES=null; m.textContent=""; render(); show("forecast"); run()};
function renderSpots(){const ul=$("spotList"); ul.textContent=""; $("savedP").hidden=!S.spots.length;
  for(const s of S.spots){const li=el("li"), nm=el("span","nm",s.name), acts=el("span","acts");
    nm.appendChild(el("small",null,s.id===S.active?"Showing now":`${s.lat.toFixed(3)}, ${s.lon.toFixed(3)}`));
    const use=el("button","btn ghost","Show"); use.type="button"; use.onclick=()=>{S.active=s.id;persist();RES=S.last[s.id]||null;render();show("forecast");run()};
    const del=el("button","btn danger","Remove"); del.type="button";
    del.onclick=()=>{if(del.dataset.sure!=="1"){del.dataset.sure="1";del.textContent="Tap again to remove";return}
      if(typeof cloudSpotRemoved==="function")cloudSpotRemoved(s); S.spots=S.spots.filter(x=>x.id!==s.id);for(const k of ["reports","log","scores","last","cams"])if(S[k])delete S[k][s.id];
      if(S.active===s.id){S.active=S.spots[0]?S.spots[0].id:null;RES=S.active?S.last[S.active]||null:null}
      persist();renderSpots();render();if(S.active)run()};
    acts.append(use,del); li.append(nm,acts); ul.appendChild(li)}}

// ---------- hunt log ----------
function renderLog(){const sp=spot(), t=$("lgTable"); t.textContent="";
  if(!$("lgDate").value)$("lgDate").value=todayIn(RES&&RES.tz);
  if(!sp){$("lgSum").textContent="Pick a spot first. Each spot keeps its own log.";return}
  const l=(S.log[sp.id]||[]).slice().sort((a,b)=>b.date.localeCompare(a.date)), k=bpgFactor(l);
  $("lgSum").textContent=l.length?`${l.length} hunt${l.length>1?"s":""} logged at ${sp.name}. A top-end morning here is worth about ${k.k.toFixed(1)} birds a gun${k.n<3?", still mostly the starting estimate":""}.`:`No hunts logged at ${sp.name} yet.`;
  if(!l.length)return;
  const hd=el("tr");["Date","Forecast","Guns","Ducks","Per gun","Notes"].forEach(x=>hd.appendChild(el("th",null,x)));t.appendChild(hd);
  for(const e of l){const tr=el("tr");[e.date.slice(5).replace("-","/"),e.score?bpg(e.score,k.k).toFixed(1):"",e.guns,e.birds,(e.birds/e.guns).toFixed(1),e.notes||""].forEach(v=>tr.appendChild(el("td",null,v)));t.appendChild(tr)}}
$("lgAdd").onclick=async()=>{const sp=spot(), m=$("lgMsg"); if(!sp){m.textContent="Pick a spot first.";return}
  const date=$("lgDate").value, guns=Math.max(1,+$("lgGuns").value||1), birds=+$("lgBirds").value;
  if(!date||$("lgBirds").value===""||birds<0){m.textContent="Enter the date and how many ducks you bagged.";return}
  const score=(S.scores[sp.id]||{})[date]||0; // the forecast on file for that morning tunes birds per gun
  const l=(S.log[sp.id]||[]).filter(x=>x.date!==date); l.push({date,guns,birds,score,notes:$("lgNotes").value.trim()}); S.log[sp.id]=l; persist();
  m.textContent=score?"Saved.":"Saved. No forecast on file for that date, so it will not tune the birds per gun estimate.";
  $("lgBirds").value="";$("lgNotes").value="";renderLog();render();
  if(typeof member==="function"&&member()&&$("lgShare").checked){m.textContent+=" Sharing...";const x=await shareHunt(sp,date,guns,birds);m.textContent=m.textContent.replace(" Sharing...","")+x}};

// ---------- install ----------
let deferred=null;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferred=e;$("installBtn").hidden=false});
$("installBtn").onclick=async()=>{if(!deferred)return;deferred.prompt();try{await deferred.userChoice}catch(e){}deferred=null;$("installBtn").hidden=true};
// Updates: check for a new version on open and every time the app comes back to the front. When a new version takes over, reload
// right away unless the hunter is typing, in which case reload the next time the app is reopened.
let SWREG=null, STALE=false;
if("serviceWorker" in navigator&&location.protocol==="https:"){
  const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(r=>{SWREG=r;r.update().catch(()=>{})}).catch(()=>{});
  navigator.serviceWorker.addEventListener("controllerchange",()=>{if(!had)return;
    const typing=document.activeElement&&/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
    if(document.hidden||typing)STALE=true;else location.reload()});
}
if(window.caches)caches.keys().then(ks=>{const v=ks.find(k=>/^cabhunt-v/.test(k));if(v)$("appVer").textContent="App version "+v.slice(9)+"."}).catch(()=>{});

// ---------- boot ----------
setHash();
if(spot()&&S.last[S.active])RES=S.last[S.active];
render();
if(spot()){run();fogRun()}
document.addEventListener("visibilitychange",()=>{if(document.hidden)return; if(STALE){location.reload();return}
  if(SWREG)SWREG.update().catch(()=>{}); if(spot()&&!$("v-forecast").hidden)fogRun();
  if(spot()&&(!RES||Date.now()-RES.at>30*60000))run()});
