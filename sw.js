const CACHE="nanded-help-v15";
const ASSETS=["./","./index.html","./directory.html","./manifest.webmanifest","./styles.css","./theme.css","./responsive.css","./ui.js","./book.html","./register.html","./admin.html","./privacy.html","./terms.html","./claim.html","./business.html","./robots.txt","./assets/nanded-help-mark.svg","./assets/nanded-help-header-clean.png","./assets/nanded-help-hero-optimized.gif"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 const request=event.request;
 const url=new URL(request.url);
 if(request.method!=="GET"||url.origin!==location.origin||url.pathname.includes("/api/"))return;
 // Always check the network first for HTML navigations so admin and form updates appear after deployment.
 if(request.mode==="navigate"||request.destination==="document"){
  event.respondWith(fetch(request).then(response=>{
   if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}
   return response;
  }).catch(()=>caches.match(request).then(cached=>cached||caches.match("./index.html"))));
  return;
 }
 event.respondWith(caches.match(request).then(cached=>cached||fetch(request).then(response=>{
  if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}
  return response;
 }).catch(()=>caches.match("./index.html"))));
});
