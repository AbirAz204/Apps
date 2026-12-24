export const backupKeys=['monpeak-saved','monpeak-portfolio-draft','monpeak-portfolio-comparison'];
const format='mmp-local-backup';
const maxBytes=5*1024*1024;

function validateValue(key,value){
 if(value===null)return;
 if(key==='monpeak-saved'){
  if(!Array.isArray(value)||value.length>30||value.some(s=>!s||typeof s!=='object'||!Number.isFinite(s.id)||!['compound','freedom','goal','property','loan','portfolio'].includes(s.tool)||!s.data||typeof s.data!=='object'||Array.isArray(s.data)))throw Error('רשימת התרחישים אינה תקינה.');
 }else if(typeof value!=='object'||Array.isArray(value)||!Array.isArray(value.rows)||value.rows.length>100||value.rows.some(r=>!r||typeof r.id!=='string'||r.id.length>40)){
  throw Error('נתוני התיק אינם תקינים.');
 }
}
export function createBackup(storage,version){
 const data={};
 for(const key of backupKeys){
  const raw=storage.getItem(key);
  try{data[key]=raw===null?null:JSON.parse(raw);}catch{throw Error('לא ניתן לקרוא את הנתונים במכשיר.');}
  validateValue(key,data[key]);
 }
 const backup={format,schema:1,encrypted:false,appVersion:version,exportedAt:new Date().toISOString(),data};
 parseBackup(JSON.stringify(backup));
 return backup;
}
export function parseBackup(text){
 if(new TextEncoder().encode(text).length>maxBytes)throw Error('הקובץ גדול מדי.');
 let backup;try{backup=JSON.parse(text);}catch{throw Error('הקובץ אינו JSON תקין.');}
 if(!backup||backup.format!==format||backup.schema!==1||backup.encrypted!==false||typeof backup.appVersion!=='string'||typeof backup.exportedAt!=='string'||!backup.data||typeof backup.data!=='object'||Array.isArray(backup.data))throw Error('פורמט הגיבוי או הגרסה אינם נתמכים.');
 if(Object.keys(backup.data).length!==backupKeys.length||backupKeys.some(key=>!Object.hasOwn(backup.data,key)))throw Error('הגיבוי אינו מכיל את כל הנתונים הנדרשים.');
 for(const key of backupKeys)validateValue(key,backup.data[key]);
 return backup;
}
export function restoreBackup(storage,backup){
 backup=parseBackup(JSON.stringify(backup));
 const values=backupKeys.map(key=>backup.data[key]===null?null:JSON.stringify(backup.data[key]));
 const previous=backupKeys.map(key=>storage.getItem(key));
 try{
  backupKeys.forEach((key,i)=>values[i]===null?storage.removeItem(key):storage.setItem(key,values[i]));
 }catch(error){
  let rollbackFailed=false;
  backupKeys.forEach((key,i)=>{try{previous[i]===null?storage.removeItem(key):storage.setItem(key,previous[i]);}catch{rollbackFailed=true;}});
  throw Error(rollbackFailed?'השחזור נכשל וגם החזרת הנתונים הקודמים נכשלה. השתמשו בגיבוי הקודם.':'השחזור נכשל; הנתונים הקודמים הוחזרו.');
 }
}
