// The hunter's own factor numbers (How tab), on sample weather.
// Run: node limits/tests/numbers-test.js
const core=require("../core.js");
let fail=0; const ok=(c,m)=>{console.log((c?"PASS ":"FAIL ")+m); if(!c)fail++};
function rows(wind){const out=[], start=Date.UTC(2026,10,27);
  for(let d=0;d<21;d++)for(let h=0;h<24;h++){const day=new Date(start+d*864e5).toISOString().slice(0,10), hunt=d===14, am=hunt&&h>=6&&h<=12, st=d===11;
    out.push({t:`${day}T${String(h).padStart(2,"0")}`,temp:hunt?40:46,dew:36,p:d===13?1016:hunt?1020:st?1004:1016,wind:am?wind:st?28:5,gust:am?wind+4:8,dir:am?340:200,vis:16000,
      cloud:am?10:40,code:0,rain:st&&h<12?.12:0,windSrc:"nws",fogCov:0})}
  return out}
const D="2026-12-11", north={}, day=(wind,W,rep)=>core.scoreDay(D,core.buildDays(rows(wind)),north,rep||null,{},null,null,W);
const stock={local:23,push:11,wind:20,sky:11,front:4,moon:5};
ok(JSON.stringify(core.weightsOf(null))===JSON.stringify(stock),"no numbers set = stock numbers");
ok(core.isDefaultWeights(null)&&core.isDefaultWeights({})&&core.isDefaultWeights(stock),"stock numbers read as default");
for(const w of [3,8,14]){const a=day(w), b=day(w,stock), c=day(w,undefined);
  ok(a.score===b.score&&a.score===c.score,`wind ${w}: stock numbers passed in score the same as none (${a.score})`)}
const rep={lvl:"hot",d:D};
const calm=day(3,null,rep), calmWindy=day(3,{wind:40},rep), calmNoWind=day(3,{wind:0},rep);
ok(calmWindy.score<calm.score,`calm morning scores lower when wind carries 40 points (${calm.score} -> ${calmWindy.score})`);
ok(calmNoWind.score>calm.score,`calm morning scores higher when wind carries 0 points (${calm.score} -> ${calmNoWind.score})`);
ok(day(14,{wind:40},rep).score>=day(14,null,rep).score,"windy morning does not drop when wind carries more");
ok(JSON.stringify(core.weightsOf({wind:"abc",sky:-3,moon:99,front:"",local:null}))===JSON.stringify(stock),"junk, negative, too-big and blank entries fall back to stock");
ok(core.weightsOf({wind:"12.6"}).wind===13&&core.weightsOf({wind:"12.6"}).local===23,"a typed number is rounded, the others stay stock");
ok(JSON.stringify(core.weightsOf({local:0,push:0,wind:0,sky:0,front:0,moon:0}))===JSON.stringify(stock),"all zeros falls back to stock");
ok(day(14,{local:0,push:0,wind:0,sky:0,front:0,moon:7}).score!=null,"one factor alone still gives a score");
ok(day(14,{wind:40}).score<=75,"weather-only cap of 75 still holds with custom numbers");

console.log(fail?`${fail} FAILED`:"ALL PASS"); process.exit(fail?1:0);
