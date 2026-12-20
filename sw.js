/* newest version when online, last good copy when offline or on a slow connection */
const C='lcacid',F=['./','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{const q=e.request;if(q.method!=='GET'||new URL(q.url).origin!==location.origin)return;
 e.respondWith((async()=>{const c=await caches.open(C),old=await c.match(q,{ignoreSearch:true});
  const net=fetch(q,{cache:'no-cache'}).then(r=>{if(r.ok)c.put(q,r.clone());return r});e.waitUntil(net.catch(()=>{}));
  if(!old)return net;return Promise.race([net.then(r=>r.ok?r:old),new Promise(k=>setTimeout(()=>k(old),3000))]).catch(()=>old)})())});
