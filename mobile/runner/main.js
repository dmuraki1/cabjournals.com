// CAB Limits hunt forecast, background check. The phone runs this every few hours with the app closed (iOS and
// Android decide exactly when). It pulls the forecast for each saved spot and sets a "good morning tomorrow" alert
// for 7:30 PM the evening before. Spots live only on this phone (CapacitorKV); nothing here goes to our servers.
// Built into www/runners/hunt.js with intl-shim.js, ../../limits/core.js and ../../limits/feeds.js ahead of it.
var KV_SPOTS="spots", KV_SET="alertSettings", KV_SCHED="alertSched";
function kvGet(k,d){try{var v=CapacitorKV.get(k), s=v&&typeof v==="object"?v.value:v;return s?JSON.parse(s):d}catch(e){return d}}
function kvSet(k,v){CapacitorKV.set(k,JSON.stringify(v))}
// Alerts already set: id -> time it fires. Once that time passes it counts as shown, so it is not repeated.
function plan(spots,set,nowMs){
  var sched=kvGet(KV_SCHED,{}), sent=[], keep={};
  for(var id in sched){if(sched[id]<=nowMs)sent.push(+id);if(sched[id]>nowMs-3*864e5)keep[id]=sched[id]}
  if(set&&set.on===false)return {alerts:[],cancel:[],sched:keep};
  var p=morningAlerts(spots,nowMs,{min:set&&set.min,sent:sent});
  return {alerts:p.alerts,cancel:p.cancel,sched:keep};
}
async function forecastSpot(sp){
  if(sp.tz&&sp.utcOffset!=null)TZOFF[sp.tz]=sp.utcOffset;
  var lat=sp.lat.toFixed(4), lon=sp.lon.toFixed(4);
  var m=await fetchModel(lat,lon); if(m.tz&&m.utcOffset!=null)TZOFF[m.tz]=m.utcOffset;
  var r=await Promise.allSettled([fetchNorth(sp.lat,lon),fetchNws(lat,lon)]);
  var north=r[0].status==="fulfilled"?r[0].value:{}, nws=r[1].status==="fulfilled"?r[1].value:null;
  var f=forecastDays(m,nws,north,sp.rep||null,null,Date.now(),sp.prefs||null);
  return {id:sp.id,name:sp.name,k:sp.k,prefs:sp.prefs,sm:sp.sm,tz:f.tz,utcOffset:m.utcOffset,lat:sp.lat,lon:sp.lon,rep:sp.rep,
    days:f.days.map(function(d){return {date:d.date,score:d.score,weatherOnly:d.weatherOnly,wind:d.wind,dir:d.dir,c:d.c}})};
}
// Background: refresh every spot, then set any new alerts. Alerts the app already set are left alone (the app cancels
// ones that went bad when it is opened; this engine cannot cancel).
addEventListener("refresh",async function(resolve,reject){
  try{
    var spots=kvGet(KV_SPOTS,[]), set=kvGet(KV_SET,{on:true}), now=Date.now(), fresh=[];
    if(!spots.length||set.on===false){resolve();return}
    for(var i=0;i<spots.length&&i<6;i++){try{fresh.push(await forecastSpot(spots[i]))}catch(e){fresh.push(spots[i])}}
    kvSet(KV_SPOTS,fresh);
    var p=plan(fresh,set,now), todo=p.alerts.filter(function(a){return p.sched[a.id]==null});
    if(todo.length)CapacitorNotifications.schedule(todo.map(function(a){
      return {id:a.id,title:a.title,body:a.body,scheduleAt:new Date(a.at),extra:{spotId:a.spotId,date:a.date}}}));
    for(var j=0;j<todo.length;j++)p.sched[todo[j].id]=todo[j].at;
    kvSet(KV_SCHED,p.sched);
    resolve();
  }catch(e){console.error("refresh failed: "+e);reject(e)}
});
// From the app, after each forecast: store the spots and settings, and hand back what to set and cancel. The app sets
// them with the notifications plugin (which can also cancel), then reports back with "scheduled".
addEventListener("sync",function(resolve,reject,args){
  try{
    if(args&&args.spots)kvSet(KV_SPOTS,args.spots);
    if(args&&args.settings)kvSet(KV_SET,args.settings);
    var spots=kvGet(KV_SPOTS,[]), set=kvGet(KV_SET,{on:true});
    resolve(plan(spots,set,Date.now()));
  }catch(e){reject(e)}
});
addEventListener("scheduled",function(resolve,reject,args){
  try{kvSet(KV_SCHED,(args&&args.sched)||{});resolve()}catch(e){reject(e)}
});
addEventListener("settings",function(resolve,reject){try{resolve(kvGet(KV_SET,{on:true}))}catch(e){reject(e)}});
