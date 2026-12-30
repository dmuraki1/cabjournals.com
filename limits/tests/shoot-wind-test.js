// Wind at legal shoot time. Run: node limits/tests/shoot-wind-test.js
// Made-up hours and public town coordinates only. Never put a real blind in here: the repo is public.
const {windAt,shootWind,shootTimes}=require("../core.js");
let fails=0; const ok=(c,m)=>{if(!c){fails++;console.log("FAIL",m)}else console.log("ok  ",m)};
const near=(a,b,t=.05)=>Math.abs(a-b)<=t;
// A calm dawn that builds: the usual valley morning.
const H=[{h:5,w:2,g:4,d:340},{h:6,w:2,g:5,d:350},{h:7,w:4,g:8,d:10},{h:8,w:8,g:14,d:350},{h:9,w:13,g:20,d:340},{h:10,w:15,g:24,d:330},{h:11,w:14,g:22,d:330},{h:12,w:12,g:18,d:320}];
let r=windAt(H,7); ok(r.w===4&&r.g===8&&near(r.d,10),"on the hour it is that hour's reading");
r=windAt(H,6.5); ok(near(r.w,3)&&near(r.g,6.5),"half past is halfway between the two hours, got "+r.w);
ok(r.d>=355||r.d<=10,"direction across 350 and 10 blends to north, not south, got "+r.d.toFixed(0));
r=windAt(H,6.95); ok(near(r.w,3.9)&&r.w<4,"6:57 is nearly all of the 7 AM hour, got "+r.w.toFixed(2));
ok(windAt(H,3)===null&&windAt(H,14.5)===null,"hours that do not reach the time give nothing, not a guess");
ok(near(windAt(H,4.5).w,2)&&near(windAt(H,12.5).w,12),"within an hour of the edge it uses the edge hour");
ok(windAt([],7)===null&&windAt(null,7)===null&&windAt(H,NaN)===null,"no hours or no time gives nothing");
ok(windAt([{h:6,w:5,g:null,d:null},{h:7,w:7,g:null,d:null}],6.5).g===null,"no gust in the feed stays no gust");
ok(windAt([{h:6,w:10,g:4,d:0},{h:7,w:10,g:4,d:0}],6.5).g===10,"a gust is never below the steady wind");
ok(windAt([{h:5,w:5,d:0},{h:9,w:9,d:0}],7)===null,"a gap of more than two hours is not bridged");
// Colusa (the town, public coordinates), 12/26/2026: sunrise 7:26 AM, and the app starts shooting at 6:58 AM (see shoot-test.js).
const TZ="America/Los_Angeles", st=shootTimes("2026-12-26",39.214,-122.009,TZ);
r=shootWind(H,"2026-12-26",39.214,-122.009,TZ);
ok(st.startTxt==="6:58 AM"&&r.startTxt==="6:58 AM"&&near(r.hr,6+58/60,.001),"shoot time start is 6:58 AM, read as hour "+r.hr.toFixed(2));
ok(near(r.w,3.93)&&Math.round(r.w)===4,"wind at shoot time is 4 mph while the windiest three hours run 14");
// October, daylight time: sunrise 7:27 AM PDT, start 6:58 AM. The clock hour must follow the zone.
r=shootWind(H,"2026-10-24",39.214,-122.009,TZ); ok(near(r.hr,6+58/60,.02),"daylight time start reads on the local clock, hour "+r.hr.toFixed(2));
// Central time, Stuttgart AR (town): the same hours read on the local clock there.
r=shootWind(H,"2026-12-26",34.5,-91.553,"America/Chicago"); ok(r&&r.hr>6.5&&r.hr<7,"another time zone uses its own clock, hour "+r.hr.toFixed(2));
// Morro Bay rule: 7:00 AM start.
r=shootWind(H,"2026-12-26",35.34,-120.85,TZ); ok(r.hr===7&&r.w===4,"Morro Bay reads at its 7:00 AM start");
// Polar night: no shoot time, so no reading.
ok(shootWind(H,"2026-12-26",78,15,"Arctic/Longyearbyen")===null,"no sunrise gives no reading");
console.log(fails?fails+" FAILED":"all passed"); process.exit(fails?1:0);
