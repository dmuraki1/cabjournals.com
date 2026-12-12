// Tests for the phone build: the shared five-morning function, the alert planner, and the background check bundle
// running the way Android runs it (no Intl, no time zones). Synthetic weather, no network. Run: npm test
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
const core=require("../../limits/core.js");
const H=36e5;
// Synthetic Open-Meteo answer for a spot in the Sacramento Valley, local times (timezone=auto), PST = UTC-8.
function openMeteo(startIso,days,{good=true}={}){
  const time=[],T={temperature_2m:[],dew_point_2m:[],pressure_msl:[],wind_speed_10m:[],wind_gusts_10m:[],wind_direction_10m:[],visibility:[],cloud_cover:[],weather_code:[],precipitation:[]};
  const s=Date.parse(startIso+"T00:00:00Z");
  for(let d=0;d<days;d++)for(let h=0;h<24;h++){const t=new Date(s+d*864e5+h*H).toISOString().slice(0,13)+":00";time.push(t);
    const storm=d===days-9; // a storm two days before the first forecast morning
    T.temperature_2m.push(45-(d>days-9?5:0));T.dew_point_2m.push(35);T.pressure_msl.push(storm?1004:1018);
    T.wind_speed_10m.push(good&&h>=6&&h<=12?14:storm?20:4);T.wind_gusts_10m.push(18);T.wind_direction_10m.push(340);
    T.visibility.push(16000);T.cloud_cover.push(good?10:90);T.weather_code.push(0);T.precipitation.push(storm&&h<12?.05:0)}
  return {timezone:"America/Los_Angeles",utc_offset_seconds:-28800,hourly:Object.assign({time},T)};
}
const NOW=Date.parse("2026-12-11T18:00:00Z"); // 10 AM Pacific on 12/11
const om=openMeteo("2026-11-27",21);
const model={rows:om.hourly.time.map((t,i)=>({t:t.slice(0,13),temp:om.hourly.temperature_2m[i],dew:om.hourly.dew_point_2m[i],p:om.hourly.pressure_msl[i],
  wind:om.hourly.wind_speed_10m[i],gust:om.hourly.wind_gusts_10m[i],dir:om.hourly.wind_direction_10m[i],vis:om.hourly.visibility[i],cloud:om.hourly.cloud_cover[i],
  code:om.hourly.weather_code[i],rain:om.hourly.precipitation[i],windSrc:"model"})),tz:om.timezone,utcOffset:om.utc_offset_seconds};

// 1. forecastDays matches the loop the web app used before it moved into core.js.
{const f=core.forecastDays(model,null,{},null,null,NOW);
  const wx=core.buildDays(core.mergeNws(model.rows,null,model.tz)), dates=Object.keys(wx).sort();
  const i0=Math.max(1,dates.indexOf("2026-12-11")+0), old=dates.slice(i0,i0+5).map(d=>core.scoreDay(d,wx,{},null,undefined,null).score);
  assert.deepEqual(f.days.map(d=>d.score),old); assert.equal(f.days[0].date,"2026-12-11"); assert.equal(f.days.length,5);
  const late=core.forecastDays(model,null,{},null,null,Date.parse("2026-12-11T21:00:00Z")); // 1 PM: morning is over
  assert.equal(late.days[0].date,"2026-12-12");
  console.log("ok  forecastDays = old app loop:",f.days.map(d=>d.date.slice(5)+" "+d.score).join(", "));}

// 2. Alert planner.
{const sp=d=>({id:"s1",name:"North blind",tz:"America/Los_Angeles",k:4,days:d});
  let p=core.morningAlerts([sp([{date:"2026-12-12",score:72,wind:12,dir:340},{date:"2026-12-13",score:80}])],NOW);
  assert.equal(p.alerts.length,1,"only tomorrow, not two days out");
  assert.equal(new Date(p.alerts[0].at).toISOString(),"2026-12-12T03:30:00.000Z","7:30 PM Pacific the evening before");
  assert.match(p.alerts[0].title,/^Good morning tomorrow at North blind/); assert.match(p.alerts[0].body,/3\.5 birds a gun.*NNW wind 12 mph/);
  p=core.morningAlerts([sp([{date:"2026-12-12",score:60}])],NOW); assert.equal(p.alerts.length,0); assert.equal(p.cancel.length,1);
  p=core.morningAlerts([sp([{date:"2026-12-12",score:72}])],NOW,{min:80}); assert.equal(p.alerts.length,0,"Go-only setting");
  const nine=Date.parse("2026-12-12T05:00:00Z"); // 9 PM, past 7:30: alert right away, once
  p=core.morningAlerts([sp([{date:"2026-12-12",score:72}])],nine); assert.equal(p.alerts[0].at,nine+60000);
  p=core.morningAlerts([sp([{date:"2026-12-12",score:72}])],nine,{sent:[core.alertId("s1","2026-12-12")]}); assert.equal(p.alerts.length,0);
  p=core.morningAlerts([sp([{date:"2026-12-12",score:72}])],Date.parse("2026-12-12T13:00:00Z")); assert.equal(p.alerts.length,0,"5 AM: too late");
  assert.equal(core.alertId("s1","2026-12-12"),core.alertId("s1","2026-12-12")); assert.notEqual(core.alertId("s1","2026-12-12"),core.alertId("s1","2026-12-13"));
  console.log("ok  morningAlerts: timing, threshold, once-only, cancel");}

// 3. Background bundle as Android runs it: no Intl, machine clock in UTC.
{const code=readFileSync(new URL("../www/runners/hunt.js",import.meta.url),"utf8");
  const kv={}, shown=[], handlers={};
  const fakeFetch=async url=>{if(/open-meteo.*hourly/.test(url))return {ok:true,json:async()=>om};
    if(/open-meteo.*daily/.test(url))return {ok:true,json:async()=>({daily:{time:["2026-12-11","2026-12-12"],temperature_2m_min:[30,28]}})};
    return {ok:false,status:503,json:async()=>({})}}; // Weather Service down: model wind only
  const ctx={console,setTimeout,clearTimeout,Promise,JSON,Math,Object,Array,String,Number,Set,Map,Error,RegExp,isNaN,encodeURIComponent,decodeURIComponent,
    fetch:fakeFetch,CapacitorKV:{get:k=>({value:kv[k]??null}),set:(k,v)=>{kv[k]=v},remove:k=>delete kv[k]},
    CapacitorNotifications:{schedule:a=>shown.push(...a)},addEventListener:(n,f)=>handlers[n]=f};
  const RealDate=Date; class FixedDate extends RealDate{constructor(...a){super(...(a.length?a:[NOW]))} static now(){return NOW}}
  ctx.Date=FixedDate; ctx.globalThis=ctx; vm.createContext(ctx); vm.runInContext("delete globalThis.Intl;",ctx); vm.runInContext(code,ctx);
  assert.equal(typeof vm.runInContext("typeof Intl",ctx),"string");
  const call=(ev,args)=>new Promise((res,rej)=>handlers[ev](res,rej,args));
  await call("sync",{spots:[{id:"s1",name:"North blind",lat:39.21,lon:-121.95,rep:null,k:4,tz:"America/Los_Angeles",utcOffset:-28800,days:[]}],settings:{on:true,min:65}});
  await call("refresh");
  const saved=JSON.parse(kv.spots)[0];
  const direct=core.forecastDays(model,null,{"2026-12-11":30,"2026-12-12":28},null,null,NOW);
  assert.deepEqual(saved.days.map(d=>d.score),direct.days.map(d=>d.score),"background scores match the app");
  const tomorrow=saved.days.find(d=>d.date==="2026-12-12");
  console.log("ok  background check without Intl:",saved.days.map(d=>d.date.slice(5)+" "+d.score).join(", "));
  if(tomorrow.score>=65){assert.equal(shown.length,1);assert.equal(new RealDate(shown[0].scheduleAt).toISOString(),"2026-12-12T03:30:00.000Z");
    console.log("ok  alert set:",shown[0].title,"|",shown[0].body,"| at",new RealDate(shown[0].scheduleAt).toISOString());
    await call("refresh"); assert.equal(shown.length,1,"no duplicate on the next run");console.log("ok  no duplicate alert on the next run");}
  else {assert.equal(shown.length,0);console.log("ok  no alert (tomorrow below the bar)")}
}
console.log("all native tests passed");
