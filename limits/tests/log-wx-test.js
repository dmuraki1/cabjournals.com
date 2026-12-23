// The weather kept with each logged hunt. Run: node limits/tests/log-wx-test.js
// Made-up hunts and made-up station readings only. Never put a real log in here: the repo is public.
const {wxSnap,obsMorning,wxTags,wxLine,logWeather,logConds}=require("../core.js");
let fails=0; const ok=(c,m)=>{if(!c){fails++;console.log("FAIL",m)}else console.log("ok  ",m)};
const TZ="America/Los_Angeles";
// A station reading the way api.weather.gov sends it. hour is local (PST = UTC-8) on 2026-12-20.
const O=(hour,min,kmh,dir,o={})=>({properties:{timestamp:new Date(Date.UTC(2026,11,20,hour+8,min)).toISOString(),textDescription:o.text||"Clear",
  temperature:{unitCode:"wmoUnit:degC",value:o.c??5},windSpeed:{unitCode:"wmoUnit:km_h-1",value:kmh},windGust:{unitCode:"wmoUnit:km_h-1",value:o.gust??null},
  windDirection:{value:dir},visibility:{value:o.vis??16090},seaLevelPressure:{value:o.pa??102000},precipitationLastHour:{value:o.mm??null},cloudLayers:[{amount:o.sky||"CLR"}]}});

// 1. Station readings boil down to the morning: windiest three hours, top gust, vector wind direction.
let f=[O(5,53,40,90),O(6,53,8,350),O(7,53,16,350),O(8,53,24,350,{gust:40}),O(9,53,32,10),O(10,53,24,10),O(11,53,16,350),O(13,53,60,180)];
let w=obsMorning(f,"2026-12-20",TZ);
ok(w&&w.src==="obs","a morning with six hourly readings gives measured weather");
ok(Math.abs(w.wind-(24+32+24)/3*.621371)<.11,"wind is the windiest three hours in mph, got "+w.wind);
ok(Math.abs(w.gust-40*.621371)<.11,"gust is the top gust, got "+w.gust);
ok(w.dir>=355||w.dir<=5,"direction averages to north across 350 and 10, got "+w.dir);
ok(Math.abs(w.t-41)<.11&&w.cloud===0&&w.fog===0&&w.rain===0&&w.p===1020,"temperature, clear sky, no fog, no rain, pressure in mb");
ok(obsMorning(f,"2026-12-21",TZ)===null,"another date gives nothing");
ok(obsMorning(f.slice(0,3),"2026-12-20",TZ)===null,"under three hours of readings gives nothing, not a guess");
// five-minute stations: many readings an hour must not outvote the hourly ones
let many=[];for(let h=6;h<=11;h++)for(let m=0;m<60;m+=5)many.push(O(h,m,h===9?30:10,0));
ok(Math.abs(obsMorning(many,"2026-12-20",TZ).wind-(30+10+10)/3*.621371)<.11,"five-minute readings are averaged by hour first");
// fog and rain
let fog=[6,7,8,9,10,11].map(h=>O(h,53,4,0,{vis:h<10?400:16090,text:h<10?"Fog":"Clear",sky:"OVC"}));
w=obsMorning(fog,"2026-12-20",TZ); ok(w.fog>.6&&wxTags(w).sky==="fog"&&wxTags(w).dir===null&&wxTags(w).speed==="light","four foggy hours of six tags the morning fog, calm has no direction");
w=obsMorning([6,7,8,9].map(h=>O(h,53,20,180,{mm:2.54,sky:"OVC"})),"2026-12-20",TZ); ok(Math.abs(w.rain-.4)<.01&&wxTags(w).sky==="rain","rain adds up in inches and tags the morning rain");

// 2. The forecast snapshot kept at log time.
let s=wxSnap({wind:12.34,gust:21,dir:320.2,t:44.44,cloud:20,fogLoad:0,rain:0,p7:1021.26});
ok(s.src==="fcst"&&s.wind===12.3&&s.dir===320&&s.p===1021.3,"forecast snapshot is rounded and marked forecast");
ok(wxSnap(null)===null&&wxSnap({})===null,"no forecast, no snapshot");

// 3. The line shown in the log.
ok(wxLine({w:s,c:{front:"after"}})==="NW 12 mph, gusts 21, sun, 44\u00b0F, pressure rising (forecast)","forecast line: "+wxLine({w:s,c:{front:"after"}}));
ok(/^N 1\d mph.*\(measured\)$/.test(wxLine({w:obsMorning(f,"2026-12-20",TZ)})),"measured line says measured: "+wxLine({w:obsMorning(f,"2026-12-20",TZ)}));
ok(wxLine({c:{dir:"S",speed:"strong",sky:"overcast",front:"before"}})==="S strong wind, overcast, pressure falling (forecast)","old hunt with only saved tags still shows weather");
ok(wxLine({})===""&&wxLine(null)==="","a hunt with no weather on file shows nothing");
ok(/^Calm/.test(wxLine({w:{src:"obs",wind:2,gust:2,dir:0,t:40,cloud:100,fog:0,rain:0}})),"calm morning reads calm");

// 4. Tags for the spot model: saved forecast tags still win there, weather fills in when there are none.
ok(logConds({c:{dir:"N"},w:s}).dir==="N"&&logConds({w:s}).dir==="NW"&&logConds({w:s}).speed==="strong","logConds falls back to the kept weather");

// 5. What weather has produced: averages by wind direction, strength and sky, best first.
const E=(birds,guns,c,w)=>Object.assign({date:"2026-12-01",guns,birds,score:60},c?{c}:{},w?{w}:{});
let bw=logWeather([E(7,1,{dir:"N",speed:"strong",sky:"sun"}),E(10,2,{dir:"N",speed:"strong",sky:"sun"}),E(1,1,{dir:"S",speed:"light",sky:"fog"}),E(3,1)]);
const g=l=>bw.find(x=>x.label===l);
ok(g("Wind from N").n===2&&g("Wind from N").pg===6&&g("Strong wind").pg===6&&g("Fog").pg===1,"averages are per gun by condition");
ok(bw[0].pg>=bw[bw.length-1].pg&&bw[0].pg===6,"best weather is listed first");
ok(logWeather([E(3,1)]).length===0&&logWeather([]).length===0,"hunts with no weather make no summary");
bw=logWeather([E(4,1,{dir:"S",speed:"light",sky:"sun"},{src:"obs",wind:14,gust:20,dir:0,t:40,cloud:0,fog:0,rain:0})]);
ok(bw.some(x=>x.label==="Wind from N")&&!bw.some(x=>x.label==="Wind from S"),"measured weather beats the forecast tags in the summary");
console.log(fails?`${fails} FAILED`:"all passed"); process.exit(fails?1:0);
