// © 2026 FreeRide (github.com/rodriguesdbg). Alle Rechte vorbehalten. All rights reserved.
// CACHE und Prüfsumme setzt build.py aus dem Inhalt des Pakets.
const CACHE='freeride-11.0-d58cecc7d8c6'; const ASSETS=['./','./index.html','./manifest.webmanifest','./logo-180.png','./logo-192.png','./logo-512.png','./logo.svg'];
const SHELL_SHA256 = 'ed208e318b07ae5504edf6f807d4d1aabc0ee0652ae64e02f7503b40af89d613';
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
// Start und Symbole kommen sofort aus dem geprüften Paket, ohne auf das Netz zu warten.
// Neue Versionen bringt allein ein neuer Worker mit; der Browser sucht ihn bei jedem Aufruf im Hintergrund.
const SHELL=['./','./index.html'].map(path=>new URL(path,self.registration.scope).pathname);
self.addEventListener('fetch',event=>{
 const {request}=event,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 const cached=path=>caches.match(path,{cacheName:CACHE});
 if(request.mode==='navigate')
  event.respondWith(SHELL.includes(url.pathname)
   ?cached('./index.html').then(hit=>hit??fetch(request))
   :fetch(request).catch(()=>cached('./index.html')));
 else if(ASSETS.some(path=>new URL(path,self.registration.scope).href===request.url))
  event.respondWith(cached(request).then(hit=>hit??fetch(request)));
});
// Eine andere App teilt etwas mit FreeRide (Manifest: share_target). Die Dateien warten im eigenen Cache "geteilt", bis die Seite
// sie abholt (src/js/10-sync-inbox.js); eine neue Version räumt ihn nicht ab.
// Android zeigt die geteilte Adresse im offenen Fenster an. Fährt dort jemand, darf das die Seite nicht neu laden: Auf 204 bleibt
// jeder Browser, wo er ist. Wer nicht antwortet, gilt als fahrend.
const SHARE=new URL('./teilen',self.registration.scope).href;
const riding=client=>new Promise(resolve=>{
 const {port1,port2}=new MessageChannel(),timer=setTimeout(()=>resolve(true),1500);
 port1.onmessage=({data})=>{clearTimeout(timer);resolve(data.riding!==false);};
 client.postMessage('freeride:geteilt',[port2]);
});
async function receive(request){
 const form=await request.formData(),cache=await caches.open('geteilt'),stamp=Date.now();
 const files=form.getAll('files').filter(file=>file.size),text=['title','text','url'].map(name=>form.get(name)||'').join(' ').trim();
 const keep=(n,body,name)=>cache.put(new URL('./geteilt/'+stamp+'-'+n,self.registration.scope),new Response(body,{headers:{'x-name':encodeURIComponent(name)}}));
 for(const [n,file] of files.entries())await keep(n,file,file.name||'Datei');
 if(text&&!files.length)await keep('text',text,'');
 const open=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(client=>client.url.startsWith(self.registration.scope));
 if((await Promise.all(open.map(riding))).includes(true))return new Response(null,{status:204});
 return Response.redirect(self.registration.scope,303);
}
self.addEventListener('fetch',event=>{
 if(event.request.method==='POST'&&event.request.url===SHARE)event.respondWith(receive(event.request).catch(()=>Response.redirect(self.registration.scope+'?geteilt=nein',303)));
});
// Die Seite bittet nur im Leerlauf um die Übernahme (src/js/14-app-update.js). Weitere offene Fenster
// verhindern sie: Dort könnte eine Fahrt laufen.
self.addEventListener('message',event=>{
 if(event.data!=='freeride:uebernehmen')return;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
  if(!list.some(client=>client.id!==event.source?.id&&client.url.startsWith(self.registration.scope)))return self.skipWaiting();
 }));
});
