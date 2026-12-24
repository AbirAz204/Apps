importScripts('./push-core.js?v=1.17.9','./push-sw.js?v=1.17.9');
const CACHE_PREFIX='apps-osh-';
const CACHE=CACHE_PREFIX+'1.17.9';
const FILES=["./","./amounts.js","./amounts.js?v=1.17.9","./app.js","./app.js?v=1.17.9","./apple-touch-icon.png","./apple-touch-icon.png?v=1.17.9","./badge-96.png","./badge-96.png?v=1.17.9","./defaults.js","./defaults.js?v=1.17.9","./icon-192.png","./icon-192.png?v=1.17.9","./icon-512.png","./icon-512.png?v=1.17.9","./icon.svg","./icon.svg?v=1.17.9","./index.html","./logo.svg","./logo.svg?v=1.17.9","./manifest.webmanifest","./model.js","./model.js?v=1.17.9","./push-core.js","./push-core.js?v=1.17.9","./push-sw.js","./push-sw.js?v=1.17.9","./push.js","./push.js?v=1.17.9","./repos.js","./repos.js?v=1.17.9","./session.js","./session.js?v=1.17.9","./styles.css","./styles.css?v=1.17.9","./sync.js","./sync.js?v=1.17.9","./updates.js","./updates.js?v=1.17.9","./vault.js","./vault.js?v=1.17.9","./fonts/OFL.txt","./fonts/heebo-medium.ttf","./fonts/heebo.ttf"];
self.addEventListener('install',event=>{
 // Take over right away so push handlers are never left on an old worker waiting for the app to apply the update.
 self.skipWaiting();
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));
});
self.addEventListener('message',event=>{if(event.data==='ACTIVATE')self.skipWaiting()});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(names=>Promise.all(names.filter(name=>name.startsWith(CACHE_PREFIX)&&name!==CACHE).map(name=>caches.delete(name)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url),scope=new URL(self.registration.scope);
 if(event.request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)||url.pathname.endsWith('/version.json')||url.pathname.endsWith('/.app-release.json'))return;
 if(event.request.mode==='navigate'){
  event.respondWith(fetch(event.request,{cache:'no-store'}).then(response=>{if(!response.ok)throw Error('Navigation unavailable');return response}).catch(()=>caches.open(CACHE).then(cache=>cache.match('./index.html'))));
  return;
 }
 event.respondWith(caches.open(CACHE).then(cache=>cache.match(event.request)).then(response=>response||fetch(event.request)));
});
