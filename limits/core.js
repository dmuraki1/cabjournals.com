"use strict";
// CAB Limits hunt forecast: scoring core. Pure functions, no network, runs in the page and in node tests.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const avg=a=>{const v=a.filter(x=>x!=null&&!isNaN(x));return v.length?v.reduce((s,x)=>s+x,0)/v.length:null};
const compass=d=>["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][Math.round(((d%360)+360)%360/22.5)%16];

function moonIllum(date){ // fraction lit, 0 new .. 1 full
  const syn=29.530588853, ref=Date.UTC(2000,0,6,18,14);
  const age=(((date.getTime()-ref)/864e5)%syn+syn)%syn;
  return {illum:(1-Math.cos(2*Math.PI*age/syn))/2, age};
}
function scoreMoon(date){
  const {illum,age}=moonIllum(date);
  const name=illum<.1?"new moon":illum>.9?"full moon":(age<14.77?"waxing ":"waning ")+(illum<.5?"crescent":"gibbous");
  return {s:illum>.85?.1:1-.7*illum, why:`${name}, ${Math.round(illum*100)}% lit. ${illum>.6?"Bright night, birds may feed in the dark and fly late.":illum<.35?"Dark night, morning feeding flights are more likely.":"Middling moonlight, little effect."}`};
}
function scoreFront(m,prev,P){
  P=prefsOf(P); const dP=m.p7-prev.p7, dT=m.t-prev.t, before=P.front==="before";
  let ps, pTxt;
  if(dP>=3){ps=before?.6:1;pTxt=`pressure up ${dP.toFixed(1)} mb (front just passed)`}
  else if(dP<=-3){ps=before?1:.7;pTxt=`pressure down ${Math.abs(dP).toFixed(1)} mb (storm moving in)`}
  else if(Math.abs(dP)<1.5){ps=.25;pTxt=`pressure flat (${dP>=0?"+":""}${dP.toFixed(1)} mb), stable weather`}
  else {ps=.5;pTxt=`pressure ${dP>0?"up":"down"} ${Math.abs(dP).toFixed(1)} mb`}
  const ts=clamp(-dT/10);
  let s=clamp(.6*ps+.4*ts+(dP>=3&&dT<=-4?.1:0)), note=before?" You set the day a storm moves in as best here.":"";
  if(P.front==="any"){s=.6;note=" You set fronts as not mattering here, so this counts the same every day."}
  return {s, why:`${pTxt}; morning temp ${dT<=0?"down":"up"} ${Math.abs(dT).toFixed(0)}°F vs. yesterday (${m.t.toFixed(0)}°F).${note}`};
}
function fogRisk(date,wx){
  const ds=Object.keys(wx||{}).sort(), i=ds.indexOf(date), m=wx[date]; if(!m||i<0)return null;
  const wet=ds.slice(Math.max(0,i-3),i).some(d=>wx[d].rainDay>=.1);
  const nw=m.nightWind!=null?m.nightWind:m.wind, calm=nw<5&&m.wind<7;
  const clear=(m.nightCloud!=null&&m.nightCloud<40)||m.p7>=1018;
  const sp=isFinite(m.spread)?m.spread:null;
  const mo=+date.slice(5,7), season=mo>=11||mo<=2; // tule fog season
  const stagnant=season&&m.p7>=1024&&nw<6; // strong valley high: fog sits in the valley even when it isn't over the blind
  const southDrift=season&&m.p7>=1020&&m.dir!=null&&m.dir>=110&&m.dir<=250&&m.wind<9;
  let pts=(wet?1:0)+(calm?1:0)+(clear?1:0)+(sp!=null&&sp<=3?1:0)+(sp!=null&&sp<=1.5?1:0)+(stagnant?1:0);
  let lvl=pts>=4?"high":pts>=3?"medium":"low";
  if(!calm&&!southDrift&&lvl!=="low")lvl="medium"; // a real breeze usually keeps it patchy
  if(stagnant&&lvl==="low")lvl="medium"; // never "low" under a big December high
  if(southDrift)lvl=lvl==="low"?"medium":"high";
  const bits=[wet&&"wet ground from recent rain",calm?`calm night (${nw.toFixed(0)} mph)`:`${nw.toFixed(0)} mph overnight wind`,clear&&(m.nightCloud!=null&&m.nightCloud<40?"clear night":"high pressure"),stagnant&&`strong high pressure (${m.p7.toFixed(0)} mb) traps fog in the valley`,southDrift&&"light south breeze can push fog in from the south even if it starts clear",sp!=null&&`air ${sp.toFixed(0)}°F from saturation`].filter(Boolean);
  return {lvl,why:`Fog risk ${lvl}: ${bits.join(", ")}.`};
}
// Fog is scored by how much of 6 AM to noon it covers, not by a single foggy hour. Patchy fog that the forecast
// clears early with a real wind behind it costs a little; fog that sits most of the morning still holds the day down.
const hrName=h=>(h%12||12)+(h<12?" AM":h===12?" PM":" PM");
function fogStats(cov){ // cov: [{h,c,w}] c = share of the hour fogged (0..1), w = wind mph
  const L=cov.length?cov.reduce((s,x)=>s+x.c,0)/cov.length:0, foggy=cov.filter(x=>x.c>0), thick=cov.filter(x=>x.c>=.6);
  const end=foggy.length?Math.max(...foggy.map(x=>x.h))+1:null, after=cov.filter(x=>end!=null&&x.h>=end&&x.w!=null);
  return {fogLoad:L,fogEnd:end,fogHrs:foggy.length,thickHrs:thick.length,postWind:after.length?avg(after.map(x=>x.w)):null,postHrs:after.length};
}
function scoreSky(m,P){
  P=prefsOf(P); let s,txt,cap=null; const windy=Math.round(m.wind)>=6, calm=!windy, overcast=m.cloud>=70, L=m.fogLoad||0;
  if(m.rain>.4){s=m.wind>=10?.7:.4;txt=`Heavy rain (${m.rain.toFixed(2)} in)${m.wind>=10?" with wind. Wet, but birds move.":"."}`}
  else if(m.rain>=.02){s=.6;txt=`Light rain (${m.rain.toFixed(2)} in), ${m.cloud.toFixed(0)}% cloud.`}
  else if(!overcast){s=windy?1:.7;txt=`${m.cloud<30?"Sunny":"Mix of sun and cloud"} (${m.cloud.toFixed(0)}% cloud)${windy?" with wind. Your ideal combo.":", but light wind."}`}
  else if(calm){s=.1;cap=45;txt=`Flat overcast (${m.cloud.toFixed(0)}% cloud) with almost no wind. Nearly as bad as thick fog.`}
  else {s=.55;txt=`Overcast (${m.cloud.toFixed(0)}% cloud) but windy, so birds still move.`}
  if(L>0){
    const kind=m.fogDense?"dense fog":"fog", until=m.fogEnd!=null&&m.fogEnd<=12?`until about ${hrName(m.fogEnd)}`:"through noon";
    const lifts=m.fogEnd!=null&&m.fogEnd<=10&&m.postWind!=null&&m.postWind>=6; // out by 10 with a real wind behind it
    if(L>=.45&&overcast&&calm){s=0;cap=35;txt=`${m.fogDense?"Dense fog":"Fog"} ${until}, then flat overcast (${m.cloud.toFixed(0)}% cloud) with almost no wind. Worst morning there is.`}
    else if(L>=.75){s=0;cap=40;txt=`${m.fogDense?"Dense fog":"Fog"} over most of the morning (${until}). Birds sit and you can't see them.`}
    else if(L>=.45||!lifts){s=.3;cap=65;txt=`${L>=.45?"Fog for much of the morning":"Patchy "+kind} (${until})${!lifts&&L<.45?", and not enough wind behind it to count on it lifting on time":""}. Slow until it burns off.`}
    else if((m.dir>=300||m.dir<=45)&&!overcast&&m.rain<.02){s=1;txt=`Patchy ${kind} early, lifted by a north wind: gone by ${hrName(m.fogEnd)}, then ${Math.round(m.postWind)} mph from the ${compass(m.dir)} and sun. Ideal morning, birds fly as it lifts.`} // Doug 12/11: patchy fog that a north wind lifts is as good as it gets
    else {s=s*(1-L);txt=`Patchy ${kind} early, forecast gone by ${hrName(m.fogEnd)}, then ${Math.round(m.postWind)} mph wind${overcast?"":" and sun"} for the last ${m.postHrs} hour${m.postHrs===1?"":"s"}. Slow start, then birds should fly. ${txt}`}
  }
  if(m.fogRisk&&m.fogRisk.lvl==="medium"&&!m.fog&&!m.denseFog){if(P.sky==="fog"){s=clamp(s+.1);txt+=" Some chance of fog, which you set as good here."}else{s=s*.75;txt+=" Some chance of fog."}}
  // The hunter's own read on this spot (set per spot): fog, gray days or sky not mattering replace the one-size rules above.
  if(P.sky==="fog"&&(L>0||m.fogFromRisk)){s=L>=.75?.85:1;cap=null;txt+=" You set fog as good at this spot, so it counts for the morning here, not against it."}
  else if(P.sky==="fog"&&overcast&&calm){s=Math.max(s,.4);cap=null}
  else if(P.sky==="overcast"&&overcast&&L<.45&&m.rain<=.4){s=calm?.75:1;cap=null;txt+=" You set gray days as best at this spot."}
  else if(P.sky==="overcast"&&!overcast&&L===0&&m.rain<.02){s=s*.7;txt+=" You set gray days as best here, so sun counts for less."}
  else if(P.sky==="any"){s=.7;cap=null;txt+=" You set sky as not mattering here, so fog, gray and sun all score the same."}
  if(m.fogFromRisk)txt+=" The forecast doesn't show fog yet, but the setup is there.";
  if(m.fogRisk&&!m.fogRisk.forecast)txt+=" "+m.fogRisk.why;
  if(m.nws)txt+=` Weather Service: ${m.nws}.`;
  return {s,why:txt,cap};
}
const DD=(a,b)=>Math.round((new Date(b+"T12:00")-new Date(a+"T12:00"))/864e5);
const MD=d=>d.slice(5).replace("-","/");
const SZ=["","small","moderate","solid","big","major"];
function stormEvents(wx,north){
  const ds=Object.keys(wx||{}).sort(), ev=[]; let cur=null;
  for(const d of ds){const x=wx[d]; if(x&&x.rainDay>=.1){if(!cur){cur={days:[]};ev.push(cur)} cur.days.push(d)} else cur=null}
  for(const e of ev){
    const a=ds.indexOf(e.days[0]), b=ds.indexOf(e.days[e.days.length-1]);
    e.rain=e.days.reduce((s,d)=>s+wx[d].rainDay,0); e.wind=Math.max(...e.days.map(d=>wx[d].windMaxDay||0));
    e.peak=e.days.reduce((p,d)=>wx[d].rainDay>wx[p].rainDay?d:p);
    const pB=Math.max(...ds.slice(Math.max(0,a-2),a+1).map(d=>wx[d].p7).filter(v=>v!=null)), pA=Math.min(...ds.slice(a,b+3).map(d=>wx[d].p7).filter(v=>v!=null));
    e.pDrop=isFinite(pB-pA)?pB-pA:0;
    const tB=Math.min(...ds.slice(Math.max(0,a-2),a).map(d=>wx[d].tMinDay)), tA=Math.min(...ds.slice(b+1,b+3).map(d=>wx[d].tMinDay));
    e.tDrop=isFinite(tB-tA)?tB-tA:0;
    const tl=north?Object.keys(north).filter(d=>d>=e.days[0]&&DD(e.days[e.days.length-1],d)<=2).map(d=>north[d]):[];
    e.ncold=tl.length?Math.min(...tl):null;
    e.size=Math.min(5,(e.rain>=1.2?3:e.rain>=.6?2:e.rain>=.25?1:0)+(e.wind>=26?2:e.wind>=18?1:0)+(e.pDrop>=8?1:0)+((e.tDrop>=8||(e.ncold!=null&&e.ncold<=25))?1:0));
    e.when=MD(e.days[0])+(e.days.length>1?"-"+MD(e.days[e.days.length-1]):"");
    e.desc=`${e.when} storm, size ${e.size} of 5 (${SZ[e.size]||"tiny"}: ${e.rain.toFixed(2)} in rain, ${Math.round(e.wind)} mph wind${e.pDrop>=8?`, pressure down ${Math.round(e.pDrop)} mb`:""}${e.tDrop>=8?`, ${Math.round(e.tDrop)}°F colder after`:""})`;
  }
  return ev.filter(e=>e.size>=1);
}
function scorePush(date,north,wx){
  const ev=stormEvents(wx,north), kz=e=>.3+.7*e.size/5, fr=n=>n<=3?1:n<=6?.6:n<=10?.35:.15;
  const ds=Object.keys(wx||{}).sort(), hist=ds.length?DD(ds[0],date):0;
  let fresh=.15,best=null;
  for(const e of ev.filter(e=>e.peak<date)){const v=Math.max(.15,fr(DD(e.peak,date))*kz(e)); if(v>=fresh){fresh=v;best=e}}
  let ft;
  if(!best)ft=`No real storm in the last ${hist} days, so birds here are stale`;
  else{const n=DD(best.peak,date); ft=`Last storm: ${best.desc}, ${n} day${n>1?"s":""} ago. ${n<=3?"Fresh weather to move birds":n<=6?"Birds settling in":n<=10?"Birds getting stale":"Birds are stale"}`}
  const nx=ev.find(e=>e.peak>=date); let inc=0,it;
  if(nx){const u=DD(date,nx.peak); if(u===0)inc=.9*kz(nx); else if(u===1)inc=.7*kz(nx);
    it=u===0?`${nx.desc} hits that day`:u===1?`${nx.desc} arrives the next day, birds move ahead of it`:`next storm: ${nx.desc} in ${u} days`}
  else it="no storm in the forecast";
  const D=new Date(date+"T12:00"),k=n=>new Date(D-n*864e5).toLocaleDateString("en-CA");
  const tl=north?[1,2,3].map(k).map(x=>north[x]).filter(x=>x!=null):[];
  const cold=tl.length?Math.min(...tl):null;
  const coldS=cold==null?0:cold<=15?1:cold<=25?.6+.4*(25-cold)/10:cold<=32?.25+.35*(32-cold)/7:.15;
  const ct=cold==null?"":`; low of ${Math.round(cold)}°F about 275 miles north in the last 3 nights${cold<=20?" (freeze-up up north, birds get pushed down)":cold<=30?" (getting cold up north)":" (mild up north, no push)"}`;
  return {s:Math.max(fresh,inc,coldS),why:`${ft}; ${it}${ct}.`,storm:best,next:nx};
}
function combine(f,W){W=W||WEIGHTS;
  let tot=0,wsum=0; for(const k in WEIGHTS){if(f[k]){tot+=f[k].s*W[k];wsum+=W[k]}}
  return {score:wsum?Math.round(100*tot/wsum):null, coverage:wsum};
}
const grade=s=>s>=80?["Go. Top-tier morning","g"]:s>=65?["Good","g"]:s>=50?["Fair","o"]:s>=35?["Slow","o"]:["Tough. Sleep in?","b"];
const WEATHER_ONLY_CAP=75; // without a bird report the best a morning can grade is "Good", never "Go"
const WEIGHTS={local:23,push:11,wind:20,sky:11,front:4,moon:5};
// A hunter can set their own points for each factor on the How tab. Anything missing or out of range falls back to the
// stock number, and all zeros falls back to the whole stock set, so a bad entry can never blank the forecast.
const WEIGHT_MAX=40;
function weightsOf(w){const o={...WEIGHTS}; if(w&&typeof w==="object")for(const k in WEIGHTS){const v=w[k]==null||w[k]===""?NaN:Math.round(+w[k]);if(isFinite(v)&&v>=0&&v<=WEIGHT_MAX)o[k]=v}
  return Object.keys(o).some(k=>o[k]>0)?o:{...WEIGHTS}}
const isDefaultWeights=w=>{const o=weightsOf(w);return Object.keys(WEIGHTS).every(k=>o[k]===WEIGHTS[k])};
const NAMES={local:"Birds around (your report or members\u2019)",push:"Storm cycle and push from the north",wind:"Wind",sky:"Fog and sun",front:"Front and pressure",moon:"Moon"};
// Wind scale: light 0-5 mph, medium 6-10, strong 11+. Points step up by category. North wind gets a small bonus.
function scoreWind(m,P){
  P=prefsOf(P); const w=m.wind, wr=Math.round(w), g=m.gust!=null?Math.round(m.gust):null;
  const dir=compass(m.dir), mine=P.dirs.length>0, north=!mine&&(m.dir>=300||m.dir<=45);
  const cat=wr>=11?"Strong":wr>=6?"Medium":"Light";
  let s=P.speed==="medium"?(cat==="Medium"?1:cat==="Strong"?(wr>20?.35:.65):.25+.03*wr)
    :P.speed==="light"?(cat==="Light"?1:cat==="Medium"?.65:wr>20?.15:.35)
    :P.speed==="any"?(wr>30?.6:.75)
    :cat==="Strong"?(wr>30?.85:1):cat==="Medium"?.55+.05*(wr-6):.1+.04*wr;
  if(north&&wr>=6)s=clamp(s+.1);
  let dTxt="";
  if(mine&&wr>=4){const off=dirOff(m.dir,P.dirs), set=P.dirs.join(", ");
    if(off<=22.5){s=clamp(s+.15);dTxt=` ${compass8(m.dir)} is one of your best winds here.`}
    else if(off<=45){s=clamp(s+.05);dTxt=` Close to your best wind here (${set}).`}
    else{s=s*.65;dTxt=` Not your wind: you set ${set} as best here.`}}
  const spd=P.speed==="strong"?"":P.speed==="any"?" You set wind speed as not mattering here.":` You set ${P.speed} wind as best here${cat.toLowerCase()===P.speed?"":`, so ${cat.toLowerCase()} wind counts for less`}.`;
  const src=m.windSrc==="nws"?"Weather Service forecast":"model forecast";
  const x=m.windSrc==="nws"&&m.windModel!=null&&Math.abs(m.windModel-w)>=4?` The model says ${Math.round(m.windModel)} mph, so the two sources disagree. Check again the night before.`:"";
  return {s,cat,why:`${cat} ${north?"north ":""}wind, ${wr} mph from the ${dir}${g!=null&&g>wr+2?`, gusts to ${g}`:""} (${src}, windiest 3 hours of 6 AM to noon). ${cat==="Light"?"Too calm, birds circle high and stay put.":cat==="Medium"?"Decent wind, decoys move some.":wr>30?"Very strong, birds fly low but decoying gets tough.":"Strong wind moves birds and works decoys."}${north&&wr>=6?" North wind bonus.":""}${dTxt}${spd}${x}`};
}
const LEVELS={dead:{s:0,label:"Dead, almost no birds"},veryslow:{s:.12,label:"Very few birds"},slow:{s:.3,label:"Slow, a few working"},average:{s:.55,label:"Average"},good:{s:.8,label:"Good numbers"},hot:{s:1,label:"Loaded with birds"}};
// Your own report is the strongest signal. It expires after 6 days, and fades toward average if a big storm or a hard freeze up north lands after it.
function scoreLocal(rep,date,wx,north){
  if(!rep||!LEVELS[rep.lvl])return null;
  const age=DD(rep.d,date); if(age<0||age>6)return null;
  let s=LEVELS[rep.lvl].s;
  const change=stormEvents(wx,north).some(e=>e.size>=4&&e.peak>rep.d&&e.peak<=date)||Object.keys(north||{}).some(x=>x>=rep.d&&x<date&&north[x]<=25);
  if(change)s=s+(.5-s)*Math.min(1,age/3)*.7;
  return {s,why:`You reported "${LEVELS[rep.lvl].label.toLowerCase()}" on ${MD(rep.d)}${age>0?`, ${age} day${age>1?"s":""} before this hunt`:""}.${age>0?(change?" A storm or cold snap since then can bring new birds, so this is faded toward average.":" No weather to move birds since, so it stays the same."):""}`};
}
// Member zones: a fixed grid about 10 miles on a side (0.15 deg lat by 0.18 deg lon). A report carries only its zone, never the pin.
const ZONE_LAT=.15, ZONE_LON=.18;
const zoneOf=(lat,lon)=>"g"+Math.floor((lat+90)/ZONE_LAT)+"_"+Math.floor((lon+180)/ZONE_LON);
function zoneRC(z){const m=/^g(\d+)_(\d+)$/.exec(z||"");return m?[+m[1],+m[2]]:null}
function zoneBox(z){const rc=zoneRC(z);if(!rc)return null;const s=rc[0]*ZONE_LAT-90,w=rc[1]*ZONE_LON-180;return [[s,w],[s+ZONE_LAT,w+ZONE_LON]]}
// Zones within k steps of z (k=1: your zone plus the 8 around it), each with its ring (0 = your zone).
function zoneRing(z,k){const rc=zoneRC(z);if(!rc)return [];const out=[];
  for(let i=-k;i<=k;i++)for(let j=-k;j<=k;j++)out.push({zone:"g"+(rc[0]+i)+"_"+(rc[1]+j),ring:Math.max(Math.abs(i),Math.abs(j))});
  return out.sort((a,b)=>a.ring-b.ring)}
// Server rows from zone_reports -> poolRead input. Only your zone and the ring around it count.
function poolRows(rows,z){const rg={};for(const r of zoneRing(z,1))rg[r.zone]=r.ring;
  return (rows||[]).filter(r=>rg[r.zone]!=null).map(r=>({d:String(r.hunt_date).slice(0,10),bpg:+r.bpg,ring:rg[r.zone]}))}
// Pooled reports from other members. Each row: {d:"YYYY-MM-DD", bpg:birds per gun, ring:0 your zone | 1 next-door zone}.
// No locations, no names: only zone ring, date and birds per gun reach this code.
const POOL_DAYS=6, POOL_FULL=3; // reports older than 6 days drop out; 3 same-zone hunters (next-door counts half) = full weight
const bpgLevel=b=>b<=0?"dead":b<.5?"veryslow":b<1.5?"slow":b<3?"average":b<5?"good":"hot";
function wMedian(xs){const a=[...xs].sort((x,y)=>x.v-y.v),t=a.reduce((s,x)=>s+x.w,0)/2;let c=0;for(const x of a){c+=x.w;if(c>=t)return x.v}return null}
function poolRead(pool,date,wx,north){
  const rows=(pool||[]).filter(r=>r&&r.bpg!=null&&r.bpg>=0&&r.bpg<=7).map(r=>({...r,age:DD(r.d,date)})).filter(r=>r.age>=0&&r.age<=POOL_DAYS);
  if(!rows.length)return null;
  const xs=rows.map(r=>({v:r.bpg,w:(r.ring?.5:1)*(1-r.age/(POOL_DAYS+1))}));
  const med=wMedian(xs), n=rows.filter(r=>!r.ring).length, nn=rows.length-n, eff=n+nn/2, lvl=bpgLevel(med);
  const last=rows.reduce((a,r)=>r.d>a?r.d:a,rows[0].d);
  let s=LEVELS.average.s+(LEVELS[lvl].s-LEVELS.average.s)*Math.min(1,eff/POOL_FULL);
  const change=stormEvents(wx,north).some(e=>e.size>=4&&e.peak>last&&e.peak<=date)||Object.keys(north||{}).some(x=>x>=last&&x<date&&north[x]<=25);
  if(change)s=s+(.55-s)*.5;
  const who=`${n} report${n===1?"":"s"} in your zone${nn?` and ${nn} next door`:""}`;
  return {s,lvl,median:Math.round(med*10)/10,n,nn,full:eff>=POOL_FULL,pooled:true,
    why:`Members: ${LEVELS[lvl].label.toLowerCase()}, median ${(Math.round(med*10)/10).toFixed(1)} birds per gun (${who}, last ${MD(last)}).${eff<POOL_FULL?" Thin data, so it is pulled toward average.":""}${change?" A storm or cold snap since then, so it is faded toward average.":""}`};
}
// One hourly row per local hour: {t:"YYYY-MM-DDTHH", temp,dew,p,wind,gust,dir,vis(m),cloud,code,rain(in), windModel, fog, denseFog, windSrc}
function buildDays(rows){
  const by={}; for(const r of rows){const d=r.t.slice(0,10),hr=+r.t.slice(11,13);(by[d]=by[d]||{})[hr]=r}
  const days={};
  for(const d in by){
    const H=by[d], am=[6,7,8,9,10,11,12].map(x=>H[x]).filter(Boolean); if(am.length<3)continue;
    const all=Object.values(H), pk=(a,k)=>a.map(r=>r[k]).filter(v=>v!=null&&!isNaN(v));
    const ws=pk(am,"wind"), vis=pk(am,"vis"), top=a=>avg([...a].sort((x,y)=>y-x).slice(0,3));
    const u_=avg(am.filter(r=>r.dir!=null&&r.wind!=null).map(r=>Math.sin(r.dir*Math.PI/180)*r.wind)), v_=avg(am.filter(r=>r.dir!=null&&r.wind!=null).map(r=>Math.cos(r.dir*Math.PI/180)*r.wind));
    const fogHours=am.filter(r=>r.code===45||r.code===48).length+vis.filter(v=>v<1000).length, minVis=vis.length?Math.min(...vis):16093;
    const nwsFog=am.some(r=>r.fog), nwsDense=am.some(r=>r.denseFog);
    // Share of each hour fogged: the Weather Service grid where it has an answer, the model's visibility where it doesn't.
    const fogCov=am.map(r=>({h:+r.t.slice(11,13),w:r.wind,c:r.fogCov!=null?r.fogCov:(r.code===45||r.code===48||(r.vis!=null&&r.vis<1000))?1:(r.vis!=null&&r.vis<2000)?.5:0})), fs=fogStats(fogCov);
    const night=[0,1,2,3,4,5,6].map(x=>H[x]).filter(Boolean), sp=[3,4,5,6,7,8].map(x=>H[x]).filter(r=>r&&r.temp!=null&&r.dew!=null).map(r=>r.temp-r.dew);
    const wm=pk(am,"windModel");
    days[d]={t:avg(pk(am,"temp")),p7:(H[7]||am[0]).p,wind:top(ws),windAvg:avg(ws),windModel:wm.length?top(wm):null,windSrc:am.some(r=>r.windSrc==="nws")?"nws":"model",
      gust:Math.max(0,...pk(am,"gust")),dir:u_==null?0:(Math.atan2(u_,v_)*180/Math.PI+360)%360,cloud:avg(pk(am,"cloud"))??50,rain:pk(am,"rain").reduce((a,b)=>a+b,0),
      minVisMi:minVis/1609,fog:fs.fogLoad>0,denseFog:fs.fogLoad>=.75,fogDense:nwsDense||(minVis<400&&fogHours>=3),nwsFog,fogCov,...fs,
      rainDay:pk(all,"rain").reduce((a,b)=>a+b,0),windMaxDay:Math.max(0,...pk(all,"wind")),tMinDay:Math.min(...pk(all,"temp")),
      nightWind:avg(pk(night,"wind")),nightCloud:avg(pk(night.slice(0,6),"cloud")),spread:sp.length?Math.min(...sp):NaN,hours:[5,6,7,8,9,10,11,12].map(x=>H[x]).filter(Boolean)};
  }
  return days;
}
function prepMorning(d,wx,alerts){
  const m={...wx[d]}, a=(alerts||{})[d];
  if(a){ // an advisory fogs the hours it covers, not the whole morning
    const endHr=a.endHr!=null?a.endHr:12, startHr=a.startHr!=null?a.startHr:0;
    m.fogCov=(m.fogCov||[]).map(x=>x.h>=startHr&&x.h<=endHr?{...x,c:Math.max(x.c,a.dense?1:.6)}:x); Object.assign(m,fogStats(m.fogCov));
    m.fogDense=m.fogDense||a.dense; m.nws=a.event+" in effect"+(a.endHr!=null&&a.endHr<12?` until ${hrName(a.endHr+1)}`:"");
    m.fog=m.fogLoad>0; m.denseFog=m.fogLoad>=.75}
  else if(m.nwsFog)m.nws=`${m.thickHrs?"fog":"patchy fog"} in the hourly forecast${m.fogEnd!=null&&m.fogEnd<=12?`, none after ${hrName(m.fogEnd)}`:""}`;
  m.fogRisk=fogRisk(d,wx);
  if(m.fog)m.fogRisk={lvl:m.fogLoad>=.45?"high":"medium",why:"",forecast:true};
  else if(m.fogRisk&&m.fogRisk.lvl==="high"){m.fog=true;m.fogFromRisk=true;m.fogLoad=.5;m.fogEnd=null;m.postWind=null}
  return m;
}
// Whole-day forecast for one date. rep = the hunter's own bird report or null.
// pool = other members' reports near this spot (see poolRead) or null. Your own report wins over the pool.
function scoreDay(d,wx,north,rep,alerts,pool,P,W){W=weightsOf(W);
  const ds=Object.keys(wx).sort(), i=ds.indexOf(d), prev=wx[ds[i-1]], m=prepMorning(d,wx,alerts);
  const own=scoreLocal(rep,d,wx,north), pr=own?null:poolRead(pool,d,wx,north);
  const f={local:own||pr,push:scorePush(d,north,wx),wind:scoreWind(m,P),sky:scoreSky(m,P),front:prev&&m.p7!=null&&prev.p7!=null?scoreFront(m,prev,P):null,moon:scoreMoon(new Date(d+"T06:00"))};
  // No live bird report: assume average birds (not "missing", which let weather alone run to 90+) and cap the day.
  // Capped unless there is your own report or a full pool (3+ members in your zone). A thin pool still moves the score.
  const weatherOnly=!f.local, capped=weatherOnly||(pr&&!pr.full), c=combine(weatherOnly?{...f,local:{s:LEVELS.average.s}}:f,W); let score=c.score, note="";
  if(f.local&&f.local.s<.55)score=Math.round(score*(.6+.4*f.local.s/.55));
  if(capped&&score>WEATHER_ONLY_CAP)score=WEATHER_ONLY_CAP;
  if(weatherOnly){const old=rep&&LEVELS[rep.lvl]&&DD(rep.d,d)>6;
    note=`Weather only${old?`: your bird report from ${MD(rep.d)} is more than 6 days old`:": no bird report"}, so birds are assumed average and this morning can't grade above Good.`}
  else if(pr&&!pr.full)note="Only a few member reports near you, so this morning can't grade above Good.";
  if(f.sky.cap!=null&&score>f.sky.cap){score=f.sky.cap;note=(note?note+" ":"")+`Held down for ${f.sky.cap===35?"fog into calm overcast":f.sky.cap===40?"dense fog":f.sky.cap===45?"calm overcast":"fog"}.`}
  // A storm landing after the bird report can push birds in or out: show a range sized by the storm.
  let low=null,high=null;
  const e=own?stormEvents(wx,north).filter(e=>e.peak>=rep.d&&e.peak<=d&&DD(e.peak,d)<=3).pop():null;
  if(e){const sc=s=>{const g={...f,local:{s}};let x=Math.round(combine(g,W).score*(s<.55?.6+.4*s/.55:1));return f.sky.cap!=null?Math.min(x,f.sky.cap):x};
    low=sc(Math.min(f.local.s,.5-.3*e.size/5));high=sc(.5+.3*e.size/5);if(high<score+3){low=high=null}else note+=` The ${e.when} storm could push birds in or out.`}
  return {date:d,score,coverage:c.coverage,weatherOnly,note:note.trim(),low,high,f,m,c:condTags(m,prev)};
}
// ---------- what works at this spot: the hunter's own read, then their log ----------
// Every blind is different: one guy does best on a north wind and sun, the guy across the pond on a south wind and fog.
// The hunter sets what they believe works (all optional, a few taps). Scoring for that spot uses it in place of the
// one-size rules. Hunters' beliefs are often wrong, so logged hunts at the spot then nudge the number, and spotModel
// says plainly when the log disagrees with the settings. Lives on the phone only; never sent to the member pool.
const BAG_LIMIT=7, K_DEFAULT=5, CURVE_MID=55, CURVE_W=9;
const DIR8=["N","NE","E","SE","S","SW","W","NW"];
const compass8=d=>DIR8[Math.round(((d%360)+360)%360/45)%8];
const dirDeg=n=>{const i=DIR8.indexOf(n);if(i>=0)return i*45;const j=["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"].indexOf(n);return j>=0?j*22.5:null};
const angOff=(a,b)=>{const x=Math.abs(((a-b)%360+360)%360);return x>180?360-x:x};
const dirOff=(deg,dirs)=>Math.min(...dirs.map(n=>angOff(deg,dirDeg(n))));
const PREF_DEFAULT={dirs:[],speed:"strong",sky:"sun",front:"after",good:K_DEFAULT,limit:BAG_LIMIT};
const PREF_OPTS={speed:["strong","medium","light","any"],sky:["sun","overcast","fog","any"],front:["after","before","any"]};
// Defaults reproduce the stock rules exactly: strong wind, north wind bonus, sun with wind best, fog bad, day after a front.
function prefsOf(p){p=p||{};const o={...PREF_DEFAULT};
  if(Array.isArray(p.dirs))o.dirs=[...new Set(p.dirs.filter(d=>DIR8.includes(d)))];
  for(const k in PREF_OPTS)if(PREF_OPTS[k].includes(p[k]))o[k]=p[k];
  if(+p.limit>=1&&+p.limit<=25)o.limit=Math.round(+p.limit);
  if(+p.good>0)o.good=Math.min(o.limit,+p.good);
  return o}
const isDefaultPrefs=p=>{const o=prefsOf(p);return !o.dirs.length&&o.speed==="strong"&&o.sky==="sun"&&o.front==="after"&&o.good===K_DEFAULT&&o.limit===BAG_LIMIT};
const speedCat=w=>w==null?null:Math.round(w)>=11?"strong":Math.round(w)>=6?"medium":"light";
// Condition tags for one morning, stored with the forecast so a logged hunt knows what the weather was.
function condTags(m,prev){
  const dP=prev&&m.p7!=null&&prev.p7!=null?m.p7-prev.p7:null;
  return {dir:m.wind!=null&&Math.round(m.wind)>=4?compass8(m.dir):null,speed:speedCat(m.wind),
    sky:m.rain>=.02?"rain":(m.fogLoad||0)>=.3||m.fogFromRisk?"fog":m.cloud>=70?"overcast":"sun",
    front:dP==null?null:dP>=1.5?"after":dP<=-1.5?"before":"flat"}}
// ---------- the weather kept with each logged hunt ----------
// w = {src:"obs"|"fcst", wind, gust, dir (degrees), t (F), cloud (%), fog (share of the morning, 0 to 1), rain (in), p (mb), stn}
// "fcst" is the Weather Service forecast the app had for that morning. "obs" is what a Weather Service station measured.
const r1=v=>v==null||isNaN(v)?null:Math.round(v*10)/10;
function wxSnap(m){if(!m||m.wind==null)return null;
  return {src:"fcst",wind:r1(m.wind),gust:r1(m.gust),dir:Math.round(m.dir||0),t:r1(m.t),cloud:r1(m.cloud),fog:r1(m.fogLoad||0),rain:r1(m.rain||0),p:r1(m.p7)}}
const CLOUD_PCT={SKC:0,CLR:0,FEW:20,SCT:45,BKN:75,OVC:100,VV:100};
// One station's readings (api.weather.gov observation features) boiled down to the 6 AM to noon morning of one date.
// Wind is the windiest three hours, the same way the forecast is scored. Null when the station has under three hours.
function obsMorning(feats,date,tz){const H={};
  for(const f of feats||[]){const p=f&&f.properties;if(!p||!p.timestamp)continue;const k=localKey(new Date(p.timestamp),tz);if(k.slice(0,10)!==date)continue;
    const h=+k.slice(11,13);if(h<6||h>12)continue;(H[h]=H[h]||[]).push(p)}
  const hrs=Object.keys(H).map(Number).sort((a,b)=>a-b), val=(p,k)=>p[k]&&p[k].value!=null?p[k].value:null, nums=a=>a.filter(v=>v!=null&&!isNaN(v));
  const hw=[], fogH=[]; let gust=0, u=0, v=0, rain=0; const ts=[], cl=[];
  for(const h of hrs){const ps=H[h], w=nums(ps.map(p=>toMph(val(p,"windSpeed"),p.windSpeed&&p.windSpeed.unitCode)));
    if(w.length)hw.push(avg(w));
    for(const p of ps){const s=toMph(val(p,"windSpeed"),p.windSpeed&&p.windSpeed.unitCode), d=val(p,"windDirection"), g=toMph(val(p,"windGust"),p.windGust&&p.windGust.unitCode);
      if(g!=null&&g>gust)gust=g; if(s!=null&&d!=null){u+=Math.sin(d*Math.PI/180)*s;v+=Math.cos(d*Math.PI/180)*s}
      const t=val(p,"temperature"); if(t!=null)ts.push(t*9/5+32);
      const ls=(p.cloudLayers||[]).map(l=>CLOUD_PCT[l.amount]).filter(x=>x!=null); if(ls.length)cl.push(Math.max(...ls))}
    fogH.push(ps.some(p=>(val(p,"visibility")!=null&&val(p,"visibility")<1000)||/fog/i.test(p.textDescription||""))?1:0);
    rain+=Math.max(0,...nums(ps.map(p=>val(p,"precipitationLastHour"))),0)/25.4}
  if(hw.length<3)return null;
  const top=[...hw].sort((a,b)=>b-a).slice(0,3), wind=avg(top), p7=(H[7]||H[hrs[0]]).map(p=>val(p,"seaLevelPressure")??val(p,"barometricPressure")).find(x=>x!=null);
  return {src:"obs",wind:r1(wind),gust:r1(Math.max(gust,wind)),dir:Math.round((Math.atan2(u,v)*180/Math.PI+360)%360),t:r1(avg(ts)),cloud:cl.length?r1(avg(cl)):null,
    fog:r1(avg(fogH)),rain:Math.round(rain*100)/100,p:p7!=null?r1(p7/100):null}}
const skyOf=w=>w.rain>=.02?"rain":(w.fog||0)>=.3?"fog":w.cloud==null?null:w.cloud>=70?"overcast":"sun";
// The same tags the forecast saves (wind direction, strength, sky), worked out from a hunt's kept weather.
function wxTags(w){if(!w)return {};return {dir:w.wind!=null&&Math.round(w.wind)>=4?compass8(w.dir):null,speed:speedCat(w.wind),sky:skyOf(w),front:null}}
const SKY_WORD={sun:"sun",overcast:"overcast",fog:"fog",rain:"rain"}, FRONT_WORD={after:"pressure rising",before:"pressure falling",flat:"pressure steady"};
// One plain line for the log table. Measured weather first, else the forecast kept with the hunt, else the saved tags.
function wxLine(e){if(!e)return "";const w=e.w, c=e.c||{}, bits=[];
  if(w&&w.wind!=null){const sp=Math.round(w.wind), g=Math.round(w.gust||0);
    bits.push(sp<4?"Calm, under 4 mph":`${compass8(w.dir)} ${sp} mph${g>=sp+5?", gusts "+g:""}`);
    const s=skyOf(w)||c.sky; if(s)bits.push(SKY_WORD[s]+(s!=="fog"&&w.fog>0?", some fog":"")); if(w.t!=null)bits.push(Math.round(w.t)+"\u00b0F");
    if(FRONT_WORD[c.front])bits.push(FRONT_WORD[c.front]);
    return bits.join(", ")+(w.src==="obs"?" (measured)":" (forecast)")}
  if(c.speed)bits.push((c.dir?c.dir+" ":"")+LABEL.speed[c.speed]); if(c.sky)bits.push(SKY_WORD[c.sky]); if(FRONT_WORD[c.front])bits.push(FRONT_WORD[c.front]);
  return bits.length?bits.join(", ")+" (forecast)":""}
// Average birds per gun by wind direction, wind strength and sky, best first, so the log shows what weather has produced.
function logWeather(entries){const g={};
  for(const e of entries||[]){if(!e||!(e.guns>0)||!(e.birds>=0))continue;const c={...logConds(e)}, m=e.w?wxTags(e.w):{}; for(const k in m)if(m[k])c[k]=m[k]; // measured weather beats the forecast tags
    for(const [dim,v] of [["Wind from",c.dir],["",c.speed&&LABEL.speed[c.speed]],["",c.sky&&SKY_WORD[c.sky]]]){if(!v)continue;
      const k=(dim?dim+" "+v:v[0].toUpperCase()+v.slice(1)), x=(g[k]=g[k]||{label:k,n:0,sum:0});x.n++;x.sum+=e.birds/e.guns}}
  return Object.values(g).map(x=>({label:x.label,n:x.n,pg:x.sum/x.n})).sort((a,b)=>b.pg-a.pg||b.n-a.n)}
// A logged hunt's conditions: the forecast tags saved with it, else the hunt journal's weather (hunter's edits first).
function logConds(e){if(!e)return {};if(e.c)return e.c;if(e.w)return wxTags(e.w);
  const v=f=>e.wxEdit&&e.wxEdit[f]!=null&&e.wxEdit[f]!==""?e.wxEdit[f]:e.wx&&e.wx[f]!=null?e.wx[f]:null;
  const w=v("wind"), d=v("dir"), sky=v("sky"), tr=e.wx&&e.wx.trend, dd=d!=null?dirDeg(String(d)):null;
  return {dir:dd!=null&&w!=null&&+w>=4?compass8(dd):null,speed:w!=null?speedCat(+w):null,
    sky:sky==null?null:/fog/i.test(sky)?"fog":/rain|snow/i.test(sky)?"rain":/overcast/i.test(sky)?"overcast":"sun",
    front:tr==="rising"?"after":tr==="falling"?"before":tr==="steady"?"flat":null}}
const LABEL={speed:{strong:"strong wind",medium:"medium wind",light:"light wind"},sky:{sun:"sun",overcast:"gray days",fog:"fog",rain:"rain"},front:{after:"the day after a front",before:"the day a storm moves in",flat:"steady pressure"}};
const K_PRIOR=3, ADJ_PRIOR=4;
// spotModel: k (birds per gun on a great morning here), how the log shifts the number by condition, and plain-English
// notes where the log backs up or contradicts the hunter's settings. log rows: {date,guns,birds,score,c?|wx?}.
function spotModel(prefs,log){
  const P=prefsOf(prefs), rows=(log||[]).filter(r=>r&&r.score>0&&r.guns>0&&r.birds>=0).map(r=>({pg:r.birds/r.guns,cv:curve(r.score),c:logConds(r)}));
  const kr=rows.filter(r=>r.cv>=.15); // a slow morning says little about how good the spot gets
  const k=Math.min(P.limit*1.25,(P.good*K_PRIOR+kr.reduce((s,r)=>s+Math.min(P.limit*1.5,r.pg/r.cv),0))/(K_PRIOR+kr.length));
  const adj={};
  for(const r of rows){const e=Math.log((r.pg+.5)/(Math.min(P.limit,k*r.cv)+.5));
    for(const dim of ["dir","speed","sky","front"]){const v=r.c[dim];if(!v)continue;const a=((adj[dim]=adj[dim]||{})[v]=adj[dim][v]||{sum:0,n:0});a.sum+=e;a.n++}}
  for(const dim in adj)for(const v in adj[dim]){const a=adj[dim][v];a.a=a.sum/(a.n+ADJ_PRIOR)}
  const notes=[], f1=x=>x.toFixed(1), mean=a=>a.reduce((s,r)=>s+r.pg,0)/a.length;
  const check=(set,match,known,said)=>{const has=rows.filter(r=>known(r.c)), m=has.filter(r=>match(r.c)), o=has.filter(r=>!match(r.c));
    if(!set||m.length<2||o.length<2)return; const am=mean(m), ao=mean(o);
    if(ao-am>=1&&ao>=am*1.3)notes.push({dim:said[0],agree:false,text:`You set ${said[1]} as best here, but your log says otherwise: ${o.length} hunts in other conditions averaged ${f1(ao)} birds a gun, ${m.length} with ${said[1]} averaged ${f1(am)}. The forecast is shifting toward your log.`});
    else if(am-ao>=1&&am>=ao*1.3)notes.push({dim:said[0],agree:true,text:`Your log backs up ${said[1]}: ${m.length} hunts averaged ${f1(am)} birds a gun, ${o.length} in other conditions averaged ${f1(ao)}.`})};
  check(P.dirs.length,c=>dirOff(dirDeg(c.dir),P.dirs)<=22.5,c=>!!c.dir,["dir",`${P.dirs.join(", ")} wind`]);
  check(P.speed!=="any",c=>c.speed===P.speed,c=>!!c.speed,["speed",LABEL.speed[P.speed]]);
  check(P.sky!=="any",c=>c.sky===P.sky,c=>!!c.sky&&c.sky!=="rain",["sky",LABEL.sky[P.sky]]);
  check(P.front!=="any",c=>c.front===P.front,c=>!!c.front,["front",LABEL.front[P.front]]);
  return {k,n:kr.length,logs:rows.length,limit:P.limit,good:P.good,adj,notes,prefs:P}}
// How the log shifts one morning, from its condition tags. Needs 2+ logged hunts in a condition before it moves anything.
function spotMult(sm,c){if(!sm||!c)return {m:1,why:[]};let x=0;const why=[];
  for(const dim of ["dir","speed","sky","front"]){const a=sm.adj&&sm.adj[dim]&&sm.adj[dim][c[dim]];if(!a||a.n<2)continue;x+=a.a;
    if(Math.abs(a.a)>=.08){const nm=dim==="dir"?`${c.dir} wind`:LABEL[dim][c[dim]];why.push(`${nm} has run ${a.a>0?"better":"worse"} than forecast on your ${a.n} logged hunts`)}}
  return {m:clamp(Math.exp(x),.7,1.4),why}}
const bpgFor=(score,sm,c)=>score==null?null:!sm?bpg(score):Math.round(Math.min(sm.limit,sm.k*curve(score)*spotMult(sm,c).m)*10)/10;
// Birds per gun: the number the hunter sees, one decimal. The 0-100 score stays internal.
// The score maps onto an S curve, not a straight line: bad mornings sit near zero, fair ones run about a third of a
// good day, and a top weather morning (the 75 weather-only cap) runs about 90% of k. k = birds per gun on a great
// morning at this spot: the hunter's own answer to start, then pulled toward their logged hunts. Never above the bag limit.
const sig=x=>1/(1+Math.exp(-(x-CURVE_MID)/CURVE_W));
const curve=s=>s==null?null:clamp((sig(s)-sig(0))/(sig(100)-sig(0)));
const bpg=(score,k,limit)=>score==null?null:Math.round(Math.min(limit||BAG_LIMIT,(k||K_DEFAULT)*curve(score))*10)/10;
function bpgFactor(log,prefs){const sm=spotModel(prefs,log);return {k:sm.k,n:sm.n}}
// NWS grid series: [{validTime:"2026-12-10T14:00:00+00:00/PT3H", value}] -> {localHourKey: value}
function isoHours(dur){const m=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(dur||"");return m?(+(m[1]||0))*24+(+(m[2]||0))||1:1}
function localKey(date,tz){const p=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(date),g=t=>p.find(x=>x.type===t).value;return `${g("year")}-${g("month")}-${g("day")}T${g("hour")==="24"?"00":g("hour")}`}
function expandGrid(series,tz,conv){const out={};for(const v of (series&&series.values)||[]){const [st,du]=String(v.validTime).split("/"),t0=new Date(st),n=isoHours(du);if(isNaN(t0))continue;
    for(let i=0;i<n;i++)out[localKey(new Date(+t0+i*36e5),tz)]=conv?conv(v.value):v.value}return out}
const toMph=(v,unit)=>v==null?null:/m_s/.test(unit||"")?v*2.23694:/kn|kt/.test(unit||"")?v*1.15078:/mi_h|mph/.test(unit||"")?v:v*.621371;
// Lay the Weather Service grid over the model rows: wind, gusts, direction and sky come from NWS wherever it has them.
// Rain, snow or storms in one hour of the Weather Service grid's weather list, as a word for the day's weather table. "" when the hour is dry
// or the grid only gives a slight chance. Display only.
function wetWord(list){let best="";const rank={"T-storms":4,Snow:3,Rain:2,Showers:2,Drizzle:1};
  for(const x of list||[]){if(!x||!x.weather||/slight/.test(x.coverage||""))continue;const w=x.weather, sure=/likely|definite|numerous|widespread|occasional|periods|frequent|intermittent/.test(x.coverage||"");
    const word=/thunder/.test(w)?"T-storms":/snow|sleet|ice|freezing/.test(w)?"Snow":/shower/.test(w)?"Showers":/rain/.test(w)?"Rain":/drizzle/.test(w)?"Drizzle":""; if(!word)continue;
    const out=sure?word:"Chance "+word.toLowerCase().replace("t-storms","storms"); if(!best||rank[word]+(sure?10:0)>best.r){best={r:rank[word]+(sure?10:0),t:out}}}
  return best?best.t:""}
const wetCode=c=>c>=95?"T-storms":(c>=71&&c<=77)||c===85||c===86?"Snow":c>=80&&c<=82?"Showers":c>=61&&c<=67?"Rain":c>=51&&c<=57?"Drizzle":""; // the model's weather code, used when the grid did not load
function mergeNws(rows,grid,tz){
  if(!grid)return rows; const P=grid, u=k=>P[k]&&P[k].uom;
  const ws=expandGrid(P.windSpeed,tz,v=>toMph(v,u("windSpeed"))), wg=expandGrid(P.windGust,tz,v=>toMph(v,u("windGust"))), wd=expandGrid(P.windDirection,tz), sky=expandGrid(P.skyCover,tz), wxs=expandGrid(P.weather,tz), vis=expandGrid(P.visibility,tz,v=>v==null?null:/km/.test(u("visibility")||"")?v*.621371:v/1609.34);
  const tmp=expandGrid(P.temperature,tz,v=>v==null?null:/degF/.test(u("temperature")||"")?v:v*9/5+32), pop=expandGrid(P.probabilityOfPrecipitation,tz);
  for(const r of rows){const k=r.t.slice(0,13); r.windModel=r.wind;
    if(ws[k]!=null){r.wind=ws[k];r.windSrc="nws"; if(wg[k]!=null)r.gust=Math.max(wg[k],ws[k]); if(wd[k]!=null)r.dir=wd[k]}
    if(sky[k]!=null){r.cloud=sky[k];r.skySrc="nws"}
    if(vis[k]!=null)r.visNws=vis[k];
    if(tmp[k]!=null)r.tempNws=tmp[k]; if(pop[k]!=null)r.pop=pop[k]; if(Array.isArray(wxs[k]))r.wetNws=wetWord(wxs[k]); // shown on the day's weather table only; scoring keeps its own fields
    const w=Array.isArray(wxs[k])?wxs[k].filter(x=>x&&/fog/.test(x.weather||"")):[];
    if(Array.isArray(wxs[k])){const cv=x=>{const c=x.coverage||"", dense=/heavy/.test(x.intensity||""); // "heavy" is the grid's tag for dense fog
        return /widespread|definite|likely|numerous/.test(c)?1:/areas|scattered/.test(c)?(dense?.75:.6):(dense?.4:.3)};
      r.fogCov=w.length?Math.max(...w.map(cv)):0;
      if(w.length){r.fog=true;r.denseFog=w.some(x=>/heavy/.test(x.intensity||""))}}}
  return rows;
}
// ---------- fog right now: pure helpers (no network) ----------
// GOES-West covers the West, GOES-East the rest. NASA GIBS posts a GeoColor frame every 10 minutes, about 30 to 50 minutes late.
const goesSat=lon=>lon<-105?"West":"East";
function gibsTimes(nowMs,n){const step=6e5, t0=Math.floor((nowMs-20*6e4)/step)*step, out=[]; // newest candidate first
  for(let i=0;i<(n||13);i++)out.push(new Date(t0-i*step).toISOString().slice(0,19)+"Z");return out}
function loopTimes(latestIso,n){const t=Date.parse(latestIso), out=[];for(let i=(n||12)-1;i>=0;i--)out.push(new Date(t-i*6e5).toISOString().slice(0,19)+"Z");return out}
function milesBetween(a1,o1,a2,o2){const r=Math.PI/180, dA=(a2-a1)*r, dO=(o2-o1)*r, h=Math.sin(dA/2)**2+Math.cos(a1*r)*Math.cos(a2*r)*Math.sin(dO/2)**2;return 3958.8*2*Math.asin(Math.min(1,Math.sqrt(h)))}
function nearest(list,lat,lon,k,maxMi){return list.map(x=>Object.assign({},x,{mi:milesBetween(lat,lon,x.lat,x.lon)})).filter(x=>maxMi==null||x.mi<=maxMi).sort((a,b)=>a.mi-b.mi).slice(0,k)}
// Lowest broken, overcast or sky-obscured layer from an NWS observation, in feet. null = no ceiling reported.
function ceilingFt(layers){let lo=null;for(const c of layers||[]){if(!/BKN|OVC|VV/.test(c.amount||""))continue;const b=c.base&&c.base.value;
  if(b==null)continue;const ft=/km/.test(c.base.unitCode||"")?b*3281:b*3.281;if(lo==null||ft<lo)lo=ft}return lo==null?null:Math.round(ft100(lo))}
const ft100=x=>Math.round(x/100)*100;
// Fog read from nearby stations: fogged = visibility under 1 mile or ceiling at or under 500 ft.
function fogRead(st){const ok=st.filter(s=>s.visMi!=null||s.ceil!=null);if(!ok.length)return null;
  const fogged=s=>(s.visMi!=null&&s.visMi<1)||(s.ceil!=null&&s.ceil<=500), f=ok.filter(fogged), clear=ok.filter(s=>!fogged(s));
  let top=null;if(f.length&&clear.length){const hiFog=Math.max(...f.map(s=>s.elevFt||0)), up=clear.filter(s=>(s.elevFt||0)>hiFog+300).sort((a,b)=>a.elevFt-b.elevFt)[0];if(up)top={ft:up.elevFt,name:up.name}}
  return {n:ok.length,fogged:f.length,top,text:!f.length?"No nearby station reports fog right now.":`${f.length} of ${ok.length} nearby stations report fog or a ceiling at 500 ft or lower.`+(top?` ${top.name}, up at ${top.ft.toLocaleString()} ft, is clear, so the fog top is below that.`:"")}}
// STAR live loop sector for the pin (5 minute imagery, a picture rather than a map).
function starSector(lat,lon){if(lon<-105)return {sat:"G18",sec:lon<-114?(lat>=42?"pnw":"psw"):(lat>=41?"nr":"sr")};
  return {sat:"G19",sec:lon<-97?(lat>=40?"np":"sp"):lon<-87?(lat>=37?"umv":"smv"):lat>=40?(lon<-78?"cgl":"ne"):"se"}}
// ---------- legal shoot time ----------
// Sunrise and sunset from the NOAA solar calculator equations (Meeus), with the standard 0.833 degree allowance for
// refraction and the sun's disk: the same definition the almanacs and the state shoot time tables use. Pure math, no feed.
// date "YYYY-MM-DD" is the local day at the spot. Returns UTC ms, or null where the sun does not rise or set that day.
function sunTimes(date,lat,lon){const R=Math.PI/180, sin=x=>Math.sin(x*R), cos=x=>Math.cos(x*R), tan=x=>Math.tan(x*R);
  const day0=Date.UTC(+date.slice(0,4),+date.slice(5,7)-1,+date.slice(8,10));
  const at=min=>{const T=((day0+min*6e4)/864e5+2440587.5-2451545)/36525;
    const L0=(280.46646+T*(36000.76983+T*.0003032))%360, M=357.52911+T*(35999.05029-.0001537*T), e=.016708634-T*(.000042037+.0000001267*T);
    const C=sin(M)*(1.914602-T*(.004817+.000014*T))+sin(2*M)*(.019993-.000101*T)+sin(3*M)*.000289, om=125.04-1934.136*T;
    const app=L0+C-.00569-.00478*sin(om), ob=23+(26+(21.448-T*(46.815+T*(.00059-T*.001813)))/60)/60+.00256*cos(om);
    const dec=Math.asin(sin(ob)*sin(app))/R, y=tan(ob/2)**2;
    const eqt=4*(y*sin(2*L0)-2*e*sin(M)+4*e*y*sin(M)*cos(2*L0)-.5*y*y*sin(4*L0)-1.25*e*e*sin(2*M))/R;
    const ch=cos(90.833)/(cos(lat)*cos(dec))-tan(lat)*tan(dec);
    return {noon:720-4*lon-eqt, ha:Math.abs(ch)>1?null:Math.acos(ch)/R}};
  const solve=sign=>{let m=720-4*lon;for(let i=0;i<3;i++){const a=at(m);if(a.ha==null)return null;m=a.noon+sign*4*a.ha}return day0+m*6e4};
  const rise=solve(-1), set=solve(1);return rise==null||set==null?null:{rise,set}}
// Legal shoot time for waterfowl: one-half hour before sunrise to sunset (California 14 CCR 506, same as the federal
// rule in 50 CFR 20.23). Rounded to the safe side: the start rounds up to the next whole minute, plus one minute of
// margin, and the end rounds down. With that margin the start is never ahead of the state's printed shoot time table
// (the one a warden carries) in any of its 12 areas, and the end is never after it. Sunrise is shown to the nearest minute.
const SHOOT_MARGIN_MIN=1;
// The one California exception: on or next to the waters of Morro Bay shooting starts at 7:00 AM.
const MORRO={lat:35.34,lon:-120.85,mi:5};
function shootTimes(date,lat,lon,tz){const s=sunTimes(date,lat,lon);if(!s)return null;
  const rise=Math.round(s.rise/6e4)*6e4, end=Math.floor(s.set/6e4)*6e4, morro=milesBetween(lat,lon,MORRO.lat,MORRO.lon)<=MORRO.mi;
  const f=ms=>new Intl.DateTimeFormat("en-US",{timeZone:tz,hour:"numeric",minute:"2-digit"}).format(new Date(ms)).replace(/\u202f/g," ");
  const start=morro?zonedMs(date,7,0,tz):Math.ceil(s.rise/6e4)*6e4-18e5+SHOOT_MARGIN_MIN*6e4;
  return {start,end,sunrise:rise,startTxt:f(start),endTxt:f(end),sunriseTxt:f(rise),morro}}
// Wind at the minute legal shooting starts. The feeds are hourly, so the reading is read between the two hours
// on either side of the start (6:57 AM is nearly all of the 7 AM hour). Direction is blended as a vector so 350 and 10
// come out north, not south. hours: [{h,w,g,d}] as on a forecast day. Null when the hours do not cover the start.
function windAt(hours,hr){
  const H=(hours||[]).filter(x=>x&&x.w!=null).sort((a,b)=>a.h-b.h); if(!H.length||hr==null||isNaN(hr))return null;
  let a=null,b=null; for(const x of H){if(x.h<=hr)a=x; else if(!b)b=x}
  if(!a||!b){const one=a||b; return Math.abs(one.h-hr)<=1?{w:one.w,g:one.g!=null?Math.max(one.g,one.w):null,d:one.d!=null?one.d:null}:null}
  if(b.h-a.h>2)return null;
  const k=(hr-a.h)/(b.h-a.h), mix=(x,y)=>x==null?y:y==null?x:x+(y-x)*k, R=Math.PI/180, w=mix(a.w,b.w), g=mix(a.g,b.g);
  let d=null; if(a.d!=null&&b.d!=null){const u=(1-k)*Math.sin(a.d*R)*Math.max(a.w,.1)+k*Math.sin(b.d*R)*Math.max(b.w,.1), v=(1-k)*Math.cos(a.d*R)*Math.max(a.w,.1)+k*Math.cos(b.d*R)*Math.max(b.w,.1); d=(Math.atan2(u,v)/R+360)%360}
  else d=a.d!=null?a.d:b.d;
  return {w,g:g!=null?Math.max(g,w):null,d}}
// The wind reading for one forecast day at its legal shoot time start, at this pin. Null where there is no shoot time
// or the hourly forecast does not reach it; the caller then falls back to the morning figure and says so.
function shootWind(hours,date,lat,lon,tz){const st=shootTimes(date,lat,lon,tz); if(!st)return null;
  const p=new Intl.DateTimeFormat("en-US",{timeZone:tz,hourCycle:"h23",hour:"2-digit",minute:"2-digit"}).formatToParts(new Date(st.start)), n=t=>+p.find(x=>x.type===t).value;
  const hr=n("hour")%24+n("minute")/60, r=windAt(hours,hr); return r?{...r,hr,startTxt:st.startTxt}:null}
// ---------- five mornings and good-morning alerts ----------
// The next five mornings from the raw feeds. After noon today's morning is over, so the list starts tomorrow.
// Used by the web app and by the phone app's background check, so both show the same numbers.
function forecastDays(model,nws,north,rep,pool,nowMs,prefs,weights){
  const tz=model.tz||(nws&&nws.tz), rows=mergeNws(model.rows,nws&&nws.grid,tz), wx=buildDays(rows);
  const dates=Object.keys(wx).sort(), nowKey=localKey(new Date(nowMs),tz), today=nowKey.slice(0,10), late=+nowKey.slice(11,13)>=12;
  const i0=Math.max(1,dates.indexOf(today)+(late?1:0)), days=[];
  for(const d of dates.slice(i0,i0+5)){const r=scoreDay(d,wx,north||{},rep,nws&&nws.alerts,pool,prefs,weights);
    days.push({date:r.date,score:r.score,weatherOnly:r.weatherOnly,low:r.low,high:r.high,note:r.note,coverage:r.coverage,
      f:Object.fromEntries(Object.keys(WEIGHTS).map(k=>[k,r.f[k]?{s:r.f[k].s,why:r.f[k].why}:null])),
      c:r.c,wind:r.m.wind,gust:r.m.gust,dir:r.m.dir,windSrc:r.m.windSrc,fog:r.m.fogRisk?r.m.fogRisk.lvl:"",
      hours:r.m.hours.map(h=>({h:+h.t.slice(11,13),w:h.wind,g:h.gust,d:h.dir})),wx:wxSnap(r.m),wxh:dayWeather(rows,d)})}
  return {tz,today,days,next:comingHours(rows,nowKey,8)};
}
// One date's weather hour by hour, 3 AM to 9 PM, for the panel that opens when a day is tapped. Display only: nothing here is scored.
// Wind, sky and visibility are the Weather Service grid where it answered (src "nws"); temperature and chance of rain too.
// Rain amount and pressure are the model's. t temp F, pop chance of rain %, rain inches, vis miles, p pressure hPa.
function dayWeather(rows,date){const n1=v=>v==null||isNaN(v)?null:Math.round(v*10)/10;
  return rows.filter(r=>r.t.slice(0,10)===date&&+r.t.slice(11,13)>=3&&+r.t.slice(11,13)<=21).map(r=>{
    const fc=r.fogCov!=null?r.fogCov:(r.code===45||r.code===48||(r.vis!=null&&r.vis<1000))?1:0, t=r.tempNws!=null?r.tempNws:r.temp;
    const wet=fc>=.6?"":r.wetNws!=null?r.wetNws:wetCode(r.code);
    return {h:+r.t.slice(11,13),sky:wet||skyWord(r.cloud,fc),wet:!!wet,cloud:n1(r.cloud),fog:fc,t:n1(t),pop:r.pop!=null?Math.round(r.pop):null,rain:r.rain!=null?Math.round(r.rain*100)/100:null,
      w:n1(r.wind),g:n1(r.gust),d:r.dir!=null?Math.round(r.dir):null,vis:r.visNws!=null?n1(r.visNws):r.vis!=null?n1(r.vis/1609.34):null,p:n1(r.p),
      src:r.windSrc==="nws"?"nws":"model",tSrc:r.tempNws!=null?"nws":"model"}})}
// The hours of dayWeather between two clock hours (the legal shooting day), and the short read on them: temperature range,
// top chance of rain, rain total, lowest visibility, and which way the pressure moved.
function weatherWindow(hours,fromHr,toHr){return (hours||[]).filter(x=>x.h>=Math.floor(fromHr)&&x.h<=Math.ceil(toHr))}
function weatherSum(hours){const H=hours||[]; if(!H.length)return null; const pk=k=>H.map(x=>x[k]).filter(v=>v!=null&&!isNaN(v));
  const t=pk("t"), pop=pk("pop"), rain=pk("rain"), vis=pk("vis"), p=pk("p"), w=pk("w"), g=pk("g"), dp=p.length>1?p[p.length-1]-p[0]:null;
  return {lo:t.length?Math.round(Math.min(...t)):null,hi:t.length?Math.round(Math.max(...t)):null,pop:pop.length?Math.max(...pop):null,
    rain:rain.length?Math.round(rain.reduce((a,b)=>a+b,0)*100)/100:null,minVis:vis.length?Math.min(...vis):null,fogHours:H.filter(x=>x.fog>=.6).length,patchyHours:H.filter(x=>x.fog>0&&x.fog<.6).length,
    windMax:w.length?Math.round(Math.max(...w)):null,gustMax:g.length?Math.round(Math.max(...g)):null,
    pIn:p.length?Math.round(p[0]*.02953*100)/100:null,pEndIn:p.length?Math.round(p[p.length-1]*.02953*100)/100:null,pTrend:dp==null?null:dp>=1.5?"rising":dp<=-1.5?"falling":"steady"}}
// The next n hours at the pin, starting with the current hour: what the sky is forecast to do.
const skyWord=(cloud,fogCov)=>fogCov>=.6?"Fog":fogCov>0?"Patchy fog":cloud==null?"":cloud<25?"Clear":cloud<60?"Partly cloudy":cloud<88?"Mostly cloudy":"Overcast";
function comingHours(rows,nowKey,n){
  return rows.filter(r=>r.t>=nowKey).slice(0,n||8).map(r=>{const fc=r.fogCov!=null?r.fogCov:(r.code===45||r.code===48||(r.vis!=null&&r.vis<1000))?1:0;
    return {h:+r.t.slice(11,13),cloud:r.cloud,fog:fc,sky:skyWord(r.cloud,fc),visMi:r.visNws!=null?r.visNws:null,w:r.wind,g:r.gust,d:r.dir,src:r.skySrc==="nws"?"nws":"model"}})}
// Milliseconds for a wall-clock time (date "YYYY-MM-DD", hour, minute) in a time zone.
function zonedMs(date,h,m,tz){const guess=Date.UTC(+date.slice(0,4),+date.slice(5,7)-1,+date.slice(8,10),h,m);
  let t=guess;for(let i=0;i<2;i++){const k=localKey(new Date(t),tz), mm=new Date(t).getUTCMinutes();
    const seen=Date.UTC(+k.slice(0,4),+k.slice(5,7)-1,+k.slice(8,10),+k.slice(11,13),mm);t+=guess-seen}return t}
// A stable number for one spot and morning, so a newer forecast replaces the old alert instead of adding a second one.
function alertId(spotId,date){let h=7;for(const c of spotId+"|"+date)h=(h*31+c.charCodeAt(0))|0;return Math.abs(h)%2000000000+1}
const ALERT_MIN=65; // "Good" or better
const ALERT_HOUR=19, ALERT_MIN_PAST=30; // 7:30 PM the evening before, at the spot
// spots: [{id,name,tz,k,days:[{date,score,weatherOnly,wind,dir}]}]. sent: ids already shown. Returns alerts to schedule
// and the ids to cancel (mornings that fell below the bar). An evening already past still alerts once, until 4 AM.
function morningAlerts(spots,nowMs,opt){
  const min=(opt&&opt.min)||ALERT_MIN, sent=new Set((opt&&opt.sent)||[]), out=[], cancel=[], horizon=(opt&&opt.horizonMs)||30*36e5;
  for(const sp of spots||[])for(const d of sp.days||[]){
    const id=alertId(sp.id,d.date), prev=new Date(Date.parse(d.date+"T12:00:00Z")-864e5).toISOString().slice(0,10);
    const at=zonedMs(prev,ALERT_HOUR,ALERT_MIN_PAST,sp.tz), last=zonedMs(d.date,4,0,sp.tz);
    if(d.score==null||d.score<min){cancel.push(id);continue}
    if(nowMs>=last)continue;
    if(at-nowMs>horizon)continue; // only the next evening: an alert set days ahead could fire on a forecast that has since gone bad
    if(nowMs>=at&&sent.has(id))continue;
    const b=sp.sm?bpgFor(d.score,sp.sm,d.c):bpg(d.score,sp.k), g=grade(d.score)[0].replace(/\..*$/,""), lim=sp.sm?sp.sm.limit:BAG_LIMIT;
    const wind=d.wind!=null?` ${d.dir!=null?compass(d.dir)+" ":""}wind ${Math.round(d.wind)} mph.`:"";
    out.push({id,spotId:sp.id,date:d.date,at:Math.max(at,nowMs+60000),
      title:`${g} morning tomorrow at ${sp.name}`,
      body:`About ${b.toFixed(1)} birds a gun, 6 AM to noon${b>=lim-1?", limit possible":""}.${wind}${d.weatherOnly?" Weather only, no bird report.":""}`})}
  return {alerts:out,cancel};
}
// ---------- keeping the hunt log and settings on the account ----------
// Two copies of one spot's data (this phone's and the account's) are merged, never overwritten, so an empty new browser
// can't wipe the account and a phone that was offline can't lose its hunts.
// One copy: {log:[entries], t:{date:ms changed}, del:{date:ms deleted}, prefs, prefsAt:ms, rep, repAt:ms}.
// Log: each hunt day stands on its own. The later change wins; a delete wins only over an older copy of that day.
// Settings and the bird report: the later change wins; with no times on either side, a copy that has one beats a copy that has none.
const TOMB_MS=400*864e5;
function mergeLog(a,b,now){a=a||{};b=b||{}; const del={}, pick={}, t={}, log=[];
  for(const src of [a.del||{},b.del||{}])for(const d in src)if(!(del[d]>=src[d]))del[d]=src[d];
  for(const src of [a,b])for(const e of src.log||[]){if(!e||!e.date)continue;const st=(src.t||{})[e.date]||0;if(!pick[e.date]||st>pick[e.date].st)pick[e.date]={e,st}}
  for(const d in pick){if((del[d]||0)>pick[d].st)continue; log.push(pick[d].e); if(pick[d].st)t[d]=pick[d].st; delete del[d]}
  if(now)for(const d in del)if(now-del[d]>TOMB_MS)delete del[d];
  log.sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:0); return {log,t,del}}
function mergeSpotState(a,b,now){const o=mergeLog(a,b,now);
  for(const k of ["prefs","rep"]){const ka=k+"At", sa=(a&&a[ka])||0, sb=(b&&b[ka])||0, va=a&&a[k]!=null?a[k]:null, vb=b&&b[k]!=null?b[k]:null;
    o[k]=sb>sa||(sb===sa&&va==null)?vb:va; o[ka]=Math.max(sa,sb)}
  return o}
// ---------- account sign-up checks ----------
const USER_RESERVED=["admin","cablimits","cab_limits","support","hunt","member","anonymous","moderator"];
const normUser=u=>String(u||"").trim().toLowerCase();
function usernameProblem(u){u=normUser(u);
  if(u.length<3||u.length>20)return "Usernames are 3 to 20 characters.";
  if(!/^[a-z0-9_]+$/.test(u))return "Use letters, numbers and _ only.";
  if(USER_RESERVED.includes(u))return "That username is reserved. Pick another.";
  return null}
function passwordProblem(pw,u){pw=String(pw||"");
  if(pw.length<8)return "Passwords are at least 8 characters.";
  if(pw.length>72)return "Passwords are at most 72 characters.";
  if(u&&normUser(u).length>=3&&pw.toLowerCase().includes(normUser(u)))return "Keep your username out of your password.";
  if(/^(.)\1+$/.test(pw)||/^(password|12345678|qwerty)/i.test(pw))return "That password is too easy to guess.";
  return null}
// ---------- flood and river levels ----------
// River gauges come from NOAA's National Water Prediction Service (the Weather Service's own river forecasts), fetched in feeds.js.
// Everything here is pure: pick the gauges nearest a pin, read the trend, and find the hour a forecast crosses each flood stage.
const FLOOD_CATS=["action","minor","moderate","major"], FLOOD_WORD={action:"action stage",minor:"minor flood stage",moderate:"moderate flood stage",major:"major flood stage"};
const fOk=v=>typeof v==="number"&&isFinite(v)&&v>-900;
function floodBox(lat,lon,mi){const dLat=mi/69, dLon=mi/(69*Math.max(.2,Math.cos(lat*Math.PI/180)));
  return {xmin:+(lon-dLon).toFixed(3),ymin:+(lat-dLat).toFixed(3),xmax:+(lon+dLon).toFixed(3),ymax:+(lat+dLat).toFixed(3)}}
// Nearest gauges that are reporting. A gauge whose last reading is over maxAgeH old is dropped: a dead gauge is worse than none.
function floodPick(gauges,lat,lon,nowMs,n,maxAgeH){const out=[];
  for(const g of gauges||[]){const o=g&&g.status&&g.status.observed; if(!o||!fOk(o.primary)||!fOk(g.latitude)||!fOk(g.longitude))continue;
    if(o.floodCategory==="out_of_service")continue; const at=Date.parse(o.validTime); if(!at||nowMs-at>(maxAgeH||36)*36e5)continue;
    const f=g.status.forecast, fAt=f?Date.parse(f.validTime):NaN;
    out.push({lid:g.lid,name:g.name,lat:g.latitude,lon:g.longitude,mi:milesBetween(lat,lon,g.latitude,g.longitude),now:o.primary,unit:o.primaryUnit||"ft",at,
      cat:o.floodCategory||"not_defined",hasFcst:!!(f&&fOk(f.primary)&&fAt>0),fcstCat:f?f.floodCategory:null})}
  out.sort((a,b)=>a.mi-b.mi); return n?out.slice(0,n):out}
// Which gauges get read in full (flood stages, trend, hourly forecast). The nearest gauge is not always the one that matters:
// a river 12 miles off that is forecast over its weir counts for more than a quiet one next door. So: the two nearest,
// then up to three more that are at, or forecast to reach, action stage or higher, nearest first.
const floodHot=g=>FLOOD_CATS.includes(g.cat)||FLOOD_CATS.includes(g.fcstCat);
function floodFull(list){const out=(list||[]).slice(0,2); for(const g of list||[]){if(out.length>=5)break; if(!out.includes(g)&&floodHot(g))out.push(g)}
  if(out.length<3&&list&&list[2]&&!out.includes(list[2]))out.push(list[2]); return out.sort((a,b)=>a.mi-b.mi)}
// Flood stages for a gauge, lowest first, in the unit the gauge reports (feet, or flow where the gauge is rated in flow).
function floodCats(detail,unit){const c=detail&&detail.flood&&detail.flood.categories, fl=detail&&detail.flood||{}, flow=/cfs/i.test(unit||"ft"), out=[];
  if(!c)return out;
  for(const k of FLOOD_CATS){const e=c[k]; if(!e)continue; let v=flow?e.flow:e.stage; if(!fOk(v)||v<=0&&flow)continue;
    if(flow&&/^cfs$/i.test(fl.flowUnits||"")&&/kcfs/i.test(unit))v=v/1000;
    out.push({k,stage:v})}
  return out.sort((a,b)=>a.stage-b.stage)}
function floodCatAt(v,cats){let k=null; for(const c of cats||[])if(v>=c.stage)k=c.k; return k}
function floodSeries(data){const out=[]; for(const d of data||[]){const t=Date.parse(d.validTime); if(t&&fOk(d.primary))out.push({t,v:d.primary})} return out.sort((a,b)=>a.t-b.t)}
// Trend from measured readings: change over the last 6 and 24 hours. Under a tenth of a foot in 6 hours reads as steady.
function floodTrend(obs,nowMs){const s=floodSeries(obs).filter(p=>p.t<=nowMs+36e5); if(!s.length)return null;
  const last=s[s.length-1], back=h=>{let best=null; for(const p of s){const d=Math.abs(p.t-(last.t-h*36e5)); if(d<=1.5*36e5&&(!best||d<best.d))best={d,p}} return best?+(last.v-best.p.v).toFixed(2):null};
  const d6=back(6), d24=back(24), ref=d6!=null?d6:d24!=null?d24/4:null;
  return {now:last.v,at:last.t,d6,d24,word:ref==null?"unknown":ref>=.1?"rising":ref<=-.1?"falling":"steady"}}
// The forecast read against the flood stages: the crest, and for each stage the hour the river is forecast to reach it and to drop back under it.
// The line starts at the last measured reading so a crossing between now and the first forecast hour is still timed.
function floodOutlook(cats,last,fcst,nowMs){const f=floodSeries(fcst).filter(p=>p.t>nowMs-36e5); if(!f.length)return null;
  const pts=last&&fOk(last.v)&&last.t<f[0].t?[{t:last.t,v:last.v}].concat(f):f; let crest=f[0];
  for(const p of f)if(p.v>crest.v)crest=p;
  const cross=(lvl,up)=>{for(let i=1;i<pts.length;i++){const a=pts[i-1], b=pts[i];
      if(up?(a.v<lvl&&b.v>=lvl):(a.v>=lvl&&b.v<lvl)){const t=a.t+(b.t-a.t)*(lvl-a.v)/(b.v-a.v); if(t>=nowMs-36e5)return Math.round(t)}} return null};
  const start=pts[0].v, stages=[];
  for(const c of cats||[]){const above=start>=c.stage, up=above?null:cross(c.stage,true); if(!above&&up==null)continue;
    stages.push({k:c.k,stage:c.stage,above,upAt:up,downAt:(()=>{const from=above?pts[0].t:up; for(let i=1;i<pts.length;i++){const a=pts[i-1], b=pts[i]; if(b.t<=from)continue;
      if(a.v>=c.stage&&b.v<c.stage)return Math.round(a.t+(b.t-a.t)*(c.stage-a.v)/(b.v-a.v))} return null})()})}
  const end=f[f.length-1];
  return {crest:{v:crest.v,t:crest.t},crestAtEnd:crest.t===end.t&&f.length>1&&crest.v>f[f.length-2].v,peakCat:floodCatAt(crest.v,cats),stages,until:end.t,rise:last&&fOk(last.v)?+(crest.v-last.v).toFixed(2):null}}
// What the Weather Service says happens at the highest stage the river is forecast to reach (or is at now).
function floodImpact(detail,v){let best=null; for(const i of (detail&&detail.flood&&detail.flood.impacts)||[])if(fOk(i.stage)&&i.stage<=v&&i.statement&&(!best||i.stage>best.stage))best={stage:i.stage,text:String(i.statement).trim()}; return best}
// One number for the whole panel: 0 nothing, 1 action stage, 2 minor, 3 moderate, 4 major. Worst of now and forecast across the gauges read in full.
function floodLevel(rows){let lv=0; for(const r of rows||[])for(const k of [r.catNow,r.out&&r.out.peakCat])lv=Math.max(lv,FLOOD_CATS.indexOf(k)+1); return lv}
// NWS alerts that are about water: flood, flash flood, coastal flood, high surf is left out.
function floodAlerts(features,nowMs){const out=[], seen={};
  for(const f of features||[]){const p=f&&f.properties; if(!p||!/Flood|Hydrologic/i.test(p.event||""))continue; const ends=Date.parse(p.ends||p.expires||"");
    if(ends&&ends<nowMs)continue; if(seen[p.event])continue; seen[p.event]=1;
    out.push({event:p.event,headline:p.headline||p.event,from:Date.parse(p.onset||p.effective||"")||null,ends:ends||null,warning:/Warning|Emergency/i.test(p.event),watch:/Watch|Advisory/i.test(p.event)})}
  return out.sort((a,b)=>(b.warning?1:0)-(a.warning?1:0))}
// Which forecast days carry a flood tag. A day is tagged when, at any hour of that calendar day at the spot:
// a gauge read in full is at or forecast at action stage or higher, or a flood watch, advisory or warning covers the pin.
// Returns {date:{lv,label,why}}. lv 2 = flooding (minor stage or higher, or a warning), lv 1 = heads up (action stage, watch or advisory).
// A gauge over a stage with no forecast only tags today: nothing says how long it lasts.
function floodDays(rows,alerts,dates,tz,nowMs){const out={};
  for(const date of dates||[]){const d0=zonedMs(date,0,0,tz), d1=d0+864e5, hit=(a,b)=>a<d1&&b>d0; let rank=-1, who=null, warn=null, watch=null;
    for(const g of rows||[]){
      if(g.out)for(const s of g.out.stages){const from=s.above?nowMs:s.upAt, to=s.downAt||g.out.until, r=FLOOD_CATS.indexOf(s.k);
        if(from!=null&&hit(from,Math.max(to,from+1))&&(r>rank||(r===rank&&who&&g.mi<who.mi))){rank=r;who=g}}
      else if(g.catNow&&hit(nowMs,nowMs+1)){const r=FLOOD_CATS.indexOf(g.catNow); if(r>rank||(r===rank&&who&&g.mi<who.mi)){rank=r;who=g}}}
    for(const a of alerts||[]){if(!hit(a.from||nowMs,a.ends||(a.from||nowMs)+864e5))continue; if(a.warning)warn=warn||a; else if(a.watch)watch=watch||a}
    if(rank<0&&!warn&&!watch)continue;
    const stage=rank>=0?FLOOD_WORD[FLOOD_CATS[rank]]:null, why=[]; if(who)why.push(`${who.name}${who.mi>=1?` (${Math.round(who.mi)} mi)`:""} at ${stage}`); if(warn)why.push(warn.event); if(watch)why.push(watch.event);
    out[date]={lv:rank>=1||warn?2:1,label:rank>=1?"Flood: "+stage.replace(" flood stage","")+" stage":warn?warn.event:rank===0?"River at action stage":watch.event,why:why.join(". ")+"."}}
  return out}
if(typeof module!=="undefined")module.exports={floodDays,floodFull,floodHot,FLOOD_CATS,FLOOD_WORD,floodBox,floodPick,floodCats,floodCatAt,floodSeries,floodTrend,floodOutlook,floodImpact,floodLevel,floodAlerts,wetWord,dayWeather,weatherWindow,weatherSum,mergeNws,windAt,shootWind,sunTimes,shootTimes,SHOOT_MARGIN_MIN,wxSnap,obsMorning,wxTags,wxLine,logWeather,usernameProblem,passwordProblem,normUser,USER_RESERVED,mergeLog,mergeSpotState,weightsOf,isDefaultWeights,WEIGHTS,WEIGHT_MAX,prefsOf,isDefaultPrefs,PREF_DEFAULT,PREF_OPTS,DIR8,compass8,condTags,logConds,spotModel,spotMult,bpgFor,curve,BAG_LIMIT,K_DEFAULT,comingHours,skyWord,fogStats,scoreSky,forecastDays,zonedMs,alertId,morningAlerts,ALERT_MIN,bpg,poolRead,zoneOf,zoneBox,zoneRing,poolRows,bpgLevel,POOL_DAYS,POOL_FULL,WEIGHTS,WEATHER_ONLY_CAP,NAMES,LEVELS,buildDays,scoreDay,bpgFactor,expandGrid,mergeNws,toMph,stormEvents,grade,compass,localKey,isoHours,scoreWind,goesSat,gibsTimes,loopTimes,milesBetween,nearest,ceilingFt,fogRead,starSector};
