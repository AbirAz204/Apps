const REV='osh-catalog-v1',MARKER='catalog:defaults:v1';
const REV2='osh-catalog-v2',MARKER2='catalog:defaults:v2';
const REV3='osh-catalog-v3',MARKER3='catalog:places:v3';
const groups=[
  ['groceries','סופר וקניות',['סופרמרקט ומזון','מזון','סופרמרקט','מצרכים'],[
    ['shufersal','שופרסל','Shufersal'],['rami-levy','רמי לוי'],['yochananof','יוחננוף'],['victory','ויקטורי'],['osher-ad','אושר עד'],['hazi-hinam','חצי חינם'],['tiv-taam','טיב טעם'],['carrefour','קרפור','Carrefour'],['ampm','AM:PM','אם פם'],['freshmarket','פרשמרקט'],['keshet','קשת טעמים']]],
  ['home','בית וציוד',['בית וציוד לבית','בית','ציוד לבית'],[
    ['max-stock','מקס סטוק','מקססטוק','Max Stock'],['ikea','איקאה','IKEA'],['home-center','הום סנטר','Home Center'],['ace','ACE','אייס'],['fox-home','FOX HOME','פוקס הום'],['naaman','נעמן'],['vardinon','ורדינון'],['soltam','סולתם']]],
  ['electronics','אלקטרוניקה',['מחשבים ואלקטרוניקה','מחשבים'],[
    ['ksp','KSP','קיי אס פי'],['ivory','אייבורי','Ivory'],['bug','באג','BUG'],['mahsaney-hashmal','מחסני חשמל'],['shekem','שקם אלקטריק'],['alm','א.ל.מ','אלמ'],['idigital','iDigital','איידיגיטל'],['dynamica','דינמיקה']]],
  ['dining','אוכל בחוץ',['מסעדות ובתי קפה','מסעדות','בתי קפה'],[
    ['aroma','ארומה'],['greg','קפה גרג'],['landwer','לנדוור'],['cafe-cafe','קפה קפה'],['roladin','רולדין'],['mcdonalds',"מקדונלד'ס",'מקדונלדס',"McDonald's"],['burgeranch',"בורגראנץ'",'בורגראנץ'],['dominos',"דומינו'ס פיצה",'דומינוס'],['pizza-hut','פיצה האט'],['wolt','Wolt','וולט'],['ten-bis','תן ביס','תןביס','10bis']]],
  ['clothing','ביגוד והנעלה',['ביגוד','בגדים','אופנה'],[
    ['fox','FOX','פוקס'],['castro','קסטרו'],['renuar','רנואר'],['golf','גולף'],['hm','H&M'],['zara','ZARA','זארה'],['terminal-x','TERMINAL X','טרמינל איקס'],['delta','דלתא'],['hoodies','הודיס'],['urbanica','אורבניקה'],['decathlon','דקטלון'],['nike','Nike','נייקי'],['adidas','Adidas','אדידס']]],
  ['transport','תחבורה ורכב',['תחבורה','רכב','דלק'],[
    ['paz','פז'],['delek','דלק'],['sonol','סונול'],['dor-alon','דור אלון'],['ten','טן'],['pango','פנגו','Pango'],['cellopark','סלופארק','Cello'],['rav-kav','רב קו','רב-קו'],['gett','Gett','גט'],['rail','רכבת ישראל'],['road6','כביש 6']]],
  ['leisure','בילוי ופנאי',['בילויים','פנאי'],[
    ['cinema-city','סינמה סיטי'],['yes-planet','יס פלאנט'],['rav-hen','רב חן'],['hot-cinema','הוט סינמה'],['steimatzky','סטימצקי'],['tzomet','צומת ספרים']]],
  ['health','בריאות ופארם',['בריאות','רפואה','פארם וטיפוח','פארם','טיפוח'],[
    ['super-pharm','סופר-פארם','סופר פארם','Super Pharm'],['be','Be','בי פארם'],['good-pharm','גוד פארם','Good Pharm'],['april','אפריל'],['lalin','ללין'],['sabon','SABON','סבון'],
    ['clalit','כללית'],['maccabi','מכבי'],['meuhedet','מאוחדת'],['leumit','לאומית']]],
  ['communications','מנויים',['תקשורת ומנויים','תקשורת'],[
    ['bezeq','בזק'],['partner','פרטנר'],['cellcom','סלקום'],['pelephone','פלאפון'],['hot','HOT','הוט'],['yes','yes','יס'],['netflix','Netflix','נטפליקס'],['spotify','Spotify','ספוטיפיי'],['youtube','YouTube Premium']]],
  ['pets','חיות מחמד',[],[['anipet','אניפט'],['petbuy','פט ביי','פטביי']]],
  ['housing','דיור וחשבונות',['דיור','חשבונות'],[['electric','חברת החשמל']]],
  ['gifts','מתנות ותרומות',['מתנות','תרומות'],[]],
  ['insurance','ביטוחים',[],[]],
  ['travel','חופשות ונסיעות',[],[]],
  ['finance','פיננסים ומסים',[],[]],
  ['education','לימודים',[],[]],
  ['other','שונות',['אחר'],[]]
];
const onlinePlaces=[['amazon','Amazon','אמזון'],['aliexpress','AliExpress','אלי אקספרס'],['ebay','eBay','איביי'],['iherb','iHerb','אייהרב']];
// Only businesses whose primary activity has a clear category are assigned.
// Multi-purpose marketplaces and financial providers are intentionally unassigned.
const additionalPlaces=[
 ['groceries',[
  ['machanei-hashuk','מחסני השוק','Machanei Hashuk'],['machasanei-lahav','מחסני להב'],['super-yuda','סופר יודה','סופר יהודה'],['king-store','קינג סטור','King Store'],['super-cofix','סופר קופיקס','Super Cofix'],['shuk-hair','שוק העיר']]],
 ['home',[
  ['jysk','JYSK','יסק'],['arcosteel','ארקוסטיל','Arcosteel'],['domo','דומו','DOMO'],['kitan','כיתן'],['h-o-home','H&O HOME']]],
 ['electronics',[
  ['istore','iStore','אייסטור'],['gomobile','GoMobile','גו מובייל'],['samsung-mobile','Samsung','סמסונג']]],
 ['dining',[
  ['golda','גולדה','Golda'],['burger-king','בורגר קינג','Burger King'],['cafe-joe','קפה ג׳ו','קפה גו','Cafe Joe'],['cofix','קופיקס','Cofix'],['bbb','BBB','בורגוס בורגר בר'],['japanika','ג׳פניקה','גפניקה','Japanika'],['rebar','ריבר','Rebar'],['pizzashemesh','פיצה שמש'],['napis','נאפיס'],['shipudei-tzipora','שיפודי ציפורה'],['sushia','סושיה','Sushia']]],
 ['clothing',[
  ['pull-bear','Pull&Bear','פול אנד בר'],['bershka','Bershka','ברשקה'],['mango','Mango','מנגו'],['american-eagle','American Eagle','אמריקן איגל'],['factory54','Factory 54','פקטורי 54'],['castro-kids','קסטרו קידס','Castro Kids'],['scoop','סקופ','Scoop'],['twentyfourseven','טוונטי פור סבן','TwentyFourSeven'],['footlocker','Foot Locker','פוט לוקר']]],
 ['transport',[
  ['egged','אגד','Egged'],['dan-bus','דן תחבורה ציבורית','דן אוטובוסים'],['metropoline','מטרופולין'],['afikim-bus','אלקטרה אפיקים','אפיקים תחבורה'],['moovit','מוביט','Moovit'],['ravpass','רב פס','רב-פס','Rav-Pass']]],
 ['leisure',[
  ['ticketmaster','טיקטמאסטר','Ticketmaster'],['eventim','אוונטים','Eventim'],['kupat-bravo','קופת בראבו','Bravo Tickets'],['hadran','הדרן'],['israel-museum','מוזיאון ישראל'],['tel-aviv-museum','מוזיאון תל אביב']]],
 ['health',[
  ['assuta','אסותא','Assuta'],['terem','טרם'],['clalit-smile','כללית סמייל'],['maccabi-dent','מכבי דנט','מכבידנט'],['optica-halperin','אופטיקה הלפרין'],['superpharm-optic','סופר פארם אופטיק'],['neopharm','ניאופרם']]],
 ['communications',[
  ['disneyplus','Disney+','דיסני פלוס'],['apple-tv-plus','Apple TV+','אפל טיוי פלוס'],['deezer','Deezer','דיזר'],['amazon-prime-video','Prime Video','פריים וידאו'],['chatgpt-plus','ChatGPT Plus','צ׳אט ג׳יפיטי פלוס'],['golan-telecom','גולן טלקום'],['hot-mobile','הוט מובייל','HOT Mobile'],['019-mobile','019 מובייל'],['wecom','ויקום','wecom'],['bezeq-international','בזק בינלאומי']]],
 ['pets',[
  ['petland','פטלנד','Petland'],['gag-lachayot','גג לחיות'],['chay-kef','חי כיף']]],
 ['travel',[
  ['elal','אל על','EL AL','Elal'],['israir','ישראייר','Israir'],['arkia','ארקיע','Arkia'],['booking-com','Booking.com','בוקינג'],['airbnb','Airbnb','איירבנב'],['eshet-tours','אשת טורס'],['gulliver','גוליבר תיירות'],['issta','איסתא'],['ryanair','Ryanair','ריינאייר'],['wizzair','Wizz Air','וויז אייר']]],
 ['education',[
  ['udemy','Udemy','יודמי'],['coursera','Coursera','קורסרה'],['campus-il','קמפוס IL','Campus IL']]],
 ['gifts',[
  ['pitchon-lev','פתחון לב'],['latet','לתת']]]
];
export const normalizeName=name=>String(name||'').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const placeKey=value=>normalizeName(value)||String(value||'').normalize('NFKC').trim();
const matches=(entity,name)=>[entity.name,...(entity.aliases||[])].some(value=>placeKey(value)===placeKey(name));
// Build once per form or import. A user mapping can override a starter
// place through any shared alias, with catalog order breaking ties.
export function placeLookup(places){
 const keys=places.map(p=>[p.name,...(p.aliases||[])].map(placeKey));
 const custom=new Map(),byName=new Map();
 places.forEach((p,i)=>{
  if(p.id?.startsWith('default:place:')&&[REV,REV2,REV3].includes(p.rev))return;
  for(const key of keys[i])if(!custom.has(key))custom.set(key,i);
 });
 keys.forEach((names,i)=>{
  let override=Infinity;
  for(const key of names)override=Math.min(override,custom.get(key)??Infinity);
  for(const key of names){
   const previous=byName.get(key);
   if(!previous||override<previous.override)byName.set(key,{override,place:places[override]??places[i]});
  }
 });
 return name=>byName.get(placeKey(name))?.place;
}
export function findPlace(places,name){return placeLookup(places)(name)}
// Fold the untouched old pharmacy category into health while keeping the old
// record for interoperability. Never merge a customized category or budget.
function mergeLegacyPharmacy(db){
  const from='default:category:pharmacy',to='default:category:health';
  const old=db.entities[from],target=db.entities[to],tag=':pharmacy-health-v2';
  if(!old||old.deleted||!target||target.deleted)return false;
  const safe=old.archived===true||(old.rev===REV&&old.name==='פארם וטיפוח'&&!old.spendingGroup&&!(old.budget>0));
  if(!safe)return false;
  let changed=false;
  if(!old.archived){db.entities[from]={...old,archived:true,rev:(old.rev||from)+tag};changed=true}
  for(const [id,entity] of Object.entries(db.entities)){
    if(entity.deleted||id===from)continue;
    let next=entity;
    if(entity.category===from)next={...next,category:to};
    if(Array.isArray(entity.changes)&&entity.changes.some(c=>c.category===from))next={...next,changes:entity.changes.map(c=>c.category===from?{...c,category:to}:c)};
    if(Array.isArray(entity.budgets)&&entity.budgets.some(b=>b.category===from))next={...next,budgets:entity.budgets.map(b=>b.category===from?{...b,category:to}:b)};
    if(next!==entity){db.entities[id]={...next,rev:(entity.rev||id)+tag};changed=true}
  }
  return changed;
}
// Stable identities and revisions make independent installations converge.
export function seedDefaults(db){
  let changed=false;
  if(!db.entities[MARKER]){
    const insert=(entity,rev=REV)=>db.entities[entity.id]={...entity,updatedAt:'2026-11-25T00:00:00.000Z',rev};
    const changedCategories=new Set(['groceries','home','electronics','dining','health','communications','insurance','travel','finance','education']);
    const reassignedPlaces=new Set(['super-pharm','be','good-pharm','april','lalin','sabon']);
    for(const [slug,name,aliases,places] of groups){
      const id='default:category:'+slug;
      let category=db.entities[id]||Object.values(db.entities).find(e=>e.kind==='category'&&[name,...aliases].some(n=>matches(e,n)));
      if(!category)category=insert({id,kind:'category',name,aliases,budget:0},changedCategories.has(slug)?REV2:REV);
      if(category.deleted)continue;
      for(const [slug,place,...aliases] of places){
        const id='default:place:'+slug;
        if(db.entities[id]||Object.values(db.entities).some(e=>e.kind==='place'&&[place,...aliases].some(n=>matches(e,n))))continue;
        insert({id,kind:'place',name:place,aliases,category:category.id},reassignedPlaces.has(slug)?REV2:REV);
      }
    }
    // Marketplace names stay available, but a product's category is selected by the user.
    for(const [slug,name,...aliases] of onlinePlaces){
      const id='default:place:'+slug;
      if(db.entities[id]||Object.values(db.entities).some(e=>e.kind==='place'&&[name,...aliases].some(n=>matches(e,n))))continue;
      insert({id,kind:'place',name,aliases,category:''},REV2);
    }
    insert({id:MARKER,kind:'catalog-migration'});changed=true;
  }
  if(!db.entities[MARKER2]){
    const renames={groceries:'סופרמרקט ומזון',home:'בית וציוד לבית',electronics:'מחשבים ואלקטרוניקה',dining:'מסעדות ובתי קפה',health:'בריאות',communications:'תקשורת ומנויים'};
    for(const [slug,oldName] of Object.entries(renames)){
      const id='default:category:'+slug,category=db.entities[id];
      const target=groups.find(g=>g[0]===slug)[1];
      if(!category||category.deleted||category.name!==oldName)continue;
      // Avoid creating duplicate names or overwriting user-created categories.
      if(Object.values(db.entities).some(e=>e.id!==id&&e.kind==='category'&&!e.deleted&&normalizeName(e.name)===normalizeName(target)))continue;
      db.entities[id]={...category,name:target,rev:(category.rev||id)+':catalog-v2'};
    }
    for(const slug of ['insurance','travel','finance','education']){
      const [,name,aliases]=groups.find(g=>g[0]===slug),id='default:category:'+slug;
      if(db.entities[id]||Object.values(db.entities).some(e=>e.kind==='category'&&[name,...aliases].some(n=>matches(e,n))))continue;
      db.entities[id]={id,kind:'category',name,aliases,budget:0,updatedAt:'2026-11-25T00:00:00.000Z',rev:REV2};
    }
    db.entities[MARKER2]={id:MARKER2,kind:'catalog-migration',updatedAt:'2026-11-25T00:00:00.000Z',rev:REV2};changed=true;
  }
  if(!db.entities[MARKER3]){
    for(const [categorySlug,places] of additionalPlaces){
      const group=groups.find(g=>g[0]===categorySlug),id='default:category:'+categorySlug;
      const category=db.entities[id]||Object.values(db.entities).find(e=>e.kind==='category'&&!e.deleted&&!e.archived&&[group[1],...group[2]].some(n=>matches(e,n)));
      if(!category||category.deleted||category.archived)continue;
      for(const [slug,name,...aliases] of places){
        const placeId='default:place:'+slug;
        if(db.entities[placeId]||Object.values(db.entities).some(e=>e.kind==='place'&&[name,...aliases].some(n=>matches(e,n))))continue;
        db.entities[placeId]={id:placeId,kind:'place',name,aliases,category:category.id,updatedAt:'2026-11-25T00:00:00.000Z',rev:REV3};
      }
    }
    db.entities[MARKER3]={id:MARKER3,kind:'catalog-migration',updatedAt:'2026-11-25T00:00:00.000Z',rev:REV3};changed=true;
  }
  return mergeLegacyPharmacy(db)||changed;
}
// Untouched starter data must not prevent a new device from opening its user's
// existing encrypted GitHub vault. User changes still block replacement.
export function hasUserContent(db){return Object.values(db.entities).some(e=>
  ['transaction','template','planned','category','place','saving-allocation','saving-target'].includes(e.kind)&&
    !(e.id.startsWith('default:')&&[REV,REV2,REV3,REV+':catalog-v2',REV+':pharmacy-health-v2'].includes(e.rev))||
  e.kind==='expense-budget'||e.kind==='month'&&(e.expenseBudget>0||e.expenseBudgetOverride||(e.budgets||[]).some(b=>b.amount>0)))}

export const expenseGroupLabels={living:'מחיה',leisure:'מותרות'};
const livingCategories=new Set(['groceries','home','pharmacy','clothing','transport','health','communications','pets','housing','insurance','finance','education']);
// Existing categories get a suggested group without rewriting their records.
// An explicit user choice always wins, including for starter categories.
export function categoryGroup(category={}){
  if(Object.hasOwn(expenseGroupLabels,category.spendingGroup))return category.spendingGroup;
  const name=normalizeName(category.name);
  if([normalizeName('מותרות'),normalizeName('פנאי וקניות')].includes(name))return 'leisure';
  const match=groups.find(([,label,aliases])=>[label,...aliases].some(n=>normalizeName(n)===name))||groups.find(([slug])=>category.id==='default:category:'+slug);
  if(!match&&(category.id==='default:category:online'||['קניות באינטרנט','קניות אונליין'].some(n=>normalizeName(n)===name)))return 'leisure';
  return match&&!livingCategories.has(match[0])?'leisure':'living';
}

export function isFoodCategory(category){
 if(!category||category.deleted)return false;
 const name=normalizeName(category.name);
 return groups.some(([slug,label,aliases])=>['groceries','dining'].includes(slug)&&
  (category.id==='default:category:'+slug||[label,...aliases,'אוכל','מסעדות ובתי אוכל'].some(value=>normalizeName(value)===name)));
}
export function isOnlineCategory(category={}){
 return category.id==='default:category:online'||['קניות באינטרנט','קניות אונליין'].some(n=>normalizeName(n)===normalizeName(category.name));
}
export function suggestedPlaceCategory(db,place){
 if(!place?.category||place.deleted)return '';
 // Delivery platforms can contain either groceries or prepared food. Respect a
 // user's explicit mapping, but do not guess from an untouched starter entry.
 if(['default:place:wolt','default:place:ten-bis'].includes(place.id)&&[REV,REV2,REV3].includes(place.rev))return '';
 const category=db.entities[place.category];
 return category&&!category.deleted&&!category.archived&&!isOnlineCategory(category)?category.id:'';
}
