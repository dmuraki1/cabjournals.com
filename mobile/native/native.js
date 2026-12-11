"use strict";
// Only in the App Store / Google Play build (mobile/). Adds what a phone app can do that the web page cannot:
// good-morning alerts while the app is closed, the phone's own status bar and splash screen, and opening a spot
// from an alert. Loaded after app.js, so it can read the app's state (S) and helpers.
(function(){
  const C=window.Capacitor; if(!C||!C.isNativePlatform||!C.isNativePlatform())return;
  const P=C.Plugins, BR=P.BackgroundRunner, LN=P.LocalNotifications, LABEL="com.cabjournals.hunt.refresh";
  const runner=(event,details)=>BR.dispatchEvent({label:LABEL,event,details:details||{}});
  document.documentElement.classList.add("native");
  // Store build: no "add to home screen" instructions, and the version comes from the app itself.
  for(const id of ["installTxt","installBtn"]){const e=$(id);if(e)e.hidden=true}
  if(P.App)P.App.getInfo().then(i=>{$("appVer").textContent=`App version ${i.version} (${i.build}).`}).catch(()=>{});
  if(P.StatusBar)P.StatusBar.setBackgroundColor&&P.StatusBar.setBackgroundColor({color:"#2F3A2B"}).catch(()=>{});
  if(P.SplashScreen)P.SplashScreen.hide().catch(()=>{});

  // ---------- alert settings ----------
  const SKEY="cabhunt-alerts"; let SET={on:true,min:ALERT_MIN};
  try{Object.assign(SET,JSON.parse(localStorage.getItem(SKEY)||"{}"))}catch(e){}
  const box=el("div","panel"); box.id="alertP";
  box.innerHTML=`<h2>Good morning alerts</h2>
    <p class="muted">The evening before a good morning at one of your saved spots, your phone tells you, even with the app closed. The forecast runs on this phone, so your spots never leave it.</p>
    <label class="chk"><input type="checkbox" id="alOn"> Send me alerts</label>
    <label for="alMin">Alert me for<select id="alMin"><option value="65">Good mornings and better</option><option value="80">Only "Go" mornings</option></select></label>
    <p id="alMsg" class="small muted"></p>`;
  const spotsView=$("v-spots"); if(spotsView)spotsView.appendChild(box);
  $("alOn").checked=SET.on!==false; $("alMin").value=String(SET.min>=80?80:65);
  const saveSet=async()=>{SET={on:$("alOn").checked,min:+$("alMin").value};localStorage.setItem(SKEY,JSON.stringify(SET));
    if(SET.on)await askPermission();await sync()};
  $("alOn").onchange=saveSet; $("alMin").onchange=saveSet;

  async function askPermission(){
    try{let p=await LN.checkPermissions();if(p.display!=="granted")p=await LN.requestPermissions();
      $("alMsg").textContent=p.display==="granted"?"":"Alerts are off for this app in your phone's settings. Turn on notifications for CAB Limits Hunt to get them.";
      return p.display==="granted"}catch(e){return false}}

  // UTC offset in seconds for a time zone right now (Android's background engine has no time zones of its own).
  const offsetOf=tz=>{try{const k=localKey(new Date(),tz), n=new Date();
    return Math.round((Date.UTC(+k.slice(0,4),+k.slice(5,7)-1,+k.slice(8,10),+k.slice(11,13),n.getUTCMinutes())-n)/6e4)*60}catch(e){return null}};
  // Everything the background check needs, per saved spot: where, the last forecast, the hunter's own bird report.
  const spotsForRunner=()=>S.spots.slice(0,6).map(sp=>{const r=S.last[sp.id], tz=r&&r.tz;
    return {id:sp.id,name:sp.name,lat:sp.lat,lon:sp.lon,rep:S.reports[sp.id]||null,prefs:S.prefs&&S.prefs[sp.id]||null,sm:spotModel(S.prefs&&S.prefs[sp.id],S.log[sp.id]),tz,utcOffset:tz?offsetOf(tz):null,
      days:r&&Date.now()-r.at<12*36e5?r.days.map(d=>({date:d.date,score:d.score,weatherOnly:d.weatherOnly,wind:d.wind,dir:d.dir,c:d.c})):[]}});

  let busy=false;
  async function sync(){
    if(busy||!BR||!LN)return; busy=true;
    try{
      const plan=await runner("sync",{spots:spotsForRunner(),settings:SET});
      if(!plan)return;
      const pending=((await LN.getPending()).notifications||[]).map(n=>+n.id), want=new Set(plan.alerts.map(a=>a.id));
      // Cancel alerts for mornings that dropped below the bar, for spots that were deleted, or when alerts are off.
      const drop=pending.filter(id=>!want.has(id));
      if(drop.length)await LN.cancel({notifications:drop.map(id=>({id}))});
      if(plan.alerts.length&&SET.on&&(await askPermission())){
        await LN.schedule({notifications:plan.alerts.map(a=>({id:a.id,title:a.title,body:a.body,schedule:{at:new Date(a.at),allowWhileIdle:true},
          extra:{spotId:a.spotId,date:a.date}}))});
        for(const a of plan.alerts)plan.sched[a.id]=a.at;
      }
      await runner("scheduled",{sched:plan.sched});
    }catch(e){console.warn("alerts:",e)}finally{busy=false}
  }

  // Tapping an alert opens that spot's forecast.
  const openSpot=x=>{const id=x&&x.spotId;if(!id||!S.spots.some(s=>s.id===id))return;
    S.active=id;persist();RES=S.last[id]||null;render();show("forecast");run()};
  if(LN)LN.addListener("localNotificationActionPerformed",e=>openSpot(e&&e.notification&&e.notification.extra));
  if(BR&&BR.addListener)BR.addListener("backgroundRunnerNotificationReceived",e=>openSpot(e&&e.extra));

  window.cabNative={forecast:()=>sync(),sync};
  // Spots added or deleted, a new bird report, a logged hunt: keep the background copy current.
  document.addEventListener("visibilitychange",()=>{if(document.hidden)sync()});
  sync();
})();
