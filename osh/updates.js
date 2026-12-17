// Check the published version independently of the service-worker cache.
export function startUpdates({version,isSafe,save,onStatus=()=>{}}){
  let registration,pending=null,checking=null,applying=false,lastInput=0,manualRequested=false,applyFailed=false;
  const report=(phase,latest=version)=>onStatus({phase,version:latest});
  const newer=candidate=>{
    if(!/^\d+\.\d+\.\d+$/.test(candidate||''))return false;
    const a=candidate.split('.').map(Number),b=version.split('.').map(Number);
    for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];
    return false;
  };
  const safe=()=>!document.hidden&&navigator.onLine&&Date.now()-lastInput>5000&&isSafe(manualRequested);
  async function apply(){
    if(!pending||applying||applyFailed||!navigator.onLine)return;
    if(registration?.installing||!safe()){report('waiting',pending);return;}
    applying=true;
    report('applying',pending);
    try{
      await save();
      if(!safe())return;
      if(registration?.waiting){
        await new Promise(resolve=>{
          const done=()=>{clearTimeout(timer);navigator.serviceWorker.removeEventListener('controllerchange',done);resolve()};
          const timer=setTimeout(done,5000);
          navigator.serviceWorker.addEventListener('controllerchange',done);
          registration.waiting.postMessage('ACTIVATE');
        });
        await save();
        if(!safe())return;
      }
      const url=new URL(location.href);url.searchParams.set('v',pending);
      location.replace(url.href);
    }catch{
      applyFailed=true;
      report('error');
    }finally{
      applying=false;
    }
  }
  function check({manual=false}={}){
    if(!navigator.onLine){report('offline');return;}
    if(document.hidden||applying)return checking;
    if(manual)manualRequested=true;
    if(checking)return checking;
    applyFailed=false;
    report('checking');
    checking=(async()=>{
      try{
        const options={cache:'no-store',signal:AbortSignal.timeout(12000)};
        const url=new URL('./version.json',location.href);url.searchParams.set('check',Date.now());
        const response=await fetch(url,options);
        if(!response.ok)throw Error('Version unavailable');
        const {version:latest}=await response.json();
        if(!/^\d+\.\d+\.\d+$/.test(latest||''))throw Error('Invalid version');
        if(newer(latest)){
          // Verify that the HTML has caught up before reloading.
          const indexURL=new URL('./index.html',location.href);indexURL.searchParams.set('update',latest);
          const index=await fetch(indexURL,options);
          if(!index.ok||!(await index.text()).includes(`./app.js?v=${latest}`))throw Error('Deployment incomplete');
          pending=latest;
        }
        await registration?.update().catch(()=>{});
        if(pending)await apply();
        else{manualRequested=false;report('current');}
      }catch{
        report(navigator.onLine?'error':'offline');
      }finally{
        checking=null;
      }
    })();
    return checking;
  }
  document.addEventListener('input',()=>{lastInput=Date.now()});
  if('serviceWorker'in navigator){
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>{
      registration=r;
      r.addEventListener('updatefound',()=>{
        r.installing?.addEventListener('statechange',()=>{if(r.waiting)check()});
      });
      check();
    }).catch(()=>{});
    navigator.serviceWorker.addEventListener('controllerchange',()=>{check()});
  }
  window.addEventListener('focus',check);
  window.addEventListener('online',check);
  window.addEventListener('offline',()=>{report('offline')});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
  setInterval(check,60000);
  setInterval(()=>{if(!checking)apply()},1000);
  check();
  return check;
}
