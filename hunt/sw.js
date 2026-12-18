// The app moved to /limits/. This replaces the old /hunt/ service worker on phones that still have it: it clears
// the old offline copy, removes itself, and sends any open /hunt/ page to the new address with its saved spot.
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>{e.waitUntil((async()=>{
  try{const ks=await caches.keys();await Promise.all(ks.filter(k=>/^cabhunt-/.test(k)).map(k=>caches.delete(k)))}catch(err){}
  const cs=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  await self.registration.unregister();
  for(const c of cs){try{const u=new URL(c.url);if(/^\/hunt(\/|$)/.test(u.pathname)&&!/privacy\.html$/.test(u.pathname))await c.navigate("/limits/"+u.search+u.hash)}catch(err){}}
})())});
