import {parseAmountInput} from './amounts.js?v=1.17.62';

const clean=value=>String(value??'').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
const header=value=>clean(value).toLowerCase().replace(/["״׳'.:()₪\s_/-]/g,'').replace(/(בשח|שח|ils)$/,'');
const fields={
 date:['תאריךפעולה','תאריךהפעולה','תאריךהתנועה','תאריךתנועה','תאריךרישום','תאריךביצוע','תאריך','transactiondate','postingdate','bookingdate','date','תאריךערך'],
 name:['תיאורהפעולה','תיאורפעולה','סוגהפעולה','סוגפעולה','הפעולה','פעולה','תיאורהתנועה','תיאורתנועה','תיאור','תנועה','description','transactiondescription','transaction','narrative'],
 detail:['פרטיהפעולה','פרטיפעולה','פרטיהתנועה','פרטיתנועה','פרטיםנוספים','פרטים','פירוט','שםביתהעסק','ביתהעסק','שםהמוטב','details','merchant'],
 debit:['בחובה','חובה','סכוםלחובה','סכוםבחובה','סכוםחובה','חיוב','סכוםהחיוב','משיכה','debit','debitamount','withdrawal'],
 credit:['בזכות','זכות','סכוםלזכות','סכוםבזכות','סכוםזכות','זיכוי','סכוםהזיכוי','הפקדה','credit','creditamount','deposit'],
 amount:['סכום','סכוםהתנועה','סכוםהפעולה','סכוםפעולה','סכוםתנועה','amount','transactionamount'],
 currency:['מטבע','סוגמטבע','currency'],
 ref:['אסמכתא','אסמכתה','מספראסמכתא','מסאסמכתא','reference']
};
function columns(row){
 const keys=row.map(header);
 if(row.some(v=>/^(?:חובה|זכות|בחובה|בזכות|סכום|amount|credit|debit).*?(?:USD|EUR|דולר|אירו|מט.ח|[$€])/i.test(clean(v))))return;
 const c=Object.fromEntries(Object.entries(fields).map(([key,aliases])=>[key,aliases.map(a=>keys.indexOf(a)).find(i=>i>=0)]));
 if(c.date==null||(c.name==null&&c.detail==null))return;
 if(c.debit!=null||c.credit!=null){
  if(c.debit==null||c.credit==null)return;
  delete c.amount;
 }else if(c.amount==null)return;
 return c;
}
function bankDate(value,epoch1904){
 if(typeof value==='number'&&value>=20000&&value<=80000)
  return new Date(Date.UTC(1899,11,30)+(Math.floor(value)+(epoch1904?1462:0))*86400000).toISOString().slice(0,10);
 const raw=clean(value).replace(/[T ](?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?$/,'');
 const local=/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4}|\d{2})$/.exec(raw);
 const iso=/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/.exec(raw)||/^(\d{4})(\d{2})(\d{2})$/.exec(raw);
 if(!local&&!iso)return;
 const [,y,m,d]=iso||[null,local[3],local[2],local[1]];
 const date=[y.length===2?'20'+y:y,m.padStart(2,'0'),d.padStart(2,'0')].join('-');
 if(new Date(date+'T00:00:00Z').toJSON()?.startsWith(date))return date;
}
function amount(value){
 // Excel sometimes supplies a binary rounding tail. Reject genuine sub-agorot.
 if(typeof value==='number'){
  const scaled=value*100,minor=Math.round(scaled);
  if(!Number.isSafeInteger(minor)||Math.abs(minor)>1e11||Math.abs(scaled-minor)>Math.abs(scaled)*Number.EPSILON*4)throw Error();
  return minor;
 }
 // Banks place the currency marker either inside or outside the sign.
 let text=clean(value).replace(/−/g,'-');
 if(!text||text==='-')return 0;
 const markers=text.match(/₪|ש["״]?ח|ILS|NIS/gi)||[];
 if(markers.length>1)throw Error();
 if(markers.length){
  const [marker]=markers;
  const [before,after]=text.split(marker);
  if(!/^[+(-]?\s*$/.test(before)&&!/^\s*[-)]?$/.test(after))throw Error();
  text=before.trimEnd()+after.trimStart();
 }
 text=text.replace(/^\(([\d.,]+)\)$/,'-$1').replace(/^([\d.,]+)\s*-$/,'-$1').replace(/^([+-])\s*(?=[\d.])/,(_,sign)=>sign==='-'?'-':'');
 return parseAmountInput(text,-1e11);
}
function parseSheet({rows,epoch1904},month){
 let c;
 const index=rows.slice(0,100).findIndex(row=>Boolean(c=columns(row)));
 if(index<0)return null;
 const items=[];
 let outside=0,invalid=0;
 for(const row of rows.slice(index+1)){
  if(!row.some(v=>clean(v)))continue;
  const date=bankDate(row[c.date],epoch1904);
  if(!date){invalid++;continue}
  if(month&&date.slice(0,7)!==month){outside++;continue}
  const name=clean(row[c.name]),detail=clean(row[c.detail]);
  const currency=clean(row[c.currency]).replace(/[.״"'\s]/g,'').toLowerCase();
  if((!name&&!detail)||!['','₪','שח','ils','nis'].includes(currency)){invalid++;continue}
  let signed;
  try{
   if(c.amount!=null)signed=amount(row[c.amount]);
   else{
    const debit=amount(row[c.debit]),credit=amount(row[c.credit]);
    if(credit<0||debit&&credit)throw Error();
    signed=credit||-Math.abs(debit);
   }
  }catch{invalid++;continue}
  if(!signed){invalid++;continue}
  items.push({date,type:signed>0?'income':'expenses',amount:Math.abs(signed),name:name||detail,place:detail||name,ref:clean(row[c.ref])});
 }
 return {items,outside,invalid};
}

const missingColumns='לא זוהו עמודות תאריך, תיאור וחובה וזכות או סכום. יש לבחור דוח תנועות עו״ש בשקלים.';
export function bankRows(sheet,month){
 const result=parseSheet(sheet,month);
 if(!result)throw Error(missingColumns);
 return result;
}

// Group the file once. Never change the date to fit the month shown in the app.
export function bankMonths({sheets,epoch1904}){
 const months=new Map();
 let invalid=0,skipped=0;
 for(const rows of sheets){
  const parsed=parseSheet({rows,epoch1904});
  if(!parsed){skipped++;continue}
  invalid+=parsed.invalid;
  for(const item of parsed.items){
   const month=item.date.slice(0,7);
   if(!months.has(month))months.set(month,[]);
   months.get(month).push(item);
  }
 }
 if(skipped===sheets.length)throw Error(missingColumns);
 if(!months.size)throw Error('לא נמצאו תנועות תקינות בשקלים. בדקו את התאריכים והסכומים בדוח.');
 return {months,invalid,skipped};
}

// Keep the bank reference out of the transaction and preserve identity across edits.
export async function identify(items,existing,history=existing){
 // The original key survives edits to the date, account or amount.
 const known=new Map(),seen=new Map();
 for(const {bankKey} of history){
  if(bankKey)known.set(bankKey,(known.get(bankKey)||0)+1);
 }
 const key=t=>[t.date,t.type==='income'||t.refundOf?'in':'out',t.amount].join('/');
 const amounts=new Set(existing.map(key));
 const encoder=new TextEncoder();
 return Promise.all(items.map(async({ref,...t})=>{
  const id=JSON.stringify([key(t),t.name,t.place,ref]);
  if(!seen.has(id)){
   const digest=crypto.subtle.digest('SHA-256',encoder.encode(id))
    .then(bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join(''));
   seen.set(id,{count:0,digest});
  }
  const group=seen.get(id),occurrence=++group.count;
  const base=await group.digest;
  // Older clients used the same key for every identical line.
  const bankKey=occurrence===1?base:base+':'+occurrence;
  const imported=known.has(bankKey)||(known.get(base)||0)>=occurrence;
  return {transaction:{...t,bankKey},imported,suspect:occurrence>1||amounts.has(key(t))};
 }));
}

export function readBankFile(file,version){
 if(!/\.(xlsx?|csv|tsv)$/i.test(file.name)||file.size>5*1024*1024)throw Error('יש לבחור קובץ Excel, CSV או TSV עד 5 מגה־בייט.');
 return new Promise((resolve,reject)=>{
  const worker=new Worker('./bank-reader.js?v='+version);
  const fail=()=>{worker.terminate();clearTimeout(timer);reject(Error('קריאת הקובץ נכשלה. נסו דוח ללא סיסמה, עד 10,000 שורות, או קובץ CSV.'))};
  const timer=setTimeout(fail,15000);
  worker.onerror=fail;
  worker.onmessage=({data})=>{
   if(!data)return fail();
   clearTimeout(timer);worker.terminate();resolve(data);
  };
  worker.postMessage(file);
 });
}
