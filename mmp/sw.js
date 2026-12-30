const CACHE_PREFIX='monpeak:'+new URL(self.registration.scope).pathname+':v';
const CACHE=CACHE_PREFIX+'1.28.12';
const ASSETS=['./backup.js?v=1.28.12','./input-updates.js?v=1.28.12','./','./index.html','./app.js?v=1.28.12','./finance.js?v=1.28.12','./portfolio.js?v=1.28.12','./portfolio-format.js?v=1.28.12','./fund-catalog.js?v=1.28.12','./portfolio-model.js?v=1.28.12','./portfolio-insights.js?v=1.28.12','./portfolio-scoring.js?v=1.28.12','./portfolio-rating.js?v=1.28.12','./portfolio-risk.js?v=1.28.12','./help-content.js?v=1.28.12','./style.css?v=1.28.12','./icon.svg','./icon-192.png','./icon-512.png','./manifest.webmanifest','./fonts/Rubik.ttf'];
// Content-addressed snapshots can be reused across releases only when their hashes match.
const SNAPSHOTS=['./portfolio-exposures.js?h=86b0e7a41242dd03','./portfolio-risk-data.js?h=9cba5d54284cf81f'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})));
 const older=(await caches.keys()).filter(k=>k.startsWith(CACHE_PREFIX)&&k!==CACHE);
 await Promise.all(SNAPSHOTS.map(async url=>{
  let response;
  for(const name of older){response=await (await caches.open(name)).match(url);if(response)break;}
  if(!response){response=await fetch(new Request(url,{cache:'reload'}));if(!response.ok)throw new Error('Snapshot unavailable');}
  await cache.put(url,response);
 }));
 await self.skipWaiting();
})()));
// Keep the two preceding releases available for tabs that have not reloaded yet.
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>{
 const older=keys.filter(k=>k.startsWith(CACHE_PREFIX)&&k!==CACHE);
 return Promise.all(older.slice(0,-2).map(k=>caches.delete(k)));
}).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
 const url=new URL(e.request.url);
 if(url.pathname.endsWith('/version.json')){e.respondWith(fetch(e.request,{cache:'no-store'}));return;}
 if(['script','style'].includes(e.request.destination)&&(url.searchParams.has('v')||url.searchParams.has('h'))&&e.request.cache!=='no-store'){
  e.respondWith((async()=>{
   const current=await caches.open(CACHE);let hit=await current.match(e.request);
   if(hit)return hit;
   const older=(await caches.keys()).filter(k=>k.startsWith(CACHE_PREFIX)&&k!==CACHE).reverse();
   for(const name of older){hit=await (await caches.open(name)).match(e.request);if(hit)return hit;}
   const response=await fetch(e.request);
   if(response.ok){const copy=response.clone();e.waitUntil(current.put(e.request,copy));}
   return response;
  })());return;
 }
 e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||(e.request.mode==='navigate'?caches.open(CACHE).then(c=>c.match('./index.html')):Response.error()))));
});
