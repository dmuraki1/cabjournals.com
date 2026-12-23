"use strict";
// Members: sign in with a username and password (an emailed code only confirms a new account or resets a password), share hunts by zone, see where members are finding birds, keep spots on the account.
// Privacy: a shared report carries only its zone (about 10 miles across), never the pin. Raw reports and saved spots are
// readable only by their owner; other members get zone numbers and photos through server functions. The key below is the
// public "publishable" key; the database's row rules are what keep data private.
const SB="https://szobyjtyvqobfnbnfzpu.supabase.co", SBKEY="sb_publishable_Wv4f1Q0DFJm2GdaAllIDxQ_A7SlURVa", AKEY="cabhunt1_auth";
let AUTH=null, PROF=null, POOLC={}, MAPZ=null, ZLAYER=null;
try{AUTH=JSON.parse(localStorage.getItem(AKEY)||"null")}catch(e){}
let LINKUSER=null; // signed in from an emailed link: read the session from the page address, then look up who it is
if(typeof AUTH_HASH==="string"&&AUTH_HASH){const q=new URLSearchParams(AUTH_HASH);
  if(q.get("access_token")&&q.get("refresh_token")){AUTH={at:q.get("access_token"),rt:q.get("refresh_token"),exp:Date.now()+(+q.get("expires_in")||3600)*1000,uid:null,email:null};LINKUSER=true}}
const saveAuth=a=>{AUTH=a;try{a?localStorage.setItem(AKEY,JSON.stringify(a)):localStorage.removeItem(AKEY)}catch(e){}};
const member=()=>!!(PROF&&PROF.is_subscriber);
const isoDay=(d,n)=>{const x=new Date(d+"T12:00");x.setDate(x.getDate()+n);return x.toLocaleDateString("en-CA")};

async function authCall(path,body){
  const r=await fetch(SB+"/auth/v1/"+path,{method:"POST",headers:{apikey:SBKEY,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({})); if(!r.ok){const e=new Error(j.msg||j.error_description||j.message||("sign-in error "+r.status));e.status=r.status;throw e} return j}
const keep=j=>saveAuth({at:j.access_token,rt:j.refresh_token,exp:Date.now()+(j.expires_in||3600)*1000,uid:j.user&&j.user.id,email:j.user&&j.user.email});
async function token(){
  if(!AUTH)return null;
  if(Date.now()<AUTH.exp-60000)return AUTH.at;
  try{keep(await authCall("token?grant_type=refresh_token",{refresh_token:AUTH.rt}));return AUTH.at}
  catch(e){if(e.status>=400&&e.status<500&&e.status!==429&&e.status!==408){saveAuth(null);PROF=null}return null}} // only a real refusal signs out: weak signal at the blind must not lock the hunt log
async function api(path,opt){opt=opt||{};const t=await token(); if(!t)throw new Error("signed out");
  const r=await fetch(SB+path,{method:opt.method||"GET",headers:Object.assign({apikey:SBKEY,Authorization:"Bearer "+t},opt.body&&!(opt.body instanceof Blob)?{"Content-Type":"application/json"}:{},opt.headers||{}),
    body:opt.body instanceof Blob?opt.body:opt.body!=null?JSON.stringify(opt.body):undefined});
  const txt=await r.text(); let j=null; try{j=txt?JSON.parse(txt):null}catch(e){}
  if(!r.ok)throw new Error((j&&(j.message||j.error))||("server error "+r.status)); return j}
const rpc=(fn,args)=>api("/rest/v1/rpc/"+fn,{method:"POST",body:args});

async function loadProfile(){if(!AUTH){PROF=null;return}
  try{let j;try{j=await api("/rest/v1/profiles?select=display_name,username,is_subscriber&id=eq."+AUTH.uid)}catch(e){if(!AUTH)throw e;j=await api("/rest/v1/profiles?select=display_name,is_subscriber&id=eq."+AUTH.uid)} // no username column until accounts.sql is run
    PROF=j&&j[0]||{is_subscriber:false}}catch(e){if(!AUTH)PROF=null}}

// ---------- account screen ----------
function renderAccount(){
  const out=!AUTH; $("acOut").hidden=!out; $("acIn").hidden=out; spotNote();
  if(out)return;
  $("acWho").textContent=`Signed in as ${PROF&&PROF.username||AUTH.email||"member"}${PROF&&PROF.username&&AUTH.email?" ("+AUTH.email+")":""}.`;
  if(PROF&&document.activeElement!==$("acUser"))$("acUser").value=PROF.username||"";
  $("acStatus").textContent=!PROF?"Checking your membership...":member()?"Member: you can share hunts and see member reports.":"Not a member yet. The member beta is invite only: ask CAB Limits to turn on your account.";
  if(PROF&&document.activeElement!==$("acName"))$("acName").value=PROF.display_name||"";
  $("acPhone").checked=!!S.phoneOnly;
  $("memP").hidden=!member(); $("feedP").hidden=!member();
  renderShare(); renderMyHunts();
}
async function renderMyHunts(){const ul=$("acHunts"); if(!ul||!AUTH)return;
  let rows=[]; try{rows=await api("/rest/v1/reports?select=id,hunt_date,guns,birds,anonymous,photo_path&order=hunt_date.desc&limit=50")||[]}catch(e){}
  ul.textContent=""; if(!rows.length){ul.appendChild(el("li","small muted","None yet."));return}
  for(const r of rows){const li=el("li"), del=el("button","btn danger","Delete"); del.type="button";
    li.append(el("span","nm",`${MD(r.hunt_date)}: ${r.birds} duck${r.birds===1?"":"s"}, ${r.guns} gun${r.guns>1?"s":""}${r.anonymous?", anonymous":""}${r.photo_path?", photo":""}`),del);
    del.onclick=async()=>{if(del.dataset.sure!=="1"){del.dataset.sure="1";del.textContent="Tap again";return}
      try{if(r.photo_path)await api("/storage/v1/object/hunt-photos",{method:"DELETE",body:{prefixes:[r.photo_path]}});
        await api("/rest/v1/reports?id=eq."+r.id,{method:"DELETE"});POOLC={};renderMyHunts()}catch(e){del.textContent="Failed, retry";del.dataset.sure=""}};
    ul.appendChild(li)}}
$("acDel").onclick=async()=>{const b=$("acDel"), m=$("acMsg");
  if(b.dataset.sure!=="1"){b.dataset.sure="1";b.textContent="Tap again to delete everything";m.textContent="This deletes your account, saved spots on the account, shared hunts and photos. Spots and the log on this phone stay.";return}
  m.textContent="Deleting...";
  try{const files=await api("/storage/v1/object/list/hunt-photos",{method:"POST",body:{prefix:AUTH.uid+"/",limit:1000}});
    if(files&&files.length)await api("/storage/v1/object/hunt-photos",{method:"DELETE",body:{prefixes:files.map(f=>AUTH.uid+"/"+f.name)}});
    await rpc("delete_my_account",{}); saveAuth(null);PROF=null;POOLC={};for(const s of S.spots)delete s.cid;persist();
    b.dataset.sure="";b.textContent="Delete my account";renderAccount();m.textContent="Your account and everything in it is deleted.";if(spot())run()}
  catch(e){m.textContent="Could not delete yet: "+e.message+". Try again with signal.";b.dataset.sure="";b.textContent="Delete my account"}};
// ---------- sign up, sign in, set or reset a password ----------
// Username and password every time. An emailed code is used only once to confirm a new account's email, and to set
// or reset a password. If the database has not had limits/backend/accounts.sql run yet, sign-in by email still works.
const auMsg=t=>{$("acMsg").textContent=t||""};
function auTab(up){$("auUp").hidden=!up;$("auIn").hidden=up;$("auUpTab").setAttribute("aria-selected",up);$("auInTab").setAttribute("aria-selected",!up);auMsg("")}
$("auUpTab").onclick=()=>auTab(true); $("auInTab").onclick=()=>auTab(false);
$("suShow").onchange=()=>{$("suPass").type=$("suShow").checked?"text":"password"};
const emailOk=e=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const friendly=m=>/invalid login|invalid_grant/i.test(m)?"Wrong username, email or password. If you signed in with an emailed code before, tap No password yet to set one.":/not confirmed/i.test(m)?"Finish sign-up with the code we emailed first.":/rate|too many|security purposes/i.test(m)?"Too many tries. Wait a few minutes and try again.":/weak|pwned|leaked/i.test(m)?"Pick a stronger password.":m;
const anonRpc=async(fn,args)=>{const r=await fetch(SB+"/rest/v1/rpc/"+fn,{method:"POST",headers:{apikey:SBKEY,"Content-Type":"application/json"},body:JSON.stringify(args)});
  const j=await r.json().catch(()=>null); if(!r.ok){const e=new Error((j&&j.message)||("server error "+r.status));e.missing=r.status===404||!!(j&&/PGRST202/.test(j.code||""));throw e} return j};
async function setPassword(tok,pw){const r=await fetch(SB+"/auth/v1/user",{method:"PUT",headers:{apikey:SBKEY,Authorization:"Bearer "+tok,"Content-Type":"application/json"},body:JSON.stringify({password:pw})});
  const j=await r.json().catch(()=>({})); if(!r.ok)throw new Error(j.msg||j.message||("error "+r.status))}
async function signedIn(j,note){keep(j); for(const id of ["suPass","siPass","rsPass","suCode","rsCode"])$(id).value=""; $("rsBox").hidden=true;$("rsCodeRow").hidden=true;$("suCodeRow").hidden=true;auTab(false);
  const m=$("acMsg"), nLog=()=>Object.values(S.log||{}).reduce((n,l)=>n+(l?l.length:0),0), had=S.spots.length, hadL=nLog(); m.textContent="Signing in...";
  await loadProfile();
  if(PROF&&!PROF.username&&j.user&&j.user.user_metadata&&j.user.user_metadata.username){ // the name picked at sign-up, if the account does not carry it yet
    try{const u=normUser(j.user.user_metadata.username);await api("/rest/v1/profiles?id=eq."+AUTH.uid,{method:"PATCH",body:{username:u}});PROF.username=u}catch(e){}}
  const ok=await syncSpots();renderAccount();POOLC={};if(member()){memRun();if(spot())run()}
  const got=S.spots.length-had, gotL=nLog()-hadL, hunts=gotL>0?`${gotL} logged hunt${gotL===1?"":"s"}`:"", too=STATE_AT?" Your hunt log and settings are kept there too.":"";
  m.textContent=(note||"")+(!ok?"Signed in, but your spots could not be checked just now. They will be checked the next time the app opens with signal."
    :got>0?`Signed in. ${got} saved spot${got===1?"":"s"}${hunts?" and "+hunts:""} came back from your account. Tap the spot name at the top to switch.${hunts?"":too}`
    :hunts?`Signed in. ${hunts} came back from your account.`
    :S.spots.length?"Signed in. Your spots"+(STATE_AT?", hunt log and settings":"")+" are saved to your account.":"Signed in. No spots on this account yet: pick one on the Spot tab and it is saved to your account.")}
async function verifyCode(email,code){ // the sign-up code checks as "email" on current Supabase and "signup" on older settings
  try{return await authCall("verify",{type:"email",email,token:code})}catch(e){return await authCall("verify",{type:"signup",email,token:code})}}
$("auUp").onsubmit=async ev=>{ev.preventDefault();
  const u=normUser($("suUser").value), email=$("suEmail").value.trim(), pw=$("suPass").value;
  const bad=usernameProblem(u)||(!emailOk(email)&&"Enter your email address.")||passwordProblem(pw,u); if(bad){auMsg(bad);return}
  auMsg("Creating your account...");
  try{let taken=false; try{taken=await anonRpc("username_taken",{u})}catch(e){if(!e.missing)throw e}
    if(taken){auMsg("That username is taken. Pick another.");return}
    const j=await authCall("signup",{email,password:pw,data:{username:u}});
    if(j.access_token){await signedIn(j);return}
    const usr=j.user||j; if(usr&&Array.isArray(usr.identities)&&!usr.identities.length){auMsg("That email already has an account. Sign in, or tap No password yet on the Sign in tab to set one.");return}
    $("suCodeRow").hidden=false; $("suCode").focus(); auMsg(`Code sent to ${email}. It can take a minute.`)}
  catch(e){auMsg("Could not create the account: "+friendly(e.message))}};
$("suVerify").onclick=async()=>{const email=$("suEmail").value.trim(), code=$("suCode").value.replace(/\D/g,"");
  if(code.length<6){auMsg("Enter the code from the email.");return}
  auMsg("Checking the code...");
  try{await signedIn(await verifyCode(email,code))}catch(e){auMsg("That code did not work: "+friendly(e.message))}};
$("auIn").onsubmit=async ev=>{ev.preventDefault();
  const who=$("siUser").value.trim(), pw=$("siPass").value; if(!who||!pw){auMsg("Enter your username or email, and your password.");return}
  auMsg("Signing in...");
  try{let email=who;
    if(!who.includes("@")){
      try{email=await anonRpc("login_email",{u:normUser(who),pw})}catch(e){if(e.missing){auMsg("Signing in by username is not switched on yet. Use your email with your password for now.");return}throw e}
      if(!email){auMsg("Wrong username or password. Five misses locks the name for 15 minutes. If you signed in with an emailed code before, tap No password yet to set one.");return}}
    await signedIn(await authCall("token?grant_type=password",{email,password:pw}))}
  catch(e){const m=friendly(e.message);auMsg(m);
    if(/code we emailed/.test(m)&&who.includes("@")){auTab(true);$("suEmail").value=who;$("suCodeRow").hidden=false;
      try{await authCall("resend",{type:"signup",email:who});auMsg("Finish sign-up: we just emailed you a new code.")}catch(x){auMsg(m)}}}};
$("rsOpen").onclick=()=>{$("rsBox").hidden=false;const w=$("siUser").value.trim();if(w.includes("@"))$("rsEmail").value=w;$("rsEmail").focus()};
$("rsSend").onclick=async()=>{const email=$("rsEmail").value.trim(); if(!emailOk(email)){auMsg("Enter the email on your account.");return}
  auMsg("Sending...");
  try{await authCall("otp",{email,create_user:false})}catch(e){if(/rate|too many|security purposes/i.test(e.message)){auMsg(friendly(e.message));return}}
  $("rsCodeRow").hidden=false; $("rsCode").focus(); auMsg(`If ${email} has an account, a code is on its way. Check spam too.`)};
$("rsGo").onclick=async()=>{const email=$("rsEmail").value.trim(), code=$("rsCode").value.replace(/\D/g,""), pw=$("rsPass").value;
  if(code.length<6){auMsg("Enter the code from the email.");return}
  const bad=passwordProblem(pw); if(bad){auMsg(bad);return}
  auMsg("Checking the code...");
  let j; try{j=await authCall("verify",{type:"email",email,token:code})}catch(e){auMsg("That code did not work: "+friendly(e.message));return}
  let note="Password set. "; try{await setPassword(j.access_token,pw)}catch(e){note="The new password did not save ("+friendly(e.message)+"). Set it below under New password. "}
  await signedIn(j,note)};
$("acSaveUser").onclick=async()=>{const m=$("acUserMsg"), u=normUser($("acUser").value), bad=usernameProblem(u); if(bad){m.textContent=bad;return}
  try{await api("/rest/v1/profiles?id=eq."+AUTH.uid,{method:"PATCH",body:{username:u}});PROF.username=u;m.textContent="Saved. Sign in with "+u+" or your email.";renderAccount()}
  catch(e){m.textContent=/duplicate|unique/.test(e.message)?"That username is taken. Pick another.":/username|column|schema/i.test(e.message)?"Usernames are not switched on yet. Sign in with your email for now.":"Could not save: "+e.message}};
$("acSavePw").onclick=async()=>{const m=$("acPwMsg"), pw=$("acPw").value, bad=passwordProblem(pw,PROF&&PROF.username); if(bad){m.textContent=bad;return}
  try{const t=await token(); if(!t)throw new Error("signed out"); await setPassword(t,pw); $("acPw").value=""; m.textContent="Password set. Use it the next time you sign in."}
  catch(e){m.textContent="Could not set it: "+friendly(e.message)}};
$("acOutBtn").onclick=async()=>{try{const t=await token();if(t)await fetch(SB+"/auth/v1/logout",{method:"POST",headers:{apikey:SBKEY,Authorization:"Bearer "+t}})}catch(e){}
  saveAuth(null);PROF=null;POOLC={};STATE_AT=0;STATE_ERR=false;for(const s of S.spots)delete s.cid;persist();renderAccount();if(spot())run()};
$("acSaveName").onclick=async()=>{const m=$("acNameMsg"), name=$("acName").value.trim().slice(0,40);
  try{await api("/rest/v1/profiles?id=eq."+AUTH.uid,{method:"PATCH",body:{display_name:name||null}});PROF.display_name=name;m.textContent="Saved."}
  catch(e){m.textContent="Could not save: "+e.message}};
$("acPhone").onchange=async()=>{const m=$("acPhoneMsg"); S.phoneOnly=$("acPhone").checked; persist();
  if(S.phoneOnly){m.textContent="Removing your spots and hunt log from your account...";
    try{await api("/rest/v1/saved_spots?user_id=eq."+AUTH.uid,{method:"DELETE"});try{await api("/rest/v1/app_state?user_id=eq."+AUTH.uid,{method:"DELETE"})}catch(e){}STATE_AT=0;for(const s of S.spots)delete s.cid;persist();m.textContent="Done. Your spots and hunt log now live only on this phone.";spotNote()}
    catch(e){m.textContent="Could not remove them yet: "+e.message+". Try again with signal."}}
  else{m.textContent="Copying your spots and hunt log to your account...";await syncSpots();m.textContent="Done. Your spots and hunt log will follow you to any phone you sign in on."}};

// ---------- hunt log, bird reports, spot settings and How numbers on the account ----------
// Everything is merged with the account copy (core.js mergeSpotState), then the merged result is written back.
// The account keys each spot by its saved_spots id, so the same spot lines up across phones.
const stamps=()=>{const t=S.stamp=S.stamp||{};for(const k of ["e","del","prefs","rep"])t[k]=t[k]||{};return t};
let SNAP=snapOf0(), STATE_OFF=false, STATE_AT=0, STATE_ERR=false, PUSH_T=null, APPLYING=false;
function snapOf0(){try{return snapOf()}catch(e){return null}}
function snapOf(){const o={w:JSON.stringify(S.weights||null),s:{}};
  for(const sp of S.spots){const l={};for(const e of S.log[sp.id]||[])if(e&&e.date)l[e.date]=JSON.stringify(e);
    o.s[sp.id]={l,p:JSON.stringify(S.prefs[sp.id]||null),r:JSON.stringify(S.reports[sp.id]||null)}}
  return o}
// Called from persist(): compares with the last look and time-stamps whatever the hunter just changed.
function stampChanges(){const now=Date.now(), cur=snapOf(), t=stamps(); let ch=false;
  if(SNAP&&!APPLYING){
    if(cur.w!==SNAP.w){t.weights=now;ch=true}
    for(const id in cur.s){const c=cur.s[id], o=SNAP.s[id]||{l:{},p:"null",r:"null"};
      for(const dt in c.l)if(c.l[dt]!==o.l[dt]){(t.e[id]=t.e[id]||{})[dt]=now;if(t.del[id])delete t.del[id][dt];ch=true}
      for(const dt in o.l)if(!(dt in c.l)){(t.del[id]=t.del[id]||{})[dt]=now;if(t.e[id])delete t.e[id][dt];ch=true}
      if(c.p!==o.p){t.prefs[id]=now;ch=true}
      if(c.r!==o.r){t.rep[id]=now;ch=true}}}
  for(const k of ["e","del","prefs","rep"])for(const id in t[k])if(!cur.s[id])delete t[k][id]; // spots that were removed
  SNAP=cur; if(ch){clearTimeout(PUSH_T);PUSH_T=setTimeout(syncState,3000)}}
const stable=v=>JSON.stringify(v,(k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.keys(x).sort().reduce((o,i)=>(o[i]=x[i],o),{}):x); // the server hands keys back in its own order
const partOf=sp=>{const t=stamps();return {log:S.log[sp.id]||[],t:t.e[sp.id]||{},del:t.del[sp.id]||{},prefs:S.prefs[sp.id]||null,prefsAt:t.prefs[sp.id]||0,rep:S.reports[sp.id]||null,repAt:t.rep[sp.id]||0}};
function applyPart(sp,m){const t=stamps(), id=sp.id, set=(o,v)=>{if(v&&(Array.isArray(v)?v.length:Object.keys(v).length))o[id]=v;else delete o[id]};
  set(S.log,m.log);set(t.e,m.t);set(t.del,m.del);set(S.prefs,m.prefs);set(S.reports,m.rep);
  if(m.prefsAt)t.prefs[id]=m.prefsAt; if(m.repAt)t.rep[id]=m.repAt}
async function syncState(){
  if(!AUTH||S.phoneOnly||STATE_OFF)return false;
  try{
    const rows=await api("/rest/v1/app_state?select=data"), cloud=(rows&&rows[0]&&rows[0].data)||{}, cs=cloud.spots||{}, before=JSON.stringify(snapOf()), t=stamps();
    const out={v:1,spots:{}}, now=Date.now(), gone=S.gone||[];
    for(const c in cs)if(!gone.includes(c))out.spots[c]=cs[c]; // a spot this phone has not picked up yet keeps its log
    for(const sp of S.spots){if(!sp.cid)continue; const m=mergeSpotState(partOf(sp),cs[sp.cid],now); out.spots[sp.cid]=m; APPLYING=true; applyPart(sp,m)}
    const lw=t.weights||0, cw=cloud.weightsAt||0;
    if(cw>lw||(cw===lw&&!S.weights&&cloud.weights)){S.weights=cloud.weights||null;t.weights=cw}
    out.weights=S.weights||null; out.weightsAt=t.weights||0;
    APPLYING=true; persist(); APPLYING=false;
    if(stable(out)!==stable({v:cloud.v,spots:cs,weights:cloud.weights||null,weightsAt:cloud.weightsAt||0}))
      await api("/rest/v1/app_state?on_conflict=user_id",{method:"POST",body:{user_id:AUTH.uid,data:out,updated_at:new Date().toISOString()},headers:{Prefer:"resolution=merge-duplicates,return=minimal"}});
    if(gone.length){delete S.gone;persist()}
    STATE_AT=Date.now(); STATE_ERR=false;
    if(JSON.stringify(snapOf())!==before){ // the account had something this phone did not: show it
      render(); if(typeof renderLog==="function")renderLog(); if(typeof renderWeights==="function")renderWeights(); if(spot()){RES=null;run()}}
    return true;
  }catch(e){APPLYING=false; if(/app_state|schema cache/i.test(e.message||""))STATE_OFF=true; else STATE_ERR=true; return false}
  finally{spotNote()}}
window.addEventListener("online",()=>{if(STATE_ERR)syncState()});

// ---------- saved spots on the account ----------
// Says plainly where the saved spots live. A phone's browser storage is not safe keeping: iPhones clear it for sites left
// unopened, and every browser, home-screen copy and in-app link has its own. The account is what brings spots back.
function spotNote(){logGate(); const n=$("spotNote"), k=$("spotKeep"), b=$("backBox"), ln=$("logNote"); if(b)b.hidden=!!AUTH; if(!n)return;
  const tot=S.spots.length, up=S.spots.filter(s=>s.cid).length, who=AUTH&&AUTH.email?" ("+AUTH.email+")":"";
  if(!AUTH){n.textContent="These spots are only in this browser. If it clears its storage, or you open the app somewhere else, they are gone. Sign in to keep them on your account. Nobody else sees where you hunt.";k.hidden=false;return}
  k.hidden=true;
  n.textContent=S.phoneOnly?"On this device only, by your choice (Birds tab, Your account). They will not come back on another device or browser."
    :up>=tot?`Saved to your account${who}. Sign in on any device and they come back. Private to you.`
    :`${up} of ${tot} saved to your account so far. The rest are sent the next time the app opens with signal.`;
  if(ln)ln.textContent=S.phoneOnly?"Your hunt log is on this device only, by your choice (Birds tab, Your account)."
    :STATE_OFF?"Your hunt log is on this device. Saving it to your account is not switched on yet."
    :STATE_AT?`Your hunt log, bird reports and settings are saved to your account${who}. Private to you.`
    :STATE_ERR?"Your hunt log is on this device. It could not reach your account just now and will try again with signal."
    :"Checking your account for your hunt log..."}
// The Log tab needs an account. Signed out, it shows the sign-in form itself (the one form, moved over from the Birds tab)
// so signing in lands the hunter right on the log. Hunts logged here before this rule are kept and join the account at sign-in.
let VIEW="forecast";
function logGate(v){if(v)VIEW=v; const out=!AUTH, here=VIEW==="log";
  $("lgGateP").hidden=!out; $("lgListP").hidden=out; $("lgFormP").hidden=out;
  const form=$("acOut"), msg=$("acMsg"), priv=$("acPriv"), home=priv.parentNode;
  if(here&&out){if(form.parentNode!==$("lgAuth"))$("lgAuth").append(form,msg)}
  else{if(form.parentNode===$("lgAuth"))home.insertBefore(form,$("acIn"));
    if(here){if(msg.parentNode===$("lgAuth"))$("lgMsgSlot").appendChild(msg)}else if(msg.parentNode!==home)home.insertBefore(msg,priv)}
  const n=Object.values(S.log||{}).reduce((a,l)=>a+(l?l.length:0),0), hv=$("lgGateHave"); hv.hidden=!n;
  hv.textContent=n?`${n} hunt${n===1?" is":"s are"} already logged in this browser. Sign in and ${n===1?"it shows":"they show"} up here again.`:""}
function toSignIn(why){show("birds");$("acMsg").textContent=why;auTab(false);$("acMsg").textContent=why;const e=$("siUser");if(e){e.scrollIntoView({block:"center"});e.focus()}}
$("backBtn").onclick=()=>toSignIn("Sign in and your spots come back. If you used an emailed code before, tap No password yet to set a password once.");
$("spotKeep").onclick=()=>toSignIn("Sign in and your spots are copied to your account.");
async function syncSpots(){
  if(!AUTH||S.phoneOnly)return;
  try{
    const rows=await api("/rest/v1/saved_spots?select=id,name,lat,lon&order=id");
    for(const r of rows){let sp=S.spots.find(s=>s.cid===r.id)||S.spots.find(s=>!s.cid&&Math.abs(s.lat-r.lat)<1e-4&&Math.abs(s.lon-r.lon)<1e-4);
      if(sp){sp.cid=r.id;sp.name=r.name;sp.lat=r.lat;sp.lon=r.lon}else S.spots.push({id:"s"+r.id.toString(36)+Date.now().toString(36),cid:r.id,name:r.name,lat:r.lat,lon:r.lon})}
    for(const s of S.spots)if(!s.cid||!rows.some(r=>r.id===s.cid)){delete s.cid;await cloudSpotSaved(s,true)}
    if(!S.active&&S.spots[0])S.active=S.spots[0].id;
    persist(); render(); if(typeof renderSpots==="function")renderSpots();
    if(spot()&&!RES)run();
    await syncState(); // spots first, so the log lines up with them
    return true;
  }catch(e){return false}finally{spotNote()}}
async function cloudSpotSaved(sp,quiet){if(!AUTH||S.phoneOnly)return;
  const body={name:sp.name.slice(0,60),lat:sp.lat,lon:sp.lon};
  try{if(sp.cid)await api("/rest/v1/saved_spots?id=eq."+sp.cid,{method:"PATCH",body});
    else{const j=await api("/rest/v1/saved_spots",{method:"POST",body,headers:{Prefer:"return=representation"}});sp.cid=j&&j[0]&&j[0].id}
    if(!quiet){persist();spotNote();syncState()}}catch(e){}}
async function cloudSpotRemoved(sp){if(!AUTH||S.phoneOnly||!sp.cid)return;(S.gone=S.gone||[]).push(String(sp.cid));persist();clearTimeout(PUSH_T);PUSH_T=setTimeout(syncState,3000);try{await api("/rest/v1/saved_spots?id=eq."+sp.cid,{method:"DELETE"})}catch(e){}}

// ---------- member reports in the forecast ----------
async function memberPool(sp,today){
  if(!AUTH||!member()||!sp)return null;
  const z=zoneOf(sp.lat,sp.lon), key=z+today;
  if(POOLC[key]&&Date.now()-POOLC[key].at<10*60000)return POOLC[key].rows;
  const rows=poolRows(await rpc("zone_reports",{zones:zoneRing(z,1).map(r=>r.zone),since:isoDay(today,-7)}),z);
  POOLC[key]={at:Date.now(),rows};return rows}

// ---------- share a hunt from the log ----------
function renderShare(){const box=$("lgShareBox"); if(!box)return; box.hidden=!member()||(typeof LGED!=="undefined"&&!!LGED);
  $("lgShareNote").textContent=spot()?"Members see only the zone (about 10 miles across), never your pin.":"Pick a spot first."}
async function photoBlob(file){ // re-draw the picture: drops GPS and every other hidden tag, and shrinks it for the upload
  let img; try{img=await createImageBitmap(file,{imageOrientation:"from-image"})}catch(e){img=await createImageBitmap(file)}
  const sc=Math.min(1,1600/Math.max(img.width,img.height)), c=document.createElement("canvas");
  c.width=Math.round(img.width*sc); c.height=Math.round(img.height*sc); c.getContext("2d").drawImage(img,0,0,c.width,c.height);
  return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error("photo")),"image/jpeg",.8))}
async function shareHunt(sp,date,guns,birds){
  if(!$("lgShare").checked)return "";
  if(guns>8)return " Not shared: member reports take 1 to 8 guns.";
  if(birds>guns*7)return " Not shared: that is over the daily limit for "+guns+" gun"+(guns>1?"s":"")+".";
  let path=null; const f=$("lgPhoto").files&&$("lgPhoto").files[0];
  try{
    if(f){const b=await photoBlob(f); path=AUTH.uid+"/"+Date.now().toString(36)+".jpg";
      await api("/storage/v1/object/hunt-photos/"+path,{method:"POST",body:b,headers:{"Content-Type":"image/jpeg"}})}
    await api("/rest/v1/reports",{method:"POST",body:{hunt_date:date,zone:zoneOf(sp.lat,sp.lon),guns,birds,anonymous:$("lgAnon").checked,photo_path:path}});
    $("lgPhoto").value=""; POOLC={}; return " Shared with members"+($("lgAnon").checked?" anonymously.":".");
  }catch(e){return /duplicate/.test(e.message)?" You already shared a hunt in this zone for that day.":/Hunt date/.test(e.message)?" Not shared: member reports must be for today or up to 3 days back.":" Not shared: "+e.message}}

// ---------- birds near you: zone map and photos ----------
const BAND={dead:["#7a1f1f","Dead"],veryslow:["#b5462b","Very slow"],slow:["#d98c2b","Slow"],average:["#d9c22b","Average"],good:["#7cb342","Good"],hot:["#1b8a3a","Hot"]};
async function memRun(){
  if(!member())return; const sp=spot(), m=$("memMsg");
  if(!sp){m.textContent="Pick a spot to see member reports around it.";return}
  const z=zoneOf(sp.lat,sp.lon), ring=zoneRing(z,2), today=todayIn(RES&&RES.tz); m.textContent="Loading member reports...";
  let zs=[]; try{zs=await rpc("zone_map",{since:isoDay(today,-6)})}catch(e){m.textContent="Could not load member reports: "+e.message;return}
  const near={}; for(const r of ring)near[r.zone]=r.ring;
  const mine=zs.filter(r=>near[r.zone]!=null).sort((a,b)=>near[a.zone]-near[b.zone]);
  m.textContent=mine.length?`${mine.reduce((s,r)=>s+r.reports,0)} member reports in the last 6 days within about 25 miles. Color is the median birds per gun.`:"No member reports within about 25 miles in the last 6 days.";
  drawZones(sp,zs,z); listZones(mine,near); loadFeed(ring.map(r=>r.zone),today)}
function drawZones(sp,zs,z){
  if(!window.L)return;
  if(!MAPZ){MAPZ=L.map("zoneMap",{zoomControl:true,attributionControl:true});
    L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",{maxNativeZoom:16,maxZoom:16,attribution:"Imagery: USGS The National Map"}).addTo(MAPZ)}
  if(ZLAYER)ZLAYER.remove(); ZLAYER=L.layerGroup().addTo(MAPZ);
  for(const r of zs){const b=zoneBox(r.zone);if(!b)continue;const lv=bpgLevel(+r.median_bpg);
    L.rectangle(b,{color:BAND[lv][0],weight:1,fillOpacity:.45}).bindTooltip(`${BAND[lv][1]}: ${(+r.median_bpg).toFixed(1)} birds a gun, ${r.reports} report${r.reports>1?"s":""}, last ${MD(String(r.last_date))}`).addTo(ZLAYER)}
  L.rectangle(zoneBox(z),{color:"#fff",weight:2,fill:false,dashArray:"4 4"}).addTo(ZLAYER);
  L.circleMarker([sp.lat,sp.lon],{radius:5,color:"#fff",fillColor:"#e53935",fillOpacity:1,weight:2}).addTo(ZLAYER);
  MAPZ.setView([sp.lat,sp.lon],9); setTimeout(()=>MAPZ.invalidateSize(),50)}
function listZones(mine,near){const ul=$("memList"); ul.textContent="";
  for(const r of mine){const lv=bpgLevel(+r.median_bpg), li=el("li");
    const sw=el("i","sw"); sw.style.background=BAND[lv][0];
    li.append(sw,el("span",null,`${near[r.zone]===0?"Your zone":near[r.zone]===1?"Next door":"Two zones out"}: ${BAND[lv][1].toLowerCase()}, ${(+r.median_bpg).toFixed(1)} birds a gun (${r.reports} report${r.reports>1?"s":""}, last ${MD(String(r.last_date))})`));ul.appendChild(li)}}
async function loadFeed(zones,today){const box=$("feed"); box.textContent="";
  let rows=[]; try{rows=await rpc("photo_feed",{zones,since:isoDay(today,-14)})}catch(e){box.appendChild(el("p","small muted","Photos did not load."));return}
  if(!rows.length){box.appendChild(el("p","small muted","No member photos within about 25 miles in the last two weeks."));return}
  for(const r of rows){const card=el("figure","shot"), img=el("img"); img.alt=`${r.birds} ducks, ${r.guns} gun${r.guns>1?"s":""}`; img.loading="lazy";
    card.append(img,el("figcaption",null,`${r.poster}: ${r.birds} duck${r.birds===1?"":"s"}, ${r.guns} gun${r.guns>1?"s":""}, ${MD(String(r.hunt_date))}`)); box.appendChild(card);
    api("/storage/v1/object/sign/hunt-photos/"+r.photo_path,{method:"POST",body:{expiresIn:3600}}).then(j=>{if(j&&j.signedURL)img.src=SB+"/storage/v1"+j.signedURL}).catch(()=>{})}}

// ---------- boot ----------
logGate();
(async()=>{
  if(LINKUSER){try{const r=await fetch(SB+"/auth/v1/user",{headers:{apikey:SBKEY,Authorization:"Bearer "+AUTH.at}}),u=await r.json();
      if(!r.ok||!u.id)throw new Error("link");saveAuth(Object.assign(AUTH,{uid:u.id,email:u.email}));show("birds")}
    catch(e){AUTH=null;saveAuth(null);$("acMsg").textContent="That sign-in link did not work or has expired. Sign in with your password."}}
  if(!AUTH){renderAccount();return}
  await loadProfile(); renderAccount(); await syncSpots();
  if(member()&&spot()){POOLC={};run()}})();
