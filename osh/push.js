// Device-side push setup. Inert until VAPID_PUBLIC is set and the user turns notifications on.
import {github} from './sync.js?v=1.17.60';
import {b64,unb64} from './vault.js?v=1.17.60';

// Public application server key. Empty keeps the whole feature hidden.
export const VAPID_PUBLIC='BP983-RdOHW6FfZnzKtsLqfiHHDJP0J4owkd1187rhMqFua5j0TWqHoY9_g8GDckE0mXdNu26bSuWx0BMdMK66E';
const DB='osh-push',STORE='config',KEY='current';
const userOf=connection=>connection?.path?.match(/^data\/users\/([^/]+)\//)?.[1]||'';
export const supported=()=>typeof navigator!=='undefined'&&'serviceWorker' in navigator&&typeof PushManager!=='undefined'&&typeof Notification!=='undefined';
export const configured=()=>Boolean(VAPID_PUBLIC);
export const available=connection=>supported()&&configured()&&Boolean(connection?.token&&userOf(connection));

function idb(mode,op){return new Promise((resolve,reject)=>{
 const open=indexedDB.open(DB,1);
 open.onupgradeneeded=()=>open.result.createObjectStore(STORE);
 open.onerror=()=>reject(open.error);
 open.onsuccess=()=>{const db=open.result,tx=db.transaction(STORE,mode),request=op(tx.objectStore(STORE));
  tx.oncomplete=()=>{db.close();resolve(request.result)};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error)}};
})}
const applicationKey=text=>Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const encode=value=>b64(new TextEncoder().encode(JSON.stringify(value,null,1)+'\n'));
const decode=file=>JSON.parse(new TextDecoder().decode(unb64(file.content.replace(/\s/g,''))));
const filePath=(connection,name)=>`/contents/data/users/${userOf(connection)}/${name}`;
const DEFAULT={version:1,enabled:true,hour:8,subscriptions:[],lastSent:''};

export async function sealToken(deviceKey,token){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return {iv:b64(iv),body:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},deviceKey,new TextEncoder().encode(token)))};
}
// Read, change and write push.json, retrying when another device wrote first.
async function updateSettings(connection,change){
 for(let attempt=0;attempt<3;attempt++){
  const file=await github(connection,filePath(connection,'push.json'),{cache:'no-store'}),current=file?{...DEFAULT,...decode(file)}:{...DEFAULT};
  const next=change(current);
  try{
   const written=await github(connection,filePath(connection,'push.json'),{method:'PUT',body:JSON.stringify({message:'Osh notification settings',content:encode(next),...(file?{sha:file.sha}:{})})});
   if(!written?.content?.sha)throw Error('לא התקבל אישור לשמירת ההתראות');
   return next;
  }catch(error){if(attempt===2||(error.status!==409&&error.status!==422))throw error}
 }
}
export async function status(connection){
 if(!supported())return {supported:false};
 const saved=await idb('readonly',store=>store.get(KEY)).catch(()=>null);
 const registration=await navigator.serviceWorker.getRegistration();
 const subscription=await registration?.pushManager.getSubscription();
 const matched=saved&&subscription&&saved.user===userOf(connection)&&saved.repo===connection?.repo;
 const file=matched&&connection?.token?await github(connection,filePath(connection,'push.json'),{cache:'no-store'}):null;
 const remote=file?decode(file):null;
 const enabled=Boolean(remote?.enabled&&remote.subscriptions?.some(s=>s.endpoint===subscription.endpoint));
 return {supported:true,permission:Notification.permission,enabled,hour:remote?.hour??8};
}
export async function enable(connection,hour){
 if(!available(connection))throw Error('התראות זמינות רק לחשבון מחובר');
 const permission=await Notification.requestPermission();
 if(permission!=='granted')throw Error('ההרשאה להתראות לא אושרה. אפשר לשנות אותה בהגדרות המכשיר.');
 const registration=await navigator.serviceWorker.ready;
 const subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:applicationKey(VAPID_PUBLIC)});
 const json=subscription.toJSON();
 const deviceKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const tokenBox=await sealToken(deviceKey,connection.token);
 await idb('readwrite',store=>store.put({deviceKey,tokenBox,repo:connection.repo,user:userOf(connection)},KEY));
 await updateSettings(connection,current=>({...current,enabled:true,hour:hour??current.hour,subscriptions:[...current.subscriptions.filter(s=>s.endpoint!==json.endpoint),{endpoint:json.endpoint,keys:json.keys,added:new Date().toISOString()}]}));
}
export async function disable(connection){
 const registration=await navigator.serviceWorker.getRegistration(),subscription=await registration?.pushManager.getSubscription();
 const endpoint=subscription?.endpoint;
 await subscription?.unsubscribe().catch(()=>{});
 await idb('readwrite',store=>store.delete(KEY)).catch(()=>{});
 if(endpoint&&connection?.token)await updateSettings(connection,current=>({...current,subscriptions:current.subscriptions.filter(s=>s.endpoint!==endpoint)})).catch(()=>{});
}
export async function setHour(connection,hour){
 const value=Number(hour);
 if(!Number.isInteger(value)||value<0||value>23)throw Error('יש לבחור שעת התראה תקינה');
 await updateSettings(connection,current=>({...current,hour:value}));
}
// Keeps the sealed token in step with the app's connection after it changes.
export async function refreshToken(connection){
 const saved=await idb('readonly',store=>store.get(KEY)).catch(()=>null);
 if(!saved)return;
 if(!connection?.token||userOf(connection)!==saved.user)return disable(connection);
 const next={...saved,tokenBox:await sealToken(saved.deviceKey,connection.token),repo:connection.repo};
 await idb('readwrite',store=>store.put(next,KEY));
}
// Asks the repository workflow to send a test notification to this account.
export async function sendTest(connection){
 const name=`${Date.now()}-test.json`;
 await github(connection,filePath(connection,'intents/'+name),{method:'PUT',body:JSON.stringify({message:'Osh notification test',content:encode({action:'test',requestedAt:new Date().toISOString()})})});
}
