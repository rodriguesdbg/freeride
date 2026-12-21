const CACHE='freeride-10.4.77'; const ASSETS=['./','./index.html','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png','./icon.svg'];
const SHELL_SHA256 = 'c681ef556a9cce564aaa13748f825998926e50ea28f6645a5fda9bd381f4bd60';
async function installRelease(){
 // Verify the complete download before touching CacheStorage. A failed
 // installation never deletes a cache or writes to an existing one.
 if(await caches.has(CACHE))throw Error('FreeRide release cache already exists');
 const requests=ASSETS.map(path=>new Request(new URL(path,self.registration.scope),
   {cache:'reload',mode:'same-origin'}));
 const assets=await Promise.all(requests.map(async (request,index)=>{
  const response=await fetch(request);
  if(!response.ok)throw Error('FreeRide release assets unavailable');
  // Drain a clone immediately: fetch() resolves at headers, and leaving
  // several bodies unread can exhaust the origin's connection pool.
  const bytes=await response.clone().arrayBuffer();
  return {response,shell:ASSETS[index]==='./index.html'?bytes:null};
 }));
 const shell=assets[ASSETS.indexOf('./index.html')].shell;
 const digest=await crypto.subtle.digest('SHA-256',shell);
 const actual=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
 if(actual!==SHELL_SHA256)throw Error('FreeRide release shell mismatch');
 // Check again after network IO. If a partial write itself fails, leave
 // the old active worker/cache alone; a later release owns a fresh ID.
 if(await caches.has(CACHE))throw Error('FreeRide release cache already exists');
 const cache=await caches.open(CACHE);
 if((await cache.keys()).length)throw Error('FreeRide release cache is not empty');
 await Promise.all(requests.map((request,index)=>cache.put(request,assets[index].response)));
}
self.addEventListener('install',event=>event.waitUntil(installRelease()));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('freeride-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('./index.html',{cacheName:CACHE})));return}if(ASSETS.some(x=>new URL(x,self.registration.scope).href===e.request.url))e.respondWith(fetch(e.request).catch(()=>caches.match(e.request,{cacheName:CACHE})));});
