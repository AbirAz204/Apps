import {bankMonths,identify,readBankFile} from './bank.js?v=1.17.62';
import * as M from './model.js?v=1.17.62';
import {xlsx} from './xlsx.js?v=1.17.62';
import * as V from './vault.js?v=1.17.62';
import * as S from './sync.js?v=1.17.62';
import {rememberSession,restoreSession,forgetSession} from './session.js?v=1.17.62';
import {seedDefaults,hasUserContent,findPlace,placeLookup,normalizeName,categoryGroup,expenseGroupLabels,isFoodCategory,suggestedPlaceCategory} from './defaults.js?v=1.17.62';
import {formatAmountInput,parseAmountInput,groupAmountField,deleteAcrossAmountSeparator} from './amounts.js?v=1.17.62';
import {startUpdates} from './updates.js?v=1.17.62';
import * as P from './push.js?v=1.17.62';
const root=document.querySelector('#root'),modal=document.querySelector('#modal');
let db=null,key=null,raw=null,month=M.monthNow(),view='overview',saving=Promise.resolve(),syncing=false,syncHealth='idle',syncMessage='',autoTimer=null,lastFocus=null,uiEpoch=0;
let expenseOrder='date';
const collapsedPlanSections=new Set();
// Scroll belongs to the page and month that are currently rendered, not the
// destination selected by a navigation click. Keep only offsets in this tab.
const scrollPositions=new Map();let scrollWriteTimer;
try{for(const [id,top] of JSON.parse(sessionStorage.getItem('osh.scroll.v1')||'[]'))if(typeof id==='string'&&Number.isFinite(top)&&top>=0)scrollPositions.set(id,top)}catch{}
function persistScroll(){clearTimeout(scrollWriteTimer);try{sessionStorage.setItem('osh.scroll.v1',JSON.stringify([...scrollPositions]))}catch{}}
function rememberScroll(main=root.querySelector('#main')){
 if(!main?.isConnected||!main.dataset.scrollKey)return;
 scrollPositions.set(main.dataset.scrollKey,main.scrollTop);
 clearTimeout(scrollWriteTimer);scrollWriteTimer=setTimeout(persistScroll,150);
}
const labels={overview:'בית',plan:'תכנון',income:'הכנסות',expenses:'הוצאות',savings:'חסכונות'};
const pageStateKey='osh.page.v1';
// Browser history contains only a per-session marker and navigation state.
// Drafts, search terms and transaction IDs stay out of the history entries.
const routes=window.history;
let routeSession='',returning=false;
// Some mobile browsers throttle history writes during rapid taps. Keep
// navigation working even when a history entry cannot be recorded.
function recordRoute(state,replace=false){
 try{
  if(replace)routes.replaceState(state,'');
  else routes.pushState(state,'');
 }catch(error){if(error.name!=='SecurityError')throw error}
}
function routePage(){
 if(!db||!key||!routeSession||returning)return;
 const current=routes.state;
 if(current?.osh===routeSession&&(current.sheet||current.view===view&&current.month===month))return;
 const state={osh:routeSession,view,month};
 recordRoute(state,current?.osh!==routeSession);
}
function markSheet(){
 if(!key||!db||!routeSession||returning||routes.state?.sheet)return;
 routePage();
 if(routes.state?.osh===routeSession)recordRoute({...routes.state,sheet:true});
}
function leaveSheet(){
 if(!returning&&routes.state?.osh===routeSession&&routes.state.sheet){
  returning=true;
  routes.back();
 }
}
window.addEventListener('popstate',event=>{
 const consumed=returning;
 returning=false;
 if(!key||!db)return;
 if(consumed){
  routePage();
  if(modal.open)markSheet();
  return;
 }
 if(modal.open){
  const prompt=modal.querySelector('.leave-form[open]');
  if(prompt)prompt.close();
  else dismissSheet(true);
  if(modal.open)markSheet();
  return;
 }
 const state=event.state;
 if(state?.osh!==routeSession||state.sheet||!Object.hasOwn(labels,state.view)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(state.month))return;
 if(view===state.view&&month===state.month)return;
 view=state.view;month=state.month;render();
});
function persistPage(){
 routePage();
 try{sessionStorage.setItem(pageStateKey,JSON.stringify({id:db.id,view,month}))}catch{}
}
function restorePage(){
 view='overview';
 month=M.monthNow();
 try{
  const saved=JSON.parse(sessionStorage.getItem(pageStateKey));
  if(saved?.id!==db.id)return;
  if(Object.hasOwn(labels,saved.view))view=saved.view;
  if(/^\d{4}-(0[1-9]|1[0-2])$/.test(saved.month))month=saved.month;
 }catch{}
}
const paths={
 bank:'M2 9h20L12 3 2 9ZM5 12v6m7-6v6m7-6v6M3 21h18',
 repeat:'M3 10V8a4 4 0 0 1 4-4h12m-3-3 3 3-3 3M21 14v2a4 4 0 0 1-4 4H5m3-3-3 3 3 3',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',plus:'M12 5v14M5 12h14',x:'M6 6l12 12M18 6 6 18',overview:'m3 10 9-7 9 7v10H3ZM9 20v-7h6v7',plan:'M5 5h14v16H5ZM8 2v6M16 2v6M5 10h14',income:'M3 6h18v14H3ZM3 10h18M16 14h3',expenses:'M5 7h14l2 13H3ZM8 8V5a4 4 0 0 1 8 0v3',savings:'m3 8 9-5 9 5ZM4 9h16M6 10v8M12 10v8M18 10v8M3 21h18',settings:'M10 2h4l.6 2.7 1.5.9 2.7-.8 2 3.4-2 2v1.7l2 2-2 3.4-2.7-.8-1.5.9L14 20h-4l-.6-2.6-1.5-.9-2.7.8-2-3.4 2-2v-1.7l-2-2 2-3.4 2.7.8 1.5-.9L10 2Z M15 11a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',left:'m14 6-6 6 6 6',right:'m10 6 6 6-6 6',down:'m6 9 6 6 6-6',check:'m5 12 4 4 10-10',lock:'M5 10h14v11H5ZM8 10V6a4 4 0 0 1 8 0v4',edit:'M4 20h4L20 8l-4-4L4 16Zm10-14 4 4',chart:'M4 3v18h17M8 17v-6M13 17V7M18 17V4'};
const icon=n=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]||paths.plan}"/></svg>`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formats=new Map();
function money(minor=0,currency='ILS'){
 const key=currency+(minor%100?'fraction':'whole');
 if(!formats.has(key))formats.set(key,new Intl.NumberFormat(currency==='USD'?'en-US':'he-IL',{
 style:'currency',currency,minimumFractionDigits:minor%100?2:0,maximumFractionDigits:2
}));return formats.get(key).format((minor||0)/100);
}
const color=n=>n<0?'negative':n>0?'positive':'zero';
const numberInput=(name,value='')=>`<input name="${name}" type="text" inputmode="decimal" dir="ltr" data-amount-input value="${esc(formatAmountInput(value))}" required>`;
const numericField='input[data-amount-input],input[data-numeric-caret]';
let firstNumericTap=null;
document.addEventListener('pointerdown',event=>{
 const input=event.target.closest(numericField);
 firstNumericTap=input&&input!==document.activeElement?input:null;
});
document.addEventListener('click',event=>{
 if(event.target===firstNumericTap&&document.activeElement===firstNumericTap){
  const end=firstNumericTap.value.length;
  firstNumericTap.setSelectionRange(end,end);
 }
 firstNumericTap=null;
});
document.addEventListener('input',event=>{
 if(event.target.matches('[data-amount-input]')&&!event.isComposing){
  const incremental=event.inputType?.startsWith('delete')||(event.inputType==='insertText'&&/^[0-9.]$/.test(event.data??''));
  groupAmountField(event.target,incremental);
 }
});
document.addEventListener('compositionend',event=>{
 if(event.target.matches('[data-amount-input]'))groupAmountField(event.target);
});
document.addEventListener('beforeinput',event=>{
 if(event.target.matches('[data-amount-input]'))deleteAcrossAmountSeparator(event,event.target);
});
const brand=()=>`<div class="brand"><img src="./logo.svg?v=${M.VERSION}" alt=""><div class="brand-name">Osh<small dir="ltr">v${M.VERSION}</small></div></div>`;
let undoState=null,baseline=null,toastTimer;
let smartRequested=location.hash==='#smart';
let requestedPlan='';
function requestReview(id){
 if(typeof id!=='string'||!/^[-\w:.]{1,200}$/.test(id))return;
 requestedPlan=id;
 if(db&&key&&!modal.open&&!syncing)resumeReview();
}
function readReviewLink(){
 if(!location.hash.startsWith('#review='))return;
 const id=new URLSearchParams(location.hash.slice(1)).get('review');
 routes.replaceState(routes.state,'',location.pathname+location.search);
 requestReview(id);
}
function resumeReview(){
 if(!requestedPlan||!db||!key||modal.open||syncing)return;
 if(db.connection&&navigator.onLine){sync().catch(()=>{});return}
 showReview();
}
function showReview(){
 if(!requestedPlan||!db||!key||modal.open||syncing)return;
 const id=requestedPlan;
 requestedPlan='';
 if(syncHealth==='conflict'||syncHealth==='error'){toast('יש לסנכרן את הנתונים לפני שינוי התנועה');return}
 const current=M.monthNow();
 if(!db.entities[id]&&id.startsWith('planned:'+current+':'))M.ensureMonth(db,current);
 const plan=db.entities[id];
 if(!plan||plan.deleted||plan.kind!=='planned'||!M.planAwaitsConfirmation(db,plan)){
  toast('התנועה כבר טופלה או אינה זמינה');return;
 }
 month=plan.month;view=plan.type;render();
 reviewConfirmation(plan,false,true);
}
readReviewLink();
window.addEventListener('hashchange',readReviewLink);
function revealSmart(){
 if(!smartRequested||!db||!key||modal.open)return;
 smartRequested=false;
 if(location.hash==='#smart')window.history.replaceState(null,'',location.pathname+location.search);
 sheet('התראות וסיכומים',smartCard());
 const card=modal.querySelector('.smart-card');
 card.open=true;card.querySelector('details').open=true;
}
navigator.serviceWorker?.addEventListener('message',event=>{
 if(event.data?.type==='osh-review')requestReview(event.data.planId);
 if(event.data?.type==='osh-smart'){
  smartRequested=true;revealSmart();
 }
});
const toastElement=document.querySelector('#toast');
new ResizeObserver(()=>{
 document.documentElement.style.setProperty('--toast-height',toastElement.offsetHeight+'px');
}).observe(toastElement);
function toast(text,offer=false){
 const e=toastElement;
 clearTimeout(toastTimer);e.textContent=text;
 if(offer)e.insertAdjacentHTML('beforeend',action('revert-last','ביטול','type="button"'));
 else undoState=null;
 toastTimer=setTimeout(()=>{e.replaceChildren();undoState=null},offer?8500:3500);
}
async function changed(msg){
 const active=key;
 const edits=msg&&baseline?Object.values(db.entities).filter(x=>x.rev!==baseline[x.id]?.rev).map(x=>({id:x.id,rev:x.rev,before:baseline[x.id]})):[];
 await save();
 if(active!==key||!db)return;
 render();
 if(msg){
  undoState=edits.length?{edits,id:db.id}:null;
  toast(msg,Boolean(undoState));
 }
}
async function revertLast(){
 const state=undoState;
 if(!state||!db||modal.open)return;
 if(state.id!==db.id||state.edits.some(x=>db.entities[x.id]?.rev!==x.rev)){
  toast('הרשומות השתנו מאז הפעולה. הביטול נעצר');return;
 }
 undoState=null;
 for(const x of state.edits){
  if(x.before)M.put(db,x.before);
  else M.remove(db,x.id);
 }
 await changed();toast('הפעולה בוטלה');
}
function smartCard(){
 const {alerts,missing,weekly,monthly}=M.smartReport(db,M.today());
 const lines=alerts.map(a=>{
  if(a.kind==='budget')return esc(a.name)+' · חריגה צפויה של '+money(a.amount);
  if(a.kind==='bank')return 'יתרה שלילית צפויה בבנק ב־'+dayFormat.format(new Date(a.date+'T12:00:00'))+' · '+money(-a.amount);
  if(a.kind==='renewal')return 'מחר מתחדש מנוי · '+esc(a.name)+' · '+money(a.amount);
  return a.kind==='week'?'הסיכום השבועי מוכן':'הסיכום החודשי מוכן';
 });
 if(missing)lines.push('התראת יתרת הבנק ממתינה לשער המרה');
 const summary=(title,row)=>`<div class="period-summary"><strong>${title}</strong><small dir="ltr">${row.from} – ${row.to}</small>
 ${row.missing?'<p>חסרים שערי המרה לסיכום מלא</p>':['income','expenses','savings'].map(k=>`<span>${labels[k]} <b class="num ${k}">${money(row[k])}</b></span>`).join('')}</div>`;
 return `<details class="smart-card" ${lines.length?'open':''}><summary>התראות וסיכומים ${lines.length?' · '+lines.length:''}</summary>
 ${lines.map(t=>'<p>'+t+'</p>').join('')}<details><summary>סיכום שבועי וחודשי</summary>${summary('7 הימים האחרונים',weekly)}${summary('החודש הקודם',monthly)}</details></details>`;
}
function securityControls(connected){
 const enabled=Boolean(V.read()?.biometric);
 return `<section class="settings-group"><h4>אבטחה ונתונים</h4>
 ${action('integrity','בדיקת תקינות הנתונים','','wide')}
 ${connected?`
 ${enabled?action('lock-device','נעילה עכשיו')+action('disable-biometric','ביטול נעילת מכשיר'):action('enable-biometric','הפעלת נעילת מכשיר','','wide')}`:''}
 </section>`;
}
function integrityPanel(){
 const issues=M.readView(db,()=>M.integrityIssues(db,month));
 sheet('בדיקת תקינות הנתונים',`<p>נבדקו ${M.list(db,'transaction').length} תנועות, קישורים לתכנון והחזרים. סיכומי הבנק ותן־ביס נבדקו עבור ${monthLabel(month)}.</p>
 ${issues.length?issues.map(x=>'<p class="note">'+esc(x)+'</p>').join(''):'<p class="note positive">לא נמצאו פערים בבדיקות האלה</p>'}
 ${action('settings','חזרה להגדרות')}`);
}

function err(error){console.error(error);if(modal.open){let e=modal.querySelector('[role=alert]');if(!e){e=document.createElement('div');e.setAttribute('role','alert');e.className='errorbox';modal.querySelector('.dialog-body').prepend(e)}e.textContent=error.message||String(error)}else toast(error.message||String(error))}
// Move the actual nodes so listeners, selections and unsaved fields survive Back.
const sheetParents=[];
const childActions=new Set(['places','place','manage-categories','category','integrity','bank-import',
 'transaction','delete-transaction','delete-plan','delete-place','delete-category','refund','undo','annual','reset-month']);
let childTrigger=null;
function rememberSheet(){
 const body=modal.querySelector('.dialog-body');
 sheetParents.push({nodes:[...modal.childNodes],classes:modal.className,top:modal.scrollTop,
  bodyTop:body.scrollTop,trigger:childTrigger,origin:modal.style.transformOrigin});
}
function previousSheet(){
 const parent=sheetParents.pop();
 if(!parent){close();return}
 modal.className=parent.classes;
 modal.style.transformOrigin=parent.origin;
 modal.replaceChildren(...parent.nodes);
 modal.scrollTop=parent.top;
 modal.querySelector('.dialog-body').scrollTop=parent.bodyTop;
 parent.trigger.focus({preventScroll:true});
}
function sheet(title,body,variant='',origin=null){
 if(variant==='quick-entry'&&modal.open&&modal.classList.contains('quick-entry')){
  const panel=modal.querySelector('.dialog-body'),tabs=panel.querySelector('.tabs');
  const template=document.createElement('template');template.innerHTML=body;
  const next=template.content.querySelector('.tabs');
  if(tabs&&next){
   const type=next.querySelector('.selected').dataset.type;
   for(const b of tabs.children){
    b.classList.toggle('selected',b.dataset.type===type);
    b.setAttribute('aria-pressed',String(b.dataset.type===type));
   }
   next.replaceWith(tabs);
  }
  panel.replaceChildren(template.content);
  panel.scrollTop=0;
  tabs?.querySelector('.selected')?.focus({preventScroll:true});
  return;
 }
 const nested=modal.open&&childTrigger&&modal.contains(childTrigger);
 if(nested)rememberSheet();else sheetParents.length=0;
 if(!modal.open){lastFocus=origin||document.activeElement;markSheet()}
 modal.classList.toggle('from-trigger',Boolean(origin));modal.classList.toggle('quick-entry',variant==='quick-entry');
 const back=nested?action('sheet-back',icon('right'),'aria-label="חזרה"','iconbutton'):
  ['קטגוריות','מקומות','גיבוי וסנכרון','גרסאות ועדכונים'].includes(title)?action('settings',icon('right'),'aria-label="חזרה להגדרות"','iconbutton'):'';
 modal.innerHTML=`<header><div class="dialog-title">${back}<h3>${esc(title)}</h3></div><button class="iconbutton" data-action="close" aria-label="סגירה">${icon('x')}</button></header><div class="dialog-body">${body}</div>`;if(!modal.open)modal.showModal();modal.scrollTop=0;
 if(origin){
  const bounds=origin.getBoundingClientRect();
  const x=bounds.left+bounds.width/2-modal.offsetLeft;
  const y=bounds.top+bounds.height/2-modal.offsetTop;
  modal.style.transformOrigin=`${Math.max(0,Math.min(x,modal.offsetWidth))}px ${Math.max(0,Math.min(y,modal.offsetHeight))}px`;
 }else modal.style.removeProperty('transform-origin');
}
function close(){sheetParents.length=0;if(modal.open){modal.close();leaveSheet()}modal.replaceChildren();lastFocus?.isConnected&&lastFocus.focus({preventScroll:true})}
modal.addEventListener('close',()=>{if(!modal.open){modal.replaceChildren();revealSmart();resumeReview()}});
modal.addEventListener('click',e=>{if(e.target!==modal)return;const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismissSheet()});
function dismissSheet(back=false){
 if(modal.querySelector('.leave-form[open]'))return;
 const hasParentEditor=sheetParents.some(p=>p.nodes.some(node=>node.querySelector?.('form[data-initial]')));
 const resume=back||hasParentEditor?previousSheet:close;
 const form=modal.querySelector('form[data-initial]');
 if(!form||!hasDraftChanges(form)){resume();return}
 const prompt=document.createElement('dialog');
 prompt.className='leave-form';
 prompt.setAttribute('aria-labelledby','leave-title');
 prompt.innerHTML='<h3 id="leave-title">לסגור בלי לשמור?</h3><p>השינויים שהקלדת יימחקו.</p><div class="form-actions"><button type="button" autofocus>המשך עריכה</button><button type="button" class="danger">סגירה ללא שמירה</button></div>';
 modal.append(prompt);
 prompt.querySelector('button').onclick=()=>prompt.close();
 prompt.querySelector('.danger').onclick=()=>{prompt.close();resume()};
 prompt.oncancel=e=>e.stopPropagation();
 prompt.onclose=()=>prompt.remove();
 prompt.showModal();
}
function entryDetails(fields){
 return {name:fields.name.value,place:fields.place.value,account:fields.account?.value,
  splits:[...fields].filter(e=>e.name==='partName').map(e=>({name:e.value,value:e.closest('div').querySelector('[name=partAmount]').value})),
  goal:fields.goal?.value,category:fields.category?.value,matchPlan:fields.matchPlan?.value};
}
function hasDraftChanges(form){
 const state=quickDrafts.get(form);
 if(!state)return form.dataset.initial!==draftState(form);
 const {draft,type}=state,fields=form.elements;
 if(fields.amount.value||fields.currency.value!=='ILS'||fields.date.value!==fields.date.defaultValue)return true;
 return ['income','expenses','savings'].some(kind=>{
  const item=kind===type?entryDetails(fields):draft[kind];
  return item&&(item.name||item.place||item.goal||item.splits?.length||item.category||item.account==='tenbis'||item.matchPlan);
 });
}
function draftState(form){
 return JSON.stringify([...new FormData(form)]);
}
modal.addEventListener('cancel',event=>{if(event.target===modal){event.preventDefault();dismissSheet(true)}});
// Keep the native picker and its keyboard input. Display the selected date in Hebrew.
function localizeDates(form){
 const day=new Intl.DateTimeFormat('he-IL',{day:'numeric',month:'long',year:'numeric'});
 const fields=[...form.querySelectorAll('input[type=date],input[type=month]')];
 if(!fields.length)return;
 for(const input of fields){
  const wrapper=document.createElement('span');
  wrapper.className='date-display';
  input.before(wrapper);wrapper.append(input);
 }
 const refresh=()=>{
  for(const input of fields){
   input.parentElement.dataset.label=input.value?(input.type==='month'?monthLabel(input.value):day.format(new Date(input.value+'T12:00:00'))):'בחירה';
  }
 };
 form.addEventListener('input',refresh);
 form.addEventListener('change',refresh);
 refresh();
}
function bindForm(fn){
 localizeDates(modal.querySelector('form'));
 const editor=modal.querySelector('form:has([name=name]),form:has([name=amount]),form:has([name=balance])');
 if(editor)editor.dataset.initial=draftState(editor);
 const form=modal.querySelector('form');
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(!form.isConnected||form.hasAttribute('aria-busy'))return;
  form.setAttribute('aria-busy','true');
  const button=e.submitter,label=button?.dataset.progressLabel,original=label?button.textContent:'';
  if(button)button.disabled=true;
  if(label){button.textContent=label;button.setAttribute('data-working','');}
  try{await fn(new FormData(e.target))}catch(error){err(error)}
  finally{
   form.removeAttribute('aria-busy');
   if(button?.isConnected){
    button.disabled=false;
    if(label){button.textContent=original;button.removeAttribute('data-working');}
   }
  }
 });
}
function download(name,data,type='application/json'){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function printReport(data){
 const report=window.open('','_blank');
 if(!report)throw Error('לא ניתן לפתוח את חלון ההדפסה. יש לאפשר חלונות קופצים ולנסות שוב.');
 const doc=report.document,{header,rows}=M.reportRows(data);
 doc.documentElement.lang='he';doc.documentElement.dir='rtl';doc.title='Osh — דוח תנועות ותכנון';
 const style=doc.createElement('style');
 const font=new URL('./fonts/heebo.ttf',location.href).href;
 style.textContent=`@font-face{font-family:Heebo;src:url("${font}")}body{font:14px Heebo,Arial,sans-serif;color:#222;margin:24px}h1{font-size:24px}article{border:1px solid #ddd;border-radius:8px;padding:12px;margin:10px 0;break-inside:avoid}h2{font-size:16px;margin:0 0 8px}dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px 15px;margin:0}dl>div{min-width:0}dt{color:#666;font-size:11px}dd{margin:0;overflow-wrap:anywhere}button{padding:10px 14px}@media print{body{margin:0}button,.print-hint{display:none}}@page{size:A4;margin:14mm}`;
 doc.head.append(style);
 const title=doc.createElement('h1');title.textContent='דוח תנועות ותכנון';doc.body.append(title);
 const hint=doc.createElement('p');hint.className='print-hint';hint.textContent='בחלון ההדפסה אפשר לבחור שמירה כ־PDF.';doc.body.append(hint);
 const button=doc.createElement('button');button.type='button';button.textContent='הדפסה / שמירה כ־PDF';button.addEventListener('click',()=>report.print());doc.body.append(button);
 for(const row of rows){
  const article=doc.createElement('article'),heading=doc.createElement('h2'),details=doc.createElement('dl');
  heading.textContent=String(row[2]||'ללא שם');article.append(heading);
  for(const index of [11,0,1,13,3,4,5,6,7,8,9,10,12]){
   if(row[index]===''||row[index]==null)continue;
   const item=doc.createElement('div'),term=doc.createElement('dt'),value=doc.createElement('dd');
   if([0,4,6,7,8,12].includes(index))value.dir='ltr';
   term.textContent=header[index];value.textContent=String(row[index]);item.append(term,value);details.append(item);
  }
  article.append(details);doc.body.append(article);
 }
 Promise.race([doc.fonts?.ready||Promise.resolve(),new Promise(resolve=>setTimeout(resolve,3000))]).then(()=>{if(!report.closed){report.focus();report.print()}}).catch(()=>{});
}
function safeDB(){const data=M.copy(db);delete data.connection;delete data.syncBase;return data}
function save({auto=true}={}){const data=M.copy(db),sessionKey=key;saving=saving.catch(()=>{}).then(()=>V.save(sessionKey,data)).then(()=>{if(key===sessionKey)setSaveError('')}).catch(e=>{if(key===sessionKey)setSaveError('השמירה במכשיר נכשלה. יש לנסות שוב לפני סגירה');throw e});saving.catch(err);if(auto&&db.connection){clearTimeout(autoTimer);autoTimer=setTimeout(()=>sync().catch(()=>{}),2200)}return saving}
function setSaveError(text){const e=root.querySelector('#save-status');if(e){e.textContent=text;e.hidden=!text}}

const monthFormat=new Intl.DateTimeFormat('he-IL',{month:'long',year:'numeric'});
function monthLabel(m){return monthFormat.format(new Date(m+'-15T12:00:00'))}
function heading(title,action=''){return `<div class="page-head"><h2>${title}</h2>${action}</div>`}
function empty(title,text,action=''){return `<div class="empty">${icon('chart')}<h3>${title}</h3><p>${text}</p>${action}</div>`}
function action(name,label,extra='',cls=''){return `<button class="${cls}" data-action="${name}" ${extra}>${label}</button>`}
// Chrome's visible viewport can shrink independently of the layout viewport.
let fieldFrame;
function revealFocusedField(){
 cancelAnimationFrame(fieldFrame);
 fieldFrame=requestAnimationFrame(()=>{
  const field=document.activeElement;
  if(!modal.open||!modal.contains(field)||!field.matches('input,select,textarea'))return;
  const body=field.closest('.dialog-body');
  if(!body)return;
  const scroller=body.scrollHeight>body.clientHeight?body:modal;
  const bounds=scroller.getBoundingClientRect(),box=field.getBoundingClientRect();
  const stickyHeight=selector=>{
   const el=modal.querySelector(selector);
   return el&&getComputedStyle(el).position==='sticky'?el.offsetHeight:0;
  };
  const top=bounds.top+stickyHeight(scroller===modal?'header':'.entry-editor .tabs')+6;
  const bottom=bounds.bottom-stickyHeight('.entry-editor .edit-actions')-6;
  if(box.bottom>bottom)scroller.scrollTop+=box.bottom-bottom;
  else if(box.top<top)scroller.scrollTop+=box.top-top;
 });
}
function fitAppViewport(){
 const viewport=window.visualViewport;
 const visible=viewport&&viewport.scale===1;
 const height=Math.floor(visible?viewport.height:window.innerHeight);
 const html=document.documentElement;
 html.style.setProperty('--app-height',height+'px');
 html.style.setProperty('--viewport-top',(visible?viewport.offsetTop:0)+'px');
 html.classList.toggle('short-viewport',height<320);
 if(modal.open)revealFocusedField();
}
fitAppViewport();
modal.addEventListener('focusin',revealFocusedField);
window.addEventListener('resize',fitAppViewport);
window.addEventListener('pageshow',fitAppViewport);
window.visualViewport?.addEventListener('resize',fitAppViewport);
window.visualViewport?.addEventListener('scroll',fitAppViewport);

function ringSlice(start,share,tone){
 const attrs=`class="${tone}" data-slice="${tone}"`;
 if(share===1)return `<circle ${attrs} cx="100" cy="100" r="85" stroke="currentColor" stroke-width="25" fill="none"/>`;
 // Shrink the gap and corner radius with small shares so even tiny slices survive.
 const sweep=share*2*Math.PI,gap=Math.min(.017,sweep/10),corner=Math.min(5,sweep*14);
 const a=start+gap,b=start+sweep-gap;
 const point=(angle,r)=>`${100+r*Math.sin(angle)} ${100-r*Math.cos(angle)}`;
 const arc=(r,reverse)=>{
  const turn=corner/r,from=a+turn,to=b-turn;
  return `Q${point(reverse?b:a,r)} ${point(reverse?to:from,r)} A${r} ${r} 0 ${Number(to-from>Math.PI)} ${reverse?0:1} ${point(reverse?from:to,r)} Q${point(reverse?a:b,r)} ${point(reverse?a:b,reverse?r+corner:r-corner)}`;
 };
 return `<path ${attrs} fill="currentColor" d="M${point(a,98-corner)} ${arc(98,false)} L${point(b,73+corner)} ${arc(73,true)} Z"/>`;
}
const piePercent=new Intl.NumberFormat('en-US',{style:'percent',maximumFractionDigits:1});
function pieMoney(amount){
 const value=money(amount).replace(/[\u200e\u200f]/g,'');
 const size=value.length>12?'wide-money':value.length>9?'long-money':'';
 return `<bdi class="num ${size}" dir="ltr">${esc(value)}</bdi>`;
}
function monthlyPie(t,planned=false){
 const title=planned?'תכנון חודשי':'התמונה החודשית';
 const balance=planned?'יתרה מתוכננת':'יתרה חודשית';
 const parts=[
  {label:labels.expenses,amount:t.expenses,tone:'expenses'},
  {label:labels.savings,amount:t.savings,tone:'savings'},
  {label:'יתרה',amount:t.remain,tone:'remaining'}
 ];
 // A deficit or net refund is a signed value, never a positive wedge.
 const total=parts.reduce((sum,p)=>sum+Math.max(0,p.amount),0);
 if(!total)return heading(title);
 const basis=t.remain<0?'מההוצאות והחסכונות':t.expenses<0?'מההכנסות וההחזרים':'מההכנסות';
 let start=0;
 const shapes=parts.map(p=>{
  if(p.amount<0){p.percent='';return ''}
  const share=p.amount/total,formatted=piePercent.format(share);
  p.percent=share>0&&share<.001?'<0.1%':share<1&&formatted==='100%'?'>99.9%':formatted;
  const shape=share?ringSlice(start,share,p.tone):'';
  start+=share*2*Math.PI;
  return shape;
 }).join('');
 const info=(p,initial=false)=>`<span class="pie-info" data-info="${initial?'balance':p.tone}" ${initial?'':'hidden'}>
  <small>${initial?balance:p.label}</small><strong class="${p.amount<0?'negative':''}">${pieMoney(p.amount)}</strong>
  <small class="${p.amount<0?'negative':p.tone}">${p.percent?cardNumber(p.percent)+' '+basis:p.tone==='remaining'?'גירעון':'החזר נטו'}</small></span>`;
 return `<section class="monthly-pie" aria-label="${title}">
  ${heading(title,`<small>${monthLabel(month)}</small>`)}
  <div class="pie-ring"><svg viewBox="0 0 200 200" aria-hidden="true">${shapes}</svg>
   <div class="pie-center" aria-live="polite" aria-atomic="true">${info(parts[2],true)}${parts.map(p=>info(p)).join('')}</div>
  </div>
  ${basis!=='מההכנסות'?`<small class="pie-basis">אחוזים ${basis}</small>`:''}
  <div class="pie-keys">${parts.map(p=>`<button type="button" data-slice="${p.tone}" aria-pressed="false">
   <span><i class="${p.tone}"></i>${p.label}</span>
   <small>${p.percent?cardNumber(p.percent):p.tone==='remaining'?'גירעון':'החזר נטו'}</small></button>`).join('')}</div>
 </section>`;
}
root.addEventListener('click',event=>{
 const control=event.target.closest('.monthly-pie [data-slice]');
 if(!control)return;
 const pie=control.closest('.monthly-pie');
 const tone=control.dataset.slice===pie.dataset.selected?'':control.dataset.slice;
 pie.dataset.selected=tone;
 for(const button of pie.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.slice===tone));
 const selected=pie.querySelector('button[aria-pressed=true]');
 const highlight=selected&&pie.querySelector(`svg [data-slice="${tone}"]`);
 for(const shape of pie.querySelectorAll('svg [data-slice]'))shape.classList.toggle('dim',Boolean(highlight&&shape!==highlight));
 for(const panel of pie.querySelectorAll('[data-info]'))panel.hidden=panel.dataset.info!==(tone||'balance');
});
function overviewTables(t,values,balances){
 const movements=['income','expenses','savings'].map(type=>`<tr><th scope="row">${labels[type]}</th><td class="num">${cardMoney(values[type])}</td><td class="num ${type}">${cardMoney(t[type])}</td></tr>`).join('');
 const accounts=Object.entries(balances).map(([account,b])=>`<tr><th scope="row">${accountLabels[account]}</th><td class="num">${cardMoney(b.plannedMonthlyRemaining)}</td><td class="num ${color(b.monthlyRemaining)}">${cardMoney(b.monthlyRemaining)}</td><td><button type="button" class="balance-table-edit num" data-action="edit-balance" data-id="${esc(account)}" aria-label="עדכון יתרת ${accountLabels[account]}, ${esc(money(b.remaining))}">${cardMoney(b.remaining)}${icon('edit')}</button></td></tr>`).join('');
 return `<section class="financial-table-section" aria-labelledby="home-movement-title"><div class="bank-heading"><h3 id="home-movement-title">תנועות החודש</h3>${action('bank-import','ייבוא עו״ש')}</div><div class="table-scroll"><table class="financial-table movement-table"><thead><tr><th scope="col">תנועה</th><th scope="col">מתוכנן</th><th scope="col">בפועל</th></tr></thead><tbody>${movements}</tbody></table></div></section><section class="financial-table-section" aria-labelledby="home-balance-title"><h3 id="home-balance-title">יתרות</h3><div class="table-scroll"><table class="financial-table balance-table"><thead><tr><th scope="col">יתרה</th><th scope="col">מתוכנן<br>חודשי</th><th scope="col">בפועל<br>חודשי</th><th scope="col">יתרה<br>כוללת</th></tr></thead><tbody>${accounts}</tbody></table></div></section>`;
}
function expenseGroupSummary(){
 const amounts=M.spendingGroups(db,month);
 const total=amounts.living+amounts.leisure;
 const ratio=total>0&&Math.min(amounts.living,amounts.leisure)>=0?amounts.living/total:null;
 return `<section class="expense-groups" aria-label="פירוט הוצאות בפועל">
  ${ratio===null?'':`<div class="spend-bar" aria-hidden="true"><i style="width:${ratio*100}%"></i></div>`}
  ${Object.entries(expenseGroupLabels).map(([group,label])=>`<div class="expense-group" data-expense-group="${group}"><span>${label}</span><strong class="num">${cardMoney(amounts[group])}</strong></div>`).join('')}</section>`;
}
function fitAmounts(){
 const tables=[...root.querySelectorAll('.financial-table')];
 for(const table of tables)table.classList.remove('stacked');
 const wide=tables.filter(t=>t.offsetWidth>t.parentElement.clientWidth+1);
 for(const table of wide){
  const headers=[...table.tHead.rows[0].cells].map(th=>th.innerHTML.replace(/<br\s*\/?>/gi,' '));
  for(const row of table.tBodies[0].rows){
   for(const cell of row.querySelectorAll('td'))cell.dataset.heading=headers[cell.cellIndex];
  }
  table.classList.add('stacked');
 }
 const targets=[...root.querySelectorAll('.plan-section-label strong,.stat b,.expense-group strong,.balance strong,.account-balance > strong,.expense-budget-heading strong,.amount,.summary strong,.summary p.num')];
 for(const el of targets)el.style.fontSize='';
 // Measure the whole group before writing styles to avoid a layout per row.
 let pending=targets.map(el=>({el,min:el.parentElement.matches('.account-balance')?9:11}));
 while(pending.length){
  pending=pending.filter(item=>{
   const {el,min}=item,width=el.clientWidth,needed=el.scrollWidth;
   if(!width||needed<=width+1)return false;
   const size=parseFloat(getComputedStyle(el).fontSize);
   if(size<=min||(item.size!==undefined&&size>item.size+0.1))return false;
   item.size=Math.max(min,Math.floor(size*width/needed*2)/2);
   return true;
  });
  for(const {el,size} of pending)el.style.fontSize=size+'px';
 }
 // Keep planned and actual amounts at the same size when one needs shrinking.
 const pair=root.querySelectorAll('.activity-summary>div>.num');
 const sizes=[...pair].map(el=>parseFloat(el.style.fontSize)).filter(Number.isFinite);
 if(sizes.length)for(const el of pair)el.style.fontSize=Math.min(...sizes)+'px';
}
let amountResizeFrame;
window.addEventListener('resize',()=>{cancelAnimationFrame(amountResizeFrame);amountResizeFrame=requestAnimationFrame(fitAmounts)});
document.fonts?.addEventListener('loadingdone',fitAmounts);
function categoryRows(items){
 const groups=new Map();
 const amounts=new Map(),pending=new Set();
 for(const t of items){
  const id=M.transactionCategory(db,t),n=M.ils(t);
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(t);
  if(n===null)pending.add(id);
  else amounts.set(id,(amounts.get(id)||0)+(t.refundOf?-n:n));
 }
 const rows=new Map(M.list(db,'category').map(c=>[c.id,c]));
 const extras=[];
 for(const [id,records] of groups)if(!rows.has(id)){
  extras.push('<section class="expense-category"><h4>'+esc(db.entities[id]?.name||'ללא קטגוריה')+'</h4>'+records.map(t=>transactionRow(t,'grouped')).join('')+'</section>');
 }
 return [...rows.values()].sort(M.compareRecordNames).map(c=>{
  const amount=amounts.get(c.id)||0,limit=M.categoryLimit(db,c.id,month);
  if(!groups.has(c.id)&&!limit)return '';
  const status=pending.has(c.id)?'ממתין לשער דולר':limit?(amount>limit?'חריגה של ':'נותרו ')+money(Math.abs(limit-amount)):'';
  return `<section class="expense-category"><div class="limit-row"><b>${esc(c.name)}</b><span class="num">${money(amount)}${limit?' מתוך '+money(limit):''}</span>
   ${limit?`<progress aria-label="${esc(c.name)}" value="${Math.max(0,Math.min(amount,limit))}" max="${limit}"></progress>`:''}
   ${status?`<small class="${amount>limit&&limit?'negative':''}">${status}</small>`:''}
   ${limit?action('limit','עריכת תקרת מעקב',`data-id="${esc(c.id)}"`):''}</div>${(groups.get(c.id)||[]).map(t=>transactionRow(t,'grouped')).join('')}</section>`;
 }).join('')+extras.join('');
}
function limitForm(id){
 const limit=M.categoryLimit(db,id,month);
 if(!limit)return;
 sheet('תקרת מעקב · '+db.entities[id].name,`<form>
 <label>תקרה חודשית בשקלים${numberInput('amount',limit/100)}</label>
 <p class="small muted">התקרה עוקבת אחרי כל ההוצאות בקטגוריה. לביטול הזינו 0.</p>
 ${planScope()}<button class="primary wide">שמירה</button></form>`);
 bindForm(async f=>{
  M.setCategoryLimit(db,id,month,parseAmountInput(f.get('amount'),0),f.get('scope'));
  expenseOrder='category';close();await changed('התקרה נשמרה');
 });
}
function annualPanel(){
 const rows=M.yearForecast(db);
 const cell=n=>n===null?'<td>חסר שער</td>':`<td class="num ${color(n)}">${money(n)}</td>`;
 sheet('תחזית ל־12 החודשים הבאים',`<div class="table-scroll"><table class="financial-table"><thead><tr><th>סוף חודש</th><th>בנק</th><th>תן־ביס</th></tr></thead><tbody>
 ${rows.map(r=>`<tr><th scope="row">${monthLabel(r.month)}</th>${cell(r.bank)}${cell(r.tenbis)}</tr>`).join('')}</tbody></table></div>
 <p class="small muted">התחזית מבוססת על היתרות, התנועות והתכנון הפתוח מהחודש הנוכחי. תקציבים והוצאות שלא תוכננו אינם נכללים.</p>`);
}
function recordContent(name,{value='',details=[],actions=''}={}){
 const metadata=esc(details.filter(Boolean).join(' · '));
 return `<span class="record-main"><span class="record-body"><b title="${esc(name)}"><bdi dir="auto">${esc(name)}</bdi></b>${metadata?`<small class="record-details" title="${metadata}">${details.filter(Boolean).map(part=>`<bdi dir="auto">${esc(part)}</bdi>`).join(' · ')}</small>`:''}${actions?`<span class="planned-actions record-actions">${actions}</span>`:''}</span>${value?`<span class="record-value">${value}</span>`:''}</span>`;
}
// Each row stays RTL. Isolate its values so Latin names and signs cannot reorder adjacent fields.
function cardLine(right,left='',kind=''){
 return right||left?`<span class="card-line ${kind}"><span>${right}</span><span>${left}</span></span>`:'';
}
const cardText=value=>value?`<bdi dir="auto">${esc(value)}</bdi>`:'';
const cardNumber=value=>`<bdi class="num" dir="ltr">${esc(value)}</bdi>`;
const cardDate=date=>cardNumber(date.split('-').reverse().join('.'));
function cardMoney(amount,currency='ILS'){
 return cardNumber(money(amount,currency).replace(/[\u200e\u200f]/g,''));
}
// Values are escaped by the card formatters before adding an icon.
function cardTag(content,tone='',glyph=''){
 return content?`<span class="card-tag ${tone}">${glyph?icon(glyph):''}<span>${content}</span></span>`:'';
}
function tagLine(right,left='',kind=''){
 return cardLine(right,left,'card-tags '+kind);
}
function cardHeading(item,amount,date){
 const value=amount===null?'ממתין לשער':cardMoney(amount);
 return cardLine(`<b class="card-name">${cardText(item.name)}</b>`,`<span class="record-value amount ${esc(item.type)}">${value}</span>`,'card-title')+
  cardLine(item.place&&catalogText(item.place)!==catalogText(item.name||'')?`<span class="card-place">${cardText(item.place)}</span>`:'',date,'card-location');
}
function accountTag(account){
 return cardTag(cardText(accountLabels[account]),'card-account',account==='bank'?'bank':'');
}
function goalTag(item){
 return cardTag(item.splits?.length?'מטרות חיסכון':cardText(item.goal));
}
function depositShares(item){
 return (item.splits||[]).map(part=>cardLine(cardText(part.name),cardMoney(part.amount,item.currency),'deposit-share')).join('');
}
function plannedRow(p,options={}){
 const actions=options.laterMonth
   ?action('pick-month','מעבר לחודש',`data-id="${esc(p.month)}"`)
   :p.status==='skipped'
   ?action('unskip','החזרה',`data-id="${esc(p.id)}"`)
   :action('quick-confirm','אישור',`data-id="${esc(p.id)}" aria-label="אישור מהיר"`,'primary')+
    action('review-confirm','שינוי',`data-id="${esc(p.id)}" aria-label="שינוי סכום או תאריך"`)+
    action('skip','דילוג',`data-id="${esc(p.id)}" aria-label="דילוג החודש"`);
 const type=options.showType||p.status==='pending'&&p.day!=null&&M.dateFor(p.month,p.day)<=M.today()
   ?`<span class="card-type">${cardTag(labels[p.type])}</span>`:'';
 return `<div class="row record planned"><div class="money-card">${planFields(p,false)}${type}<span class="planned-actions record-actions">${actions}</span></div></div>`;
}
const dayFormat=new Intl.DateTimeFormat('he-IL');
function searchTransactions(){
 const items=M.list(db,'transaction').sort((a,b)=>b.date.localeCompare(a.date));
 const months=[...new Set(items.map(t=>t.date.slice(0,7)))];
 const indexed=items.map(t=>({t,text:normalizeName([t.name,t.place,db.entities[M.transactionCategory(db,t)]?.name,accountLabels[M.transactionAccount(db,t)]].join(' '))}));
 sheet('חיפוש תנועות',`<div class="search-tools">
 <input type="search" aria-label="חיפוש לפי שם, מקום, קטגוריה או סכום" placeholder="שם, מקום, קטגוריה או סכום" autocomplete="off">
 <select aria-label="חודש"><option value="">כל החודשים</option>${months.map(m=>`<option value="${esc(m)}">${esc(monthLabel(m))}</option>`).join('')}</select>
 <select aria-label="סוג תנועה"><option value="">כל הסוגים</option>${['expenses','income','savings'].map(k=>`<option value="${k}">${labels[k]}</option>`).join('')}</select></div>
 <p class="search-count" role="status"></p><div class="search-list"></div><button class="wide" data-more>עוד תנועות</button>`);
 const controls=modal.querySelector('.search-tools'),[query,period,kind]=controls.children;
 const results=modal.querySelector('.search-list'),more=modal.querySelector('[data-more]');
 let matches=[],offset=0;
 function page(){
  const chunk=matches.slice(offset,offset+25);
  results.insertAdjacentHTML('beforeend',chunk.map(({t})=>transactionRow(t,'search')).join(''));
  offset+=chunk.length;more.hidden=offset>=matches.length;
 }
 function filter(){
  const q=query.value.trim(),words=q.split(/\s+/).map(normalizeName).filter(Boolean);
  let amount;
  try{amount=parseAmountInput(q.replace(/[₪$\s]/g,''))}catch{}
  matches=indexed.filter(({t,text})=>(!period.value||t.date.startsWith(period.value))&&(!kind.value||kind.value===t.type)&&
   (!q||(amount!==undefined&&t.amount===amount)||(words.length&&words.every(word=>text.includes(word)))));
  modal.querySelector('.search-count').textContent=matches.length?'תוצאות · '+matches.length:'לא נמצאו תנועות. נסו שם אחר או שנו את הסינון.';
  offset=0;results.replaceChildren();page();
 }
 controls.addEventListener('input',filter);more.onclick=page;filter();query.focus();
}
function transactionRow(t,context){
 const amount=M.ils(t),original=db.entities[t.refundOf];
 const category=db.entities[M.transactionCategory(db,t)];
 const linked=db.entities[t.planned];
 const group=t.type==='expenses'?expenseGroupLabels[categoryGroup(category)]: '';
 const fromBudget=t.budgetLink&&linked?.budget&&!linked.deleted;
 const link=fromBudget?'מתקציב · '+cardText(linked.name):!linked||linked.deleted?'':linked.name===t.name? 'מקושר לתכנון':'תכנון · '+cardText(linked.name);
 let fields=cardHeading(t,amount===null?null:t.refundOf?-amount:amount,cardDate(t.date));
 const account=accountTag(M.transactionAccount(db,t));
 const badge=cardTag(link,fromBudget?'card-budget':'card-linked','check');
 fields+=t.type==='expenses'?tagLine(cardTag(cardText(category?.name)),badge)+tagLine(account,cardTag(group)):tagLine(account,badge);
 if(t.type==='savings')fields+=tagLine(goalTag(t))+depositShares(t);
 const refund=t.refundOf&&original&&t.name!=='החזר · '+original.name?'החזר · '+cardText(original.name):'';
 fields+=tagLine(cardTag(context==='search'?labels[t.type]:''),cardTag(refund));
 if(t.currency==='USD'){
  fields+=cardLine('סכום מקורי',cardMoney(t.amount,'USD'));
  if(t.rate)fields+=cardLine((t.estimated?'שער משוער':'שער')+' '+cardNumber(String(t.rate)),t.rateDate?cardDate(t.rateDate):'');
 }
 return `<button class="row record transaction money-card${fromBudget?' budget-purchase':''}" data-action="transaction" data-id="${esc(t.id)}">${fields}</button>`;
}
function history(current){
 const data=M.monthlyHistory(db,month,current);
 if(data.length<2)return '';
 const series={income:'var(--income-fill)',expenses:'var(--expenses-fill)',savings:'var(--savings-fill)'};
 const positive=amount=>Math.max(0,amount);
 const max=Math.max(1,...data.map(t=>Math.max(t.income,positive(t.expenses)+positive(t.savings))));
 const bar=(t,type)=>`<i data-series="${type}" ${t[type]<=0?'hidden':''} title="${labels[type]} ${money(t[type])}" style="height:${positive(t[type])/max*100}%;background:${series[type]}"></i>`;
 const description=data.map(t=>`${monthLabel(t.month)}: ${Object.keys(series).map(type=>labels[type]+' '+money(t[type])).join(', ')}`).join('. ');
 return `<div class="section-head section-divider"><h3>מבט על החודשים</h3></div>
  <div class="legend history-legend" dir="rtl">${Object.entries(series).reverse().map(([type,color])=>`<span><i class="dot" style="background:${color}"></i>${labels[type]}</span>`).join('')}</div>
  <div class="history-chart" dir="ltr" role="img" aria-label="${esc(description)}">${data.map(t=>`<div class="history-group" data-month="${t.month}">
   <div class="history-bars">${bar(t,'income')}<div class="history-stack">${bar(t,'savings')}${bar(t,'expenses')}</div></div>
   <small>${t.month.slice(5)}/${t.month.slice(2,4)}</small>
  </div>`).join('')}</div>`;
}
function balanceForm(account){
 const date=month===M.monthNow()?M.today():M.dateFor(month,31);
 sheet('עדכון יתרת '+accountLabels[account],`<form>
  <label>יתרה בשקלים${numberInput('balance')}</label>
  <p class="note">הזינו את היתרה נכון ל־${new Date(date+'T12:00:00').toLocaleDateString('he-IL')}, כולל התנועות שכבר נרשמו עד אותו יום.</p>
  <button class="primary wide">שמירה</button>
 </form>`);
 bindForm(async f=>{M.setAccountBalance(db,account,date,parseAmountInput(f.get('balance'),-1e11));close();await changed('היתרה עודכנה')});
}
function overdueSection(plans,id,title,showFullDate=false){
 if(!plans.length)return '';
 return `<section class="overdue-section" aria-labelledby="${id}"><div class="section-head"><h3 id="${id}">${title}</h3></div>${plans.map(p=>plannedRow(p,{showType:true,showFullDate})).join('')}</section>`;
}
let homeDate;
function overview(t,planned){
 homeDate=M.today();
 const currentMonth=month===homeDate.slice(0,7);
 const pending=currentMonth?M.pendingPlansForDate(db,homeDate):[];
 const overdue=currentMonth?M.overduePlans(db,homeDate):[];
 const balances=M.monthlyBalances(db,month);
 return `<section>${monthlyPie(t)}${overviewTables(t,planned,balances)}${t.pending||t.estimated?`<div class="note warning">${t.pending?`${t.pending} תנועות בדולר ממתינות לשער ואינן כלולות בסכומים. `:''}${t.estimated?`${t.estimated} תנועות מחושבות בשער משוער. נעדכן בחיבור לרשת.`:''}</div>`:''}</section>${currentMonth?`<div class="section-head section-divider"><h3>מתוכנן להיום</h3></div>${pending.length?pending.map(p=>plannedRow(p,{showType:true})).join(''):'<p class="note">אין פריטים שממתינים לאישור להיום.</p>'}`:''}${overdueSection(overdue.filter(p=>p.month===month),'overdue-title','באיחור')}${overdueSection(overdue.filter(p=>p.month<month),'past-overdue-title','באיחור מחודשים קודמים',true)}${history(t)}`}

function budgetText(progress){
 const {spent,over,remaining,pending}=progress;
 return (spent<0?'זיכוי נטו '+money(-spent):'נוצלו '+money(spent))+' · '+(over?'חריגה של '+money(over):'נותרו '+money(remaining))+(pending?' · ממתין לשער':'');
}
function planFields(p,showProgress){
 const target=p.month??p.start,period=M.planPeriod(db,p);
 const due=p.day==null?'':M.dateFor(target,p.day);
 const start=M.planStart(db,p),later=target>month&&target!==start;
 const day=due?Number(due.slice(-2)):null;
 const date=due?(showProgress&&!later?`<span class="card-day">${day}${day===Number(p.day)?'':' (נבחר '+esc(p.day)+')'}</span> בחודש`:cardDate(due)):'';
 const once=period.kind==='month';
 const frequency=once?(target!==month?'חד־פעמי':'רק החודש'):period.kind==='monthly'?'כל חודש':period.count+' חודשים';
 const range=once?(target!==month&&(showProgress||!due)?monthLabel(target):''):'מ'+monthLabel(start);
 const status=p.status==='skipped'?'דולג · לא נכלל בסכום':p.status==='paid'?'בוצע':target>month?'עתידי':p.budget?'פעיל':'מתוכנן';
 const state=p.status==='paid'?cardTag(status,'card-linked','check'):cardTag(status);
 const cycle=cardTag(frequency,'card-cycle card-frequency',once?'':'repeat');
 const from=cardTag(range,'plan-entry-note');
 const end=cardTag(period.end?'עד '+monthLabel(period.end)+' (כולל)':'','card-end');
 const account=accountTag(M.accountOf(p)),category=cardTag(cardText(db.entities[p.category]?.name));
 const goal=p.type==='savings'?goalTag(p):'';
 let fields=cardHeading(p,p.amount,showProgress&&p.budget?cycle:date);
 if(!showProgress)fields+=tagLine(goal||category,cycle)+tagLine(account,from);
 else if(p.budget)fields+=tagLine(category,state)+tagLine(account,from)+tagLine(cardTag('תקציב חודשי','card-budget'),end);
 else if(p.type==='expenses')fields+=tagLine(category,cycle)+tagLine(account,from)+tagLine(state,end);
 else fields+=tagLine(account,cycle)+tagLine(state,from)+tagLine(goal,end);
 if(p.type==='savings')fields+=depositShares(p);
 if(later&&!due)fields+=tagLine(cardTag('המועד הבא · '+monthLabel(target)));
 if(showProgress&&p.budget&&p.type==='expenses'&&target===month){
  const r=M.expenseProgress(db,p,true);
  const percent=p.amount?Math.max(0,Math.min(100,100*r.spent/p.amount)):0;
  fields+=`<span class="budget-progress ${r.over?'negative':''}"><span class="track" aria-hidden="true"><i style="width:${percent}%"></i></span>`+
   cardLine(r.spent<0?'זיכוי נטו '+cardMoney(-r.spent):'נוצלו '+cardMoney(r.spent),(r.over?'חריגה של ':'נותרו ')+cardMoney(r.over||r.remaining))+(r.pending?'ממתין לשער':'')+'</span>';
 }
 return fields;
}
function planEntry(p){
 return `<li class="plan-entry"><button type="button" class="money-card" data-action="edit-plan" data-month="${esc(p.month)}" data-id="${esc(p.id)}">${planFields(p,true)}</button></li>`;
}
function plan(planned){
 const current=M.monthNow(),later=M.upcomingPlans(db,month>current?month:current).sort(M.comparePlannedRecords);
 const items=M.list(db,'planned').filter(p=>p.month===month).sort(M.comparePlannedRecords);
 const rows=[...items,...later];
 const sections=['income','expenses','savings'].map(type=>{
  const amount=planned[type],collapsed=collapsedPlanSections.has(type);
  const entries=rows.filter(p=>p.type===type);
  return `<section class="plan-section plan-section--${type}" aria-labelledby="plan-title-${type}">
   <div class="section-head plan-section-head">${action('new-plan','הוספה',`data-type="${type}" aria-label="הוספת תכנון ${labels[type]}"`)}<button class="plan-section-toggle" type="button" data-action="toggle-plan-section" data-type="${type}" aria-expanded="${!collapsed}" aria-controls="plan-items-${type}"><span class="plan-section-icon">${icon(type)}</span><span class="plan-section-label"><span class="plan-section-title" role="heading" aria-level="3" id="plan-title-${type}">${labels[type]}</span><strong class="num">${cardMoney(amount)}</strong></span><span class="plan-section-chevron">${icon('down')}</span></button></div><div id="plan-items-${type}" ${collapsed?'hidden':''}>${entries.length?`<ul class="plan-cards" aria-label="תכנון ${labels[type]}">${entries.map(planEntry).join('')}</ul>`:'<p class="small muted plan-empty">אין פריטים מתוכננים</p>'}</div></section>`;
 }).join('');
 return `${monthlyPie(planned,true)}<div class="plan-sections">${sections}</div>`;
}
function activitySection(title,rows){
 return rows.length?`<div class="section-head section-divider"><h3>${title}</h3></div>${rows.map(p=>plannedRow(p,{laterMonth:p.month>month})).join('')}`:'';
}
function expenseTransactions(items){
 const controls=`<div class="tabs expense-order" role="group" aria-label="הצגת תנועות הוצאות">${[['date','לפי תאריך'],['category','לפי קטגוריה']].map(([order,label])=>action('expense-order',label,`type="button" data-order="${order}" aria-pressed="${expenseOrder===order}"`,expenseOrder===order?'selected':'')).join('')}</div>`;
 const rows=expenseOrder==='date'?items.map(transactionRow).join(''):categoryRows(items);
 return controls+(rows||empty('עדיין אין תנועות','אפשר להוסיף תנועה או לאשר תכנון.'));

}
let savingsByGoal=false;
function savingsPanel(){
 const {places,goals,total}=M.savingsPortfolio(db,month);
 const line=(name,amount)=>`<span class="fund-line">${cardText(name)}${cardMoney(amount)}</span>`;
 const free=[...places.values()].reduce((sum,p)=>sum+p.free,0);
 const missing=places.get('');
 const assign=missing?action('assign-saving','השלמת שיוך למקום חיסכון','','fund-assign'):'';
 const cards=savingsByGoal?[...goals].map(([key,g])=>{
  if(!g.target&&!g.parts.size)return '';
  const parts=[...g.parts].map(([name,n])=>line(name||'ממתין לשיוך',n)).join('');
  const progress=g.target?`<progress max="${g.target}" value="${Math.max(0,g.total)}" aria-label="${esc(g.name)}"></progress>
   <small>יעד ${cardMoney(g.target)} · ${g.total>=g.target?'היעד הושג':'נותרו '+cardMoney(g.target-g.total)}</small>`:'<small>הגדרת יעד</small>';
  return action('saving-target',line(g.name,g.total)+parts+progress,`data-id="${esc(key)}"`,'fund-card');
 }):[...places].map(([key,p])=>{
  const parts=[...p.goals].filter(([,n])=>n).map(([k,n])=>line(goals.get(k).name,n)).join('');
  const warning=p.free<0||[...p.goals.values()].some(n=>n<0)?'<small class="negative">יש לעדכן את החלוקה בעקבות שינוי בהפקדות</small>':'';
  const heading=key?line(p.name,p.total):places.size>1?line('ממתין לשיוך',p.total):'';
  const body=heading+parts+(parts&&p.free?line('לא חולק למטרות',p.free):'')+warning+(p.pending?'<small>הפקדות שממתינות לשער אינן כלולות</small>':'');
  return key?action('saving-place',body,`data-id="${esc(key)}" aria-label="עריכת חלוקה · ${esc(p.name)}"`,'fund-card'):body?`<div class="fund-card">${body}</div>`:'';
 });
 const addLabel=savingsByGoal?'הוספת מטרה':'הוספת מקום חיסכון';
 const add=action(savingsByGoal?'saving-target':'saving-place',icon('plus')+(savingsByGoal?'מטרה':'מקום'),`aria-label="${addLabel}"`,'fund-add');
 const unallocated=savingsByGoal&&free&&[...places.values()].some(p=>p.goals.size)?line('לא חולק למטרות',free):'';
 return `<section class="funds" aria-label="תיק החסכונות">
 <div class="fund-line"><h3>תיק החסכונות</h3>${add}</div>
 <div class="fund-line fund-total"><span>שווי מצטבר עד ${monthLabel(month)}</span>${cardMoney(total)}</div>
 <div class="tabs">${['לפי מקום','לפי מטרה'].map((label,i)=>action('saving-view',label,`data-id="${i}" aria-pressed="${Boolean(i)===savingsByGoal}"`,Boolean(i)===savingsByGoal?'selected':'')).join('')}</div>
 ${assign}${cards.join('')}${unallocated}${!cards.some(Boolean)&&!assign&&!unallocated?`<small class="muted">${savingsByGoal?'עדיין אין מטרות חיסכון':'עדיין אין מקומות חיסכון'}</small>`:''}</section>`;
}
function assignSavingForm(){
 const deposits=M.list(db,'transaction').filter(t=>t.type==='savings'&&!M.savingKey(t.place)&&t.date.slice(0,7)<=month).sort(M.compareActualRecords);
 if(!deposits.length)return render();
 const choices=deposits.map((t,i)=>`<option value="${i}">${esc([t.name,t.date.split('-').reverse().join('.'),money(t.amount,t.currency)].join(' · '))}</option>`).join('');
 sheet('השלמת שיוך',`<form>
 <label>הפקדה<select name="deposit" required>${deposits.length>1?'<option value="">בחירת הפקדה</option>':''}${choices}</select></label>
 <label>מקום חיסכון<input name="name" dir="auto" list="fund-places" required maxlength="120" placeholder="למשל, קרן כספית"></label>
 ${savingSuggestions()}<small>השיוך מעדכן את ההפקדה הקיימת בלבד. סך החסכונות ויתרת הבנק יישארו כפי שהם.</small>
 <button class="primary">שמירת שיוך</button></form>`);
 bindForm(async f=>{
  const t=deposits[f.get('deposit')];
  if(!t)throw Error('יש לבחור הפקדה');
  M.assignSavingsPlace(db,t.id,t.rev,f.get('name'));
  close();await changed('מקום החיסכון עודכן');
 });
}
function savingSuggestions(){
 const places=new Set(),goals=new Set();
 for(const kind of ['transaction','planned','saving-allocation','saving-target']){
  for(const x of M.list(db,kind)){
   if((kind==='transaction'||kind==='planned')&&x.type!=='savings')continue;
   if(x.place)places.add(x.place);
   if(x.goal)goals.add(x.goal);
   for(const part of x.splits||[])goals.add(part.name);
   if(kind==='saving-target')goals.add(x.name);
   if(kind==='saving-allocation')for(const row of x.rows)if(row.name)goals.add(row.name);
  }
 }
 const data=(id,values)=>`<datalist id="${id}">${[...values].map(v=>`<option value="${esc(v)}"></option>`).join('')}</datalist>`;
 return data('fund-places',places)+data('fund-goals',goals);
}
const splitEditors=new WeakMap();
function savingParts(form){
 const editor=splitEditors.get(form);
 if(!editor||editor.hidden)return {};
 const rows=[...editor.querySelectorAll('.fund-rows > div')];
 if(!rows.length)return {goal:form.elements.goal.value.trim(),splits:null};
 const splits=rows.map(row=>({name:row.querySelector('[name=partName]').value.trim(),amount:parseAmountInput(row.querySelector('[name=partAmount]').value)}));
 M.validateSplits({type:'savings',amount:parseAmountInput(form.elements.amount.value),splits});
 return {goal:'',splits};
}
function bindSavingGoal(form,getType,item={}){
 const place=form.elements.place,original=place?.getAttribute('list');
 const editor=document.createElement('fieldset');
 editor.className='saving-split';
 editor.innerHTML=`<label>מטרת החיסכון<input dir="auto" name="goal" list="fund-goals" maxlength="100" placeholder="ללא מטרה" value="${esc(item.goal||'')}"></label>
  <div class="fund-rows"></div><output aria-live="polite"></output>
  <button type="button" class="split-add">חלוקה למטרות</button>`;
 if(place)place.closest('label').after(editor);
 else form.querySelector('[data-duplicates]').before(editor);
 splitEditors.set(form,editor);
 const rows=editor.querySelector('.fund-rows'),add=editor.querySelector('button'),single=editor.querySelector('label'),output=editor.querySelector('output');
 const remaining=()=>parseAmountInput(form.elements.amount.value||'0',0)-[...rows.querySelectorAll('[name=partAmount]')].reduce((n,e)=>n+parseAmountInput(e.value||'0',0),0);
 function preview(){
  const split=Boolean(rows.children.length);
  single.hidden=form.elements.goal.disabled=split;
  add.textContent=split?'הוספת מטרה':'חלוקה למטרות';
  output.hidden=!split;
  if(!split)return;
  try{
   const diff=remaining();
   output.classList.toggle('negative',diff<0);
   output.textContent=diff?(diff>0?'נותרו לחלוקה · ':'חריגה · ')+money(Math.abs(diff),form.elements.currency?.value||'ILS'):'כל הסכום חולק';
  }catch{output.textContent='יש לבדוק את הסכומים'}
 }
 function append(name='',value=''){
  const row=document.createElement('div');
  row.innerHTML=`<label>מטרה<input name="partName" list="fund-goals" dir="auto" maxlength="100" required value="${esc(name)}"></label>
   <label>סכום${numberInput('partAmount',value)}</label><button type="button" aria-label="הסרת מטרה מההפקדה">×</button>`;
  row.querySelector('button').onclick=()=>{
   row.remove();
   if(rows.children.length===1){
    form.elements.goal.value=rows.querySelector('[name=partName]').value;
    rows.replaceChildren();
   }
   preview();
  };
  rows.append(row);
 }
 function load(parts){
  rows.replaceChildren();
  for(const r of parts||[])append(r.name,r.value??r.amount/100);
  preview();
 }
 add.onclick=()=>{
  if(!rows.children.length)append(form.elements.goal.value);
  let left=0;
  try{left=remaining()}catch{}
  append('',left>0&&rows.children.length>1?left/100:'');
  preview();
  rows.lastElementChild.querySelector('input').focus();
 };
 form.addEventListener('input',preview);
 form.addEventListener('change',e=>{
  if(e.target.name==='currency')preview();
  if(e.target.name==='matchPlan'&&!rows.children.length&&!form.elements.goal.value){
   const p=db.entities[e.target.value];
   if(p?.splits)load(p.splits);
  }
 });
 function refresh(){
  const saving=getType()==='savings';
  editor.hidden=editor.disabled=!saving;
  if(saving&&!form.querySelector('#fund-goals'))form.insertAdjacentHTML('beforeend',savingSuggestions());
  place?.setAttribute('list',saving?'fund-places':original);
 }
 load(item.splits);
 form.elements.type?.addEventListener('change',refresh);refresh();
}
function savingTargetForm(key){
 const g=M.savingsPortfolio(db,month).goals.get(key);
 sheet('יעד חיסכון',`<form><label>שם המטרה<input name="name" required maxlength="100" dir="auto" value="${esc(g?.name||'')}" ${g?'readonly':''}></label>
 <label>יעד בשקלים${numberInput('amount',g?.target?g.target/100:'')}</label>
 <p class="small muted">היעד משותף לכל מקומות החיסכון.${g?' להסרת היעד הזינו 0.':''}</p>
 <button class="primary">שמירה</button></form>`);
 bindForm(async f=>{
  const name=f.get('name');
  if(!g&&M.savingsPortfolio(db,month).goals.get(M.savingKey(name))?.target)throw Error('המטרה כבר קיימת. אפשר לערוך אותה ברשימה');
  M.setSavingsTarget(db,name,parseAmountInput(f.get('amount'),g?0:1));
  close();await changed('היעד נשמר');
 });
}
function savingPlaceForm(key){
 const {places,goals}=M.savingsPortfolio(db,month),p=places.get(key);
 sheet('חלוקת חיסכון',`<form class="fund-editor">
 <label>מקום חיסכון<input name="name" required dir="auto" maxlength="120" placeholder="למשל, קרן כספית" value="${esc(p?.name||'')}" ${p?'readonly':''}></label>
 <label>שווי כולל בשקלים · ${monthLabel(month)}${numberInput('amount',p?p.total/100:'')}</label>
 <small>השווי כולל את ההפקדות שכבר נרשמו. עדכון כאן לא משנה את יתרת הבנק.</small>
 <div class="fund-rows"></div><button type="button" class="add-goal">הוספת מטרה</button>
 <output aria-live="polite"></output>${savingSuggestions()}<button class="primary">שמירת החלוקה</button></form>`);
 const form=modal.querySelector('form'),rows=form.querySelector('.fund-rows'),output=form.querySelector('output');
 function add(name='',amount=''){
  const row=document.createElement('div');
  row.innerHTML=`<label>מטרה<input name="purpose" required dir="auto" list="fund-goals" maxlength="100" value="${esc(name)}"></label>
  <label>סכום${numberInput('share',amount)}</label><button type="button" aria-label="הסרת שיוך">×</button>`;
  row.querySelector('button').onclick=()=>{row.remove();preview()};
  rows.append(row);return row.querySelector('input');
 }
 function preview(){
  try{
   const free=[...form.querySelectorAll('[name=share]')].reduce((sum,x)=>sum-parseAmountInput(x.value||'0',0),parseAmountInput(form.elements.amount.value||'0',0));
   output.classList.toggle('negative',free<0);
   output.textContent=(free<0?'חריגה מהשווי · ':'ללא מטרה · ')+money(Math.abs(free));
  }catch{output.textContent='יש לבדוק את הסכומים'}
 }
 if(p)for(const [k,n] of p.goals)if(n)add(goals.get(k).name,Math.max(0,n)/100);
 form.querySelector('.add-goal').onclick=()=>add().focus();
 form.addEventListener('input',preview);preview();
 bindForm(async f=>{
  const name=f.get('name'),shares=f.getAll('share');
  if(!p&&M.savingsPortfolio(db,month).places.has(M.savingKey(name)))throw Error('המקום כבר קיים. אפשר לערוך אותו ברשימה');
  M.setSavingsAllocation(db,month,name,parseAmountInput(f.get('amount'),0),f.getAll('purpose').map((name,i)=>({name,amount:parseAmountInput(shares[i],0)})));
  close();await changed('חלוקת החיסכון נשמרה');
 });
}
function activity(type,t,planned){
 const items=M.transactions(db,month).filter(x=>x.type===type).sort(M.compareActualRecords);
 const plans=M.list(db,'planned').filter(p=>p.type===type&&p.month===month).sort(M.comparePlannedRecords);
 const dates={overdue:[],today:[],future:[],undated:[]};
 const today=M.today();
 for(const p of plans.filter(p=>M.planAwaitsConfirmation(db,p))){
  const due=p.day==null?null:M.dateFor(p.month,p.day);
  if(due===null)dates.undated.push(p);
  else if(due<today)dates.overdue.push(p);
  else if(due===today)dates.today.push(p);
  else dates.future.push(p);
 }
 const summary=`<div class="summary activity-summary"><div><small>${type==='savings'?'מתוכנן החודש':'מתוכנן'}</small><p class="num">${cardMoney(planned[type])}</p></div><div><small>${type==='savings'?'הופקד החודש':'בפועל'}</small><strong class="num ${type}">${cardMoney(t[type])}</strong></div>
  ${type==='expenses'?expenseGroupSummary():''}</div>`;
 const due=overdueSection(dates.overdue,'activity-overdue','באיחור')+
  activitySection('היום',dates.today);
 const upcoming=activitySection('עתידי',[...dates.future,...M.upcomingPlans(db,month>today.slice(0,7)?month:today.slice(0,7)).filter(p=>p.type===type)].sort(M.comparePlannedRecords))+
  activitySection('ללא תאריך',dates.undated)+
  activitySection('דולגו החודש',plans.filter(p=>p.status==='skipped'));
 if(type==='savings'){
  const deposits=items.length?`<div class="section-head section-divider"><h3>הפקדות שבוצעו החודש</h3></div>${items.map(t=>transactionRow(t)).join('')}`:'';
  return summary+(due+deposits+upcoming||'<p class="muted savings-empty">אין הפקדות או תכנונים לחודש הזה</p>')+savingsPanel();
 }
 return summary+
  (type==='expenses'?expenseTransactions(items):items.length?items.map(transactionRow).join(''):empty('עדיין אין תנועות','אפשר להוסיף תנועה או לאשר תכנון.'))+
  due+upcoming;
}
function render(){if(!db||!key)return;rememberScroll();persistScroll();persistPage();const scrollKey=[db.id,month,view].join('/');M.ensureMonth(db,month);baseline={...db.entities};M.readView(db,()=>{const totals=M.totals(db,month);const planned={income:totals.plannedIncome,expenses:totals.plannedSpecificExpenses,savings:totals.plannedSavings,remain:totals.plannedIncome-totals.plannedSpecificExpenses-totals.plannedSavings};root.innerHTML=`<div class="shell"><header class="app-header"><div class="header-actions">${action(view==='plan'?'new-plan':'new-transaction',icon('plus')+(view==='plan'?'תכנון':'הוספה'),'','gold add')}${action('search',icon('search'),'aria-label="חיפוש תנועות"','iconbutton')}${action('settings',icon('settings'),'aria-label="הגדרות"','iconbutton')}</div>${brand()}</header><div class="monthbar"><div class="month-control" role="group" aria-label="ניווט בין חודשים">${action('prev-month',icon('right'),'aria-label="חודש קודם"','iconbutton')}${action('month',esc(monthLabel(month)),'aria-haspopup="dialog"','monthbutton')}${action('next-month',icon('left'),'aria-label="חודש הבא"','iconbutton')}</div></div><button class="sync-conflict" data-action="sync-now" ${syncHealth==='conflict'?'':'hidden'}>שינוי בשני מכשירים · בחירת גרסה</button><div id="save-status" class="statusline error" role="alert" hidden></div><main class="main" id="main" data-scroll-key="${esc(scrollKey)}"><section class="page">${view==='overview'?overview(totals,planned):view==='plan'?plan(planned):activity(view,totals,planned)}</section></main><nav class="nav" aria-label="ניווט ראשי" style="--active-column:${Object.keys(labels).indexOf(view)+1}"><span class="nav-pill" aria-hidden="true"></span>${Object.entries(labels).map(([id,name])=>`<button data-action="navigate" data-view="${id}" class="${view===id?'active':''}" ${view===id?'aria-current="page"':''}>${icon(id)}<span>${name}</span></button>`).join('')}</nav></div>`});const main=root.querySelector('#main');fitAmounts();main.scrollTop=scrollPositions.get(scrollKey)||0;main.addEventListener('scroll',()=>rememberScroll(main),{passive:true})}
function options(items,selected,placeholder='בחירה',compare=M.compareRecordNames){return `<option value="">${placeholder}</option>`+[...items].sort(compare).map(x=>`<option value="${esc(x.id)}" ${x.id===selected?'selected':''}>${esc(x.name)}</option>`).join('')}
const catalogText=value=>value.normalize('NFKC').trim().replace(/\s+/gu,' ').toLocaleLowerCase();
function categoryForm(id){
 const c=db.entities[id]||{};
 sheet(id?'עריכת קטגוריה':'קטגוריה חדשה',`<form><label>שם הקטגוריה<input name="name" value="${esc(c.name)}" required maxlength="80"></label><label>קבוצת הוצאה<select name="spendingGroup">${Object.entries(expenseGroupLabels).map(([group,label])=>`<option value="${group}" ${categoryGroup(c)===group?'selected':''}>${label}</option>`).join('')}</select></label><p class="note">השיוך חל על כל ההוצאות בקטגוריה.</p><div class="edit-actions"><button class="primary wide">שמירה</button>${id?action('delete-category','מחיקת קטגוריה',`type="button" data-id="${esc(id)}"`,'danger wide'):''}</div></form>`);
 bindForm(async f=>{const name=f.get('name').trim();if(!name)throw Error('יש להזין שם');if(M.list(db,'category').some(x=>catalogText(x.name)===catalogText(name)&&x.id!==id))throw Error('כבר קיימת קטגוריה בשם הזה');const spendingGroup=f.get('spendingGroup');if(!Object.hasOwn(expenseGroupLabels,spendingGroup))throw Error('יש לבחור קבוצת הוצאה');M.put(db,{...c,kind:'category',name,spendingGroup});close();await changed('הקטגוריה נשמרה')});
}
function planScope(target=month){return `<fieldset class="scope-options"><legend>להחיל את השינוי</legend><label class="scope-option"><input type="radio" name="scope" value="month" checked>${target===month?"רק החודש":"רק ב"+esc(monthLabel(target))}</label><label class="scope-option"><input type="radio" name="scope" value="future">גם בחודשים הבאים</label></fieldset>`}
const accountLabels={bank:'בנק',tenbis:'תן־ביס'};
function accountField(type,item){
 return `<label data-account-field>${type==='income'?'לאן נכנס הכסף?':'מקור התשלום'}<select name="account"><option value="bank">בנק</option><option value="tenbis" ${M.accountOf(item)==='tenbis'?'selected':''}>תן־ביס</option></select></label><p class="small muted" data-bank-source hidden>חיסכון יורד מהבנק</p>`;
}
function bindAccount(form,getType,manual=false){
 const {account,name,category,type,place}=form.elements;
 if(!account)return;
 const label=account.closest('label'),bankSource=form.querySelector('[data-bank-source]');
 const recent=M.list(db,'transaction').filter(t=>t.type==='expenses'&&!t.refundOf&&t.place)
  .sort((a,b)=>b.date.localeCompare(a.date)||String(b.updatedAt).localeCompare(String(a.updatedAt)));
 const refresh=()=>{
  const kind=getType(),expense=kind==='expenses',food=isFoodCategory(db.entities[category?.value]);
  const restricted=expense&&Boolean(category?.value)&&!food;
  label.hidden=kind==='savings';account.disabled=label.hidden;
  bankSource.hidden=!label.hidden;
  account.options[1].disabled=restricted;
  account.options[1].textContent=restricted?'תן־ביס (מזון בלבד)':'תן־ביס';
  if(account.disabled||restricted){account.value='bank';return}
  if(manual)return;
  if(!expense){account.value=M.accountOf({type:kind,name:name.value});return}
  const merchant=normalizeName(place.value);
  const when=form.elements.date?.value?.slice(0,7)||month;
  const matches=merchant?M.list(db,'planned').filter(p=>p.type==='expenses'&&p.month===when&&p.status==='pending'&&normalizeName(p.place)===merchant):[];
  const last=merchant&&recent.find(t=>normalizeName(t.place)===merchant);
  const source=matches.length===1?matches[0]:last;
  account.value=source?M.accountOf(source):'bank';
 };
 account.addEventListener('change',()=>{manual=true});
 type?.addEventListener('change',()=>{manual=false;label.firstChild.textContent=getType()==='income'?'לאן נכנס הכסף?':'מקור התשלום';refresh()});
 category?.addEventListener('change',refresh);
 form.elements.date?.addEventListener('change',refresh);
 name.addEventListener('input',refresh);
 place?.addEventListener('input',refresh);
 refresh();
}
function bindPlaceCategory(form,getType,manual=false){
 const {name,place,category,type}=form.elements;
 if(!name||!category)return;
 const lookup=placeLookup(M.list(db,'place'));
 let autoValue='',updating=false;
 category.addEventListener('change',()=>{if(!updating){manual=Boolean(category.value);autoValue='';category.classList.remove('inferred')}});
 const refresh=()=>{
  if(manual||getType()!=='expenses')return;
  const value=suggestedPlaceCategory(db,lookup(place?place.value:name.value));
  if(!value&&(!autoValue||category.value!==autoValue))return;
  if(category.value===value)return;
  autoValue=value;category.value=value;category.classList.toggle('inferred',Boolean(value));updating=true;
  category.dispatchEvent(new Event('change',{bubbles:true}));updating=false;
 };
 name.addEventListener('input',refresh);
 place?.addEventListener('input',refresh);
 type?.addEventListener('change',refresh);
}
// Reuse only editable fields. Never copy a link, date, schedule or confirmation.
function entryShortcuts(form,getType){
 const fields=form.elements,planning=Boolean(fields.duration);
 form.classList.add('entry-editor');
 for(const tab of form.querySelectorAll('.tabs button'))tab.setAttribute('aria-pressed',String(tab.classList.contains('selected')));
 const recent=M.list(db,'transaction').filter(t=>!t.refundOf&&t.place&&t.name&&(!planning||t.currency==='ILS'))
  .sort((a,b)=>b.date.localeCompare(a.date)||String(b.updatedAt).localeCompare(String(a.updatedAt)));
 const identity=document.createElement('div');
 identity.className='entry-pair';
 fields.name.closest('label').before(identity);
 identity.append(fields.name.closest('label'),fields.place.closest('label'));
 const hints=()=>{
  const kind=getType();
  fields.name.placeholder=kind==='income'?'משכורת':kind==='savings'?'חיסכון חודשי':'קניות בסופר';
  fields.place.placeholder=kind==='income'?'שם המעסיק':kind==='savings'?'שם הקופה':'שופרסל';
 };
 hints();fields.type?.addEventListener('change',hints);
 if(fields.category){
  const row=document.createElement('div'),category=fields.category.closest('[data-expense-fields]')||fields.category.closest('label');
  row.className='entry-pair';
  category.before(row);row.append(category,fields.account.closest('label'));
 }
 const suggestions=document.createElement('div');
 suggestions.className='entry-suggestions';
 suggestions.setAttribute('aria-label','השלמה מתנועות קודמות');
 suggestions.hidden=true;identity.after(suggestions);
 function suggest(){
  suggestions.replaceChildren();suggestions.hidden=true;
  const query=normalizeName(fields.place.value);
  if(!query)return;
  const seen=new Set();
  for(const t of recent){
   if(t.type!==getType()||!normalizeName(t.place).startsWith(query))continue;
   if(fields.currency&&fields.currency.value!==(t.currency||'ILS'))continue;
   const key=JSON.stringify([t.name,t.place,t.currency]);
   if(seen.has(key))continue;
   seen.add(key);
   const button=document.createElement('button');
   button.type='button';
   button.innerHTML=[cardText(t.place),catalogText(t.name)!==catalogText(t.place)&&cardText(t.name),cardMoney(t.amount,t.currency)].filter(Boolean).join(' · ');
   button.onclick=()=>{
    if(!fields.name.value.trim())fields.name.value=t.name;
    fields.place.value=t.place;
    if(!fields.amount.value)fields.amount.value=formatAmountInput(t.amount/100);
    fields.place.dispatchEvent(new Event('input',{bubbles:true}));
    fields.amount.dispatchEvent(new Event('input',{bubbles:true}));
    suggestions.hidden=true;
    fields.amount.focus();fields.amount.select();
   };
   suggestions.append(button);suggestions.hidden=false;
   if(seen.size===3)break;
  }
 }
 fields.place.addEventListener('input',suggest);
 fields.type?.addEventListener('change',suggest);
 fields.amount.addEventListener('focus',()=>{suggestions.hidden=true});
 if(fields.currency){
  const currency=fields.currency,box=currency.closest('label');
  currency.addEventListener('change',suggest);
  box.parentElement.classList.add('entry-money');
  box.firstChild.textContent='';
  currency.setAttribute('aria-label','מטבע');
  currency.options[0].textContent='₪';currency.options[1].textContent='$';
 }
 if(planning){
  const type=fields.type,tabs=document.createElement('div');
  tabs.className='tabs';type.closest('label').hidden=true;
  for(const option of type.options){
   const button=document.createElement('button');
   button.type='button';button.textContent=option.text;button.dataset.type=option.value;
   button.onclick=()=>{type.value=option.value;type.dispatchEvent(new Event('change',{bubbles:true}))};
   tabs.append(button);
  }
  form.prepend(tabs);
  const selectType=()=>{for(const b of tabs.children){
   const selected=b.dataset.type===type.value;
   b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));
  }};
  type.addEventListener('change',selectType);selectType();
  const presets=document.createElement('div');
  presets.className='period-presets';
  form.querySelector('[data-end-label]').after(presets);
  const refresh=()=>{
   presets.hidden=fields.duration.value!=='limited';
   for(const b of presets.children)b.setAttribute('aria-pressed',String(Boolean(fields.startMonth.value)&&fields.endMonth.value===M.nextMonth(fields.startMonth.value,Number(b.value)-1)));
  };
  for(const n of [3,6,12]){
   const b=document.createElement('button');
   b.type='button';b.value=n;b.textContent=n+' חודשים';
   b.onclick=()=>{
    if(!fields.startMonth.value){fields.startMonth.focus();return}
    fields.endMonth.value=M.nextMonth(fields.startMonth.value,n-1);
    fields.endMonth.dispatchEvent(new Event('change',{bubbles:true}));
   };
   presets.append(b);
  }
  form.addEventListener('change',refresh);refresh();
 }else{
  const date=fields.date,wrap=document.createElement('div');
  wrap.className='entry-date';date.closest('label').before(wrap);wrap.append(date.closest('label'));
  for(const [offset,label] of [[0,'היום'],[1,'אתמול']]){
   const b=document.createElement('button');b.type='button';b.textContent=label;
   b.onclick=()=>{
    const day=new Date(M.today()+'T12:00:00Z');day.setUTCDate(day.getUTCDate()-offset);
    date.value=day.toISOString().slice(0,10);
    date.dispatchEvent(new Event('change',{bubbles:true}));
   };
   wrap.append(b);
  }
 }
}
function plannedForm(id,type='expenses',target){
 const original=db.entities[id]||{},start=original.kind==='template'?(target||M.nextRecurringMonth(original,month)||month):(original.month||month);
 const p=original.kind==='template'?{...original,...M.templateAt(original,start),month:start}:original;
 const base=month,initialStart=id?M.planStart(db,p):base,categories=M.list(db,'category'),duration=id?M.planPeriod(db,p):{kind:'monthly'};
 const initial={month:'month',monthly:'monthly',limited:'limited'}[duration.kind],initialEnd=duration.kind==='limited'?M.nextMonth(initialStart,duration.count-1):M.nextMonth(initialStart),firstFuture=M.nextMonth(base);
 type=p.type||type;
 if(type==='expenses'&&!categories.length&&!id){categoryForm();return}
 sheet(id?'עריכת התכנון':'הוספה לתכנון',`<form><label>סוג<select name="type">${['income','expenses','savings'].map(t=>`<option value="${t}" ${type===t?'selected':''}>${labels[t]}</option>`).join('')}</select></label>
 <fieldset class="plan-mode" aria-label="סוג תכנון ההוצאה">
  <label><input type="radio" name="expenseMode" value="regular" ${p.budget?'':'checked'}>הוצאה מתוכננת</label>
  <label><input type="radio" name="expenseMode" value="budget" ${p.budget?'checked':''}>תקציב</label>
 </fieldset>
 <label>שם התנועה<input name="name" dir="auto" required maxlength="120" value="${esc(p.name)}" placeholder="קניות סופר, משכורת או ביטוח"></label><label>מקום<input name="place" dir="auto" required maxlength="120" value="${esc(p.place)}" list="plan-places" placeholder="למשל, שופרסל"></label><datalist id="plan-places">${M.list(db,'place').map(place=>`<option value="${esc(place.name)}">`).join('')}</datalist><div class="form-grid"><label>סכום בשקלים${numberInput('amount',p.amount?p.amount/100:'')}</label><label>יום בחודש<input name="day" maxlength="2" type="text" inputmode="numeric" dir="ltr" pattern="[0-9]+" data-numeric-caret value="${p.day??''}" placeholder="ללא תאריך"></label></div><div data-expense-fields ${type==='expenses'?'':'hidden'}><label>קטגוריה<select name="category">${options(categories,p.category,'בחירת קטגוריה')}</select></label></div>${accountField(type,{...p,type})}<fieldset class="scope-options" data-plan-duration><legend>תדירות</legend>
 <label class="scope-option"><input type="radio" name="duration" value="month" ${initial==='month'?'checked':''}>חד־פעמי</label>
 <label class="scope-option"><input type="radio" name="duration" value="limited" ${initial==='limited'?'checked':''}>כמה חודשים</label>
 <label class="scope-option"><input type="radio" name="duration" value="monthly" ${initial==='monthly'?'checked':''}>כל חודש</label>
 <label hidden data-start-label>חודש התחלה<input name="startMonth" type="month" value="${initialStart}"></label>
 <label hidden data-end-label>חודש סיום<input name="endMonth" type="month" min="${firstFuture}" value="${initialEnd}"></label>
 <p class="small muted" data-plan-period-preview aria-live="polite"></p>
 </fieldset><div class="edit-actions"><button class="primary wide">שמירה</button>${id?action('delete-plan','מחיקת הפריט',`data-month="${esc(start)}" type="button" data-id="${esc(id)}"`,'danger wide'):''}</div></form>`);
 const form=modal.querySelector('form');
 if(!id){entryShortcuts(form,()=>form.elements.type.value);form.querySelector('.primary').textContent='שמירת תכנון'}
 bindSavingGoal(form,()=>form.elements.type.value,p);
 if(p.status==='paid'){
  form.querySelector('[data-plan-duration]').insertAdjacentHTML('beforebegin','<p class="note">התנועה שאושרה תישמר. שינויי הפרטים יחולו על המשך הסדרה.</p>');
  form.elements.type.disabled=true;
  form.elements.type.closest('label').insertAdjacentHTML('beforeend','<small>כדי לשנות סוג, יש לבטל תחילה את האישור.</small>');
 }
 const refresh=()=>{
  form.querySelector('[data-expense-fields]').hidden=form.elements.type.value!=='expenses';
  const fields=form.elements,expense=fields.type.value==='expenses';
  form.querySelector('.plan-mode').hidden=!expense;
  const budget=expense&&fields.expenseMode.value==='budget';
  fields.name.closest('label').firstChild.textContent=budget?'שם התקציב':'שם התנועה';
  fields.place.closest('label').firstChild.textContent=budget?'מקום (לא חובה)':'מקום';
  fields.place.required=!budget;
  if(expense){
   fields.name.placeholder=budget?'למשל, דלק':'קניות בסופר';
   fields.place.placeholder=budget?'כל המקומות':'שופרסל';
  }
  fields.day.closest('label').hidden=budget&&!p.day;
  fields.day.disabled=budget&&!p.day;
  fields.day.closest('.form-grid').classList.toggle('budget-amount',fields.day.disabled);
  form.querySelector('.primary').textContent=budget?'שמירת תקציב':id?'שמירה':'שמירת תכנון';
  const mode=form.elements.duration.value,startField=form.elements.startMonth,endField=form.elements.endMonth;
  form.querySelector('[data-start-label]').firstChild.textContent=mode==='month'?'בחירת חודש':'חודש התחלה';
  const showEnd=mode==='limited';
  startField.closest('label').hidden=false;startField.required=true;
  endField.closest('label').hidden=!showEnd;endField.disabled=!showEnd;endField.required=showEnd;
  const chosen=startField.value;endField.min=/^\d{4}-(0[1-9]|1[0-2])$/.test(chosen)?M.nextMonth(chosen):firstFuture;
  const valid=/^\d{4}-(0[1-9]|1[0-2])$/;
  const end=showEnd&&valid.test(chosen)&&valid.test(endField.value)&&endField.value>=endField.min?endField.value:'';
  const count=end?(Number(end.slice(0,4))-Number(chosen.slice(0,4)))*12+Number(end.slice(5))-Number(chosen.slice(5))+1:0;
  let total='';
  if(end)try{total=' · סך הכול '+money(count*parseAmountInput(form.elements.amount.value))}catch{}
  const preview=form.querySelector('[data-plan-period-preview]');
  preview.textContent=showEnd?(end?`${count} חודשים · עד ${monthLabel(end)} (כולל)${total}`:'בחרו חודש סיום אחרי ההתחלה'):
   valid.test(chosen)?(mode==='month'?'פעם אחת ב':'כל חודש מ')+monthLabel(chosen):'';
  if(id&&valid.test(chosen)&&chosen!==initialStart)preview.textContent+=' · שינוי התקופה מעדכן את התכנון בלבד. תנועות שאושרו נשמרות.';
 };
 // A switch to a single occurrence defaults to the month being edited.
 for(const radio of form.querySelectorAll('[name=duration]'))radio.addEventListener('change',()=>{
  if(radio.value==='month'&&form.elements.startMonth.value===initialStart)form.elements.startMonth.value=start;
 });
 form.elements.amount.addEventListener('input',refresh);
 form.elements.startMonth.addEventListener('change',()=>{
  const {startMonth,endMonth}=form.elements;
  if(startMonth.value&&endMonth.value<=startMonth.value)endMonth.value=M.nextMonth(startMonth.value);
 });
 form.querySelector('.plan-mode').addEventListener('change',refresh);
 form.elements.type.addEventListener('change',refresh);form.querySelector('[data-plan-duration]').addEventListener('change',refresh);
 form.elements.startMonth.addEventListener('change',refresh);form.elements.endMonth.addEventListener('change',refresh);refresh();
 bindAccount(form,()=>form.elements.type.value,Boolean(p.id));bindPlaceCategory(form,()=>form.elements.type.value,Boolean(id));
 bindForm(async f=>{
  const type=f.get('type')??p.type,category=type==='expenses'?f.get('category'):'';
  if(type==='expenses'&&!category)throw Error('יש לבחור קטגוריה להוצאה');
  const first=f.get('startMonth'),end=f.get('endMonth');
  const mode=f.get('duration'),moved=first!==initialStart;
  const scheduleChanged=!id||mode!==initial||moved||(mode==='limited'&&end!==initialEnd);
  const anchor=id&&moved&&mode===initial?initialStart:start;
  const frequency=mode==='month'&&first!==anchor?'single':mode;
  const values={id,type,...savingParts(form),budget:type==='expenses'&&f.get('expenseMode')==='budget',account:f.get('account')||'bank',name:f.get('name').trim(),amount:parseAmountInput(f.get('amount')),day:f.get('day')?Number(f.get('day')):null,category,place:(f.get('place')||'').trim(),frequency,start:first,end,scheduleChanged};
  if(!values.name||(!values.budget&&!values.place))throw Error(values.budget?'יש להזין שם לתקציב':'יש להזין שם ומקום');
  if(p.status==='paid'&&frequency==='month'&&!scheduleChanged)throw Error('לעריכת תנועה שאושרה יש לפתוח אותה בעמוד התנועות');
  M.savePlanSchedule(db,anchor,values);
  if(type==='expenses'&&values.place&&!findPlace(M.list(db,'place'),values.place))M.put(db,{kind:'place',name:values.place,category});
  close();await changed(values.budget?'התקציב נשמר':'התכנון נשמר');
 });
}
function deletePlannedForm(id,target){
 const p=db.entities[id],series=p.kind==='template'||Boolean(p.template&&db.entities[p.template]&&!db.entities[p.template].deleted);
 sheet('מחיקת פריט מתוכנן',`<form><p class="note">תנועות שכבר נרשמו יישמרו.</p>${series?planScope(target):'<p class="note">הפריט יימחק מהחודש הזה בלבד.</p>'}<button class="primary danger wide">מחיקת הפריט</button></form>`);
 bindForm(async f=>{M.deletePlan(db,p.month||target||month,id,f.get('scope')||'month');close();await changed('הפריט נמחק מהתכנון')});
}
const quickDrafts=new WeakMap();
function planConfirmationDate(p){return p.month===M.monthNow()?M.today():M.confirmationDate(p)}
function reviewConfirmation(p,quick=false,notification=false){
 const index=M.duplicateIndex(db,p.month);
 const matches=values=>index.get(M.duplicateKey({...p,...values,currency:'ILS'}))||[];
 const initial={amount:p.amount,date:planConfirmationDate(p)};
 if(quick&&!matches(initial).length){
  M.confirm(db,p.id,initial);
  return changed('אושר בסכום המתוכנן');
 }
 sheet((quick?'בדיקת כפילות':'שינוי')+' · '+p.name,`<form>
  <label>סכום בשקלים${numberInput('amount',p.amount/100)}</label>
  <label>תאריך<input name="date" type="date" required value="${initial.date}" min="${p.month}-01" max="${M.dateFor(p.month,31)}"></label>
  <div data-duplicates aria-live="polite"></div>
  <div class="edit-actions"><button class="primary wide" type="submit">אישור ושמירה</button>
  ${notification?'<button type="button" data-review-skip>דילוג החודש</button>':''}</div>
 </form>`);
 const form=modal.querySelector('form'),panel=form.querySelector('[data-duplicates]'),save=form.querySelector('.primary');
 if(p.type==='savings')bindSavingGoal(form,()=>p.type,p);
 form.querySelector('[data-review-skip]')?.addEventListener('click',async()=>{
  const current=db.entities[p.id];
  if(!current||current.deleted||!M.planAwaitsConfirmation(db,current)){close();toast('התנועה כבר טופלה');return}
  M.put(db,{...current,status:'skipped'});close();await changed('דולג בחודש הזה').catch(err);
 });
 const read=()=>({amount:parseAmountInput(form.elements.amount.value),date:form.elements.date.value});
 function refresh(){
  let rows=[];
  try{rows=matches(read())}catch{}
  const available=rows.filter(t=>!t.planned);
  panel.hidden=!rows.length;
  panel.innerHTML=rows.length?`<p class="warning">${available.length?'כבר קיימת תנועה באותו מקום, תאריך וסכום. קישור ישמור על הסכום הקיים.':'תנועה דומה כבר מקושרת לתכנון אחר.'}</p>
   <label>איך להמשיך?<select name="existing" required>
    <option value="">בחירת פעולה</option>
    ${available.map((t,i)=>`<option value="${esc(t.id)}">קישור · ${esc(t.name)}${t.bankKey?' · מהבנק':''}${available.length>1?' ('+(i+1)+')':''}</option>`).join('')}
    <option value="new">רישום תנועה נוספת</option>
   </select></label>`:'';
  save.textContent='אישור ושמירה';
 }
 for(const field of [form.elements.amount,form.elements.date])field.addEventListener('input',refresh);
 panel.addEventListener('change',()=>{
  const choice=form.elements.existing.value;
  save.textContent=!choice?'אישור ושמירה':choice==='new'?'רישום תנועה נוספת':'קישור לתנועה הקיימת';
 });
 refresh();
 bindForm(async f=>{
  const values={...read(),...savingParts(form)},choice=f.get('existing');
  if(matches(values).length&&!choice){refresh();throw Error('יש לבחור כיצד להמשיך')}
  const link=choice&&choice!=='new';
  if(link)M.linkConfirmation(db,p.id,choice,values);
  else M.confirm(db,p.id,values);
  close();await changed(link?'התכנון קושר לתנועה הקיימת':'אושר ונרשם');
 });
}
function suggestPlan(form,type,old=null,initialSelection=''){
 const fields=form.elements;
 const panel=document.createElement('div');
 panel.className='entry-match';
 const previous=db.entities[old?.planned];
 let selection=previous&&!previous.deleted?(previous.budget?'budget:'+previous.id:'keep'):initialSelection;
 let lastInputs,cachedMonth,source,duplicates,previewPlan,previewBase;
 const balances=new WeakMap();
 panel.setAttribute('aria-live','polite');
 form.querySelector('.edit-actions').before(panel);
 function refresh(){
  const t={type,name:fields.name.value,place:fields.place.value,date:fields.date.value,account:fields.account?.disabled?'bank':fields.account?.value};
  const inputs=JSON.stringify([t,fields.category?.value]);
  if(inputs===lastInputs){updateSave();return}
  lastInputs=inputs;
  const target=t.date.slice(0,7);
  if(cachedMonth!==target){
   cachedMonth=target;source=db;
   duplicates=M.duplicateIndex(db,target,old?.id);
   if(/^\d{4}-(0[1-9]|1[0-2])$/.test(target)&&target!==month){
    source=M.copy(db);M.ensureMonth(source,target);
   }
  }
  const candidates=old?[]:M.planMatches(source,t);
  const budgets=M.budgetOptions(source,t);
  const score=p=>Number(p.category===fields.category?.value)*4+Number(normalizeName(p.place)===normalizeName(t.place));
  budgets.sort((a,b)=>score(b)-score(a)||M.compareRecordNames(a,b));
  const keep=previous&&!previous.deleted&&!previous.budget&&previous.month===target&&M.accountOf(previous)===M.accountOf(t);
  const single=budgets.length===1&&!candidates.length&&!keep&&(!selection||selection==='budget:'+budgets[0].id);
  const available=budgets.length||candidates.length||selection||keep;
  const choices=candidates.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}${p.goal?' · '+esc(p.goal):''} · ${money(p.amount)}${p.day?' · יום '+p.day:''}</option>`).join('');
  const allocations=budgets.map(p=>`<option value="budget:${esc(p.id)}">${esc(p.name)}${p.place?' · '+esc(p.place):''} · ${money(p.amount)}</option>`).join('');
  const label=budgets.length?(choices?'שיוך לתכנון או לתקציב':'שיוך לתקציב'):keep?'שיוך קיים':'נמצא תכנון מתאים';
  panel.innerHTML='<p class="warning" hidden>כבר קיימת תנועה באותו מקום, תאריך וסכום. כדאי לבדוק לפני השמירה.</p>'+
   (single?`<button type="button" class="budget-toggle" aria-pressed="false"><span>קנייה מתקציב · ${cardText(budgets[0].name)}</span></button>`:'')+
   (available?`<label ${single?'hidden':''}>${label}<select name="matchPlan"><option value="">שמירה כתנועה נפרדת</option>${keep?`<option value="keep">שמירת השיוך · ${esc(previous.name)}</option>`:''}${choices?'<optgroup label="אישור חד־פעמי">'+choices+'</optgroup>':''}${allocations?'<optgroup label="קנייה מתוך תקציב">'+allocations+'</optgroup>':''}</select></label><small></small>`:'');
  const select=fields.matchPlan;
  if(select){
   select.value=selection;
   if(select.selectedIndex<0){
    const invalid=new Option('בחרו שיוך חדש או שמירה בנפרד','invalid',true,true);invalid.disabled=true;select.add(invalid);
    select.setCustomValidity('השיוך הקודם אינו זמין בחודש או בחשבון שנבחרו');
   }
  }
  updateSave();
 }
 function updateSave(){
  const select=fields.matchPlan,value=select?.value;
  const budget=value?.startsWith('budget:');
  const toggle=panel.querySelector('.budget-toggle');
  toggle?.setAttribute('aria-pressed',String(Boolean(budget)));
  let amount;
  try{amount=parseAmountInput(fields.amount.value)}catch{}
  const key=amount&&M.duplicateKey({type,amount,date:fields.date.value,place:fields.place.value,
   currency:fields.currency.value,account:fields.account?.disabled?'bank':fields.account?.value});
  const duplicate=duplicates.has(key)&&(!old||key!==M.duplicateKey(old));
  panel.querySelector('.warning').hidden=!duplicate;
  panel.hidden=!duplicate&&!select;
  form.querySelector('.primary').textContent=budget?'שמירה ושיוך לתקציב':value==='keep'?'שמירה':value?'אישור התכנון ורישום תנועה':select?'שמירה בנפרד':old?'שמירה':'שמירת תנועה';
  if(select){
   const p=budget&&source.entities[value.slice(7)];
   const hint=panel.querySelector('small');
   if(p){
    const pendingRate=fields.currency.value==='USD';
    if(p!==previewPlan){
     previewPlan=p;
     previewBase=M.allocationBase(source,p,old?.id);
    }
    const progress=amount&&!pendingRate?M.previewAllocation(source,p,{id:old?.id,amount,currency:'ILS'},previewBase):null;
    hint.textContent=(progress?'אחרי השמירה · ':'כעת · ')+budgetText(progress||M.expenseProgress(source,p,true));
    hint.classList.toggle('negative',Boolean(progress?.over));
    if(pendingRate)hint.textContent+=' · הסכום בדולר יחושב לפי השער בשמירה';
    return;
   }
   hint.classList.remove('negative');
   if(toggle){
    const plan=source.entities[select.options[1].value.slice(7)];
    if(!balances.has(plan))balances.set(plan,budgetText(M.expenseProgress(source,plan,true)));
    hint.textContent='ללא שיוך · '+balances.get(plan);
    return;
   }
   hint.textContent=value==='keep'?'':value==='invalid'?'השיוך הקודם אינו זמין. בחרו מחדש.':value?'התכנון יאושר בסכום שהוזן ותירשם תנועה אחת.':select.querySelector('option[value^="budget:"]')?'אפשר לשייך כמה קניות לאותו תקציב, גם במקומות שונים.':'';
  }
 }
 panel.addEventListener('click',event=>{
  if(!event.target.closest('.budget-toggle'))return;
  const select=fields.matchPlan;
  select.selectedIndex=select.value?0:1;
  select.dispatchEvent(new Event('change',{bubbles:true}));
 });
 panel.addEventListener('change',()=>{
  selection=fields.matchPlan.value;fields.matchPlan.setCustomValidity('');updateSave();
 });
 for(const event of ['input','change'])form.addEventListener(event,e=>{
  if(panel.contains(e.target))return;
  if(e.target===fields.amount)updateSave();
  else refresh();
 });
 refresh();
}
async function transactionForm(id,type,draft={}){const old=id?db.entities[id]:null;type=old?.type||type||(['income','expenses','savings'].includes(view)?view:'expenses');const categories=M.list(db,'category'),places=M.list(db,'place');if(type==='expenses'&&!categories.length){categoryForm();return}const confirmed=old?.planned?db.entities[old.planned]:null,canUndo=!confirmed?.deleted&&confirmed?.status==='paid'&&confirmed.transaction===old?.id;const t=old||{},date=old?.date||(month===M.monthNow()?M.today():M.dateFor(month,Math.min(new Date().getDate(),28)));sheet(old?'עריכת תנועה':'תנועה בפועל',`<form>${!old?`<div class="tabs">${['income','expenses','savings'].map(tp=>action('change-add-type',labels[tp],`type="button" data-type="${tp}"`,type===tp?'selected':'')).join('')}</div>`:''}<label>שם התנועה<input id="entry-name" name="name" dir="auto" required maxlength="120" value="${esc(t.name)}" placeholder="${type==='expenses'?'למשל, קניות סופר':type==='income'?'למשל, משכורת':'למשל, חיסכון חודשי'}"></label><label>מקום<input name="place" dir="auto" required maxlength="120" value="${esc(t.place)}" list="entry-places" placeholder="למשל, שופרסל"></label><datalist id="entry-places">${places.map(x=>`<option value="${esc(x.name)}">`).join('')}</datalist><div class="form-grid"><label>סכום${numberInput('amount',t.amount?t.amount/100:'')}</label><label>מטבע<select name="currency"><option value="ILS">₪ שקל</option><option value="USD" ${t.currency==='USD'?'selected':''}>$ דולר</option></select></label></div>${type==='expenses'?`<label>קטגוריה<select name="category" required>${options(categories,M.transactionCategory(db,t))}</select></label>`:''}${!old?.refundOf?accountField(type,{...t,type}):''}<label>תאריך<input name="date" type="date" required value="${date}" max="9999-12-31"></label>${old?.currency==='USD'?`<p class="note">${old.rate?`שער: ${old.rate} · מתאריך ${esc(old.rateDate)}${old.estimated?' · הערכה':''}`:'ממתין לשער דולר'}</p>`:''}<div class="edit-actions"><button class="primary wide" type="submit">שמירה</button>${old?`${M.refundableAmount(db,old)>0?action('refund','החזר',`type="button" data-id="${esc(old.id)}"`):''}${canUndo?action('undo','ביטול אישור',`type="button" data-id="${esc(confirmed.id)}"`,'danger'):action('delete-transaction','מחיקה',`type="button" data-id="${esc(old.id)}"`,'danger')}`:''}</div></form>`,!old?'quick-entry':'');
const entryForm=modal.querySelector('form');
if(!old){
 const fields=entryForm.elements,saved=draft[type];
 for(const field of ['amount','currency','date'])if(draft.common)fields[field].value=draft.common[field];
 for(const field of ['name','place','category','account'])if(saved&&fields[field]&&saved[field]!==undefined)fields[field].value=saved[field];
 quickDrafts.set(entryForm,{draft,type});
}
if(type==='savings')bindSavingGoal(entryForm,()=>type,old||draft[type]);
bindAccount(entryForm,()=>type,Boolean(old||draft[type]?.account));
if(type==='expenses')bindPlaceCategory(entryForm,()=>type,Boolean(old||draft[type]?.category));
if(!old){
 entryShortcuts(entryForm,()=>type);
 suggestPlan(entryForm,type,null,draft[type]?.matchPlan);
}else if(type==='expenses'&&!old.refundOf&&!canUndo)suggestPlan(entryForm,type,old);
bindForm(async f=>{const name=f.get('name').trim(),place=(f.get('place')||'').trim(),amount=parseAmountInput(f.get('amount')),currency=f.get('currency'),date=f.get('date'),category=f.get('category')||'';if(!name||!place||!amount||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('יש לבדוק את השם, המקום, הסכום והתאריך');let transaction={...old,account:f.get('account')||'bank',kind:'transaction',type,name,place,amount,currency,date,category};if(type==='savings')Object.assign(transaction,savingParts(entryForm));if(old?.refundOf){const original=db.entities[old.refundOf],other=M.list(db,'transaction').filter(x=>x.refundOf===original.id&&x.id!==old.id).reduce((s,x)=>s+x.amount,0);if(currency!==original.currency||amount+other>original.amount)throw Error('ההחזר חייב להיות במטבע המקורי ולא לחרוג מהסכום שנותר');}
if(old&&!old.refundOf&&type==='expenses'){const refs=M.list(db,'transaction').filter(x=>x.refundOf===old.id);if(refs.length&&(currency!==old.currency||refs.reduce((s,x)=>s+x.amount,0)>amount))throw Error('אי אפשר לשנות מטבע או להקטין סכום מתחת להחזרים שכבר נרשמו');}
if(currency==='USD'){
 if(old?.currency!=='USD'||old.date!==date||!old.rate||old.estimated){
  const epoch=uiEpoch,rate=await S.rateFor(db,date);
  if(epoch!==uiEpoch||!entryForm.isConnected)return;
  if(old&&db.entities[old.id]?.rev!==old.rev)throw Error('התנועה השתנתה. יש לפתוח אותה מחדש');
  Object.assign(transaction,rate);
 }
}else{delete transaction.rate;delete transaction.rateDate;delete transaction.estimated}
const match=f.get('matchPlan');
if(match?.startsWith('budget:')||old&&match===''){
 M.ensureMonth(db,date.slice(0,7));
 M.allocatePurchase(db,transaction,match.slice(7));
}else if(old)M.saveTransaction(db,transaction,false);
else M.recordEntry(db,transaction,match);
if(type==='expenses'&&place&&!findPlace(places,place))M.put(db,{kind:'place',name:place,category});
M.ensureMonth(db,date.slice(0,7));month=date.slice(0,7);close();await changed('התנועה נשמרה')})}
function refundForm(id){const t=db.entities[id],remaining=M.refundableAmount(db,t);if(!remaining)throw Error('אין יתרה להחזר');sheet('החזר · '+t.name,`<form><p class="note">ההחזר יפחית הוצאות בחודש שבו התקבל. נותר להחזר: <span class="num">${money(remaining,t.currency||'ILS')}</span>.</p><label>סכום ההחזר${numberInput('amount',remaining/100)}</label><label>תאריך קבלת ההחזר<input type="date" name="date" value="${M.today()}" required></label><button class="primary wide">שמירה</button></form>`);const form=modal.querySelector('form');
 bindForm(async f=>{
  const amount=parseAmountInput(f.get('amount')),date=f.get('date'),epoch=uiEpoch;
  const rate=t.currency==='USD'?await S.rateFor(db,date):null;
  if(epoch!==uiEpoch||!form.isConnected)return;
  if(db.entities[id]?.rev!==t.rev)throw Error('התנועה השתנתה. יש לפתוח אותה מחדש');
  const r=M.refund(db,id,amount,date);
  if(rate)M.put(db,{...r,...rate});
  month=date.slice(0,7);M.ensureMonth(db,month);close();await changed('ההחזר נרשם');
 });
}
function ask(title,text,fn){sheet(title,`<p>${esc(text)}</p><div class="form-actions">${action('cancel','ביטול')}${action('accept','אישור','','primary')}</div>`);modal.querySelector('[data-action=accept]').onclick=async({currentTarget:button})=>{button.disabled=true;try{await fn();if(button.isConnected)close()}catch(e){button.disabled=false;err(e)}}}
function syncStatus(){
  if(!db?.connection)return {tone:'',label:'לא מחובר'};
  if(!navigator.onLine)return {tone:'',label:'ללא רשת'};
  if(syncing)return {tone:'',label:'מסנכרן…'};
  if(syncHealth==='conflict')return {tone:'',label:'נדרשת בחירת שינויים'};
  if(syncHealth==='error')return {tone:'sync-error',label:'שגיאת סנכרון'};
  if(syncHealth==='ok')return {tone:'sync-ok',label:'מחובר'};
  return {tone:'',label:'ממתין לסנכרון'};
}
function syncBadge(){const state=syncStatus();return `<span data-sync-status class="sync-badge ${state.tone}">${state.label}</span>`}
function refreshSyncStatus(){const banner=root.querySelector('.sync-conflict');if(banner)banner.hidden=syncHealth!=='conflict';const state=syncStatus();document.querySelectorAll('[data-sync-status]').forEach(el=>{el.className='sync-badge '+state.tone;el.textContent=state.label});document.querySelectorAll('[data-sync-message]').forEach(el=>{el.textContent=syncMessage;el.hidden=!syncMessage});document.querySelectorAll('[data-sync-retry]').forEach(el=>{el.hidden=!['conflict','error'].includes(syncHealth)})}
function settingButton(name,label,glyph,extra='',meta=''){return `<button class="setting-button" data-action="${name}" ${extra}><span class="setting-icon">${icon(glyph)}</span><span class="setting-label">${label}</span>${meta?`<span class="setting-meta">${meta}</span>`:''}${icon('left')}</button>`}
let updateStatus={phase:'idle',version:M.VERSION};
function showUpdateStatus(status=updateStatus){
 updateStatus=status;
 const output=modal.querySelector('[data-update-status]'),button=modal.querySelector('[data-action=check-updates]');
 if(!output||!button)return;
 const message={
  idle:'',checking:'בודק עדכונים…',current:'Osh מעודכנת',offline:'אין חיבור לרשת',
  waiting:'',
  applying:`מתקין גרסה ${status.version}…`,error:'לא ניתן להשלים את העדכון כרגע. אפשר לנסות שוב.'
 }[status.phase];
 if(output.textContent!==message)output.textContent=message;
 const busy=['checking','applying'].includes(status.phase);
 button.disabled=busy;
 button.toggleAttribute('data-working',busy);
 button.textContent=status.phase==='checking'?'בודק…':status.phase==='applying'?'מתקין…':'בדיקת עדכונים';
}
function bankImport(){
 const origin=month,session=key;
 sheet('ייבוא עו״ש',`<form class="bank-import">
  <p>בחרו דוח עו״ש בשקלים. החודשים יזוהו לפי תאריך הפעולה.</p>
  <label class="bank-picker"><span>בחירת קובץ Excel, CSV או TSV</span><input type="file" accept=".xlsx,.xls,.csv,.tsv"></label>
  <small>הקובץ נקרא במכשיר בלבד. רק התנועות שתאשרו יישמרו בכספת.</small>
  <div class="bank-period" hidden><label>חודש לייבוא<select name="bankMonth"></select></label></div>
  <div role="status" class="bank-status"></div><div class="bank-list"></div>
  <div class="bank-footer" hidden><small class="bank-review negative"></small><div class="bank-totals" aria-live="polite"></div>
  <button class="primary wide" type="submit" data-progress-label="שומר…"></button></div></form>`);
 const form=modal.querySelector('.bank-import'),picker=form.querySelector('input'),status=form.querySelector('[role=status]');
 const list=form.querySelector('.bank-list'),footer=form.querySelector('.bank-footer'),submit=footer.querySelector('button');
 const period=form.querySelector('.bank-period'),select=period.querySelector('select');
 let entries=[],busy=false,parsed,target,revision=0;
 const choices=new Map();
 const totals={income:0,expenses:0};
 let count=0,possible=0;
 function updateSelection(entry,checked){
  const delta=Number(checked)-Number(entry.selected);
  entry.selected=checked;
  count+=delta;
  totals[entry.transaction.type]+=delta*entry.transaction.amount;
  if(entry.suspect)possible-=delta;
 }
 function refresh(){
  footer.querySelector('.bank-totals').innerHTML=`<span>הכנסות ${cardMoney(totals.income)}</span><span>הוצאות ${cardMoney(totals.expenses)}</span>`;
  form.querySelector('.bank-review').textContent=possible?'כפילויות אפשריות שלא סומנו · '+possible:'';
  submit.disabled=!count;
  submit.textContent='ייבוא ל'+monthLabel(target)+' ('+count+')';
 }
 list.onchange=event=>{
  const box=event.target;
  const entry=entries[box.dataset.index];
  choices.set(entry.transaction.bankKey,box.checked);
  updateSelection(entry,box.checked);
  refresh();
 };
 function clearPreview(){
  revision++;entries=[];list.replaceChildren();footer.hidden=true;submit.disabled=true;
  status.textContent='';
 }
 picker.onchange=async()=>{
  const file=picker.files[0];
  if(!file||busy)return;
  clearPreview();choices.clear();parsed=null;period.hidden=true;select.replaceChildren();
  picker.disabled=true;form.querySelector('.bank-picker span').textContent='בחירת קובץ אחר';status.textContent='קורא את הדוח…';
  try{
   const source=await readBankFile(file,M.VERSION);
   if(!form.isConnected||session!==key)return;
   parsed=bankMonths(source);
   const months=[...parsed.months.keys()].sort().reverse();
   for(const m of months){
    const size=parsed.months.get(m).length;
    select.add(new Option(monthLabel(m)+' · '+(size===1?'תנועה אחת':size+' תנועות'),m));
   }
   select.value=parsed.months.has(origin)?origin:months[0];
   period.hidden=false;
   previewMonth();
  }catch(error){status.textContent=error.message||'קריאת הדוח נכשלה'}
  finally{picker.disabled=false;picker.value=''}
 };
 select.onchange=previewMonth;
 async function previewMonth(){
  if(!parsed||busy)return;
  clearPreview();
  const ticket=revision;
  target=select.value;
  status.textContent='בודק תנועות…';
  try{
   const items=parsed.months.get(target);
   if(items.length>1500)throw Error('יותר מ־1,500 תנועות בחודש. יש לפצל את הדוח.');
   const existing=M.transactions(db,target).filter(t=>M.transactionAccount(db,t)==='bank'&&t.currency!=='USD');
   const rows=await identify(items,existing,M.list(db,'transaction'));
   if(ticket!==revision||!form.isConnected||session!==key)return;
   const skipped=rows.filter(e=>e.imported).length;
   entries=rows.filter(e=>!e.imported);
   const summary=[entries.length?'לבדיקה · '+entries.length:'אין תנועות חדשות בחודש זה',skipped&&'כבר יובאו · '+skipped,
    parsed.invalid&&'שורות שלא זוהו בקובץ · '+parsed.invalid,parsed.skipped&&'גיליונות שלא זוהו · '+parsed.skipped].filter(Boolean);
   status.textContent=summary.join('  |  ');
   if(!entries.length)return;
   const lookup=placeLookup(M.list(db,'place'));
   list.innerHTML='<p class="small">בדקו העברות וחיובי אשראי שכבר נרשמו. רק התנועות המסומנות יתווספו לחשבון הבנק בפועל.</p>'+
    entries.map(e=>{
     const t=e.transaction;
     t.category=t.type==='expenses'?suggestedPlaceCategory(db,lookup(t.place)):'';
     const details=[t.place!==t.name?t.place:'',db.entities[t.category]?.name].filter(Boolean).map(cardText).join(' · ');
     return `<label class="bank-row"><input type="checkbox" ${(choices.get(t.bankKey)??!e.suspect)?'checked':''}>
      <span><strong>${cardText(t.name)}</strong><small>${cardDate(t.date)}${details?' · '+details:''}</small>
      ${e.suspect?'<small class="negative">כפילות אפשרית</small>':''}</span>
      <span class="${t.type}">${cardMoney(t.amount)}<small>${t.type==='income'?'זכות':'חובה'}</small></span></label>`;
    }).join('');
   totals.income=totals.expenses=count=possible=0;
   list.querySelectorAll('input').forEach((box,i)=>{
    box.dataset.index=i;
    const entry=entries[i];
    entry.selected=false;
    if(entry.suspect)possible++;
    updateSelection(entry,box.checked);
   });
   footer.hidden=false;refresh();
  }catch(error){if(ticket===revision)status.textContent=error.message||'בדיקת התנועות נכשלה'}
 }
 bindForm(async()=>{
  if(busy||picker.disabled||!entries.length||target!==select.value)return;
  if(session!==key||month!==origin||syncing)throw Error('יש להמתין לסיום הסנכרון ולפתוח שוב את הייבוא.');
  const batch=entries.filter(e=>e.selected);
  if(!batch.length)return;
  const before=db,next=M.copy(db);
  M.importBankBatch(next,target,batch.map(e=>e.transaction));
  busy=true;picker.disabled=select.disabled=true;db=next;month=target;
  try{
   await changed((batch.length===1?'יובאה תנועה אחת':'יובאו '+batch.length+' תנועות')+' ל'+monthLabel(target));
   if(form.isConnected)close();
  }catch(error){
   if(db===next){db=before;month=origin}
   throw error;
  }finally{busy=false;picker.disabled=select.disabled=false}
 });
}
function settings(origin){
 const user=db.connection?.path?.match(/^data\/users\/([^/]+)\//)?.[1]||db.profile?.name||'אורח';
 const connected=Boolean(db.connection&&!db.profile?.guest);
 sheet('הגדרות',`<div class="settings-profile"><span class="profile-avatar">${esc(user.slice(0,1))}</span><div class="settings-profile-info"><strong><bdi>${esc(user)}</bdi></strong>${connected?syncBadge():''}</div>${connected?action('sign-out','יציאה','type="button"','settings-logout'):''}</div>${connected?`<button type="button" class="sync-retry" data-action="sync-now" data-sync-retry ${['conflict','error'].includes(syncHealth)?'':'hidden'}>פתרון בעיית סנכרון</button>`:''}<section class="settings-group" aria-label="תכנון">${settingButton('manage-categories','קטגוריות','plan')}${settingButton('places','מקומות','expenses')}</section>${connected?`<details class="settings-group notifications" role="region" aria-label="התראות"><summary>התראות <small data-notification-state></small></summary><div data-notification-controls></div></details>`:''}<section class="settings-group" aria-label="ייבוא וייצוא"><h4>ייבוא וייצוא</h4>${settingButton('bank-import','ייבוא עו״ש מהבנק','income')}<div class="settings-export">${action('export-xlsx','Excel','type="button"')}${action('export-pdf','PDF / הדפסה','type="button"')}</div></section>${db.demo?`<section class="settings-group" aria-label="הדגמה"><h4>הדגמה</h4>${settingButton('reset-demo','מחיקת ההדגמה','x')}</section>`:''}${securityControls(connected)}<section class="settings-group update-settings" data-update-settings aria-label="עדכונים"><div class="update-card"><div><small>גרסה נוכחית</small><strong dir="ltr">${M.VERSION}</strong></div>${action('check-updates','בדיקת עדכונים','type="button"')}</div><p class="small muted" role="status" data-update-status></p></section>`,'',origin);
 showUpdateStatus();
 const notifications=modal.querySelector('.notifications');
 notifications?.addEventListener('toggle',()=>{
  if(notifications.open&&!notifications.querySelector('button[data-action=notification-save]:disabled'))refreshNotificationControls().catch(err);
 });
}
async function refreshNotificationControls(){
 const container=modal.querySelector('[data-notification-controls]'),connection=db?.connection;
 if(!container||!connection)return;
 const request=Symbol();
 container.request=request;
 const stateLabel=modal.querySelector('[data-notification-state]');
 container.innerHTML='<p role="status">טוען…</p>';
 if(!P.available(connection)){container.innerHTML='<p class="small muted">התראות אינן זמינות בדפדפן או במכשיר הזה.</p>';return}
 let state;
 try{state=await P.status(connection)}catch{
  if(container.request!==request)return;
  container.innerHTML='<p class="errorbox">לא ניתן לקרוא את הגדרות ההתראות.</p>'+action('notification-retry','ניסיון חוזר','type="button"');return;
 }
 if(container.request!==request||!container.isConnected||!modal.open||!db||db.connection!==connection)return;
 if(!state.supported){container.innerHTML='<p class="small muted">התראות אינן זמינות בדפדפן או במכשיר הזה.</p>';return}
 if(state.permission==='denied'){container.innerHTML='<p class="errorbox">ההתראות חסומות בהגדרות המכשיר.</p>';return}
 stateLabel.textContent=state.enabled?String(state.hour).padStart(2,'0')+':00':'כבוי';
 if(!state.enabled){container.innerHTML=`${action('notification-on','הפעלת התראות','type="button"','notification-enable')}`;return}
 const hours=Array.from({length:24},(_,h)=>`<option value="${h}" ${h===state.hour?'selected':''}>${String(h).padStart(2,'0')}:00</option>`).join('');
 container.innerHTML=`<label class="check"><input type="checkbox" data-smart ${db.entities['osh:smart']?.enabled?'checked':''}>התראות נוספות על יתרה, תקציב ומנויים</label><div class="notification-hour"><label for="notification-hour">שעת יעד לתזכורות</label><select dir="ltr" id="notification-hour" data-notification-hour>${hours}</select>${action('notification-save','שמירה','type="button"')}</div><div class="settings-export">${action('notification-test','התראת ניסיון','type="button"')}${action('notification-off','כיבוי התראות','type="button"','danger')}</div>`;
}

function notificationFeedback(text){
 const panel=modal.querySelector('[data-notification-controls]');
 if(!panel){toast(text);return}
 let status=panel.querySelector('[role=status]');
 if(!status){
  status=document.createElement('p');
  status.setAttribute('role','status');
  status.className='note';
  panel.append(status);
 }
 status.textContent=text;
 status.scrollIntoView({block:'nearest'});
}
async function saveNotifications(button){
 const panel=button.closest('[data-notification-controls]'),connection=db.connection,active=key;
 const hour=Number(panel.querySelector('[data-notification-hour]').value);
 const enabled=panel.querySelector('[data-smart]').checked;
 const controls=panel.querySelectorAll('button,input,select');
 controls.forEach(control=>control.disabled=true);
 try{
  await P.setHour(connection,hour);
  if(!db||active!==key)return;
  const previous=db.entities['osh:smart'];
  if(Boolean(previous?.enabled)!==enabled){
   M.put(db,{id:'osh:smart',kind:'preference',enabled});
   try{await save({auto:false})}catch(error){
    if(db&&active===key){
     if(previous)db.entities['osh:smart']=previous;else delete db.entities['osh:smart'];
    }
    throw error;
   }
   if(!db||active!==key)return;
   baseline={...db.entities};
  }
  await sync({fromSettings:true});
  if(active===key&&db?.connection&&Boolean(db.syncBase?.entities?.['osh:smart']?.enabled)!==enabled){
   clearTimeout(autoTimer);
   autoTimer=setTimeout(()=>sync({fromSettings:true}).catch(()=>{}),2200);
  }
  if(active===key&&panel.isConnected){
   panel.closest('details').open=false;
   panel.closest('details').querySelector('summary').focus({preventScroll:true});
   const label=modal.querySelector('[data-notification-state]');
   const pending=Boolean(db.syncBase?.entities?.['osh:smart']?.enabled)!==enabled;
   label.textContent=syncHealth==='conflict'?'נדרש סנכרון':pending?'נשמר במכשיר · ממתין לסנכרון':'נשמר · '+String(hour).padStart(2,'0')+':00';
  }
 }catch(error){
  if(panel.isConnected){
   notificationFeedback('השמירה או הסנכרון לא הושלמו. בדקו את החיבור ונסו שוב.');
  }else if(active===key)err(error);
 }finally{controls.forEach(control=>control.disabled=false)}
}
function placeManager(){
  const places=M.list(db,'place'),groups=M.list(db,'category').map(category=>({category,places:places.filter(p=>p.category===category.id)})).filter(group=>group.places.length);
  const unassigned=places.filter(p=>!db.entities[p.category]||db.entities[p.category].deleted);if(unassigned.length)groups.push({category:{name:'ללא קטגוריה'},places:unassigned});
  sheet('מקומות',`<div class="list-actions">${action('place','מקום חדש')}</div><label>חיפוש מקום<input id="place-search" type="search" placeholder="שם מקום או קטגוריה"></label>${groups.sort((a,b)=>M.compareRecordNames(a.category,b.category)).map(group=>`<section data-place-group><div class="section-head"><h3>${esc(group.category.name)}</h3></div>${group.places.sort(M.compareRecordNames).map(p=>`<button class="row record transaction" data-action="place" data-id="${esc(p.id)}" data-place-search="${esc(normalizeName([p.name,...(p.aliases||[]),group.category.name].join(' ')))}" data-place-text="${esc(catalogText([p.name,...(p.aliases||[]),group.category.name].join(' ')))}">${recordContent(p.name,{value:icon('left')})}</button>`).join('')}</section>`).join('')}`);
  modal.querySelector('#place-search').addEventListener('input',event=>{const raw=catalogText(event.target.value),query=normalizeName(raw);modal.querySelectorAll('[data-place-group]').forEach(group=>{group.querySelectorAll('[data-place-search]').forEach(row=>row.hidden=!(query?row.dataset.placeSearch.includes(query):row.dataset.placeText.includes(raw)));group.hidden=![...group.querySelectorAll('[data-place-search]')].some(row=>!row.hidden)})});
}
function placeForm(id){const p=db.entities[id]||{};sheet('פרטי מקום',`<form><label>שם<input name="name" value="${esc(p.name)}" required maxlength="120"></label><label>קטגוריית ברירת מחדל<select name="category" required>${options(M.list(db,'category'),p.category)}</select></label><div class="edit-actions"><button class="primary wide">שמירה</button>${id?action('delete-place','מחיקת המקום',`type="button" data-id="${esc(id)}"`,'danger wide'):''}</div></form>`);bindForm(async f=>{const name=f.get('name').trim();if(!name)throw Error('יש להזין שם');if(M.list(db,'place').some(x=>x.id!==id&&findPlace([x],name)))throw Error('המקום כבר קיים');M.put(db,{...p,kind:'place',name,category:f.get('category')});await changed();placeManager()})}
function syncSettings(){
 const connection=db.connection,user=connection?.path?.match(/^data\/users\/([^/]+)\//)?.[1]||'aviraz';
 sheet('גיבוי וסנכרון',`<form>
  <p class="sync-state">${syncBadge()}</p>
  <p class="note" data-sync-message ${syncMessage?'':'hidden'}>${esc(syncMessage)}</p>
  ${connection?.lastSync?`<p class="small muted">גיבוי אחרון: ${new Date(connection.lastSync).toLocaleString('he-IL')}</p>`:''}
  <label>שם משתמש<input dir="ltr" name="syncUser" pattern="[a-z0-9][a-z0-9_-]{0,63}" maxlength="64" required value="${esc(user)}"></label>
  <label>אסימון GitHub<input dir="ltr" type="password" autocomplete="off" name="token" required value="${esc(connection?.token)}"></label>
  <div class="form-actions"><button class="primary" type="submit" ${connection?'':'data-progress-label="מתחבר…"'}>${connection?'סנכרון':'חיבור וסנכרון'}</button>${connection?action('disconnect','ניתוק','type="button"','danger'):''}</div>
 </form>`);
 bindForm(async f=>{
  if(syncing)throw Error('מתבצע סנכרון. נסו שוב בעוד רגע.');
  if(!navigator.onLine)throw Error('כדי לסנכרן יש להתחבר לרשת.');
  const config={repo:S.DEFAULT_REPO,path:S.userPath(f.get('syncUser').trim()),token:f.get('token').trim()};
  if(!config.token)throw Error('יש להזין אסימון GitHub');
  if(connection?.repo!==config.repo||connection.path!==config.path||connection.token!==config.token){
   const [,remote]=await Promise.all([S.verify(config),S.readRemote(config)]);
   if(!remote||remote.box.id!==db.id)throw Error('לא נמצא גיבוי תואם לשם המשתמש. הנתונים במכשיר נשמרו.');
   db.connection=config;P.refreshToken(config).catch(()=>{});
   await save({auto:false});
  }
  close();
  try{await sync({interactive:true})}catch{/* The status below includes the sync error. */}
  if(db&&key&&!modal.open)syncSettings();
 });
}
function showSyncConflict(){
 syncHealth='conflict';
 syncMessage='אותו פריט השתנה במכשיר ובגיבוי. לחצו על סנכרון כדי לבחור איזו גרסה לשמור.';
}
function chooseSyncVersion(conflict,index,count){
 const {local,remote}=conflict;
 const describe=record=>record.deleted?'נמחק':record.id==='osh:smart'?(record.enabled?'התראות חכמות פעילות':'התראות חכמות כבויות'):esc(record.name||'תכנית חודש')+(record.amount!==undefined?` · <span class="num">${money(record.amount)}</span>`:'');
 return new Promise(resolve=>{
  sheet('שינויים בשני מכשירים',`<p>בחירה ${index} מתוך ${count} · ${esc(local.name||remote.name||local.month||'פריט')}</p>
   <div class="note">במכשיר: ${describe(local)}</div><div class="note">בגיבוי: ${describe(remote)}</div>
   <div class="form-actions">${action('choose-local','הגרסה במכשיר')}${action('choose-remote','הגרסה בגיבוי')}</div>`);
  const localButton=modal.querySelector('[data-action=choose-local]');
  function finish(choice){
   modal.removeEventListener('close',onClose);
   resolve(choice);
  }
  function onClose(){
   // The same dialog element can still receive the previous sheet's close event.
   if(!modal.open||!modal.contains(localButton))finish(null);
  }
  localButton.onclick=()=>{finish('local');close()};
  modal.querySelector('[data-action=choose-remote]').onclick=()=>{finish('remote');close()};
  modal.addEventListener('close',onClose);
 });
}
async function resolveConflicts(conflicts,merged,choices){
 for(const [i,c] of conflicts.entries()){
  const revision=JSON.stringify([c.id,c.local.rev,c.remote.rev]);
  const choice=choices.get(revision)||await chooseSyncVersion(c,i+1,conflicts.length);
  if(!choice)return null;
  choices.set(revision,choice);
  M.put(merged,choice==='local'?c.local:c.remote);
 }
 return merged;
}
async function sync({interactive=false,fromSettings=false}={}){
 const blocked=()=>modal.open&&!(fromSettings&&modal.querySelector('.settings-profile'));
 if(syncing||!key||!db?.connection||!navigator.onLine||blocked())return;
 syncing=true;syncMessage='';refreshSyncStatus();
 const epoch=uiEpoch,sessionKey=key,choices=new Map();
 const active=()=>epoch===uiEpoch&&key===sessionKey;
 try{
  for(let attempt=0;attempt<3;attempt++){
   await saving;
   if(!active()||blocked())return;
   const start=safeDB(),config={...db.connection};
   const result=await S.prepare(config,sessionKey,start,db.syncBase);
   if(!active()||blocked())return;
   Object.assign(config,result.connection);
   if(result.conflicts.length&&!interactive){showSyncConflict();return;}
   const merged=await resolveConflicts(result.conflicts,result.merged,choices);
   if(!active())return;
   if(!merged){showSyncConflict();return;}
   const migrated=seedDefaults(merged);
   if(blocked())return;
   if(JSON.stringify(db.entities)!==JSON.stringify(start.entities))continue;
   if(!result.unchanged||migrated){
    try{await S.push(config,sessionKey,merged,result.sha,result.repositoryKey)}
    catch(error){
     if((error.status===409||error.status===422)&&attempt<2)continue;
     throw error;
    }
   }
   if(!active())return;
   const base=M.copy(merged),live=safeDB();
   for(const [id,record] of Object.entries(live.entities)){
    if(start.entities[id]?.rev!==record.rev)merged.entities[id]=record;
   }
   merged.rates={...merged.rates,...Object.fromEntries(Object.entries(live.rates).filter(([date,value])=>JSON.stringify(value)!==JSON.stringify(start.rates[date])))};
   const pending=JSON.stringify(merged.entities)!==JSON.stringify(base.entities)||JSON.stringify(merged.rates)!==JSON.stringify(base.rates);
   const sameBase=JSON.stringify(db.syncBase?.entities)===JSON.stringify(base.entities)&&JSON.stringify(db.syncBase?.rates)===JSON.stringify(base.rates);
   const samePath=config.repo===db.connection.repo&&config.path===db.connection.path;
   syncHealth='ok';
   if(result.unchanged&&sameBase&&samePath&&db.connection.lastSync&&!pending)return;
   db={...merged,connection:{...config,lastSync:new Date().toISOString()},syncBase:base};
   await save({auto:pending});render();
   return;
  }
  throw Error('נוספו שינויים בזמן הסנכרון. הנתונים נשמרו במכשיר ואפשר לסנכרן שוב.');
 }catch(error){
  if(active()){syncHealth='error';syncMessage=error.message;}
  throw error;
 }finally{syncing=false;refreshSyncStatus();showReview()}
}
async function activate(session){
 syncHealth='idle';syncMessage='';M.validate(session.data);key=session.key;raw=session.raw;db=session.data;restorePage();routeSession=crypto.randomUUID();
 const before=JSON.stringify(db),epoch=++uiEpoch;M.migrateExpenseBudgets(db);seedDefaults(db);M.ensureMonth(db,month);
 if(!session.remembered||JSON.stringify(db)!==before)await save({auto:false});
 if(epoch!==uiEpoch)return;
 if(!session.remembered&&!session.meta?.biometric){try{await rememberSession({...session,data:db})}catch{toast('לא ניתן לשמור את הכניסה בדפדפן הזה')}}
 if(epoch!==uiEpoch)return;
 render();revealSmart();refreshRates();if(requestedPlan)resumeReview();else if(db.connection)sync().catch(()=>{});
}
async function boot(){
 const epoch=uiEpoch;
 try{const session=await restoreSession();if(epoch!==uiEpoch)return;if(session){await activate(session);return}}
 catch{/* Browser storage unavailable or invalid session: keep PIN login usable. */}
 if(epoch===uiEpoch)auth();
}
function auth(){
 rememberScroll();persistScroll();
 root.innerHTML=`<div class="auth">${brand()}<h1>כניסה ל־Osh</h1><form id="auth-form">
 <label>שם משתמש<input name="syncUser" dir="ltr" autocomplete="username" maxlength="64" required></label>
 <label>אסימון GitHub<input name="token" dir="ltr" type="password" autocomplete="off" required></label>
 <div id="auth-error" role="alert"></div>
 <div class="auth-actions">
  <button class="primary" type="submit" value="signin">כניסה</button>
  <button type="submit" value="register">הרשמה</button>
 </div>
 <div class="auth-guest"><button type="button" id="continue-guest" aria-describedby="guest-storage">המשך כאורח</button>
  <small id="guest-storage">הנתונים נשמרים במכשיר הזה בלבד.</small>
 </div></form></div>`;
 const form=root.querySelector('#auth-form');
 if(V.read()?.biometric){
  const unlock=document.createElement('button');
  unlock.type='button';unlock.className='gold wide';unlock.textContent='פתיחה באמצעות המכשיר';
  unlock.onclick=()=>unlockBiometric(unlock);
  form.prepend(unlock);
 }
 async function run(openSession,button,label){
  const controls=[...form.querySelectorAll('button')],alert=form.querySelector('#auth-error'),original=button.textContent;
  if(controls.some(control=>control.disabled))return;
  controls.forEach(control=>control.disabled=true);
  alert.className='';alert.textContent='';
  button.textContent=label;
  try{await activate(await openSession())}
  catch(error){alert.className='errorbox';alert.textContent=error.message}
  finally{controls.forEach(control=>control.disabled=false);button.textContent=original}
 }
 form.onsubmit=async event=>{
  event.preventDefault();
  const fields=new FormData(form),button=event.submitter||form.querySelector('button[value=signin]');
  const register=button.value==='register';
  const user=fields.get('syncUser').trim().toLowerCase(),token=fields.get('token').trim();
  await run(()=>register?S.register(user,token):S.signIn(user,token),button,register?'יוצר חשבון…':'מתחבר ל־GitHub…');
 };
 form.querySelector('#continue-guest').onclick=event=>run(async()=>{
  if(V.read())throw Error('במכשיר כבר שמורה כספת. הנתונים הקיימים נשמרו.');
  const data=M.empty();data.profile={name:'אורח',guest:true};
  const session=await V.newRepositoryVault(data);
  if(V.read())throw Error('במכשיר כבר שמורה כספת. הנתונים הקיימים נשמרו.');
  V.storeRepositorySession(session);
  // Require a restorable local session before allowing a guest to enter records.
  try{
   await rememberSession(session);
   if(!(await restoreSession()))throw Error('Guest session unavailable');
  }catch{
   if(V.read()?.id===data.id)localStorage.removeItem('osh.vault.v1');
   throw Error('לא ניתן להפעיל שמירה מקומית בדפדפן הזה.');
  }
  return {...session,remembered:true};
 },event.currentTarget,'פותח את Osh…');
}
function showRecovery(secret){root.innerHTML=`<div class="auth">${brand()}<h1>שומרים את מפתח השחזור</h1><p>שמרו את המפתח בנפרד מהמכשיר. לשחזור לאחר אובדן נדרשים המפתח וגיבוי מוצפן.</p><div class="recovery-key">${esc(secret)}</div><button id="download-key" class="gold">הורדת מפתח השחזור</button><label class="check"><input id="saved-key" type="checkbox">שמרתי את המפתח במקום בטוח</label><button id="start-app" class="primary" disabled>כניסה ל־Osh</button></div>`;root.querySelector('#download-key').onclick=()=>download('Osh-recovery-key.txt',`Osh recovery key — keep private\n\n${secret}\n\nRequires your encrypted backup to restore on a new device.\n`,'text/plain');root.querySelector('#saved-key').onchange=e=>root.querySelector('#start-app').disabled=!e.target.checked;root.querySelector('#start-app').onclick=async()=>{await changed();setup()}}
function restoreForm(){sheet('שחזור הכספת',`<form><p class="note">מפתח השחזור מאפשר לפתוח את הכספת הקיימת או גיבוי מוצפן. שחזור מחליף את הכספת במכשיר הזה.</p><label>מפתח שחזור<input name="secret" type="password" autocomplete="off" required dir="ltr"></label><label>קוד גישה חדש<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,}" minlength="4" maxlength="32" required></label><label>אימות הקוד החדש<input name="pin2" type="password" inputmode="numeric" minlength="4" maxlength="32" required></label><label>קובץ גיבוי (רשות אם הכספת במכשיר)<input type="file" name="file" accept=".json,application/json" class="fileinput"></label><details><summary>שחזור מגיבוי GitHub</summary><label>מאגר פרטי<input dir="ltr" name="repo" placeholder="owner/Osh-priv"></label><label>אסימון GitHub<input dir="ltr" type="password" name="token" autocomplete="off"></label></details><button class="primary wide">שחזור ופתיחה</button></form>`);bindForm(async f=>{if(f.get('pin')!==f.get('pin2'))throw Error('הקודים אינם זהים');const file=f.get('file');let source=V.read();if(file?.size){if(file.size>15000000)throw Error('הקובץ גדול מדי');source=JSON.parse(await file.text())}else if(f.get('repo')&&f.get('token')){const config={repo:S.canonicalRepo(f.get('repo').trim()),token:f.get('token').trim()};const user=f.get('syncUser')?.trim();if(user)config.path=S.userPath(user);await S.verify(config);const remote=await S.readRemote(config);if(remote?.connection)Object.assign(config,remote.connection);if(!remote)throw Error('לא נמצא גיבוי במאגר');source=remote.box}if(!source)throw Error('יש לבחור קובץ גיבוי או מאגר GitHub');const s=await V.recover(f.get('secret').trim(),f.get('pin'),source);M.validate(s.data);close();await activate(s);toast('הכספת שוחזרה')})}
function setup(){sheet('מגדירים את Osh שלך',`<div class="onboard">${action('category','1. יצירת קטגוריות ותקציבים')}${action('setup-default','2. הוספת הכנסות, תשלומים וחסכונות קבועים')}${action('sync-settings','3. חיבור גיבוי אוטומטי')}${action('close','אמשיך לבד','','primary')}</div>`)}
async function demo(){if(V.read()){toast('כבר קיימת כספת במכשיר');return}ask('יצירת כספת הדגמה','תיווצר כספת הדגמה עם קוד 123456. לאחר ההתנסות אפשר למחוק אותה דרך ההגדרות. אין להזין בה מידע אישי.',async()=>{const data=M.empty();data.demo=true;const cat=M.put(data,{kind:'category',name:'הוצאות לדוגמה',budget:300000});M.ensureMonth(data,month);for(const [type,name,amount]of [['income','משכורת לדוגמה',1000000],['expenses','קניות לדוגמה',300000],['savings','חיסכון לדוגמה',700000]])M.put(data,{kind:'transaction',type,name,category:type==='expenses'?cat.id:'',amount,currency:'ILS',date:month+'-10'});const s=await V.create('123456',data);s.data=data;await activate(s);toast('מצב הדגמה · קוד 123456')})}
async function unlockBiometric(button){
  if(button.disabled)return;
  const controls=[...root.querySelectorAll('.auth button')];
  controls.forEach(control=>control.disabled=true);
  try{await activate(await V.biometric())}
  catch(error){
    const alert=root.querySelector('#auth-error');
    if(alert){alert.className='errorbox';alert.textContent=error.name==='NotAllowedError'?'הפתיחה בוטלה או לא הושלמה. אפשר לנסות שוב או להיכנס לחשבון.':error.message||'לא ניתן לפתוח באמצעות המכשיר. אפשר להיכנס לחשבון.'}
  }finally{controls.forEach(control=>{if(control.isConnected)control.disabled=V.attempts()>=5})}
}
async function lock({forget=true}={}){if(forget)requestedPlan='';uiEpoch++;baseline=null;toast('');clearTimeout(autoTimer);close();const pending=saving;if(forget)P.disable(db?.connection).catch(()=>{});key=null;raw=null;db=null;const forgetting=forget?forgetSession():Promise.resolve();auth();try{await Promise.all([pending,forgetting])}catch{}}

let refreshingEpoch=null;
async function refreshRates(){
 if(!db||!key||refreshingEpoch===uiEpoch)return;
 const epoch=refreshingEpoch=uiEpoch;
 try{
  const groups=new Map();
  for(const t of M.list(db,'transaction')){
   if(t.currency!=='USD'||(t.rate&&!t.estimated))continue;
   if(!groups.has(t.date))groups.set(t.date,[]);
   groups.get(t.date).push(t);
  }
  for(const [date,items] of groups){
   const rate=await S.rateFor(db,date);
   if(epoch!==uiEpoch||!db)return;
   if(!rate.rate)continue;
   let updated=false;
   for(const t of items){
    if(db.entities[t.id]?.rev!==t.rev)continue;
    if(rate.rate===t.rate&&rate.rateDate===t.rateDate&&rate.estimated===t.estimated)continue;
    M.put(db,{...t,...rate});updated=true;
   }
   if(updated){
    await save();
    if(epoch!==uiEpoch||!db)return;
    render();
   }
  }
 }finally{if(refreshingEpoch===epoch)refreshingEpoch=null}
}
function monthPicker(origin){
 const year=Number(month.slice(0,4)),current=M.monthNow();
 const firstYear=Math.min(1900,year),lastYear=Math.max(2200,year);
 const monthNames=new Intl.DateTimeFormat('he-IL',{month:'long'});
 sheet('בחירת חודש',`
  <div class="month-picker-year" role="group" aria-label="בחירת שנה">
   <button type="button" class="iconbutton" data-year-step="-1" aria-label="שנה קודמת">${icon('right')}</button>
   <select name="year" aria-label="שנה">${Array.from({length:lastYear-firstYear+1},(_,i)=>{
    const option=firstYear+i;return `<option value="${option}" ${option===year?'selected':''}>${option}</option>`;
   }).join('')}</select>
   <button type="button" class="iconbutton" data-year-step="1" aria-label="שנה הבאה">${icon('left')}</button>
  </div>
  <div class="month-picker-grid" role="group" aria-label="חודשים">
   ${Array.from({length:12},(_,i)=>action('pick-month',monthNames.format(new Date(2026,i,15)),`data-month-index="${String(i+1).padStart(2,'0')}"`)).join('')}
  </div>
  <div class="month-picker-actions">
   ${action('annual','תחזית ל־12 חודשים')}
   ${action('this-month',`<span>לחודש הנוכחי</span><small>${esc(monthLabel(current))}</small>`)}
   ${action('reset-month',`<span>איפוס נתונים</span><small>${esc(monthLabel(month))}</small>`,'data-id="data"','danger')}
   ${action('reset-month',`<span>איפוס מוחלט</span><small>${esc(monthLabel(month))}</small>`,'data-id="full"','danger')}
  </div>`,'',origin);
 const yearControl=modal.querySelector('[name=year]'),monthButtons=modal.querySelectorAll('[data-month-index]'),arrows=modal.querySelectorAll('[data-year-step]');
 function refresh(){
  for(const button of monthButtons){
   const target=`${yearControl.value}-${button.dataset.monthIndex}`;
   button.dataset.id=target;
   button.setAttribute('aria-label',monthLabel(target));
   button.setAttribute('aria-pressed',String(target===month));
  }
  for(const arrow of arrows){
   const next=Number(yearControl.value)+Number(arrow.dataset.yearStep);
   arrow.disabled=next<firstYear||next>lastYear;
  }
 }
 yearControl.addEventListener('change',refresh);
 for(const arrow of arrows)arrow.addEventListener('click',()=>{
  yearControl.value=String(Number(yearControl.value)+Number(arrow.dataset.yearStep));refresh();
 });
 refresh();
}
async function dispatch(button,event){const a=button.dataset.action,id=button.dataset.id,type=button.dataset.type;if(a==='search'){searchTransactions();return}if(a==='close'||a==='cancel'||a==='sheet-back'){dismissSheet(a!=='close');return}if(a==='access-help'){sheet('עזרה בכניסה',`<div class="settings-stack">${action('restore','שחזור באמצעות מפתח')}${action('import-device','פתיחה מקובץ העברה')}</div>`);return}if(a==='restore'){restoreForm();return}if(a==='import-device'){importDeviceForm();return}if(a==='demo'){await demo();return}if(a==='unlock-biometric'){await unlockBiometric(button);return}if(!key||!db)return;
if(a==='navigate'){
 if(view===button.dataset.view){
  root.querySelector('#main').scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  return;
 }
 const from=root.querySelector('.nav-pill').getBoundingClientRect();
 view=button.dataset.view;render();
 const pill=root.querySelector('.nav-pill');
 if(matchMedia('(prefers-reduced-motion: no-preference)').matches){
  const offset=from.left-pill.getBoundingClientRect().left;
  pill.animate([{transform:`translateX(${offset}px)`},{transform:'translateX(0)'}],{duration:210,easing:'cubic-bezier(.2,.75,.25,1)'});
 }
 if(event.detail===0)root.querySelector('.nav [aria-current="page"]').focus({preventScroll:true});
}
if(a==='annual')annualPanel();
if(a==='assign-saving'){assignSavingForm();return}
if(a==='saving-view'){savingsByGoal=id==='1';render();return}
if(a==='saving-place'){savingPlaceForm(id);return}
if(a==='saving-target'){savingTargetForm(id);return}
if(a==='limit')limitForm(id);
if(a==='new-transaction')await transactionForm(null,type);
if(a==='toggle-plan-section'&&['income','expenses','savings'].includes(type)){if(collapsedPlanSections.has(type))collapsedPlanSections.delete(type);else collapsedPlanSections.add(type);render();root.querySelector(`[data-action="toggle-plan-section"][data-type="${type}"]`)?.focus({preventScroll:true})}
if(a==='expense-order'&&['date','category'].includes(button.dataset.order)){expenseOrder=button.dataset.order;render();root.querySelector(`[data-action="expense-order"][data-order="${expenseOrder}"]`)?.focus({preventScroll:true})}
if(a==='transaction')await transactionForm(id);
if(a==='change-add-type'){
 const form=button.form,state=quickDrafts.get(form);
 if(state&&state.type!==type){
  const fields=form.elements,{draft}=state;
  draft.common={amount:fields.amount.value,currency:fields.currency.value,date:fields.date.value};
  draft[state.type]=entryDetails(fields);
  await transactionForm(null,type,draft);
 }
}
if(a==='category')categoryForm(id);
if(a==='edit-balance')balanceForm(id);
if(a==='new-plan'){collapsedPlanSections.delete(type);plannedForm(null,type)}
if(a==='edit-plan')plannedForm(id,type,button.dataset.month);
if(a==='setup')setup();
if(a==='setup-default'){close();view='plan';render()}
if(a==='quick-confirm')await reviewConfirmation(db.entities[id],true);
if(a==='review-confirm')reviewConfirmation(db.entities[id]);
if(a==='skip'||a==='unskip'){const p=db.entities[id];M.put(db,{...p,status:a==='skip'?'skipped':'pending'});await changed(a==='skip'?'דולג בחודש הזה':'הפריט חזר לתכנון')}
if(a==='undo'){
 const linked=db.entities[id]?.linkedExisting;
 ask('ביטול אישור',linked?'התנועה הקיימת תישמר והתכנון יחזור להמתין לאישור.':'התנועה שנוצרה מהאישור תימחק והפריט יחזור להמתין לאישור.',async()=>{
  M.undoConfirmation(db,id);await changed('האישור בוטל');
 });
}
if(a==='delete-transaction')ask('מחיקת תנועה','למחוק את התנועה? פריט מתוכנן מקושר יחזור להמתין לאישור.',async()=>{M.deleteTransaction(db,id);await changed('התנועה נמחקה')});
if(a==='refund')refundForm(id);
if(a==='delete-category')ask('מחיקת קטגוריה','אפשר למחוק רק קטגוריה שאינה בשימוש, כדי לשמור על ההיסטוריה.',async()=>{M.deleteCategory(db,id);await changed()});
if(a==='delete-plan')deletePlannedForm(id,button.dataset.month);
if(a==='settings')settings(button.closest('.app-header')?button:null);if(a==='places')placeManager();if(a==='place')placeForm(id);
if(a==='delete-place')ask('מחיקת מקום','המקום יוסר מרשימת ההשלמה. התנועות הקיימות יישמרו.',async()=>{M.remove(db,id);await changed()});
if(a==='manage-categories'){sheet('קטגוריות',action('category','קטגוריה חדשה','','gold')+M.list(db,'category').sort(M.compareRecordNames).map(c=>`<button class="row record transaction" data-action="category" data-id="${esc(c.id)}">${recordContent(c.name,{value:icon('left'),details:[expenseGroupLabels[categoryGroup(c)]]})}</button>`).join(''))}
if(a==='sync-settings')syncSettings();
if(a==='notification-retry'){await refreshNotificationControls();return}
if(a==='notification-on'){button.disabled=true;try{await P.enable(db.connection);await refreshNotificationControls()}catch(error){err(error);button.disabled=false}return}
if(a==='notification-off'){button.disabled=true;try{await P.disable(db.connection);await refreshNotificationControls()}catch(error){err(error);button.disabled=false}return}
if(a==='notification-save'){await saveNotifications(button);return}
if(a==='notification-test'){button.disabled=true;try{await P.sendTest(db.connection);notificationFeedback('נשלחה בקשה להתראת ניסיון.')}catch(error){err(error)}finally{button.disabled=false}return}
if(a==='sync-now'){close();try{await sync({interactive:true})}finally{if(db&&key&&!modal.open)settings()}return}
if(a==='sign-out'){if(syncing)throw Error('מתבצע סנכרון. נסו שוב בעוד רגע.');await saving;close();if(db.connection&&navigator.onLine)await sync({interactive:true});if(syncHealth==='conflict'||modal.open)return;if(V.read()?.biometric)V.disableBiometric(db.id);await lock();return}
if(a==='disconnect')ask('ניתוק הגיבוי','הגיבוי במאגר יישמר, אך המכשיר יפסיק לסנכרן.',async()=>{if(syncing)throw Error('מתבצע סנכרון. נסו שוב בעוד רגע.');clearTimeout(autoTimer);P.disable(db.connection).catch(()=>{});delete db.connection;delete db.syncBase;syncHealth='idle';syncMessage='';await save({auto:false});render()});
if(a==='export-device'){await saving;download(`Osh-device-transfer-${M.today()}.json`,JSON.stringify(await V.deviceBackup(key,safeDB())));toast('קובץ ההעברה הורד')}
if(a==='export-csv'){
 if(!M.list(db,'transaction').length&&!M.list(db,'planned').length){toast('עדיין אין תנועות או תכנון לייצוא');return;}
 download(`Osh-${M.today()}.csv`,M.csv(db),'text/csv;charset=utf-8');
 toast('הקובץ הורד');
}
if(a==='bank-import'){bankImport();return}
if(a==='export-xlsx'){
 const {header,rows}=M.reportRows(db);if(!rows.length){toast('עדיין אין תנועות או תכנון לייצוא');return}
 download(`Osh-${M.today()}.xlsx`,xlsx(header,rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');toast('קובץ Excel הורד');
}
if(a==='export-pdf'){
 if(!M.reportRows(db).rows.length){toast('עדיין אין תנועות או תכנון לייצוא');return}
 printReport(db);
}
if(a==='enable-biometric'&&db.connection){
 const epoch=uiEpoch;
 await saving;if(epoch!==uiEpoch)return;
 await V.enableBiometric(raw);
 await forgetSession();
 if(epoch===uiEpoch)settings();
}
if(a==='disable-biometric'&&db.connection){
 await saving;V.disableBiometric(db.id);await rememberSession({data:db,raw});settings();
}
if(a==='lock-device'&&V.read()?.biometric){await saving;await lock({forget:false})}
if(a==='revert-last')await revertLast();
if(a==='integrity')integrityPanel();
if(a==='month')monthPicker(button);if(a==='prev-month'||a==='next-month'){month=M.nextMonth(month,a==='prev-month'?-1:1);M.ensureMonth(db,month);await changed()}
if(a==='reset-month'){
 const selected=month,full=id==='full';
 const title=full?'איפוס מוחלט':'איפוס נתונים';
 const scope=full?'התנועות, עדכוני היתרה וכל פריטי התכנון בחודש הזה יימחקו. תכנון חוזר בחודשים אחרים יישאר.':'התנועות ועדכוני היתרה בחודש הזה יימחקו. התכנון יישאר ופריטים שאושרו יחזרו להמתין לאישור.';
 ask(title+' · '+monthLabel(selected),scope+' האיפוס עשוי לשנות את היתרות המחושבות בחודשים הבאים.',async()=>{
  M.resetMonth(db,selected,id);
  await changed(full?'החודש אופס במלואו':'נתוני החודש אופסו');
 });
}
if(a==='this-month'||a==='pick-month'){month=a==='this-month'?M.monthNow():id;M.ensureMonth(db,month);close();await changed()}
if(a==='check-updates')await checkUpdates({manual:true});
if(a==='reset-demo')ask('מחיקת כספת ההדגמה','הנתונים לדוגמה יימחקו מהמכשיר.',async()=>{localStorage.removeItem('osh.vault.v1');localStorage.removeItem('osh.attempts.v1');await lock()});
}
document.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(!b||b.disabled)return;if(['accept','choose-local','choose-remote'].includes(b.dataset.action))return;childTrigger=childActions.has(b.dataset.action)&&modal.contains(b)?b:null;
 try{dispatch(b,e).catch(err)}finally{childTrigger=null}
});
let hiddenAt=0,lockTimer;
function backgroundLock(){
 if(!db||!V.read()?.biometric)return;
 const epoch=uiEpoch;
 saving.then(()=>{if(epoch===uiEpoch&&db)lock({forget:false})}).catch(err);
}
document.addEventListener('visibilitychange',()=>{
 clearTimeout(lockTimer);
 if(document.hidden){
  hiddenAt=Date.now();
  if(db&&V.read()?.biometric)lockTimer=setTimeout(backgroundLock,60000);
  return;
 }
 if(hiddenAt&&Date.now()-hiddenAt>=60000&&db&&V.read()?.biometric){backgroundLock();return}
 if(!document.hidden&&db){refreshRates();if(db.connection)sync().catch(()=>{})}});
window.addEventListener('offline',refreshSyncStatus);
window.addEventListener('online',()=>{refreshSyncStatus();if(db){refreshRates();sync().catch(()=>{})}});
window.addEventListener('storage',e=>{if(e.key==='osh.session.epoch'){lock({forget:false});return}if(e.key==='osh.vault.v1'&&db){lock({forget:false}).then(boot)}});
window.addEventListener('pageshow',e=>{if(e.persisted&&!key)boot()});
window.addEventListener('pagehide',()=>{rememberScroll();persistScroll();baseline=null;toast('');key=null;raw=null;db=null;root.replaceChildren();close()});
let swipe;
root.addEventListener('touchstart',e=>{
 const touch=e.touches[0];
 swipe=e.touches.length===1&&touch.clientX>20&&touch.clientX<innerWidth-20&&e.target.closest('main,.monthbar')&&!e.target.closest('input,select,textarea,.table-scroll')?
  {x:touch.clientX,y:touch.clientY,time:Date.now(),screen:root.firstElementChild}:null;
},{passive:true});
root.addEventListener('touchmove',e=>{
 if(!swipe)return;
 const t=e.touches[0];
 if(e.touches.length!==1||Math.abs(t.clientY-swipe.y)>Math.max(12,Math.abs(t.clientX-swipe.x)))swipe=null;
},{passive:true});
root.addEventListener('touchcancel',()=>{swipe=null});
root.addEventListener('touchend',e=>{
 const start=swipe;swipe=null;
 if(!start||e.touches.length||modal.open||start.screen!==root.firstElementChild||Date.now()-start.time>650||window.visualViewport?.scale>1)return;
 const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;
 if(Math.abs(dx)<72||Math.abs(dx)<Math.abs(dy)*2)return;
 root.querySelector(dx>0?'[data-action=next-month]':'[data-action=prev-month]')?.click();
},{passive:true});
let lastInput=0;
function visibleSync(){
 if(document.hidden||modal.open||Date.now()-lastInput<=3000)return;
 if(db&&view==='overview'&&homeDate!==M.today())render();
 sync().catch(()=>{});
}
setInterval(visibleSync,20000);window.addEventListener('focus',visibleSync);
document.addEventListener('input',()=>lastInput=Date.now());
const checkUpdates=startUpdates({version:M.VERSION,
  isSafe:manual=>(!modal.open||(manual&&Boolean(modal.querySelector('[data-update-settings]'))))&&!syncing&&!document.querySelector('button:disabled:not([data-action=check-updates])')&&
    ![...document.querySelectorAll('#auth-form input')].some(input=>input.value)&&
    !document.activeElement?.matches('input,textarea,select,[contenteditable=true]'),
  save:()=>saving,
  onStatus:showUpdateStatus
});
if(!window.isSecureContext||!crypto.subtle){root.innerHTML='<div class="auth"><h1>נדרש חיבור מאובטח</h1><p>יש לפתוח את Osh בכתובת HTTPS או localhost כדי להצפין את הנתונים.</p></div>'}else{boot().catch(e=>{root.innerHTML='<div class="auth"><h1>לא ניתן לפתוח את הכספת</h1><p>האחסון המקומי אינו זמין או שהנתונים פגומים. יש לשמור עותק של הנתונים ולשחזר מגיבוי.</p></div>';console.error(e)})}

function importDeviceForm(){sheet('פתיחת כספת קיימת',`<form><p class="note">בחרו קובץ העברה והזינו את הקוד הקיים. חיבור הגיבוי והביומטריה מוגדרים מחדש במכשיר הזה.</p>${V.read()?'<p class="note warning">פתיחה תחליף את הכספת הקיימת במכשיר הזה. יש לייצא אותה קודם אם צריך לשמור אותה.</p>':''}<label>קובץ העברה מוצפן<input type="file" name="file" accept=".json,application/json" required></label><label>קוד הגישה הקיים<input name="pin" type="password" inputmode="numeric" minlength="4" maxlength="32" required autocomplete="current-password"></label><button type="submit" class="primary wide">פתיחת הכספת</button></form>`);bindForm(async f=>{const file=f.get('file');if(!file?.size||file.size>15000000)throw Error('יש לבחור קובץ תקין בגודל עד 15MB');const source=JSON.parse(await file.text()),session=await V.importDevice(source,f.get('pin'));close();await activate(session);toast('הכספת נפתחה עם הפרופיל והקוד הקיימים')})}
