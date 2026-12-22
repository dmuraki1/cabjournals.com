"use strict";
// CAB Limits: answers plain questions about California refuge and wildlife area shoot days.
// Pure: takes the question, the results data and today's date, returns text. No network, no screen code,
// so it runs under node for tests (tests/ask-test.js). The data comes from CDFW's public hunt results.
(function(root){
const DOW=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"], DOW3=DOW.map(d=>d.slice(0,3));
const MON=["january","february","march","april","may","june","july","august","september","october","november","december"];
const SPECIES={AGWT:"green-winged teal",NSHO:"shoveler",AMWI:"wigeon",MALL:"mallard",GADW:"gadwall",NOPI:"pintail",RNDU:"ring-necked duck",
  RUDU:"ruddy duck",BUFF:"bufflehead",CITE:"cinnamon teal",BWTE:"blue-winged teal",WODU:"wood duck",CANV:"canvasback",REDH:"redhead",SCAU:"scaup",
  LESC:"lesser scaup",GRSC:"greater scaup",COGO:"goldeneye",LSGO:"snow goose",SNGO:"snow goose",ROGO:"Ross's goose",GWFG:"specklebelly",
  CAGO:"Canada goose",CACG:"cackling goose",ACGO:"Aleutian goose"};
const D=s=>{const p=s.split("-");return new Date(Date.UTC(+p[0],p[1]-1,+p[2]))}, iso=d=>d.toISOString().slice(0,10);
const add=(s,n)=>{const d=D(s);d.setUTCDate(d.getUTCDate()+n);return iso(d)};
const nice=s=>{const d=D(s);return DOW3[d.getUTCDay()].replace(/^./,c=>c.toUpperCase())+" "+MON[d.getUTCMonth()].slice(0,3).replace(/^./,c=>c.toUpperCase())+" "+d.getUTCDate()};
const niceY=(s,today)=>nice(s)+(seasonOf(s)!==seasonOf(today)?", "+s.slice(0,4):"");
const seasonOf=s=>+s.slice(0,4)-(+s.slice(5,7)<7?1:0); // a season is named for the fall it opens in
const seasonName=y=>y+"-"+String((y+1)%100).padStart(2,"0");
const f1=n=>n.toFixed(1), n0=n=>n.toLocaleString("en-US");
const avg=r=>r[1]?(r[2]+r[3])/r[1]:0;
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const has=(q,phrase)=>new RegExp("(^|[^a-z0-9])"+esc(phrase)+"($|[^a-z0-9])").test(q);

function findAreas(q,data){ // longest phrase first so "yolo bypass" is not also read as "the bypass"
  const cands=[]; for(const g of data.groups||[])for(const a of g.ask)cands.push({p:a,ids:g.ids,label:g.name});
  for(const a of data.areas)for(const p of a.ask)cands.push({p,ids:[a.id]});
  cands.sort((x,y)=>y.p.length-x.p.length);
  let rest=q; const ids=[]; let label="";
  for(const c of cands)if(has(rest,c.p)){rest=rest.replace(new RegExp(esc(c.p),"g")," ");for(const i of c.ids)if(!ids.includes(i))ids.push(i);if(c.label&&!label)label=c.label}
  return {ids,label,rest};
}

// Works out which day or stretch of days the question means. Returns {from,to,label,kind}.
function findWhen(q,today,data){
  const thisSeason=seasonOf(today), sr=y=>({from:y+"-07-01",to:(y+1)+"-06-30"});
  let m;
  if((m=/\b(20\d\d)\s*[-\/]\s*(?:20)?(\d\d)\b/.exec(q))&&(+m[1]+1)%100===+m[2])return {...sr(+m[1]),label:"the "+seasonName(+m[1])+" season",kind:"range"};
  if(/\b(last|previous|prior)\s+(season|year)\b/.test(q))return {...sr(thisSeason-1),label:"last season ("+seasonName(thisSeason-1)+")",kind:"range"};
  if((m=/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(q))||(m=new RegExp("\\b("+MON.map(x=>x.slice(0,3)+"[a-z]*").join("|")+")\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?\\b").exec(q))){
    let mo=isNaN(+m[1])?MON.findIndex(x=>x.slice(0,3)===m[1].slice(0,3))+1:+m[1], day=+m[2], y=m[3]?(+m[3]<100?2000+ +m[3]:+m[3]):null;
    if(mo>=1&&mo<=12&&day>=1&&day<=31){
      if(!y){y=+today.slice(0,4);const c=y+"-"+String(mo).padStart(2,"0")+"-"+String(day).padStart(2,"0");if(c>today)y--} // no year given: the most recent one that has happened
      const d=y+"-"+String(mo).padStart(2,"0")+"-"+String(day).padStart(2,"0");return {from:d,to:d,label:niceY(d,today),kind:"day"}}
  }
  if(/\byesterday\b/.test(q)){const d=add(today,-1);return {from:d,to:d,label:"yesterday ("+nice(d)+")",kind:"day"}}
  if(/\b(today|this morning)\b/.test(q))return {from:today,to:today,label:"today ("+nice(today)+")",kind:"day"};
  const back=dow=>{let d=add(today,-1);while(D(d).getUTCDay()!==dow)d=add(d,-1);return d}; // most recent one before today
  if(/\b(last|this past|this|past)\s+weekend\b|\bweekend\b/.test(q)){const sun=D(today).getUTCDay()===0?today:back(0), sat=add(sun,-1);
    return {from:sat,to:sun,label:"last weekend ("+nice(sat)+" and "+nice(sun)+")",kind:"range"}}
  if(/\b(last|this past|past)\s+week\b/.test(q)){const to=add(today,-1), from=add(today,-7);return {from,to,label:"the last 7 days",kind:"range"}}
  if((m=new RegExp("\\b("+DOW.join("|")+"|"+DOW3.join("|")+"|weds|thurs|tues)\\b").exec(q))){
    const dow=DOW3.indexOf(m[1].slice(0,3)); let d=back(dow);
    if(new RegExp("\\bbefore last\\b|\\b(two|2)\\s+"+m[1]+"s?\\s+ago\\b").test(q))d=add(d,-7);
    return {from:d,to:d,label:nice(d),kind:"day"}}
  if(/\b(opening day|opener|opening weekend)\b/.test(q))return {...sr(thisSeason),label:"opening day",kind:"opener"};
  if((m=new RegExp("\\b("+MON.join("|")+")\\b").exec(q))){const mo=MON.indexOf(m[1])+1; let y=+today.slice(0,4); if(y+"-"+String(mo).padStart(2,"0")+"-01">today)y--;
    const from=y+"-"+String(mo).padStart(2,"0")+"-01", to=iso(new Date(Date.UTC(y,mo,0)));return {from,to,label:m[1].replace(/^./,c=>c.toUpperCase())+" "+y,kind:"range"}}
  if(/\b(this|the|all)\s+(season|year)\b|\bseason\b|\bso far\b/.test(q))return {...sr(thisSeason),label:"this season so far",kind:"range"};
  return null;
}

const inRange=(rows,w)=>rows.filter(r=>r[0]>=w.from&&r[0]<=w.to&&!r[6]); // veteran and youth days are left out of ranges and rankings
const birds=sp=>{const a=sp.filter(Boolean).map(c=>SPECIES[c]||c);return a.length?(a.length>1&&a[0]===a[1]?a.slice(0,1):a).join(", then "):""};
function dayLine(name,r,today){
  const special=r[6]?" ("+r[6]+" hunt day)":"";
  if(!r[1])return name+", "+niceY(r[0],today)+special+": no hunters checked in.";
  const b=birds([r[4],r[5]]);
  return name+", "+niceY(r[0],today)+special+": "+f1(avg(r))+" birds per hunter. "+n0(r[1])+" hunter"+(r[1]===1?"":"s")+" shot "+n0(r[2])+" duck"+(r[2]===1?"":"s")+(r[3]?" and "+n0(r[3])+(r[3]===1?" goose":" geese"):"")+"."+(b?" Top birds: "+b+".":"");
}
function sum(rows){let h=0,b=0;for(const r of rows){h+=r[1];b+=r[2]+r[3]}return {h,b,avg:h?b/h:0}}
function rangeLine(name,rows,w,today){
  const rs=inRange(rows,w); if(!rs.length)return name+": no shoot days on file for "+w.label+".";
  const s=sum(rs), best=rs.filter(r=>r[1]>=5).sort((a,b)=>avg(b)-avg(a))[0];
  return name+", "+w.label+": "+f1(s.avg)+" birds per hunter over "+rs.length+" shoot day"+(rs.length===1?"":"s")+" ("+n0(s.h)+" hunters, "+n0(s.b)+" birds)."+
    (best&&rs.length>1?" Best day: "+niceY(best[0],today)+" at "+f1(avg(best))+".":"");
}
function seasonNote(rows,r){ // how the day stacks up against the area's season so far
  const y=seasonOf(r[0]), rs=rows.filter(x=>seasonOf(x[0])===y&&!x[6]&&x[0]<=r[0]); if(rs.length<3)return "";
  return " Season average to that date: "+f1(sum(rs).avg)+".";
}

function answer(question,data,today){
  const q=" "+String(question||"").toLowerCase().replace(/[’']/g,"").replace(/[?!.,;:]+(\s|$)/g," ")+" ";
  if(!q.trim())return help(data);
  const names=Object.fromEntries(data.areas.map(a=>[a.id,a.name])), found=findAreas(q,data), w=findWhen(found.rest,today,data);
  const src=" Source: CDFW hunt results, posted through "+nice(data.through)+".";
  if(/\b(which|what|list)\s+(refuges|areas|places)\b|\bwhat can (i|you)\b|\bhelp\b/.test(q)&&!found.ids.length&&!w)return help(data);
  const rank=/\b(best|top|hottest|highest|where should|where to|which refuge|which area|who shot|worst|slowest|lowest)\b/.test(q), worst=/\b(worst|slowest|lowest)\b/.test(q);

  if(!found.ids.length||(rank&&found.ids.length>3&&!found.label)){ // no place named: rank every area for the day or stretch
    if(!w&&!rank)return "I answer questions about shoot days at California refuges and wildlife areas. Name a place and a day, like \"Yolo last Saturday\" or \"best refuge last weekend\". Ask \"which refuges\" to see the list.";
    let win=w||latestDay(data,today);
    if(win.kind==="opener")win=openerAll(data,seasonOf(today));
    if(win.from>data.through)return notPosted(win,data)+" "+answer("best refuge "+data.through.slice(5).replace("-","/"),data,today);
    const build=special=>{const l=[];for(const a of data.areas){const rs=special?(data.rows[a.id]||[]).filter(r=>r[0]>=win.from&&r[0]<=win.to):inRange(data.rows[a.id]||[],win), s=sum(rs); if(s.h>=10)l.push({name:a.name,s,n:rs.length})}return l};
    let list=build(false), note=""; if(!list.length&&win.from===win.to){list=build(true);if(list.length)note=" (veteran or youth hunt day)"}
    if(!list.length)return "No shoot days on file for "+win.label+"."+src;
    list.sort((a,b)=>worst?a.s.avg-b.s.avg:b.s.avg-a.s.avg);
    return (worst?"Slowest":"Best")+" shoots for "+win.label+note+" (10 or more hunters):\n"+list.slice(0,5).map((x,i)=>(i+1)+". "+x.name+": "+f1(x.s.avg)+" birds per hunter ("+n0(x.s.h)+" hunters)").join("\n")+"\n"+src.trim();
  }

  const ids=found.ids, lines=[];
  for(const id of ids){
    const rows=data.rows[id]||[], name=names[id]; if(!rows.length){lines.push(name+": nothing on file.");continue}
    let win=w;
    if(!win){const r=rows[rows.length-1];lines.push("Latest posted shoot day. "+dayLine(name,r,today)+seasonNote(rows,r));continue}
    if(win.kind==="opener"){const y=seasonOf(today), r=rows.find(x=>seasonOf(x[0])===y&&!x[6]); if(r)lines.push("Opening day. "+dayLine(name,r,today)); else lines.push(name+": no opener on file for this season.");continue}
    if(win.kind==="range"){lines.push(rangeLine(name,rows,win,today));continue}
    const hits=rows.filter(r=>r[0]===win.from);
    if(hits.length){for(const r of hits)lines.push(dayLine(name,r,today)+(hits.length===1?seasonNote(rows,r):""));continue}
    const before=rows.filter(r=>r[0]<win.from).pop(), after=rows.find(r=>r[0]>win.from);
    const dow=D(win.from).getUTCDay(), same=rows.filter(r=>r[0]<win.from&&!r[6]&&D(r[0]).getUTCDay()===dow&&r[0]>=add(win.from,-21)).pop(); // same weekday, within three weeks
    if(win.from>today){lines.push(name+": "+win.label+" has not happened yet.");continue}
    if(win.from>data.through){lines.push(name+": "+notPosted(win,data)+(same?" Here is the "+DOW[dow].replace(/^./,c=>c.toUpperCase())+" before.\n"+dayLine(name,same,today)+seasonNote(rows,same):before?" The latest posted day is below.\n"+dayLine(name,before,today)+seasonNote(rows,before):""));continue}
    if(win.from<rows[0][0]){lines.push(name+": my records start "+niceY(rows[0][0],today)+", so I have nothing for "+win.label+".");continue}
    lines.push(name+" has no result on file for "+win.label+". It may not have been a shoot day there."+(before?" Closest before: "+dayLine(name,before,today):"")+(after?" Closest after: "+dayLine(name,after,today):""));
  }
  if(ids.length>1&&w&&w.kind!=="opener"){ // several units asked together: add the combined number
    const all=[];for(const id of ids)all.push(...inRange(data.rows[id]||[],w));const s=sum(all);
    if(s.h&&found.label)lines.push(found.label+" combined: "+f1(s.avg)+" birds per hunter ("+n0(s.h)+" hunters, "+n0(s.b)+" birds).")}
  return lines.join("\n")+(/posted through|Source:/.test(lines.join(""))?"":"\n"+src.trim());
}
function notPosted(win,data){return "CDFW has not posted "+win.label+" yet. Results are posted through "+nice(data.through)+", and each week usually goes up a few days after the weekend."}
function latestDay(data,today){const d=data.through;return {from:d,to:d,label:niceY(d,today)+" (latest posted day)",kind:"day"}}
function openerAll(data,y){let first="";for(const id in data.rows){const r=data.rows[id].find(x=>seasonOf(x[0])===y);if(r&&(!first||r[0]<first))first=r[0]}
  return first?{from:first,to:first,label:"the first shoot day of the season ("+nice(first)+")",kind:"day"}:{from:"9999-01-01",to:"9999-01-01",label:"opening day",kind:"day"}}
function help(data){
  return "I know the shoot day results for "+data.areas.length+" California refuges and wildlife areas, "+seasonName(data.firstSeason)+" season to now, straight from CDFW.\n"+
    "Try: \"Yolo last Saturday\", \"best refuge last weekend\", \"Gray Lodge this season\", \"Delevan vs Colusa 12/12\".\n"+
    "Areas: "+data.areas.map(a=>a.name).join(", ")+".";
}

// ---- Tallies for the app's Refuges tab: every area's shoot days in a stretch, optionally only those near a point.
const weekStart=s=>add(s,-((D(s).getUTCDay()+6)%7)); // weeks run Monday to Sunday so a weekend stays together
function miles(lat1,lon1,lat2,lon2){const r=Math.PI/180, a=Math.sin((lat2-lat1)*r/2)**2+Math.cos(lat1*r)*Math.cos(lat2*r)*Math.sin((lon2-lon1)*r/2)**2;return 3958.8*2*Math.asin(Math.sqrt(a))}
// opts: {lat,lon,radius} keeps areas within radius miles (areas with no position are left out); sort "best" | "near" | "name".
function tally(data,from,to,opts){
  opts=opts||{}; const near=opts.lat!=null&&opts.lon!=null, dates=new Set(), areas=[];
  for(const a of data.areas){
    const dist=near&&a.at?miles(opts.lat,opts.lon,a.at[0],a.at[1]):null;
    if(near&&opts.radius&&(dist==null||dist>opts.radius))continue;
    const days=(data.rows[a.id]||[]).filter(r=>r[0]>=from&&r[0]<=to).map(r=>({date:r[0],hunters:r[1],ducks:r[2],geese:r[3],avg:avg(r),birds:birds([r[4],r[5]]),kind:r[6]||""}));
    for(const d of days)dates.add(d.date);
    const h=days.reduce((n,d)=>n+d.hunters,0), b=days.reduce((n,d)=>n+d.ducks+d.geese,0);
    areas.push({id:a.id,name:a.name,dist,days,hunters:h,birds:b,avg:h?b/h:0});
  }
  const withData=areas.filter(a=>a.days.length), sort=opts.sort||"best";
  withData.sort(sort==="name"?(x,y)=>x.name.localeCompare(y.name):sort==="near"&&near?(x,y)=>(x.dist==null?1e9:x.dist)-(y.dist==null?1e9:y.dist):(x,y)=>(y.hunters>0)-(x.hunters>0)||y.avg-x.avg);
  const h=withData.reduce((n,a)=>n+a.hunters,0), b=withData.reduce((n,a)=>n+a.birds,0);
  return {from,to,dates:[...dates].sort(),areas:withData,inRange:areas.length,hunters:h,birds:b,avg:h?b/h:0,posted:from<=data.through};
}
function shootDays(data){const s=new Set();for(const id in data.rows)for(const r of data.rows[id])s.add(r[0]);return [...s].sort()} // every day any area reported
const api={answer,findWhen,findAreas,seasonOf,weekStart,miles,tally,shootDays,add,nice};
if(typeof module==="object"&&module.exports)module.exports=api; else root.AskCore=api;
})(typeof self!=="undefined"?self:this);
