// Keeps the app shell on the phone so it opens with no signal. Weather calls always go to the network.
// Bump V on every release. App files are revalidated with the server on each load (no-cache), so the
// browser's 10 minute HTTP cache on GitHub Pages can't hold back an update.
const V="cablimits-v25", SHELL=["./","index.html","app.css","core.js","feeds.js","app.js","refuges.js","members.js","manifest.webmanifest","icon-192.png","icon-512.png","logo-mark.png","logo.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:"reload"})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url); if(e.request.method!=="GET")return;
  const lib=/cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com/.test(u.host);
  if(u.origin!==location.origin&&!lib)return; // weather, map tiles: straight to the network
  e.respondWith(caches.open(V).then(async c=>{
    const hit=await c.match(e.request), net=fetch(lib?e.request:new Request(e.request,{cache:"no-cache"})).then(r=>{if(r&&(r.ok||r.type==="opaque"))c.put(e.request,r.clone());return r}).catch(()=>hit);
    return lib&&hit?hit:(await Promise.race([net,new Promise(r=>setTimeout(()=>r(hit),hit?2500:60000))]))||net}));
});
