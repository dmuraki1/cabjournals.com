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
        for(let t=+s,n=0;t<+e&&n<240;t+=36e5,n++){const k=localKey(new Date(t),p.timeZone), d=k.slice(0,10), h=+k.slice(11,13), o=out.alerts[d];
          out.alerts[d]={event:pr.event,dense:/Dense/i.test(pr.event)||!!(o&&o.dense),startHr:o?Math.min(o.startHr,h):h,endHr:o?Math.max(o.endHr,h):h}}}}),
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
// What the Weather Service's nearest station measured on a past morning, for the hunt log. The station list keeps about
// a week of readings, so this only works for a hunt logged within a week. Returns null when no station has the morning.
async function fetchObsMorning(lat,lon,date,tz){
  const p=(await getJSON(`https://api.weather.gov/points/${lat},${lon}`)).properties; tz=tz||p.timeZone;
  const st=await getJSON(p.observationStations), a=new Date(zonedMs(date,5,0,tz)).toISOString().slice(0,19)+"Z", b=new Date(zonedMs(date,13,0,tz)).toISOString().slice(0,19)+"Z";
  for(const f of (st.features||[]).slice(0,3)){ // nearest first; skip one with no wind that morning
    try{const id=f.properties.stationIdentifier, o=obsMorning((await getJSON(`https://api.weather.gov/stations/${id}/observations?start=${a}&end=${b}`,20000)).features,date,tz);
      if(o){o.stn=id;return o}}catch(e){}}
  return null;
}
