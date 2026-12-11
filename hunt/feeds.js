"use strict";
// CAB Limits hunt forecast: weather feeds. Shared by the web app (app.js) and the phone app's background check
// (mobile/runner), so a phone can warn about a good morning while the app is closed. No screen code here.
async function getJSON(url,ms){
  const c=typeof AbortController==="function"?new AbortController():null, t=c?setTimeout(()=>c.abort(),ms||15000):null; // the phone's background engine has no AbortController
  try{const o={headers:{Accept:"application/geo+json, application/json"}};if(c)o.signal=c.signal;
    const r=await fetch(url,o);if(!r.ok)throw new Error(r.status+" "+url.split("?")[0]);return await r.json()}
  finally{if(t)clearTimeout(t)}
}
// Model data: 14 days back for the storm cycle, 7 ahead. Also the backup when the Weather Service is unreachable.
async function fetchModel(lat,lon){
  const j=await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,dew_point_2m,pressure_msl,wind_speed_10m,wind_gusts_10m,wind_direction_10m,visibility,cloud_cover,weather_code,precipitation&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&past_days=14&forecast_days=7`);
  const h=j.hourly, rows=h.time.map((t,i)=>({t:t.slice(0,13),temp:h.temperature_2m[i],dew:h.dew_point_2m[i],p:h.pressure_msl[i],wind:h.wind_speed_10m[i],gust:h.wind_gusts_10m[i],dir:h.wind_direction_10m[i],vis:h.visibility[i],cloud:h.cloud_cover[i],code:h.weather_code[i],rain:h.precipitation[i],windSrc:"model"}));
  return {rows,tz:j.timezone,utcOffset:j.utc_offset_seconds};
}
async function fetchNorth(lat,lon){ // nightly lows about 275 miles north: freeze-up there pushes birds down
  const j=await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${Math.min(lat+4,70).toFixed(3)}&longitude=${lon}&daily=temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&past_days=5&forecast_days=7`);
  const o={};j.daily.time.forEach((t,i)=>o[t]=j.daily.temperature_2m_min[i]);return o;
}
// National Weather Service, read directly: the forecast grid for the pin, fog alerts, and the nearest station's live reading.
async function fetchNws(lat,lon){
  const p=(await getJSON(`https://api.weather.gov/points/${lat},${lon}`)).properties;
  const out={tz:p.timeZone,office:p.gridId,place:p.relativeLocation&&p.relativeLocation.properties?`${p.relativeLocation.properties.city}, ${p.relativeLocation.properties.state}`:""};
  const jobs=[
    getJSON(p.forecastGridData,20000).then(g=>{out.grid=g.properties;out.issued=g.properties.updateTime}),
    getJSON(`https://api.weather.gov/alerts/active?point=${lat},${lon}`).then(a=>{out.alerts={};
      for(const f of a.features||[]){const pr=f.properties;if(!/Fog/i.test(pr.event))continue;
        const s=new Date(pr.onset||pr.effective), e=new Date(pr.ends||pr.expires);
        for(let t=+s,n=0;t<=+e&&n<240;t+=36e5,n++){const d=new Date(t).toLocaleDateString("en-CA",{timeZone:p.timeZone});out.alerts[d]={event:pr.event,dense:/Dense/i.test(pr.event)}}}}),
    getJSON(p.observationStations).then(async st=>{
      for(const f of (st.features||[]).slice(0,3)){ // nearest station first; skip one that is not reporting wind
        try{const o=(await getJSON(`https://api.weather.gov/stations/${f.properties.stationIdentifier}/observations/latest`)).properties;
          if(o.windSpeed&&o.windSpeed.value!=null){out.obs={id:f.properties.stationIdentifier,name:f.properties.name,at:o.timestamp,
            wind:toMph(o.windSpeed.value,o.windSpeed.unitCode),gust:o.windGust&&o.windGust.value!=null?toMph(o.windGust.value,o.windGust.unitCode):null,
            dir:o.windDirection?o.windDirection.value:null,text:o.textDescription||"",visMi:o.visibility&&o.visibility.value!=null?o.visibility.value/1609:null,
            tempF:o.temperature&&o.temperature.value!=null?o.temperature.value*9/5+32:null};break}}catch(e){}}})
  ];
  await Promise.allSettled(jobs);
  return out;
}

// Hunt journal: what the weather actually did on a hunt morning, 6 AM to noon at the pin (summed up by huntWx in core.js).
// Measured readings come straight from the nearest Weather Service station, which keeps about a week. Older hunts, and
// pressure and rain for every hunt, use Open-Meteo's record of NOAA model data for the pin (its long-term archive past two months).
// Returns null when that morning has no data yet. partial = the morning is not over, pull again after noon.
async function fetchHuntWx(lat,lon,date,nowMs){
  const now=nowMs||Date.now(), age=(now-Date.parse(date+"T12:00:00Z"))/864e5; if(age<-1)return null;
  const old=age>60, vars="temperature_2m,pressure_msl,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cloud_cover,weather_code,precipitation"+(old?"":",visibility");
  let hours=[], tz=null, obs=[], stn=null;
  const model=getJSON(`${old?"https://archive-api.open-meteo.com/v1/archive":"https://api.open-meteo.com/v1/forecast"}?latitude=${lat}&longitude=${lon}&hourly=${vars}&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&start_date=${date}&end_date=${date}`).then(j=>{
    const h=j.hourly; tz=tz||j.timezone;
    hours=h.time.map((t,i)=>({t:t.slice(0,13),temp:h.temperature_2m[i],p:h.pressure_msl[i],wind:h.wind_speed_10m[i],gust:h.wind_gusts_10m[i],dir:h.wind_direction_10m[i],vis:h.visibility?h.visibility[i]:null,cloud:h.cloud_cover[i],code:h.weather_code[i],rain:h.precipitation[i]}))});
  const station=age>7.5?Promise.resolve():(async()=>{
    const p=(await getJSON(`https://api.weather.gov/points/${lat},${lon}`)).properties; tz=p.timeZone||tz;
    const z=ms=>new Date(ms).toISOString().slice(0,19)+"Z", t0=zonedMs(date,6,0,p.timeZone), t1=Math.min(now,zonedMs(date,12,0,p.timeZone)+5*6e4); if(t1<=t0)return;
    for(const f of ((await getJSON(p.observationStations)).features||[]).slice(0,3)){ // nearest first; move on if one was not reporting that morning
      try{const id=f.properties.stationIdentifier, fs=(await getJSON(`https://api.weather.gov/stations/${id}/observations?start=${z(t0)}&end=${z(t1)}&limit=200`,20000)).features||[];
        const rows=fs.map(x=>{const o=x.properties, v=q=>q&&q.value!=null?q.value:null, a=(o.cloudLayers||[]).map(c=>c.amount||"").join(" ");
          return {wind:o.windSpeed&&o.windSpeed.value!=null?toMph(o.windSpeed.value,o.windSpeed.unitCode):null,gust:o.windGust&&o.windGust.value!=null?toMph(o.windGust.value,o.windGust.unitCode):null,
            dir:v(o.windDirection),temp:v(o.temperature)!=null?v(o.temperature)*9/5+32:null,visMi:v(o.visibility)!=null?v(o.visibility)/1609:null,p:v(o.seaLevelPressure)!=null?v(o.seaLevelPressure)/100:null,at:o.timestamp,
            text:o.textDescription||"",cover:/OVC|VV/.test(a)?2:/BKN/.test(a)?1.6:/SCT/.test(a)?1:/FEW|CLR|SKC/.test(a)?0:/overcast|^cloudy|mostly cloudy/i.test(o.textDescription||"")?1.8:/partly|few clouds/i.test(o.textDescription||"")?1:/clear|fair|sunny/i.test(o.textDescription||"")?0:null}})
          .filter(r=>r.wind!=null).sort((a,b)=>String(a.at).localeCompare(String(b.at)));
        if(rows.length>=3){obs=rows; const c=f.geometry&&f.geometry.coordinates;
          stn={id,name:String(f.properties.name||id).replace(/,.*$/,"").trim(),mi:c?milesBetween(+lat,+lon,c[1],c[0]):null}; break}}catch(e){}}})();
  await Promise.allSettled([model,station]);
  if(tz){const k=localKey(new Date(now),tz); hours=hours.filter(r=>r.t<=k)} // today: only the hours that have happened
  const wx=huntWx(date,hours,obs,stn); if(!wx)return null;
  wx.at=now; if(tz&&now<zonedMs(date,13,0,tz))wx.partial=true;
  return wx;
}
