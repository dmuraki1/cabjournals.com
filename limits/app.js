"use strict";
// CAB Limits hunt forecast: data pulls, storage and screens. Scoring lives in core.js.
const $=id=>document.getElementById(id);
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
const KEY="cabhunt1";
// A sign-in link from the member email lands here with the session in the page address. Take it before the spot
// address replaces it; members.js finishes the sign-in.
const AUTH_HASH=/access_token=/.test(location.hash)?location.hash.slice(1):null;
const AUTH_ERR=!AUTH_HASH&&/(^#|&)error_code=/.test(location.hash); // an emailed link that had expired or was already used
if(AUTH_HASH||AUTH_ERR)history.replaceState(null,"",location.pathname+location.search);
const blank=()=>({spots:[],active:null,reports:{},log:{},scores:{},conds:{},wx:{},prefs:{},last:{},cams:{},weights:null});
let S=blank(), LGED=null, LGSP=null; // LGED, LGSP: date and spot id of the logged hunt being edited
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
const persist=()=>{try{if(typeof stampChanges==="function")stampChanges()}catch(e){};try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){};setHash()}; // stampChanges (members.js) notes what changed, for the account copy
const spot=()=>S.spots.find(s=>s.id===S.active)||null;
const todayIn=tz=>{try{return new Date().toLocaleDateString("en-CA",tz?{timeZone:tz}:undefined)}catch(e){return new Date().toLocaleDateString("en-CA")}};
const fmtTime=(d,tz)=>{try{return new Date(d).toLocaleString([], {weekday:"short",hour:"numeric",minute:"2-digit",timeZone:tz||undefined})}catch(e){return ""}};
const hr12=h=>(h%12||12)+(h<12?"a":"p");

// Weather feeds (getJSON, fetchModel, fetchNorth, fetchNws) live in feeds.js.

// ---------- forecast ----------
let RES=null, SEL=0, BUSY=false, OPEN=false; // OPEN: the tapped day's weather panel is showing under the day strip
async function run(){
  const sp=spot(); if(!sp||BUSY)return; BUSY=true;
  const st=$("status"); st.className="status"; st.textContent="Pulling the Weather Service forecast for "+sp.name+"...";
  const lat=sp.lat.toFixed(4), lon=sp.lon.toFixed(4);
  try{
    const [mR,nR,wR]=await Promise.allSettled([fetchModel(lat,lon),fetchNorth(sp.lat,lon),fetchNws(lat,lon)]);
    if(mR.status!=="fulfilled")throw new Error("no model data");
    const nws=wR.status==="fulfilled"?wR.value:null, north=nR.status==="fulfilled"?nR.value:{};
    const rep=S.reports[sp.id]||null, tz0=mR.value.tz||(nws&&nws.tz);
    let pool=null; try{pool=typeof memberPool==="function"?await memberPool(sp,todayIn(tz0)):null}catch(e){} // other members' reports around this spot, zones only
    const {tz,days,next}=forecastDays(mR.value,nws,north,rep,pool,Date.now(),S.prefs[sp.id],S.weights); // the next five mornings, scored in core.js with this spot's settings
    for(const r of days){(S.scores[sp.id]=S.scores[sp.id]||{})[r.date]=r.score;if(r.c)(S.conds[sp.id]=S.conds[sp.id]||{})[r.date]=r.c;const w=r.wx;if(w)(S.wx[sp.id]=S.wx[sp.id]||{})[r.date]=w}
    RES={at:Date.now(),tz,days,next,obs:nws&&nws.obs||null,nws:nws?{office:nws.office,issued:nws.issued,place:nws.place,ok:!!nws.grid}:null,spotId:sp.id};
    S.last[sp.id]=RES; persist(); SEL=0; st.textContent=""; render(); if(window.cabNative)cabNative.forecast(sp,RES); if(FOG.times.length&&!FOG.timer)fogShow(FOG.times[FOG.times.length-1]);
  }catch(e){
    st.className="status err";
    const old=S.last[sp.id];
    if(old){RES=old;st.textContent="No signal. Showing the forecast pulled "+fmtTime(old.at,old.tz)+".";render()}
    else st.textContent="Could not reach the weather service. Check your signal and try again.";
  }finally{BUSY=false}
}
const arrow=deg=>{ // deg = where the wind comes FROM. The shape points down (south) at 0, so a north wind points south: the way it is headed
  const s=document.createElementNS("http://www.w3.org/2000/svg","svg");s.setAttribute("viewBox","0 0 16 16");s.setAttribute("class","ar");s.setAttribute("aria-hidden","true");
  const p=document.createElementNS("http://www.w3.org/2000/svg","path");p.setAttribute("d","M8 14 L3.5 4.5 L8 6.5 L12.5 4.5 Z");p.setAttribute("fill","currentColor");
  p.setAttribute("transform",`rotate(${Math.round(deg||0)} 8 8)`);s.appendChild(p);return s};
function render(){
  const sp=spot(); $("spotName").textContent=sp?sp.name:"Pick a spot";
  $("welcome").hidden=!!sp; $("fogP").hidden=!sp; $("floodP").hidden=!sp; $("dayFlood").hidden=true;
  const has=!!(RES&&sp&&RES.spotId===sp.id);
  for(const id of ["dayP","nowP","repP","prefP"])$(id).hidden=!has;
  const box=$("days"), left=box.scrollLeft; box.textContent=""; $("src").textContent=""; $("daysCap").textContent=""; $("dayWx").hidden=true;
  if(!has)return;
  const sm=spotModel(S.prefs[sp.id],S.log[sp.id]), B=(score,r)=>bpgFor(score,sm,r.c);
  renderPrefs(sp,sm);
  const FD=floodDayTags(sp); // flood tag for each forecast day, from the river panel's last read for this spot
  RES.days.forEach((r,i)=>{
    const b=el("button","day"); b.type="button"; b.setAttribute("aria-pressed",i===SEL);
    const dd=new Date(r.date+"T12:00"), g=grade(r.score);
    b.append(el("span","d",i===0&&r.date===todayIn(RES.tz)?"Today":dd.toLocaleDateString([], {weekday:"short",month:"numeric",day:"numeric"})),
      el("span","sc",B(r.score,r).toFixed(1)),el("span","rg",r.weatherOnly?"birds a gun, weather only":r.low!=null?`birds a gun, could run ${B(r.low,r).toFixed(1)} to ${B(r.high,r).toFixed(1)}`:"birds a gun"),
      B(r.score,r)>=sm.limit-1?el("span","lim","Limit possible"):"",
      el("span","pill "+g[1],g[0].split(".")[0]),
      el("span","w",(sw=>sw?`${Math.round(sw.w)>=1&&sw.d!=null?compass(sw.d)+" ":""}${Math.round(sw.w)} mph${sw.g>sw.w+2?`, gusts ${Math.round(sw.g)}`:""}`:`${compass(r.dir)} ${Math.round(r.wind)} mph${r.gust>r.wind+2?`, gusts ${Math.round(r.gust)}`:""}`)(shootWind(r.hours,r.date,sp.lat,sp.lon,RES.tz))),
      el("span","fg",r.fog?`Fog risk ${r.fog}`:""),
      FD[r.date]?el("span","fl l"+FD[r.date].lv,FD[r.date].label):"",
      el("span","st",(st=>st?`Shoot ${st.startTxt} to ${st.endTxt}`:"")(shootTimes(r.date,sp.lat,sp.lon,RES.tz))));
    const on=OPEN&&i===SEL; b.setAttribute("aria-expanded",on); b.setAttribute("aria-controls","dayWx");
    b.appendChild(el("span","more",on?"Hide weather \u25B4":"Tap for weather \u25BE"));
    b.onclick=()=>{OPEN=!(OPEN&&i===SEL);SEL=i;render();if(OPEN)$("dayWx").scrollIntoView({block:"nearest",behavior:"smooth"})}; box.appendChild(b);
  });
  box.scrollLeft=left; // a tap redraws the strip: keep it where the hunter had scrolled it
  renderDayWx(sp);
  const r=RES.days[SEL]||RES.days[0], dd=new Date(r.date+"T12:00");
  $("dayH").textContent=dd.toLocaleDateString([], {weekday:"long",month:"long",day:"numeric"})+": "+grade(r.score)[0];
  const mu=spotMult(sm,r.c);
  const fd=FD[r.date]; $("dayFlood").hidden=!fd; if(fd){$("dayFlood").className="dayflood l"+fd.lv; $("dayFloodT").textContent=fd.label+"."; $("dayFloodW").textContent=fd.why}
  $("daySum").textContent=`About ${B(r.score,r).toFixed(1)} birds a gun, 6 AM to noon${B(r.score,r)>=sm.limit-1?", limit possible":""}. ${r.note||""}${mu.why.length?` Your log: ${mu.why.join("; ")}.`:""}`.trim();
  const st=shootTimes(r.date,sp.lat,sp.lon,RES.tz);
  $("shoot").textContent=st?`${st.startTxt} to ${st.endTxt}`:"";
  $("shootCap").textContent=st?(st.morro?`Morro Bay rule: on or next to the waters of Morro Bay shooting starts at 7:00 AM and ends at sunset. Sunrise at your pin is ${st.sunriseTxt}.`
    :`Half an hour before sunrise to sunset, figured for your pin. Sunrise is ${st.sunriseTxt}. The start has one minute of margin built in so it is never ahead of the state's printed shoot time table.`)+" That is the California and federal rule for ducks and geese. Refuges, clubs and other states can set tighter hours, so check the rules where you hunt."
    :"The sun does not rise and set here on this day, so there is no shoot time to figure.";
  const sw=shootWind(r.hours,r.date,sp.lat,sp.lon,RES.tz), ws=Math.round(r.wind);
  $("shootWindV").textContent=sw?`${Math.round(sw.w)} mph${Math.round(sw.w)>=1&&sw.d!=null?" from the "+compass(sw.d):""}${sw.g>sw.w+2?`, gusts to ${Math.round(sw.g)}`:""}`:"";
  $("shootWindCap").textContent=sw?`This is the forecast wind at ${sw.startTxt}, the minute legal shooting starts, and it is the wind shown on each day above. The feed is hourly, so it is read between the hours on either side.${Math.abs(ws-Math.round(sw.w))>=3?` Wind ${ws>sw.w?"builds":"drops"} later: the windiest three hours of the morning run ${ws} mph, and that is what the Wind points below are scored on.`:" The Wind points below are scored on the windiest three hours of the morning."}`
    :st?"The hourly forecast does not reach shoot time on this day, so the wind shown is the windiest three hours of 6 AM to noon.":"";
  $("daysCap").textContent=RES.days.some(x=>shootWind(x.hours,x.date,sp.lat,sp.lon,RES.tz))?"Wind on each day is the forecast at legal shoot time start, not the peak of the morning.":"";
  const hb=$("hours"); hb.textContent="";
  const top=Math.max(15,...r.hours.map(h=>Math.max(h.w||0,h.g||0)));
  for(const h of r.hours){const c=el("div","hr"+(h.h<6?" out":"")+((h.w||0)<6?" lt":"")+(sw&&Math.round(sw.hr)===h.h?" sh":""));
    const col=el("div","col"), gu=el("i","gu"), ba=el("i");
    gu.style.height=Math.round(100*(h.g||0)/top)+"%"; ba.style.height=Math.max(2,Math.round(100*(h.w||0)/top))+"%"; col.append(gu,ba);
    c.append(el("span","mph",Math.round(h.w||0)),col,arrow(h.d||0),el("span","t",hr12(h.h))); c.title=`${hr12(h.h)}: ${Math.round(h.w||0)} mph from the ${compass(h.d||0)}, gusts ${Math.round(h.g||0)}`; hb.appendChild(c)}
  $("hoursCap").textContent=`Miles per hour, 5 AM to noon. Solid bar is steady wind, faded bar is gusts, the arrow shows where the wind is headed.${sw?" The outlined hour is the one closest to shoot time.":""} Source: ${r.windSrc==="nws"?"National Weather Service forecast grid":"model backup, the Weather Service grid did not load"}.`;
  const fb=$("factors"); fb.textContent="";
  const W=weightsOf(S.weights);
  for(const key of Object.keys(WEIGHTS).sort((a,b)=>W[b]-W[a])){if(!W[key])continue;const f=r.f[key], row=el("div","factor"+(f?"":" na"));
    const bar=el("div","fb"), fill=el("i"); fill.style.width=(f?Math.round(f.s*100):0)+"%"; bar.appendChild(fill);
    row.append(el("span","fn",NAMES[key]),el("span","fw",f?`${Math.round(f.s*W[key])} of ${W[key]}`:"no data"),bar,
      el("p","why",f?f.why:key==="local"?"No report yet from you or from members near this spot. Add what you are seeing below and the score sharpens.":"Not available for this pull."));
    fb.appendChild(row)}
  $("cover").textContent=r.f.local?`${r.coverage} of 74 points of the model ran.`:`Weather-only score. Without a bird report the forecast only knows the morning, not how many birds are around, so it assumes average birds and tops out at ${B(WEATHER_ONLY_CAP,r).toFixed(1)} birds a gun here. Add what you are seeing below to unlock the top of the scale.`;
  const cb=$("coming"); cb.textContent=""; $("comingBox").hidden=!(RES.next&&RES.next.length);
  for(const h of RES.next||[]){const c=el("div","ch"+(h.fog>=.6?" fg":h.fog>0?" pf":h.cloud>=88?" oc":h.cloud>=60?" mc":h.cloud>=25?" pc":" cl"));
    c.append(el("span","t",hr12(h.h)),el("span","sw",""),el("span","sk",h.sky),el("span","pc2",h.cloud!=null?Math.round(h.cloud)+"%":""),el("span","vs",h.visMi!=null?(h.visMi>=9.5?"10+ mi":(h.visMi<1?h.visMi.toFixed(2):h.visMi.toFixed(1))+" mi"):""),el("span","wn",h.w!=null?`${compass(h.d||0)} ${Math.round(h.w)}`:""));
    cb.appendChild(c)}
  $("comingCap").textContent=RES.next&&RES.next.length?`Each column is one hour: sky, cloud cover, visibility where the forecast gives it, and wind in mph. Source: ${RES.next.some(h=>h.src==="nws")?"National Weather Service hourly forecast for your pin":"model backup, the Weather Service grid did not load"}. This is a forecast, the picture above is what is there now.`:"";
  const nb=$("now"); nb.textContent="";
  if(RES.obs){const o=RES.obs;
    nb.append(el("span","big",`${Math.round(o.wind)} mph`),el("span",null,`from the ${o.dir!=null?compass(o.dir):"?"}${o.gust?`, gusts ${Math.round(o.gust)}`:""}`),
      el("span","meta",`Measured at ${o.name} (${o.id}), ${fmtTime(o.at,RES.tz)}.${o.text?" "+o.text+".":""}${o.visMi!=null?` Visibility ${o.visMi>=9.5?"10+":o.visMi.toFixed(1)} mi.`:""}${o.tempF!=null?` ${Math.round(o.tempF)}°F.`:""}`))}
  else nb.append(el("span","meta","No nearby Weather Service station reported wind on this pull."));
  const rep=S.reports[sp.id]; $("repLvl").value=rep?rep.lvl:""; $("repDate").value=rep?rep.d:todayIn(RES.tz);
  $("src").textContent=(RES.nws&&RES.nws.ok?`Wind, sky and fog: National Weather Service ${RES.nws.office} forecast grid${RES.nws.place?" near "+RES.nws.place:""}, issued ${fmtTime(RES.nws.issued,RES.tz)}. `:"The Weather Service did not answer, so wind is from the model backup. ")+`Storm history and pressure: Open-Meteo. Pulled ${fmtTime(RES.at,RES.tz)}.`;
}
// The weather for the tapped day, hour by hour across the legal shooting day. Opens right under the day strip; tap the day again to close.
function renderDayWx(sp){const box=$("dayWx"), r=RES.days[SEL]; box.hidden=!(OPEN&&r); if(box.hidden)return; box.textContent="";
  const dd=new Date(r.date+"T12:00"), st=shootTimes(r.date,sp.lat,sp.lon,RES.tz), sw=shootWind(r.hours,r.date,sp.lat,sp.lon,RES.tz);
  const head=el("div","wxhead"), x=el("button","btn ghost wxclose","Close"); x.type="button"; x.onclick=()=>{OPEN=false;render()};
  head.append(el("h2",null,dd.toLocaleDateString([], {weekday:"long",month:"long",day:"numeric"})+" weather"),x); box.appendChild(head);
  if(!r.wxh||!r.wxh.length){box.appendChild(el("p","muted","Hour by hour weather comes with the next forecast pull. Get a signal and reopen the app."));return}
  const clockHr=ms=>+localKey(new Date(ms),RES.tz).slice(11,13), shHr=st?clockHr(st.start):6, endHr=st?clockHr(st.end)+1:17; // an hour before shooting starts through the hour after sunset
  const H=weatherWindow(r.wxh,shHr-1,endHr), s=weatherSum(H);
  const nearHr=st?shHr+(new Date(st.start).getUTCMinutes()>=30?1:0):null; // 6:59 AM reads on the 7 AM row
  if(!s){box.appendChild(el("p","muted","The forecast does not reach this day's shooting hours yet."));return}
  const tiles=el("div","wxtiles"), tile=(k,v,sub)=>{const t=el("div","wxtile");t.append(el("span","k",k),el("span","v",v));if(sub)t.appendChild(el("span","s",sub));tiles.appendChild(t)};
  if(s.lo!=null)tile("Temperature",`${s.lo}\u00B0 to ${s.hi}\u00B0F`);
  tile("Wind at shoot time",sw?`${Math.round(sw.w)>=1&&sw.d!=null?compass(sw.d)+" ":""}${Math.round(sw.w)} mph`:`${compass(r.dir)} ${Math.round(r.wind)} mph`,s.windMax!=null?`peaks ${s.windMax}, gusts to ${s.gustMax!=null?s.gustMax:s.windMax}`:"");
  tile("Rain",s.pop!=null?`${s.pop}% chance`:s.rain>0?`${s.rain.toFixed(2)} in`:"None",s.pop!=null&&s.rain>0?`about ${s.rain.toFixed(2)} in`:s.pop!=null&&s.rain===0?"none in the model":"");
  const lowVis=s.minVis!=null&&s.minVis<9.5?`visibility down to ${s.minVis<1?s.minVis.toFixed(2):s.minVis.toFixed(1)} mi`:"";
  tile("Fog",s.fogHours?`${s.fogHours} hr of fog`:s.patchyHours?`${s.patchyHours} hr patchy`:r.fog?`Risk ${r.fog}`:"None forecast",
    s.fogHours||s.patchyHours?[r.fog?`risk ${r.fog}`:"",lowVis].filter(Boolean).join(", "):r.fog?"no fog hours in the forecast yet":lowVis);
  if(s.pIn!=null)tile("Pressure",`${s.pIn.toFixed(2)} in`,s.pTrend==="steady"?"holding steady":`${s.pTrend} to ${s.pEndIn.toFixed(2)}`);
  if(st)tile("Legal shoot time",`${st.startTxt} to ${st.endTxt}`);
  box.appendChild(tiles);
  const wrap=el("div","wxwrap"), t=el("table","wxt"), hd=el("tr"); ["Time","Sky","Temp","Wind","Rain","Vis."].forEach(c=>hd.appendChild(el("th",null,c))); t.appendChild(hd);
  for(const h of H){const tr=el("tr",(st&&h.h===nearHr?"sh":"")+(h.fog>=.6?" fg":"")+(h.wet?" wet":""));
    const wind=h.w==null?"":`${Math.round(h.w)>=1&&h.d!=null?compass(h.d)+" ":""}${Math.round(h.w)}${h.g!=null&&h.g>h.w+2?" g"+Math.round(h.g):""}`;
    const rain=h.pop!=null?h.pop+"%"+(h.rain>0?` ${h.rain.toFixed(2)}"`:""):h.rain>0?h.rain.toFixed(2)+'"':h.rain===0?"0":"";
    [hr12(h.h),h.sky,h.t!=null?Math.round(h.t)+"\u00B0":"",wind,rain,h.vis==null?"":h.vis>=9.5?"10+":h.vis<1?h.vis.toFixed(2):h.vis.toFixed(1)].forEach(v=>tr.appendChild(el("td",null,v)));
    t.appendChild(tr)}
  wrap.appendChild(t); box.appendChild(wrap);
  const nws=H.some(h=>h.src==="nws"), tn=H.some(h=>h.tSrc==="nws");
  box.appendChild(el("p","small muted",`Each row is one hour of the legal shooting day${st?", and the outlined row is the hour closest to the start of shooting":""}. Wind is mph with the direction it blows from, g is gusts. Vis. is visibility in miles. `
    +(nws?`Wind, sky${tn?", temperature and chance of rain":""}: National Weather Service forecast grid for your pin. Rain amount and pressure: Open-Meteo model.`:"The Weather Service grid did not load, so every column is the model backup.")
    +" Scroll down for wind by the hour and why the day scored the way it did."));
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
// Cameras near the spot: Caltrans highway cameras and ALERTCalifornia fire lookout cameras (California), USGS river cameras (whole country).
// ALERTCalifornia (UC San Diego) allows non-commercial use with credit: the credit line below must stay, and the source needs
// their permission before this app charges money.
// The two camera lists are pulled once per visit. The nearest few are worked out for whichever spot is showing and rechecked once a day.
const inCA=(lat,lon)=>lat>32.4&&lat<42.1&&lon>-124.6&&lon<-114;
const CAMLIST={ct:null,usgs:null,alert:null};
function camsCaltrans(){return CAMLIST.ct||(CAMLIST.ct=(async()=>{const all=[];
  await Promise.all(Array.from({length:12},(_,i)=>i+1).map(async d=>{const dd=String(d).padStart(2,"0");
    try{const j=await getJSON(`https://cwwp2.dot.ca.gov/data/d${d}/cctv/cctvStatusD${dd}.json`,20000);
      for(const r of j.data||[]){const x=r.cctv;if(!x||x.inService!=="true")continue;const u=x.imageData&&x.imageData.static&&x.imageData.static.currentImageURL;
        if(!u||!/^https?:/.test(u))continue;all.push({src:"ct",lat:+x.location.latitude,lon:+x.location.longitude,name:x.location.locationName,url:u.replace(/^http:/,"https:")})}}catch(e){}}));
  if(!all.length)throw new Error("no camera list"); return all})().catch(e=>{CAMLIST.ct=null;throw e}))}
function camsUsgs(){return CAMLIST.usgs||(CAMLIST.usgs=(async()=>{
  const j=await getJSON("https://api.waterdata.usgs.gov/nims/v0/cameras?returnFields=camId,camName,lat,lng,hideCam,newestImageDT,smallDir",20000), all=[];
  for(const x of j||[]){if(!x||x.hideCam||!x.camId||!/^https:/.test(x.smallDir||"")||!x.newestImageDT||Date.now()-new Date(x.newestImageDT)>864e5)continue; // skip cameras with no picture in the last day
    const lat=+x.lat, lon=+x.lng; if(!isFinite(lat)||!isFinite(lon))continue;
    all.push({src:"usgs",lat,lon,name:x.camName||x.camId,url:x.smallDir+x.camId+"_newest.jpg",page:"https://apps.usgs.gov/hivis/camera/"+encodeURIComponent(x.camId)})}
  if(!all.length)throw new Error("no camera list"); return all})().catch(e=>{CAMLIST.usgs=null;throw e}))}
function camsAlert(){return CAMLIST.alert||(CAMLIST.alert=(async()=>{
  const j=await getJSON("https://cameras.alertcalifornia.org/public-camera-data/all_cameras-v3.json",20000), all=[], nowS=Date.now()/1000;
  for(const x of (j&&j.features)||[]){const p=x.properties||{}, g=x.geometry&&x.geometry.coordinates, id=p.stream_ids&&p.stream_ids[0];
    if(!g||!id||!/^[\w-]+$/.test(id)||!p.last_frame_ts||nowS-p.last_frame_ts>3600)continue; // skip cameras with no picture in the last hour
    const lat=+g[1], lon=+g[0]; if(!isFinite(lat)||!isFinite(lon))continue;
    all.push({src:"alert",lat,lon,name:p.name||id,url:"https://cameras.alertcalifornia.org/public-camera-data/"+id+"/latest-frame.jpg",page:"https://cameras.alertcalifornia.org/?id="+id})}
  if(!all.length)throw new Error("no camera list"); return all})().catch(e=>{CAMLIST.alert=null;throw e}))}
async function fogCams(sp,fresh){
  S.cams=S.cams||{}; const c=S.cams[sp.id];
  if(fresh)CAMLIST.ct=CAMLIST.usgs=CAMLIST.alert=null; // Check cameras again pulls both lists new
  if(!fresh&&c&&c.v===3&&c.lat===sp.lat&&c.lon===sp.lon&&Date.now()-c.at<864e5)return c.list;
  const ca=inCA(sp.lat,sp.lon), [ct,us,al]=await Promise.allSettled([ca?camsCaltrans():Promise.resolve([]),camsUsgs(),ca?camsAlert():Promise.resolve([])]), ok=r=>r.status==="fulfilled";
  if(!ok(ct)&&!ok(us)&&!ok(al))throw new Error("no camera list");
  // Lookout cameras first: they sit on high ground and look across the country around the spot, which is the fog view.
  const list=[...(ok(al)?nearest(al.value,sp.lat,sp.lon,4,30):[]),...(ok(ct)?nearest(ct.value,sp.lat,sp.lon,3,30):[]),...(ok(us)?nearest(us.value,sp.lat,sp.lon,2,40):[])];
  if(ok(ct)&&ok(us)&&ok(al)){S.cams[sp.id]={v:3,lat:sp.lat,lon:sp.lon,at:Date.now(),list};persist()} // a half answer is not kept, so the next look tries again
  return list}
const CAMSRC={alert:["lookout camera","ALERTCalifornia lookout camera "],usgs:["river camera","USGS river camera "],ct:["","Caltrans camera "]};
function fogCamsShow(sp,list,err){const box=$("cams"), ca=inCA(sp.lat,sp.lon); box.textContent=""; $("camsBox").hidden=false; $("camAgain").hidden=false;
  if(err){$("camCap").textContent="The camera lists did not load. Check your signal, then tap Check cameras again.";return}
  if(!list.length){$("camCap").textContent=ca?"No lookout or Caltrans highway camera within 30 miles and no USGS river camera within 40 miles of this spot.":"No USGS river camera within 40 miles of this spot. Highway and lookout cameras are California only so far.";return}
  for(const c of list){const f=el("figure"), im=el("img"), a=el("a",null,"open"), k=CAMSRC[c.src]||CAMSRC.ct;im.alt=k[1]+c.name;im.loading="lazy";im.src=c.url+"?t="+Math.floor(Date.now()/6e4);
    im.onerror=()=>{f.hidden=true}; a.href=c.page||c.url; a.target="_blank"; a.rel="noopener";
    const cap=el("figcaption",null,`${c.name}${k[0]?" ("+k[0]+")":""}, ${Math.round(c.mi)} mi away. `); cap.appendChild(a); f.append(im,cap); box.appendChild(f)}
  const has=k=>list.some(c=>(c.src||"ct")===k), parts=[];
  if(has("alert"))parts.push("Lookout cameras: ALERTCalifornia | UC San Diego. They pan and zoom, so the view changes.");
  if(has("ct"))parts.push("Highway cameras: Caltrans.");
  if(has("usgs"))parts.push("River cameras: U.S. Geological Survey.");
  $("camCap").textContent=parts.join(" ")+" Dark before first light."}
function camsRun(sp,fresh){const key=sp.id+":"+sp.lat+","+sp.lon, live=()=>{const now=spot();return !!now&&now.id+":"+now.lat+","+now.lon===key};
  $("camsBox").hidden=false; $("cams").textContent=""; $("camAgain").hidden=true; $("camCap").textContent=`Checking cameras near ${sp.name}...`;
  return fogCams(sp,fresh).then(l=>{if(live())fogCamsShow(sp,l)}).catch(()=>{if(live())fogCamsShow(sp,[],true)})}
$("camAgain").onclick=()=>{const sp=spot();if(sp)camsRun(sp,true)};
async function fogRun(force){
  const sp=spot(); if(!sp)return; const key=sp.id+":"+sp.lat+","+sp.lon, same=FOG.spot===key;
  if(same&&(FOG.busy||(!force&&Date.now()-FOG.at<8*6e4)))return;
  const gen=FOG.gen=(FOG.gen||0)+1, live=()=>gen===FOG.gen; // a newer spot pick takes over; answers for the old spot are dropped
  FOG.busy=true; FOG.spot=key; FOG.at=Date.now(); fogStop();
  const lat=sp.lat.toFixed(4), lon=sp.lon.toFixed(4), ss=starSector(sp.lat,sp.lon);
  $("fogLinks").innerHTML=""; const lk=(t,u)=>{const a=el("a",null,t);a.href=u;a.target="_blank";a.rel="noopener";$("fogLinks").appendChild(a)};
  lk("Live loop, about 10 min behind (NOAA)",`https://www.star.nesdis.noaa.gov/goes/sector_band.php?sat=${ss.sat}&sector=${ss.sec}&band=GEOCOLOR&length=24`);
  lk("Ceiling and visibility map","https://aviationweather.gov/gfa/#ceil");
  if(inCA(sp.lat,sp.lon))lk("Caltrans QuickMap","https://quickmap.dot.ca.gov/");
  try{
    if(!same||!FOG.map){FOG.sat=goesSat(sp.lon); if(!fogMapInit(sp))return}
    $("fogTime").textContent="Finding the newest satellite picture..."; $("fogPlay").disabled=true;
    if(!same){$("fogObs").textContent="";$("fogSum").textContent="Checking the stations nearest "+sp.name+"..."}
    await Promise.allSettled([latestFrame(FOG.sat,sp.lat,sp.lon).then(t=>{if(!live())return;if(!t){$("fogTime").textContent="The satellite picture did not load. Check your signal and reopen the app.";return}
        FOG.times=loopTimes(t,12); fogLayer(t); fogShow(t); $("fogPlay").disabled=false}),
      fogStations(lat,lon).then(r=>{if(live())fogTable(r)}).catch(()=>{if(live())$("fogSum").textContent="Weather Service stations did not answer."}),
      camsRun(sp)]);
  }finally{if(live())FOG.busy=false}
}

// ---------- rivers and flooding ----------
// Gauges and river forecasts for whichever spot is showing, rechecked every 15 minutes while the app is open. Logic is in core.js, the feed in feeds.js.
const FLOOD={spot:null,at:0,busy:false,gen:0,data:null};
const fFt=(v,u)=>(Math.abs(v)>=100?v.toFixed(1):v.toFixed(2)).replace(/(\.\d)0$/,"$1")+" "+(u||"ft");
const fHour=(ms,tz)=>{const t=Math.round(ms/36e5)*36e5; try{return new Date(t).toLocaleString([], {weekday:"short",hour:"numeric",timeZone:tz||undefined})}catch(e){return new Date(t).toLocaleString([], {weekday:"short",hour:"numeric"})}};
const fChg=(d,u)=>(d>0?"up ":"down ")+fFt(Math.abs(d),u);
function floodCard(g,tz){const c=el("div","gauge"), h=el("h3"), a=el("a",null,g.name); a.href="https://water.noaa.gov/gauges/"+encodeURIComponent(g.lid); a.target="_blank"; a.rel="noopener"; h.appendChild(a); c.appendChild(h);
  c.appendChild(el("p","sub",`${g.mi<10?g.mi.toFixed(1):Math.round(g.mi)} miles from your spot. Read ${fmtTime(g.at,tz)}.`));
  const lv=el("div","lvl"); lv.appendChild(el("span","big",fFt(g.now,g.unit)));
  const tr=g.trend, word=tr&&tr.word!=="unknown"?tr.word:null; if(word)lv.appendChild(el("span","tag"+(word==="rising"?" up":""),word));
  if(g.catNow)lv.appendChild(el("span","tag hot","at "+FLOOD_WORD[g.catNow])); c.appendChild(lv);
  if(tr&&(tr.d6!=null||tr.d24!=null))c.appendChild(el("p","sub",[tr.d6!=null?(tr.d6?fChg(tr.d6,g.unit):"no change")+" in 6 hours":null,tr.d24!=null?(tr.d24?fChg(tr.d24,g.unit):"no change")+" in 24 hours":null].filter(Boolean).join(", ")+"."));
  const o=g.out;
  if(o){const ul=el("ul");
    for(const s of o.stages){
      if(s.above)ul.appendChild(el("li",null,`Above ${FLOOD_WORD[s.k]} (${fFt(s.stage,g.unit)}) now. `+(s.downAt?`Forecast to drop back under it about ${fHour(s.downAt,tz)}.`:`Forecast to stay above it through ${fHour(o.until,tz)}, the end of the forecast.`)));
      else ul.appendChild(el("li",null,`Forecast to reach ${FLOOD_WORD[s.k]} (${fFt(s.stage,g.unit)}) about ${fHour(s.upAt,tz)}`+(s.downAt?`, and drop back under it about ${fHour(s.downAt,tz)}.`:`, and stay above it through ${fHour(o.until,tz)}, the end of the forecast.`)))}
    const more=o.rise!=null&&Math.abs(o.rise)>=.1?` (${fChg(o.rise,g.unit)} from now)`:"";
    ul.appendChild(el("li",null,o.crestAtEnd?`Still rising at the end of the forecast: ${fFt(o.crest.v,g.unit)} by ${fHour(o.crest.t,tz)}${more}.`:o.rise!=null&&o.rise<.1?`Forecast to hold or fall through ${fHour(o.until,tz)}.`:`Forecast crest ${fFt(o.crest.v,g.unit)} about ${fHour(o.crest.t,tz)}${more}.`));
    if(!o.stages.length&&g.cats.length)ul.appendChild(el("li",null,`Stays under ${FLOOD_WORD[g.cats[0].k]} (${fFt(g.cats[0].stage,g.unit)}) through ${fHour(o.until,tz)}.`));
    c.appendChild(ul);
    if(g.issued)c.appendChild(el("p","sub",`River forecast issued ${fmtTime(g.issued,tz)}.`))}
  else c.appendChild(el("p","sub",g.full?"Readings only. The Weather Service does not have a current forecast for this gauge."+(g.cats.length?` ${FLOOD_WORD[g.cats[0].k].replace(/^./,x=>x.toUpperCase())} here is ${fFt(g.cats[0].stage,g.unit)}.`:" No flood stages are set for it."):"The gauge detail did not load."));
  if(g.impact)c.appendChild(el("p","sub",`At ${fFt(g.impact.stage,g.unit)}: ${g.impact.text}`));
  return c}
function floodHeadline(d,tz){const rows=d.gauges.filter(g=>g.full), lv=floodLevel(rows);
  if(!d.gauges.length)return {lv:0,text:`No reporting river gauge within ${d.reach} miles of this spot.`};
  let best=null, hot=0; // the gauge that matters most: highest stage reached, then nearest
  for(const g of rows){const k=g.catNow||(g.out&&g.out.peakCat); if(!k)continue; const rank=FLOOD_CATS.indexOf(g.out&&g.out.peakCat||g.catNow), st=g.out&&g.out.stages.find(s=>s.k===(g.out.peakCat||g.catNow)), when=g.catNow?0:st&&st.upAt||0;
    hot++; if(!best||rank>best.rank||(rank===best.rank&&g.mi<best.g.mi))best={g,rank,when,st}}
  if(best){const g=best.g, k=FLOOD_CATS[best.rank];
    return {lv,text:(g.catNow&&(!best.st||best.st.above)?`${g.name} is at ${FLOOD_WORD[g.catNow]} now`+(k!==g.catNow?`, forecast to reach ${FLOOD_WORD[k]} about ${fHour(best.st.upAt,tz)}.`:"."):`${g.name} is forecast to reach ${FLOOD_WORD[k]} about ${fHour(best.st.upAt,tz)}.`)+(hot>1?` ${hot-1} other gauge${hot>2?"s":""} nearby ${hot>2?"are":"is"} at or forecast to reach action stage too.`:"")}}
  let up=null; for(const g of rows)if(g.out&&g.out.rise>=1&&(!up||g.out.rise>up.out.rise))up=g;
  const any=rows.some(g=>g.out);
  return {lv:0,text:(any?"No river gauge near this spot is at or forecast to reach action stage.":"No river gauge near this spot is at action stage. None of the nearest gauges has a forecast, so this is readings only.")+(up?` Biggest rise coming: ${up.name}, ${fChg(up.out.rise,up.unit)} by ${fHour(up.out.crest.t,tz)}.`:"")}}
function floodTz(d){const sp=spot(), g=d&&d.gauges.find(x=>x.tz); if(RES&&sp&&RES.spotId===sp.id&&RES.tz)return RES.tz; try{if(g)new Date().toLocaleString([], {timeZone:g.tz}); return g?g.tz:undefined}catch(e){return undefined}} // the spot's own clock, else the nearest gauge's, else the phone's
function floodDayTags(sp){const d=FLOOD.data; if(!d||!RES||!sp||FLOOD.spot!==sp.id+":"+sp.lat+","+sp.lon)return {};
  try{return floodDays(d.gauges.filter(g=>g.full),d.alerts,RES.days.map(r=>r.date),RES.tz,Date.now())}catch(e){return {}}}
$("dayFloodGo").onclick=()=>{show("spots");setTimeout(()=>$("floodP").scrollIntoView({block:"start"}),60)};
function floodShow(d){const tz=floodTz(d), h=floodHeadline(d,tz), head=$("floodHead"); head.className="floodhead l"+h.lv; head.textContent=h.text;
  const al=$("floodAlerts"); al.textContent=""; for(const a of d.alerts||[]){const p=el("p","floodalert"); p.appendChild(el("b",null,a.event+". ")); p.appendChild(document.createTextNode(a.headline.replace(/^.*? issued /,"Issued ")+".")); al.appendChild(p)}
  const list=$("floodList"); list.textContent=""; for(const g of d.gauges)if(g.full)list.appendChild(floodCard(g,tz));
  const rest=d.gauges.filter(g=>!g.full), t=$("floodMore"); t.textContent=""; $("floodMoreBox").hidden=!rest.length;
  for(const g of rest){const tr=el("li"), a=el("a",null,g.name); a.href="https://water.noaa.gov/gauges/"+encodeURIComponent(g.lid); a.target="_blank"; a.rel="noopener"; tr.appendChild(a);
    tr.appendChild(el("span",null,`${Math.round(g.mi)} mi, ${fFt(g.now,g.unit)}, ${g.cat==="no_flooding"?"below action stage":g.cat==="not_defined"?"no flood stages set":FLOOD_WORD[g.cat]||"level only"}`)); t.appendChild(tr)}
  $("floodCap").textContent=`Gauges within about ${d.reach} miles, nearest first. Checked ${fmtTime(d.at,tz)}. Levels, flood stages and forecasts: NOAA National Water Prediction Service`+(d.alerts?"":". The flood alert feed did not answer")+". Action stage is the level where the Weather Service starts watching a river closely, and on a weir it is where water starts going over. Flooding starts at minor flood stage. A gauge reads the river at the gauge, not your road or your blind.";
  $("floodAgain").hidden=false}
async function floodRun(force){
  const sp=spot(); if(!sp)return; const key=sp.id+":"+sp.lat+","+sp.lon, same=FLOOD.spot===key;
  if(same&&(FLOOD.busy||(!force&&Date.now()-FLOOD.at<15*6e4)))return;
  const gen=++FLOOD.gen, live=()=>gen===FLOOD.gen; FLOOD.busy=true; FLOOD.spot=key; FLOOD.at=Date.now();
  $("floodH").textContent="Rivers and flooding near "+sp.name; // the Spot tab can show a new pin on the map: say which saved spot this is for
  if(!same){FLOOD.data=null; $("floodHead").className="floodhead wait"; $("floodHead").textContent="Checking the river gauges near "+sp.name+"..."; for(const id of ["floodAlerts","floodList","floodMore"])$(id).textContent=""; $("floodMoreBox").hidden=true; $("floodCap").textContent=""; $("floodAgain").hidden=true}
  try{const d=await fetchFlood(sp.lat,sp.lon,Date.now()); if(live()){FLOOD.data=d; floodShow(d); if(RES&&RES.spotId===sp.id)render()}} // redraw the day boxes so their flood tags show
  catch(e){if(live()){FLOOD.at=0; if(FLOOD.data)$("floodCap").textContent="Could not reach the river gauges just now. Showing what was read "+fmtTime(FLOOD.data.at,floodTz(FLOOD.data))+".";
    else{$("floodHead").className="floodhead wait"; $("floodHead").textContent="Could not reach the river gauge service. Check your signal and try again."} $("floodAgain").hidden=false}}
  finally{if(live())FLOOD.busy=false}
}
$("floodAgain").onclick=()=>floodRun(true);

// ---------- your own numbers for each factor (How tab) ----------
// Stock points stay the default. A hunter's own numbers are kept on the phone and apply to every spot.
let WT_TIMER=null;
function renderWeights(){const W=weightsOf(S.weights), own=!isDefaultWeights(S.weights);
  for(const i of document.querySelectorAll("input.wt")){if(document.activeElement!==i)i.value=W[i.dataset.k];i.max=WEIGHT_MAX}
  $("wtReset").hidden=!own;
  $("wtMsg").textContent=own?"You are using your own numbers. Stock numbers: "+Object.keys(WEIGHTS).map(k=>WEIGHTS[k]).sort((a,b)=>b-a).join(", ")+".":"These are the stock numbers. Change any of them and every spot is rescored your way. Saved on this phone."}
function weightsChanged(){const w={}; for(const i of document.querySelectorAll("input.wt"))w[i.dataset.k]=i.value;
  const W=weightsOf(w); S.weights=isDefaultWeights(W)?null:W; persist(); renderWeights();
  clearTimeout(WT_TIMER); WT_TIMER=setTimeout(()=>{if(spot()){RES=null;run()}},600)}
for(const i of document.querySelectorAll("input.wt")){i.onchange=weightsChanged}
$("wtReset").onclick=()=>{S.weights=null;persist();for(const i of document.querySelectorAll("input.wt"))i.blur();renderWeights();if(spot()){RES=null;run()}};
renderWeights();

// ---------- tabs ----------
function show(v){for(const s of document.querySelectorAll(".view"))s.hidden=s.id!=="v-"+v;
  for(const b of document.querySelectorAll(".tabs button"))b.dataset.v===v?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current");
  window.scrollTo(0,0); if(v==="forecast"&&spot()){fogRun();floodRun()} if(v==="spots"){initMap();if(spot())floodRun()} if(v==="log")renderLog(); if(v==="refuges"&&typeof refugesShow==="function")refugesShow(); if(v==="birds"&&typeof renderAccount==="function"){renderAccount();memRun()}}
for(const b of document.querySelectorAll(".tabs button"))b.onclick=()=>show(b.dataset.v);
// Header dropdown: every saved spot, one tap to switch. With no saved spots it goes straight to the map.
function spotMenu(open){const m=$("spotMenu"), b=$("spotBtn"); if(open&&!S.spots.length){show("spots");return}
  m.hidden=!open; b.setAttribute("aria-expanded",open?"true":"false"); if(!open)return; m.textContent="";
  for(const s of S.spots){const on=s.id===S.active, it=el("button",on?"on":null,s.name); it.type="button"; if(on)it.appendChild(el("small",null,"Showing now"));
    it.onclick=()=>{spotMenu(false);if(on){show("forecast");return}S.active=s.id;persist();RES=S.last[s.id]||null;render();show("forecast");run()};
    m.appendChild(it)}
  const add=el("button","add","Add or change a spot"); add.type="button"; add.onclick=()=>{spotMenu(false);show("spots")}; m.appendChild(add)}
$("spotBtn").onclick=e=>{e.stopPropagation();spotMenu($("spotMenu").hidden)};
document.addEventListener("pointerdown",e=>{if(!$("spotMenu").hidden&&!$("spotMenu").contains(e.target)&&!$("spotBtn").contains(e.target))spotMenu(false)},true); // capture: the map swallows taps
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("spotMenu").hidden){spotMenu(false);$("spotBtn").focus()}});
$("startBtn").onclick=()=>show("spots");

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
function renderSpots(){const ul=$("spotList"); ul.textContent=""; $("savedP").hidden=!S.spots.length; if(typeof spotNote==="function")spotNote();
  for(const s of S.spots){const li=el("li"), nm=el("span","nm",s.name), acts=el("span","acts");
    nm.appendChild(el("small",null,s.id===S.active?"Showing now":`${s.lat.toFixed(3)}, ${s.lon.toFixed(3)}`));
    const use=el("button","btn ghost","Show"); use.type="button"; use.onclick=()=>{S.active=s.id;persist();RES=S.last[s.id]||null;render();show("forecast");run()};
    const del=el("button","btn danger","Remove"); del.type="button";
    del.onclick=()=>{if(del.dataset.sure!=="1"){del.dataset.sure="1";del.textContent="Tap again to remove";return}
      if(typeof cloudSpotRemoved==="function")cloudSpotRemoved(s); S.spots=S.spots.filter(x=>x.id!==s.id);for(const k of ["reports","log","scores","conds","wx","prefs","last","cams"])if(S[k])delete S[k][s.id];
      if(S.active===s.id){S.active=S.spots[0]?S.spots[0].id:null;RES=S.active?S.last[S.active]||null:null}
      persist();renderSpots();render();if(S.active)run()};
    acts.append(use,del); li.append(nm,acts); ul.appendChild(li)}}

// ---------- what works at this spot ----------
// The hunter's own read on the blind (wind, sky, front timing, a great day's bag). core.js scores with it; the log checks it.
const PL={speed:{strong:"strong wind",medium:"medium wind",light:"light wind"},sky:{sun:"sun",overcast:"gray days",fog:"fog"},front:{after:"day after a front",before:"day a storm moves in"}};
function prefSummary(P){if(isDefaultPrefs(P))return "Stock rules. Tap to set what works at your blind.";
  const b=[P.dirs.length&&P.dirs.join(", ")+" wind",P.speed!=="strong"&&PL.speed[P.speed],P.sky!=="sun"&&PL.sky[P.sky],P.front!=="after"&&PL.front[P.front],
    P.good!==K_DEFAULT&&`${P.good} a gun on a great day`,P.limit!==BAG_LIMIT&&`limit ${P.limit}`].filter(Boolean);
  return "Your settings: "+(b.join(", ")||"stock rules")+"."}
let PDIRS=[], PSPOT=null;
function prefGoodOpts(limit,cur){const sel=$("prefGood");sel.textContent="";for(let i=1;i<=limit;i++){const o=el("option",null,i===limit?`${i} (limit)`:String(i));o.value=i;sel.appendChild(o)}sel.value=Math.min(limit,Math.round(cur))}
function prefDirBtns(){const box=$("prefDirs");box.textContent="";
  for(const d of DIR8){const b=el("button",null,d);b.type="button";b.setAttribute("aria-pressed",PDIRS.includes(d));
    b.onclick=()=>{PDIRS=PDIRS.includes(d)?PDIRS.filter(x=>x!==d):[...PDIRS,d];b.setAttribute("aria-pressed",PDIRS.includes(d))};box.appendChild(b)}}
function renderPrefs(sp,sm){const P=prefsOf(S.prefs[sp.id]);
  $("prefState").textContent=prefSummary(P);
  if(PSPOT!==sp.id){PSPOT=sp.id;PDIRS=[...P.dirs];prefDirBtns();$("prefSpeed").value=P.speed;$("prefSky").value=P.sky;$("prefFront").value=P.front;$("prefLimit").value=P.limit;prefGoodOpts(P.limit,P.good);$("prefMsg").textContent=""}
  const nb=$("prefNotes");nb.textContent="";
  if(sm.logs)nb.appendChild(el("p","small muted",`Checked against ${sm.logs} logged hunt${sm.logs>1?"s":""} here. A great morning here is running about ${Math.min(sm.limit,sm.k).toFixed(1)} birds a gun.`));
  else nb.appendChild(el("p","small muted","No hunts logged here yet. Log a few and the app checks these settings against what you actually shot."));
  for(const n of sm.notes)nb.appendChild(el("p","pnote"+(n.agree?"":" no"),n.text))}
$("prefLimit").onchange=()=>{const lim=Math.max(1,Math.min(25,Math.round(+$("prefLimit").value||BAG_LIMIT)));$("prefLimit").value=lim;prefGoodOpts(lim,Math.min(lim,+$("prefGood").value||K_DEFAULT))};
function savePrefs(P,msg){const sp=spot();if(!sp)return;if(P)S.prefs[sp.id]=P;else delete S.prefs[sp.id];PSPOT=null;persist();
  $("prefMsg").textContent="Saved. Rescoring...";run().then(()=>{$("prefMsg").textContent=msg})}
$("prefSave").onclick=()=>savePrefs(prefsOf({dirs:PDIRS,speed:$("prefSpeed").value,sky:$("prefSky").value,front:$("prefFront").value,good:+$("prefGood").value,limit:+$("prefLimit").value}),"Saved for this spot. The five mornings above now use your settings.");
$("prefReset").onclick=()=>savePrefs(null,"Back to the stock rules for this spot.");

// ---------- hunt log ----------
function renderLog(){const sp=spot(), t=$("lgTable"); t.textContent="";
  if(!$("lgDate").value)$("lgDate").value=todayIn(RES&&RES.tz);
  if(!sp){$("lgSum").textContent="Pick a spot first. Each spot keeps its own log.";return}
  // every hunt from every saved spot, newest first; each row is figured with its own spot's numbers
  const rows=[], sms={};
  for(const s of S.spots){const sl=S.log[s.id]||[]; sms[s.id]=spotModel(S.prefs[s.id],sl); for(const e of sl)rows.push({s,e})}
  rows.sort((a,b)=>b.e.date.localeCompare(a.e.date)||a.s.name.localeCompare(b.s.name));
  const n=(S.log[sp.id]||[]).length, sm=sms[sp.id], many=S.spots.length>1, yrs=new Set(rows.map(r=>r.e.date.slice(0,4))).size>1;
  $("lgSum").textContent=(many&&rows.length?`${rows.length} hunt${rows.length>1?"s":""} logged, newest first. `:"")+(n?`${n} hunt${n>1?"s":""} logged at ${sp.name}${many?"":", newest first"}. A great morning here is worth about ${Math.min(sm.limit,sm.k).toFixed(1)} birds a gun${sm.n<3?", still mostly your starting estimate":""}.${sm.notes.length?" "+sm.notes.map(n=>n.text).join(" "):""}`:`No hunts logged at ${sp.name} yet.`);
  if(!rows.length)return;
  const hd=el("tr");["Date","Guns","Ducks","Per gun","Forecast"].forEach(x=>hd.appendChild(el("th",null,x)));t.appendChild(hd);
  for(const {s,e} of rows){const ed=LGED===e.date&&LGSP===s.id?" editing":"", tr=el("tr","lgMain"+ed), b=el("button","lgEd","Edit");b.type="button";b.setAttribute("aria-label","Edit the hunt on "+e.date+(many?" at "+s.name:""));
    b.onclick=()=>lgEdit(e.date,s.id);
    const d=e.date.slice(5).replace("-","/")+(yrs?"/"+e.date.slice(2,4):"");
    [d,e.guns,e.birds,(e.birds/e.guns).toFixed(1),e.score?bpgFor(e.score,sms[s.id],e.c).toFixed(1):""].forEach(v=>tr.appendChild(el("td",null,v)));t.appendChild(tr);
    // second line under each hunt: the spot, that morning's weather, the notes. Wraps, so nothing hides off the side of a phone.
    const r2=el("tr","lgMore"+ed), c2=el("td"), wx=wxLine(e);c2.colSpan=5;c2.appendChild(b);
    if(many)c2.appendChild(el("b",null,s.name+". "));c2.appendChild(document.createTextNode(wx||"No weather on file for this morning."));
    if(e.notes){c2.appendChild(el("br"));c2.appendChild(el("i",null,e.notes))}r2.appendChild(c2);t.appendChild(r2)}
  const bw=logWeather(rows.map(r=>r.e)), wb=$("lgWx"); wb.textContent="";
  if(rows.length>1&&bw.length){wb.appendChild(el("h3",null,"What weather has produced"));const ul=el("ul","list");
    for(const x of bw)ul.appendChild(el("li",null,`${x.label}: ${x.pg.toFixed(1)} birds a gun (${x.n} hunt${x.n>1?"s":""})`));wb.appendChild(ul);
    wb.appendChild(el("p","small muted","Averages from the hunts above. A couple of hunts is a hint, not a pattern."))}
  lgFillWx(rows)}
// Measured weather for logged hunts: once the morning is over, ask the Weather Service's nearest station what it read and keep
// it with the hunt. The station list goes back about a week, so older hunts keep the forecast they were logged with.
const WXTRY=new Set();
async function lgFillWx(rows){const now=Date.now(); let got=false;
  for(const {s,e} of rows){const k=s.id+"|"+e.date, tz=(S.last[s.id]&&S.last[s.id].tz)||(RES&&RES.tz)||undefined;
    if((e.w&&e.w.src==="obs")||WXTRY.has(k)||typeof fetchObsMorning!=="function")continue;
    let end;try{end=zonedMs(e.date,13,0,tz)}catch(x){continue}
    if(now<end||now-end>7.5*864e5)continue; WXTRY.add(k);
    try{const w=await fetchObsMorning(s.lat.toFixed(4),s.lon.toFixed(4),e.date,tz), cur=(S.log[s.id]||[]).find(x=>x.date===e.date);
      if(w&&cur){cur.w=w;got=true}}catch(x){}}
  if(got){persist();renderLog()}}
// Edit a logged hunt: the form below the list loads it, Save changes replaces it, and the spot's numbers and checks rerun from the log.
function lgSpot(){return (LGED&&S.spots.find(x=>x.id===LGSP))||spot()} // the spot the form saves to: the edited hunt's own spot, else the one showing
function lgMode(date,sid){LGED=date;LGSP=date?sid||(spot()||{}).id:null;const ed=!!date, es=lgSpot();$("lgH").textContent=ed?"Edit hunt: "+date.slice(5).replace("-","/")+(es&&S.spots.length>1?" at "+es.name:""):"Add a hunt";$("lgAdd").textContent=ed?"Save changes":"Add hunt";
  $("lgCancel").hidden=!ed;$("lgDel").hidden=!ed;const sb=$("lgShareBox");if(sb&&ed)sb.hidden=true;else if(sb&&typeof member==="function")sb.hidden=!member()}
function lgEdit(date,sid){const sp=S.spots.find(x=>x.id===sid)||spot();if(!sp)return;const e=(S.log[sp.id]||[]).find(x=>x.date===date);if(!e)return;
  $("lgDate").value=e.date;$("lgGuns").value=e.guns;$("lgBirds").value=e.birds;$("lgNotes").value=e.notes||"";lgMode(e.date,sp.id);
  $("lgMsg").textContent="Editing. Changes here stay in your log; a hunt already shared with members is not changed.";renderLog();$("lgH").scrollIntoView({behavior:"smooth",block:"start"})}
function lgClear(){$("lgBirds").value="";$("lgNotes").value="";$("lgGuns").value=1;$("lgDate").value=todayIn(RES&&RES.tz);lgMode(null)}
$("lgCancel").onclick=()=>{lgClear();$("lgMsg").textContent="";renderLog()};
$("lgDel").onclick=()=>{const sp=lgSpot();if(!sp||!LGED)return;if(!confirm("Delete the hunt on "+LGED+"?"))return;
  S.log[sp.id]=(S.log[sp.id]||[]).filter(x=>x.date!==LGED);persist();lgClear();$("lgMsg").textContent="Deleted.";renderLog();render()};
$("lgAdd").onclick=async()=>{const sp=lgSpot(), m=$("lgMsg"); if(!sp){m.textContent="Pick a spot first.";return}
  const date=$("lgDate").value, guns=Math.max(1,+$("lgGuns").value||1), birds=+$("lgBirds").value;
  if(!date||$("lgBirds").value===""||birds<0){m.textContent="Enter the date and how many ducks you bagged.";return}
  const old=LGED?(S.log[sp.id]||[]).find(x=>x.date===LGED):null, editing=!!old;
  // the forecast on file for that morning tunes birds per gun; an edit keeps the one it was logged with unless the date moved
  const score=(S.scores[sp.id]||{})[date]||(old&&old.date===date?old.score:0)||0, c=(S.conds[sp.id]||{})[date]||(old&&old.date===date?old.c:null), w=(old&&old.date===date&&old.w&&old.w.src==="obs"?old.w:null)||(S.wx[sp.id]||{})[date]||(old&&old.date===date?old.w:null);
  const l=(S.log[sp.id]||[]).filter(x=>x.date!==date&&x.date!==LGED); l.push(Object.assign({date,guns,birds,score,notes:$("lgNotes").value.trim()},c?{c}:{},w?{w}:{})); S.log[sp.id]=l; persist();
  m.textContent=(editing?"Changes saved.":"Saved.")+(score?"":" No forecast on file for that date, so it will not tune the birds per gun estimate.");
  lgClear();renderLog();render();
  if(!editing&&typeof member==="function"&&member()&&$("lgShare").checked){m.textContent+=" Sharing...";const x=await shareHunt(sp,date,guns,birds);m.textContent=m.textContent.replace(" Sharing...","")+x}};

// ---------- install ----------
let deferred=null;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferred=e;$("installBtn").hidden=false});
$("installBtn").onclick=async()=>{if(!deferred)return;deferred.prompt();try{await deferred.userChoice}catch(e){}deferred=null;$("installBtn").hidden=true};
// Updates: check for a new version on open and every time the app comes back to the front. When a new version takes over, reload
// right away unless the hunter is typing, in which case reload the next time the app is reopened.
let SWREG=null, STALE=false;
if("serviceWorker" in navigator&&location.protocol==="https:"&&!window.Capacitor){ // the store app ships its files inside the app, no service worker
  const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(r=>{SWREG=r;r.update().catch(()=>{})}).catch(()=>{});
  navigator.serviceWorker.addEventListener("controllerchange",()=>{if(!had)return;
    const typing=document.activeElement&&/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
    if(document.hidden||typing)STALE=true;else location.reload()});
}
if(window.caches)caches.keys().then(ks=>{const v=ks.find(k=>/^cablimits-v/.test(k));if(v)$("appVer").textContent="App version "+v.slice(11)+"."}).catch(()=>{});

// ---------- boot ----------
setHash();
if(spot()&&S.last[S.active])RES=S.last[S.active];
render();
if(spot()){run();fogRun();floodRun()}
document.addEventListener("visibilitychange",()=>{if(document.hidden)return; if(STALE){location.reload();return}
  if(SWREG)SWREG.update().catch(()=>{}); if(spot()&&!$("v-forecast").hidden){fogRun();floodRun()}
  if(spot()&&(!RES||Date.now()-RES.at>30*60000))run()});

// ---------- what the Ask box may tell the AI about this hunter's spots ----------
// Plain text built on the phone and sent only with a question: each saved spot's name, its forecast mornings,
// refuges near it (distance rounded to 5 miles) and the last logged hunts. Never coordinates.
function askContext(rf){
  try{
    const C=window.AskCore, today=todayIn(RES&&RES.tz), out=[], act=spot();
    for(const s of S.spots.slice(0,8)){
      const sm=spotModel(S.prefs[s.id],S.log[s.id]), sc=S.scores[s.id]||{}, days=Object.keys(sc).filter(d=>d>=today).sort().slice(0,5), FD=act&&act.id===s.id?floodDayTags(s):{};
      const near=rf&&C?rf.areas.filter(a=>a.at).map(a=>({n:a.name,m:C.miles(s.lat,s.lon,a.at[0],a.at[1])})).filter(a=>a.m<=60).sort((a,b)=>a.m-b.m).slice(0,4).map(a=>`${a.n} about ${Math.max(5,Math.round(a.m/5)*5)} mi`):[];
      out.push(`SPOT "${String(s.name).slice(0,40)}"${act&&act.id===s.id?" (open now)":""}${near.length?"; refuges near it: "+near.join(", "):""}`);
      if(!days.length)out.push("  no forecast loaded on this phone yet (the hunter has not opened this spot lately)");
      for(const d of days){const c=(S.conds[s.id]||{})[d]||null, w=(S.wx[s.id]||{})[d]||null, f=FD[d];
        out.push(`  ${d}: ${bpgFor(sc[d],sm,c).toFixed(1)} birds a gun${w||c?"; "+wxLine({w,c}):""}${f?"; water: "+f.label:""}`)}
    }
    const hunts=[];for(const s of S.spots)for(const e of S.log[s.id]||[])if(e&&e.date)hunts.push({s,e});
    hunts.sort((a,b)=>a.e.date<b.e.date?1:-1);
    if(hunts.length){out.push("HUNT LOG, newest first:");for(const h of hunts.slice(0,15))out.push(`  ${h.e.date} at "${String(h.s.name).slice(0,40)}": ${h.e.birds} birds, ${h.e.guns} gun${h.e.guns>1?"s":""}${wxLine(h.e)?"; "+wxLine(h.e):""}`)}
    return out.join("\n").slice(0,5000);
  }catch(e){return ""}
}
