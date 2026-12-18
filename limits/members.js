"use strict";
// Accounts: everyone signs up with a username, email and password before the forecast. Free accounts get one spot and
// two mornings; members (is_subscriber) get everything. Members also: share hunts by zone, see where members are finding birds, keep spots on the account.
// Privacy: a shared report carries only its zone (about 10 miles across), never the pin. Raw reports and saved spots are
// readable only by their owner; other members get zone numbers and photos through server functions. The key below is the
// public "publishable" key; the database's row rules are what keep data private.
const SB="https://szobyjtyvqobfnbnfzpu.supabase.co", SBKEY="sb_publishable_Wv4f1Q0DFJm2GdaAllIDxQ_A7SlURVa", AKEY="cabhunt1_auth", PKEY="cabhunt1_prof";
let AUTH=null, PROF=null, POOLC={}, MAPZ=null, ZLAYER=null;
try{AUTH=JSON.parse(localStorage.getItem(AKEY)||"null");if(AUTH)PROF=JSON.parse(localStorage.getItem(PKEY)||"null")}catch(e){}
const saveProf=p=>{PROF=p;try{p?localStorage.setItem(PKEY,JSON.stringify(p)):localStorage.removeItem(PKEY)}catch(e){}};
let LINKUSER=null; // signed in from an emailed link: read the session from the page address, then look up who it is
if(typeof AUTH_HASH==="string"&&AUTH_HASH){const q=new URLSearchParams(AUTH_HASH);
  if(q.get("access_token")&&q.get("refresh_token")){AUTH={at:q.get("access_token"),rt:q.get("refresh_token"),exp:Date.now()+(+q.get("expires_in")||3600)*1000,uid:null,email:null};LINKUSER=true}}
const saveAuth=a=>{AUTH=a;try{a?localStorage.setItem(AKEY,JSON.stringify(a)):localStorage.removeItem(AKEY)}catch(e){};if(!a)saveProf(null)};
const member=()=>!!(PROF&&PROF.is_subscriber);
const isoDay=(d,n)=>{const x=new Date(d+"T12:00");x.setDate(x.getDate()+n);return x.toLocaleDateString("en-CA")};

async function authCall(path,body){
  const r=await fetch(SB+"/auth/v1/"+path,{method:"POST",headers:{apikey:SBKEY,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({})); if(!r.ok)throw new Error(j.msg||j.error_description||j.message||("sign-in error "+r.status)); return j}
const keep=j=>saveAuth({at:j.access_token,rt:j.refresh_token,exp:Date.now()+(j.expires_in||3600)*1000,uid:j.user&&j.user.id,email:j.user&&j.user.email});
async function token(){
  if(!AUTH)return null;
  if(Date.now()<AUTH.exp-60000)return AUTH.at;
  try{keep(await authCall("token?grant_type=refresh_token",{refresh_token:AUTH.rt}));return AUTH.at}
  catch(e){if(navigator.onLine!==false&&/refresh|token|session|grant/i.test(e.message)){saveAuth(null);show("auth")}return null}}
async function api(path,opt){opt=opt||{};const t=await token(); if(!t)throw new Error("signed out");
  const r=await fetch(SB+path,{method:opt.method||"GET",headers:Object.assign({apikey:SBKEY,Authorization:"Bearer "+t},opt.body&&!(opt.body instanceof Blob)?{"Content-Type":"application/json"}:{},opt.headers||{}),
    body:opt.body instanceof Blob?opt.body:opt.body!=null?JSON.stringify(opt.body):undefined});
  const txt=await r.text(); let j=null; try{j=txt?JSON.parse(txt):null}catch(e){}
  if(!r.ok)throw new Error((j&&(j.message||j.error))||("server error "+r.status)); return j}
const rpc=(fn,args)=>api("/rest/v1/rpc/"+fn,{method:"POST",body:args});

async function loadProfile(){if(!AUTH){saveProf(null);return}
  try{const j=await api("/rest/v1/profiles?select=display_name,username,is_subscriber&id=eq."+AUTH.uid);saveProf(j&&j[0]||{is_subscriber:false})}catch(e){if(!AUTH)saveProf(null)}}
const anonRpc=async(fn,args)=>{const r=await fetch(SB+"/rest/v1/rpc/"+fn,{method:"POST",headers:{apikey:SBKEY,"Content-Type":"application/json"},body:JSON.stringify(args)});
  const j=await r.json().catch(()=>null); if(!r.ok)throw new Error((j&&j.message)||("server error "+r.status)); return j};

// ---------- account screen ----------
function renderAccount(){
  const out=!AUTH; $("acIn").hidden=out;
  if(out)return;
  $("acWho").textContent=`Signed in as ${PROF&&PROF.username||AUTH.email||"member"}${PROF&&PROF.username&&AUTH.email?" ("+AUTH.email+")":""}.`;
  $("acStatus").textContent=!PROF?"Checking your membership...":member()?"Member: all five mornings, every spot, and member reports.":"Free account: one spot, today and tomorrow. Membership is in beta and invite only: email hunt@cabjournals.com to get on the list.";
  if(PROF&&document.activeElement!==$("acName"))$("acName").value=PROF.display_name||"";
  if(PROF&&document.activeElement!==$("acUser"))$("acUser").value=PROF.username||"";
  if(PROF&&!PROF.username)$("acUserMsg").textContent="Pick a username so you can sign in with it and a password.";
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
    await rpc("delete_my_account",{}); saveAuth(null);POOLC={};for(const s of S.spots)delete s.cid;persist();
    b.dataset.sure="";b.textContent="Delete my account";renderAccount();RES=null;show("auth");render();auMsg("Your account and everything in it is deleted.")}
  catch(e){m.textContent="Could not delete yet: "+e.message+". Try again with signal.";b.dataset.sure="";b.textContent="Delete my account"}};
// ---------- sign up, sign in, reset ----------
const auMsg=t=>{$("auMsg").textContent=t||""};
function auTab(up){$("auUp").hidden=!up;$("auIn").hidden=up;$("auUpTab").setAttribute("aria-selected",up);$("auInTab").setAttribute("aria-selected",!up);auMsg("")}
$("auUpTab").onclick=()=>auTab(true); $("auInTab").onclick=()=>auTab(false);
$("suShow").onchange=()=>{$("suPass").type=$("suShow").checked?"text":"password"};
const emailOk=e=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const friendly=m=>/invalid login|invalid_grant/i.test(m)?"Wrong username, email or password.":/not confirmed/i.test(m)?"Finish sign-up with the code we emailed first.":/rate|too many|security purposes/i.test(m)?"Too many tries. Wait a few minutes and try again.":/weak|pwned|leaked/i.test(m)?"Pick a stronger password.":m;
async function signedIn(j){keep(j); auMsg(""); for(const id of ["suPass","siPass","rsPass","suCode","rsCode"])$(id).value="";
  await loadProfile(); show("forecast"); render(); renderAccount(); await syncSpots();
  if(spot()&&canOpen(spot())){run();fogRun()} else if(!spot())show("forecast")}
async function verifyCode(email,code){ // the sign-up code checks as "email" on current Supabase and "signup" on older settings
  try{return await authCall("verify",{type:"email",email,token:code})}catch(e){return await authCall("verify",{type:"signup",email,token:code})}}
$("auUp").onsubmit=async ev=>{ev.preventDefault();
  const u=normUser($("suUser").value), email=$("suEmail").value.trim(), pw=$("suPass").value;
  const bad=usernameProblem(u)||(!emailOk(email)&&"Enter your email address.")||passwordProblem(pw,u); if(bad){auMsg(bad);return}
  auMsg("Creating your account...");
  try{if(await anonRpc("username_taken",{u})){auMsg("That username is taken. Pick another.");return}
    const j=await authCall("signup",{email,password:pw,data:{username:u}});
    if(j.access_token){await signedIn(j);return}
    const usr=j.user||j; if(usr&&Array.isArray(usr.identities)&&!usr.identities.length){auMsg("That email already has an account. Sign in, or use Forgot password.");return}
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
    if(!who.includes("@")){email=await anonRpc("login_email",{u:normUser(who),pw});
      if(!email){auMsg("Wrong username or password. Five misses locks the name for 15 minutes.");return}}
    await signedIn(await authCall("token?grant_type=password",{email,password:pw}))}
  catch(e){const m=friendly(e.message);auMsg(m);
    if(/code we emailed/.test(m)&&who.includes("@")){auTab(true);$("suEmail").value=who;$("suCodeRow").hidden=false;
      try{await authCall("resend",{type:"signup",email:who});auMsg("Finish sign-up: we just emailed you a new code.")}catch(x){}}}};
$("rsOpen").onclick=()=>{$("rsBox").hidden=false;const w=$("siUser").value.trim();if(w.includes("@"))$("rsEmail").value=w;$("rsEmail").focus()};
$("rsSend").onclick=async()=>{const email=$("rsEmail").value.trim(); if(!emailOk(email)){auMsg("Enter the email on your account.");return}
  auMsg("Sending...");
  try{await authCall("otp",{email,create_user:false})}catch(e){if(/rate|too many|security purposes/i.test(e.message)){auMsg(friendly(e.message));return}}
  $("rsCodeRow").hidden=false; $("rsCode").focus(); auMsg(`If ${email} has an account, a code is on its way. Check spam too.`)};
$("rsGo").onclick=async()=>{const email=$("rsEmail").value.trim(), code=$("rsCode").value.replace(/\D/g,""), pw=$("rsPass").value;
  if(code.length<6){auMsg("Enter the code from the email.");return}
  const bad=passwordProblem(pw,PROF&&PROF.username); if(bad){auMsg(bad);return}
  auMsg("Checking the code...");
  try{const j=await authCall("verify",{type:"email",email,token:code}); keep(j);
    const r=await fetch(SB+"/auth/v1/user",{method:"PUT",headers:{apikey:SBKEY,Authorization:"Bearer "+j.access_token,"Content-Type":"application/json"},body:JSON.stringify({password:pw})});
    if(!r.ok){const x=await r.json().catch(()=>({}));auMsg("Signed in, but the new password did not save: "+friendly(x.msg||x.message||String(r.status))+". Set it on the Birds tab.")}
    $("rsBox").hidden=true; $("rsCodeRow").hidden=true; await signedIn(j)}
  catch(e){auMsg("That code did not work: "+friendly(e.message))}};
$("acSaveUser").onclick=async()=>{const m=$("acUserMsg"), u=normUser($("acUser").value), bad=usernameProblem(u); if(bad){m.textContent=bad;return}
  try{await api("/rest/v1/profiles?id=eq."+AUTH.uid,{method:"PATCH",body:{username:u}});PROF.username=u;saveProf(PROF);m.textContent="Saved. Sign in with "+u+" or your email.";renderAccount()}
  catch(e){m.textContent=/duplicate|unique/.test(e.message)?"That username is taken. Pick another.":"Could not save: "+e.message}};
$("acSavePw").onclick=async()=>{const m=$("acPwMsg"), pw=$("acPw").value, bad=passwordProblem(pw,PROF&&PROF.username); if(bad){m.textContent=bad;return}
  try{const t=await token(); const r=await fetch(SB+"/auth/v1/user",{method:"PUT",headers:{apikey:SBKEY,Authorization:"Bearer "+t,"Content-Type":"application/json"},body:JSON.stringify({password:pw})});
    const j=await r.json().catch(()=>({})); if(!r.ok)throw new Error(j.msg||j.message||("error "+r.status));
    $("acPw").value=""; m.textContent="Password set."}
  catch(e){m.textContent="Could not set it: "+friendly(e.message)}};
$("acOutBtn").onclick=async()=>{try{const t=await token();if(t)await fetch(SB+"/auth/v1/logout",{method:"POST",headers:{apikey:SBKEY,Authorization:"Bearer "+t}})}catch(e){}
  saveAuth(null);POOLC={};for(const s of S.spots)delete s.cid;persist();renderAccount();RES=null;show("auth");render()};
$("acSaveName").onclick=async()=>{const m=$("acNameMsg"), name=$("acName").value.trim().slice(0,40);
  try{await api("/rest/v1/profiles?id=eq."+AUTH.uid,{method:"PATCH",body:{display_name:name||null}});PROF.display_name=name;m.textContent="Saved."}
  catch(e){m.textContent="Could not save: "+e.message}};
$("acPhone").onchange=async()=>{const m=$("acPhoneMsg"); S.phoneOnly=$("acPhone").checked; persist();
  if(S.phoneOnly){m.textContent="Removing your spots from your account...";
    try{await api("/rest/v1/saved_spots?user_id=eq."+AUTH.uid,{method:"DELETE"});for(const s of S.spots)delete s.cid;persist();m.textContent="Done. Your spots now live only on this phone."}
    catch(e){m.textContent="Could not remove them yet: "+e.message+". Try again with signal."}}
  else{m.textContent="Copying your spots to your account...";await syncSpots();m.textContent="Done. Your spots will follow you to any phone you sign in on."}};

// ---------- saved spots on the account ----------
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
  }catch(e){}}
async function cloudSpotSaved(sp,quiet){if(!AUTH||S.phoneOnly)return;
  const body={name:sp.name.slice(0,60),lat:sp.lat,lon:sp.lon};
  try{if(sp.cid)await api("/rest/v1/saved_spots?id=eq."+sp.cid,{method:"PATCH",body});
    else{const j=await api("/rest/v1/saved_spots",{method:"POST",body,headers:{Prefer:"return=representation"}});sp.cid=j&&j[0]&&j[0].id}
    if(!quiet)persist()}catch(e){}}
async function cloudSpotRemoved(sp){if(!AUTH||S.phoneOnly||!sp.cid)return;try{await api("/rest/v1/saved_spots?id=eq."+sp.cid,{method:"DELETE"})}catch(e){}}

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
(async()=>{
  if(LINKUSER){try{const r=await fetch(SB+"/auth/v1/user",{headers:{apikey:SBKEY,Authorization:"Bearer "+AUTH.at}}),u=await r.json();
      if(!r.ok||!u.id)throw new Error("link");saveAuth(Object.assign(AUTH,{uid:u.id,email:u.email}))}
    catch(e){AUTH=null;saveAuth(null);show("auth");auMsg("That sign-in link did not work or has expired. Sign in with your password.")}}
  if(!AUTH){renderAccount();show("auth");return}
  if(LINKUSER){show("forecast");if(spot()){run();fogRun()}}
  const was=member(); await loadProfile(); renderAccount(); await syncSpots();
  if(member()!==was){POOLC={};render();if(spot()&&canOpen(spot())){run();fogRun()}}
  else if(member()&&spot()){POOLC={};run()}})();
