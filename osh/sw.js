importScripts('./push-core.js?v=1.17.62','./push-sw.js?v=1.17.62');
const CACHE_PREFIX='apps-osh-';
const CACHE=CACHE_PREFIX+'1.17.62';
const FILES=["./","./amounts.js","./amounts.js?v=1.17.62","./app.js","./app.js?v=1.17.62","./apple-touch-icon.png","./apple-touch-icon.png?v=1.17.62","./badge-96.png","./badge-96.png?v=1.17.62","./bank-reader.js","./bank-reader.js?v=1.17.62","./bank.js","./bank.js?v=1.17.62","./cards.css","./cards.css?v=1.17.62","./cards.html","./cards.js","./cards.js?v=1.17.62","./defaults.js","./defaults.js?v=1.17.62","./icon-192.png","./icon-192.png?v=1.17.62","./icon-512.png","./icon-512.png?v=1.17.62","./icon.svg","./icon.svg?v=1.17.62","./index.html","./logo.svg","./logo.svg?v=1.17.62","./manifest.webmanifest","./maskable-512.png","./maskable-512.png?v=1.17.62","./model.js","./model.js?v=1.17.62","./push-core.js","./push-core.js?v=1.17.62","./push-sw.js","./push-sw.js?v=1.17.62","./push.js","./push.js?v=1.17.62","./repos.js","./repos.js?v=1.17.62","./session.js","./session.js?v=1.17.62","./sheetjs-0.20.3.min.js","./sheetjs-0.20.3.min.js?v=1.17.62","./sheetjs-LICENSE.txt","./styles.css","./styles.css?v=1.17.62","./sync.js","./sync.js?v=1.17.62","./updates.js","./updates.js?v=1.17.62","./vault.js","./vault.js?v=1.17.62","./xlsx.js","./xlsx.js?v=1.17.62","./fonts/OFL.txt","./fonts/Rubik-OFL.txt","./fonts/heebo-medium.ttf","./fonts/heebo.ttf","./fonts/rubik-hebrew-wght-normal.woff2","./fonts/rubik-latin-wght-normal.woff2"];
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
  event.respondWith(fetch(event.request,{cache:'no-store'}).then(response=>{if(!response.ok)throw Error('Navigation unavailable');return response}).catch(()=>caches.open(CACHE).then(cache=>cache.match(url.pathname===scope.pathname+'cards.html'?'./cards.html':'./index.html'))));
  return;
 }
 event.respondWith(caches.open(CACHE).then(cache=>cache.match(event.request)).then(response=>response||fetch(event.request)));
});
