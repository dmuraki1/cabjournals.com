// Spot preferences, the birds-per-gun curve and learning from the log, on sample weather.
// Run: node limits/tests/spot-test.js [path to core.js] [path to an older core.js for the no-preferences regression check]
const R=f=>require(require("path").resolve(f)), core=process.argv[2]?R(process.argv[2]):require("../core.js"), old=process.argv[3]?R(process.argv[3]):null;
let fail=0; const ok=(c,m)=>{console.log((c?"PASS ":"FAIL ")+m); if(!c)fail++};
// 21 days of hourly rows. The hunt morning is day 14 (2026-12-11). opt: wind/dir/cloud for the morning, fog = share of each
// morning hour fogged until fogEnd, front = "after" (pressure up 4 mb) | "before" (down 4 mb) | "flat", storm = days before.
function rows(o={}){const {wind=13,dir=340,cloud=10,fog=0,fogEnd=12,front="after",storm=3}=o, out=[], start=Date.UTC(2026,10,27);
  for(let d=0;d<21;d++)for(let h=0;h<24;h++){const day=new Date(start+d*864e5).toISOString().slice(0,10), hunt=d===14, am=hunt&&h>=6&&h<=12, st=d===14-storm;
    const p=d===13?1016:hunt?(front==="after"?1020:front==="before"?1012:1016.5):st?1004:1016;
    out.push({t:`${day}T${String(h).padStart(2,"0")}`,temp:hunt?40:46,dew:hunt?36:36,p,wind:am?wind:st?28:5,gust:am?wind+4:8,dir:am?dir:200,vis:16000,
      cloud:am?cloud:40,code:0,rain:st&&h<12?.12:0,windSrc:"nws",fogCov:am?(h<fogEnd?fog:0):0})}
  return out}
const D="2026-12-11", north={"2026-12-08":30,"2026-12-09":28,"2026-12-10":31};
const day=(o,P,c)=>{const C=c||core, wx=C.buildDays(rows(o));return C.scoreDay(D,wx,north,null,{},null,P)};
const N={wind:13,dir:340,cloud:10}, S={wind:8,dir:180,cloud:95,fog:.8,fogEnd:10,front:"before"}, calm={wind:3,dir:90,cloud:95};

// 1. No settings = the stock rules, unchanged.
if(old)for(const [nm,o] of Object.entries({north:N,southfog:S,calm,flat:{...N,front:"flat"}}))ok(day(o).score===day(o,null,old).score,`no settings: ${nm} scores the same as before (${day(o).score})`);
ok(core.isDefaultPrefs(null)&&core.isDefaultPrefs({})&&!core.isDefaultPrefs({sky:"fog"}),"default settings detected");
ok(core.prefsOf({dirs:["S","X","S"],speed:"bogus",good:12,limit:7}).dirs.join()==="S"&&core.prefsOf({speed:"bogus"}).speed==="strong"&&core.prefsOf({good:12}).good===7,"bad settings are cleaned (good-day bag capped at the limit)");

// 2. The number: a strong weather morning can now reach limit range.
const top=day(N); console.log("north/sun/front weather-only score",top.score,top.note);
ok(top.score===core.WEATHER_ONLY_CAP,"strong north-wind sunny day after a front hits the weather-only cap");
const b5=core.bpg(top.score), b7=core.bpg(top.score,7);
console.log(`  birds a gun: default spot ${b5}, spot set to 7 on a great day ${b7} (old mapping showed ${Math.round(top.score/100*4*10)/10})`);
ok(b5>=4&&b5<=5,"default spot: a top weather morning reads 4 to 5 birds a gun");
ok(b7>=6,"a spot the hunter sets as a limit spot reads 6+ on that morning");
ok([0,20,35,50,65,75,90,100].map(s=>core.bpg(s,7)).every((v,i,a)=>!i||v>=a[i-1]),"curve never goes down as the score goes up");
console.log("  curve, k=7:",[20,35,50,65,75,90,100].map(s=>s+"->"+core.bpg(s,7)).join("  "));
ok(core.bpg(100,9,7)===7,"never above the bag limit");
ok(core.bpg(30,7)<1,"a slow morning (30) stays under 1 a gun even at a limit spot");

// 3. The guy across the pond: south wind and fog.
const pond={dirs:["S","SW"],speed:"medium",sky:"fog",front:"before"};
const dN=day(N), dS=day(S), pN=day(N,pond), pS=day(S,pond);
console.log(`  stock rules: north/sun ${dN.score}, south/fog ${dS.score} | across-the-pond settings: north/sun ${pN.score}, south/fog ${pS.score}`);
ok(dN.score>=dS.score+10,"stock rules: north wind and sun beat south wind and fog");
ok(pS.score>pN.score,"across-the-pond settings: south wind and fog beat north wind and sun");
ok(pS.f.sky.cap==null&&/You set fog as good/.test(pS.f.sky.why),"fog spot: fog lifts the fog cap and says why");
ok(/one of your best winds/.test(pS.f.wind.why)&&/Not your wind/.test(pN.f.wind.why),"wind text names the hunter's own wind");
ok(/storm moves in/.test(pS.f.front.why),"front text names the hunter's setting");
ok(dS.c.dir==="S"&&dS.c.sky==="fog"&&dS.c.front==="before"&&dS.c.speed==="medium","condition tags for the morning");
ok(day(N,{sky:"any"}).f.sky.s===day(S,{sky:"any"}).f.sky.s,"sky set to doesn't matter: fog and sun score the same");
const gray=day({wind:12,dir:340,cloud:95},{sky:"overcast"}), grayStock=day({wind:12,dir:340,cloud:95});
ok(gray.f.sky.s>grayStock.f.sky.s,"gray-day spot scores a windy overcast morning higher than the stock rules");
ok(day({...N,wind:4},{speed:"light"}).f.wind.s>day({...N,wind:4}).f.wind.s,"light-wind spot likes a calm morning");

// 4. Learning from the log: the hunter set south/fog, but the log says north wind and sun.
const tag=(dir,sky,speed="strong",front="after")=>({dir,sky,speed,front});
const log=[{date:"2026-11-20",guns:2,birds:13,score:75,c:tag("N","sun")},{date:"2026-11-23",guns:1,birds:7,score:72,c:tag("N","sun")},{date:"2026-11-28",guns:2,birds:12,score:70,c:tag("NW","sun")},
  {date:"2026-12-02",guns:2,birds:3,score:75,c:tag("S","fog","medium","before")},{date:"2026-12-05",guns:1,birds:1,score:73,c:tag("S","fog","medium","before")},{date:"2026-12-08",guns:2,birds:4,score:70,c:tag("SW","fog","medium","before")}];
const sm=core.spotModel({...pond,good:6},log), sm0=core.spotModel({...pond,good:6},[]);
for(const n of sm.notes)console.log("  note:",n.text);
ok(sm.notes.some(n=>n.dim==="dir"&&!n.agree)&&sm.notes.some(n=>n.dim==="sky"&&!n.agree),"log contradicts the wind and fog settings and says so");
const mS=core.spotMult(sm,tag("S","fog","medium","before")).m, mN=core.spotMult(sm,tag("N","sun")).m;
ok(mN>1&&mS<1,`log shifts the number: north/sun x${mN.toFixed(2)}, south/fog x${mS.toFixed(2)}`);
ok(core.bpgFor(75,sm,tag("N","sun"))>core.bpgFor(75,sm0,tag("N","sun")),"after the log, a north/sun morning reads higher than the settings alone");
ok(core.spotMult(core.spotModel(pond,log.slice(0,1)),tag("N","sun")).m===1,"one logged hunt in a condition does not move it");
const agree=core.spotModel({dirs:["N","NW"]},log); ok(agree.notes.some(n=>n.dim==="dir"&&n.agree),"log that backs up the setting says so");

// 5. k: Doug-style limit day pulls the spot up; a blank on a bad morning does not drag k down.
const k1=core.spotModel({},[{date:D,guns:1,birds:7,score:75}]), k2=core.spotModel({},[{date:D,guns:1,birds:0,score:25}]);
ok(k1.k>core.K_DEFAULT&&k1.n===1,`a 7-bird day at score 75 pulls k up (${k1.k.toFixed(2)})`);
ok(k2.k===core.K_DEFAULT&&k2.n===0,"a blank on a score-25 morning leaves k alone");
ok(core.spotModel({limit:6,good:6},Array(20).fill({date:D,guns:1,birds:6,score:40})).k<=6*1.25,"k stays near the bag limit");

// 6. Hunt journal entries (weather pulled in, hunter's edits win) count too.
const j=core.logConds({wx:{wind:12,dir:"SSW",sky:"Overcast",trend:"falling"},wxEdit:{sky:"Fog"}});
ok(j.dir==="S"||j.dir==="SW","journal wind direction to 8 points ("+j.dir+")"); ok(j.sky==="fog"&&j.speed==="strong"&&j.front==="before","journal sky (edited), speed and pressure trend");

// 7. Alerts use the spot's number.
const smA=core.spotModel({good:7},[]), al=core.morningAlerts([{id:"a",name:"Blind",tz:"America/Los_Angeles",sm:smA,days:[{date:D,score:75,c:tag("N","sun")}]}],Date.parse("2026-12-11T02:00:00Z"));
ok(al.alerts.length===1&&/limit possible/.test(al.alerts[0].body),"evening alert: "+(al.alerts[0]&&al.alerts[0].body));
console.log(fail?fail+" FAILED":"ALL PASS"); process.exit(fail?1:0);
