/* fitness habit service worker
   Rule: the page always comes from the network when there is one, so a new upload shows up on the
   next open. The cache is only a fallback for being offline, and for assets whose URL carries the
   version. Installing must never be able to fail: every install fetch is guarded, and the 79 animated
   GIFs are precached here so a card whose picture was never opened still shows offline. */
const C='fh-v136';
const CORE=['./','./index.html','./manifest.json','./icon-192.png','./icon-512.png',,
  './ab-wheel.gif?v=1','./back-squat.gif?v=1','./band-adduction.gif?v=1','./band-antirotation-chop.gif?v=1','./band-calf.gif?v=1','./band-chest-press.gif?v=1','./band-cross-body-chest-press.gif?v=1','./band-hip-extension.gif?v=1','./band-kneeling-chest-press.gif?v=1','./band-kneeling-shoulder-press.gif?v=1','./band-lateral-walk.gif?v=1','./band-one-arm-kickback.gif?v=1','./band-one-arm-overhead-triceps.gif?v=1','./band-one-arm-twist-row.gif?v=1','./band-rdl.gif?v=1','./band-triceps-extension.gif?v=1','./band-triceps.gif?v=1','./band-upright-row.gif?v=1','./bandrun.gif?v=1','./bike.gif?v=1','./box-drop-landing.gif?v=1','./burpees.gif?v=1','./bw-airbike.gif?v=1','./bw-chinup.gif?v=1','./bw-flutter.gif?v=1','./bw-handstand-pushup.gif?v=1','./bw-kickback.gif?v=1','./bw-lunge.gif?v=1','./bw-tricep-press.gif?v=1','./cable-crossover.gif?v=1','./cable-high-row.gif?v=1','./cable-hip-extension.gif?v=1','./cable-lateral-pulldown.gif?v=1','./cable-lateral.gif?v=1','./cable-low-row.gif?v=1','./cable-rear-delt-row.gif?v=1','./cable-supine-grip-row.gif?v=1','./chest-dips.gif?v=1','./cross-body-situp.gif?v=1','./db-rdl.gif?v=1','./double-calf.gif?v=1','./forearm-finger-curl.gif?v=1','./forearm-rev-wrist.gif?v=1','./full-planche.gif?v=1','./goblet-squat.gif?v=1','./hack-squat.gif?v=1','./heel-touchers.gif?v=1','./highknees.gif?v=1','./inverted-row-close.gif?v=1','./jump-squat-hands-on-hips.gif?v=1','./kneeling-triceps-extension.gif?v=1','./leg-extension.gif?v=1','./leg-press-calf.gif?v=1','./leg-press.gif?v=1','./machine-adduction.gif?v=1','./machine-row.gif?v=1','./pushup-mountain-climber.gif?v=1','./seated-chest-press-chair.gif?v=1','./seated-overhead-triceps-chair.gif?v=1','./side-crunch.gif?v=1','./side-lying-adduction.gif?v=1','./side-lying-leg-raise.gif?v=1','./side-plank-adduction.gif?v=1','./single-leg-rdl.gif?v=1','./slider-mountain-climber.gif?v=1','./squat-to-press.gif?v=1','./st-allfours-quad.gif?v=1','./st-assisted-adductor.gif?v=1','./st-calf.gif?v=1','./st-lying-quad.gif?v=1','./st-quad.gif?v=1','./st-step-calf.gif?v=1','./st-triceps.gif?v=1','./step-up.gif?v=1','./sumo-squat.gif?v=1','./treadmill.gif?v=1','./triceps-dips.gif?v=1','./wall-cross-mountain-climber.gif?v=1','./weighted-crunch.gif?v=1',
  './images.bundle.js?v=2302352f01b1957faec441845cfd94fd-6','./media.bundle.js?v=154d897caa626e50d60ce2fcc75d5133'];

self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const c=await caches.open(C);
    /* one failed request must not abort the install and leave the old worker in charge */
    await Promise.all(CORE.map(u=>c.add(new Request(u,{cache:'reload'})).catch(()=>{})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    const ks=await caches.keys();
    await Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});

async function keep(req,res){ try{ const c=await caches.open(C); await c.put(req,res); }catch(e){} }

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET') return;
  let url; try{ url=new URL(req.url); }catch(err){ return }
  if(url.origin!==self.location.origin) return;

  /* the document: from the cache at once when it is there, refreshed in the background, so a
     second open transfers almost nothing. The refresh means a new upload shows on the next open. */
  if(req.mode==='navigate'){
    e.respondWith((async()=>{
      const hit=(await caches.match(req))||(await caches.match('./index.html'));
      const net=fetch(req.url,{cache:'no-store',credentials:'same-origin'})
        .then(res=>{ if(res&&res.ok) keep(req,res.clone()); return res; })
        .catch(()=>null);
      if(hit){ e.waitUntil(net.then(()=>{})); return hit; }
      const res=await net;
      return res || Response.error();
    })());
    return;
  }

  /* assets whose URL carries ?v= can never go stale: cache first */
  if(url.searchParams.has('v')){
    e.respondWith((async()=>{
      const hit=await caches.match(req);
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
        if(res&&res.ok){ const c=await caches.open(C); await c.put(key,res.clone()); }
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
