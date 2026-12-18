// Free vs paid limits and the sign-up checks.
// Run: node limits/tests/plan-test.js
const C=require("../core.js");
let fail=0; const ok=(c,m)=>{console.log((c?"PASS ":"FAIL ")+m); if(!c)fail++};
const free=C.planOf(false), paid=C.planOf(true);
ok(free.days===2&&paid.days===5,"free sees 2 mornings, paid sees 5");
ok(free.spots===1&&paid.spots===Infinity,"free keeps 1 spot, paid any number");
ok(!free.prefs&&!free.fog&&!free.pool&&paid.prefs&&paid.fog&&paid.pool,"spot settings, satellite fog and member pool are paid");
const sp=[{id:"a"},{id:"b"},{id:"c"}];
ok(C.spotOpen(sp,"a",free)&&!C.spotOpen(sp,"b",free)&&!C.spotOpen(sp,"c",free),"free with 3 old spots opens only the first");
ok(sp.every(s=>C.spotOpen(sp,s.id,paid)),"paid opens every spot");
ok(C.openSpots([],free).length===0,"no spots, nothing open");
for(const [u,good] of [["duck_doug",true],["DuckDoug",true],["ab",false],["a".repeat(21),false],["duck doug",false],["duck-doug",false],["admin",false],["Admin",false],["ok_123",true]])
  ok(!C.usernameProblem(u)===good,`username "${u}" ${good?"accepted":"refused"}`);
for(const [pw,u,good] of [["short1",null,false],["longenough",null,true],["aaaaaaaaaa",null,false],["password123",null,false],["myduckdoug99","duckdoug",false],["greenhead_7","duckdoug",true],["x".repeat(73),null,false]])
  ok(!C.passwordProblem(pw,u)===good,`password "${pw.slice(0,14)}" ${good?"accepted":"refused"}`);
console.log(fail?fail+" FAILED":"All passed"); process.exit(fail?1:0);
