import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {registry,readAsset,digest,filesBelow,releaseName,escapeHTML} from './assets.mjs';
export function buildSite(root=process.cwd()){
 const apps=registry(root),output=path.join(root,'.site');fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output);
 const published=[];
 for(const app of apps){
  const folder=path.join(root,app.slug);if(!fs.existsSync(folder))continue;
  if(fs.lstatSync(folder).isSymbolicLink())throw Error('App folder must not be a symlink');
  if(filesBelow(folder).every(f=>f==='.gitkeep'))continue;
  const release=JSON.parse(fs.readFileSync(path.join(folder,releaseName),'utf8'));
  if(release.schema!==1||release.app!==app.slug||typeof release.version!=='string'||!release.files||!Object.hasOwn(release.files,'index.html'))throw Error('Invalid app release: '+app.slug);
  const expected=new Set([...Object.keys(release.files),releaseName]);for(const name of filesBelow(folder))if(name!=='.dev'&&!name.startsWith('.dev/')&&!expected.has(name))throw Error('Unlisted file in public app folder: '+app.slug+'/'+name);
  for(const [name,hash] of Object.entries(release.files)){const bytes=readAsset(folder,name);if(digest(bytes)!==hash)throw Error('Asset checksum mismatch: '+app.slug+'/'+name);const dest=path.join(output,app.slug,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,bytes)}
  fs.copyFileSync(path.join(folder,releaseName),path.join(output,app.slug,releaseName));published.push({...app,version:release.version});
 }
 const details={osh:['ניהול הכסף החודשי','₪','icon.svg'],mmp:['מחשבונים לתכנון פיננסי','↗','icon.svg'],homestock:['מלאי ורשימות לבית','⌂','icons/icon.svg'],'italy-trip':['תכנון הטיול לאיטליה','✳','assets/italy-mark.svg']};
 const rows=apps.map(a=>{const active=published.find(p=>p.slug===a.slug),[description,symbol,icon]=details[a.slug]||['','•'];const image=active&&icon&&fs.existsSync(path.join(output,a.slug,icon))?`<img src="./${a.slug}/${icon}?v=${encodeURIComponent(active.version)}" alt="" width="58" height="58">`:symbol;const content=`<span class="app-icon ${escapeHTML(a.slug)}" aria-hidden="true">${image}</span><span class="app-info"><strong dir="ltr">${escapeHTML(a.name)}</strong><span>${description}</span></span><span class="app-end">${active?`<small dir="ltr">v${escapeHTML(active.version)}</small><span class="arrow" aria-hidden="true">↖</span>`:'<small lang="en">Not published here yet</small>'}</span>`;return `<li>${active?`<a class="app" href="./${a.slug}/">${content}</a>`:`<div class="app unavailable">${content}</div>`}</li>`}).join('');
 fs.writeFileSync(path.join(output,'favicon.svg'),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="17" fill="#1c3443"/><g transform="rotate(-8 32 32)"><rect x="11" y="11" width="19" height="19" rx="5" fill="#b7ceda"/><rect x="34" y="11" width="19" height="19" rx="5" fill="#7aa0b2"/><rect x="11" y="34" width="19" height="19" rx="5" fill="#d2b68c"/><rect x="34" y="34" width="19" height="19" rx="5" fill="#98b9a3"/></g></svg>`);
 fs.writeFileSync(path.join(output,'index.html'),`<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#edf2f5"><meta name="description" content="כל האפליקציות שלי במקום אחד"><link rel="icon" type="image/svg+xml" href="./favicon.svg"><title>Apps — האפליקציות שלי</title><style>
 :root{color-scheme:light; font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#1c3443;background:#edf2f5}*{box-sizing:border-box}body{margin:0;min-height:100vh}main{width:min(100% - 40px,840px);margin:auto;padding:clamp(48px,9vh,96px) 0 64px}.intro{display:flex;align-items:end;justify-content:space-between;gap:24px;margin-bottom:38px}.brand{display:inline-block;color:#476c80;font-size:15px;font-weight:750;letter-spacing:.02em}h1{font-size:clamp(38px,6vw,58px);line-height:1.15;letter-spacing:-.04em;margin:12px 0 10px}p{color:#526c7a;margin:0;line-height:1.6;font-size:17px}.intro-mark{width:76px;height:76px;display:grid;grid-template-columns:repeat(2,1fr);gap:5px;transform:rotate(-8deg);flex:none}.intro-mark span{border-radius:10px;background:#b7ceda}.intro-mark span:nth-child(2){background:#7aa0b2}.intro-mark span:nth-child(3){background:#d2b68c}.intro-mark span:nth-child(4){background:#98b9a3}ul{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.app{min-height:150px;display:flex;align-items:center;gap:18px;padding:24px;background:#fff;border:1px solid #d9e3e8;border-radius:20px;color:inherit;text-decoration:none;transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease}.app:hover{transform:translateY(-3px);border-color:#9ab8c8;box-shadow:0 12px 30px #25495c12}.app:focus-visible{outline:3px solid #276789;outline-offset:4px}.app-icon{display:grid;place-items:center;flex:none;width:58px;height:58px;border-radius:17px;font-size:28px;font-weight:700;color:#315a72;background:#dcecf4}.mmp{color:#4b5634;background:#e9efd9}.homestock{color:#855836;background:#f7e7d4}.italy-trip{color:#356957;background:#dcefe4}.app-info{display:grid;gap:6px;min-width:0}.app-info strong{font-size:22px;line-height:1.2;text-align:right}.app-info>span{font-size:14px;line-height:1.5;color:#5a707c}.app-end{margin-inline-start:auto;align-self:stretch;display:flex;flex-direction:column;align-items:end;justify-content:space-between;gap:12px;color:#728994}.app-end small{font-size:12px;white-space:nowrap}.arrow{font-size:22px;color:#466d80}.unavailable{opacity:.65}.unavailable .app-end small{white-space:normal;text-align:left}footer{margin-top:36px;color:#738994;font-size:13px}@media(max-width:600px){main{width:min(100% - 32px,480px);padding-top:48px}.intro{margin-bottom:28px}.intro-mark{width:58px;height:58px}.intro-mark span{border-radius:8px}ul{grid-template-columns:1fr;gap:10px}.app{min-height:105px;padding:19px}.app-icon{width:52px;height:52px}.app-info strong{font-size:20px}}@media(prefers-reduced-motion:reduce){.app{transition:none}}
 .app-icon img{display:block;width:100%;height:100%;border-radius:inherit;object-fit:contain}
 </style></head><body><main><header class="intro"><div><span class="brand" dir="ltr">Apps</span><h1>הכול במקום אחד.</h1><p>בחרו אפליקציה כדי להתחיל.</p></div><div class="intro-mark" aria-hidden="true"><span></span><span></span><span></span><span></span></div></header><nav aria-label="האפליקציות שלי"><ul>${rows}</ul></nav><footer>האפליקציות שלי</footer></main></body></html>`);
 // A dedicated sibling scope keeps the launcher from capturing app installs.
 const launcher=path.join(output,'portal');
 fs.mkdirSync(launcher);
 for(const name of ['icon-192.png','icon-512.png','manifest.webmanifest','sw.js']){
  fs.copyFileSync(new URL('./portal/'+name,import.meta.url),path.join(launcher,name));
 }
 const entry=path.join(output,'index.html');
 const html=fs.readFileSync(entry,'utf8');
 const portal=html.replaceAll('href="./','href="../').replaceAll('src="./','src="../')
  .replace('</head>',`<link rel="manifest" href="./manifest.webmanifest">
<link rel="apple-touch-icon" href="./icon-192.png">
<script>
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.error);
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  const button=document.getElementById('install');
  button.hidden=false;
  button.onclick=async()=>{button.hidden=true;await event.prompt();};
});
window.addEventListener('appinstalled',()=>{document.getElementById('install').hidden=true;});
</script></head>`)
  .replace('<footer>',`<footer><button hidden id="install" style="background:#1c3443;color:white;border:none;border-radius:12px;padding:12px 20px;font:inherit;cursor:pointer">התקנת Apps</button> `);
 fs.writeFileSync(path.join(launcher,'index.html'),portal);
 fs.writeFileSync(entry,html.replace('<title>',`<script>location.replace('./portal/'+location.search+location.hash)</script><title>`));
 fs.writeFileSync(path.join(output,'.nojekyll'),'');return published;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){try{const apps=buildSite();console.log('Built shared site with '+apps.length+' published app(s)')}catch(error){console.error(error.message);process.exitCode=1}}
