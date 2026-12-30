// Hour by hour weather for the tap-open day panel. Run: node limits/tests/day-weather-test.js
// Made-up weather and a public town pin only. Never put a real blind in here: the repo is public.
const {wetWord,dayWeather,weatherWindow,weatherSum,mergeNws,forecastDays}=require("../core.js");
let fails=0; const ok=(c,m)=>{if(!c){fails++;console.log("FAIL",m)}else console.log("ok  ",m)};
const TZ="America/Los_Angeles", pad=n=>String(n).padStart(2,"0");
// 16 days of model rows: cool clear mornings, a wet windy day on 12/31.
function model(){const rows=[];
  for(let d=15;d<=31;d++)for(let h=0;h<24;h++){const wet=d===31;
    rows.push({t:`2026-12-${pad(d)}T${pad(h)}`,temp:38+h*.8,dew:36,p:1020-(wet?h*.4:0),wind:wet?12:4,gust:wet?20:6,dir:wet?160:340,vis:wet&&h<8?600:16000,cloud:wet?95:10,code:wet&&h<8?45:0,rain:wet&&h>=9?.05:0,windSrc:"model"})}
  return {rows,tz:TZ}}
// A Weather Service grid for 12/31 (PST = UTC-8): wind, sky, temperature in C, chance of rain.
const grid={windSpeed:{uom:"wmoUnit:km_h-1",values:[{validTime:"2026-12-31T08:00:00+00:00/PT24H",value:32.19}]},
  windGust:{uom:"wmoUnit:km_h-1",values:[{validTime:"2026-12-31T08:00:00+00:00/PT24H",value:48.28}]},
  windDirection:{uom:"wmoUnit:degree_(angle)",values:[{validTime:"2026-12-31T08:00:00+00:00/PT24H",value:150}]},
  skyCover:{uom:"wmoUnit:percent",values:[{validTime:"2026-12-31T08:00:00+00:00/PT24H",value:90}]},
  temperature:{uom:"wmoUnit:degC",values:[{validTime:"2026-12-31T08:00:00+00:00/PT12H",value:5},{validTime:"2026-12-31T20:00:00+00:00/PT12H",value:10}]},
  probabilityOfPrecipitation:{uom:"wmoUnit:percent",values:[{validTime:"2026-12-31T08:00:00+00:00/PT12H",value:20},{validTime:"2026-12-31T20:00:00+00:00/PT12H",value:70}]},
  visibility:{uom:"wmoUnit:m",values:[{validTime:"2026-12-31T08:00:00+00:00/PT24H",value:8046.7}]},
  weather:{values:[{validTime:"2026-12-31T08:00:00+00:00/PT8H",value:[{coverage:"areas",weather:"fog",intensity:null}]},{validTime:"2026-12-31T16:00:00+00:00/PT16H",value:[{coverage:"likely",weather:"rain",intensity:"light"}]}]}};
// Model only.
let m=model(), H=dayWeather(m.rows,"2026-12-30");
ok(H.length===19&&H[0].h===3&&H[18].h===21,"one row an hour, 3 AM to 9 PM, got "+H.length);
ok(H[4].h===7&&H[4].t===43.6&&H[4].sky==="Clear"&&H[4].src==="model"&&H[4].tSrc==="model"&&H[4].pop===null,"model row carries temp, sky and says it is the model");
ok(H[4].vis>=9.9&&H[4].w===4&&H[4].d===340&&H[4].p===1020,"model visibility is turned into miles, wind and pressure pass through");
H=dayWeather(m.rows,"2026-12-31"); ok(H[2].h===5&&H[2].fog===1&&H[2].sky==="Fog"&&H[2].vis<.5,"model fog code shows as fog with the low visibility");
ok(dayWeather(m.rows,"2027-02-01").length===0,"a date the feed does not cover gives no rows");
// With the Weather Service grid laid over it.
m=model(); const before=m.rows.filter(r=>r.t.startsWith("2026-12-31")).map(r=>r.temp+"|"+r.rain+"|"+r.p).join();
const rows=mergeNws(m.rows,grid,TZ); H=dayWeather(rows,"2026-12-31");
ok(rows.filter(r=>r.t.startsWith("2026-12-31")).map(r=>r.temp+"|"+r.rain+"|"+r.p).join()===before,"the fields scoring reads (temp, rain, pressure) are not touched by the new columns");
const h7=H.find(x=>x.h===7), h14=H.find(x=>x.h===14);
ok(h7.src==="nws"&&Math.round(h7.w)===20&&Math.round(h7.g)===30&&h7.d===150,"wind is the Weather Service grid: 20 mph, gusts 30, from 150");
ok(h7.tSrc==="nws"&&h7.t===41&&h14.t===50,"temperature is the grid's, C turned to F: 41 then 50");
ok(h7.pop===20&&h14.pop===70,"chance of rain is the grid's: 20% then 70%");
ok(h7.sky==="Patchy fog"&&h7.fog===.6||h7.sky==="Fog","areas of fog in the grid shows as fog at 7 AM, got "+h7.sky+" "+h7.fog);
ok(h14.fog===0&&h14.sky==="Rain"&&h14.wet&&h14.cloud===90,"rain likely in the grid shows as Rain, not just cloud, got "+h14.sky);
ok(wetWord([{coverage:"chance",weather:"rain_showers"}])==="Chance showers"&&wetWord([{coverage:"slight_chance",weather:"rain"}])===""&&wetWord([{coverage:null,weather:null}])==="","a chance reads as a chance, a slight chance and a dry hour read as sky only");
ok(wetWord([{coverage:"likely",weather:"rain"},{coverage:"chance",weather:"thunderstorms"}])==="Rain"&&wetWord([{coverage:"areas",weather:"fog"}])==="","the likely weather wins over a chance of something worse, fog is not rain");
ok(dayWeather([{t:"2026-12-30T07",code:63,cloud:100,rain:.1}],"2026-12-30")[0].sky==="Rain","with no grid the model's weather code names the rain");
ok(Math.abs(h7.vis-5)<.05,"grid visibility 8047 m reads 5.0 miles");
ok(h14.rain===.05,"rain amount stays the model's");
// The shooting-day window and its summary.
const W=weatherWindow(H,6,17); ok(W[0].h===6&&W[W.length-1].h===17&&W.length===12,"window keeps 6 AM through 5 PM");
ok(weatherWindow(H,6.9,16.2).length===12,"part hours widen to the whole hour on each side");
const s=weatherSum(W);
ok(s.lo===41&&s.hi===50,"temperature range 41 to 50");
ok(s.pop===70,"top chance of rain 70%");
ok(Math.abs(s.rain-.45)<1e-9,"rain total 9 hours of 0.05 = 0.45 in, got "+s.rain);
ok(s.windMax===20&&s.gustMax===30,"peak wind 20, gusts 30");
ok(s.pTrend==="falling"&&s.pIn>s.pEndIn,"pressure falling across the day");
ok(s.fogHours+s.patchyHours===2,"fog counted for 6 and 7 AM only, got "+s.fogHours+"+"+s.patchyHours);
ok(weatherSum([])===null&&weatherSum(null)===null,"no hours gives no summary, not a guess");
ok(weatherSum(dayWeather(model().rows,"2026-12-30")).pTrend==="steady","flat pressure reads steady");
// forecastDays carries the table and the morning snapshot for the hunt log, and the score does not move.
m=model(); const out=forecastDays(m,{tz:TZ,grid,alerts:{}},{},null,null,Date.parse("2026-12-30T20:00:00Z"),null,null);
const d31=out.days.find(d=>d.date==="2026-12-31");
ok(d31&&d31.wxh.length===19&&d31.wxh.find(x=>x.h===7).pop===20,"each forecast day carries its hour by hour weather");
ok(d31.wx&&d31.wx.src==="fcst"&&Math.round(d31.wx.wind)===20,"each forecast day carries the morning snapshot the hunt log keeps");
const g2=JSON.parse(JSON.stringify(grid)); delete g2.temperature; delete g2.probabilityOfPrecipitation;
const out2=forecastDays(model(),{tz:TZ,grid:g2,alerts:{}},{},null,null,Date.parse("2026-12-30T20:00:00Z"),null,null);
ok(out2.days.find(d=>d.date==="2026-12-31").score===d31.score,"score is the same with or without the new grid columns: "+d31.score);
console.log(fails?fails+" FAILED":"all passed"); process.exit(fails?1:0);
