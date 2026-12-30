// Rivers and flooding: gauge picking, trend, and the hour a forecast crosses each flood stage.
// Checked on made-up rivers with known answers, then on real gauges near the Sutter Bypass pulled from
// NOAA's National Water Prediction Service on 12/29/2026 (tests/flood-sample.json).
// Run: node limits/tests/flood-test.js
const core=require("../core.js"), S=require("./flood-sample.json");
let fail=0; const ok=(c,m)=>{console.log((c?"PASS ":"FAIL ")+m); if(!c)fail++};
const H=36e5, T0=Date.parse("2026-12-30T04:00:00Z"), iso=ms=>new Date(ms).toISOString(), pt=(h,v)=>({validTime:iso(T0+h*H),primary:v});
const cats=[{k:"action",stage:10},{k:"minor",stage:12},{k:"moderate",stage:14},{k:"major",stage:16}];

// 1. A river rising 0.5 ft an hour from 8 ft, cresting at 13 ft at hour 10, then falling 0.25 ft an hour.
const rise=[]; for(let h=1;h<=10;h++)rise.push(pt(h,8+.5*h)); for(let h=11;h<=40;h++)rise.push(pt(h,13-.25*(h-10)));
let o=core.floodOutlook(cats,{t:T0,v:8},rise,T0);
ok(o.crest.v===13&&o.crest.t===T0+10*H,"crest is 13 ft at hour 10");
ok(o.peakCat==="minor","peak category is minor");
ok(o.stages.length===2&&o.stages[0].k==="action"&&o.stages[1].k==="minor","crosses action and minor only");
ok(o.stages[0].upAt===T0+4*H,"reaches action (10 ft) at hour 4: got hour "+(o.stages[0].upAt-T0)/H);
ok(o.stages[1].upAt===T0+8*H,"reaches minor (12 ft) at hour 8: got hour "+(o.stages[1].upAt-T0)/H);
ok(o.stages[1].downAt===T0+14*H,"back under minor at hour 14: got hour "+(o.stages[1].downAt-T0)/H);
ok(o.stages[0].downAt===T0+22*H,"back under action at hour 22: got hour "+(o.stages[0].downAt-T0)/H);
ok(o.rise===5&&!o.crestAtEnd,"rise from now is 5 ft, crest is not at the end");

// 2. Crossing between forecast points is timed by straight line: 6-hourly points 9 then 11, action at 10 lands halfway.
o=core.floodOutlook(cats,{t:T0,v:9},[pt(6,11),pt(12,11)],T0);
ok(o.stages[0].upAt===T0+3*H,"6-hourly forecast: crossing lands halfway, hour 3");
ok(o.stages[0].downAt===null,"never drops back under inside the forecast");

// 3. Already above a stage: no reach time, only the hour it drops back.
o=core.floodOutlook(cats,{t:T0,v:12.5},[pt(2,12.2),pt(4,11.8),pt(6,11),pt(8,9.5)],T0);
ok(o.stages[0].above&&o.stages[1].above&&o.stages[0].upAt===null,"above action and minor now");
ok(Math.abs(o.stages[1].downAt-(T0+3*H))<1000,"under minor at hour 3");
ok(Math.abs(o.stages[0].downAt-(T0+(6+2*(1/1.5))*H))<1000,"under action between hour 6 and 8");

// 4. Still rising at the last forecast point is flagged, so the app never calls that a crest.
o=core.floodOutlook(cats,{t:T0,v:8},[pt(6,9),pt(12,9.5),pt(18,9.9)],T0);
ok(o.crestAtEnd&&o.stages.length===0,"rising at the end of the forecast is flagged; no stage crossed");

// 5. Old forecast points and missing values (-999) are ignored. No usable forecast gives null.
ok(core.floodOutlook(cats,{t:T0,v:8},[pt(-30,20),pt(-10,-999)],T0)===null,"stale and missing forecast points give no outlook");
o=core.floodOutlook(cats,{t:T0,v:8},[pt(-30,20),pt(2,-999),pt(3,8.2)],T0); ok(o.crest.v===8.2,"a past 20 ft point does not count as the crest");

// 6. Trend from readings.
const obs=[]; for(let h=-30;h<=0;h+=.25)obs.push(pt(h,20+.05*h));
let tr=core.floodTrend(obs,T0); ok(tr.word==="rising"&&tr.d6===.3&&tr.d24===1.2,"rising 0.05 ft an hour: +0.3 in 6 h, +1.2 in 24 h");
tr=core.floodTrend(obs.map(p=>({validTime:p.validTime,primary:5})),T0); ok(tr.word==="steady"&&tr.d24===0,"flat reads steady");
tr=core.floodTrend([pt(-24,9),pt(0,7)],T0); ok(tr.word==="falling"&&tr.d6===null&&tr.d24===-2,"daily readings: falls back on the 24 hour change");
ok(core.floodTrend([],T0)===null,"no readings, no trend");

// 7. Flood stages: missing ones (-9999) dropped, sorted low to high, category lookup.
let c=core.floodCats({flood:{flowUnits:"cfs",categories:{major:{stage:55.6,flow:-9999},moderate:{stage:54.6,flow:-9999},minor:{stage:-9999,flow:-9999},action:{stage:44.1,flow:-9999}}}},"ft");
ok(c.length===3&&c[0].k==="action"&&c[2].k==="major","unset minor stage is dropped");
ok(core.floodCatAt(44,c)===null&&core.floodCatAt(44.1,c)==="action"&&core.floodCatAt(60,c)==="major","category at a level");
c=core.floodCats({flood:{flowUnits:"cfs",categories:{action:{stage:-9999,flow:5000},minor:{stage:-9999,flow:8000}}}},"kcfs");
ok(c.length===2&&c[0].stage===5&&c[1].stage===8,"a flow-rated gauge uses flow thresholds in its own unit");

// 8. Picking gauges: nearest first, dead and out-of-service gauges dropped.
const G=(lid,lat,lon,v,cat,ageH,fc)=>({lid,name:lid,latitude:lat,longitude:lon,status:{observed:{primary:v,primaryUnit:"ft",floodCategory:cat,validTime:iso(T0-ageH*H)},forecast:{primary:fc==null?-999:fc,floodCategory:fc==null?"fcst_not_current":"action",validTime:fc==null?"0001-01-01T00:00:00Z":iso(T0+20*H)}}});
let pick=core.floodPick([G("far",39.5,-121.6,5,"no_flooding",1),G("near",39.01,-121.6,5,"no_flooding",1),G("dead",39.0,-121.6,5,"no_flooding",100),G("oos",39.0,-121.6,5,"out_of_service",1),G("blank",39.0,-121.6,-999,"not_defined",1),G("hot",39.3,-121.6,5,"no_flooding",1,11)],39,-121.6,T0);
ok(pick.map(g=>g.lid).join()==="near,hot,far","nearest first; dead, out of service and blank gauges dropped: "+pick.map(g=>g.lid).join());
ok(pick[1].hasFcst&&!pick[0].hasFcst,"knows which gauges have a forecast");
const many=[]; for(let i=0;i<8;i++)many.push({lid:"g"+i,mi:i,cat:"no_flooding",fcstCat:i===6||i===7?"action":"no_flooding"});
ok(core.floodFull(many).map(g=>g.lid).join()==="g0,g1,g6,g7","read in full: two nearest plus the ones forecast to hit action stage");
ok(core.floodFull(many.slice(0,5)).map(g=>g.lid).join()==="g0,g1,g2","quiet rivers: three nearest");
const b=core.floodBox(39,-121.6,45); ok(Math.abs((b.ymax-b.ymin)*69-90)<1&&Math.abs((b.xmax-b.xmin)*69*Math.cos(39*Math.PI/180)-90)<1,"search box is 90 miles across both ways");

// 9. Alerts: water alerts only, expired dropped, warnings first.
const A=(event,endH)=>({properties:{event,headline:event+" issued",ends:iso(T0+endH*H)}});
const al=core.floodAlerts([A("Dense Fog Advisory",5),A("Flood Watch",40),A("Flood Warning",-2),A("Flash Flood Warning",3),A("Flood Watch",50)],T0);
ok(al.map(a=>a.event).join()==="Flash Flood Warning,Flood Watch","flood alerts only, live only, warning first, no repeats");
ok(core.floodLevel([{catNow:null,out:{peakCat:"action"}},{catNow:"moderate",out:null}])===3&&core.floodLevel([{catNow:null,out:null}])===0,"panel level is the worst of now and forecast");
ok(core.floodImpact({flood:{impacts:[{stage:55.6,statement:"Top of levee."},{stage:44.1,statement:"Overflow begins."}]}},47).text==="Overflow begins.","impact is the highest one at or under the level");

// 10. Real gauges, 12/29/2026 evening: Sacramento River forecast to rise onto the weirs that feed the Sutter Bypass.
const now=Date.parse(S.pulled), run=lid=>{const g=S.gauges[lid], cs=core.floodCats(g.detail,"ft"), t=core.floodTrend(g.observed,now); return {cs,t,o:core.floodOutlook(cs,{t:t.at,v:t.now},g.forecast,now),g}};
const fmt=ms=>new Date(ms).toLocaleString("en-US",{weekday:"short",month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Los_Angeles"});
for(const lid of Object.keys(S.gauges)){const r=run(lid), fmax=Math.max(...r.g.forecast.filter(p=>Date.parse(p.validTime)>now-H).map(p=>p.primary));
  console.log(`  ${lid}: now ${r.t.now} ft ${r.t.word} (24 h ${r.t.d24}), crest ${r.o.crest.v} ft ${fmt(r.o.crest.t)}, `+(r.o.stages.map(s=>`${s.k} ${s.stage.toFixed(1)} up ${s.upAt?fmt(s.upAt):"already"} down ${s.downAt?fmt(s.downAt):"not in forecast"}`).join("; ")||"no stage reached"));
  ok(r.o.crest.v===fmax,lid+": crest equals the highest forecast point ("+fmax+" ft)");
  for(const s of r.o.stages){if(s.upAt){const before=r.g.forecast.filter(p=>Date.parse(p.validTime)<=s.upAt-H&&Date.parse(p.validTime)>now-H), after=r.g.forecast.find(p=>Date.parse(p.validTime)>=s.upAt);
    ok(before.every(p=>p.primary<s.stage)&&after&&after.primary>=s.stage,lid+": every forecast hour before the "+s.k+" crossing is under "+s.stage.toFixed(1)+", the next one is at or over it")}}
  ok((r.o.peakCat||"none")===(core.floodCatAt(fmax,r.cs)||"none"),lid+": peak category matches the crest")}
const L=S.list.find(g=>g.lid==="TISC1"); ok(run("TISC1").o.peakCat===(L.status.forecast.floodCategory==="no_flooding"?null:L.status.forecast.floodCategory),"Tisdale: our peak category matches the one NOAA's own gauge list reports ("+L.status.forecast.floodCategory+")");
const pk=core.floodPick(S.list,38.903,-121.577,now,12); ok(pk[0].lid==="NCOC1"&&core.floodFull(pk).some(g=>g.lid==="TISC1"),"Pin at the town of Nicolaus: the Nicolaus gauge is nearest, and Tisdale Weir is read in full because it is forecast to action stage");

// 11. Flood tags on forecast days. Spot clock is Pacific; T0 is Tue 12/29 8 PM there.
const TZ="America/Los_Angeles", days=["2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-02"], P=(d,h)=>core.zonedMs(d,h,0,TZ);
const weir={name:"Weir",mi:2,catNow:null,out:{until:P("2027-01-03",4),stages:[{k:"action",stage:60.9,above:false,upAt:P("2026-12-30",18),downAt:P("2027-01-01",22)}]}};
let fd=core.floodDays([weir],[],days,TZ,T0);
ok(Object.keys(fd).join()==="2026-12-30,2026-12-31,2027-01-01","action stage Wed 6 PM to Fri 10 PM tags Wed, Thu and Fri only: "+Object.keys(fd).join());
ok(fd["2026-12-31"].lv===1&&fd["2026-12-31"].label==="River at action stage"&&/Weir \(2 mi\) at action stage/.test(fd["2026-12-31"].why),"action stage is a heads up tag that names the gauge");
const big={name:"Big River",mi:9,catNow:"action",out:{until:P("2027-01-03",4),stages:[{k:"action",stage:10,above:true,upAt:null,downAt:null},{k:"minor",stage:12,above:false,upAt:P("2026-12-31",3),downAt:P("2026-12-31",20)}]}};
fd=core.floodDays([weir,big],[],days,TZ,T0);
ok(fd["2026-12-29"].lv===1&&/Big River/.test(fd["2026-12-29"].why),"a river over action stage now tags today");
ok(fd["2026-12-31"].lv===2&&fd["2026-12-31"].label==="Flood: minor stage"&&/Big River \(9 mi\) at minor flood stage/.test(fd["2026-12-31"].why),"the day it reaches minor flood stage is tagged as flooding");
ok(fd["2027-01-01"].lv===1&&/Weir \(2 mi\) at action stage/.test(fd["2027-01-01"].why)&&fd["2027-01-02"].lv===1,"after it drops back the tag returns to action stage; the nearer gauge is named");
fd=core.floodDays([{name:"No forecast Creek",mi:1,catNow:"minor",out:null}],[],days,TZ,T0);
ok(Object.keys(fd).join()==="2026-12-29"&&fd["2026-12-29"].lv===2,"a gauge in flood with no forecast tags today only");
const AL=core.floodAlerts([{properties:{event:"Flood Watch",onset:iso(P("2026-12-30",4)),ends:iso(P("2027-01-02",4))}},{properties:{event:"Flood Warning",onset:iso(P("2026-12-31",10)),ends:iso(P("2026-12-31",22))}}],T0);
fd=core.floodDays([],AL,days,TZ,T0);
ok(Object.keys(fd).join()==="2026-12-30,2026-12-31,2027-01-01,2027-01-02"&&fd["2026-12-30"].label==="Flood Watch"&&fd["2026-12-30"].lv===1,"a flood watch tags the days it covers, not the day before");
ok(fd["2026-12-31"].label==="Flood Warning"&&fd["2026-12-31"].lv===2&&/Flood Warning\. Flood Watch/.test(fd["2026-12-31"].why),"a flood warning outranks the watch on its day");
ok(Object.keys(core.floodDays([{name:"Quiet",mi:1,catNow:null,out:{until:P("2027-01-03",4),stages:[]}}],[],days,TZ,T0)).length===0,"quiet rivers and no alerts: no tags");
console.log(fail?fail+" FAILED":"all passed"); process.exit(fail?1:0);
