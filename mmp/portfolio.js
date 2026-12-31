import {bindInputUpdates,bindFrameUpdates} from './input-updates.js?v=1.28.13';
import {funds,categories,catalogVersion,fundGroups} from './fund-catalog.js?v=1.28.13';
import {normalizePortfolio,analyzePortfolio,equalizePortfolio,filterFunds,parsePortfolioNumber,allocatePortfolioFund,percentagePortfolio,projectPortfolio,holdingAnnualReturn,parseAnnualReturn,hasInvalidReturnOverride,portfolioPieAllocation} from './portfolio-model.js?v=1.28.13';

import {escapeText as esc,number,riskPct,pct,returnPct,reviewDate} from './portfolio-format.js?v=1.28.13';

// Analysis data is requested only when a portfolio action needs it.
let templates,portfolioFromTemplate,portfolioInsights,comparePortfolios,portfolioFindings,compareFundAdvantages,comparePortfolioAdvantages,rankComparisonMetric,ratingMethod,portfolioVolatility,portfolioVolatilityGroup,fundVolatility,fundVolatilityGroup;
let analyticsPromise,analyticsReady=false;
function loadAnalytics(){
 if(!analyticsPromise)analyticsPromise=Promise.all([import('./portfolio-insights.js?v=1.28.13'),import('./portfolio-rating.js?v=1.28.13'),import('./portfolio-risk.js?v=1.28.13')]).then(([insights,rating,risk])=>{
  ({templates,portfolioFromTemplate,portfolioInsights,comparePortfolios,portfolioFindings,compareFundAdvantages,comparePortfolioAdvantages,rankComparisonMetric}=insights);
  ({ratingMethod}=rating);({portfolioVolatility,portfolioVolatilityGroup,fundVolatility,fundVolatilityGroup}=risk);analyticsReady=true;
 }).catch(error=>{analyticsPromise=null;throw error;});
 return analyticsPromise;
}

const siblingListings=new Map(funds.map(f=>[f.id,funds.filter(x=>x.id!==f.id&&x.fundKey===f.fundKey)]));
const domicileLabel=value=>({'אירלנד':'אירית','ארה״ב':'אמריקאית'}[value]||value);
const annualFundCost=f=>Number.isFinite(f.fee)?f.fee+(Number.isFinite(f.extraFee)?f.extraFee:0):null;
const feeSourceURL=f=>f.feeSource||f.source;
const feeSourceLabel=f=>f.feeStatus==='reference'?'זינוק פיננסי':'מקור רשמי';
const referenceCostNote='דמי ניהול בקרנות ישראליות לפי זינוק. שכר נאמן ועלויות נוספות שלא פורטו במקור אינם כלולים.';
const info=(key,label)=>`<button type="button" class="help-button" data-portfolio-help="${key}" aria-label="הסבר על ${label}" aria-haspopup="dialog"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.25"/><path d="M10 9v4M10 6.5h.01"/></svg></button>`;
const help={
 returns:['תשואה שנתית משוערת','ברירת המחדל מבוססת על תשואה היסטורית שנתית מצטברת ממוצעת (CAGR), עד 15 שנה. לכל החזקה מוצגים המקור והתקופה הזמינה. קרן חדשה עשויה להשתמש במדד או במכשיר מייצג; חלק מהתקופות קצרות מ־15 שנה. הנתונים הומרו לשקלים כשהדבר אפשרי; מקור וקירוב חריג מפורטים ליד הערך. זו אינה תחזית לשנה הבאה. 0% מוחרג מהממוצע: מחלקים את סכום משקל כפול תשואה בסך המשקלים שאינם אפס. זהו ממוצע של הנכסים שנכללו, ולא תשואה של כל ההון. אפשר לערוך בין ‎-100% ל־1000%.'],
 fee:['עלות שנתית משוקללת','מכפילים את שיעור ההוצאות השנתי של כל קרן, כולל עלויות נוספות ידועות, במשקל שלה בחלק שהוקצה. דמי ניהול מהמקור זינוק כלולים כברירת מחדל; עלויות נוספות שלא פורטו במקור אינן כלולות. עמלות מסחר, המרת מטבע ומסים אינם כלולים.'],
 allocation:['חלוקת התיק','ההקצאה נמדדת באחוזים מתוך התיק. חוסר מסומן כיתרה שלא הוקצתה; הקצאה מעל 100% דורשת תיקון. הוספת קרן אינה משנה את המשקלים שכבר בחרת. ״חלוקה שווה״ משנה את ההקצאות רק בלחיצה שלך.'],
 exposure:['חלוקה לפי סוג נכס','כל קרן משויכת לסוג נכס כללי. הגרף מציג אחוזים מכלל התיק, כולל היתרה שטרם הוקצתה. הוא אינו מציג את ההחזקות בתוך כל קרן. הוא אינו מודד חפיפות בין מניות או פיזור גאוגרפי בתוך הקרנות.'],
 catalog:['נתוני הספרייה','ספרייה של מוצרים הנסחרים בישראל, בארה״ב ובאירופה. דמי הניהול בקרנות ישראליות נלקחו מזינוק פיננסי ונכללים בחישובים. המקור ותאריך הבדיקה מופיעים בפרטי הקרן. דמי ניהול, עלות Swap ודמי נאמנות הם רכיבים נפרדים; הנתונים אינם מתעדכנים בזמן אמת. ברירת המחדל מסדרת קבוצות נפוצות יחד; זהו סדר עריכתי, לא דירוג פופולריות מדוד. מטבע המסחר של המוצר אינו מבטל חשיפה למטבע או יוצר גידור לשקל.']
};

export function mountPortfolio(root,{initial,onChange=()=>{},onSave=()=>{},getSaved=()=>[],notify=()=>{}}={}){
 let draft;try{draft=JSON.parse(localStorage.getItem('monpeak-portfolio-draft')||'null');}catch{}
 let viewEpoch=0,interactionEpoch=0;
 let state=percentagePortfolio(initial??draft??{}),tab=state.rows.length?'builder':'library',query='',category='all',sort='default',distribution='all',domicile='all',storageWarned=false,libraryTarget='current',libraryOrigin='builder',previousState=null,comparison=null,libraryView='list',fundSelection=[],pendingAllocation=null;
 try{const stored=JSON.parse(localStorage.getItem('monpeak-portfolio-comparison')||'null');if(stored)comparison=percentagePortfolio(stored);}catch{}
 const persistComparison=()=>{try{localStorage.setItem('monpeak-portfolio-comparison',JSON.stringify(comparison));}catch{notify('לא ניתן לשמור את ההשוואה במכשיר.');}};
 const find=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)];
 const fundRiskCache=new Map();
 const riskForFund=id=>{if(!fundRiskCache.has(id))fundRiskCache.set(id,fundVolatility(id,funds));return fundRiskCache.get(id);};
 const libraryMedia=window.matchMedia('(max-width:800px)');
 const onLibraryResize=()=>{if(root.isConnected&&tab==='library')renderCards();};
 libraryMedia.addEventListener('change',onLibraryResize);
 const motion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const persist=()=>{onChange(JSON.parse(JSON.stringify(state)));try{localStorage.setItem('monpeak-portfolio-draft',JSON.stringify(state));}catch{if(!storageWarned){notify('השמירה במכשיר אינה זמינה בדפדפן הזה. אפשר להוריד CSV.');storageWarned=true;}}};
 root.innerHTML=`<div class="portfolio-layout">
 <section class="portfolio-main" aria-label="בניית תיק השקעות">
  <div class="portfolio-tabs" role="tablist" aria-label="תיק וספריית קרנות"><button type="button" id="portfolio-builder-tab" role="tab" data-portfolio-tab="builder" aria-controls="portfolioView">התיק שלי</button><button type="button" id="portfolio-library-tab" role="tab" data-portfolio-tab="library" aria-controls="portfolioView">ספריית קרנות</button><button type="button" id="portfolio-examples-tab" role="tab" data-portfolio-tab="examples" aria-controls="portfolioView">תיקים לדוגמה</button><button type="button" id="portfolio-compare-tab" role="tab" data-portfolio-tab="compare" aria-controls="portfolioView">השוואה</button></div>
  <div id="portfolioView" role="tabpanel" tabindex="-1"></div>
 </section>
 <aside id="portfolioSummary" class="portfolio-summary" aria-label="סיכום התיק" tabindex="-1"></aside>
 </div><div class="portfolio-mobile-bar" id="portfolioMobileBar"></div><dialog class="help-dialog portfolio-dialog" id="portfolioDialog" aria-labelledby="portfolioDialogTitle"><div class="dialog-head"><h2 id="portfolioDialogTitle"></h2><button type="button" class="quiet" data-close-portfolio-dialog aria-label="סגירה"><span class="portfolio-close-label">סגירה</span> <span aria-hidden="true">✕</span></button></div><div class="help-copy" id="portfolioDialogBody"></div></dialog>`;

 function showDialog(title,body,{fund=null,allocationFund=null,scoring=false}={}){
  const heading=find('#portfolioDialogTitle'),dialog=find('#portfolioDialog');
  heading.textContent=title;
  dialog.classList.toggle('is-fund-details',Boolean(fund));
  dialog.classList.toggle('is-fund-allocation',Boolean(allocationFund));
  dialog.classList.toggle('is-scoring-method',scoring);
  if(fund){
   heading.innerHTML=`<bdi class="portfolio-ticker">${esc(fund.id)}</bdi><span class="portfolio-fund-title-separator" aria-hidden="true">–</span><span class="portfolio-fund-title-name" dir="auto">${esc(fund.name)}</span>`;
   dialog.setAttribute('aria-describedby','portfolioFundDescription');
  }else dialog.removeAttribute('aria-describedby');
  if(scoring){heading.innerHTML=esc(title).replace('MMP.','<bdi dir="ltr">MMP.</bdi>');dialog.setAttribute('aria-describedby','portfolioMethodIntro');}
  if(allocationFund)heading.innerHTML=`<span>הוספת:</span> <bdi dir="auto">${esc(allocationFund.id)} - ${esc(allocationFund.name)}</bdi>`;
  find('#portfolioDialogBody').innerHTML=body;
  if(!dialog.open)dialog.showModal();dialog.scrollTop=0;find('#portfolioDialogBody').scrollTop=0;
  if(!motion())dialog.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:150,easing:'ease-out'});
 }
 let closing=false;
 function closeDialog(){const dialog=find('#portfolioDialog');if(closing||!dialog.open)return;if(motion()){dialog.close();return;}closing=true;return dialog.animate([{opacity:1},{opacity:0}],{duration:100}).finished.catch(()=>{}).then(()=>{dialog.close();closing=false;});}
 find('#portfolioDialog').addEventListener('cancel',e=>{e.preventDefault();closeDialog();});
 find('#portfolioDialog').addEventListener('click',e=>{if(e.target!==e.currentTarget)return;const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog();});

 function update(){persist();updateRows();if(tab==='compare'){renderMobileBar(analyzePortfolio(state,funds));renderComparisonResults();}else renderSummary();}
 const pieUpdates=bindFrameUpdates(root,renderBuilderPies);
 let lastPieSignature=null;
 let currentDirty=false,comparisonDirty=false;
 const inputUpdates=bindInputUpdates(root,()=>{
  if(currentDirty)persist();if(comparisonDirty)persistComparison();
  currentDirty=comparisonDirty=false;
  updateRows();
  if(tab==='compare'){renderMobileBar(analyzePortfolio(state,funds));renderComparisonResults();}else renderSummary();
 });
 function queueEdit(alternative=false){
  if(alternative)comparisonDirty=true;else{currentDirty=true;if(tab==='builder')pieUpdates.schedule();}
  inputUpdates.schedule();
 }
 function previewRange(input){
  const min=Number(input.min),max=Number(input.max);
  input.style.setProperty('--fill',`${(Number(input.value)-min)/(max-min)*100}%`);
 }

 function setTab(next,{focus=false}={}){inputUpdates.flush();if(next==='library'&&tab!=='library')libraryOrigin=tab==='compare'?'compare':'builder';tab=next;if(next!=='library')libraryTarget='current';renderView();if(focus){find('#portfolioView').focus({preventScroll:true});find('.portfolio-tabs').scrollIntoView({behavior:motion()?'instant':'smooth',block:'start'});}}
 function renderView(){
  const epoch=++viewEpoch;
  root.dataset.portfolioView=tab;root.classList.toggle('is-library',tab==='library');
  all('[data-portfolio-tab]').forEach(button=>{const selected=button.dataset.portfolioTab===tab;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;});
  find('#portfolioView').setAttribute('aria-labelledby',`portfolio-${tab}-tab`);
  if(!analyticsReady&&tab!=='library'){
   find('#portfolioView').innerHTML='<p role="status">טוען נתוני ניתוח…</p>';find('#portfolioSummary').innerHTML='';
   loadAnalytics().then(()=>{if(root.isConnected&&epoch===viewEpoch)renderView();}).catch(()=>{if(root.isConnected&&epoch===viewEpoch)find('#portfolioView').innerHTML='<p role="alert">לא ניתן לטעון את נתוני הניתוח. בדקו את החיבור ורעננו את הדף.</p><button type="button" data-retry-analytics>רענון</button>';});return;
  }
  if(tab==='library')renderLibrary();else if(tab==='examples')renderExamples();else if(tab==='compare')renderComparison();else renderBuilder();
  if(analyticsReady)renderSummary();else find('#portfolioSummary').innerHTML='<p>נתוני הניתוח ייטענו לפי הצורך.</p>';

 }
 function renderLibrary(){
  find('#portfolioView').innerHTML=`<div class="portfolio-library-head"><div class="portfolio-library-title"><h2>${libraryTarget==='comparison'?'מוסיפים לתיק ההשוואה':'ספריית קרנות'}</h2><p>${funds.length} קרנות ומוצרים · תמונת קטלוג: <bdi>${reviewDate(catalogVersion)}</bdi></p><p>הנתונים אינם בזמן אמת; תאריך המקור מפורט לכל קרן.</p></div>${libraryOrigin==='compare'?'<button type="button" class="text-button" data-back-comparison>חזרה להשוואה</button>':info('catalog','נתוני הספרייה')}</div>
  <div class="portfolio-search-row"><div class="portfolio-view-switch" role="group" aria-label="תצוגת הספרייה"><button type="button" data-library-view="list">רשימה</button><button type="button" data-library-view="cards">כרטיסים</button></div><label class="portfolio-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><span class="sr-only">חיפוש קרנות</span><input type="search" id="portfolioSearch" placeholder="שם, סימול או מדד…" autocomplete="off" value="${esc(query)}"></label><button type="button" class="portfolio-filter-trigger" aria-label="סינון ומיון" data-open-library-filters aria-haspopup="dialog" aria-controls="portfolioDialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18l-7 8v5l-4 2v-7Z"/></svg><span>סינון ומיון</span><b data-filter-count hidden></b></button></div>

  <div class="sr-only" id="portfolioSearchStatus" role="status"></div><div class="portfolio-library-tools"><div id="portfolioSelectionBar" role="group" aria-label="קרנות שנבחרו להשוואה"></div></div><div id="portfolioFundGrid"></div>`;
  renderCards();
 }
 function openLibraryFilters(){
  showDialog('סינון ומיון',`<div class="portfolio-filter-dialog"><div class="portfolio-filter-options"><h3>קטגוריה</h3><div class="portfolio-chips" role="group" aria-label="קטגוריות">${[['all','הכול'],...Object.entries(fundGroups)].map(([key,label])=>`<button type="button" data-category="${key}" aria-pressed="${category===key}">${label} <small>${key==='all'?funds.length:funds.filter(f=>f.group===key).length}</small></button>`).join('')}</div><h3>דיבידנדים</h3><div class="portfolio-chips" role="group" aria-label="חלוקת דיבידנד">${['all','צוברת','מחלקת','ללא חלוקה'].map(value=>`<button type="button" data-distribution="${value}" aria-pressed="${distribution===value}">${value==='all'?'כל סוגי החלוקה':value}</button>`).join('')}</div><h3>מדינה</h3><div class="portfolio-chips" role="group" aria-label="מדינה">${['all',...new Set(funds.map(f=>f.domicile))].map(value=>`<button type="button" data-domicile="${esc(value)}" aria-pressed="${domicile===value}">${value==='all'?'כל המדינות':esc(domicileLabel(value))}</button>`).join('')}</div><h3>מיון</h3><div class="portfolio-sort" role="group" aria-label="מיון קרנות"><button type="button" data-sort="default" aria-pressed="${sort==='default'}">קבוצות נפוצות</button><button type="button" data-sort="fee" aria-pressed="${sort==='fee'}">דמי ניהול ↑</button><button type="button" data-sort="name" aria-pressed="${sort==='name'}">שם</button></div></div><div class="portfolio-filter-footer"><button type="button" class="text-button" data-reset-library-filters>איפוס סינון</button><button type="button" class="primary" data-close-portfolio-dialog data-filter-results></button></div></div>`);
  syncLibraryFilterUI(filterFunds(funds,{query,category,sort,distribution,domicile}).length);
 }
 function syncLibraryFilterUI(count){
  const active=Number(category!=='all')+Number(distribution!=='all')+Number(domicile!=='all')+Number(sort!=='default'),trigger=find('[data-open-library-filters]'),badge=find('[data-filter-count]');
  if(trigger){trigger.classList.toggle('has-filters',active>0);trigger.setAttribute('aria-label',active?`סינון ומיון, ${active} בחירות פעילות`:'סינון ומיון');}
  if(badge){badge.hidden=active===0;badge.textContent=active;}
  for(const [key,value] of Object.entries({category,distribution,domicile,sort}))all(`[data-${key}]`).forEach(button=>button.setAttribute('aria-pressed',String(button.dataset[key]===value)));
  const results=find('[data-filter-results]');if(results)results.textContent=`הצגת ${count} קרנות`;
 }
 function fundIdentity(f){
  return `<bdi class="portfolio-ticker">${f.id}</bdi>`;
 }
 function fundCompareChoice(f){
  return `<label class="portfolio-compare-choice" title="בחירה להשוואה"><input type="checkbox" data-select-fund="${f.id}" aria-label="השוואת ${f.id}" ${fundSelection.includes(f.id)?'checked':''} ${fundSelection.length>=3&&!fundSelection.includes(f.id)?'disabled':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4"/></svg></label>`;
 }
 function mobileFundListRow(f,added){
  const cost=annualFundCost(f),facts=[['עלות שנתית',cost===null?'<span class="portfolio-unverified">לא אומתה</span>':pct(cost)],['מדינה',esc(domicileLabel(f.domicile))],['מטבע מסחר',`<bdi>${esc(f.currency)}</bdi>`],['חלוקת דיבידנדים',esc(f.distribution)],['שיטת עקיבה',esc(f.replication)]];
  return `<li class="portfolio-mobile-list-item" data-list-fund="${esc(f.id)}"><div class="portfolio-mobile-list-heading">${fundIdentity(f)}<span class="portfolio-mobile-list-name" dir="auto">${esc(f.name)}</span></div><div class="portfolio-mobile-list-facts" aria-label="מאפייני הקרן">${facts.map(([label,value])=>`<span><span class="sr-only">${label}: </span>${value}</span>`).join('')}</div><div class="portfolio-catalog-actions">${fundActions(f,added)}</div></li>`;
 }
 function fundActions(f,added){
  return `<div class="portfolio-fund-action-row"><button type="button" class="primary" data-add-fund="${f.id}" ${added?'disabled':''} aria-label="${added?'כבר בתיק':'הוספת'} ${f.id}" title="${added?'כבר בתיק':'הוספה לתיק'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${added?'m5 12 4 4L19 6':'M12 5v14M5 12h14'}"/></svg></button><button type="button" class="text-button" data-fund-details="${f.id}" aria-label="פרטי ${f.id}" title="פרטים ומקור"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.5"/></svg></button>${fundCompareChoice(f)}</div>`;
 }
 function renderCards(){
  const target=libraryTarget==='comparison'?comparison:state,selected=target.rows.map(r=>r.id),matches=filterFunds(funds,{query,category,sort,selected,distribution,domicile});
  renderMobileBar(analyzePortfolio(state,funds));
  syncLibraryFilterUI(matches.length);
  find('#portfolioSearchStatus').textContent=`${matches.length} קרנות נמצאו`;
  find('#portfolioFundGrid').className=`portfolio-catalog ${libraryView==='cards'?'is-card-view':''}`;
  all('[data-library-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.libraryView===libraryView)));
  find('#portfolioSelectionBar').innerHTML=fundSelection.length?`<span>${fundSelection.length} נבחרו</span><button type="button" class="text-button" data-open-fund-comparison ${fundSelection.length<2?'disabled':''}>השוואת קרנות</button><button type="button" class="quiet" data-clear-fund-selection>ניקוי</button>`:'';
  if(libraryMedia.matches&&libraryView==='list'&&matches.length){
   find('#portfolioFundGrid').innerHTML=`<ul class="portfolio-mobile-list" aria-label="רשימת קרנות">${matches.map(f=>mobileFundListRow(f,selected.includes(f.id))).join('')}</ul>`;
   return;
  }
  let previousGroup=null;
  find('#portfolioFundGrid').innerHTML=matches.length?`<table class="portfolio-catalog-table"><caption class="sr-only">ספריית קרנות להשוואה ולהוספה לתיק</caption><thead><tr>${['סימול / מספר','שם','עלות בשנה','מדינה','מטבע מסחר','חלוקת דיבידנדים','שיטת עקיבה','פעולות'].map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${matches.map(f=>{
   const added=selected.includes(f.id),cost=annualFundCost(f),siblings=siblingListings.get(f.id),group=libraryView==='cards'&&sort==='default'&&previousGroup!==f.group?`<tr class="portfolio-group-heading"><th colspan="8" scope="colgroup">${esc(fundGroups[f.group]||'נוספים')}</th></tr>`:'';previousGroup=f.group;
   return `${group}<tr class="portfolio-catalog-fund"><td class="portfolio-code-cell">${fundIdentity(f)}</td><td data-label="שם" class="portfolio-official-cell"><span dir="${/[א-ת]/.test(f.name)?'rtl':'ltr'}">${esc(f.name)}</span>${siblings.length?`<small>אותה קרן גם ב־<bdi>${siblings.map(x=>esc(x.id)).join(' / ')}</bdi></small>`:''}</td><td data-label="עלות בשנה" class="portfolio-cost-cell">${cost===null?'<span class="portfolio-unverified">לא אומתה</span>':pct(cost)}</td><td data-label="מדינה">${esc(domicileLabel(f.domicile))}</td><td data-label="מטבע מסחר"><bdi>${esc(f.currency)}</bdi></td><td data-label="חלוקת דיבידנדים">${esc(f.distribution)}</td><td data-label="שיטת עקיבה" class="portfolio-method-cell"><span>${esc(f.replication)}</span></td><td class="portfolio-catalog-actions">${fundActions(f,added)}</td></tr>`;
  }).join('')}</tbody></table>`:`<div class="portfolio-empty-search"><h3>לא נמצאו קרנות</h3><button type="button" class="text-button" data-clear-filters>איפוס חיפוש וסינון</button></div>`;
 }
 function advantageCell(metric,index,value,{win='יתרון במדד',other='פחות עדיף במדד',historical=false}={}){
  let label,kind='neutral';
  if(metric.status==='missing')label=Number.isFinite(metric.values?.[index])?'לא ניתן לדרג בלי כל הנתונים':'חסר נתון';
  else if(metric.status==='incomparable')label='לא בני השוואה';
  else if(metric.status==='tie')label='שוויון';
  else if(metric.best.includes(index)){label=(metric.best.length>1?'יתרון משותף · ':'✓ ')+win;kind=historical?'historical':'best';}
  else{label=other;kind=historical?'neutral':'less';}
  return `<div class="comparison-value comparison-${kind}"><strong>${value}</strong><span class="comparison-badge">${label}</span></div>`;
 }
 function featureCells(selected,key,formatter=f=>esc((key==='domicile'?domicileLabel(f[key]):f[key])||'לא צוין')){
  return selected.map(f=>`<td><div class="comparison-value comparison-neutral"><span>${formatter(f)}</span></div></td>`).join('');
 }
 function featureLabel(label,selected,key){return `${label}<small class="comparison-feature-note">${new Set(selected.map(f=>f[key])).size===1?'זהה':'תלוי בהעדפה'}</small>`;}
 function openFundComparison(){
  const selected=fundSelection.map(id=>funds.find(f=>f.id===id)).filter(Boolean);if(selected.length<2)return;
  const riskGroup=fundVolatilityGroup(selected.map(f=>f.id),funds),riskMetric=riskGroup.comparable?rankComparisonMetric(riskGroup.results.map(r=>Number(r.annualized.toFixed(2))),{lower:true}):{status:'incomparable',values:riskGroup.results.map(r=>r.annualized),best:[]};
  const result=compareFundAdvantages(selected),names=indices=>indices.map(i=>selected[i].id).join(' / '),cheapest=result.cost.status==='ranked'?names(result.cost.best):null;
  let title,reason;
  if(result.sameFund){title='אותה קרן ברישומים שונים';reason='הבדלי סימול ומטבע מסחר אינם מוסיפים פיזור. הבחירה תלויה גם בבורסה ובעמלות ההמרה והמסחר שלך.';}
  else if(!result.dataComplete){title='חסרים נתוני עלות להכרעה';reason='יתרונות ניתנים להשוואה מסומנים בטבלה; לא מסיקים שהקרן עם הנתון החסר זולה או יקרה יותר.';}
  else if(result.preferred.length){title=`${names(result.preferred)} ${result.preferred.length>1?'מובילות':'מובילה'} בעלות`;reason='אותו מדד ומאפיינים דומים בהשוואה. העלות השנתית הידועה נמוכה יותר; מס ונזילות אינם נמדדים.';}
  else if(!result.sameExposure){title='אין מנצחת כוללת בחשיפות שונות';reason=(cheapest?`${cheapest} זולה יותר, אבל `:'')+'הקרנות משקיעות בנכסים או במדדים שונים. קודם בוחרים את החשיפה הרצויה.';}
  else if(result.differences.length){title='אותו מדד, אבל מאפייני הקרנות שונים';reason=(cheapest?`${cheapest} מובילה בעלות. `:'העלות השנתית זהה. ')+'גידור, חלוקה, עקיבה, התאגדות או מטבע מסחר שונים יכולים לשנות את הבחירה עבורך.';}
  else{title='תיקו בנתונים שנבדקו';reason='העלות והמאפיינים שנבדקו זהים. לא נמדדו כאן פערי עקיבה בפועל, נזילות או עלויות המסחר האישיות שלך.';}
  const rows=[
   ['שם מלא',selected.map(f=>`<td><bdi>${esc(f.name)}</bdi></td>`).join('')],
   [featureLabel('מדד / נכס',selected,'benchmark'),featureCells(selected,'benchmark')],
   ['עלות שנתית ידועה',selected.map((f,i)=>`<td>${advantageCell(result.cost,i,annualFundCost(f)===null?'לא אומתה':pct(annualFundCost(f)),{win:'עלות נמוכה',other:'עלות גבוהה יותר'})}</td>`).join('')],
   ['דמי ניהול',selected.map((f,i)=>`<td>${advantageCell(result.fee,i,pct(f.fee),{win:'דמי ניהול נמוכים',other:'דמי ניהול גבוהים יותר'})}</td>`).join('')],
   ['תשואה שנתית בעבר',selected.map((f,i)=>`<td>${advantageCell(result.history,i,returnPct(f.history?.rate),{win:'גבוהה יותר בעבר',other:'נמוכה יותר בעבר',historical:true})}<small class="comparison-period"><bdi>${reviewDate(f.history?.start)} – ${reviewDate(f.history?.end)}</bdi> · ${esc(f.history?.currency||'')}</small></td>`).join('')],
   ['סטיית תקן שנתית',selected.map((f,i)=>{const r=riskGroup.results[i];return `<td>${advantageCell(riskMetric,i,r.valid?riskPct(r.annualized):'—',{win:'פחות תנודתית',other:'יותר תנודתית',historical:true})}<small class="comparison-period">${volatilityPeriod(r)}</small>${volatilityButton('fundcompare-'+f.id)}</td>`;}).join('')],
   ...[['מדינה','domicile'],['מטבע מסחר','currency'],['חלוקת דיבידנדים','distribution'],['שיטת עקיבה','replication'],['גידור','hedging']].map(([label,key])=>[featureLabel(label,selected,key),featureCells(selected,key)]),
   ['זהות הקרן',selected.map(f=>`<td><bdi>${esc(f.fundKey)}</bdi></td>`).join('')],
   ['מקור',selected.map(f=>`<td><a href="${esc(feeSourceURL(f))}" target="_blank" rel="noopener noreferrer">${feeSourceLabel(f)} ↗</a></td>`).join('')]
  ];
  showDialog('השוואת קרנות',`<section class="comparison-verdict"><h3>${esc(title)}</h3><p>${esc(reason)}</p></section><div class="portfolio-fund-compare-scroll" tabindex="0" aria-label="טבלת השוואת קרנות, ניתנת לגלילה"><table class="portfolio-fund-compare" style="min-width:${selected.length===2?'0':'560px'}"><thead><tr><th scope="col">נתון</th>${selected.map((f,i)=>`<th scope="col" class="${result.preferred.includes(i)?'comparison-column-best':''}"><bdi>${f.id}</bdi>${result.preferred.includes(i)?'<small class="comparison-column-note">מובילה בעלות</small>':''}</th>`).join('')}</tr></thead><tbody>${rows.map(([label,cells])=>`<tr><th scope="row">${label}</th>${cells}</tr>`).join('')}</tbody></table></div><details class="comparison-method"><summary>איך נקבעת העדיפות?</summary><p>עלות נמוכה יותר היא יתרון באותו מדד ובמאפיינים דומים. שוויון ומידע חסר מסומנים בנפרד. תשואה היסטורית מושווית רק באותה תקופה, שיטה ומטבע, ואינה קובעת את ההעדפה הכוללת. גידור, חלוקה והתאגדות אינם טובים או רעים באופן גורף. נזילות, מס ועמלות אישיות אינם נמדדים. ${selected.some(f=>f.feeStatus==='reference')?referenceCostNote:''}</p></details>`);
 }
 function portfolioVerdictHTML(result){
  const coverageLabel='מהתיק בלבד';
  const labels=[`א׳ · ${state.name}`,`ב׳ · ${comparison.name}`],winner=result.winner,metricNames={cost:'עלות',diversification:'אומדן פיזור',simplicity:'פשטות'};
  const title=result.status==='mixed'?'יתרונות לכאן ולכאן לפי שיטת MMP.':result.status==='incomplete'?'אין הכרעה מלאה — חסרים נתונים לדירוג':winner===null?'תיקו בציונים לפי שיטת MMP.':`${result.provisional?'יתרון מותנה':'יתרון לפי שיטת MMP.'} ל${winner===0?'תיק שלך':'חלופה'}`;
  const wins=winner===null?[]:Object.keys(result.scoreMetrics).filter(key=>result.scoreMetrics[key].status==='ranked'&&result.scoreMetrics[key].best.includes(winner)).map(key=>metricNames[key]);
  const reason=winner===null?(result.status==='incomplete'?'ציון חלקי או נתון חסר אינם נכללים בציון המסכם.':'לכל תיק יתרונות בציונים אחרים, ולכן אין מוביל בכל התחומים.'):`היתרון נובע מציוני ${wins.join(', ')}. ההכרעה לפי כיוון השינוי בשלושת ציוני MMP.`;
  return `<div class="comparison-verdict ${winner===null?'':'has-winner'}"><h4>${esc(title)}</h4><p>${esc(result.status==='tie'?'שלושת הציונים זהים. ייתכנו הבדלים בעלות המדויקת ובהרכב.':reason)}</p>${result.provisional?'<p class="comparison-provisional">ההשוואה כוללת אומדני עלות שלא אומתו.</p>':''}<div class="comparison-totals">${labels.map((label,i)=>`<div class="${winner===i?'comparison-total-best':''}"><span>${esc(label)}</span><strong>${result.totals[i]===null?'—':number(result.totals[i],2)}<small>${result.totals[i]===null?'':' / 10'}</small></strong><b>${winner===i?'✓ מוביל בציונים':result.status==='tie'?'שוויון':result.status==='mixed'?'השוואה מעורבת':''}</b></div>`).join('')}</div><div class="comparison-metric-scroll"><table class="comparison-metric-table"><thead><tr><th scope="col">ציון</th>${labels.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${Object.entries(result.scoreMetrics).map(([key,metric])=>`<tr><th scope="row">${metricNames[key]}</th>${labels.map((_,i)=>`<td>${advantageCell(metric,i,metric.values[i]===null?'—':`<bdi>${metric.values[i]} / 10</bdi>${metric.coverage?.[i]<99.999999?`<small class="portfolio-rating-status">${number(metric.coverage[i],1)}% ${coverageLabel}</small>`:''}`,{win:'ציון גבוה',other:'ציון נמוך יותר'})}</td>`).join('')}</tr>`).join('')}</tbody></table></div><details class="comparison-method"><summary>כללי השקלול וההכרעה</summary><p>הציון המסכם הוא ממוצע שווה של עלות, אומדן פיזור ופשטות. תיק מוביל כשהוא גבוה בציון אחד לפחות ואינו נמוך באחר. כשהיתרונות מתחלקים בין התיקים, ההשוואה מעורבת. ההשוואה נעשית בדיוק של עשירית נקודה. ציון חלקי או חסר מונע ציון מסכם. התשואה אינה חלק מהדירוג.</p><button type="button" class="text-button" data-scoring-method>איך עובדת שיטת MMP.?</button></details></div>`;
 }
 function openAllocation(id,mode='percent',value=''){
  const f=funds.find(f=>f.id===id),target=libraryTarget==='comparison'?comparison:state;
  if(!f||!target)return;pendingAllocation={id,mode:'percent',target:libraryTarget};
  const summary=analyzePortfolio(target,funds);
  showDialog(`הוספת: ${id} - ${f.name}`,`<form id="portfolioAllocationForm" novalidate><label class="field" for="portfolioAddValue">משקל בתיק<span class="input-wrap"><input id="portfolioAddValue" type="text" inputmode="decimal" dir="ltr" autocomplete="off" value="${esc(value)}" aria-describedby="portfolioAddBalance portfolioAddError"><span class="unit">%</span></span></label><p id="portfolioAddBalance" class="portfolio-add-balance">נותרו להקצאה: ${pct(Math.max(0,100-summary.weight))}</p><p id="portfolioAddAfter" class="portfolio-add-balance" role="status"></p><p id="portfolioAddError" class="portfolio-field-error" role="alert"></p><div class="portfolio-add-actions"><button type="submit" class="primary">הוספה לתיק</button><button type="button" class="text-button" data-fill-add>הקצאת היתרה</button></div></form>`,{allocationFund:f});find('#portfolioAddValue').focus({preventScroll:true});
 }
 function validateAllocation(){
  if(!pendingAllocation)return null;
  const target=pendingAllocation.target==='comparison'?comparison:state,result=allocatePortfolioFund(target,pendingAllocation.id,find('#portfolioAddValue').value,pendingAllocation.mode);
  const messages={'invalid-portfolio':'יש לתקן את ההקצאות הקיימות.','invalid-value':'הזינו הקצאה תקינה, אפס או יותר.','over-allocation':'ההקצאה גבוהה מהיתרה הפנויה.','duplicate':'הקרן כבר נמצאת בתיק.','limit':'אפשר להוסיף עד 100 החזקות.'};
  find('#portfolioAddError').textContent=result.ok?'':messages[result.error];find('#portfolioAddValue').setAttribute('aria-invalid',String(!result.ok));
  if(result.ok){const after=analyzePortfolio(result.state,funds);find('#portfolioAddAfter').innerHTML=`אחרי ההוספה יישארו: ${pct(Math.max(0,100-after.weight))}`;}else find('#portfolioAddAfter').textContent='';
  return result;
 }
 function volatilityButton(scope){return info('volatility','סטיית תקן שנתית').replace('data-portfolio-help="volatility"',`data-portfolio-risk="${esc(scope)}"`);}
 function volatilityReason(r){
  if(r.reason==='allocation')return 'נדרשת הקצאה תקינה של 100%';
  if(r.reason==='missing')return `חסרים נתונים מתאימים ל־${r.missing.join(', ')}`;
  if(r.reason==='currency')return 'חסרה סדרה מתאימה בשקלים';
  if(r.reason==='bad-data')return 'נתוני המקור אינם תקינים';
  return 'אין מספיק חודשי היסטוריה רציפים';
 }
 function volatilityDuration(months){const years=Math.floor(months/12),rest=months%12;return [years?(years===1?'שנה':years===2?'שנתיים':`${years} שנים`):'',rest?(rest===1?'חודש':rest===2?'חודשיים':`${rest} חודשים`):''].filter(Boolean).join(' ו־');}
 function volatilityPeriod(r){return r.valid?`${volatilityDuration(r.months)} · עד <bdi>${r.end.split('-').reverse().join('.')}</bdi> · בשקלים${r.shortHistory?' · תקופה קצרה':''}`:esc(volatilityReason(r));}
 function volatilityKpi(scope,r){return `<div class="portfolio-risk-kpi"><span>סטיית תקן שנתית ${volatilityButton(scope)}</span><strong>${r.valid?riskPct(r.annualized):'—'}</strong><small>${volatilityPeriod(r)}</small></div>`;}
 function volatilityHelp(scope){
  let r;const fundId=scope.startsWith('fundcompare-')?scope.slice(12):scope.startsWith('fund-')?scope.slice(5):null,isFund=Boolean(fundId);
  if(scope.startsWith('fundcompare-')){const group=fundVolatilityGroup(fundSelection,funds);r=group.results[fundSelection.indexOf(fundId)];}
  else if(isFund)r=riskForFund(fundId);
  else if(scope.startsWith('compare-')&&comparison)r=portfolioVolatilityGroup([state,comparison],funds).results[Number(scope.slice(-1))];
  else if(scope.startsWith('example-')){const t=templates.find(t=>t.id===scope.slice(8));if(t)r=portfolioVolatility(percentagePortfolio(portfolioFromTemplate(t)),funds);}
  else r=portfolioVolatility(state,funds);
  if(!r)return;
  const sources=[...new Map((r.sources||[]).map(s=>[s.series,s])).values()];
  showDialog(isFund?`סטיית תקן שנתית · ${fundId}`:'סטיית תקן שנתית',`<p>מדד לתנודתיות ההיסטורית של ${isFund?'הקרן או נכס הייחוס שלה':'התיק'} סביב התשואה הממוצעת. מספר גבוה יותר מצביע על תנודות חדות יותר — בעליות וגם בירידות.</p>${r.valid?`<dl class="portfolio-detail-list"><div><dt>סטיית התקן השנתית</dt><dd><bdi>${riskPct(r.annualized)}</bdi></dd></div><div><dt>תקופת המדידה</dt><dd><bdi>${r.start} – ${r.end}</bdi></dd></div><div><dt>תצפיות חודשיות</dt><dd>${r.months}</dd></div><div><dt>מטבע החישוב</dt><dd>שקלים</dd></div></dl>${r.shortHistory?'<p>החישוב כאן מבוסס על פחות מ־15 שנות היסטוריה. תאריכי התקופה ומספר החודשים מופיעים למעלה.</p>':''}${r.lagMonths?'<p>תאריך הסיום מוקדם מהחודש האחרון במאגר, בגלל חוסר בנתוני סוף חודש. לא הושלמו מחירים משוערים.</p>':''}`:`<p>${esc(volatilityReason(r))}. אין מציגים נתון חסר כ־0%.</p>`}<p>זה אינו שיעור התשואה הצפוי ואינו גבול להפסד אפשרי.</p><details class="portfolio-risk-method"><summary>איך חישבנו?</summary><p>מחשבים את תשואת כל נכס בכל חודש, מחברים לפי משקלי התיק, ואז מחשבים סטיית תקן מדגמית ומכפילים בשורש 12. כך החישוב כולל את הקשרים בין הנכסים. מניחים איזון חודשי למשקלים שהזנת, ללא הפקדות ומשיכות.</p><p>לכל קרן מוצגת סטיית תקן לפי ההיסטוריה הזמינה לה. בחישוב התיק מודדים מחדש את סטיות התקן של הנכסים על אותם חודשים, ומשלבים את משקליהם ואת המתאמים ביניהם. לכן סטיית התקן של התיק אינה ממוצע פשוט של סטיות התקן של הקרנות.</p>${!isFund&&r.valid?`<h3>הנכסים בתקופת המדידה של התיק</h3><dl class="portfolio-detail-list">${r.sources.map(asset=>`<div><dt><bdi>${esc(asset.id)}</bdi> · ${number(asset.weight*100)}%</dt><dd>${riskPct(asset.annualized)}</dd></div>`).join('')}</dl>`:''}<p>משתמשים בעד 15 שנים (180 חודשים רציפים), ולפחות 12 חודשים. התקופה מוגבלת להיסטוריה המשותפת של הנכסים בתיק. בהשוואה ישירה נדרשת אותה תקופה לשני התיקים. שינוי התשואה המשוערת או הגדרתה כ־0% אינו מוציא את הנכס מחישוב התנודתיות.</p><p>הנתונים הומרו לשקלים ממחירים מתואמים כשזמינים, או ממחירי נכס/מדד מייצג. הוצאות מוצר המקור עשויות להשתקף במחירים; מס אישי ועמלות מסחר אינם מחושבים. לא הוחלף מוצר מגודר בסדרה דולרית שאינה מודדת את הגידור.</p><p>זהו צילום נתונים שנבדק ב־18.11.2026, ולא הזנת נתונים חיה.</p>${sources.length?`<ul>${sources.map(s=>`<li><a class="help-source" href="${esc(s.source)}" target="_blank" rel="noopener noreferrer">${esc(s.basis)} ↗</a></li>`).join('')}</ul>`:''}<a class="help-source" href="https://admainnew.morningstar.com/directhelp/Glossary/Risk_and_Rating/Standard_Deviation.htm" target="_blank" rel="noopener noreferrer">הגדרה ושיטת החישוב — Morningstar ↗</a></details>`);
 }
 function scoreCopy(value){return esc(value).replace(/[0-9]+(?:[.,][0-9]+)?(?:[\/:–−-][0-9]+(?:[.,][0-9]+)?)?%?/g,n=>`<bdi dir="ltr">${n}</bdi>`);}
 function scoreStatus(score){
  return score.estimated||score.complete===false?`<small class="portfolio-rating-status">${score.complete===false?`חלקי · ${number(score.coverage||0,1)}% מהתיק`:score.key==='diversification'?'אומדן פיזור':'אומדן'}</small>`:'';
 }
 function scoringMethod(){
  const analyses=[portfolioInsights(state,funds),...(comparison?[portfolioInsights(comparison,funds)]:[])],sources=[...new Map(analyses.flatMap(a=>a.scoringDetails?.sources||[]).map(s=>[s.url,s])).values()];
  const detailsHTML=details=>details.map(part=>`<section class="rating-method-detail"><h4>${esc(part.title)}</h4>${part.rows?`<table><thead><tr>${part.headers.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${part.rows.map(row=>`<tr>${row.map(value=>`<td>${scoreCopy(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>`:`<ul>${part.steps.map(step=>`<li>${scoreCopy(step)}</li>`).join('')}</ul>`}</section>`).join('');
  showDialog('שיטת MMP.',`<div class="rating-method-intro" id="portfolioMethodIntro"><p>הציונים בוחנים עלות, פשטות ופיזור. כל ציון נע בין 0 ל־10.</p><p>התשואה וסטיית התקן מוצגות בנפרד ואינן חלק מהציונים.</p></div><div class="rating-method-sections">${ratingMethod.map(section=>`<section class="rating-method-section"><h3>${esc(section.title)}</h3><div class="rating-method-content"><p>${scoreCopy(section.text)}</p><ul>${section.points.map(point=>`<li>${scoreCopy(point)}</li>`).join('')}</ul><p class="rating-method-example"><strong>דוגמה:</strong> ${scoreCopy(section.example)}</p><details class="rating-method-details"><summary aria-label="${esc(section.title)}: פרטי החישוב">פרטי החישוב</summary><div class="rating-method-detail-grid">${detailsHTML(section.details)}</div></details></div></section>`).join('')}</div><section class="rating-method-comparison"><h3>איך משווים בין תיקים?</h3><ul><li>ציונים מלאים דורשים הקצאה של 100% ונתוני עלות והחזקות.</li><li>לציון המסכם מחשבים ממוצע שווה של שלושת הציונים.</li><li>תיק מוביל אם אינו נמוך באף ציון, וגבוה לפחות באחד.</li><li>אם היתרונות מתחלקים בין התיקים, מציגים זאת ללא מוביל כולל.</li></ul><p>אומדן הפיזור מתאר את חלוקת ההשקעה. סטיית התקן מתארת תנודתיות היסטורית.</p></section><details class="rating-method-sources"><summary>מקורות נתוני ההחזקות</summary><p>לכל מקור מוצגים תאריך הנתונים והקרנות שמשתמשות בו.</p>${sources.length?`<ul>${sources.map(source=>`<li><a class="help-source" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.name)} ↗</a><span class="rating-method-source-meta"><bdi>${source.fundIds.map(esc).join(', ')}</bdi> · <bdi>${esc(source.asOf)}</bdi>${source.estimated?' · קרן מייצגת':''}</span></li>`).join('')}</ul>`:'<p>המקורות יופיעו לאחר בחירת קרנות עם נתוני החזקות.</p>'}<p>נתוני ההחזקות אינם מתעדכנים בזמן אמת.</p></details>`,{scoring:true});
 }
 function scoreHTML(data,compact=false){
  const result=portfolioInsights(data,funds);
  if(!result.available)return '<p class="portfolio-analysis-note">השלימו הקצאה של 100% להצגת הציונים.</p>';
  return `<div class="${compact?'portfolio-mini-scores':'portfolio-score-grid'}">${result.scores.map(score=>compact?`<span>${score.label}<strong>${score.value===null?'—':`<bdi>${score.value}<small>/10</small></bdi>`}</strong>${scoreStatus(score)}</span>`:`<article class="portfolio-score"><h3>${score.label}</h3><strong>${score.value===null?'—':`<bdi>${score.value}<small> / 10</small></bdi>`}</strong>${scoreStatus(score)}<p>${esc(score.summary)}</p><details><summary>מה קבע את הציון?</summary><ul>${score.rules.map(rule=>`<li>${scoreCopy(rule)}</li>`).join('')}</ul></details></article>`).join('')}</div>`;
 }
 function insightsHTML(data){
  if(!data.rows.length)return '';
  const findings=portfolioFindings(data,funds);
  return `<ul class="portfolio-findings">${findings.filter(f=>f.kind!=='complete').map(f=>`<li class="${f.kind==='error'?'target-missed':''}"><span dir="auto">${esc(f.text)}</span></li>`).join('')}</ul>`;
 }
 const chartColors=['#355b43','#b49b60','#607d9e','#a36d80','#78965b','#9279a8','#548f89','#ba895c','#a49b61','#6c8690','#9a7370','#7f8e68'];
 let chartSerial=0;
 function stableChartColor(item){
  if(item.color)return item.color;
  const key=item.id||item.label,index=funds.findIndex(f=>f.id===key);
  if(index>=0)return `hsl(${Math.round((143+index*137.508)%360)} 31% 45%)`;
  let hash=0;for(const letter of key)hash=(hash*31+letter.charCodeAt(0))>>>0;
  return chartColors[hash%chartColors.length];
 }
 function pieLegendHTML(item,i){return `<li data-pie-key="${esc(item.key||item.id||item.label)}"><button type="button" data-pie-index="${i}" data-pie-share="${item.share}" data-pie-label="${esc(item.id||item.label)}" aria-pressed="false" aria-label="${esc(item.id||item.label)}, ${number(item.share)} אחוז"><span class="portfolio-pie-key"><i style="background:${stableChartColor(item)}"></i><span>${item.id?`<bdi>${esc(item.id)}</bdi> `:''}<bdi dir="auto">${esc(item.label)}</bdi></span></span><bdi class="portfolio-pie-share">${number(item.share)}%</bdi></button></li>`;}
 function chartHTML(items,title,{total=100,totalLabel='מהתיק'}={}){
  if(!items.length)return '';
  let offset=0;const chartId=++chartSerial;
  return `<section class="portfolio-pie-panel" data-pie-panel data-pie-total="${total}" data-pie-total-label="${esc(totalLabel)}"><h3>${title}</h3><div class="portfolio-pie-content"><div class="portfolio-pie-visual"><svg class="portfolio-donut" viewBox="0 0 120 120" role="img" aria-label="${title}"><circle cx="60" cy="60" r="43" fill="none" stroke="#e8ecdf" stroke-width="16"/>${items.map((item,i)=>{const previous=offset,share=item.visualShare??item.share;offset+=share;const gap=items.length===1?0:Math.min(.65,share*.16);return `<circle class="portfolio-pie-segment" data-pie-key="${esc(item.key||item.id||item.label)}" data-pie-index="${i}" data-pie-share="${item.share}" data-pie-label="${esc(item.id||item.label)}" cx="60" cy="60" r="43" pathLength="100" fill="none" stroke="${stableChartColor(item)}" stroke-width="16" stroke-dasharray="${Math.max(0,share-gap)} ${100-Math.max(0,share-gap)}" stroke-dashoffset="${-(previous+gap/2)}" transform="rotate(-90 60 60)"><title>${esc(item.id||item.label)}: ${number(item.share)}%</title></circle>`;}).join('')}<text class="portfolio-pie-center-value" x="60" y="58" text-anchor="middle" aria-hidden="true">${number(total)}%</text><text class="portfolio-pie-center-label" x="60" y="75" text-anchor="middle" aria-hidden="true">${esc(totalLabel)}</text></svg></div><ul class="portfolio-pie-legend" aria-label="${title}">${items.map((item,i)=>pieLegendHTML(item,i)).join('')}</ul></div><p class="portfolio-pie-readout" id="pie-readout-${chartId}" aria-live="polite"></p></section>`;
 }
 function activatePie(panel,index){
  const segment=panel.querySelector(`.portfolio-pie-segment[data-pie-index="${index}"]`),active=!!segment;
  panel.classList.toggle('has-pie-selection',active);panel.dataset.pieActive=active?index:'';
  panel.querySelectorAll('[data-pie-index]').forEach(piece=>{const selected=active&&piece.dataset.pieIndex===String(index);piece.classList.toggle('is-active',selected);if(piece.tagName==='BUTTON')piece.setAttribute('aria-pressed',String(selected));});
  panel.querySelector('.portfolio-pie-center-value').textContent=active?number(Number(segment.dataset.pieShare),1)+'%':number(Number(panel.dataset.pieTotal??100))+'%';
  const label=active?segment.dataset.pieLabel:(panel.dataset.pieTotalLabel||'מהתיק');panel.querySelector('.portfolio-pie-center-label').textContent=label.length>14?label.slice(0,13)+'…':label;
  panel.querySelector('.portfolio-pie-readout').textContent=active?`${segment.dataset.pieLabel} · ${number(Number(segment.dataset.pieShare),2)}% מהתיק`:'';
 }
 root.addEventListener('pointerover',event=>{if(event.pointerType==='touch')return;const piece=event.target.closest('[data-pie-index]');if(piece)activatePie(piece.closest('[data-pie-panel]'),piece.dataset.pieIndex);});
 root.addEventListener('pointerout',event=>{const panel=event.target.closest('[data-pie-panel]');if(panel&&!panel.contains(event.relatedTarget))activatePie(panel,panel.dataset.piePinned==='true'?panel.dataset.piePinnedIndex:null);});
 root.addEventListener('focusin',event=>{const piece=event.target.closest('button[data-pie-index]');if(piece)activatePie(piece.closest('[data-pie-panel]'),piece.dataset.pieIndex);});
 root.addEventListener('focusout',event=>{const panel=event.target.closest('[data-pie-panel]');if(panel&&!panel.contains(event.relatedTarget))activatePie(panel,panel.dataset.piePinned==='true'?panel.dataset.piePinnedIndex:null);});
 function syncBuilderPie(panel,items,allocation){
  const svg=panel.querySelector('svg'),legend=panel.querySelector('.portfolio-pie-legend');
  const activeKey=panel.querySelector('.portfolio-pie-segment.is-active')?.dataset.pieKey;
  const circles=new Map([...svg.querySelectorAll('.portfolio-pie-segment')].map(e=>[e.dataset.pieKey,e]));
  const entries=new Map([...legend.children].map(e=>[e.dataset.pieKey,e]));
  let offset=0;
  items.forEach((item,i)=>{
   const key=item.key,share=item.visualShare??item.share,gap=items.length===1?0:Math.min(.65,share*.16),length=Math.max(0,share-gap);
   let circle=circles.get(key),entry=entries.get(key);
   if(!circle){circle=document.createElementNS('http://www.w3.org/2000/svg','circle');for(const [name,value] of Object.entries({class:'portfolio-pie-segment',cx:60,cy:60,r:43,pathLength:100,fill:'none','stroke-width':16,transform:'rotate(-90 60 60)'}))circle.setAttribute(name,value);circle.append(document.createElementNS('http://www.w3.org/2000/svg','title'));}
   circle.dataset.pieKey=key;circle.dataset.pieIndex=i;circle.dataset.pieShare=item.share;circle.dataset.pieLabel=item.id||item.label;
   circle.setAttribute('stroke',stableChartColor(item));circle.setAttribute('stroke-dasharray',`${length} ${100-length}`);circle.setAttribute('stroke-dashoffset',-(offset+gap/2));
   circle.querySelector('title').textContent=`${item.id||item.label}: ${number(item.share)}%`;offset+=share;
   if(svg.querySelectorAll('.portfolio-pie-segment')[i]!==circle)svg.insertBefore(circle,svg.querySelectorAll('.portfolio-pie-segment')[i]||svg.querySelector('text'));
   if(!entry){const template=document.createElement('template');template.innerHTML=pieLegendHTML(item,i);entry=template.content.firstElementChild;}
   const button=entry.querySelector('button');button.dataset.pieIndex=i;button.dataset.pieShare=item.share;button.dataset.pieLabel=item.id||item.label;
   button.setAttribute('aria-label',`${item.id||item.label}, ${number(item.share)} אחוז`);entry.querySelector('.portfolio-pie-share').textContent=number(item.share)+'%';
   if(legend.children[i]!==entry)legend.insertBefore(entry,legend.children[i]||null);
   circles.delete(key);entries.delete(key);
  });
  circles.forEach(e=>e.remove());entries.forEach(e=>e.remove());
  panel.dataset.pieTotal=allocation;panel.dataset.pieTotalLabel=Math.abs(allocation-100)<1e-7?'מהתיק':'הוקצו';
  const index=items.findIndex(item=>item.key===activeKey);
  if(panel.dataset.piePinned==='true'){panel.dataset.piePinnedIndex=index;if(index<0)panel.dataset.piePinned='false';}
  activatePie(panel,index>=0?index:null);
 }
 function renderBuilderPies(){
  const aside=find('#portfolioBuilderCharts');if(tab!=='builder'||!aside)return;
  const signature=JSON.stringify([state.mode,state.budget,state.rows.map(r=>[r.id,r.value])]);
  if(signature===lastPieSignature)return;lastPieSignature=signature;
  const allocation=portfolioPieAllocation(state,funds),status=aside.querySelector('.portfolio-pie-status'),host=aside.querySelector('.portfolio-pies');
  aside.classList.toggle('has-invalid-weights',!allocation.valid);
  status.textContent=!allocation.valid?'יש להשלים משקל תקין; מוצגת החלוקה האחרונה':allocation.over?'חריגה מ־100% · הגרפים מציגים חלוקה יחסית להקצאה':'';
  if(!allocation.valid)return;
  const assets=allocation.assets.map(item=>item.category?{...item,label:categories[item.category]?.name||'מידע חסר',color:categories[item.category]?.color}:item);
  const data=[allocation.funds,assets],titles=['חלוקה לפי קרנות','חלוקה לפי סוג נכס'];
  if(host.children.length!==2)host.innerHTML=data.map((items,i)=>chartHTML(items,titles[i],{total:allocation.allocation,totalLabel:Math.abs(allocation.allocation-100)<1e-7?'מהתיק':'הוקצו'})).join('');
  else [...host.children].forEach((panel,i)=>syncBuilderPie(panel,data[i],allocation.allocation));
 }
 function chartsHTML(data,kind=null,title=null){
  const a=analyzePortfolio(data,funds),active=a.rows.filter(r=>r.weight>0).sort((x,y)=>y.weight-x.weight);
  if(a.invalid||a.over||!active.length)return '';
  const remainder=a.complete?[]:[{label:'טרם הוקצה',share:Math.max(0,100-a.weight),color:'#dce2d5'}];
  const fundItems=[...active.map(r=>({id:r.id,label:r.fund?.name||r.id,share:r.weight})),...remainder],assetItems=[...a.groups.map(g=>({label:categories[g.key]?.name||'מידע חסר',share:g.share*a.weight/100,color:categories[g.key]?.color})),...remainder];
  if(kind)return chartHTML(kind==='funds'?fundItems:assetItems,title||(kind==='funds'?'חלוקה לפי קרנות':'חלוקה לפי סוג נכס'));
  return `<div class="portfolio-pies">${chartHTML(fundItems,'חלוקה לפי קרנות')}${chartHTML(assetItems,'חלוקה לפי סוג נכס')}</div>`;
 }
 function returnSource(id){
  const f=funds.find(f=>f.id===id),h=f?.history;
  if(!h){showDialog('מקור התשואה','<p>אין נתון היסטורי מאומת. אפשר להזין הנחה ידנית; 0% מוחרג מהממוצע.</p>');return;}
  showDialog(`מקור התשואה · ${id}`,`<p>${esc(h.basis)}</p>${Number.isFinite(h.rate)?`<dl class="portfolio-detail-list"><div><dt>CAGR היסטורי</dt><dd>${pct(h.rate)}</dd></div><div><dt>תקופה</dt><dd><bdi>${esc(h.start)} – ${esc(h.end)}</bdi></dd></div><div><dt>שנים זמינות</dt><dd>${number(h.years,2)}</dd></div><div><dt>מטבע החישוב</dt><dd>${esc(h.currency)}</dd></div><div><dt>בסיס נתונים</dt><dd>${h.method==='adjusted-close'?'שער מתואם לחלוקות ולפיצולים':'מחיר / מדד'}</dd></div></dl>`:'<p>אין סדרת נתונים מאומתת לחישוב תשואה.</p>'}<p>${esc(h.note||'מכשיר הייחוס עשוי להיות שונה מהקרן; הוצאותיו הפנימיות כבר משתקפות במחיר. מס אישי אינו כלול.')}</p><p>תשואת מכשיר מייצג עשויה לכלול כבר את הוצאותיו הפנימיות; זו אינה תשואה ברוטו של כל קרן בספרייה.</p><p>תשואות עבר אינן תחזית. הממוצע המשוקלל אינו בדיקה היסטורית של תיק מאוזן.</p><a class="help-source" href="${esc(h.source)}" target="_blank" rel="noopener noreferrer">מקור הנתונים ↗</a>`);
 }
 function historySourceLabel(row){const f=funds.find(f=>f.id===row.id),h=f?.history;return (Object.hasOwn(row,'annualReturn')?'עריכה ידנית · ':'')+(Number.isFinite(h?.rate)?`${h.years>=14.95?'15 שנה':number(h.years,1)+' שנים'} · ${h.currency}`:'אין נתון מאומת');}
 function showReturnValidity(input,row){
  const invalid=hasInvalidReturnOverride(row);
  input.setAttribute('aria-invalid',String(invalid));
  input.closest('.portfolio-return-field').querySelector('[data-return-error]').hidden=!invalid;
 }
 function refreshReturnSources(data,alternative=false){
  const scope=tab==='compare'?find(`[data-compare-side="${alternative?'alternative':'current'}"]`):root;if(!scope)return;
  data.rows.forEach(row=>{[...scope.querySelectorAll('.portfolio-return-control [data-return-source]')].filter(button=>button.dataset.returnSource===row.id).forEach(button=>button.title=historySourceLabel(row));[...scope.querySelectorAll('[data-reset-row-return],[data-reset-compare-return]')].filter(button=>(button.dataset.resetRowReturn||button.dataset.resetCompareReturn)===row.id).forEach(button=>button.hidden=!Object.hasOwn(row,'annualReturn')||!Number.isFinite(funds.find(f=>f.id===row.id)?.history?.rate));});
 }

 function returnInput(row,comparisonRow=false){
  const sideLabel=tab==='compare'?(comparisonRow?' בחלופה':' בתיק שלי'):'',side=comparisonRow?'alternative':'current';
  const f=funds.find(f=>f.id===row.id),h=f?.history,rate=holdingAnnualReturn(row,f),value=Object.hasOwn(row,'annualReturn')?row.annualReturn:(Number.isFinite(rate)?rate:''),max=Math.max(200,Math.ceil((Number(rate)||0)/10)*10),risk=riskForFund(row.id);
  const returnId=`portfolio-return-${side}-${row.id}`,riskLabel=`portfolio-volatility-${side}-${row.id}`;
  const sourceButton=info('returns',`מקור התשואה ${row.id}${sideLabel}`).replace('data-portfolio-help="returns"',`data-return-source="${esc(row.id)}"`).replace('aria-label="הסבר על ','aria-label="');
  return `<div class="portfolio-return-control"><div class="field portfolio-return-field"><div class="portfolio-value-heading"><label for="${esc(returnId)}">תשואה משוערת בשנה</label>${sourceButton}</div><span class="input-wrap"><input id="${esc(returnId)}" type="text" inputmode="decimal" dir="ltr" ${comparisonRow?'data-compare-return':'data-row-return'}="${esc(row.id)}" value="${esc(value??'')}" aria-invalid="${hasInvalidReturnOverride(row)}" aria-describedby="${esc(returnId)}-error" aria-label="תשואה שנתית משוערת ${esc(row.id)}${sideLabel}"><span class="unit">%</span></span><input type="range" class="value-slider portfolio-return-slider" ${comparisonRow?'data-compare-return-slider':'data-return-slider'}="${esc(row.id)}" min="-100" max="${max}" step=".5" value="${Number(rate)||0}" aria-label="גרירת תשואה שנתית ${esc(row.id)}${sideLabel}"><small id="${esc(returnId)}-error" data-return-error ${hasInvalidReturnOverride(row)?'':'hidden'}>יש להזין תשואה בין ‎-100% ל־1,000% או לאפס את הערך.</small></div><div class="portfolio-return-actions"><button type="button" class="portfolio-return-reset" ${comparisonRow?'data-reset-compare-return':'data-reset-row-return'}="${esc(row.id)}" aria-label="איפוס תשואה לברירת המחדל ${esc(row.id)}${sideLabel}" ${Object.hasOwn(row,'annualReturn')&&Number.isFinite(h?.rate)?'':'hidden'}>↺ איפוס</button></div></div><div class="field portfolio-volatility-field"><div class="portfolio-value-heading"><span id="${esc(riskLabel)}">סטיית תקן שנתית</span>${volatilityButton('fund-'+row.id)}</div><span class="input-wrap"><output class="portfolio-volatility-output" data-fund-risk-value="${esc(row.id)}" aria-labelledby="${esc(riskLabel)}" dir="ltr">${risk.valid?number(risk.annualized,2):'—'}</output><span class="unit">${risk.valid?'%':''}</span></span></div>`;
 }
 function renderExamples(){
  const risks=templates.map(t=>portfolioVolatility(percentagePortfolio(portfolioFromTemplate(t)),funds));
  find('#portfolioView').innerHTML=`<div class="portfolio-library-head"><h2>תיקים לדוגמה</h2></div><div class="portfolio-template-grid">${templates.map((t,index)=>{const data=percentagePortfolio(portfolioFromTemplate(t)),a=analyzePortfolio(data,funds),projection=projectPortfolio(data,funds),risk=risks[index];return `<article class="portfolio-template"><h3>${esc(t.name)}</h3><p>${esc(t.description)}</p>${chartHTML(a.rows.map(r=>({id:r.id,label:r.fund?.name||r.id,share:r.weight})),'חלוקת התיק')}<dl class="portfolio-example-metrics"><div><dt>עלות שנתית</dt><dd>${a.weightedFee===null?'לא ידועה במלואה':pct(a.weightedFee)}</dd></div><div><dt>תשואה משוערת ${info('returns','הנחות התשואה')}</dt><dd>${returnPct(projection.gross)}</dd><small class="portfolio-return-coverage">על ${number(projection.includedWeight)}% מהתיק</small></div><div class="portfolio-example-risk"><dt>סטיית תקן שנתית ${volatilityButton('example-'+t.id)}</dt><dd>${risk.valid?riskPct(risk.annualized):'—'}</dd><small>${volatilityPeriod(risk)}</small></div></dl>${scoreHTML(data,true)}<div class="portfolio-template-actions"><button type="button" class="primary" data-load-template="${t.id}">טעינה לתיק שלי</button><button type="button" class="text-button" data-template-compare="${t.id}">השוואה לתיק שלי</button></div></article>`;}).join('')}</div>`;
 }
 function useComparison(data){comparison=percentagePortfolio(data);persistComparison();setTab('compare',{focus:true});}
 function comparisonEditor(data,alternative=false){
  if(!data)return '<p>בחרו תיק שמור, תבנית או שכפול של התיק שלי.</p>';
  const rows=data.rows.map(row=>{const fund=funds.find(f=>f.id===row.id);return `<article class="portfolio-holding" data-comparison-holding="${esc(row.id)}"><div class="portfolio-holding-title"><button type="button" class="portfolio-holding-link" data-fund-details="${esc(row.id)}"><bdi class="portfolio-holding-symbol">${esc(row.id)}</bdi><span class="portfolio-holding-separator" aria-hidden="true">–</span><span class="portfolio-holding-name" dir="auto">${esc(fund?.name||'מידע חסר')}</span></button><button type="button" class="portfolio-remove" ${alternative?'data-compare-remove':'data-current-compare-remove'}="${esc(row.id)}" aria-label="הסרת ${esc(row.id)} מ${alternative?'החלופה':'התיק שלי'}">✕</button></div>${holdingFacts(row.id)}<div class="portfolio-holding-values"><label class="field portfolio-weight-field"><span class="portfolio-value-heading">משקל בתיק</span><span class="input-wrap"><input type="text" inputmode="decimal" dir="ltr" ${alternative?'data-compare-row':'data-row-value'}="${esc(row.id)}" value="${esc(row.value)}" aria-label="משקל ${esc(row.id)} ב${alternative?'חלופה':'תיק שלי'}"><span class="unit">%</span></span><input type="range" class="value-slider" ${alternative?'data-compare-weight-slider':'data-row-slider'}="${esc(row.id)}" min="0" max="100" step=".5" value="${Number(row.value)||0}" aria-label="גרירת משקל ${esc(row.id)} ב${alternative?'חלופה':'תיק שלי'}"></label>${returnInput(row,alternative)}</div></article>`;}).join('');
  return `<label class="field portfolio-comparison-name">${alternative?'שם החלופה':'שם התיק'}<input type="text" ${alternative?'data-compare-name':'id="portfolioName"'} value="${esc(data.name)}" maxlength="60"></label><div class="portfolio-comparison-holdings">${rows||'<p>הוסיפו קרנות לתיק.</p>'}</div>${data.rows.some(r=>funds.find(f=>f.id===r.id)?.fee===null)?`<label class="portfolio-estimate-toggle"><input type="checkbox" ${alternative?'data-compare-estimates':'data-include-reported'} ${data.includeReported?'checked':''}>שימוש בעלויות לא מאומתות כאומדן</label>`:''}<div class="portfolio-compare-actions"><button type="button" class="text-button" ${alternative?'data-compare-add':'data-current-compare-add'}>＋ הוספת קרן</button><button type="button" class="text-button" ${alternative?'data-compare-equal':'data-current-compare-equal'}>חלוקה שווה</button><button type="button" class="text-button" ${alternative?'data-save-comparison':'data-save-portfolio'}>${alternative?'שמירת החלופה':'שמירת התיק'}</button></div>`;
 }
 function renderComparison(){
  const saved=getSaved().filter(s=>s.tool==='portfolio');
  find('#portfolioView').innerHTML=`<div class="portfolio-library-head"><h2>השוואת תיקים</h2><button type="button" class="text-button" data-clone-comparison ${!state.rows.length?'disabled':''}>שכפול התיק שלי</button></div><nav class="comparison-section-nav" aria-label="סקשנים בהשוואת תיקים">${[['edit','התיקים להשוואה'],['financial','עלות ותשואה'],['allocation','חלוקת ההשקעות'],['scores','ציונים והכרעה'],['holdings','שינויים בהחזקות']].map(([key,label])=>`<button type="button" class="text-button" data-comparison-jump="comparison-${key}" aria-controls="comparison-${key}" ${key!=='edit'&&!comparison?'disabled':''}>${label}</button>`).join('')}</nav><section class="comparison-section" id="comparison-edit" aria-labelledby="comparison-edit-title"><div class="comparison-section-heading"><h3 id="comparison-edit-title" tabindex="-1">התיקים להשוואה</h3><p>תיק א׳ הוא התיק שלך; תיק ב׳ הוא החלופה.</p></div><details class="portfolio-compare-picker"><summary>טעינה מתיק שמור או מתבנית</summary><div>${saved.map(s=>`<button type="button" data-compare-saved="${s.id}">תיק שמור · ${esc(s.name||'תיק השקעות')}</button>`).join('')}${templates.map(t=>`<button type="button" data-template-compare="${t.id}">${esc(t.name)}</button>`).join('')}</div></details><div class="portfolio-compare-controls"><section data-compare-side="current" aria-label="התיק שלי"><h4>א׳ · התיק שלי</h4>${comparisonEditor(state)}</section><section data-compare-side="alternative" aria-label="החלופה"><h4>ב׳ · החלופה</h4>${comparisonEditor(comparison,true)}</section></div></section><div id="portfolioComparisonResults"></div>`;
  updateRows();renderComparisonResults();
 }
 function comparisonSection(key,title,purpose,body){return `<section class="comparison-section" id="comparison-${key}" aria-labelledby="comparison-${key}-title"><div class="comparison-section-heading"><h3 id="comparison-${key}-title" tabindex="-1">${title}</h3><p>${purpose}</p></div>${body}</section>`;}
 function renderComparisonResults(){
  if(!comparison||!find('#portfolioComparisonResults'))return;
  const advantages=comparePortfolioAdvantages(state,comparison,funds),result=comparePortfolios(state,comparison,funds),a=result.left.analysis,b=result.right.analysis,pa=projectPortfolio(state,funds),pb=projectPortfolio(comparison,funds),plans=[[state,a,pa,'א׳'],[comparison,b,pb,'ב׳']];
  all('[data-compare-row]').forEach(input=>{const row=b.rows.find(r=>r.id===input.dataset.compareRow);input.setAttribute('aria-invalid',String(!row?.valid));});
  all('[data-compare-return]').forEach(input=>{const n=parseAnnualReturn(input.value);input.setAttribute('aria-invalid',String(!Number.isFinite(n)));const slider=all('[data-compare-return-slider]').find(e=>e.dataset.compareReturnSlider===input.dataset.compareReturn);if(slider){slider.max=Math.max(200,Math.ceil((n||0)/10)*10);slider.value=Number.isFinite(n)?n:0;slider.style.setProperty('--fill',`${(Number(slider.value)+100)/(Number(slider.max)+100)*100}%`);}});
  all('[data-compare-weight-slider]').forEach(input=>{const row=b.rows.find(r=>r.id===input.dataset.compareWeightSlider);input.value=Number(row?.value)||0;input.style.setProperty('--fill',`${Number(input.value)}%`);});
  refreshReturnSources(state);refreshReturnSources(comparison,true);
  const signed=n=>(n>0?'+':'')+number(n,4),sameReturnCoverage=advantages.metrics.returns.status!=='incomparable';
  const riskPair=portfolioVolatilityGroup([state,comparison],funds),riskMetric=riskPair.comparable?rankComparisonMetric(riskPair.results.map(r=>Number(r.annualized.toFixed(2))),{lower:true}):{status:'incomparable',values:riskPair.results.map(r=>r.annualized),best:[]};
  const financialCards=`<div class="portfolio-comparison-panels">${plans.map(([data,analysis,projection,label],i)=>`<article class="comparison-financial-plan"><h4>${label} · ${esc(data.name)}</h4><dl><div><dt>עלות שנתית</dt><dd>${advantageCell(advantages.metrics.cost,i,pct(analysis.weightedFee),{win:'עלות נמוכה',other:'עלות גבוהה יותר'})}</dd></div><div><dt>תשואה שנתית משוערת ${info('returns','הנחות התשואה')}</dt><dd>${advantageCell(advantages.metrics.returns,i,returnPct(projection.gross),{win:'גבוהה בהנחות שהוזנו',other:'נמוכה בהנחות שהוזנו',historical:true})}</dd><small>על ${number(projection.includedWeight)}% מהתיק</small></div><div class="comparison-volatility-metric"><dt>סטיית תקן שנתית ${volatilityButton('compare-'+i)}</dt><dd>${advantageCell(riskMetric,i,riskPair.results[i].valid?riskPct(riskPair.results[i].annualized):'—',{win:'פחות תנודתי',other:'יותר תנודתי',historical:true})}</dd><small>${volatilityPeriod(riskPair.results[i])}</small></div></dl></article>`).join('')}</div>`;
  const financialDeltas=`<div class="portfolio-comparison-deltas"><span>פער עלות שנתית (ב׳ פחות א׳)<strong>${!result.available||result.feeDelta===null?'—':`<bdi>${signed(result.feeDelta)}</bdi> נק׳ אחוז`}</strong></span><span>פער תשואה משוערת<strong>${!sameReturnCoverage?'לא בני השוואה':pa.gross===null||pb.gross===null?'—':`<bdi>${signed(pb.gross-pa.gross)}</bdi> נק׳ אחוז`}</strong></span></div>`;
  const partial=!result.available?`<p class="portfolio-analysis-note">נדרשת הקצאה תקינה של 100% בכל צד להשוואה מלאה. א׳: ${pct(a.weight)} · ב׳: ${pct(b.weight)}</p>`:'';
  const referenceNote=[...a.rows,...b.rows].some(r=>r.amount>0&&r.fund?.feeStatus==='reference')?`<p class="portfolio-fee-note">${referenceCostNote}</p>`:'';
  const allocationPairs=[['funds','חלוקה לפי קרנות'],['assets','חלוקה לפי סוג נכס']].map(([kind,title])=>`<div class="comparison-chart-pair"><h4>${title}</h4><div class="portfolio-comparison-panels">${plans.map(([data,,,label])=>`<div>${chartsHTML(data,kind,`${label} · ${data.name}`)||'<p class="portfolio-analysis-note">אין חלוקה תקינה להצגה.</p>'}</div>`).join('')}</div></div>`).join('');
  const scoreReasons=`<details class="comparison-score-explanations"><summary>מה השפיע על הציונים?</summary><div class="portfolio-comparison-panels">${plans.map(([data,,,label])=>{const insights=portfolioInsights(data,funds);return `<article><h4>${label} · ${esc(data.name)}</h4>${insights.available?insights.scores.map(score=>`<details><summary>${score.label} · ${score.value===null?'—':score.value} / 10</summary>${scoreStatus(score)}<p>${esc(score.summary)}</p><ul>${score.rules.map(rule=>`<li>${scoreCopy(rule)}</li>`).join('')}</ul></details>`).join(''):`<p>${esc(insights.reason)}</p>`}</article>`;}).join('')}</div></details>`;
  const holdings=result.available?`<div class="table-scroll"><table><caption class="sr-only">הבדלי הקצאה בין התיקים</caption><thead><tr><th>נייר</th><th>שם רשמי</th><th>א׳</th><th>ב׳</th><th>שינוי בנק׳ אחוז</th></tr></thead><tbody>${result.rows.map(r=>`<tr><td><bdi>${esc(r.id)}</bdi></td><td><bdi dir="auto">${esc(r.fund?.name||'מידע חסר')}</bdi></td><td>${pct(r.leftWeight)}</td><td>${pct(r.rightWeight)}</td><td><bdi>${signed(r.delta)}</bdi></td></tr>`).join('')}</tbody></table></div>`:'<p class="portfolio-analysis-note">השלימו הקצאה תקינה בשני התיקים להצגת ההבדלים.</p>';
  find('#portfolioComparisonResults').innerHTML=comparisonSection('financial','עלות ותשואה','משווים עלות, תשואה משוערת ותנודתיות היסטורית.',partial+financialCards+financialDeltas+referenceNote)+comparisonSection('allocation','חלוקת ההשקעות','משווים את המשקלים בין הקרנות ובין סוגי הנכסים.',allocationPairs)+comparisonSection('scores','ציונים והכרעה','מי מוביל בכל ציון ומה עומד מאחוריו.',`<div id="portfolioComparisonVerdict">${portfolioVerdictHTML(advantages)}</div>${scoreReasons}`)+comparisonSection('holdings','שינויים בהחזקות','אילו קרנות נוספו, הוסרו או קיבלו משקל אחר.',holdings);
 }
 function holdingFacts(id){
  const fund=funds.find(f=>f.id===id);if(!fund)return '';
  const cost=annualFundCost(fund),facts=[['עלות שנתית',cost===null?'עלות לא ידועה':pct(cost)],['מדינה',esc(domicileLabel(fund.domicile))],['דיבידנדים',esc(fund.distribution)],['שיטת עקיבה',esc(fund.replication?.replace(' · Swap',''))]].filter(([,value])=>value);
  return `<p class="portfolio-holding-facts" aria-label="מאפייני הקרן">${facts.map(([label,value])=>`<span><span class="sr-only">${label}: </span>${value}</span>`).join('')}</p>`;
 }
 function renderBuilder(){
  find('#portfolioView').innerHTML=`<div class="portfolio-editor-head"><label class="field portfolio-name-field">שם התיק<input id="portfolioName" type="text" maxlength="60" value="${esc(state.name)}" autocomplete="off"></label></div><div class="portfolio-holdings-heading"><h2>הקרנות בתיק</h2><div class="portfolio-holding-tools" role="group" aria-label="פעולות בתיק"><button type="button" class="text-button" data-open-library>＋ הוספת קרן</button><button type="button" class="text-button" data-reset-returns aria-label="שחזור תשואות היסטוריות"><span class="portfolio-action-full">שחזור תשואות היסטוריות</span><span class="portfolio-action-short" aria-hidden="true">שחזור תשואות</span></button>${state.rows.length>1?'<button type="button" class="text-button" data-equalize>חלוקה שווה</button>':''}</div></div><div class="portfolio-builder-workspace"><div class="portfolio-holdings">${state.rows.length?state.rows.map((row,i)=>`<article class="portfolio-holding" data-holding="${esc(row.id)}"><div class="portfolio-holding-title"><button type="button" class="portfolio-holding-link" data-fund-details="${esc(row.id)}"><bdi class="portfolio-holding-symbol">${esc(row.id)}</bdi><span class="portfolio-holding-separator" aria-hidden="true">–</span><span class="portfolio-holding-name" dir="auto">${esc(funds.find(f=>f.id===row.id)?.name||'מידע חסר')}</span></button><button type="button" class="portfolio-remove" data-remove-fund="${esc(row.id)}" aria-label="הסרת ${esc(row.id)}">✕</button></div>${holdingFacts(row.id)}<div class="portfolio-holding-values"><label class="field portfolio-weight-field"><span class="portfolio-value-heading">משקל בתיק</span><span class="input-wrap"><input id="portfolio-row-${i}" type="text" inputmode="decimal" dir="ltr" data-row-value="${esc(row.id)}" value="${esc(row.value)}" aria-label="משקל ${esc(row.id)} בתיק"><span class="unit">%</span></span><input type="range" class="value-slider portfolio-allocation-slider" data-row-slider="${esc(row.id)}" min="0" max="100" step=".5" value="${Number(row.value)||0}" aria-label="גרירת הקצאת ${esc(row.id)}"></label>${returnInput(row)}<button type="button" class="portfolio-fill" data-fill-fund="${esc(row.id)}" aria-label="השלמת יתרה ל־${esc(row.id)}">השלמה</button></div><p class="portfolio-row-error" data-row-error="${esc(row.id)}" hidden>הזינו אחוז בין 0 ל־100.</p></article>`).join(''):'<div class="portfolio-empty"><h3>בחרו את הקרנות שירכיבו את התיק</h3><button type="button" class="primary" data-open-library>לבחירת קרנות</button></div>'}</div><aside id="portfolioBuilderCharts" class="portfolio-builder-charts" aria-label="חלוקת התיק בזמן אמת"><div class="portfolio-pies"></div><p id="portfolioPieStatus" class="portfolio-pie-status" role="status"></p></aside></div>${previousState?'<button type="button" class="text-button" data-undo-template>ביטול החלפת התיק</button>':''}`;
  lastPieSignature=null;renderBuilderPies();updateRows();
 }
 function updateRows(){
  if(tab!=='builder'&&tab!=='compare')return;
  const summary=analyzePortfolio(state,funds);refreshReturnSources(state);
  summary.rows.forEach(row=>{
   const input=all('[data-row-value]').find(x=>x.dataset.rowValue===row.id),slider=all('[data-row-slider]').find(x=>x.dataset.rowSlider===row.id),error=all('[data-row-error]').find(x=>x.dataset.rowError===row.id),fill=all('[data-fill-fund]').find(x=>x.dataset.fillFund===row.id),rate=all('[data-row-return]').find(x=>x.dataset.rowReturn===row.id);
   input?.setAttribute('aria-invalid',String(!row.valid));if(error)error.hidden=row.valid;
   rate?.setAttribute('aria-invalid',String(!Number.isFinite(parseAnnualReturn(rate.value))));
   const returnSlider=all('[data-return-slider]').find(e=>e.dataset.returnSlider===row.id);if(returnSlider&&rate){const n=parseAnnualReturn(rate.value);returnSlider.max=Math.max(200,Math.ceil((n||0)/10)*10);returnSlider.value=Number.isFinite(n)?n:0;returnSlider.style.setProperty('--fill',`${(Number(returnSlider.value)+100)/(Number(returnSlider.max)+100)*100}%`);}
   if(slider){slider.value=Number(row.value)||0;slider.style.setProperty('--fill',`${Math.min(100,Math.max(0,Number(row.value)||0))}%`);slider.setAttribute('aria-valuetext',`${number(Number(row.value)||0)} אחוזים`);}
   if(fill)fill.disabled=summary.invalid||summary.remaining<=.000001;
  });
 }
 function renderMobileBar(s){
  const alternative=tab==='library'&&libraryTarget==='comparison'&&comparison;
  if(alternative)s=analyzePortfolio(comparison,funds);
  const invalid=!s.validBudget||s.invalid,statusClass=invalid||s.over?'target-missed':s.complete?'target-met':'',choosing=tab==='library'&&fundSelection.length>=2;
  const navigation=`<button type="button" class="${choosing?'text-button':'primary'}" ${tab==='library'&&libraryOrigin==='compare'?'data-back-comparison':'data-edit-current'}>${tab==='library'&&libraryOrigin==='compare'?'להשוואה':'לתיק שלי'}</button>`;
  find('#portfolioMobileBar').innerHTML=`<span>${alternative?comparison.rows.length:state.rows.length} ${alternative?'בחלופה':'קרנות'} <strong class="${statusClass}">${invalid?'שגיאה':pct(s.weight)}</strong></span>${choosing?`<button type="button" class="primary" data-open-fund-comparison>השוואה (${fundSelection.length})</button>`:''}${navigation}${!choosing&&!alternative?'<button type="button" class="text-button" data-show-summary>סיכום</button>':''}`;
 }
 function renderSummary(){
  const a=analyzePortfolio(state,funds),projection=projectPortfolio(state,funds),risk=portfolioVolatility(state,funds),invalid=a.invalid||!a.validBudget;
  renderMobileBar(a);renderBuilderPies();
  find('#portfolioSummary').innerHTML=`<div class="portfolio-summary-heading"><h2>סיכום התיק</h2>${info('allocation','חלוקת התיק')}</div><div class="portfolio-summary-kpis"><div><span>הקצאה</span><strong class="${invalid||a.over?'target-missed':a.complete?'target-met':''}">${invalid?'שגיאה':pct(a.weight)}</strong><small>${a.over?'חריגה '+pct(a.weight-100):'נותרו '+pct(Math.max(0,100-a.weight))}</small></div><div><span>עלות שנתית ${info('fee','עלות שנתית משוקללת')}</span><strong>${pct(a.weightedFee)}</strong>${a.weightedFee===null&&a.allocated>0?'<small>חסרים נתוני עלות</small>':!a.complete&&a.allocated>0?'<small>בחלק שהוקצה</small>':''}</div><div><span>תשואה שנתית משוערת ${info('returns','הנחות התשואה')}</span><strong>${returnPct(projection.gross)}</strong><small>${!a.complete?'נדרשת הקצאה של 100%':!projection.valid?(projection.excludedWeight>0&&projection.includedWeight===0?'כל הנכסים הוגדרו 0%':'יש להשלים הנחות תשואה'):`מבוסס על ${number(projection.includedWeight)}% מהתיק`}</small></div>${volatilityKpi('current',risk)}${projection.groups.length?`<div class="portfolio-group-returns"><h3>תשואה משוערת לפי סוג נכס ${info('returns','הנחות התשואה')}</h3>${projection.groups.map(g=>`<div><span>${categories[g.key]?.name||'מידע חסר'}</span><strong>${returnPct(g.assumedReturn)}</strong></div>`).join('')}</div>`:''}</div>${a.rows.some(r=>r.amount>0&&r.fund?.fee===null&&Number.isFinite(r.fund?.reportedFee))?`<label class="portfolio-estimate-toggle"><input type="checkbox" data-include-reported ${state.includeReported?'checked':''}>שימוש בעלויות לא מאומתות כאומדן</label>`:''}${a.rows.some(r=>r.amount>0&&r.fund?.feeStatus==='reference')?`<p class="portfolio-fee-note">${referenceCostNote}</p>`:''}${a.estimatedAmount>0?'<p class="portfolio-fee-note">העלות כוללת אומדנים לא מאומתים.</p>':''}<div class="portfolio-scores-title"><h3 class="portfolio-scores-heading">ציוני התיק</h3><button type="button" class="text-button portfolio-score-source" data-scoring-method>שיטת MMP.</button></div>${scoreHTML(state)}${insightsHTML(state)}<div class="portfolio-summary-actions"><button type="button" class="primary" data-save-portfolio ${!state.rows.length||invalid||a.over?'disabled':''}>שמירת תיק</button>${state.rows.length?'<button type="button" class="text-button" data-export-portfolio>הורדת CSV</button>':''}</div>`;
 }
 function fundSummary(f){
  const description=f.description||'';
  if(/[א-ת]/.test(description)&&!description.includes('·')&&description.trim().split(/\s+/).length>=7)return description;
  if(f.category==='gold')return 'מוצר העוקב אחר מחיר הזהב.';
  if(f.category==='crypto')return `מוצר העוקב אחר מחיר ${{IBIT:'ביטקוין',ETHA:'אתריום',ASOL:'סולאנה',AADA:'קרדאנו'}[f.id]||f.benchmark}.`;
  if(['USO','CRUD'].includes(f.id))return 'מוצר המספק חשיפה לנפט באמצעות חוזים עתידיים.';
  if(f.id==='SLV')return 'מוצר העוקב אחר מחיר הכסף.';
  if(f.group==='value')return 'קרן מנוהלת המתמקדת במניות של חברות קטנות עם הטיית ערך בשווקים מפותחים.';
  if(f.group==='nasdaq')return 'קרן העוקבת אחר מדד נאסד״ק 100 של חברות גדולות שאינן פיננסיות.';
  if(f.group==='sp500')return 'קרן העוקבת אחר מדד S&P 500 של החברות הגדולות בארה״ב.';
  if(f.group==='other-us')return 'קרן העוקבת אחר מדד Russell 2000 של חברות קטנות בארה״ב.';
  if(f.group==='emerging')return 'קרן המספקת חשיפה למניות בשווקים מתעוררים.';
  if(f.group==='telaviv')return `קרן העוקבת אחר מדד ${f.benchmark} בבורסה בתל אביב.`;
  if(f.category==='bonds')return `קרן המספקת חשיפה לאיגרות חוב לפי מדד ${f.benchmark}.`;
  return description;
 }
 function fundDetails(id){
  const f=funds.find(x=>x.id===id);
  if(!f){showDialog(id,'<p>הנייר אינו נמצא בספרייה הנוכחית. העלות שלו לא נכללת כאפס בחישוב.</p>');return;}
  const risk=riskForFund(id);
  const fields=[
   ['מדד / נכס ייחוס',f.benchmark],
   ['CAGR היסטורי',Number.isFinite(f.history?.rate)?number(f.history.rate)+'% ('+number(f.history.years,1)+' שנים)':'לא אומת'],
   ['סטיית תקן שנתית',risk.valid?number(risk.annualized,2)+'% · '+volatilityDuration(risk.months)+' · בשקלים':'אין נתונים מתאימים'],
   ['תקופת מדידת סטיית התקן',risk.valid?risk.start+' – '+risk.end:'לא זמינה'],
   ['דמי ניהול שנתיים',f.fee===null?'טרם אומתו':number(f.fee,4)+'%'],
   ['עלות שנתית נוספת',Number.isFinite(f.extraFee)?number(f.extraFee,4)+'%':f.extraFee===null?(f.feeStatus==='reference'?'לא פורטה במקור':'טרם אומתה'):'לא צוינה בנפרד'],
   ['מספר נייר / סימול',f.id],['ISIN',f.isin||'לא אומת'],['מנפיק',f.issuer],
   ['מדינה',domicileLabel(f.domicile)],['מטבע מסחר',f.currency],['מדיניות חלוקה',f.distribution],
   ['שיטת עקיבה',f.replication],['גידור',f.hedging],['מקור דמי הניהול',feeSourceLabel(f)],
   ['תאריך בדיקת העלות',reviewDate(f.feeStatus==='reference'?f.reviewedAt:f.verifiedAt)]
  ];
  const notes=[
   f.listingNote,
   f.feeStatus==='reference'?referenceCostNote+(f.fee===0?' 0% מתייחס לדמי הניהול בלבד, ולא לפטור מכל עלות.':''):'',
   f.fee===null?`באתר שנבדק דווח ${pct(f.reportedFee)}. הנתון אינו מאומת מול דיווח עדכני, ועלויות נאמן/ניהול משתנות אינן ידועות.`:Number.isFinite(f.reportedFee)&&f.reportedFee!==f.fee?`באתר שנבדק הופיע ${pct(f.reportedFee)}. כאן נעשה שימוש בנתון המקור הרשמי: ${pct(f.fee)}.`:''
  ].filter(Boolean);
  showDialog(f.id,`
   <p class="portfolio-fund-description-copy" id="portfolioFundDescription" dir="rtl">${esc(fundSummary(f))}</p>
   <dl class="portfolio-detail-list">${fields.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd><bdi dir="auto">${esc(value)}</bdi></dd></div>`).join('')}</dl>
   ${notes.length?`<div class="portfolio-fund-detail-notes">${notes.map(note=>`<p>${esc(note)}</p>`).join('')}</div>`:''}
   <div class="portfolio-fund-detail-actions" role="group" aria-label="מקורות ומידע נוסף על הקרן">
    <button type="button" class="text-button" data-return-source="${f.id}">מקור ותקופת התשואה ההיסטורית</button>
    <button type="button" class="text-button" data-portfolio-risk="fund-${esc(f.id)}">מקור וחישוב סטיית התקן</button>
    <a class="help-source" href="${esc(f.source)}" target="_blank" rel="noopener noreferrer">מקור רשמי ופרטי המוצר ↗</a>
    ${f.referenceSource?`<a class="help-source" href="${esc(f.referenceSource)}" target="_blank" rel="noopener noreferrer">${f.feeStatus==='reference'?'זינוק · מקור דמי הניהול':'זינוק · מקור ההשוואה'} ↗</a>`:''}
   </div>`,{fund:f});
 }

 function savePortfolio(data){
  const allocation=analyzePortfolio(data,funds);
  if(!data.rows.length||!allocation.validBudget||allocation.invalid||allocation.over){
   notify('יש לתקן את ההקצאה לפני שמירה.');return;
  }
  if(data.rows.some(hasInvalidReturnOverride)){
   notify('יש לתקן או לאפס את התשואה שסומנה לפני שמירה.');return;
  }
  onSave({...normalizePortfolio(data),catalogVersion});
 }
 function exportCSV(){
  const s=analyzePortfolio(state,funds);if(s.invalid||!s.validBudget){notify('יש לתקן את הערכים לפני הייצוא.');return;}
  const cell=v=>{const value=String(v??'');return '"'+(/^[=+\-@\t\r]/.test(value)?"'"+value:value).replaceAll('"','""')+'"';};
  const rows=[['סימול','שם','משקל בתיק (%)','תשואה שנתית היסטורית / הנחה (%)','עלות שנתית (%)','מקור','איכות הנתון'],...s.rows.map(r=>[r.id,r.fund?.name||'מידע חסר',r.weight,Number.isFinite(holdingAnnualReturn(r,r.fund))?holdingAnnualReturn(r,r.fund):'',r.feeRate??'',r.fund?feeSourceURL(r.fund):'',r.estimated?'אומדן לא מאומת':r.feeKnown?feeSourceLabel(r.fund):'מידע חסר'])];
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='MMP-portfolio.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 root.addEventListener('input',event=>{
  const input=event.target;
  if(input.dataset.selectFund){const id=input.dataset.selectFund;if(input.checked){if(!fundSelection.includes(id)&&fundSelection.length<3)fundSelection.push(id);}else fundSelection=fundSelection.filter(x=>x!==id);renderCards();all('[data-select-fund]').find(x=>x.dataset.selectFund===id)?.focus({preventScroll:true});return;}
  if(input.dataset.returnSlider||input.dataset.compareReturnSlider){const alt=!!input.dataset.compareReturnSlider,id=input.dataset.returnSlider||input.dataset.compareReturnSlider,target=alt?comparison:state,row=target.rows.find(r=>r.id===id);if(row)row.annualReturn=Number(input.value);const field=all(alt?'[data-compare-return]':'[data-row-return]').find(e=>(alt?e.dataset.compareReturn:e.dataset.rowReturn)===id);if(field&&row){field.value=input.value;showReturnValidity(field,row);}previewRange(input);queueEdit(alt);return;}
  if(input.dataset.compareWeightSlider){const row=comparison.rows.find(r=>r.id===input.dataset.compareWeightSlider);if(row)row.value=Number(input.value);const field=all('[data-compare-row]').find(e=>e.dataset.compareRow===input.dataset.compareWeightSlider);if(field)field.value=input.value;previewRange(input);queueEdit(true);return;}
  if(input.dataset.rowReturn){const row=state.rows.find(r=>r.id===input.dataset.rowReturn);if(row){row.annualReturn=input.value;showReturnValidity(input,row);}queueEdit();return;}
  if(input.dataset.compareReturn){const row=comparison.rows.find(r=>r.id===input.dataset.compareReturn);if(row){row.annualReturn=input.value;showReturnValidity(input,row);}queueEdit(true);return;}
  if(input.id==='portfolioAddValue'){validateAllocation();return;}
  if(input.hasAttribute('data-include-reported')){state.includeReported=input.checked;queueEdit();find('[data-include-reported]')?.focus({preventScroll:true});return;}
  if(input.hasAttribute('data-compare-name')){comparison.name=input.value;queueEdit(true);return;}
  if(input.hasAttribute('data-compare-estimates')){comparison.includeReported=input.checked;queueEdit(true);return;}
  if(input.dataset.compareRow){const row=comparison.rows.find(r=>r.id===input.dataset.compareRow);if(row)row.value=input.value;queueEdit(true);return;}
  if(input.id==='portfolioSearch'){query=input.value;renderCards();return;}
  if(input.id==='portfolioName'){state.name=input.value;queueEdit();return;}
  if(input.dataset.rowValue!==undefined){const row=state.rows.find(r=>r.id===input.dataset.rowValue);if(row){row.value=input.value;queueEdit();}return;}
  if(input.dataset.rowSlider!==undefined){const row=state.rows.find(r=>r.id===input.dataset.rowSlider);if(!row)return;row.value=Number(input.value);const field=all('[data-row-value]').find(x=>x.dataset.rowValue===row.id);if(field)field.value=state.mode==='amount'?number(row.value):row.value;previewRange(input);queueEdit();}
 });
 root.addEventListener('submit',event=>{
  if(event.target.id!=='portfolioAllocationForm')return;event.preventDefault();const result=validateAllocation();if(!result?.ok){find('#portfolioAddValue').focus();return;}
  const pending=pendingAllocation;pendingAllocation=null;
  if(pending.target==='comparison'){comparison=result.state;persistComparison();}else{state=result.state;update();}
  const closed=closeDialog();renderCards();Promise.resolve(closed).then(()=>find(`[data-fund-details="${pending.id}"]`)?.focus({preventScroll:true}));notify(`${pending.id} נוספה לתיק עם ההקצאה שבחרת.`);
 });
 root.addEventListener('keydown',event=>{
  if(event.isTrusted)interactionEpoch++;
  const pieButton=event.target.closest('button[data-pie-index]');if(pieButton&&['ArrowUp','ArrowDown','Home','End','Escape'].includes(event.key)){event.preventDefault();const panel=pieButton.closest('[data-pie-panel]'),buttons=[...panel.querySelectorAll('button[data-pie-index]')],i=buttons.indexOf(pieButton);if(event.key==='Escape'){panel.dataset.piePinned='false';activatePie(panel,null);return;}buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(i+(event.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length].focus();return;}
  const button=event.target.closest('[data-portfolio-tab]');if(button&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const tabs=['builder','library','examples','compare'],index=tabs.indexOf(tab),next=event.key==='Home'?tabs[0]:event.key==='End'?tabs.at(-1):tabs[(index+(event.key==='ArrowLeft'?1:3))%tabs.length];setTab(next);find(`[data-portfolio-tab=${next}]`).focus();}
  if(event.key==='Enter'&&event.target.matches('[data-row-value]')){event.preventDefault();const summary=analyzePortfolio(state,funds);if(!summary.invalid&&summary.validBudget){find('#portfolioSummary').focus({preventScroll:true});find('#portfolioSummary').scrollIntoView({behavior:motion()?'instant':'smooth',block:'start'});}}
 });
 root.addEventListener('click',event=>{
  if(event.isTrusted)interactionEpoch++;
  const piece=event.target.closest('[data-pie-index]');if(piece){const panel=piece.closest('[data-pie-panel]'),same=panel.dataset.piePinned==='true'&&panel.dataset.piePinnedIndex===piece.dataset.pieIndex;panel.dataset.piePinned=String(!same);panel.dataset.piePinnedIndex=same?'':piece.dataset.pieIndex;activatePie(panel,same?null:piece.dataset.pieIndex);return;}
  const button=event.target.closest('button');if(!button||button.disabled)return;
  if(button.hasAttribute('data-retry-analytics')){location.reload();return;}
  const catalogAction=button.matches('[data-portfolio-tab="library"],[data-open-library-filters],[data-reset-library-filters],[data-distribution],[data-domicile],[data-category],[data-sort],[data-clear-filters],[data-library-view],[data-clear-fund-selection],[data-portfolio-help],[data-close-portfolio-dialog]');
  if(!analyticsReady&&!catalogAction){
   const epoch=viewEpoch,intent=interactionEpoch;button.disabled=true;
   loadAnalytics().then(()=>{button.disabled=false;if(!root.isConnected||epoch!==viewEpoch||intent!==interactionEpoch)return;renderSummary();if(button.isConnected)button.click();}).catch(()=>{button.disabled=false;if(root.isConnected&&epoch===viewEpoch&&intent===interactionEpoch)notify('לא ניתן לטעון את נתוני הניתוח. בדקו את החיבור ורעננו את הדף.');});return;
  }
  if(button.dataset.loadTemplate){const template=templates.find(t=>t.id===button.dataset.loadTemplate);previousState=JSON.parse(JSON.stringify(state));state=percentagePortfolio(portfolioFromTemplate(template));update();setTab('builder',{focus:true});notify('התמהיל נטען. אפשר לערוך את הקרנות והמשקלים.');return;}
  if(button.hasAttribute('data-undo-template')){state=previousState;previousState=null;update();renderBuilder();return;}
  if(button.dataset.templateCompare){const template=templates.find(t=>t.id===button.dataset.templateCompare);useComparison(percentagePortfolio(portfolioFromTemplate(template)));return;}
  if(button.dataset.compareSaved){const saved=getSaved().find(s=>String(s.id)===button.dataset.compareSaved);if(saved)useComparison(saved.data);return;}
  if(button.hasAttribute('data-clone-comparison')){useComparison(JSON.parse(JSON.stringify(state)));return;}
  if(button.hasAttribute('data-edit-current')){setTab('builder',{focus:true});return;}
  if(button.hasAttribute('data-current-compare-add')){libraryTarget='current';query='';category='all';distribution='all';domicile='all';setTab('library',{focus:true});return;}
  if(button.hasAttribute('data-current-compare-equal')){state=equalizePortfolio(state);update();renderComparison();return;}
  if(button.dataset.currentCompareRemove){state.rows=state.rows.filter(r=>r.id!==button.dataset.currentCompareRemove);update();renderComparison();return;}
  if(button.hasAttribute('data-compare-add')){libraryTarget='comparison';query='';category='all';distribution='all';domicile='all';setTab('library',{focus:true});return;}
  if(button.hasAttribute('data-back-comparison')){setTab('compare',{focus:true});return;}
  if(button.dataset.compareRemove){comparison.rows=comparison.rows.filter(r=>r.id!==button.dataset.compareRemove);persistComparison();renderComparison();return;}
  if(button.hasAttribute('data-compare-equal')){comparison=equalizePortfolio(comparison);persistComparison();renderComparison();return;}
  if(button.hasAttribute('data-save-comparison')){savePortfolio(comparison);return;}
  if(button.hasAttribute('data-open-library-filters')){openLibraryFilters();return;}
  if(button.hasAttribute('data-reset-library-filters')){category='all';distribution='all';domicile='all';sort='default';renderCards();return;}
  if(button.dataset.distribution){distribution=button.dataset.distribution;all('[data-distribution]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.distribution===distribution)));renderCards();return;}
  if(button.dataset.domicile){domicile=button.dataset.domicile;all('[data-domicile]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.domicile===domicile)));renderCards();return;}
  if(button.dataset.portfolioRisk){volatilityHelp(button.dataset.portfolioRisk);return;}
  if(button.hasAttribute('data-scoring-method')){scoringMethod();return;}
  if(button.dataset.comparisonJump){const section=find('#'+button.dataset.comparisonJump),heading=section?.querySelector('.comparison-section-heading h3');heading?.focus({preventScroll:true});section?.scrollIntoView({behavior:motion()?'instant':'smooth',block:'start'});return;}
  if(button.dataset.portfolioTab){setTab(button.dataset.portfolioTab,{focus:true});return;}
  if(button.hasAttribute('data-open-library')){setTab('library',{focus:true});return;}
  if(button.dataset.addFund){openAllocation(button.dataset.addFund);return;}
  if(button.dataset.libraryView){libraryView=button.dataset.libraryView;renderCards();return;}
  if(button.hasAttribute('data-open-fund-comparison')){openFundComparison();return;}
  if(button.hasAttribute('data-clear-fund-selection')){fundSelection=[];renderCards();return;}
  if(button.hasAttribute('data-fill-add')&&pendingAllocation){const target=pendingAllocation.target==='comparison'?comparison:state,summary=analyzePortfolio(target,funds);find('#portfolioAddValue').value=number(Math.max(0,pendingAllocation.mode==='amount'?summary.remaining:100-summary.weight),8);validateAllocation();return;}
  if(button.hasAttribute('data-focus-allocations')){find('[data-row-value]')?.focus();return;}
  if(button.dataset.removeFund){const index=state.rows.findIndex(r=>r.id===button.dataset.removeFund);state.rows=state.rows.filter(r=>r.id!==button.dataset.removeFund);update();renderBuilder();const next=all('[data-remove-fund]')[Math.min(index,state.rows.length-1)];(next||find('[data-open-library]'))?.focus({preventScroll:true});return;}
  if(button.dataset.fillFund){const s=analyzePortfolio(state,funds),row=state.rows.find(r=>r.id===button.dataset.fillFund);if(!row||s.remaining<=0)return;row.value=Number((parsePortfolioNumber(row.value)+(state.mode==='amount'?s.remaining:100-s.weight)).toPrecision(14));update();renderBuilder();return;}
  if(button.dataset.resetRowReturn||button.dataset.resetCompareReturn){const alt=!!button.dataset.resetCompareReturn,id=button.dataset.resetRowReturn||button.dataset.resetCompareReturn,target=alt?comparison:state,row=target?.rows.find(r=>r.id===id),rate=funds.find(f=>f.id===id)?.history?.rate;if(!row||!Number.isFinite(rate))return;delete row.annualReturn;const field=all(alt?'[data-compare-return]':'[data-row-return]').find(e=>(alt?e.dataset.compareReturn:e.dataset.rowReturn)===id);if(field)field.value=rate;if(alt){persistComparison();renderComparisonResults();}else update();field?.focus({preventScroll:true});return;}
  if(button.hasAttribute('data-reset-returns')){state.rows.forEach(row=>delete row.annualReturn);update();renderBuilder();return;}
  if(button.hasAttribute('data-equalize')){const s=analyzePortfolio(state,funds);if(!s.validBudget){notify('הזינו סכום תיק תקין לפני חלוקה שווה.');return;}state=equalizePortfolio(state);update();renderBuilder();return;}
  if(button.dataset.category){category=button.dataset.category;all('[data-category]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===category)));renderCards();return;}
  if(button.dataset.sort){sort=sort===button.dataset.sort?'default':button.dataset.sort;all('[data-sort]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.sort===sort)));renderCards();return;}
  if(button.hasAttribute('data-clear-filters')){query='';category='all';sort='default';distribution='all';domicile='all';renderLibrary();find('#portfolioSearch').focus();return;}
  if(button.dataset.returnSource){returnSource(button.dataset.returnSource);return;}
  if(button.dataset.fundDetails){fundDetails(button.dataset.fundDetails);return;}
  if(button.dataset.portfolioHelp){const [title,text]=help[button.dataset.portfolioHelp]||help.catalog;showDialog(title,`<p>${esc(text)}</p>`);return;}
  if(button.hasAttribute('data-close-portfolio-dialog')){closeDialog();return;}
  if(button.hasAttribute('data-save-portfolio')){savePortfolio(state);return;}
  if(button.hasAttribute('data-export-portfolio')){exportCSV();return;}
  if(button.hasAttribute('data-show-summary')){if(tab!=='builder')setTab('builder');find('#portfolioSummary').focus({preventScroll:true});find('#portfolioSummary').scrollIntoView({behavior:motion()?'instant':'smooth',block:'start'});}
 });
 persist();renderView();
 return {destroy:()=>{libraryMedia.removeEventListener('change',onLibraryResize);pieUpdates.destroy();inputUpdates.destroy();},compareWith:data=>{comparison=percentagePortfolio(data);persistComparison();setTab('compare',{focus:true});}};
}
