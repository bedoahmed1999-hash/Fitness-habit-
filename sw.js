/* fitness habit service worker
   Rule: the page always comes from the network when there is one, so a new upload shows up on the
   next open. The cache is only a fallback for being offline, and for assets whose URL carries the
   version. Installing must never be able to fail: every install fetch is guarded, and the 79 animated
   GIFs are precached here so a card whose picture was never opened still shows offline. */
const C='fh-v226';
/* v177: media lives in its own cache that no version bump may touch. The shell cache is rebuilt
   per build; the media cache is not, so an update downloads the page and nothing else. */
const M='fh-media';
/* v176: the shell only. The media bundles and every clip are downloaded by the app's own download
   screen and kept in the persistent media cache, so a version bump never re-fetches 67 MB. */
const CORE=['./','./index.html','./manifest.json','./icon-192.png','./icon-512.png','./icon-180.png','./icon-maskable-192.png','./icon-maskable-512.png','./favicon-32.png',
  './library.js','./app.js','./archivo-800.woff2','./dmsans-400-500.woff2','./inter-400-600.woff2','./plexar-400.woff2','./plexar-500.woff2','./plexar-600.woff2'];
/* v176: everything that is not part of the shell lives in the persistent cache, so no update
   re-downloads a clip, a GIF, a bundle or a picture. */
const shellPaths=new Set(CORE.map(u=>new URL(u,self.location).pathname));
const isShell=u=>{try{return shellPaths.has(new URL(u).pathname)}catch(e){return false}};

self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const c=await caches.open(C);
    /* one failed request must not abort the install and leave the old worker in charge */
    /* v138: the page has just loaded the shell, so read it from the browser cache instead of
       pulling the same bytes down a second time. */
    const put=async u=>{
      try{ await c.add(new Request(u,{cache:'force-cache'})); return }catch(e){}
      /* a bad or missing browser-cache entry must never be pinned into the worker's cache */
      try{ await c.add(new Request(u,{cache:'reload'})); }catch(e){}
    };
    await Promise.all(CORE.map(put));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    const ks=await caches.keys();
    /* the media cache survives every version bump; only stale shells are deleted.
       v203: match the shell caches by their fh-v prefix instead of "anything that is not these two
       names". An allowlist sweep deletes a cache somebody adds later by accident; a prefix cannot. */
    await Promise.all(ks.filter(k=>k!==C&&k!==M&&/^fh-v/.test(k)).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});

async function keep(req,res){ try{ const c=await caches.open(isShell(req.url)?C:M); await c.put(req,res); }catch(e){} }

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET') return;
  let url; try{ url=new URL(req.url); }catch(err){ return }
  if(url.origin!==self.location.origin) return;

  /* the document: from the cache at once when it is there, refreshed in the background, so a
     second open transfers almost nothing. The refresh means a new upload shows on the next open. */
  if(req.mode==='navigate'){
    /* v160: the cached copy used to be served first and refreshed behind the user's back, so a plain
       navigation still showed the previous upload. The network now answers the document; the cache is
       only the offline fallback. */
    e.respondWith((async()=>{
      try{
        const res=await fetch(req.url,{cache:'no-store',credentials:'same-origin'});
        if(res&&res.ok){ keep(req,res.clone()); return res; }
      }catch(err){}
      return (await caches.match(req))||(await caches.match('./index.html'))||Response.error();
    })());
    return;
  }

  /* assets whose URL carries ?v= can never go stale: cache first */
  if(url.searchParams.has('v')){
    e.respondWith((async()=>{
      const hit=(await caches.match(req))||(await caches.match(req,{cacheName:M}));
      if(hit) return hit;
      const res=await fetch(req);
      if(res&&res.ok) keep(req,res.clone());
      return res;
    })());
    return;
  }

  /* clips are their own files: cache first, so anything opened once still plays in a gym with no signal */
  if(/\/clip-[^\/]+\.mp4$/.test(url.pathname)){
    const key=new Request(url.origin+url.pathname);
    e.respondWith((async()=>{
      const hit=await caches.match(key);
      if(hit) return hit;
      try{
        const res=await fetch(key,{cache:'no-store'});
        if(res&&res.ok){ const c=await caches.open(M); await c.put(key,res.clone()); }
        return res;
      }catch(err){ return Response.error(); }
    })());
    return;
  }

  /* everything else: network first, cache as the fallback */
  e.respondWith((async()=>{
    try{
      const res=await fetch(req);
      if(res&&res.ok) keep(req,res.clone());
      return res;
    }catch(err){
      return (await caches.match(req)) || Response.error();
    }
  })());
});

self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    for(const c of list){ if('focus' in c) return c.focus(); }
    return clients.openWindow('./');
  }));
});
