import {categoryGroup,normalizeName,isFoodCategory} from './defaults.js?v=1.17.62';
export const VERSION='1.17.62';
export const uid=()=>crypto.randomUUID();
export const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
export const monthNow=()=>today().slice(0,7);
export const copy=x=>structuredClone(x);
export function empty(){return {schema:1,id:uid(),entities:{},rates:{},createdAt:new Date().toISOString()}}
export function put(db,entity){const v={...entity,id:entity.id||uid(),updatedAt:new Date().toISOString(),rev:uid()};db.entities[v.id]=v;return v}
// Scope indexes to one synchronous view, so sync and edits never leave stale data.
const views=new WeakMap();
export function readView(db,render){
 const byKind=new Map(),byMonth=new Map(),linked=new Set(),allocations=new Set(),progress=new Map();
 for(const x of Object.values(db.entities)){
  if(x.deleted||(x.kind==='category'&&x.archived))continue;
  if(!byKind.has(x.kind))byKind.set(x.kind,[]);
  byKind.get(x.kind).push(x);
  if(x.kind==='transaction'){
   const month=x.date.slice(0,7);
   if(!byMonth.has(month))byMonth.set(month,[]);
   byMonth.get(month).push(x);
   if(x.type==='expenses'){
    const source=x.refundOf?db.entities[x.refundOf]:x;
    if(!source?.planned)continue;
    const key=expenseKey(db,x,source);
    if(!key)continue;
    if(!x.refundOf){
     linked.add(key);
     if(x.budgetLink)allocations.add(key);
    }
    if(!progress.has(key))progress.set(key,emptyProgress());
    addExpense(progress.get(key),x);
   }
  }
 }
 const previous=views.get(db);
 views.set(db,{byKind,byMonth,linked,allocations,progress});
 try{return render()}finally{if(previous)views.set(db,previous);else views.delete(db)}
}
export function list(db,kind){
 const view=views.get(db);
 return view?(view.byKind.get(kind)||[]).slice():Object.values(db.entities).filter(x=>x.kind===kind&&!x.deleted&&!(kind==='category'&&x.archived));
}
export function remove(db,id){if(db.entities[id])put(db,{...db.entities[id],deleted:true})}
export function dateFor(month,day){const [y,m]=month.split('-').map(Number);return `${month}-${String(Math.min(Number(day)||1,new Date(y,m,0).getDate())).padStart(2,'0')}`}
export function nextMonth(month,step=1){const [y,m]=month.split('-').map(Number),d=new Date(y,m-1+step,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`}
const recordNames=new Intl.Collator('he-IL',{sensitivity:'base'});
export function compareRecordNames(a,b){return recordNames.compare(a.name??'',b.name??'')}
const recordTypeOrder=['income','expenses','savings'];
function compareRecordTypes(a,b){
 const rank=type=>{const index=recordTypeOrder.indexOf(type);return index<0?recordTypeOrder.length:index};
 return rank(a.type)-rank(b.type);
}
export function comparePlannedRecords(a,b){
 const monthA=a.month??a.start,monthB=b.month??b.start;
 const dateA=a.day==null?monthA+'-99':dateFor(monthA,a.day);
 const dateB=b.day==null?monthB+'-99':dateFor(monthB,b.day);
 return dateA.localeCompare(dateB)||(a.day!=null&&b.day!=null?compareRecordTypes(a,b):0)||compareRecordNames(a,b);
}
export function compareActualRecords(a,b){return b.date.localeCompare(a.date)||compareRecordTypes(a,b)||compareRecordNames(a,b)}
export function accountOf(item){
 if(item.type==='savings')return 'bank';
 if(item.account==='bank'||item.account==='tenbis')return item.account;
 return item.type==='income'&&['תןביס','10bs','10bis','tenbis','סטנדביס'].includes(normalizeName(item.name))?'tenbis':'bank';
}
export function transactionAccount(db,item){
 return accountOf(item.refundOf&&db.entities[item.refundOf]||item);
}
// Explicit refund categories take precedence. New refunds follow the purchase
// until the user assigns a different category.
export function transactionCategory(db,t){
 const source=t.refundOf&&db.entities[t.refundOf];
 return source&&(t.inheritCategory||!t.category)?source.category||'':t.category||'';
}
function validateAccount(db,item){
 if(accountOf(item)!=='tenbis'||item.refundOf)return;
 if(item.type==='income'||(item.type==='expenses'&&isFoodCategory(db.entities[item.category])))return;
 throw Error('תן־ביס זמין רק להכנסות תן־ביס ולהוצאות סופר, מזון ומסעדות');
}
const planFields=['type','name','amount','day','category','place','account','budget','goal','splits'];
const fieldsOf=p=>Object.fromEntries(planFields.map(k=>[k,k==='splits'?(p.type==='savings'?p.splits||null:null):k==='goal'?(p.type==='savings'?p.goal||'':''):k==='account'?accountOf(p):k==='budget'?p.type==='expenses'&&p.budget===true:p[k]??(k==='day'?null:'')]));
const samePlanFields=(a,b)=>planFields.every(k=>k==='splits'?JSON.stringify(a[k])===JSON.stringify(b[k]):a[k]===b[k]);
export function validateSplits(item){
 if(!item.splits)return;
 if(item.type!=='savings'||item.goal||!Array.isArray(item.splits)||item.splits.length<2)throw Error('יש לבדוק את חלוקת החיסכון');
 const seen=new Set();
 let sum=0;
 for(const row of item.splits){
  const name=savingKey(row.name);
  if(!name||seen.has(name))throw Error('יש להזין שם שונה לכל מטרה');
  if(!Number.isSafeInteger(row.amount)||row.amount<=0)throw Error('יש להזין סכום חיובי לכל מטרה');
  seen.add(name);sum+=row.amount;
 }
 if(!Number.isSafeInteger(sum)||sum!==item.amount)throw Error('סכום המטרות חייב להיות שווה לסכום ההפקדה');
}
export function templateAt(t,month){
 if(!t||t.deleted||(t.start&&month<t.start))return null;
 const change=[...(t.changes||[])].filter(c=>c.from<=month).sort((a,b)=>a.from.localeCompare(b.from)).at(-1);
 if(change?.active===false)return null;
 return {...t,...change};
}
export function deleteCategory(db,id,current=monthNow()){
 const entities=Object.values(db.entities);
 const inUse=entities.some(x=>!x.deleted&&x.kind!=='template'&&x.category===id)||list(db,'template').some(template=>{
  const occurrences=new Map(entities.filter(x=>x.kind==='planned'&&x.template===template.id).map(x=>[x.month,x]));
  // A category can still be needed in an unvisited month. Check schedule
  // boundaries and the month after each already materialized occurrence.
  const candidates=[current,template.start,...(template.changes||[]).map(change=>change.from),
   ...Array.from(occurrences.keys(),month=>nextMonth(month))];
  return candidates.some(month=>{
   if(!month||month<current||templateAt(template,month)?.category!==id)return false;
   const existing=occurrences.get(month);
   return !existing||existing.recurrenceStopped;
  });
 });
 if(inUse)throw Error('הקטגוריה בשימוש. יש לשנות תחילה את הרשומות המקושרות');
 for(const m of list(db,'month')){
  const budgets=(m.budgets||[]).filter(x=>x.category!==id);
  if(budgets.length!==(m.budgets||[]).length)put(db,{...m,budgets});
 }
 remove(db,id);
}
function materialize(db,t,month,index){
 const effective=templateAt(t,month);if(!effective)return;
 const existing=index?index.get(t.id):Object.values(db.entities).find(p=>p.kind==='planned'&&p.month===month&&p.template===t.id);
 if(existing&&!existing.recurrenceStopped)return existing;
 return put(db,{id:existing?.id||'planned:'+month+':'+t.id,kind:'planned',month,...fieldsOf(effective),template:t.id,status:existing?.status||'pending',deleted:false,recurrenceStopped:false});
}
function expenseRuleEntryAt(db,month){
 const rule=db.entities['expense-budget:monthly'];
 if(!rule||rule.deleted)return null;
 return [...(rule.changes||[])].filter(c=>c.from<=month).sort((a,b)=>a.from.localeCompare(b.from)).at(-1)??null;
}
const expenseRuleAt=(db,month)=>expenseRuleEntryAt(db,month)?.amount??null;
export function monthlyExpenseBudget(db,month){
 const m=list(db,'month').find(m=>m.month===month);
 return m?.expenseBudget??expenseRuleAt(db,month)??(m?.budgets||list(db,'category').map(c=>({amount:c.budget||0}))).reduce((sum,b)=>sum+b.amount,0);
}
export function migrateExpenseBudgets(db){
 for(const m of list(db,'month'))if(m.expenseBudget===undefined){
  const rule=expenseRuleEntryAt(db,m.month),amount=rule&&rule.from!=='0000-01'?rule.amount:(m.budgets||[]).reduce((sum,b)=>sum+b.amount,0);
  db.entities[m.id]={...m,expenseBudget:amount,expenseBudgetOverride:false,rev:(m.rev||m.id)+':expense-total-v1'};
 }
 const amount=list(db,'category').reduce((sum,c)=>sum+(c.budget||0),0);
 if(!db.entities['expense-budget:monthly']&&amount>0)db.entities['expense-budget:monthly']={id:'expense-budget:monthly',kind:'expense-budget',changes:[{from:'0000-01',amount}],rev:'legacy-expense-budget:'+amount,updatedAt:'2026-11-26T00:00:00.000Z'};
}
export function setExpenseBudget(db,month,amount,scope='month'){
 if(!Number.isSafeInteger(amount)||amount<0||amount>1e11)throw Error('יש להזין תקציב תקין');
 const m=ensureMonth(db,month),future=scope==='future';
 if(future){
  const old=db.entities['expense-budget:monthly'];
  put(db,{...old,id:'expense-budget:monthly',kind:'expense-budget',changes:[...(old?.changes||[]).filter(c=>c.from<month),{from:month,amount}]});
  for(const later of list(db,'month').filter(m=>m.month>month&&!m.expenseBudgetOverride))put(db,{...later,expenseBudget:amount});
 }
 put(db,{...m,expenseBudget:amount,expenseBudgetOverride:!future});
}
export function ensureMonth(db,month){
 const direct=db.entities['month:'+month],past=month<monthNow();
 if(past&&direct?.kind==='month'&&!direct.deleted&&direct.month===month)return direct;
 // Legacy months may have nonstandard IDs. Keep deleted occurrences in
 // the index so opening a month cannot recreate a removed item.
 const records=Object.values(db.entities),templates=[],index=new Map();
 let m;
 for(const x of records){
  if(x.kind==='month'&&!x.deleted&&x.month===month)m??=x;
  if(x.kind==='template'&&!x.deleted)templates.push(x);
  if(x.kind==='planned'&&x.month===month&&x.template&&!index.has(x.template))index.set(x.template,x);
 }
 if(m&&past)return m;
 if(!m){
  const budgets=records.filter(c=>c.kind==='category'&&!c.deleted&&!c.archived).map(c=>({category:c.id,amount:c.budget||0}));
  const expenseBudget=expenseRuleAt(db,month)??budgets.reduce((sum,b)=>sum+b.amount,0);
  m=put(db,{id:'month:'+month,kind:'month',month,budgets,expenseBudget,expenseBudgetOverride:false});
 }
 for(const t of templates)materialize(db,t,month,index);
 return m;
}
export function resetMonth(db,month,mode='data'){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!['data','full'].includes(mode))throw Error('יש לבחור חודש וסוג איפוס תקינים');
 const allTransactions=list(db,'transaction'),monthTransactions=transactions(db,month);
 const ids=new Set(monthTransactions.map(t=>t.id));
 if(allTransactions.some(t=>ids.has(t.refundOf)&&!ids.has(t.id)))throw Error('יש החזר בחודש אחר שמקושר להוצאה בחודש הזה. כדי לאפס, יש לטפל תחילה בהחזר המקושר.');
 if(mode==='full')ensureMonth(db,month);
 for(const t of monthTransactions)remove(db,t.id);
 for(const balance of list(db,'account-balance').filter(b=>b.date.slice(0,7)===month))remove(db,balance.id);
 for(const plan of list(db,'planned').filter(p=>p.month===month)){
  if(mode==='full')put(db,{...plan,deleted:true,recurrenceStopped:false});
  else if(plan.status==='paid'||ids.has(plan.transaction))
   put(db,{...plan,status:plan.status==='paid'?'pending':plan.status,transaction:null,linkedExisting:false});
 }
 if(mode==='full')remove(db,'month:'+month);
 return ensureMonth(db,month);
}
export function nextRecurringMonth(t,month){return [t.start,...(t.changes||[]).map(c=>c.from)].filter(m=>m&&m>month&&templateAt(t,m)).sort()[0]||null}
export function isRecurring(db,p){
 const t=p.kind==='template'?p:db.entities[p.template],month=p.month||monthNow();
 return Boolean(t&&!t.deleted&&(templateAt(t,nextMonth(month))||nextRecurringMonth(t,month)));
}
export function planDuration(db,p,remaining=false){
 const template=p.kind==='template'?db.entities[p.id]:db.entities[p.template];
 const month=p.month??p.start;
 if(!templateAt(template,month))return {kind:'month'};
 const changes=[...(template.changes||[])].sort((a,b)=>a.from.localeCompare(b.from));
 const until=changes.find(c=>c.from>month&&c.active===false);
 if(!until)return {kind:'monthly'};
 const effectiveStart=changes.findLast(c=>c.from<(remaining?nextMonth(month):until.from)&&c.active!==false)?.from||template.start||month;
 if(effectiveStart>month)return {kind:'monthly'};
 const monthIndex=value=>Number(value.slice(0,4))*12+Number(value.slice(5));
 const count=monthIndex(until.from)-monthIndex(remaining?month:effectiveStart);
 return count>1?{kind:'limited',count}:{kind:'month'};
}
// The displayed occurrence is not necessarily the first month of the series.
export function planStart(db,p){
 const target=p.month??p.start,template=p.kind==='template'?db.entities[p.id]:db.entities[p.template];
 if(!templateAt(template,target))return target;
 const boundary=(template.changes||[]).filter(c=>c.from<=target&&!c.detailsOnly)
  .sort((a,b)=>a.from.localeCompare(b.from)).at(-1);
 return boundary?.from||template.start||target;
}
export function planPeriod(db,p){
 const target=p.month??p.start,template=p.kind==='template'?db.entities[p.id]:db.entities[p.template];
 if(!templateAt(template,target))return {kind:'month'};
 const stop=(template.changes||[]).filter(c=>c.from>target&&c.active===false).sort((a,b)=>a.from.localeCompare(b.from))[0];
 if(!stop)return {kind:'monthly'};
 const start=planStart(db,p);
 const index=m=>Number(m.slice(0,4))*12+Number(m.slice(5));
 const count=index(stop.from)-index(start);
 return count<=1?{kind:'month'}:{kind:'limited',count,end:nextMonth(stop.from,-1)};
}
function changeSchedule(db,t,from,values,active=true,until){
 const before=copy(t),changes=(t.changes||[]).filter(c=>c.from<from);
 changes.push({from,...fieldsOf(values),active});
 if(until)changes.push({from:until,active:false});
 const saved=put(db,{...t,start:t.start&&t.start<from?t.start:from,changes});
 for(const p of list(db,'planned').filter(p=>p.template===t.id&&p.month>=from&&['pending','skipped'].includes(p.status))){
  const prior=templateAt(before,p.month),after=templateAt(saved,p.month);
  const currentFields=fieldsOf(p),priorFields=prior?fieldsOf(prior):null;
  const overridden=p.monthlyOverride||!prior||!samePlanFields(currentFields,priorFields);
  if(overridden)continue;
  if(after)put(db,{...p,...fieldsOf(after)});
  else put(db,{...p,deleted:true,recurrenceStopped:true});
 }
 for(const m of list(db,'month').filter(m=>m.month>=from))materialize(db,saved,m.month);
 return saved;
}
export function savePlan(db,month,input){
 const values=fieldsOf(input);
 validateSplits(values);
 if(!/^\d{4}-\d{2}$/.test(month)||!['income','expenses','savings'].includes(values.type)||!values.name.trim()||!Number.isSafeInteger(values.amount)||values.amount<=0||(values.day!==null&&(!Number.isInteger(values.day)||values.day<1||values.day>31)))throw Error('יש לבדוק את פרטי התכנון');
 const limited=input.scope==='limited';
 if(limited&&(!Number.isInteger(input.monthCount)||input.monthCount<2||input.monthCount>1200))throw Error('יש להזין מספר חודשים בין 2 ל־1200');
 const until=limited?nextMonth(month,input.monthCount):undefined;
 validateAccount(db,values);
 const old=db.entities[input.id],template=old?.kind==='template'?old:db.entities[old?.template];
 const existing=old?.kind==='planned'?old:old?.kind==='template'?Object.values(db.entities).find(p=>p.kind==='planned'&&p.month===month&&p.template===old.id):null;
 if(existing?.status==='paid'&&existing.type!==values.type)throw Error('כדי לשנות סוג, יש לבטל תחילה את האישור');
 const p={...existing,kind:'planned',month,...values,status:existing?.status||'pending',deleted:false};
 if(!p.id)p.id=template?'planned:'+month+':'+template.id:uid();
 const wasRecurring=template&&isRecurring(db,{...p,template:template.id});
 let t=template&&!template.deleted?template:null;
 const recurring=input.recurring||limited;
 if(recurring&&!t)t=put(db,{id:'template:'+p.id,kind:'template',start:month,...values});
 if(t)p.template=t.id;
 p.monthlyOverride=Boolean(t&&recurring&&(wasRecurring||templateAt(t,month))&&input.scope!=='future'&&!limited&&template);
 const saved=put(db,p);
 const monthOnlyExpense=template&&values.type==='expenses'&&input.scope==='month';
 if(recurring&&t&&(input.scope==='future'||limited||(!wasRecurring&&!monthOnlyExpense)))changeSchedule(db,t,month,values,true,until);
 else if(!recurring&&t&&wasRecurring)changeSchedule(db,t,nextMonth(month),values,false);
 for(const m of list(db,'month').filter(m=>m.month>=month))if(t)materialize(db,db.entities[t.id],m.month);
 return db.entities[saved.id];
}
// Schedule editing is atomic: invalid input never partially changes the live database.
export function savePlanSchedule(db,month,input){
 const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
 const index=m=>Number(m.slice(0,4))*12+Number(m.slice(5));
 const {frequency,start,end,editScope='future',scheduleChanged=true}=input;
 if(!validMonth(month)||!['month','single','limited','monthly'].includes(frequency)||!['month','future'].includes(editScope))throw Error('יש לבחור תדירות תקינה');
 const first=frequency==='month'?month:start;
 if(!validMonth(first)||(frequency==='single'&&first===month))throw Error('יש לבחור חודש התחלה תקין');
 if(frequency==='limited'&&(!validMonth(end)||end<=first||index(end)-index(first)>1199))throw Error('יש לבחור חודש סיום אחרי חודש ההתחלה');
 const values=fieldsOf(input);
 validateSplits(values);
 if(!['income','expenses','savings'].includes(values.type)||!values.name.trim()||!Number.isSafeInteger(values.amount)||values.amount<=0||(values.day!==null&&(!Number.isInteger(values.day)||values.day<1||values.day>31)))throw Error('יש לבדוק את פרטי התכנון');
 validateAccount(db,values);
 const work=copy(db),original=work.entities[input.id],template=original?.kind==='template'?original:work.entities[original?.template];
 let occurrence=original?.kind==='template'?Object.values(work.entities).find(p=>p.kind==='planned'&&p.template===original.id&&p.month===month&&!p.deleted):original;
 if(input.id&&!original)throw Error('פריט התכנון לא נמצא');
 if(occurrence?.status==='paid'&&occurrence.type!==values.type)throw Error('כדי לשנות סוג, יש לבטל תחילה את האישור');
 if(!original){
  const scope=frequency==='limited'?'limited':frequency==='monthly'?'future':'month';
  const saved=savePlan(work,first,{...values,scope,recurring:scope!=='month',monthCount:frequency==='limited'?index(end)-index(first)+1:undefined});
  ensureMonth(work,first);if(first<month)ensureMonth(work,month);Object.assign(db,work);return saved;
 }
 if(!scheduleChanged){
  if(!occurrence&&template&&templateAt(template,month)){const item=materialize(work,template,month);if(item&&!item.deleted)occurrence=item}
  if(occurrence&&occurrence.status!=='paid')put(work,{...occurrence,...values,monthlyOverride:Boolean(template)&&editScope==='month'});
  if(editScope==='future'&&template&&!template.deleted){
   const before=copy(template),effective=templateAt(template,month);
   if(!effective)throw Error('התכנון אינו פעיל בחודש הזה');
   const changes=(template.changes||[]).filter(c=>c.from!==month).map(c=>c.from>month&&c.active!==false?{...c,...values}:c);
   changes.push({from:month,...values,active:true,detailsOnly:!(template.changes||[]).some(c=>c.from===month&&!c.detailsOnly)});changes.sort((a,b)=>a.from.localeCompare(b.from));
   const saved=put(work,{...template,changes});
   for(const p of list(work,'planned').filter(p=>p.template===saved.id&&p.month>month&&['pending','skipped'].includes(p.status))){
    const prior=templateAt(before,p.month),after=templateAt(saved,p.month);
    if(!prior||!after||p.monthlyOverride||!samePlanFields(fieldsOf(p),fieldsOf(prior)))continue;
    put(work,{...p,...fieldsOf(after)});
   }
  }else if(!occurrence)throw Error('יש לפתוח את החודש שבו התכנון מתחיל');
  Object.assign(db,work);return occurrence?work.entities[occurrence.id]:work.entities[original.id];
 }
 // Extending an existing period must not flatten later price changes or overrides.
 if(first<month&&templateAt(template,month)&&planStart(work,{...template,month})===month){
  const period=planPeriod(work,{...template,month});
  const samePeriod=period.kind===frequency&&(frequency==='monthly'||(frequency==='limited'&&period.end===end));
  const unchanged=samePlanFields(fieldsOf(occurrence||templateAt(template,month)),values);
  if(samePeriod&&unchanged){
   const changes=(template.changes||[]).filter(c=>c.from<first||c.from>=month)
    .map(c=>c.from===month?{...c,detailsOnly:true}:c);
   changes.push({from:first,...fieldsOf(templateAt(template,month)),active:true});
   changes.sort((a,b)=>a.from.localeCompare(b.from));
   const saved=put(work,{...template,start:template.start<first?template.start:first,changes});
   for(const m of list(work,'month').filter(m=>m.month>=first&&m.month<month))materialize(work,saved,m.month);
   ensureMonth(work,first);Object.assign(db,work);return saved;
  }
 }
 const localEdit=editScope==='month'&&first===month&&occurrence;
 const futureValues=localEdit?fieldsOf(templateAt(template,month)||occurrence):values;
 let series=template&&!template.deleted?template:null;
 if(!series){
  const base=occurrence||original;
  series=put(work,{id:'template:'+base.id,kind:'template',start:month,...futureValues});
  if(occurrence)put(work,{...occurrence,template:series.id});
 }
 // Reconcile the entire affected interval, including already opened earlier months.
 const boundary=first<month?first:month;
 const before=copy(series),changes=(series.changes||[]).filter(c=>c.from<boundary);
 if(first>month)changes.push({from:month,active:false});
 changes.push({from:first,...futureValues,active:true});
 const last=frequency==='month'?month:frequency==='single'?first:frequency==='limited'?end:null;
 if(last)changes.push({from:nextMonth(last),active:false});
 const saved=put(work,{...series,start:series.start&&series.start<boundary?series.start:boundary,changes});
 for(const p of list(work,'planned').filter(p=>p.template===saved.id&&p.month>=boundary)){
  if(p.status==='paid')continue;
  const prior=templateAt(before,p.month),after=templateAt(saved,p.month);
  if(p.id!==occurrence?.id&&(p.monthlyOverride||(prior&&!samePlanFields(fieldsOf(p),fieldsOf(prior)))))continue;
  if(after)put(work,{...p,...fieldsOf(after)});else put(work,{...p,deleted:true,recurrenceStopped:true});
 }
 for(const m of list(work,'month').filter(x=>x.month>=boundary))materialize(work,saved,m.month);
 ensureMonth(work,first);
 const current=occurrence&&work.entities[occurrence.id];
 if(current&&!current.deleted&&current.status!=='paid'&&current.month===first)put(work,{...current,...values,monthlyOverride:editScope==='month'});
 Object.assign(db,work);return work.entities[saved.id];
}
export function movePlanToFutureMonth(db,source,target,input){
 const old=db.entities[input.id];
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(target)||target<source||(target===source&&old?.kind!=='template'))throw Error('יש לבחור חודש עתידי תקין');
 const occurrence=old?.kind==='template'
  ?Object.values(db.entities).find(p=>p.kind==='planned'&&p.template===old.id&&p.month===source)
  :old;
 if(occurrence?.status==='paid')throw Error('כדי להעביר את הפריט יש לבטל תחילה את האישור');
 const saved=savePlan(db,target,{...input,id:undefined,recurring:false,scope:'month'});
 if(old)deletePlan(db,source,old.id,'future');
 return saved;
}
export function deletePlan(db,month,id,scope='month'){
 const old=db.entities[id];if(!old)return;
 const t=old.kind==='template'?old:db.entities[old.template];
 const p=old.kind==='planned'?old:t?Object.values(db.entities).find(p=>p.kind==='planned'&&p.month===month&&p.template===t.id):null;
 if(p)remove(db,p.id);
 else if(t)put(db,{id:'planned:'+month+':'+t.id,kind:'planned',month,...fieldsOf(t),template:t.id,status:'pending',deleted:true});
 if(scope==='future'&&t&&!t.deleted)changeSchedule(db,t,nextMonth(month),t,false);
}
export function updateTemplate(db,t,current=monthNow()){const saved=put(db,{...t,kind:'template',start:t.start||nextMonth(current)});for(const m of list(db,'month').filter(x=>x.month>current)){let p=list(db,'planned').find(x=>x.month===m.month&&x.template===saved.id);if(p&&p.status==='pending')put(db,{...p,type:t.type,name:t.name,category:t.category||'',place:t.place||'',amount:t.amount,day:t.day??null});else if(!p&&!t.deleted&&m.month>=saved.start)put(db,{id:'planned:'+m.month+':'+saved.id,kind:'planned',month:m.month,type:t.type,name:t.name,category:t.category||'',place:t.place||'',amount:t.amount,day:t.day??null,template:saved.id,status:'pending'});}return saved}
export function ils(t){
 if(t.currency!=='USD')return t.amount;
 if(!Number.isFinite(t.rate)||t.rate<=0)return null;
 const product=t.amount*t.rate;
 // Near half an agora, binary multiplication can round a decimal tie down.
 if(Math.abs(product%1-0.5)>Number.EPSILON*product||!Number.isSafeInteger(t.amount))return Math.round(product);
 const [digits,exp='0']=String(t.rate).split('e');
 const places=(digits.split('.')[1]?.length||0)-Number(exp);
 if(places<=0)return Math.round(product);
 const scale=10n**BigInt(places);
 return Number((BigInt(t.amount)*BigInt(digits.replace('.',''))+scale/2n)/scale);
}
export function transactions(db,month){const view=views.get(db);if(view)return (view.byMonth.get(month)||[]).slice();return list(db,'transaction').filter(x=>x.date.slice(0,7)===month)}
export function spendingGroups(db,month){
 const amounts={living:0,leisure:0};
 for(const t of transactions(db,month)){
  if(t.type!=='expenses')continue;
  const amount=ils(t);if(amount===null)continue;
  const category=db.entities[transactionCategory(db,t)]||{};
  amounts[categoryGroup(category)]+=amount*(t.refundOf?-1:1);
 }
 return amounts;
}
export function planAwaitsConfirmation(db,p){
 if(p.status!=='pending'||p.budget)return false;
 if(p.type!=='expenses')return true;
 if(views.has(db))return !views.get(db).linked.has(p.month+'|'+p.id);
 return !transactions(db,p.month).some(t=>t.type==='expenses'&&!t.refundOf&&t.planned===p.id);
}
// Preview only series not already active in the displayed period. Never
// materialize future months just to render a card.
export function upcomingPlans(db,cutoff){
 const later=[],byTemplate=new Map();
 const visible=p=>!p.deleted&&p.status==='pending'&&(p.budget||planAwaitsConfirmation(db,p));
 for(const p of Object.values(db.entities)){
  if(p.kind!=='planned'||p.month<=cutoff)continue;
  if(!p.template){if(visible(p))later.push(p);continue}
  if(!byTemplate.has(p.template))byTemplate.set(p.template,new Map());
  byTemplate.get(p.template).set(p.month,p);
 }
 for(const template of list(db,'template')){
  if(templateAt(template,cutoff))continue;
  const records=byTemplate.get(template.id);
  let target=nextRecurringMonth(template,cutoff);
  while(target){
   const p=records?.get(target);
   if(!p||p.recurrenceStopped){
    later.push({...templateAt(template,target),month:target,status:'pending'});
    break;
   }
   if(visible(p)){later.push(p);break}
   if(target>='9999-12')break;
   const next=nextMonth(target);
   target=templateAt(template,next)?next:nextRecurringMonth(template,target);
  }
 }
 return later;
}
export function pendingPlansForDate(db,date){
 const month=date.slice(0,7);
 return list(db,'planned').filter(p=>p.month===month&&p.day!=null&&dateFor(month,p.day)===date&&planAwaitsConfirmation(db,p))
  .sort(comparePlannedRecords);
}
export function overduePlans(db,date){
 return list(db,'planned').filter(p=>p.day!=null&&dateFor(p.month,p.day)<date&&planAwaitsConfirmation(db,p))
  .sort(comparePlannedRecords);
}
export function plannedExpenseTotal(db,month){
 return list(db,'planned').filter(p=>p.type==='expenses'&&p.month===month&&p.status!=='skipped').reduce((sum,p)=>sum+p.amount,0);
}
function hasAllocation(db,p){
 const view=views.get(db);
 return view?view.allocations.has(p.month+'|'+p.id):transactions(db,p.month).some(t=>t.planned===p.id&&t.budgetLink);
}
function expenseCommitment(db,p){
 if(p.status==='skipped')return 0;
 if(p.budget||hasAllocation(db,p))
  return expenseProgress(db,p,true).remaining;
 return planAwaitsConfirmation(db,p)?p.amount:0;
}
// Refunds affect the month of receipt. Across months only the same
// recurring series and payment account can carry the credit.
function seriesKey(month,template,account){return 'series|'+month+'|'+account+'|'+template}
function expenseKey(db,t,source){
 if(!source?.planned||source.deleted)return null;
 const month=t.date.slice(0,7);
 if(!t.refundOf||source.date.slice(0,7)===month)return month+'|'+source.planned;
 const plan=db.entities[source.planned];
 if(!plan?.template||plan.deleted||plan.status==='skipped'||accountOf(plan)!==accountOf(source))return null;
 return seriesKey(month,plan.template,accountOf(source));
}
function creditKey(p){
 return p.template&&p.status!=='skipped'&&!p.deleted?seriesKey(p.month,p.template,accountOf(p)):null;
}
function countsForBudget(db,t,p){
 const key=expenseKey(db,t,t.refundOf?db.entities[t.refundOf]:t);
 return key!==null&&(key===p.month+'|'+p.id||p.budget&&key===creditKey(p));
}
// Explicit links take priority; an unlinked purchase matches only one place plan.
export function purchasePlan(db,t,autoMatch=true){
 if(t.planned===null)return null;
 if(t.type!=='expenses')return null;
 if(t.refundOf){
  const original=db.entities[t.refundOf];
  if(!original||original.deleted||original.planned===null)return null;
  if(original.date.slice(0,7)!==t.date.slice(0,7)){
   const key=expenseKey(db,t,original);
   return key?list(db,'planned').find(p=>p.type==='expenses'&&creditKey(p)===key)||null:null;
  }
  t=original;
 }
 const plans=list(db,'planned').filter(p=>p.type==='expenses'&&p.month===t.date?.slice(0,7));
 const linked=plans.find(p=>p.id===t.planned);if(linked||!autoMatch)return linked||null;
 const name=normalizeName(t.place||t.name||'');
 const matches=plans.filter(p=>p.status!=='skipped'&&accountOf(p)===accountOf(t)&&name&&normalizeName(p.place||p.name||'')===name);
 return matches.length===1?matches[0]:null;
}
function emptyProgress(){return {spent:0,pending:0,count:0}}
function addExpense(progress,t){
 const amount=ils(t);
 if(amount===null){progress.pending++;return}
 progress.spent+=amount*(t.refundOf?-1:1);
 if(!t.refundOf)progress.count++;
}
function progressTotals(p,values){
 return {...values,remaining:Math.max(0,p.amount-values.spent),over:Math.max(0,values.spent-p.amount)};
}
export function expenseProgress(db,p,explicit=false){
 const view=views.get(db);
 if(explicit&&view){
  const key=p.month+'|'+p.id;
  const values={...view.progress.get(key)||emptyProgress()};
  const credit=p.budget&&view.progress.get(creditKey(p));
  if(credit){values.spent+=credit.spent;values.pending+=credit.pending}
  return {...progressTotals(p,values),allocated:view.allocations.has(key)};
 }
 const values=emptyProgress();
 for(const t of transactions(db,p.month)){
  if(t.type!=='expenses')continue;
  if(explicit?!countsForBudget(db,t,p):purchasePlan(db,t)?.id!==p.id)continue;
  addExpense(values,t);
 }
 return {...progressTotals(p,values),...(explicit?{allocated:hasAllocation(db,p)}:{})};
}
// Preview one replacement, including any same-month refunds that move with it.
// Do not materialize a new transaction or change a plan while the form is open.
export function allocationBase(db,p,id){
 const values=emptyProgress();
 for(const t of transactions(db,p.month)){
  if(t.type!=='expenses'||t.id===id)continue;
  if((id&&t.refundOf===id)||countsForBudget(db,t,p))addExpense(values,t);
 }
 return values;
}
export function previewAllocation(db,p,draft,base=allocationBase(db,p,draft.id)){
 const values={...base};
 addExpense(values,draft);
 return progressTotals(p,values);
}
function assertPlanMonth(p,t){
 if(!p||p.deleted||p.type!==t.type||p.month!==t.date?.slice(0,7))throw Error('תאריך התנועה חייב להיות בחודש של הפריט המתוכנן');
}
export function saveTransaction(db,values,autoMatch=true){
 const t={...values,kind:'transaction'};
 validateSplits(t);
 if(t.refundOf&&t.inheritCategory&&t.category&&t.category!==transactionCategory(db,db.entities[t.id]||t))
  t.inheritCategory=false;
 if(t.type==='savings')t.account='bank';
 validateAccount(db,t);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(t.date))throw Error('יש להזין תאריך תקין');
 if(t.planned&&db.entities[t.planned]?.deleted&&db.entities[t.id]?.planned===t.planned){
  t.planned=null;
 }
 if(t.planned&&(t.type!=='expenses'||db.entities[t.planned]?.transaction===t.id)){
  const plan=db.entities[t.planned],previous=db.entities[t.id];
  // Allow repairs to transactions whose plan type was changed by an older release.
  const legacyMismatch=plan&&!plan.deleted&&plan.type!==t.type&&previous?.planned===t.planned&&previous.type===t.type&&previous.date.slice(0,7)===plan.month&&t.date.slice(0,7)===plan.month;
  if(!legacyMismatch)assertPlanMonth(plan,t);
 }
 // Recurring destination plans must exist before resolving an edited purchase.
 ensureMonth(db,t.date.slice(0,7));
 if(t.type==='expenses'&&!t.refundOf&&t.planned!==null){
  const linked=purchasePlan(db,t,autoMatch);delete t.planned;
  if(linked)t.planned=linked.id;
 }
 return put(db,t);
}
// Explicit allocation never confirms the entire plan or creates a second transaction.
export function budgetOptions(db,t){
 if(t.type!=='expenses'||t.refundOf||!t.date)return [];
 return list(db,'planned').filter(p=>p.type==='expenses'&&p.month===t.date.slice(0,7)
  &&p.budget===true&&p.status==='pending'&&accountOf(p)===accountOf(t));
}
export function allocatePurchase(db,t,planId){
 const old=db.entities[t.id];
 if(t.type!=='expenses'||t.refundOf||old&&(old.type!=='expenses'||old.refundOf||old.deleted||db.entities[old.planned]?.transaction===old.id))
  throw Error('לא ניתן לשנות את השיוך של תנועה זו');
 if(planId&&!budgetOptions(db,t).some(p=>p.id===planId))throw Error('בחרו תקציב פעיל באותו חשבון ובאותו חודש');
 return saveTransaction(db,{...t,planned:planId||null,budgetLink:Boolean(planId)},false);
}
export function addPurchase(db,id,values){
 const p=db.entities[id];
 if(!p||p.deleted||p.type!=='expenses'||p.status==='skipped'||values.date?.slice(0,7)!==p.month)throw Error('יש לשייך את הקנייה לתכנון פעיל באותו חודש');
 const transaction={...values,id:values.id||uid(),kind:'transaction',type:'expenses',planned:p.id};
 validateAccount(db,transaction);
 return put(db,transaction);
}
function actualTotals(db,month){
 let income=0,expenses=0,savings=0,pending=0,estimated=0;
 for(const t of transactions(db,month)){
  const amount=ils(t);
  if(amount===null){pending++;continue}
  if(t.estimated)estimated++;
  if(t.type==='income')income+=amount;
  if(t.type==='expenses')expenses+=t.refundOf?-amount:amount;
  if(t.type==='savings')savings+=amount;
 }
 return {income,expenses,savings,pending,estimated,remain:income-expenses-savings};
}
export function monthlyHistory(db,month,current){
 const months=new Set(list(db,'month').map(m=>m.month).filter(m=>m<=month));
 return [...months].sort().slice(-6).map(m=>{
  const {income,expenses,savings}=m===month&&current?current:actualTotals(db,m);
  return {month:m,income,expenses,savings};
 });
}
export function totals(db,month){
 const actual=actualTotals(db,month),plannedExpenses=monthlyExpenseBudget(db,month);
 let commitments=0,plannedIncome=0,plannedSavings=0,plannedSpecificExpenses=0;
 for(const p of list(db,'planned')){
  if(p.month!==month||p.status==='skipped')continue;
  if(p.type==='income')plannedIncome+=p.amount;
  if(p.type==='savings'){
   plannedSavings+=p.amount;
   if(p.status==='pending')commitments+=p.amount;
  }
  if(p.type==='expenses'){
   plannedSpecificExpenses+=p.amount;
   commitments+=expenseCommitment(db,p);
  }
 }
 return {...actual,available:actual.remain-commitments,commitments,plannedIncome,plannedSavings,
  plannedExpenses,expenseRemaining:plannedExpenses-actual.expenses,plannedSpecificExpenses};
}
function balanceMovement(t){
 const amount=ils(t)??0;
 return t.type==='income'||t.refundOf?amount:-amount;
}
export function setAccountBalance(db,account,date,balance){
 if(!['bank','tenbis'].includes(account)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isSafeInteger(balance))throw Error('יש לבדוק את פרטי היתרה');
 const month=date.slice(0,7);
 const recorded=transactions(db,month).filter(t=>t.date===date&&transactionAccount(db,t)===account).reduce((sum,t)=>sum+balanceMovement(t),0);
 return put(db,{id:'account-balance:'+account+':'+month,kind:'account-balance',account,date,balance,recorded});
}
function carriedBalances(db,month){
 const anchors={bank:null,tenbis:null},balances={bank:0,tenbis:0};
 for(const anchor of list(db,'account-balance')){
  const {account,date}=anchor;
  if(!Object.hasOwn(anchors,account)||date.slice(0,7)>month)continue;
  if(!anchors[account]||date>anchors[account].date){
   anchors[account]=anchor;
   balances[account]=anchor.balance-anchor.recorded;
  }
 }
 const end=month+'-31';
 for(const t of list(db,'transaction')){
  if(t.date>end)continue;
  const account=transactionAccount(db,t),anchor=anchors[account];
  if(!anchor||t.date>=anchor.date)balances[account]+=balanceMovement(t);
 }
 return balances;
}
export function monthlyBalances(db,month){
 const bank={income:0,expenses:0,savings:0,commitments:0,plannedIncome:0,plannedExpenses:0,plannedSavings:0};
 const tenbis={income:0,expenses:0,savings:0,commitments:0,plannedIncome:0,plannedExpenses:0,plannedSavings:0};
 const accounts={bank,tenbis};
 for(const t of transactions(db,month)){
  const amount=ils(t);if(amount===null)continue;
  const bucket=accounts[transactionAccount(db,t)];
  if(t.type==='income')bucket.income+=amount;
  if(t.type==='expenses')bucket.expenses+=t.refundOf?-amount:amount;
  if(t.type==='savings')bucket.savings+=amount;
 }
 for(const p of list(db,'planned').filter(p=>p.month===month&&p.status!=='skipped')){
  const bucket=accounts[accountOf(p)];
  if(p.type==='income')bucket.plannedIncome+=p.amount;
  if(p.type==='expenses'){bucket.plannedExpenses+=p.amount;bucket.commitments+=expenseCommitment(db,p)}
  if(p.type==='savings'){bucket.plannedSavings+=p.amount;if(p.status==='pending')bucket.commitments+=p.amount}
 }
 const remaining=carriedBalances(db,month);
 for(const [account,bucket] of Object.entries(accounts)){
  bucket.remaining=remaining[account];
  bucket.available=bucket.remaining-bucket.commitments;
  bucket.monthlyRemaining=bucket.income-bucket.expenses-bucket.savings;
  bucket.plannedMonthlyRemaining=bucket.plannedIncome-bucket.plannedExpenses-bucket.plannedSavings;
 }
 return accounts;
}
export function spent(db,month,category){return transactions(db,month).filter(t=>t.type==='expenses'&&transactionCategory(db,t)===category).reduce((s,t)=>s+(ils(t)||0)*(t.refundOf?-1:1),0)}
// Scope the index to one open form. A match is a suggestion, never a merge.
export function duplicateKey(t){
 if(t.refundOf||!t.date)return null;
 const place=normalizeName(t.place||t.name);
 return place?JSON.stringify([t.type,t.date,accountOf(t),t.currency||'ILS',place,t.amount]):null;
}
export function duplicateIndex(db,month,excludeId){
 const index=new Map();
 for(const t of transactions(db,month)){
  if(t.id===excludeId)continue;
  const key=duplicateKey(t);
  if(!key)continue;
  if(!index.has(key))index.set(key,[]);
  index.get(key).push(t);
 }
 return index;
}
export function linkConfirmation(db,id,transactionId,{amount,date,splits,goal}){
 const p=db.entities[id],t=db.entities[transactionId];
 if(!p||p.kind!=='planned'||p.deleted||!planAwaitsConfirmation(db,p)||
    !t||t.kind!=='transaction'||t.deleted||t.planned||t.refundOf||!duplicateKey(t)||
    duplicateKey(t)!==duplicateKey({...p,amount,date,currency:'ILS'}))
  throw Error('התנועה כבר אינה מתאימה לתכנון');
 assertPlanMonth(p,t);
 const linked={...t,planned:id};
 if(p.type==='savings'&&(splits||p.splits)){
  const parts=splits===undefined?p.splits:splits;
  if(!parts||goal)throw Error('יש לבדוק את החלוקה לפני הקישור');
  if(t.goal||t.splits&&JSON.stringify(t.splits)!==JSON.stringify(parts))throw Error('לתנועה קיימת חלוקה שונה. יש להתאים אותה לפני הקישור');
  linked.splits=parts;
  validateSplits(linked);
 }
 put(db,linked);
 put(db,{...p,status:'paid',transaction:t.id,linkedExisting:true,...(linked.splits&&!t.splits?{linkedSplits:linked.splits}:{})});
}
export function undoConfirmation(db,id){
 const p=db.entities[id],t=db.entities[p?.transaction];
 if(!p||p.deleted||p.status!=='paid'||!t||t.deleted||t.planned!==id)throw Error('האישור כבר אינו זמין');
 if(!p.linkedExisting){deleteTransaction(db,t.id);return}
 const original={...t,planned:null};
 const {linkedSplits,...plan}=p;
 if(linkedSplits&&JSON.stringify(t.splits)===JSON.stringify(linkedSplits))delete original.splits;
 put(db,original);
 put(db,{...plan,status:'pending',transaction:null,linkedExisting:false});
}
export function confirmationDate(p){return dateFor(p.month,p.type==='expenses'||p.day==null?Number(today().slice(-2)):p.day)}
export function confirm(db,id,changes={}){
 const p=db.entities[id];
 if(!p||p.kind!=='planned'||p.deleted||!planAwaitsConfirmation(db,p))throw Error('הפריט כבר אושר או דולג');
 const originalId='transaction:'+p.id,occupied=db.entities[originalId];
 // An old confirmation can survive as a detached transaction in another month.
 const transactionId=occupied&&!occupied.deleted&&occupied.planned!==p.id?originalId+':'+p.rev:originalId;
 const values={kind:'transaction',type:p.type,name:p.name,category:p.category,place:p.place,...(p.type==='savings'&&p.goal?{goal:p.goal}:{}),amount:p.amount,currency:'ILS',account:accountOf(p),date:confirmationDate(p),...changes,id:transactionId,planned:p.id};
 if(values.type==='savings'){
  values.account='bank';
  if(p.splits&&!Object.hasOwn(changes,'splits')&&!changes.goal)values.splits=p.splits;
  if(values.splits)values.goal='';
  validateSplits(values);
 }
 assertPlanMonth(p,values);
 validateAccount(db,values);
 const t=put(db,values);
 put(db,{...p,status:'paid',transaction:t.id,linkedExisting:false});
 return t;
}
export function deleteTransaction(db,id){
 const t=db.entities[id];
 if(list(db,'transaction').some(x=>x.refundOf===id))throw Error('יש למחוק תחילה את ההחזרים המקושרים');
 remove(db,id);
 const plan=t?.planned&&db.entities[t.planned];
 // A purchase can count against a plan without being its confirmation.
 if(plan&&!plan.deleted&&plan.transaction===id){
  put(db,{...plan,status:plan.status==='paid'?'pending':plan.status,transaction:null,linkedExisting:false});
 }
}
export function refundableAmount(db,original){
 if(!original||original.deleted||original.type!=='expenses'||original.refundOf)return 0;
 const returned=list(db,'transaction').filter(t=>t.refundOf===original.id).reduce((sum,t)=>sum+t.amount,0);
 return Math.max(0,original.amount-returned);
}
export function refund(db,id,amount,date){const original=db.entities[id];if(!(amount>0)||amount>refundableAmount(db,original))throw Error('ההחזר גדול מיתרת ההוצאה');return put(db,{kind:'transaction',type:'expenses',name:`החזר · ${original.name}`,category:original.category,inheritCategory:true,place:original.place,amount,currency:original.currency,date,refundOf:id})}
export function validate(db){if(!db||db.schema!==1||typeof db.id!=='string'||!db.entities||typeof db.entities!=='object'||Array.isArray(db.entities)||Object.keys(db.entities).length>100000)throw Error('קובץ נתונים לא תקין');for(const [id,e] of Object.entries(db.entities)){if(e.id!==id||typeof e.kind!=='string'||(e.amount!==undefined&&(!Number.isSafeInteger(e.amount)||e.amount<0)))throw Error('רשומה לא תקינה בקובץ');}return db}
function orderedValue(value){
 if(Array.isArray(value))return value.map(orderedValue);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,orderedValue(value[key])]));
 return value;
}
function sameEntity(a,b){
 const {rev:aRev,updatedAt:aUpdated,...fieldsA}=a,{rev:bRev,updatedAt:bUpdated,...fieldsB}=b;
 return JSON.stringify(orderedValue(fieldsA))===JSON.stringify(orderedValue(fieldsB));
}
export function merge(base,local,remote){validate(remote);if(local.id!==remote.id)throw Error('זהו גיבוי של כספת אחרת. יש לשחזר אותו במקום לסנכרן');const merged=copy(local),conflicts=[];for(const id of new Set([...Object.keys(local.entities),...Object.keys(remote.entities)])){const l=local.entities[id],r=remote.entities[id],b=base?.entities?.[id];if(!l){merged.entities[id]=r;continue}if(!r)continue;if(l.rev===r.rev)continue;if(l.rev===b?.rev){merged.entities[id]=r;continue}if(r.rev===b?.rev||sameEntity(l,r))continue;conflicts.push({id,local:l,remote:r});}merged.rates={...remote.rates,...local.rates};return {merged,conflicts}}
export function reportRows(db){
 const types={income:'הכנסה',expenses:'הוצאה',savings:'חיסכון'};
 const actual=list(db,'transaction').map(t=>{
  const amount=ils(t),sign=t.refundOf?-1:1;
  return [t.date,types[t.type],t.name,db.entities[transactionCategory(db,t)]?.name||'',sign*t.amount/100,t.currency,amount===null?'':sign*amount/100,
   t.rate??'',t.rateDate??'',t.estimated?'כן':'לא',t.refundOf?'כן':'לא','בפועל',t.date.slice(0,7),t.place||''];
 });
 const planned=list(db,'planned').map(p=>[
  p.day==null?'':dateFor(p.month,p.day),types[p.type],p.name,db.entities[p.category]?.name||'',p.amount/100,'ILS',p.amount/100,
  '','','','','תכנון',p.month,p.place||''
 ]);
 const rows=[...actual,...planned].sort((a,b)=>a[12].localeCompare(b[12])||a[0].localeCompare(b[0]));
 const header=['תאריך','סוג','שם','קטגוריה','סכום מקורי','מטבע','סכום בשקלים','שער','תאריך שער','הערכה','החזר','מקור','חודש','מקום'];
 return {header,rows};
}
export function csv(db){
 const {header,rows}=reportRows(db);
 const cell=value=>{
  if(typeof value==='number'&&Number.isFinite(value))return String(value);
  const text=String(value??'');
  const safe=/^\s*[=+@-]|^[\t\r\n]/.test(text)?"'"+text:text;
  return '"'+safe.replaceAll('"','""')+'"';
 };
 return '\ufeff'+[header,...rows].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
export function applyDefault(db,month){const m=ensureMonth(db,month);put(db,{...m,budgets:list(db,'category').map(c=>({category:c.id,amount:c.budget||0}))});for(const t of list(db,'template')){const existing=list(db,'planned').find(p=>p.month===month&&p.template===t.id);if(existing)continue;put(db,{id:'planned:'+month+':'+t.id,kind:'planned',month,type:t.type,name:t.name,category:t.category||'',place:t.place||'',amount:t.amount,day:t.day??null,template:t.id,status:'pending'})}}

// Suggest only open items in the same account. A suggestion never posts a transaction.
export function planMatches(db,t){
 const place=normalizeName(t.place),name=normalizeName(t.name);
 if(!place||!name||!t.date||t.refundOf)return [];
 const month=t.date.slice(0,7);
 return list(db,'planned').filter(p=>p.month===month&&p.type===t.type&&accountOf(p)===accountOf(t)
  &&(p.place?normalizeName(p.place)===place:normalizeName(p.name)===name)&&planAwaitsConfirmation(db,p))
  .sort((a,b)=>Number(normalizeName(b.name)===name)-Number(normalizeName(a.name)===name)||comparePlannedRecords(a,b));
}
// A stable ID lets the existing three-way merge reconcile the same statement
// on two devices. Validate the entire selection before adding any records.
export function importBankBatch(db,month,items){
 const known=new Set(list(db,'transaction').map(t=>t.bankKey).filter(Boolean));
 const records=items.map(t=>{
  const id='bank-import:'+t.bankKey;
  if(!/^[a-f0-9]{64}(:[1-9]\d*)?$/.test(t.bankKey)||known.has(t.bankKey)||
     (db.entities[id]&&!db.entities[id].deleted)||t.date.slice(0,7)!==month||
     !['income','expenses'].includes(t.type)||!Number.isSafeInteger(t.amount)||t.amount<=0)
   throw Error('הנתונים השתנו. יש לבחור שוב את הקובץ.');
  known.add(t.bankKey);
  return {id,kind:'transaction',bankKey:t.bankKey,name:t.name,place:t.place,category:t.category||'',
   date:t.date,amount:t.amount,type:t.type,currency:'ILS',account:'bank',planned:null};
 });
 if(!records.length)return;
 ensureMonth(db,month);
 for(const record of records)put(db,record);
}
export function recordEntry(db,t,planId){
 if(!planId)return saveTransaction(db,{...t,planned:null},false);
 if(!planMatches(db,t).some(p=>p.id===planId))throw Error('ההתאמה כבר אינה זמינה. יש לבדוק את התכנון');
 if(t.type==='savings'&&!t.goal&&!t.splits&&db.entities[planId].splits)t={...t,splits:db.entities[planId].splits};
 if(t.type==='savings'&&!t.goal&&!t.splits&&db.entities[planId].goal)t={...t,goal:db.entities[planId].goal};
 return confirm(db,planId,t);
}

export function outlook(db,month,balances=monthlyBalances(db,month),date=today()){
 const remainingDays=Number(dateFor(month,31).slice(-2))-Number(date.slice(-2))+1;
 const accounts={};
 const plans=list(db,'planned').filter(p=>p.month===month);
 const all=list(db,'transaction');
 for(const [id,b] of Object.entries(balances)){
  const income=plans.filter(p=>p.type==='income'&&accountOf(p)===id&&planAwaitsConfirmation(db,p)).reduce((sum,p)=>sum+p.amount,0);
  const available=b.remaining-b.commitments;
  const laterCredits=all.filter(t=>t.date>date&&t.date.slice(0,7)===month&&transactionAccount(db,t)===id&&(t.type==='income'||t.refundOf))
   .reduce((sum,t)=>sum+balanceMovement(t),0);
  const incomplete=all.some(t=>t.date.slice(0,7)<=month&&transactionAccount(db,t)===id&&ils(t)===null);
  accounts[id]={projected:available+income,daily:month===date.slice(0,7)?Math.max(0,Math.floor((available-laterCredits)/remainingDays)):null,incomplete};
 }
 const previous=nextMonth(month,-1),day=month===date.slice(0,7)?Number(date.slice(-2)):31;
 const expenses=m=>transactions(db,m).filter(t=>t.type==='expenses'&&t.date<=dateFor(m,day));
 const current=expenses(month),past=expenses(previous);
 const net=rows=>rows.reduce((sum,t)=>sum+(t.refundOf?-1:1)*ils(t),0);
 const delta=past.length&&![...current,...past].some(t=>ils(t)===null)?net(current)-net(past):null;
 const increases=[];
 for(const t of current){
  const series=db.entities[t.planned]?.template;
  if(!series||t.refundOf||ils(t)===null)continue;
  const prior=transactions(db,previous).filter(x=>x.type==='expenses'&&!x.refundOf&&db.entities[x.planned]?.template===series);
  if(prior.length===1&&ils(prior[0])!==null&&ils(t)>ils(prior[0]))increases.push({name:t.name,diff:ils(t)-ils(prior[0])});
 }
 return {accounts,delta,increases};
}

// Project unopened months on a private copy. Actual balances already include posted entries.
export function yearForecast(db,start=monthNow()){
 const work=copy(db),months=Array.from({length:13},(_,i)=>nextMonth(start,i));
 for(const month of months)ensureMonth(work,month);
 return readView(work,()=>{
  const adjustments={bank:0,tenbis:0},anchors=list(work,'account-balance');
  const plans=list(work,'planned'),all=list(work,'transaction');
  return months.map(month=>{
   const balances=monthlyBalances(work,month),row={month};
   for(const [id,b] of Object.entries(balances)){
    const anchor=anchors.filter(a=>a.account===id&&a.date.slice(0,7)<=month).sort((a,b)=>b.date.localeCompare(a.date))[0];
    if(anchor?.date.slice(0,7)===month)adjustments[id]=0;
    for(const p of plans){
     if(p.month!==month||accountOf(p)!==id)continue;
     if(p.type==='expenses'){adjustments[id]-=expenseCommitment(work,p);continue}
     if(!planAwaitsConfirmation(work,p))continue;
     adjustments[id]+=p.type==='income'?p.amount:-p.amount;
    }
    const incomplete=all.some(t=>t.date.slice(0,7)<=month&&(!anchor||t.date>=anchor.date)&&transactionAccount(work,t)===id&&ils(t)===null);
    row[id]=incomplete?null:b.remaining+adjustments[id];
   }
   return row;
  }).slice(1);
 });
}

export function categoryLimit(db,category,month){
 const rule=db.entities['limit:'+category];
 const current=rule?.changes?.filter(c=>c.from<=month).at(-1);
 return rule?.months?.[month]??current?.amount??0;
}
export function setCategoryLimit(db,category,month,amount,scope){
 if(db.entities[category]?.kind!=='category'||!Number.isSafeInteger(amount)||amount<0||!['month','future'].includes(scope)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('יש לבדוק את התקציב');
 const id='limit:'+category,rule=db.entities[id],months={...rule?.months};
 let changes=rule?.changes||[];
 if(scope==='month')months[month]=amount;
 else{
  delete months[month];
  changes=[...changes.filter(c=>c.from!==month),{from:month,amount}].sort((a,b)=>a.from.localeCompare(b.from));
 }
 return put(db,{kind:'category-limit',id,category,changes,months});
}

// Date arithmetic uses calendar days, independent of DST on the sender.
function shiftDay(date,days){
 const d=new Date(date+'T12:00:00Z');
 d.setUTCDate(d.getUTCDate()+days);
 return d.toISOString().slice(0,10);
}
export function smartReport(db,date=today()){
 const month=date.slice(0,7),tomorrow=shiftDay(date,1),yesterday=shiftDay(date,-1);
 const all=list(db,'transaction'),plans=list(db,'planned'),alerts=[];
 const summary=(from,to)=>{
  const result={from,to,income:0,expenses:0,savings:0,missing:0};
  for(const t of all){
   if(t.date<from||t.date>to)continue;
   const amount=ils(t);
   if(amount===null){result.missing++;continue}
   result[t.type]+=t.refundOf?-amount:amount;
  }
  return result;
 };
 const weekly=summary(shiftDay(date,-7),yesterday);
 const monthly=summary(nextMonth(month,-1)+'-01',shiftDay(month+'-01',-1));
 const spent=new Map(),movements=new Map();
 let bank=monthlyBalances(db,month).bank.remaining;
 const add=(map,k,n)=>map.set(k,(map.get(k)||0)+n);
 for(const t of all){
  if(!t.date.startsWith(month))continue;
  if(t.type==='expenses'&&ils(t)!==null)add(spent,transactionCategory(db,t),(t.refundOf?-1:1)*ils(t));
  if(t.date>date&&transactionAccount(db,t)==='bank'){
   bank-=balanceMovement(t);add(movements,t.date,balanceMovement(t));
  }
 }
 for(const p of plans){
  if(p.month!==month)continue;
  const amount=p.type==='expenses'?expenseCommitment(db,p):planAwaitsConfirmation(db,p)?p.amount:0;
  if(!amount)continue;
  if(p.type==='expenses')add(spent,p.category,amount);
  if(accountOf(p)==='bank'){
   const due=p.day?dateFor(month,p.day):dateFor(month,31);
   add(movements,due<date?date:due,p.type==='income'?amount:-amount);
  }
 }
 for(const [id,value] of spent){
  const limit=categoryLimit(db,id,month);
  if(limit&&value>limit)alerts.push({kind:'budget',name:db.entities[id]?.name||'קטגוריה',amount:value-limit});
 }
 const missing=all.some(t=>t.date.slice(0,7)<=month&&transactionAccount(db,t)==='bank'&&ils(t)===null);
 if(!missing){
  if(bank<0)alerts.push({kind:'bank',date,amount:-bank});
  else for(const day of [...movements.keys()].sort()){
   bank+=movements.get(day);
   if(bank<0){alerts.push({kind:'bank',date:day,amount:-bank});break}
  }
 }
 const renewals=tomorrow.startsWith(month)?db:copy(db);
 if(renewals!==db)ensureMonth(renewals,tomorrow.slice(0,7));
 for(const p of pendingPlansForDate(renewals,tomorrow)){
  if(p.type==='expenses'&&p.template&&(p.category==='default:category:communications'||db.entities[p.category]?.name==='מנויים'))
   alerts.push({kind:'renewal',name:p.name,amount:p.amount});
 }
 if(new Date(date+'T12:00:00Z').getUTCDay()===0)alerts.push({kind:'week'});
 if(date.endsWith('-01'))alerts.push({kind:'month'});
 return {alerts,weekly,monthly,missing};
}

export function integrityIssues(db,month){
 validate(db);
 const issues=new Set(),refunds=new Map();
 for(const t of list(db,'transaction')){
  if(!/^\d{4}-(0[1-9]|1[0-2])-\d\d$/.test(t.date)||dateFor(t.date.slice(0,7),t.date.slice(-2))!==t.date)issues.add('תאריך תנועה לא תקין');
  if(!Number.isSafeInteger(t.amount)||!['income','expenses','savings'].includes(t.type))issues.add('פרטי תנועה חסרים');
  if(t.refundOf){
   const source=db.entities[t.refundOf];
   const total=(refunds.get(t.refundOf)||0)+t.amount;
   refunds.set(t.refundOf,total);
   if(!source||source.deleted||source.kind!=='transaction'||source.currency!==t.currency||total>source.amount)issues.add('החזר לא תואם לתנועה המקורית');
  }
 }
 for(const p of list(db,'planned')){
  if(p.status!=='paid')continue;
  const t=db.entities[p.transaction];
  if(!t||t.deleted||t.kind!=='transaction'||t.planned!==p.id||t.type!==p.type||t.date?.slice(0,7)!==p.month)issues.add('תכנון מאושר ללא תנועה תואמת');
 }
 if(month){
  const {bank,tenbis}=monthlyBalances(db,month),sum=totals(db,month);
  for(const type of ['income','expenses','savings'])if(bank[type]+tenbis[type]!==sum[type])issues.add('פער בסיכומי החודש');
  if(sum.pending)issues.add('חסרים שערי המרה לחישוב החודש');
 }
 return [...issues];
}

// Posted deposits are the cash ledger. Allocation deltas only change the
// portfolio view and are never included in bank movements or monthly totals.
export const savingKey=value=>String(value??'').trim().normalize('NFC').replace(/\s+/g,' ').toLowerCase();
// A historical deposit already contributes to the portfolio and monthly cash flow.
export function assignSavingsPlace(db,id,rev,place){
 const t=db.entities[id];
 if(!t||t.deleted||t.kind!=='transaction'||t.type!=='savings'||savingKey(t.place)||t.rev!==rev)
  throw Error('ההפקדה השתנתה. יש לפתוח את הרשימה מחדש');
 const name=String(place??'').trim();
 if(!name||name.length>120)throw Error('יש להזין מקום חיסכון');
 return put(db,{...t,place:name});
}
export function savingsPortfolio(db,month){
 const places=new Map(),goals=new Map();
 function placeFor(name){
  const key=savingKey(name);
  if(!places.has(key))places.set(key,{name:name||'',total:0,free:0,goals:new Map(),pending:0});
  return places.get(key);
 }
 function goalFor(name){
  const key=savingKey(name);
  if(!goals.has(key))goals.set(key,{name,total:0,target:0,parts:new Map()});
  return goals.get(key);
 }
 function add(place,name,amount){
  place.total+=amount;
  if(!savingKey(name)){place.free+=amount;return}
  const key=savingKey(name),goal=goalFor(name);
  place.goals.set(key,(place.goals.get(key)||0)+amount);
  if(place.goals.get(key))goal.parts.set(place.name,place.goals.get(key));
  else goal.parts.delete(place.name);
  goal.total+=amount;
 }
 for(const t of list(db,'transaction')){
  if(t.type!=='savings'||t.date.slice(0,7)>month)continue;
  const place=placeFor(t.place),amount=ils(t);
  if(amount===null){place.pending++;continue}
  const linked=t.planned&&db.entities[t.planned];
  const inherited=linked?.linkedExisting&&linked.transaction===t.id&&!linked.deleted?linked.goal:'';
  // A device still on the previous release may have confirmed without writing the split.
  const parts=t.splits===undefined&&!t.goal&&linked?.transaction===t.id&&linked.amount===amount?linked.splits:t.splits;
  if(parts?.length){
   // Convert cumulative shares, so currency rounding never creates an extra agora.
   let original=0,posted=0;
   for(const row of parts){
    original+=row.amount;
    const through=ils({...t,amount:original});
    add(place,row.name,through-posted);posted=through;
   }
   if(amount!==posted)add(place,'',amount-posted);
  }else add(place,t.goal||inherited,amount);
 }
 for(const a of list(db,'saving-allocation')){
  if(a.month>month)continue;
  const place=placeFor(a.place);
  for(const row of a.rows)add(place,row.name,row.delta);
 }
 for(const target of list(db,'saving-target'))if(target.amount)goalFor(target.name).target=target.amount;
 return {places,goals,total:[...places.values()].reduce((sum,p)=>sum+p.total,0)};
}
export function setSavingsAllocation(db,month,place,total,rows){
 const valid=n=>Number.isSafeInteger(n)&&n>=0;
 const key=savingKey(place);
 if(!key||!valid(total)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('יש לבדוק את המקום, החודש והשווי');
 const {places,goals}=savingsPortfolio(db,month),old=places.get(key);
 if(old?.pending)throw Error('יש להמתין לשער הדולר לפני עדכון השווי');
 const amounts=new Map();
 let free=total;
 for(const {name,amount} of rows){
  const id=savingKey(name);
  if(!id||!valid(amount)||amounts.has(id))throw Error('יש להזין סכומים ושמות שונים למטרות');
  amounts.set(id,{name:name.trim(),amount});free-=amount;
 }
 if(free<0)throw Error('סכום המטרות גבוה משווי החיסכון');
 const id='saving-allocation:'+month+':'+key,previous=db.entities[id];
 const changes=new Map((previous?.rows||[]).map(r=>[savingKey(r.name),r]));
 function adjust(name,difference){
  const k=savingKey(name),delta=(changes.get(k)?.delta||0)+difference;
  if(delta)changes.set(k,{name,delta});else changes.delete(k);
 }
 for(const k of new Set([...(old?.goals.keys()||[]),...amounts.keys()])){
  adjust(goals.get(k)?.name||amounts.get(k).name,(amounts.get(k)?.amount||0)-(old?.goals.get(k)||0));
 }
 adjust('',free-(old?.free||0));
 return put(db,{id,kind:'saving-allocation',month,place:place.trim(),rows:[...changes.values()]});
}
export function setSavingsTarget(db,name,amount){
 const key=savingKey(name);
 if(!key||!Number.isSafeInteger(amount)||amount<0)throw Error('יש לבדוק את המטרה ואת סכום היעד');
 return put(db,{kind:'saving-target',id:'saving-target:'+key,name:name.trim(),amount});
}
