'use strict';
const $=id=>document.getElementById(id);
const labels={
 name:'שם',amount:'סכום',place:'מקום',day:'יום בחודש',date:'תאריך',category:'קטגוריה',account:'חשבון',
 cycle:'תדירות',start:'חודש התחלה',end:'חודש סיום',status:'סטטוס',budget:'תקציב חודשי',meter:'פס התקדמות',
 used:'סכום שנוצל',left:'יתרה לניצול',goal:'מטרת חיסכון',part1:'מטרה 1',sum1:'סכום 1',part2:'מטרה 2',sum2:'סכום 2',
 link:'שיוך לתכנון',group:'מחיה או מותרות',source:'תכנון או תקציב',type:'סוג תנועה',detail:'קטגוריה או מטרה',actions:'כפתורי פעולה'
};
const types=[
 ['תכנון הכנסה','name amount|place day|- account|cycle start|end status'],
 ['תכנון הוצאה','name amount|place day|category account|cycle start|end status'],
 ['תכנון תקציב','name amount|place -|category account|cycle start|end status|budget -|meter|used left'],
 ['תכנון חיסכון','name amount|place day|goal account|part1 sum1|part2 sum2|cycle start|end status'],
 ['הכנסה בפועל','name amount|place date|- account|link -'],
 ['הוצאה בפועל','name amount|place date|category account|group source'],
 ['חיסכון בפועל','name amount|place date|goal account|part1 sum1|part2 sum2|link -'],
 ['היום ובאיחור','name amount|place date|detail account|cycle start|type -|actions']
];
// Fictional examples only. Keep the layout model and export independent of values.
const salary={name:'משכורת',place:'ABC טכנולוגיות',amount:'12,000 ₪'};
const fund={name:'הפקדה חודשית',place:'קרן כספית',amount:'1,200 ₪',part1:'דירה',sum1:'800 ₪',part2:'טיול ליפן',sum2:'400 ₪'};
const single={name:'חיסכון ללימודים',place:'פיקדון בנקאי',amount:'750 ₪',goal:'שכר לימוד'};
const samples=[
 [
  {...salary,day:'10 בחודש',status:'בוצע'},
  {name:'מלגת לימודים',place:'אוניברסיטת חיפה',amount:'2,400 ₪',day:'5 בחודש',cycle:'6 חודשים',end:'עד יוני 2027',status:'ממתין לאישור'}
 ],
 [
  {name:'ביטוח רכב',place:'הראל',amount:'348 ₪',category:'תחבורה ורכב',day:'15 בחודש',cycle:'12 חודשים',end:'עד דצמבר 2027',status:'ממתין לאישור'},
  {name:'מנוי משפחתי',place:'Spotify',amount:'39.90 ₪',category:'מנויים',day:'2 בחודש',status:'בוצע'}
 ],
 [
  {name:'סופר',place:'כל הסניפים',amount:'1,200 ₪',category:'סופר וקניות',status:'פעיל',meter:'45%',used:'נוצלו 540 ₪',left:'נותרו 660 ₪'},
  {name:'דלק',place:'תחנות דלק',amount:'600 ₪',category:'תחבורה ורכב',status:'פעיל',meter:'80%',used:'נוצלו 480 ₪',left:'נותרו 120 ₪'}
 ],
 [
  {...fund,day:'1 בחודש',status:'בוצע'},
  {...single,day:'12 בחודש',cycle:'8 חודשים',end:'עד אוגוסט 2027',status:'ממתין לאישור'}
 ],
 [
  {...salary,amount:'12,350 ₪',date:'10.01.2027',link:'מקושר לתכנון'},
  {name:'תקציב ארוחות',place:'ABC טכנולוגיות',account:'תן ביס',date:'01.01.2027',amount:'850 ₪',link:'תכנון · ארוחות'}
 ],
 [
  {name:'קנייה שבועית',place:'שופרסל',category:'סופר וקניות',amount:'245.90 ₪',date:'12.01.2027',group:'מחיה',source:'מתקציב · סופר'},
  {name:'ארוחת צהריים',place:'קפה לנדוור',category:'אוכל בחוץ',amount:'64 ₪',account:'תן ביס',date:'14.01.2027',group:'מותרות'}
 ],
 [
  {...fund,amount:'1,350 ₪',sum1:'900 ₪',sum2:'450 ₪',date:'01.01.2027',link:'מקושר לתכנון'},
  {...single,date:'12.01.2027',link:'מקושר לתכנון'}
 ],
 [
  {name:'חשבון אינטרנט',place:'בזק',amount:'119.90 ₪',detail:'מנויים',type:'הוצאה'},
  {name:'הפקדה לפיקדון',place:'בנק הפועלים',amount:'500 ₪',detail:'קרן חירום',type:'חיסכון'}
 ]
];
const variants=types.map(()=>0);
const dateFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'numeric'});
function sample(){
 const n=variants[index];
 const item={account:'בנק',cycle:'כל חודש',start:'מינואר 2027',budget:'תקציב חודשי',actions:'אישור · שינוי · דילוג',...samples[index][n]};
 if(index===7)item.date=dateFormat.format(Date.now()-n*3*86400000).replaceAll('/','.');
 return item;
}
const direction=id=>['date','amount','sum1','sum2','meter'].includes(id)?'ltr':'auto';
const defaults=types.map(([,pattern])=>pattern.split('|').map(row=>row.split(' ').map(id=>id==='-'?null:id)));
const key='osh.card-layout.v1',json=JSON.stringify,clone=x=>JSON.parse(json(x));
const undo=types.map(()=>[]),redo=types.map(()=>[]);
let layouts=clone(defaults),index=0,selected=null,examples=true,drag=null;
const flat=rows=>rows.flat().filter(Boolean).sort().join('|');
function valid(rows,i){
 return Array.isArray(rows)&&rows.every(row=>Array.isArray(row)&&[1,2].includes(row.length)&&row.some(Boolean)&&row.every(k=>k===null||typeof k==='string'&&Object.hasOwn(labels,k)))&&flat(rows)===flat(defaults[i]);
}
try{
 const data=JSON.parse(localStorage.getItem(key));
 if(data?.length===types.length&&data.every(valid)){layouts=data;$('saved').textContent='נשמר במכשיר'}
}catch{$('saved').textContent='שמירה זמנית'}
function label(id){
 if(id==='amount'&&[3,6].includes(index))return 'סכום כולל';
 return labels[id];
}
const changed=i=>json(layouts[i])!==json(defaults[i]);
const grid=()=>[...layouts[index],[null,null]];
function update(rows){
 rows=rows.filter(row=>row.some(Boolean));
 selected=null;
 if(!valid(rows,index))throw Error('Invalid layout');
 if(json(rows)!==json(layouts[index])){
  undo[index].push(layouts[index]);
  if(undo[index].length>80)undo[index].shift();
  redo[index]=[];
  layouts[index]=rows;
 }
 save();
}
function save(){
 selected=null;
 try{localStorage.setItem(key,json(layouts));$('saved').textContent='נשמר במכשיר'}
 catch{$('saved').textContent='שמירה זמנית'}
 render();
}
function travel(from,to){
 if(!from[index].length)return;
 to[index].push(layouts[index]);layouts[index]=from[index].pop();save();
}
function position(id){
 for(const [r,row] of layouts[index].entries())if(row.includes(id))return [r,row.indexOf(id)];
}
function move(id,target){
 const rows=clone(grid()),[r,c]=position(id),[y,x]=target.split(':').map(Number);
 [rows[r][c],rows[y][x]]=[rows[y][x],id];
 update(rows);
}
function pick(id){
 selected=selected===id?null:id;
 for(const cell of $('board').children){
  const active=!!selected&&cell.dataset.field===selected;
  cell.classList.toggle('selected',active);
  cell.setAttribute('aria-pressed',String(active));
 }
 $('board').classList.toggle('moving',!!selected);
 $('hint').textContent=selected?'לחצו על מקום פנוי או על שדה להחלפה.':'גררו מהנקודות או לחצו על שדה ואז על יעד.';
 $('center').disabled=!selected;
}
function preview(){
 const item=sample();
 $('example').textContent=examples?'שמות שדות בלבד':'הצגת דוגמאות';
 $('alternate').hidden=!examples;
 $('sampleTitle').textContent=!examples?'':index===7?(variants[index]?'באיחור':'להיום'):'דוגמה '+(variants[index]+1)+' מתוך 2';
 $('preview').style.setProperty('--progress',item.meter||'0%');
 $('example').setAttribute('aria-pressed',String(examples));
 $('caption').textContent=examples?'נתוני דמה בלבד. שדות שאינם רלוונטיים מוסתרים.':'הסידור שבחרתם, ללא נתונים.';
 $('preview').style.setProperty('--accent',['#157259','#a94237','#a94237','#355caa','#157259','#a94237','#355caa','#a94237'][index]);
 function part(id,left){
  if(!id||examples&&!item[id])return '<span></span>';
  const value=examples?item[id]:label(id);
  const style=id==='name'?'main':id==='amount'?'main amount':id==='meter'?'meter':id==='actions'?'action':
   ['category','group','account','link','status','budget','source','goal','detail'].includes(id)?'tag':'';
  const dir=examples?direction(id):'auto';
  return '<span class="'+style+(left?' left':'')+'"><bdi dir="'+dir+'">'+value+'</bdi></span>';
 }
 $('preview').innerHTML=layouts[index].map(row=>{
  if(examples&&row.every(k=>!item[k]))return '';
  return '<div class="line'+(row.length===1?' full':'')+'">'+part(row[0],false)+(row.length===2?part(row[1],true):'')+'</div>';
 }).join('');
}
function render(){
 const count=types.filter((_,i)=>changed(i)).length;
 $('count').textContent=count?count+' מתוך 8 שונו':'8 סוגי כרטיסים';
 $('types').innerHTML=types.map(([name],i)=>`<button data-index="${i}" class="${changed(i)?'changed':''}" aria-pressed="${i===index}">${name}</button>`).join('');
 $('title').textContent=types[index][0];
 $('undo').disabled=!undo[index].length;
 $('redo').disabled=!redo[index].length;
 $('reset').disabled=!changed(index);
 const item=sample();
 $('board').innerHTML=grid().map((row,r)=>row.map((id,c)=>{
  const side=row.length===1?'מרכז':c?'שמאל':'ימין';
  const name=id?label(id):'מקום פנוי';
  const hint=examples&&item[id]&&name!==item[id]?`<bdi dir="${direction(id)}">${item[id]}</bdi>`:'';
  return `<button data-pos="${r}:${c}" data-field="${id||''}" class="field ${row.length===1?'full':c?'left':'right'} ${id?'':'empty'}" aria-label="${name}, ${side}, שורה ${r+1}">${id?'<span class="grip" aria-hidden="true"></span><span class="value">'+name+hint+'</span>':'＋'}</button>`;
 }).join('')).join('');
 $('next').textContent=index===7?'שיתוף כל הכרטיסים':'הבא · '+types[index+1][0]+' ←';
 pick(null);preview();
}
function switchTo(i){
 if(drag)return;
 index=i;selected=null;render();
}
$('types').onclick=e=>{if(e.target.dataset.index!=null)switchTo(Number(e.target.dataset.index))};
$('next').onclick=()=>{
 if(index===7)return $('share').click();
 switchTo(index+1);$('types').scrollIntoView({block:'start'});
};
$('example').onclick=()=>{examples=!examples;render()};
$('alternate').onclick=()=>{variants[index]=1-variants[index];render()};
// A touch immediately following a drag can end without a synthetic click.
function historyButton(id,from,to){
 const button=$(id);
 let touch=null,lastTap=-Infinity;
 button.onpointerdown=e=>{
  if(e.isPrimary&&e.pointerType==='touch')touch=e.pointerId;
 };
 button.onpointercancel=()=>{touch=null};
 button.onpointerup=e=>{
  if(touch!==e.pointerId)return;
  touch=null;
  if(!button.contains(document.elementFromPoint(e.clientX,e.clientY)))return;
  lastTap=e.timeStamp;
  travel(from,to);
 };
 button.onclick=e=>{
  if(e.detail&&e.timeStamp-lastTap<700)return;
  travel(from,to);
 };
}
historyButton('undo',undo,redo);
historyButton('redo',redo,undo);
$('reset').onclick=()=>update(clone(defaults[index]));
$('center').onclick=()=>{
 if(!selected)return;
 const rows=clone(layouts[index]),[r,c]=position(selected);
 rows[r][c]=null;rows.splice(r,0,[selected]);update(rows);
};
let ignoreClick=false;
$('board').onclick=e=>{
 if(ignoreClick||drag)return;
 const cell=e.target.closest('[data-pos]');
 if(!cell)return;
 const id=cell.dataset.field;
 if(selected&&id!==selected)move(selected,cell.dataset.pos);
 else if(id)pick(id);
 else $('hint').textContent='בחרו קודם את השדה שתרצו להעביר לכאן.';
};
$('board').onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0||drag)return;
 const cell=e.target.closest('[data-field]');
 if(!cell?.dataset.field||e.pointerType==='touch'&&!e.target.closest('.grip'))return;
 drag={id:cell.dataset.field,pointer:e.pointerId,x:e.clientX,y:e.clientY};
 cell.setPointerCapture(e.pointerId);
};
function under(e){return document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-pos]')}
$('board').onpointermove=e=>{
 if(!drag||e.pointerId!==drag.pointer)return;
 if(!drag.ghost){
  if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
  drag.ghost=document.createElement('div');
  drag.ghost.className='ghost';drag.ghost.textContent=label(drag.id);
  document.body.append(drag.ghost);
  selected=null;pick(drag.id);
 }
 drag.ghost.style.left=e.clientX+'px';drag.ghost.style.top=e.clientY+'px';
 drag.over?.classList.remove('over');drag.over=under(e);drag.over?.classList.add('over');
 if(e.clientY<42||e.clientY>innerHeight-42)window.scrollBy(0,e.clientY<42?-14:14);
};
function stop(e){
 if(!drag||e.pointerId!==drag.pointer)return;
 const current=drag;drag=null;
 if(!current.ghost)return;
 current.ghost.remove();current.over?.classList.remove('over');
 // Keep the touched node connected through touchend, or mobile browsers
 // can suppress the next tap when a drop replaces the board on pointerup.
 ignoreClick=true;
 const cell=under(e);
 setTimeout(()=>{
  ignoreClick=false;
  if(e.type==='pointerup'&&cell?.isConnected)move(current.id,cell.dataset.pos);
  else pick(null);
 },0);
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])$('board').addEventListener(event,stop);
document.addEventListener('keydown',e=>{
 if($('send').open||drag)return;
 if(e.key==='Escape')pick(null);
 if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
});
function output(){
 return Object.fromEntries(layouts.map((rows,i)=>[types[i][0],rows.map(row=>row.length===1?{'מרכז':label(row[0])}:{'ימין':row[0]?label(row[0]):null,'שמאל':row[1]?label(row[1]):null})]));
}
$('share').onclick=()=>{$('manual').hidden=true;$('feedback').textContent='';$('send').showModal()};
$('dismiss').onclick=()=>$('send').close();
$('copy').onclick=async()=>{
 const text='Osh · סידור הכרטיסים שבחרתי\n'+json(output());
 try{await navigator.clipboard.writeText(text);$('feedback').textContent='הועתק. אפשר להדביק בצ׳אט.'}
 catch{const box=$('manual');box.value=text;box.hidden=false;box.focus();box.select();$('feedback').textContent='בחרו ״העתקה״ בתפריט המכשיר.'}
};
$('download').onclick=()=>{
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify(output(),null,2)],{type:'application/json'}));
 a.download='Osh-cards.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 $('feedback').textContent='אפשר לצרף את הקובץ Osh-cards.json לצ׳אט.';
};
render();
