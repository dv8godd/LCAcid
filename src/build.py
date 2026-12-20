"""Builds index.html, manifest.webmanifest and sw.js in the parent folder. Run from this folder: python3 build.py [standalone.html]"""
import json,datetime,hashlib,shutil
e=open('engine.js').read();t=open('template.html').read().replace('/*GUIDE*/',open('guide.js').read()).replace('/*ENGINE*/',json.dumps(open('engine.js').read()).replace('</','<\\/'))
v=datetime.date.today().strftime('%Y.%m.%d')+'-'+hashlib.sha1(t.encode()).hexdigest()[:4];t=t.replace('/*VERSION*/',v)
one=t.replace('<!--SITE-->','').replace('/*SITEJS*/','')
import sys
if len(sys.argv)>1:open(sys.argv[1],'w').write(one) # optional: also write a single standalone file
head='<meta name="description" content="LCAcid: a generative acid groovebox for the browser, with 303-style bass lines and classic drum machines, played from a Novation Launch Control XL."><meta name="theme-color" content="#d9d8d1"><link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="icon-192.png"><meta property="og:title" content="LCAcid"><meta property="og:description" content="A generative acid groovebox for the browser: 303-style lines and classic drum machines, played from a Novation Launch Control XL."><meta property="og:type" content="website"><meta property="og:url" content="https://dv8godd.github.io/LCAcid/"><meta property="og:image" content="https://dv8godd.github.io/LCAcid/images/lcacid.png"><meta name="twitter:card" content="summary_large_image">'
js="""let instE=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();instE=e;$('#inst').hidden=false});addEventListener('appinstalled',()=>$('#inst').hidden=true);$('#inst').onclick=async()=>{if(!instE)return;instE.prompt();await instE.userChoice;instE=null;$('#inst').hidden=true};
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready).then(()=>$('#offl').textContent='. Works offline.').catch(()=>{});"""
open('../index.html','w').write(t.replace('<!--SITE-->',head).replace('/*SITEJS*/',js))
open('../manifest.webmanifest','w').write(json.dumps({"name":"LCAcid","short_name":"LCAcid","id":"./","start_url":"./","scope":"./","display":"standalone","background_color":"#d9d8d1","theme_color":"#d9d8d1","description":"A generative acid groovebox played from a Novation Launch Control XL.","categories":["music"],"icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png"},{"src":"icon-512.png","sizes":"512x512","type":"image/png"},{"src":"icon-maskable.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]},indent=1))
open('../sw.js','w').write("""/* newest version when online, last good copy when offline or on a slow connection */
const C='lcacid',F=['./','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{const q=e.request;if(q.method!=='GET'||new URL(q.url).origin!==location.origin)return;
 e.respondWith((async()=>{const c=await caches.open(C),old=await c.match(q,{ignoreSearch:true});
  const net=fetch(q,{cache:'no-cache'}).then(r=>{if(r.ok)c.put(q,r.clone());return r});e.waitUntil(net.catch(()=>{}));
  if(!old)return net;return Promise.race([net.then(r=>r.ok?r:old),new Promise(k=>setTimeout(()=>k(old),3000))]).catch(()=>old)})())});
""")
print(v)
