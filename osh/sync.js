import {copy,empty,merge,validate,today,dateFor} from './model.js?v=1.17.45';
import {b64,open,accountBackup,read,newRepositoryVault,openRepositoryVault,storeRepositorySession} from './vault.js?v=1.17.45';
export async function github(config,path,options={}){if(!/^[\w.-]+\/[\w.-]+$/.test(config.repo))throw Error('יש להזין מאגר בתבנית owner/repository');const url=`https://api.github.com/repos/${canonicalRepo(config.repo)}${path}`;const r=await fetch(url,{...options,headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${config.token}`,'X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json',...options.headers},signal:AbortSignal.timeout(20000)});if(r.status===404&&path.startsWith('/contents/'))return null;if(!r.ok){const error=Error(r.status===409||r.status===422?'הגיבוי השתנה במכשיר אחר. יש לסנכרן שוב':r.status===401||r.status===403?'אין הרשאה למאגר. יש לבדוק את החיבור ל־GitHub':`GitHub: ${r.status}`);error.status=r.status;throw error;}return r.status===204?null:r.json()}
export async function verify(config){const repo=await github(config,'');if(!repo.private)throw Error('לנתונים פיננסיים נדרש מאגר פרטי');return repo}
import {DEFAULT_REPO,LEGACY_REPO,canonicalRepo} from './repos.js?v=1.17.45';
export {DEFAULT_REPO,LEGACY_REPO,canonicalRepo};
export function userPath(user='aviraz'){if(!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(user))throw Error('מזהה המשתמש יכול להכיל אותיות באנגלית, מספרים, מקף וקו תחתון');return `data/users/${user}/osh-vault.json`}
export function storagePath(config){const path=config.path||(canonicalRepo(config.repo).toLowerCase()===DEFAULT_REPO.toLowerCase()?userPath():'osh-vault.json');if(path!=='osh-vault.json'&&!/^data\/users\/[a-z0-9][a-z0-9_-]{0,63}\/osh-vault\.json$/.test(path))throw Error('נתיב קובץ הנתונים אינו תקין');return path}
const contentsPath=config=>'/contents/'+storagePath(config).split('/').map(encodeURIComponent).join('/');
async function readFile(config){const file=await github(config,contentsPath(config));if(!file)return null;const raw=atob(file.content.replace(/\s/g,''));return {sha:file.sha,box:JSON.parse(new TextDecoder().decode(Uint8Array.from(raw,c=>c.charCodeAt(0))))}}
export async function readRemote(config){
 const remote=await readFile(config);if(!remote||remote.box.format!=='osh-sync-moved-v1')return remote;
 const destination=remote.box.destination;
 // A migration marker can only redirect this legacy repo to its private successor.
 if(canonicalRepo(config.repo)!==LEGACY_REPO||typeof destination?.repo!=='string'||canonicalRepo(destination.repo)!==DEFAULT_REPO||!destination.path||!remote.box.id)throw Error('הפניית הסנכרון אינה תקינה');
 const connection={...config,repo:DEFAULT_REPO,path:destination.path};storagePath(connection);
 try{await verify(connection)}catch{throw Error('הנתונים הועברו למאגר Osh-priv הפרטי. יש להוסיף לאסימון GitHub הרשאת Contents: Read and write למאגר Osh-priv בהגדרות GitHub. הנתונים במכשיר נשמרו.')}
 const moved=await readFile(connection);
 if(!moved||moved.box.id!==remote.box.id||moved.box.format==='osh-sync-moved-v1')throw Error('לא ניתן לאמת את הנתונים במאגר החדש. הסנכרון נעצר ללא שינוי נתונים.');
 return {...moved,connection};
}
function content(value){return b64(new TextEncoder().encode(JSON.stringify(value)))}
// Older installations can still update the legacy snapshot during rollout.
 // A separate key file keeps their writes from removing token-based access.
export const repositoryKeyPath=config=>contentsPath(config).replace(/osh-vault\.json$/,'osh-key.json');
function accountConfig(user,token){
 if(!token)throw Error('יש להזין אסימון GitHub');
 return {repo:DEFAULT_REPO,path:userPath(user),token};
}
export async function signIn(user,token){
 const config=accountConfig(user,token);
 const [,remote,keyResult]=await Promise.all([
  verify(config),
  readRemote(config),
  github(config,repositoryKeyPath(config)).then(file=>({file}),error=>({error}))
 ]);
 if(!remote)throw Error('לא נמצא חשבון בשם הזה. אפשר לבחור בהרשמה כדי לפתוח חשבון.');
 const local=read();
 if(!remote.box.repositoryKey&&keyResult.error)throw keyResult.error;
 const file=remote.box.repositoryKey?null:keyResult.file;
 const record=file?JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content),c=>c.charCodeAt(0)))):null;
 const encodedKey=remote.box.repositoryKey||(record?.id===remote.box.id&&record.key);
 if(!encodedKey)throw Error('הכספת הקיימת עדיין לא הועברה לכניסה עם אסימון');
 let session=await openRepositoryVault(remote.box,encodedKey);
 if(local&&local.id!==session.data.id)throw Error('במכשיר שמורה כספת אחרת. הכניסה נעצרה כדי לשמור עליה');
 if(local)session=await openRepositoryVault(local,encodedKey);
 else session.data.syncBase=copy(session.data);
 if(JSON.stringify(read())!==JSON.stringify(local))throw Error('הכספת במכשיר השתנתה. יש לנסות שוב.');
 session.data.connection=config;
 storeRepositorySession(session);
 return session;
}
export async function register(user,token){
 if(read())throw Error('במכשיר כבר שמורה כספת. הנתונים הקיימים נשמרו.');
 const config=accountConfig(user,token);
 const [,remote]=await Promise.all([verify(config),readRemote(config)]);
 if(remote)throw Error('השם כבר רשום. אפשר להיכנס לחשבון הקיים.');
 const data=empty();
 data.profile={name:user};
 const session=await newRepositoryVault(data);
 if(read())throw Error('במכשיר כבר שמורה כספת. הנתונים הקיימים נשמרו.');
 const box={...session.meta,repositoryKey:b64(session.raw)};
 // Omit the SHA so GitHub rejects the write if another device registered first.
 await github(config,contentsPath(config),{method:'PUT',body:JSON.stringify({message:'Create Osh sync vault',content:content(box)})});
 if(read())throw Error('במכשיר כבר שמורה כספת. החשבון נוצר ואפשר להיכנס אליו ממכשיר אחר.');
 session.data.connection=config;
 storeRepositorySession(session);
 return session;
}
export async function prepare(config,key,db,base){
 const original=config.repo;
 config={...config,repo:canonicalRepo(original)};
 let requireExisting=config.repo===DEFAULT_REPO&&original.toLowerCase()!==DEFAULT_REPO.toLowerCase();
 try{await verify(config)}catch(error){
  // Retired Osh-data may no longer be visible. Only reconnect to the existing
  // private vault after matching its ID and decrypting it with the local key.
  if(config.repo!==LEGACY_REPO||error.status!==404)throw error;
  config={...config,repo:DEFAULT_REPO,path:config.path&&config.path!=='osh-vault.json'?config.path:userPath()};
  requireExisting=true;
  await verify(config);
 }
 const remote=await readRemote(config),connection=remote?.connection||config;
 if(!remote&&(base||config.lastSync||config.repo===DEFAULT_REPO||requireExisting||config.repo===LEGACY_REPO))throw Error('לא ניתן לאמת את הכספת. הנתונים במכשיר נשמרו.');
 if(!remote)return {merged:copy(db),conflicts:[],sha:null,connection};if(remote.box.id!==db.id)throw Error('המאגר מכיל כספת אחרת. יש לשחזר אותה במסך הכניסה באמצעות מפתח השחזור');if(!remote.sha)throw Error('לא ניתן לאמת את גרסת הכספת');const data=validate(await open(key,remote.box.payload));const ids=Object.keys(db.entities),same=ids.length===Object.keys(data.entities).length&&ids.every(id=>db.entities[id].rev===data.entities[id]?.rev)&&JSON.stringify(db.rates)===JSON.stringify(data.rates);return {...merge(base,db,data),sha:remote.sha,unchanged:same,connection,repositoryKey:remote.box.repositoryKey}}
export async function push(config,key,db,sha,repositoryKey){await verify(config);const clean=copy(db);delete clean.connection;delete clean.syncBase;const box=await accountBackup(key,clean);if(repositoryKey&&canonicalRepo(config.repo)===DEFAULT_REPO)box.repositoryKey=repositoryKey;return github(config,contentsPath(config),{method:'PUT',body:JSON.stringify({message:'Osh encrypted backup',content:content(box),...(sha?{sha}: {})})})}
function validRate(value,limit){
 const date=value?.rateDate;
 return Number.isFinite(value?.rate)&&value.rate>0&&typeof date==='string'&&date<=limit
  &&/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(date)&&dateFor(date.slice(0,7),date.slice(-2))===date;
}
export async function rateFor(db,date){
 const now=today(),limit=date>now?now:date;
 const cached=db.rates[date];
 if(validRate(cached,limit)&&!cached.estimated&&(date<now||cached.rateDate===date))return cached;
 try{
  const r=await fetch(`https://api.frankfurter.dev/v2/rate/USD/ILS?date=${encodeURIComponent(limit)}`,{signal:AbortSignal.timeout(8000),cache:'no-store'});
  if(!r.ok)throw Error('rate');
  const data=await r.json();
  const result={rate:data.rate,rateDate:data.date,estimated:date>=now&&data.date!==date};
  if(!validRate(result,limit))throw Error('rate');
  db.rates[date]=result;
  return result;
 }catch{
  let latest=null;
  for(const value of Object.values(db.rates)){
   if(validRate(value,limit)&&(!latest||value.rateDate>latest.rateDate))latest=value;
  }
  return latest?{rate:latest.rate,rateDate:latest.rateDate,estimated:true}:{rate:null,rateDate:null,estimated:false};
 }
}
