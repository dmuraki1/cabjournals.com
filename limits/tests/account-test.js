// Sign-up checks: usernames and passwords.
// Run: node limits/tests/account-test.js
const C=require("../core.js");
let fail=0; const ok=(c,m)=>{console.log((c?"PASS ":"FAIL ")+m); if(!c)fail++};
for(const [u,good] of [["duck_doug",true],["DuckDoug",true],["ab",false],["a".repeat(21),false],["duck doug",false],["duck-doug",false],["admin",false],["Admin",false],["ok_123",true]])
  ok(!C.usernameProblem(u)===good,`username "${u}" ${good?"accepted":"refused"}`);
for(const [pw,u,good] of [["short1",null,false],["longenough",null,true],["aaaaaaaaaa",null,false],["password123",null,false],["myduckdoug99","duckdoug",false],["greenhead_7","duckdoug",true],["x".repeat(73),null,false]])
  ok(!C.passwordProblem(pw,u)===good,`password "${pw.slice(0,14)}" ${good?"accepted":"refused"}`);
ok(C.normUser("  Duck_Doug ")==="duck_doug","usernames are trimmed and lowercased");
console.log(fail?fail+" FAILED":"All passed"); process.exit(fail?1:0);
