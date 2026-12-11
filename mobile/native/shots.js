"use strict";
// Store screenshots only (built with SHOTS=1, never shipped). Seeds a public demo spot, the Sacramento National
// Wildlife Refuge, then walks the screens on a timer so the CI simulator can photograph each one. No real blinds.
(function(){
  if(!localStorage.getItem("cabhunt-shots")){
    localStorage.setItem("cabhunt1",JSON.stringify({spots:[{id:"demo",name:"Refuge blind",lat:39.4247,lon:-122.1756}],active:"demo",reports:{},log:{},scores:{},last:{},cams:{}}));
    localStorage.setItem("cabhunt-alerts",JSON.stringify({on:false,min:65})); // no permission prompt over the screenshots
    localStorage.setItem("cabhunt-shots","1"); location.reload(); return}
  const tab=v=>{const b=document.querySelector(`button[data-v="${v}"]`);if(b)b.click();window.scrollTo(0,0)};
  const at=(s,f)=>setTimeout(f,s*1000);
  // Times line up with the screenshot job in .github/workflows/mobile.yml: shot 1 at 25 s, then every 10 s.
  at(20,()=>{tab("forecast")});
  at(30,()=>{const p=document.getElementById("dayP");if(p)p.scrollIntoView({block:"start"})});
  at(40,()=>{const p=document.getElementById("fogP");if(p)p.scrollIntoView({block:"start"})});
  at(50,()=>{tab("spots");const a=document.getElementById("alertP");if(a){a.querySelector("#alOn").checked=true;a.scrollIntoView({block:"end"})}});
  at(60,()=>{tab("how")});
})();
