// Legal shoot time: half an hour before sunrise to sunset, checked against the US Naval Observatory and the
// California Department of Fish and Wildlife 2026-2027 shoot time table.
// Run: node limits/tests/shoot-test.js
const core=require("../core.js");
let fail=0; const ok=(c,m)=>{console.log((c?"PASS ":"FAIL ")+m); if(!c)fail++};
const min=s=>{const b=s.split(/[: ]/);return (+b[0]%12+(b[2]==="PM"?12:0))*60+ +b[1]};
// Sunrise and sunset from the US Naval Observatory (aa.usno.navy.mil), pulled 12/27/2026. Local clock time.
const USNO=[
  ["Eureka",40.802,-124.164,"America/Los_Angeles","2026-10-24","7:38 AM","6:23 PM"],
  ["Eureka",40.802,-124.164,"America/Los_Angeles","2026-11-01","6:47 AM","5:13 PM"],
  ["Eureka",40.802,-124.164,"America/Los_Angeles","2026-12-26","7:40 AM","4:55 PM"],
  ["Eureka",40.802,-124.164,"America/Los_Angeles","2027-01-30","7:29 AM","5:32 PM"],
  ["Colusa",39.214,-122.009,"America/Los_Angeles","2026-10-24","7:27 AM","6:16 PM"],
  ["Colusa",39.214,-122.009,"America/Los_Angeles","2026-11-01","6:36 AM","5:07 PM"],
  ["Colusa",39.214,-122.009,"America/Los_Angeles","2026-12-26","7:26 AM","4:51 PM"],
  ["Colusa",39.214,-122.009,"America/Los_Angeles","2027-01-30","7:17 AM","5:26 PM"],
  ["Sacramento",38.582,-121.494,"America/Los_Angeles","2026-10-24","7:24 AM","6:15 PM"],
  ["Sacramento",38.582,-121.494,"America/Los_Angeles","2026-11-01","6:33 AM","5:06 PM"],
  ["Sacramento",38.582,-121.494,"America/Los_Angeles","2026-12-26","7:22 AM","4:51 PM"],
  ["Sacramento",38.582,-121.494,"America/Los_Angeles","2027-01-30","7:13 AM","5:26 PM"],
  ["Los Banos",37.058,-120.85,"America/Los_Angeles","2026-10-24","7:20 AM","6:15 PM"],
  ["Los Banos",37.058,-120.85,"America/Los_Angeles","2026-11-01","6:28 AM","5:06 PM"],
  ["Los Banos",37.058,-120.85,"America/Los_Angeles","2026-12-26","7:15 AM","4:53 PM"],
  ["Los Banos",37.058,-120.85,"America/Los_Angeles","2027-01-30","7:08 AM","5:26 PM"],
  ["Calipatria",33.126,-115.514,"America/Los_Angeles","2026-10-24","6:54 AM","5:58 PM"],
  ["Calipatria",33.126,-115.514,"America/Los_Angeles","2026-11-01","6:00 AM","4:50 PM"],
  ["Calipatria",33.126,-115.514,"America/Los_Angeles","2026-12-26","6:44 AM","4:42 PM"],
  ["Calipatria",33.126,-115.514,"America/Los_Angeles","2027-01-30","6:39 AM","5:12 PM"],
  ["Stuttgart AR",34.5,-91.553,"America/Chicago","2026-10-24","7:19 AM","6:21 PM"],
  ["Stuttgart AR",34.5,-91.553,"America/Chicago","2026-11-01","6:27 AM","5:13 PM"],
  ["Stuttgart AR",34.5,-91.553,"America/Chicago","2026-12-26","7:11 AM","5:03 PM"],
  ["Stuttgart AR",34.5,-91.553,"America/Chicago","2027-01-30","7:06 AM","5:34 PM"]];

let worst=0;
for(const [nm,la,lo,tz,d,rise,set] of USNO){const t=core.shootTimes(d,la,lo,tz);
  const dr=min(t.sunriseTxt)-min(rise), ds=min(t.endTxt)-min(set), d0=min(t.startTxt)-(min(rise)-30);worst=Math.max(worst,Math.abs(dr),Math.abs(ds));
  ok(Math.abs(dr)<=1&&ds<=0&&ds>=-1&&d0>=0&&d0<=1,`${nm} ${d}: shoot ${t.startTxt} to ${t.endTxt}, observatory sunrise ${rise}, sunset ${set}`)}
ok(worst<=1,"never more than 1 minute from the observatory");
// The state's printed table for Colusa (wildlife.ca.gov/Regulations/Nor-Cal-Shoot-Times, 2026-2027): start, end.
const CDFW=[["2026-10-24","6:58 AM","6:18 PM"],["2026-11-01","6:07 AM","5:08 PM"],["2026-11-28","6:37 AM","4:48 PM"],["2026-12-26","6:57 AM","4:52 PM"],["2027-01-02","6:58 AM","4:57 PM"],["2027-01-30","6:48 AM","5:26 PM"]];
for(const [d,a,p] of CDFW){const t=core.shootTimes(d,39.214,-122.009,"America/Los_Angeles"), da=min(t.startTxt)-min(a), dp=min(t.endTxt)-min(p);
  ok(Math.abs(da)<=2&&dp<=0&&dp>=-3,`Colusa ${d}: app ${t.startTxt} to ${t.endTxt}, state table ${a} to ${p}`)}
// Safe-side rounding: the start is never before true sunrise minus 30 minutes, the end never after true sunset.
for(const d of ["2026-10-24","2026-12-26","2027-01-30"])for(const [la,lo] of [[39.214,-122.009],[33.126,-115.514],[41.955,-121.477]]){
  const s=core.sunTimes(d,la,lo), t=core.shootTimes(d,la,lo,"America/Los_Angeles");
  ok(t.start>=s.rise-18e5&&t.start-(s.rise-18e5)<6e4&&t.end<=s.set&&s.set-t.end<6e4,`${d} ${la},${lo}: rounded inside legal time`)}
// Clock change day: the start is on standard time on November 1.
ok(core.shootTimes("2026-11-01",39.214,-122.009,"America/Los_Angeles").startTxt.startsWith("6:0"),"November 1 start is on standard time");
// Morro Bay starts at 7:00 AM; a pin well inland does not.
const mb=core.shootTimes("2026-12-26",35.34,-120.85,"America/Los_Angeles"), slo=core.shootTimes("2026-12-26",35.49,-120.67,"America/Los_Angeles");
ok(mb.morro&&mb.startTxt==="7:00 AM"&&!slo.morro&&slo.startTxt!=="7:00 AM","Morro Bay pin starts at 7:00 AM, Atascadero does not");
ok(core.shootTimes("2026-12-26",71.3,-156.8,"America/Anchorage")===null,"polar night gives no shoot time instead of a wrong one");

console.log(fail?`${fail} FAILED`:"ALL PASS"); process.exit(fail?1:0);
