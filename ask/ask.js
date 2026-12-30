"use strict";
// CAB Limits: the "Ask" chat box. One script tag adds a button in the corner of any page; the results file
// is only fetched when someone opens it. With AI off, answers come from ask-core.js and nothing typed leaves the
// phone. With AI on, the question goes to our server function (ask/server), which holds the AI key; if that
// fails or the daily cap is hit, the free lookup in ask-core.js answers instead.
(function(){
if(window.__cabAsk)return; window.__cabAsk=1;
const base=(document.currentScript&&document.currentScript.src||"/ask/ask.js").replace(/ask\.js.*$/,"");
// The server half is a Supabase Edge Function. AI_ON stays false until that function is deployed and has its key;
// localStorage cabaskAI=1 turns it on for one browser so it can be tried before the switch is flipped.
const AI_URL="https://szobyjtyvqobfnbnfzpu.supabase.co/functions/v1/ask", AI_KEY="sb_publishable_Wv4f1Q0DFJm2GdaAllIDxQ_A7SlURVa", AI_ON=false;
let ai=AI_ON; try{const v=localStorage.getItem("cabaskAI");if(v==="1")ai=true;if(v==="0")ai=false}catch(e){}
if(window.__cabAskAI)ai=true; // tests
const css=`
.cabask-btn{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:1500;display:flex;align-items:center;gap:8px;min-height:48px;padding:10px 16px;border-radius:99px;border:2px solid #1E241C;background:#FC6736;color:#1E241C;font:700 15px/1 "Public Sans","Segoe UI",Roboto,system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3)}
.cabask-btn.up{bottom:calc(76px + env(safe-area-inset-bottom,0px))}
.cabask{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:1600;width:min(400px,calc(100vw - 32px));height:min(560px,calc(100dvh - 96px));display:flex;flex-direction:column;background:#FAF6EC;color:#1E241C;border:1px solid #D2C9B2;border-radius:12px;box-shadow:0 10px 32px rgba(0,0,0,.4);font:16px/1.45 "Public Sans","Segoe UI",Roboto,system-ui,sans-serif;overflow:hidden}
.cabask[hidden]{display:none}
.cabask.up{bottom:calc(76px + env(safe-area-inset-bottom,0px));height:min(560px,calc(100dvh - 156px))}
.cabask-head{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#2F3A2B;color:#EFE8D8;padding:10px 12px 10px 16px;border-bottom:3px solid #FC6736}
.cabask-head b{font-size:15px;letter-spacing:.04em;text-transform:uppercase}
.cabask-head button{min-width:44px;min-height:44px;border:0;background:transparent;color:#EFE8D8;font-size:24px;line-height:1;cursor:pointer;border-radius:6px}
.cabask-log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}
.cabask-m{max-width:92%;padding:9px 12px;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px}
.cabask-m.a{align-self:flex-start;background:#E2DAC6;border-bottom-left-radius:3px}
.cabask-m.q{align-self:flex-end;background:#2F3A2B;color:#EFE8D8;border-bottom-right-radius:3px}
.cabask-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 12px 8px}
.cabask-chips button{min-height:36px;padding:6px 12px;border-radius:99px;border:1px solid #2F3A2B;background:transparent;color:#2F3A2B;font:600 13px/1.2 inherit;font-family:inherit;cursor:pointer}
.cabask-form{display:flex;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid #D2C9B2}
.cabask.up .cabask-form{padding-bottom:10px}
.cabask-form input{flex:1;min-width:0;min-height:44px;padding:8px 12px;border:1px solid #8A8570;border-radius:8px;background:#fff;color:#1E241C;font:16px inherit;font-family:inherit}
.cabask-form button{min-height:44px;padding:8px 16px;border-radius:8px;border:1px solid #1E241C;background:#FC6736;color:#1E241C;font:700 15px inherit;font-family:inherit;cursor:pointer}
.cabask button:focus-visible,.cabask input:focus-visible,.cabask-btn:focus-visible{outline:3px solid #A93C0E;outline-offset:2px}
.cabask-links{display:flex;flex-direction:column;gap:2px;margin-top:6px;font-size:12px}.cabask-links a{color:inherit}
.cabask-src{margin:0;padding:0 12px 8px;font-size:12px;color:#555E4F}.cabask-src a{color:inherit}
@media (prefers-color-scheme:dark){.cabask{background:#1F261C;color:#EFE8D8;border-color:#38432F}.cabask-m.a{background:#283124}.cabask-m.q{background:#EFE8D8;color:#1E241C}
.cabask-chips button{border-color:#A9C25C;color:#A9C25C}.cabask-form{border-color:#38432F}.cabask-form input{background:#171C15;color:#EFE8D8;border-color:#6B7560}.cabask-src{color:#B9B5A3}
.cabask button:focus-visible,.cabask input:focus-visible,.cabask-btn:focus-visible{outline-color:#FC6736}}
@media (max-width:480px){.cabask{right:8px;width:calc(100vw - 16px)}}
@media print{.cabask,.cabask-btn{display:none}}`;
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
function today(){ // refuge days are California days
  try{const p=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()), g=t=>p.find(x=>x.type===t).value;return g("year")+"-"+g("month")+"-"+g("day")}
  catch(e){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
}
let data=null, loading=null;
function load(){
  if(data)return Promise.resolve(data);
  if(!loading)loading=Promise.all([
    window.AskCore?null:new Promise((ok,no)=>{const s=el("script");s.src=base+"ask-core.js";s.onload=ok;s.onerror=()=>no(new Error("core"));document.head.appendChild(s)}),
    fetch(base+"hunt-results.json").then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})
  ]).then(r=>data=r[1]).catch(e=>{loading=null;throw e});
  return loading;
}
// What the hunter sees on the Forecast tab, as plain text. No spot name and no coordinates: only the day cards.
function forecast(){
  try{const out=[];document.querySelectorAll("#days .day").forEach(b=>{const t=[...b.children].map(c=>(c.textContent||"").trim()).filter(Boolean).join(", ");if(t)out.push(t)});return out.slice(0,5).join("\n").slice(0,1200)}catch(e){return ""}
}
const hist=[];
function askAI(q){
  const ctl=typeof AbortController==="function"?new AbortController():null, timer=ctl&&setTimeout(()=>ctl.abort(),45000);
  // In the app, add the hunter's own spots (names, forecast mornings, logged hunts; never coordinates).
  const spots=d=>{try{return typeof askContext==="function"?askContext(d):""}catch(e){return ""}};
  return load().catch(()=>null).then(d=>fetch(AI_URL,{method:"POST",headers:{"Content-Type":"application/json",apikey:AI_KEY,Authorization:"Bearer "+AI_KEY},signal:ctl?ctl.signal:undefined,
    body:JSON.stringify({question:q,history:hist.slice(-8),forecast:forecast(),spots:spots(d),today:today()})}))
    .then(r=>r.json().catch(()=>({})).then(j=>{if(!r.ok||!j.answer){const e=new Error(j.error||String(r.status));e.code=j.error||r.status;throw e}return j}))
    .finally(()=>clearTimeout(timer));
}
function init(){
  const st=el("style");st.textContent=css;document.head.appendChild(st);
  const up=!!document.querySelector("nav.tabs"); // the hunt app has a tab bar along the bottom: sit above it
  const btn=el("button","cabask-btn"+(up?" up":""),up?"Ask":ai?"Ask a hunting question":"Ask about a shoot day");btn.type="button";btn.setAttribute("aria-haspopup","dialog");
  const box=el("section","cabask"+(up?" up":""));box.hidden=true;box.setAttribute("role","dialog");box.setAttribute("aria-label",ai?"Ask a hunting question":"Ask about refuge shoot days");
  const head=el("div","cabask-head");head.appendChild(el("b",null,ai?"Ask CAB Limits":"Refuge shoot days"));
  const x=el("button",null,"\u00d7");x.type="button";x.setAttribute("aria-label","Close");head.appendChild(x);
  const log=el("div","cabask-log");log.setAttribute("role","log");log.setAttribute("aria-live","polite");
  const chips=el("div","cabask-chips");
  const src=el("p","cabask-src");src.append("Numbers from ");const a=el("a",null,"CDFW hunt results");a.href="https://wildlife.ca.gov/Hunting/Waterfowl";a.rel="noopener";a.target="_blank";src.append(a,ai?". Answers are written by AI and can be wrong: confirm rules with CDFW. Your question"+(up?", spot names, forecast and hunt log":"")+" go to our server to answer it, never your spot's location.":". Check in counts, not a forecast.");
  const form=el("form","cabask-form"), inp=el("input"), send=el("button",null,"Ask");
  inp.type="text";inp.placeholder=ai?"Ask anything about the hunt":"Yolo last Saturday";inp.setAttribute("aria-label","Your question");inp.autocomplete="off";inp.maxLength=ai?400:200;inp.enterKeyHint="send";send.type="submit";
  form.append(inp,send);box.append(head,log,chips,src,form);document.body.append(btn,box);
  const say=(t,who)=>{const m=el("div","cabask-m "+who,t);log.appendChild(m);log.scrollTop=log.scrollHeight;return m};
  const ask=q=>{q=q.trim();if(!q)return;say(q,"q");inp.value="";chips.hidden=true;
    const wait=say("Looking that up\u2026","a");
    const local=note=>load().then(d=>{const t=window.AskCore.answer(q,d,today());wait.textContent=(note?note+"\n\n":"")+t;hist.push({role:"user",text:q},{role:"assistant",text:t});log.scrollTop=log.scrollHeight})
      .catch(()=>{wait.textContent="I could not load the results just now. Check your signal and ask again."});
    if(!ai)return local();
    send.disabled=true;
    askAI(q).then(j=>{wait.textContent=j.answer;hist.push({role:"user",text:q},{role:"assistant",text:j.answer});
        const ls=(j.sources||[]).filter(s=>s&&/^https:\/\//.test(s.url)).slice(0,5);
        if(ls.length){const box=el("div","cabask-links");for(const s of ls){const l=el("a",null,s.title||s.url);l.href=s.url;l.rel="noopener nofollow";l.target="_blank";box.appendChild(l)}wait.appendChild(box)}
        log.scrollTop=log.scrollHeight})
      .catch(e=>local(e.code==="daily_limit"?"The AI answers are used up for today, so this is the plain refuge lookup.":"The AI helper is not answering right now, so this is the plain refuge lookup."))
      .finally(()=>{send.disabled=false})};
  for(const c of ai?["Yolo last Saturday","Best refuge last weekend","What is the duck limit this season?",up?"Which of my spots is best tomorrow?":"Which morning looks best?"]:["Yolo last Saturday","Best refuge last weekend","Gray Lodge this season","Which refuges?"]){const b=el("button",null,c);b.type="button";b.addEventListener("click",()=>ask(c));chips.appendChild(b)}
  let greeted=false;
  const open=()=>{box.hidden=false;btn.hidden=true;btn.style.display="none";if(!greeted){greeted=true;say(ai?"Ask me anything about the hunt: how a refuge shot, which morning looks best, rules and season dates, gear. I look up state refuge counts and search the web when I need to.":"Ask me how any California refuge or wildlife area shot on a given day. Name the place and the day.","a");load().catch(()=>{})}inp.focus()};
  const close=()=>{box.hidden=true;btn.hidden=false;btn.style.display="";btn.focus()};
  btn.addEventListener("click",open);x.addEventListener("click",close);
  box.addEventListener("keydown",e=>{if(e.key==="Escape")close()});
  form.addEventListener("submit",e=>{e.preventDefault();ask(inp.value)});
  if(/[?&]ask=1\b/.test(location.search)||location.hash==="#ask")open();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
