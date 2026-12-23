// Merging this phone's hunt log and settings with the account copy. Run: node limits/tests/sync-test.js
// Made-up hunts only. Never put a real log in here: the repo is public.
const {mergeLog,mergeSpotState}=require("../core.js");
let fails=0; const ok=(c,m)=>{if(!c){fails++;console.log("FAIL",m)}else console.log("ok  ",m)};
const E=(date,birds,notes)=>({date,guns:1,birds,score:60,notes:notes||""});
const dates=m=>m.log.map(e=>e.date).join(",");

// 1. An empty new browser must not wipe the account, and the other way round.
let m=mergeSpotState({log:[],t:{},del:{}},{log:[E("2026-12-01",4),E("2026-12-05",2)],t:{"2026-12-01":100,"2026-12-05":200},del:{}},1e6);
ok(dates(m)==="2026-12-01,2026-12-05","empty phone + account with 2 hunts keeps both");
m=mergeSpotState({log:[E("2026-12-01",4)],t:{},del:{}},undefined,1e6);
ok(dates(m)==="2026-12-01","phone with a hunt + nothing on the account keeps it");
m=mergeSpotState(undefined,undefined,1e6); ok(m.log.length===0&&m.prefs===null&&m.rep===null,"nothing on either side is empty, no crash");

// 2. Hunts logged on two phones both survive.
m=mergeSpotState({log:[E("2026-12-10",3)],t:{"2026-12-10":500}},{log:[E("2026-12-12",6)],t:{"2026-12-12":600}},1e6);
ok(dates(m)==="2026-12-10,2026-12-12","different days from two phones are both kept, in date order");

// 3. Same day edited on both: the later edit wins, whichever side it is on.
m=mergeSpotState({log:[E("2026-12-10",3,"old")],t:{"2026-12-10":500}},{log:[E("2026-12-10",5,"new")],t:{"2026-12-10":900}},1e6);
ok(m.log.length===1&&m.log[0].birds===5&&m.t["2026-12-10"]===900,"later edit on the account wins");
m=mergeSpotState({log:[E("2026-12-10",3,"new")],t:{"2026-12-10":950}},{log:[E("2026-12-10",5,"old")],t:{"2026-12-10":900}},1e6);
ok(m.log[0].birds===3,"later edit on the phone wins");
m=mergeSpotState({log:[E("2026-12-10",3)]},{log:[E("2026-12-10",5)]},1e6);
ok(m.log.length===1&&m.log[0].birds===3,"no times on either side: this phone's copy stays, no duplicate");

// 4. A delete sticks, but only over an older copy.
m=mergeSpotState({log:[],del:{"2026-12-10":800}},{log:[E("2026-12-10",5)],t:{"2026-12-10":500}},1e6);
ok(m.log.length===0&&m.del["2026-12-10"]===800,"hunt deleted on the phone does not come back from the account");
m=mergeSpotState({log:[],del:{"2026-12-10":800}},{log:[E("2026-12-10",5)],t:{"2026-12-10":900}},1e6);
ok(m.log.length===1&&!m.del["2026-12-10"],"hunt logged again after the delete is kept");
m=mergeSpotState({log:[],del:{"2026-12-10":800}},{log:[E("2026-12-10",5)]},1e6);
ok(m.log.length===0,"delete beats an old copy that has no time");
m=mergeLog({log:[],del:{"2025-01-01":1}},{},1+401*864e5); ok(!m.del["2025-01-01"],"delete markers are dropped after about a year");

// 5. Spot settings and the bird report: later change wins; a side that has one beats a side with none when no times.
const P={wind:"N"};
m=mergeSpotState({prefs:null,prefsAt:0},{prefs:P,prefsAt:0},1e6); ok(m.prefs===P,"settings on the account reach a phone that has none");
m=mergeSpotState({prefs:P,prefsAt:0},{prefs:null,prefsAt:0},1e6); ok(m.prefs===P,"settings on the phone are kept when the account has none");
m=mergeSpotState({prefs:null,prefsAt:900},{prefs:P,prefsAt:500},1e6); ok(m.prefs===null&&m.prefsAt===900,"settings reset later on the phone stay reset");
m=mergeSpotState({rep:{lvl:"few",d:"2026-12-01"},repAt:100},{rep:{lvl:"lots",d:"2026-12-20"},repAt:700},1e6); ok(m.rep.lvl==="lots"&&m.repAt===700,"newer bird report wins");

// 6. Merging is steady: doing it twice, or in the other order, gives the same log.
const A={log:[E("2026-12-01",1),E("2026-12-03",2)],t:{"2026-12-01":10,"2026-12-03":40},del:{"2026-12-02":50}}, B={log:[E("2026-12-02",9),E("2026-12-03",7)],t:{"2026-12-02":20,"2026-12-03":30},del:{}};
const ab=mergeSpotState(A,B,1e6), ba=mergeSpotState(B,A,1e6), again=mergeSpotState(ab,B,1e6);
ok(JSON.stringify(ab.log)===JSON.stringify(ba.log)&&JSON.stringify(ab.log)===JSON.stringify(again.log)&&dates(ab)==="2026-12-01,2026-12-03"&&ab.log[1].birds===2,"same result either order and when repeated");

console.log(fails?fails+" FAILED":"ALL PASS"); process.exit(fails?1:0);
