// Hunt journal weather: station readings win, the model fills in, and a hunter's edits beat both.
const core=require(process.argv[2]||__dirname+"/../core.js");
let fail=0; const ok=(c,m)=>{console.log((c?"PASS ":"FAIL ")+m); if(!c)fail++};
const D="2026-12-09";
const hours=[...Array(24)].map((_,h)=>({t:`${D}T${String(h).padStart(2,"0")}`,temp:40+h,p:1016+h*.3,wind:6,gust:9,dir:160,vis:16000,cloud:20,code:0,rain:0}));
const obs=[{wind:11,gust:null,dir:350,temp:37.4,visMi:10,p:1019.2,text:"Clear",cover:0},{wind:13,gust:21,dir:340,temp:41,visMi:10,p:1020.1,text:"Clear",cover:0},
  {wind:12,gust:19,dir:10,temp:46.4,visMi:10,p:1021.5,text:"Mostly Clear",cover:0},{wind:null,temp:50,text:"Clear"}];
const st=core.huntWx(D,hours,obs,{id:"KSMF",name:"Sacramento International Airport",mi:9.4});
console.log(JSON.stringify(st));
ok(st.src==="station"&&st.n===3,"three station readings with wind = measured (the one without wind is dropped)");
ok(st.wind===12&&st.gust===21&&st.temp===42,"station wind 12, gusts 21, temp 42 (got "+[st.wind,st.gust,st.temp]+")");
ok(st.dir==="N"||st.dir==="NNW","wind direction averages across north, not to south (got "+st.dir+")");
ok(st.sky==="Clear"&&st.stn==="Sacramento International Airport"&&st.mi===9,"sky, station name and miles");
ok(st.press>1019&&st.press<1022&&st.trend==="rising","station pressure and trend");
ok(st.rain===0&&/% lit$/.test(st.moon),"rain from the model, moon filled in");
const md=core.huntWx(D,hours,obs.slice(0,2),null);
ok(md.src==="model"&&md.wind===6&&md.dir==="SSE"&&md.temp===49,"two readings is not enough: model for the pin (6 AM to noon only)");
ok(core.huntWx(D,hours.slice(0,8),[],null)===null,"only two morning hours so far = nothing yet");
ok(core.huntWx(D,[],[],null)===null,"no data = null");
const fog=core.huntWx(D,hours,obs.slice(0,3).map((o,i)=>({...o,visMi:i<2?.25:6,text:"Fog/Mist",cover:null})),null);
ok(fog.sky==="Fog"&&fog.visMi===.3,"two readings under a mile = fog (got "+fog.sky+", "+fog.visMi+")");
ok(core.huntWx(D,hours.map(h=>({...h,rain:.03})),[],null).sky==="Rain","model rain");
ok(core.huntWx(D,hours.map(h=>({...h,cloud:90})),[],null).sky==="Overcast","model overcast");
ok(core.huntWx(D,hours.map(h=>({...h,gust:2})),[],null).gust===6,"gusts never below the steady wind");
// edits
const e={date:D,guns:2,birds:6,wx:st,wxEdit:{sky:"Fog",wind:15}};
ok(core.wxVal(e,"sky")==="Fog"&&core.wxVal(e,"wind")===15&&core.wxVal(e,"temp")===42,"the hunter's edit beats the pulled value, the rest stay");
const ln=core.wxLine(e); console.log(ln.main,"|",ln.more);
ok(/^42°F \(37 to 46\), N+W? wind 15 mph, gusts 21, fog$/.test(ln.main),"entry line: "+ln.main);
ok(/^Pressure 30\.\d\d in, rising\. No rain\. /.test(ln.more),"detail line: "+ln.more);
ok(core.wxLine({wxEdit:{temp:30,wind:0}}).main==="30°F, calm","typed-in weather with no pull still shows");
ok(core.wxLine({}).main===""&&core.wxLine({}).more==="","an entry with no weather has no line");
ok(core.SKIES.includes(st.sky)&&core.WINDS.includes(st.dir),"pulled sky and direction are choices on the form");
process.exit(fail?1:0);
