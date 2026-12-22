"use strict";
// CAB Limits hunt forecast: the Refuges tab. Check station tallies for every shoot day at every California
// refuge and wildlife area, a week at a time (Monday to Sunday) or one day at a time. The numbers come from
// /ask/hunt-results.json (rebuilt from CDFW's public hunt results); the sums are done by /ask/ask-core.js.
// The spot never leaves the phone: distance to each area is figured here.
const RF={mode:"week",date:null,near:"100",sort:"best",data:null,days:null,loading:null,spotKey:""};
function rfToday(){
  try{const p=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()), g=t=>p.find(x=>x.type===t).value;return g("year")+"-"+g("month")+"-"+g("day")}
  catch(e){return new Date().toISOString().slice(0,10)}
}
function rfLoad(){
  if(RF.data)return Promise.resolve();
  if(!RF.loading)RF.loading=Promise.all([
    window.AskCore?null:new Promise((ok,no)=>{const s=document.createElement("script");s.src="../ask/ask-core.js";s.onload=ok;s.onerror=()=>no(new Error("core"));document.head.appendChild(s)}),
    fetch("../ask/hunt-results.json").then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})
  ]).then(r=>{RF.data=r[1];RF.days=AskCore.shootDays(RF.data);RF.date=RF.data.through}).catch(e=>{RF.loading=null;throw e});
  return RF.loading;
}
function refugesShow(){
  const sp=spot(), key=sp?sp.id+":"+sp.lat+","+sp.lon:"";
  const sel=$("rfNear"); if(!sel.options.length||RF.spotKey!==key){RF.spotKey=key;sel.textContent="";
    const opt=(v,t)=>{const o=el("option",null,t);o.value=v;sel.appendChild(o)};
    if(sp)for(const m of [50,100,200])opt(String(m),"Within "+m+" miles of "+sp.name);
    opt("all","All of California");
    if(!sp)RF.near="all"; else if(RF.near==="all"&&!RF.touched)RF.near="100";
    sel.value=RF.near}
  if(!RF.data){$("rfMsg").textContent="Loading the tallies...";$("rfList").textContent=""}
  rfLoad().then(rfRender).catch(()=>{$("rfMsg").textContent="The tallies did not load. Check your signal, then tap Refuges again.";$("rfLabel").textContent=""});
}
function rfRender(){
  const C=AskCore, d=RF.data, sp=spot(), list=$("rfList"), week=RF.mode==="week";
  const from=week?C.weekStart(RF.date):RF.date, to=week?C.add(from,6):RF.date, today=rfToday();
  const near=RF.near!=="all"&&sp, t=C.tally(d,from,to,{lat:sp?sp.lat:null,lon:sp?sp.lon:null,radius:near?+RF.near:0,sort:RF.sort});
  $("rfWeek").setAttribute("aria-pressed",String(week));$("rfDay").setAttribute("aria-pressed",String(!week));
  $("rfLabel").textContent=week?C.nice(from)+" to "+C.nice(to)+", "+to.slice(0,4):C.nice(RF.date)+", "+RF.date.slice(0,4);
  $("rfDate").value=RF.date;$("rfDate").min=RF.days[0];$("rfDate").max=today;$("rfSort").value=RF.sort;
  $("rfPrev").disabled=week?from<=RF.days[0]:RF.date<=RF.days[0];
  $("rfNext").disabled=week?C.add(from,7)>today:!RF.days.some(x=>x>RF.date);
  list.textContent="";
  const where=near?"within "+RF.near+" miles of "+sp.name:"in California";
  if(!t.areas.length){
    $("rfMsg").textContent=from>d.through?"The state has not posted "+(week?"this week":"this day")+" yet. Tallies are posted through "+C.nice(d.through)+" and new days usually go up twice a week."
      :near&&!t.inRange?"No reporting areas "+where+". Pick a wider circle or All of California."
      :"No shoot days on file "+where+" for "+(week?"this week":"this day")+"."+(week?"":" Use the arrows to step to the nearest shoot day.");
    return}
  $("rfMsg").textContent=t.areas.length+" area"+(t.areas.length===1?"":"s")+" "+where+": "+t.avg.toFixed(1)+" birds per hunter overall ("+t.hunters.toLocaleString("en-US")+" hunters, "+t.birds.toLocaleString("en-US")+" birds)."+
    (to>d.through&&week?" Posted through "+C.nice(d.through)+"; later days this week are not up yet.":"");
  for(const a of t.areas){
    const card=el("article","rf"), head=el("header"), h=el("h3",null,a.name);
    if(a.dist!=null)h.appendChild(el("small",null,Math.round(a.dist)+" miles from "+sp.name));
    head.appendChild(h);
    if(week){const wk=el("div","wk",a.hunters?a.avg.toFixed(1):"0");wk.appendChild(el("small",null,"week avg"));head.appendChild(wk)}
    card.appendChild(head);
    for(const x of a.days){const row=el("div","rfd");
      row.appendChild(el("span","d",C.nice(x.date).replace(/ \w+ /," ")+(x.kind?" *":"")));
      row.appendChild(el("span","a",x.hunters?x.avg.toFixed(1):"0"));
      row.appendChild(el("span","n",x.hunters?x.hunters.toLocaleString("en-US")+" hunter"+(x.hunters===1?"":"s")+", "+x.ducks.toLocaleString("en-US")+" duck"+(x.ducks===1?"":"s")+", "+x.geese.toLocaleString("en-US")+(x.geese===1?" goose":" geese"):"no hunters checked in"));
      if(x.birds||x.kind)row.appendChild(el("span","s",(x.birds?"Top birds: "+x.birds:"")+(x.kind?(x.birds?". ":"")+"* "+x.kind+" hunt day":"")));
      card.appendChild(row)}
    list.appendChild(card)}
}
$("rfWeek").onclick=()=>{RF.mode="week";if(RF.data)rfRender()};
$("rfDay").onclick=()=>{if(!RF.data)return;if(RF.mode==="week"){ // open on the last shoot day of the week being viewed
    const C=AskCore, from=C.weekStart(RF.date), to=C.add(from,6), inWk=RF.days.filter(x=>x>=from&&x<=to);
    RF.date=inWk.length?inWk[inWk.length-1]:(RF.days.filter(x=>x<=to).pop()||RF.days[0])}
  RF.mode="day";rfRender()};
$("rfPrev").onclick=()=>{if(!RF.data)return;RF.date=RF.mode==="week"?AskCore.add(AskCore.weekStart(RF.date),-7):(RF.days.filter(x=>x<RF.date).pop()||RF.date);rfRender()};
$("rfNext").onclick=()=>{if(!RF.data)return;RF.date=RF.mode==="week"?AskCore.add(AskCore.weekStart(RF.date),7):(RF.days.find(x=>x>RF.date)||RF.date);rfRender()};
$("rfDate").onchange=e=>{if(RF.data&&/^\d{4}-\d\d-\d\d$/.test(e.target.value)){RF.date=e.target.value;rfRender()}};
$("rfNear").onchange=e=>{RF.near=e.target.value;RF.touched=true;if(RF.data)rfRender()};
$("rfSort").onchange=e=>{RF.sort=e.target.value;if(RF.data)rfRender()};
