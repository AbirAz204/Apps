/* HomeStock — Smart Home Inventory. Vanilla client-side app logic. Global `App`. */
(function () {
  'use strict';

  var t = window.I18N.t;
  var tc = window.I18N.tc;
  var Home = window.HomeModel;

  // ---- Static data ----
  var CATEGORIES = [
    { id: 'other', emoji: '📦' },
    { id: 'produce', emoji: '🥦' },
    { id: 'fruit', emoji: '🍎' },
    { id: 'dairy', emoji: '🧀' },
    { id: 'meat', emoji: '🥩' },
    { id: 'bakery', emoji: '🍞' },
    { id: 'grains', emoji: '🌾' },
    { id: 'pasta', emoji: '🍝' },
    { id: 'dry', emoji: '🥫' },
    { id: 'frozen', emoji: '🧊' },
    { id: 'snacks', emoji: '🍫' },
    { id: 'spreads', emoji: '🍯' },
    { id: 'baking', emoji: '🧁' },
    { id: 'condiments', emoji: '🧂' },
    { id: 'oils', emoji: '🫒' },
    { id: 'drinks', emoji: '🥤' },
    { id: 'hotdrinks', emoji: '☕' },
    { id: 'alcohol', emoji: '🍷' },
    { id: 'care', emoji: '🧴' },
    { id: 'dental', emoji: '🪥' },
    { id: 'hair', emoji: '🧴' },
    { id: 'skincare', emoji: '🧴' },
    { id: 'hygiene', emoji: '🧼' },
    { id: 'paper', emoji: '🧻' },
    { id: 'cleaning', emoji: '🧽' },
    { id: 'dishwashing', emoji: '🍽️' },
    { id: 'laundry', emoji: '🧺' },
    { id: 'disposables', emoji: '🥡' },
    { id: 'health', emoji: '🩹' },
    { id: 'baby', emoji: '🍼' },
    { id: 'pets', emoji: '🐾' },
    { id: 'household', emoji: '🔋' },
  ];
  var SPACES = [
    { id: 'Kitchen', label: 'מטבח', icon: 'shelf', defaultLocation: 'Pantry' },
    { id: 'Bathroom', label: 'חדר רחצה', icon: 'bath', defaultLocation: 'Toilet' },
    { id: 'House', label: 'כללי', icon: 'house', defaultLocation: 'House' }
  ];
  // Legacy location IDs stay unchanged, preserving existing inventory/sync rows.
  var LOCATIONS = [
    { id: 'Pantry', space: 'Kitchen', emoji: '🗄️' },
    { id: 'Fridge', space: 'Kitchen', emoji: '🧊' },
    { id: 'Freezer', space: 'Kitchen', emoji: '❄️' },
    { id: 'Toilet', space: 'Bathroom', emoji: '🧻' },
    { id: 'Shower', space: 'Bathroom', emoji: '🚿' },
    { id: 'House', space: 'House', emoji: '🏠' }
  ];

  function locationSpace(location) {
    for (var i = 0; i < LOCATIONS.length; i++) {
      if (LOCATIONS[i].id === location) return LOCATIONS[i].space;
    }
    return 'Kitchen';
  }

  function defaultInventoryLocation() {
    if (inventoryLocation !== 'all' && inventoryLocation !== 'low') return inventoryLocation;
    return SPACES.filter(function(space){return space.id === inventorySpace;})[0].defaultLocation;
  }

  function locationPicker(get, set) {
    var wrap = h('div', {class:'location-picker'});
    function render() {
      wrap.innerHTML = '';
      var selectedSpace = locationSpace(get());
      var spaces = h('div', {class:'segment', 'aria-label':'בחירת אזור בבית'});
      SPACES.forEach(function(space){
        spaces.appendChild(h('button',{type:'button',class:'segment-item'+(space.id===selectedSpace?' active':''),'aria-pressed':String(space.id===selectedSpace),onclick:function(){set(space.defaultLocation);render();}},uiIcon(space.icon),h('span',{text:space.label})));
      });
      wrap.appendChild(spaces);
      var locations = LOCATIONS.filter(function(loc){return loc.space===selectedSpace;});
      if(locations.length>1) {
        wrap.appendChild(h('p',{class:'location-picker-label',text:'איפה בדיוק?'}));
        var sub = h('div',{class:'segment location-subspaces','aria-label':'בחירת מקום אחסון'});
        locations.forEach(function(loc){
          sub.appendChild(h('button',{type:'button',class:'segment-item'+(get()===loc.id?' active':''),'aria-pressed':String(get()===loc.id),onclick:function(){set(loc.id);render();}},loc.emoji+' '+t('locations.'+loc.id)));
        });
        wrap.appendChild(sub);
      }
    }
    render();
    return wrap;
  }

  var UNITS = ['pcs', 'pack', 'kg', 'g', 'L', 'ml', 'box', 'can'];

  function categoryEmoji(id) {
    for (var i = 0; i < CATEGORIES.length; i++)
      if (CATEGORIES[i].id === id) return CATEGORIES[i].emoji;
    return '🍽️';
  }

  // Emoji shown for an item: its specific emoji, else its category emoji.
  function itemEmoji(item) {
    return item.emoji || categoryEmoji(item.categoryId);
  }

  // Rounded visual for an item everywhere it appears: its on-device image if
  // present, otherwise the emoji placeholder. Never yields a broken image.
  function itemThumb(item, extraClass) {
    var cls = 'badge' + (extraClass ? ' ' + extraClass : '');
    var src = thumbImageFor(item);
    if (src) {
      var img = h('img', {
        class: 'thumb-img',
        src: src,
        srcset:fullImageFor(item)&&fullImageFor(item)!==src?src+' 1x, '+fullImageFor(item)+' 2x':null,
        alt: '',
        loading: 'lazy',
      });
      img.addEventListener('load', function () {
        img.classList.add('loaded');
      });
      return h('div', { class: cls + ' has-img' }, img);
    }
    return h('div', { class: cls + ' neutral-thumb' }, uiIcon('box'));
  }

  // Current user's avatar (image) or an initials tile. Used in header/profile.
  function avatarEl(extraClass) {
    var cls = 'avatar' + (extraClass ? ' ' + extraClass : '');
    var av = window.CurrentUser && window.CurrentUser.avatar();
    if (av) {
      return h('div', { class: cls + ' has-img' }, h('img', { class: 'avatar-img', src: av, alt: '' }));
    }
    return h('div', { class: cls, text: window.CurrentUser ? window.CurrentUser.initials() : '?' });
  }

  // ---- Local food database (autocomplete + emoji assignment) ----
  var FOODS = window.FOODS || [];

  // Precompute a lowercased search index per entry: [name, he, ...aliases].
  // Enables fast start-of-word matching across both languages + synonyms.
  FOODS.forEach(function (f) {
    var terms = [f.name.toLowerCase()];
    if (f.he){terms.push(f.he.toLowerCase());terms.push(Home.pluralName(f.he).toLowerCase());}
    (f.aliases || []).forEach(function (a) {
      if (a) terms.push(String(a).toLowerCase());
    });
    f._s = terms;
  });

  function foodLabel(f) {
    return window.I18N.getLang() === 'he' && f.he ? Home.pluralName(f.he) : f.name;
  }

  // ---- Language-aware naming ----
  // Detect the primary language of a free-text string by scanning for Hebrew
  // codepoints (U+0590–U+05FF). Anything without Hebrew letters is treated as
  // English (the app's only other language).
  function detectLang(str) {
    return /[\u0590-\u05FF]/.test(String(str || '')) ? 'he' : 'en';
  }

  // Resolve the display name of any name-bearing object (inventory item,
  // scan-session entry, barcode record, or monthly-shortfall snapshot) for the
  // active UI language, gracefully falling back across the multilingual fields
  // and the legacy single `name`. Fields recognised: nameHe/nameEn (items),
  // he/name (session + barcode + catalog).
  function localName(o) {
    if (!o) return '';
    if (o.nameHe || o.he) return Home.pluralName(o.nameHe || o.he);
    var original = o.nameEn || o.name || '';
    var match = foodMatch(original);
    // Translate known catalog labels without rewriting a user's custom text.
    if (match && match.he && scoreFood(match, original.trim().toLowerCase()) === 0) return Home.pluralName(match.he);
    return Home.pluralName(original);
  }
  // Alias kept expressive at call sites that operate on inventory items.
  var itemName = localName;
  function compareProducts(a,b,sourceA,sourceB){
    return Home.compareExpiry(Object.assign({},sourceA||a,{nameHe:itemName(a)}),Object.assign({},sourceB||b,{nameHe:itemName(b)}));
  }

  // Given a typed/entered name plus any known bilingual pair (e.g. from a
  // catalog pick), produce the {nameEn, nameHe} to persist. When the pair is
  // unknown, detect the typed language, fill that side, and best-effort enrich
  // the other side from the bundled foods catalog. Never fabricates a bad
  // translation — the opposite side is left null for fallback if unknown.
  function resolveNames(typed, knownEn, knownHe) {
    typed = (typed || '').trim();
    var en = (knownEn || '').trim();
    var he = (knownHe || '').trim();
    if (en || he) return { nameEn: en || null, nameHe: he || null };
    if (!typed) return { nameEn: null, nameHe: null };
    var m = foodMatch(typed);
    if (detectLang(typed) === 'he') {
      return { nameHe: typed, nameEn: m && m.name ? m.name : null };
    }
    return { nameEn: typed, nameHe: m && m.he ? m.he : null };
  }

  // Best score for a query against an entry's search terms.
  // 0 = exact, 1 = starts-with, 2 = contains, -1 = no match.
  function scoreFood(f, q) {
    var best = -1;
    var terms = f._s;
    for (var i = 0; i < terms.length; i++) {
      var s = terms[i];
      var sc;
      if (s === q) sc = 0;
      else if (s.indexOf(q) === 0) sc = 1;
      else if (s.indexOf(q) !== -1) sc = 2;
      else continue;
      if (best === -1 || sc < best) best = sc;
      if (best === 0) break;
    }
    return best;
  }

  // Ranked matches for the autocomplete dropdown (EN + HE + aliases).
  function foodSearch(query) {
    var q = (query || '').trim().toLowerCase();
    if (!q) return [];
    var res = [];
    for (var i = 0; i < FOODS.length; i++) {
      var sc = scoreFood(FOODS[i], q);
      if (sc >= 0) res.push({ f: FOODS[i], score: sc });
    }
    res.sort(function (a, b) {
      return a.score - b.score || a.f.name.localeCompare(b.f.name);
    });
    return res.slice(0, 8).map(function (r) {
      return r.f;
    });
  }

  // Best-effort exact/prefix match used to auto-assign emoji/unit on save.
  function foodMatch(name) {
    var q = (name || '').trim().toLowerCase();
    if (!q) return null;
    var prefix = null;
    for (var i = 0; i < FOODS.length; i++) {
      var sc = scoreFood(FOODS[i], q);
      if (sc === 0) return FOODS[i];
      if (sc === 1 && !prefix) prefix = FOODS[i];
    }
    return prefix;
  }

  // Map Open Food Facts category tags to our category ids.
  function deriveCategory(tags) {
    var s = (tags || []).join(' ').toLowerCase();
    var rules = [
      ['dairy', ['dairies', 'dairy', 'milk', 'cheese', 'yogurt', 'egg']],
      ['meat', ['meat', 'fish', 'seafood', 'poultry', 'chicken', 'beef']],
      ['frozen', ['frozen']],
      ['drinks', ['beverage', 'drink', 'water', 'soda', 'juice', 'coffee', 'tea']],
      ['snacks', ['snack', 'chocolate', 'biscuit', 'confection', 'candy', 'sweet', 'chips', 'crisp']],
      ['bakery', ['bread', 'bakery', 'pastr', 'viennoiser']],
      ['fruit', ['fruit']],
      ['produce', ['vegetable', 'legume', 'salad']],
      ['dry', ['canned', 'tinned', 'cereal', 'pasta', 'rice', 'grocer', 'flour']],
      ['condiments', ['sauce', 'condiment', 'spice', 'seasoning', 'oil']],
    ];
    for (var i = 0; i < rules.length; i++) {
      var kws = rules[i][1];
      for (var j = 0; j < kws.length; j++) {
        if (s.indexOf(kws[j]) !== -1) return rules[i][0];
      }
    }
    return 'other';
  }

  function specificCategoryFromName(name){
    var text=Home.normalize(name).replace(/[־–-]/g,' ').replace(/\s+/g,' ').trim();
    if(/משחת שיניים|מברשת שיניים|toothpaste|toothbrush|dental floss/.test(text))return 'dental';
    if(/שמפו|מרכך שיער|shampoo|hair conditioner/.test(text))return 'hair';
    if(/אבקת כביסה|נוזל כביסה|מרכך כביסה|laundry/.test(text))return 'laundry';
    if(/מדיח|dishwash/.test(text))return 'dishwashing';
    if(/נייר טואלט|toilet paper/.test(text))return 'paper';
    if(/גליד[הת]|גלידות|ice cream|ארטיק|שלגון|קפוא|frozen/.test(text))return 'frozen';
    if(/חלב שוקולד|(?:^|\s)שוקו(?:\s|$)|chocolate milk/.test(text))return 'dairy';
    if(/קרקרים?|קרקר|crackers?|צ[׳']?יפס|chips|popcorn|פופקורן|פסק זמן|פסקזמן|pesek\s*zman|time out|במבה|ביסלי|ופל|וופל|ביסקוויט|סוכריות|סוכריה|wafer|biscuit|candy|crisps|snack/.test(text))return 'snacks';
    if(/פסטה|אטריות|רביולי|אנלוטי|pasta|noodles|ravioli|tortellini/.test(text))return 'pasta';
    if(/עוגת גבינה|cheesecake|cheese cake/.test(text))return 'bakery';
    if(/גבינ[הת]|גבינות|פרמזן|פרמזאן|parmesan|parmigiano|grana padano|סימפוניה|symphonia|symphony|קוטג|לבנה|יוגורט|יוגורטים|חמאה|שמנת|cream cheese|cheese|yog[hu]?urt|cottage|butter/.test(text))return 'dairy';
    if(/שוקולד|chocolate/.test(text))return 'snacks';
    if(/(?:^|\s)חלב(?:\s|$)|(?:^|\s)milk(?:\s|$)|ביצים|eggs/.test(text))return 'dairy';
    if(/(?:^|\s)אורז(?:\s|$)|rice|עדשים|lentils/.test(text))return 'grains';
    if(/פסטה|אטריות|pasta|noodles/.test(text))return 'pasta';
    return 'other';
  }
  function categoryFromProductName(name){
    var inferred=specificCategoryFromName(name);
    if(inferred!=='other')return inferred;
    var match=foodMatch(name);return match?match.category:'other';
  }
  function refineScannedProduct(product){
    var refined=Object.assign({},product),before=refined.categoryId||'other';
    refined.packageSize=refined.packageSize||Home.packageSize(refined.size);
    var inferred=specificCategoryFromName([refined.he,refined.name,refined.nameHe,refined.nameEn].filter(Boolean).join(' '));
    if(before==='other'&&inferred!=='other'){
      refined.categoryId=inferred;
      // Old scan caches saved a generic Pantry fallback without provenance.
      if(refined.locationSource!=='user'&&(!refined.location||refined.location==='Pantry')){
        refined.location=Home.scanLocation(Object.assign({},refined,{location:null}));
      }
    }
    return refined;
  }

  // ---- tiny DOM helper ----
  function h(tag, attrs) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null) return;
      if(typeof v==='boolean'&&k.indexOf('aria-')!==0&&k.indexOf('data-')!==0){if(v)el.setAttribute(k,'');return;}
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function')
        el.addEventListener(k.slice(2).toLowerCase(), v);
      else el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null) continue;
      var list = Array.isArray(c) ? c : [c];
      list.forEach(function (child) {
        if (child == null) return;
        el.appendChild(
          typeof child === 'string' ? document.createTextNode(child) : child
        );
      });
    }
    return el;
  }

  function productCount(n){return n===1?'מוצר אחד':n+' מוצרים';}

  function formatQty(n) {
    return Number.isInteger(n) ? String(n) : new Intl.NumberFormat('he-IL',{useGrouping:false,maximumFractionDigits:6}).format(n);
  }

  // ---- Image pipeline (on-device compression, WebP-preferred, deduped) ----
  // Two resolutions are produced per image: a FULL variant for detail/edit and
  // a small THUMB variant for lists/cards. Encoding prefers WebP when the
  // browser supports it (much smaller than JPEG at equal quality) and falls
  // back to JPEG otherwise. Nothing leaves the device.
  var IMG_FULL_MAX = 1280; // long-edge px for detail/edit resolution
  var IMG_THUMB_MAX = 320; // long-edge px for list/card resolution

  // Feature-detect WebP canvas export once and cache the result.
  var _webpOk = null;
  function webpSupported() {
    if (_webpOk !== null) return _webpOk;
    try {
      var c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      _webpOk = c.toDataURL('image/webp').indexOf('data:image/webp') === 0;
    } catch (e) {
      _webpOk = false;
    }
    return _webpOk;
  }

  function encodeCanvas(canvas, quality) {
    if (webpSupported()) {
      var w = canvas.toDataURL('image/webp', quality);
      if (w.indexOf('data:image/webp') === 0) return w;
    }
    return canvas.toDataURL('image/jpeg', quality);
  }

  function scaleToCanvas(img, max) {
    var scale = Math.min(1, max / Math.max(img.width, img.height));
    var w = Math.max(1, Math.round(img.width * scale));
    var hgt = Math.max(1, Math.round(img.height * scale));
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = hgt;
    var context=canvas.getContext('2d');context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';context.drawImage(img, 0, 0, w, hgt);
    return canvas;
  }

  // Produce { full, thumb } data URLs from a loaded <img>. Returns null on error.
  function variantsFromImage(img) {
    try {
      return {
        full: encodeCanvas(scaleToCanvas(img, IMG_FULL_MAX), 0.9),
        thumb: encodeCanvas(scaleToCanvas(img, IMG_THUMB_MAX), 0.88),
      };
    } catch (e) {
      return null;
    }
  }

  // Compress an uploaded File/Blob entirely on-device. Calls cb({full,thumb})
  // on success or cb(null) on any failure.
  function processImage(file, cb) {
    var reader = new FileReader();
    reader.onerror = function () {
      cb(null);
    };
    reader.onload = function () {
      var img = new Image();
      img.onerror = function () {
        cb(null);
      };
      img.onload = function () {
        cb(variantsFromImage(img));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  // Derive { full, thumb } from an existing data URL (used by the OFF/scanner
  // paths and the one-time inline-image migration). cb(null) on failure.
  function variantsFromDataUrl(dataUrl, cb) {
    if (!dataUrl) return cb(null);
    var img = new Image();
    img.onerror = function () {
      cb(null);
    };
    img.onload = function () {
      cb(variantsFromImage(img));
    };
    img.src = dataUrl;
  }

  // ---- Content-hash image de-duplication (per-user, shared image store) ----
  // Images are keyed by the SHA-256 of their full data URL, so an identical
  // photo used by many items is stored exactly once (dedup-on-write). Items
  // reference an image via item.imageHash. An in-memory map mirrors the store
  // so cards/lists render synchronously without per-item async reads.
  var imageMap = {}; // hash -> { hash, full, thumb }

  function sha256Hex(str) {
    try {
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        var bytes = new TextEncoder().encode(str);
        return window.crypto.subtle
          .digest('SHA-256', bytes)
          .then(function (buf) {
            var arr = Array.prototype.slice.call(new Uint8Array(buf));
            return arr
              .map(function (b) {
                return b.toString(16).padStart(2, '0');
              })
              .join('');
          });
      }
    } catch (e) {}
    // Deterministic non-crypto fallback (still fine for dedup keying).
    var h = 5381;
    var i = str.length;
    while (i) h = (h * 33) ^ str.charCodeAt(--i);
    return Promise.resolve('f' + (h >>> 0).toString(16));
  }

  // Store a { full, thumb } pair de-duplicated by content hash; return the hash.
  function storeImagePair(pair) {
    if (!pair || !pair.full) return Promise.resolve(null);
    return sha256Hex(pair.full).then(function (hash) {
      if (imageMap[hash]) return hash; // already stored (dedup-on-write)
      var rec = { hash: hash, full: pair.full, thumb: pair.thumb || pair.full };
      return window.PantryDB.putImage(rec).then(function (saved) {
        if (!saved) throw new Error('image-storage');
        imageMap[hash] = rec;
        return hash;
      });
    });
  }

  // Persist an image given only a FULL data URL: derive a thumb, then dedup.
  function persistFullImage(full) {
    if (!full) return Promise.resolve(null);
    return new Promise(function (resolve, reject) {
      variantsFromDataUrl(full, function (pair) {
        if (!pair) return resolve(null);
        storeImagePair(pair).then(resolve, reject);
      });
    });
  }

  // Release an image when no remaining item references it (refcount-by-scan GC).
  function releaseImage(hash) {
    if (!hash) return Promise.resolve();
    var stillUsed = items.concat(shoppingItems||[]).some(function (it) {
      return it.imageHash === hash;
    });
    if (stillUsed) return Promise.resolve();
    return window.PantryDB.getAllBarcodes().then(function(catalog){
      if(catalog.some(function(product){return product.imageHash===hash;}))return;
      return window.PantryDB.deleteImage(hash).then(function(){delete imageMap[hash];});
    });
  }

  // Resolve display sources for an item: hashed store first, then any legacy
  // inline image (pre-migration / scanner-session entries that carry .image).
  function fullImageFor(item) {
    if (!item) return null;
    if (item.imageHash && imageMap[item.imageHash])
      return imageMap[item.imageHash].full;
    return item.image || null;
  }
  function thumbImageFor(item) {
    if (!item) return null;
    if (item.imageHash && imageMap[item.imageHash]) {
      var r = imageMap[item.imageHash];
      return r.thumb || r.full;
    }
    return item.image || item.imageUrl || null;
  }

  // One-time migration: move any legacy inline item.image into the deduped
  // image store, set item.imageHash, and drop the inline copy. Per-user flag,
  // idempotent, and safe if interrupted (re-runs only over items still inline).
  function migrateInlineImages() {
    var uid = window.CurrentUser && window.CurrentUser.id();
    if (!uid) return Promise.resolve();
    var FLAG = 'pantry.imgmig.v1.' + uid;
    try {
      if (localStorage.getItem(FLAG)) return Promise.resolve();
    } catch (e) {}
    var pending = items.filter(function (i) {
      return i.image && !i.imageHash;
    });
    if (!pending.length) {
      try {
        localStorage.setItem(FLAG, '1');
      } catch (e) {}
      return Promise.resolve();
    }
    var chain = Promise.resolve(), incomplete = false;
    pending.forEach(function (it) {
      chain = chain.then(function () {
        return persistFullImage(it.image).then(function (hash) {
          // Keep the original untouched until both image and item writes succeed.
          if (!hash) { incomplete = true; return; }
          var updated=Object.assign({},it,{imageHash:hash,image:null});
          return window.PantryDB.put(updated).then(function(){Object.assign(it,updated);});
        }).catch(function(){incomplete=true;});
      });
    });
    return chain.then(function () {
      if (incomplete) return;
      try {
        localStorage.setItem(FLAG, '1');
      } catch (e) {}
    });
  }

  // One-time migration: give legacy single-`name` items a bilingual pair.
  // Detects the language of the existing name, fills that side, and best-effort
  // enriches the other side from the bundled foods catalog. The legacy `name`
  // is always preserved (render fallback), so this is loss-free. Per-user flag,
  // idempotent, and interrupt-safe (only re-processes items still missing both
  // localized names).
  function migrateItemNames() {
    var uid = window.CurrentUser && window.CurrentUser.id();
    if (!uid) return Promise.resolve();
    var FLAG = 'pantry.namemig.v1.' + uid;
    try {
      if (localStorage.getItem(FLAG)) return Promise.resolve();
    } catch (e) {}
    var pending = items.filter(function (i) {
      return !i.nameEn && !i.nameHe && i.name;
    });
    if (!pending.length) {
      try {
        localStorage.setItem(FLAG, '1');
      } catch (e) {}
      return Promise.resolve();
    }
    var chain = Promise.resolve();
    pending.forEach(function (it) {
      chain = chain.then(function () {
        var resolved = resolveNames(it.name, null, null);
        // Never blank out the legacy name; only add the localized fields.
        it.nameEn = resolved.nameEn;
        it.nameHe = resolved.nameHe;
        return window.PantryDB.put(it);
      });
    });
    return chain.then(function () {
      try {
        localStorage.setItem(FLAG, '1');
      } catch (e) {}
    });
  }

  // ---- Lazy scanner library loader (ZXing, ~336KB) ----
  // Loaded only on first scanner open — kept off the startup/parse path. The
  // service worker precaches vendor/zxing.min.js, so this resolves from cache
  // offline too. Debounced via a single shared promise so it loads once.
  var zxingPromise = null;
  function loadZXing() {
    if (typeof ZXing !== 'undefined') return Promise.resolve(ZXing);
    if (zxingPromise) return zxingPromise;
    zxingPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = './vendor/zxing.min.js';
      s.async = true;
      s.onload = function () {
        if (typeof ZXing !== 'undefined') resolve(ZXing);
        else {
          zxingPromise = null;
          reject(new Error('ZXing unavailable after load'));
        }
      };
      s.onerror = function () {
        zxingPromise = null; // allow a retry on the next scanner open
        reject(new Error('Failed to load scanner library'));
      };
      document.head.appendChild(s);
    });
    return zxingPromise;
  }

  // ---- Reusable form controls (shared by add/edit form + scanner dialogs) ----

  // On-device photo control. `state` is mutated in place (state.imageFull /
  // state.imageThumb); the placeholder falls back to state.emoji or category.
  var cameraConstraintQueues=new WeakMap();
  function updateCameraConstraints(track,changes){
    var previous=cameraConstraintQueues.get(track)||Promise.resolve();
    var work=previous.catch(function(){}).then(function(){
      if(track.readyState==='ended')throw new Error('camera-ended');
      var constraints=track.getConstraints?Object.assign({},track.getConstraints()):{};
      var keys=changes.reduce(function(all,change){return all.concat(Object.keys(change));},[]);
      keys.forEach(function(key){delete constraints[key];});
      constraints.advanced=(constraints.advanced||[]).map(function(entry){var out=Object.assign({},entry);keys.forEach(function(key){delete out[key];});return out;}).filter(function(entry){return Object.keys(entry).length;}).concat(changes);
      return track.applyConstraints(constraints);
    });
    cameraConstraintQueues.set(track,work);
    function done(){if(cameraConstraintQueues.get(track)===work)cameraConstraintQueues.delete(track);}
    work.then(done,done);return work;
  }
  function cameraTorch(status){
    var track=null,on=false,busy=false,available=false,knownSupport=false,generation=0;
    var label=h('span',{text:'פלאש כבוי'});
    var button=h('button',{type:'button',class:'btn ghost camera-torch',hidden:true,'aria-pressed':'false','aria-label':'הפעלת פלאש',onclick:function(){
      if(!track||busy||!available)return;
      var active=track,version=generation,wanted=!on;busy=true;button.disabled=true;
      updateCameraConstraints(active,[{torch:wanted}]).then(function(){
        if(track!==active||generation!==version)return;
        var settings=active.getSettings?active.getSettings():{};
        if(typeof settings.torch!=='boolean'&&!knownSupport){available=false;throw new Error('torch-not-supported');}
        on=typeof settings.torch==='boolean'?settings.torch:wanted;
        if(on!==wanted){available=false;throw new Error('torch-not-applied');}
      }).catch(function(){if(track===active&&generation===version)status.textContent='לא ניתן לשנות את הפלאש במצלמה הזאת.';}).then(function(){
        if(track!==active||generation!==version)return;
        busy=false;render();
      });
    }},uiIcon('flash'),label);
    function render(){button.disabled=busy||!available;button.setAttribute('aria-pressed',String(on));button.setAttribute('aria-label',available?(on?'כיבוי פלאש':'הפעלת פלאש'):'פלאש לא זמין במצלמה הזאת');label.textContent=available?(on?'פלאש פעיל':'פלאש כבוי'):'פלאש לא זמין';button.title=available?'':'הדפדפן לא מאפשר להפעיל פלאש במצלמה הזאת';}
    function attach(next){
      generation++;track=next;busy=false;on=false;var caps={};
      try{caps=track&&track.getCapabilities?track.getCapabilities():{};}catch(error){}
      knownSupport=caps.torch===true||Array.isArray(caps.torch)&&caps.torch.indexOf(true)>=0;
      available=!!(track&&track.applyConstraints&&(knownSupport||caps.torch===undefined));
      button.hidden=!track;
      if(available){try{on=!!track.getSettings().torch;}catch(error){}}render();
    }
    return {button:button,attach:attach,detach:function(){attach(null);}};
  }

  function captureProductPhoto(onCapture,onFallback){
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){onFallback();return;}
    var stream=null,closed=false;
    var video=h('video',{autoplay:true,muted:true,playsinline:true,class:'product-camera-video'});video.muted=true;video.playsInline=true;
    var status=h('p',{class:'settings-help',role:'status',text:''});
    var torch=cameraTorch(status);
    function close(){closed=true;torch.detach();if(stream)stream.getTracks().forEach(function(track){track.stop();});video.srcObject=null;overlay.remove();}
    var capture=h('button',{type:'button',class:'btn save',text:'צילום',disabled:true,onclick:function(){
      if(!video.videoWidth||!video.videoHeight)return;
      var size=Math.min(video.videoWidth,video.videoHeight),canvas=document.createElement('canvas');
      canvas.width=canvas.height=Math.min(size,1280);
      var ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
      ctx.drawImage(video,(video.videoWidth-size)/2,(video.videoHeight-size)/2,size,size,0,0,canvas.width,canvas.height);
      var pair=variantsFromImage(canvas);if(!pair){status.textContent='הצילום נכשל. נסו שוב.';return;}
      close();onCapture(pair);
    }});
    var overlay=h('div',{class:'overlay center product-camera-overlay'},h('div',{class:'dialog product-camera-dialog',role:'dialog','aria-modal':'true','aria-label':'צילום מוצר'},
      h('h2',{text:'צילום מוצר'}),h('div',{class:'product-camera-square'},video),h('div',{class:'product-camera-tools'},torch.button),status,
      h('div',{class:'actions'},capture,h('button',{type:'button',class:'btn cancel',text:'ביטול',onclick:close}))));
    overlay.addEventListener('keydown',function(event){if(event.key==='Escape'){event.stopPropagation();close();}});
    video.addEventListener('loadeddata',function(){if(!closed)capture.disabled=false;});
    document.body.appendChild(overlay);
    navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}}).then(function(result){
      if(closed){result.getTracks().forEach(function(track){track.stop();});return;}
      stream=result;video.srcObject=result;
      var track=result.getVideoTracks()[0],caps=track.getCapabilities?track.getCapabilities():{};
      if(caps.focusMode&&caps.focusMode.indexOf('continuous')>=0)updateCameraConstraints(track,[{focusMode:'continuous'}]).catch(function(){});
      video.play().then(function(){if(!closed)torch.attach(track);}).catch(function(){if(!closed)status.textContent='לא ניתן להציג את המצלמה. נסו לפתוח אותה מחדש.';});
    }).catch(function(error){if(!closed)status.textContent=t('scan.'+window.HomeBarcode.cameraErrorKey(error));});
  }

  function photoControl(state) {
    var fileInput = h('input', { class: 'photo-file', type: 'file', accept: 'image/*' });
    var cameraInput=h('input',{class:'photo-file',type:'file',accept:'image/*',capture:'environment','aria-label':'צילום תמונת מוצר'});
    var inputs=h('div',{hidden:true},fileInput,cameraInput);
    var row = h('div', { class: 'photo-row' });
    function render() {
      row.innerHTML = '';
      var preview = state.imageFull || state.imageThumb || state.imageUrl;
      var tile = preview
        ? h(
            'div',
            { class: 'photo-preview has-img' },
            h('img', { class: 'thumb-img loaded', src: preview, alt: '' })
          )
        : h(
            'div',
            { class: 'photo-preview' },
            h('span', { text: state.emoji || categoryEmoji(state.categoryId) })
          );
      var addBtn = h(
        'button',
        { class: 'btn ghost', type: 'button', onclick: function () { fileInput.click(); } },
        preview?t('form.changePhoto'):'בחירת תמונה'
      );
      var rm = preview
        ? h(
            'button',
            {
              class: 'btn ghost danger',
              type: 'button',
              onclick: function () { state.photoRevision=(state.photoRevision||0)+1;state.imageUrl=null;state.imageFull = null; state.imageThumb = null; render(); },
            },
            t('form.removePhoto')
          )
        : null;
      row.appendChild(tile);
      var cameraBtn=h('button',{class:'btn ghost',type:'button',text:'צילום',onclick:function(){captureProductPhoto(function(pair){state.photoRevision=(state.photoRevision||0)+1;state.imageUrl=null;state.imageFull=pair.full;state.imageThumb=pair.thumb;render();},function(){cameraInput.click();});}});
      row.appendChild(h('div', { class: 'photo-actions' }, cameraBtn,addBtn, rm));
    }
    function readPhoto(input) {
      var f = input.files && input.files[0];
      if (!f) return;
      processImage(f, function (pair) {
        if (pair) { state.photoRevision=(state.photoRevision||0)+1;state.imageUrl=null;state.imageFull=pair.full;state.imageThumb=pair.thumb;render(); }
        else showToast(t('form.imageError'));
        input.value = '';
      });
    }
    fileInput.addEventListener('change',function(){readPhoto(fileInput);});
    cameraInput.addEventListener('change',function(){readPhoto(cameraInput);});
    render();
    return { row: row, input: inputs, render: render };
  }

  // A min-1 quantity stepper bound to get/set accessors.
  function stepperBox(get, set) {
    var val = h('span', { class: 'qty', text: formatQty(get()) });
    function upd() { val.textContent = formatQty(get()); }
    return h(
      'div',
      { class: 'qty-box' },
      h(
        'div',
        { class: 'stepper' },
        h('button', { class: 'step-btn', type: 'button', onclick: function () { set(Math.max(1, get() - 1)); upd(); } }, '−'),
        h('div', { class: 'step-value' }, val),
        h('button', { class: 'step-btn primary', type: 'button', onclick: function () { set(get() + 1); upd(); } }, '+')
      )
    );
  }

  // Category selection chips bound to get/set accessors.
  function categoryChips(get, set) {
    var chips = h('div', { class: 'chips' });
    CATEGORIES.forEach(function (cat) {
      chips.appendChild(
        h(
          'button',
          {
            class: 'chip' + (get() === cat.id ? ' active' : ''),
            type: 'button',
            onclick: function () {
              set(cat.id);
              Array.prototype.forEach.call(chips.children, function (c, idx) {
                c.className = 'chip' + (CATEGORIES[idx].id === cat.id ? ' active' : '');
              });
            },
          },
          h('span', { text: cat.emoji }),
          h('span', { text: t('categories.' + cat.id) })
        )
      );
    });
    return chips;
  }

  // Unit selection chips bound to get/set accessors.
  function unitChipsBox(get, set) {
    var chips = h('div', { class: 'chips' });
    UNITS.forEach(function (u) {
      chips.appendChild(
        h(
          'button',
          {
            class: 'chip unit' + (get() === u ? ' active' : ''),
            type: 'button',
            onclick: function () {
              set(u);
              Array.prototype.forEach.call(chips.children, function (c, idx) {
                c.className = 'chip unit' + (UNITS[idx] === u ? ' active' : '');
              });
            },
          },
          t('units.' + u)
        )
      );
    });
    return chips;
  }

  // ---- State ----
  var items = [];
  // Shopping List — a SEPARATE model (shopping_list_items), NOT derived from
  // inventory. Held in its own in-memory array and persisted via PantryDB
  // shopping CRUD. Inventory (`items`) and this list never share write paths.
  var shoppingItems = [];
  var root;

  // True only in a real browser DOM. Lets data-layer actions (add/purchase/
  // remove shopping) run in a headless test harness without a DOM by making
  // the UI-refresh calls safely no-op.
  function hasDOM() {
    return typeof document !== 'undefined' && typeof document.getElementById === 'function';
  }

  function load() {
    return window.PantryDB.getAll()
      .then(function (arr) {
        // Normalize legacy records that predate desiredAmount.
        items = arr.map(function (i) {
          if (typeof i.desiredAmount !== 'number') i.desiredAmount = 0;
          if (typeof i.image === 'undefined') i.image = null; // migrate legacy
          return window.HomePackages?window.HomePackages.normalize(i):i;
        });
      })
      .then(function () {
        // Load this user's Shopping List (independent store, per-user scoped).
        return window.PantryDB.getAllShopping();
      })
      .then(function (shop) {
        return reconcileShopping(shop || []).then(function(rows){shoppingItems=rows;});
      })
      .then(function () {
        // Backfill photos taken before barcode photo retention was introduced.
        return items.reduce(function(chain,item){return chain.then(function(){return window.PantryDB.rememberBarcodePhoto(item);});},Promise.resolve()).then(function(){return window.PantryDB.getAllImages();});
      })
      .then(function (imgs) {
        imageMap = {};
        (imgs || []).forEach(function (r) {
          if (r && r.hash) imageMap[r.hash] = r;
        });
      });
  }

  // ================= Monthly restock tracking =================
  // A lightweight per-month log keyed by YYYY-MM:
  //   restocked = sum of quantity increases (stepper +, restock +, new items)
  //   consumed  = sum of quantity decreases (stepper -)
  //   shortfall = snapshot of items below their desired amount (par level)
  function ym(date) {
    var d = date || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function monthEntry(log, key) {
    if (!log[key]) log[key] = { restocked: 0, consumed: 0, shortfall: [] };
    if (typeof log[key].restocked !== 'number') log[key].restocked = 0;
    if (typeof log[key].consumed !== 'number') log[key].consumed = 0;
    if (!Array.isArray(log[key].shortfall)) log[key].shortfall = [];
    return log[key];
  }
  // Prices are stored as integer agorot; historical purchase snapshots do not
  // change when stock is consumed, an item is deleted, or its price is edited.
  function parseUnitPrice(value) {
    var text = String(value == null ? '' : value).trim().replace(',', '.');
    if (!text) return null;
    if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new Error('invalid price');
    var parts = text.split('.');
    var result = Number(parts[0]) * 100 + Number(((parts[1] || '') + '00').slice(0,2));
    if (!Number.isSafeInteger(result)) throw new Error('invalid price');
    return result;
  }
  function priceText(value) {
    return Number.isSafeInteger(value) && value >= 0 ? (value / 100).toFixed(2) : '';
  }
  function formatMoney(agorot) {
    return new Intl.NumberFormat('he-IL', {style:'currency',currency:'ILS'}).format(agorot / 100);
  }
  function purchaseAmount(quantity,unitPrice){return Home.purchaseAmount(quantity,unitPrice);}
  function recordExpense(item, quantity) {
    var amount = purchaseAmount(quantity, item.unitPriceAgorot);
    if (amount === null) return null;
    var log = window.PantryDB.getMonthlyLog();
    var month = monthEntry(log, ym());
    if (!Array.isArray(month.expenses)) month.expenses = [];
    var entry = {
      id:'purchase_' + Date.now().toString(36) + Math.random().toString(36).slice(2),
      at:new Date().toISOString(), itemId:item.id, name:itemName(item),
      location:item.location, quantity:quantity, unit:item.unit,
      unitPriceAgorot:item.unitPriceAgorot, amountAgorot:amount
    };
    month.expenses.push(entry);
    if (window.PantryDB.setMonthlyLog(log) === false) {
      showToast('המלאי נשמר, אך אין מקום לשמור את ההוצאה במכשיר.');
      return null;
    }
    return entry.id;
  }
  function undoExpense(id) {
    if (!id) return;
    var log = window.PantryDB.getMonthlyLog();
    Object.keys(log).forEach(function(key){
      if (Array.isArray(log[key].expenses)) log[key].expenses = log[key].expenses.filter(function(e){return e.id !== id;});
    });
    window.PantryDB.setMonthlyLog(log);
  }
  function expenseTotal(entries) {
    return (entries || []).reduce(function(total, entry){
      return total + (Number.isSafeInteger(entry.amountAgorot) && entry.amountAgorot >= 0 ? entry.amountAgorot : 0);
    },0);
  }
  function priceField(initial, getQuantity, estimateLabel) {
    var wrap = h('div',{class:'price-field'});
    var input = h('input',{class:'input price-input',type:'text',inputmode:'decimal',dir:'ltr',
      'aria-label':'מחיר ליחידה בשקלים',placeholder:'0.00',value:priceText(initial)});
    var total = h('p',{class:'price-preview','aria-live':'polite'});
    function update() {
      try {
        var price = parseUnitPrice(input.value);
        var amount = purchaseAmount(getQuantity(),price);
        total.textContent = amount === null || getQuantity() <= 0 ? '' : (estimateLabel || 'הוצאה עבור התוספת למלאי') + ': ' + formatMoney(amount);
        input.removeAttribute('aria-invalid');
      } catch(e) {total.textContent='הזינו מחיר מאפס ומעלה, עם עד שתי ספרות אחרי הנקודה.';}
    }
    input.addEventListener('input',update);
    wrap.appendChild(h('label',{class:'field-label'},'מחיר ליחידה (₪)', input));
    wrap.appendChild(total);
    update();
    return {element:wrap,input:input,update:update,read:function(){
      try {return parseUnitPrice(input.value);} catch(e){input.setAttribute('aria-invalid','true');input.focus();throw e;}
    }};
  }

  function recordDelta(delta) {
    if (!delta) return;
    var log = window.PantryDB.getMonthlyLog();
    var e = monthEntry(log, ym());
    if (delta > 0) e.restocked += delta;
    else e.consumed += -delta;
    window.PantryDB.setMonthlyLog(log);
  }
  function computeShortfall(src) {
    return (src || items)
      .filter(function (i) {
        return (i.desiredAmount || 0) > 0 && i.quantity < i.desiredAmount;
      })
      .map(function (i) {
        return {
          id: i.id,
          name: i.name,
          // Snapshot both names so past months render correctly in either
          // language even after the item is edited or removed.
          nameEn: i.nameEn || null,
          nameHe: i.nameHe || null,
          emoji: itemEmoji(i),
          missing: i.desiredAmount - i.quantity,
          have: i.quantity,
          target: i.desiredAmount,
        };
      });
  }
  function recomputeShortfall() {
    var log = window.PantryDB.getMonthlyLog();
    var e = monthEntry(log, ym());
    e.shortfall = computeShortfall();
    window.PantryDB.setMonthlyLog(log);
  }

  // Targeted-render caches: the DOM node per item id + the "To restock" section
  // container. A quantity change updates only the affected card (O(1)) and
  // rebuilds just the restock section (O(shortfall)) instead of re-rendering
  // the entire list (O(n)) on every tap.
  var cardRefs = {};

  // ---- Responsive layout / shared Shopping List ----
  // The Shopping List is its OWN editable model (shoppingItems, backed by the
  // PantryDB `shopping` store) — NOT derived from inventory. The inventory
  // "To restock" (computeShortfall) is surfaced only as optional SUGGESTIONS
  // with an explicit "add to shopping list" action. It is rendered by ONE
  // shared renderer (renderShoppingList) used in two modes:
  //   - 'sidebar' : desktop side panel next to inventory (>= BREAKPOINT)
  //   - 'page'    : mobile dedicated full-width page (< BREAKPOINT)
  // Only one instance is ever mounted at a time (tracked by shoppingListEl).
  var BREAKPOINT = 1024;
  var mqWide = null; // cached MediaQueryList
  var shoppingListEl = null; // the currently-mounted shared list container
  var shoppingListMode = null; // 'sidebar' | 'page'
  var currentView = 'inventory'; // mobile page selection ('inventory'|'shopping')
  var SHOP_COLLAPSE_KEY = 'pantry.shoppingPanel.collapsed';

  // Pure breakpoint mapping (space-based, no user-agent sniffing) — testable.
  function layoutModeForWidth(w) {
    return w >= BREAKPOINT ? 'sidebar' : 'page';
  }
  function isWide() {
    if (!mqWide && typeof window.matchMedia === 'function') {
      mqWide = window.matchMedia('(min-width: ' + BREAKPOINT + 'px)');
    }
    return mqWide ? mqWide.matches : false;
  }
  function shopCollapsed() {
    try {
      return localStorage.getItem(SHOP_COLLAPSE_KEY) === '1';
    } catch (e) {
      return false;
    }
  }
  function setShopCollapsed(v) {
    try {
      localStorage.setItem(SHOP_COLLAPSE_KEY, v ? '1' : '0');
    } catch (e) {}
  }

  // ---- Shopping List model helpers (independent of inventory) ----
  // Normalized identity used to (a) coalesce duplicate shopping entries and
  // (b) match a purchased shopping item to an inventory item. Never writes.
  function normName(s) {
    return String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
  }
  var shoppingNameAliases=null;
  function shopKey(rec) {
    if(!shoppingNameAliases){
      shoppingNameAliases=Object.create(null);
      FOODS.forEach(function(food){var canonical=Home.nameKey(food.he||food.name);[food.name,food.he].concat(food.aliases||[]).forEach(function(alias){var key=Home.nameKey(alias);if(key&&!shoppingNameAliases[key])shoppingNameAliases[key]=canonical;});});
    }
    var key=Home.nameKey(rec&&(rec.nameHe||rec.name||rec.nameEn));
    return shoppingNameAliases[key]||key;
  }
  // Keep a durable receipt before removing duplicates so an interrupted cleanup
  // or an older synced copy cannot add its quantity a second time.
  function reconcileShopping(rows){
    var groups=Object.create(null),result=[],jobs=[];
    rows.slice().sort(function(a,b){return String(a.id).localeCompare(String(b.id));}).forEach(function(row){
      var key=shopKey(row)+'|'+(row.unit||'pcs');
      if(row.purchased||!shopKey(row)){result.push(row);return;}
      (groups[key]||(groups[key]=[])).push(row);
    });
    Object.keys(groups).forEach(function(key){
      var group=groups[key];if(group.length===1){result.push(group[0]);return;}
      // Prefer an existing merge receipt over a reappearing source record.
      group.sort(function(a,b){return (b.mergedShoppingIds||[]).length-(a.mergedShoppingIds||[]).length||String(a.id).localeCompare(String(b.id));});
      var merged=Object.assign({},group[0]),seen=new Set([merged.id].concat(merged.mergedShoppingIds||[])),notes=[merged.note].filter(Boolean);
      group.slice(1).forEach(function(row){
        if(!seen.has(row.id))merged.quantity=(Number(merged.quantity)||1)+(Number(row.quantity)||1);
        seen.add(row.id);(row.mergedShoppingIds||[]).forEach(function(id){seen.add(id);});
        ['imageHash','nameHe','nameEn','barcode','packageSize','unitPriceAgorot'].forEach(function(field){if(merged[field]==null&&row[field]!=null)merged[field]=row[field];});
        if((!merged.categoryId||merged.categoryId==='other')&&row.categoryId)merged.categoryId=row.categoryId;
        if(row.note&&notes.indexOf(row.note)<0)notes.push(row.note);
      });
      merged.note=notes.join(' · ')||null;merged.mergedShoppingIds=Array.from(seen).filter(function(id){return id!==merged.id;}).sort();delete merged.stockReviewKeep;
      result.push(merged);
      jobs.push(function(){return window.PantryDB.putShopping(merged).then(function(){return group.slice(1).reduce(function(chain,row){return chain.then(function(){return window.PantryDB.removeShopping(row.id);});},Promise.resolve());});});
    });
    return jobs.reduce(function(chain,job){return chain.then(job);},Promise.resolve()).then(function(){return result;});
  }
  var shoppingWrites=Promise.resolve();
  function queueShoppingWrite(task){var run=shoppingWrites.catch(function(){}).then(task);shoppingWrites=run;return run;}
  function activeShopping() {
    var sources=Object.create(null);
    items.forEach(function(item){var key=shopKey(item)+'|'+(item.unit||'pcs');if(!sources[key])sources[key]=item;});
    return shoppingItems.filter(function(row){return !row.purchased;}).map(function(row){return {row:row,source:sources[shopKey(row)+'|'+(row.unit||'pcs')]||row};}).sort(function(a,b){return compareProducts(a.row,b.row,a.source,b.source);}).map(function(entry){return entry.row;});
  }
  function findActiveShoppingByKey(key,unit) {
    for (var i = 0; i < shoppingItems.length; i++) {
      if (!shoppingItems[i].purchased && shopKey(shoppingItems[i]) === key && (!unit || (shoppingItems[i].unit||'pcs')===unit)) return shoppingItems[i];
    }
    return null;
  }
  function findInventoryByKey(key,unit,rows) {
    rows=rows||items;
    for (var i = 0; i < rows.length; i++) {
      if (shopKey(rows[i]) === key && (!unit || (rows[i].unit||'pack')===unit)) return rows[i];
    }
    return null;
  }
  function upsertLocalShopping(rec) {
    var idx = shoppingItems.findIndex(function (x) { return x.id === rec.id; });
    if (idx >= 0) shoppingItems[idx] = rec; else shoppingItems.push(rec);
  }

  // Re-render the mounted Shopping List (sidebar or page) without touching data.
  function refreshShopping() {
    if(currentView==='shopping'){renderCurrentView();return;}
    if (shoppingListEl && shoppingListEl.parentNode) {
      renderShoppingList(shoppingListEl, shoppingListMode);
    } else {
      renderCurrentView();
    }
  }

  // ADD TO SHOPPING LIST — writes ONLY to the shopping store. Never creates or
  // modifies an inventory item. Adding an existing (active) entry bumps its
  // needed quantity instead of duplicating.
  function addToShoppingList(input) {
    return queueShoppingWrite(function(){return window.PantryDB.getAllShopping().then(reconcileShopping).then(function(rows){shoppingItems=rows;return addShoppingCommitted(input);});});
  }
  function addShoppingCommitted(input) {
    input = input || {};
    var qty = typeof input.quantity === 'number' && input.quantity > 0 ? input.quantity : 1;
    var key = shopKey(input);
    var existing = key ? findActiveShoppingByKey(key,input.unit||'pcs') : null;
    var rec;
    if (existing) {
      existing=Object.assign({},existing);
      existing.quantity = (typeof existing.quantity === 'number' ? existing.quantity : 0) + qty;
      if(Number.isSafeInteger(input.unitPriceAgorot)) existing.unitPriceAgorot=input.unitPriceAgorot;
      rec = existing;
    } else {
      rec = {
        name: (input.name || '').trim() || null,
        nameEn: (input.nameEn || '').trim() || null,
        nameHe: (input.nameHe || '').trim() || null,
        quantity: qty,
        unit: input.unit || 'pcs',
        categoryId: input.categoryId || 'other',
        unitPriceAgorot: Number.isSafeInteger(input.unitPriceAgorot) ? input.unitPriceAgorot : null,
        note: input.note || null,
        purchased: false,
      };
    }
    if(Object.prototype.hasOwnProperty.call(input,'imageHash'))rec.imageHash=input.imageHash;
    return window.PantryDB.putShopping(rec).then(function (saved) {
      upsertLocalShopping(saved);
      recomputeShortfall();
      refreshShopping();
      showToast(t('shopping.addedToList'));
      return saved;
    });
  }

  // Adjust a shopping item's NEEDED quantity (edits the shopping model only).
  function changeShoppingQty(shop, delta) {
    var next = (typeof shop.quantity === 'number' ? shop.quantity : 1) + delta;
    if (next < 1) next = 1;
    shop.quantity = next;
    window.PantryDB.putShopping(shop).then(function (saved) {
      upsertLocalShopping(saved);
      refreshShopping();
    });
  }

  // PURCHASE FLOW — the ONLY place the Shopping List affects inventory. Adds the
  // needed quantity to the matching inventory item (creating it if none exists),
  // then removes the shopping entry. Reversible via undo.
  var purchasesInFlight=Object.create(null);
  function reviewShoppingPurchase(shop,row,trigger){
    if(row.querySelector('.purchase-review'))return;
    var unit=t('units.'+(shop.unit||'pack'));
    var quantity=h('input',{class:'input',type:'number',min:0,step:'any',value:shop.quantity||1,'aria-label':'כמות שנקנתה'});
    var price=priceField(shop.unitPriceAgorot,function(){return Number(quantity.value);});
    var date=h('input',{class:'input',type:'date','aria-label':'תוקף הקנייה'});
    var error=h('p',{role:'alert',class:'editor-error'}),busy=false;
    function close(){if(!busy){var parent=form.closest('.shopping-row');var button=parent&&parent.querySelector('.shopping-buy');form.remove();if(button){button.setAttribute('aria-expanded','false');button.focus({preventScroll:true});}}}
    var confirm=h('button',{type:'button',class:'btn save',text:'נקנה — הוספה למלאי',onclick:function(){
      if(busy)return;var qty=Number(quantity.value),cost;
      if(!Number.isFinite(qty)||qty<=0){error.textContent='הזינו כמות חיובית.';return;}
      try{cost=price.read();}catch(e){return;}
      busy=true;confirm.disabled=true;
      purchaseShoppingItem(Object.assign({},shop,{quantity:qty,unitPriceAgorot:cost,expiryDate:date.value||null})).then(function(){busy=false;close();}).catch(function(){busy=false;confirm.disabled=false;error.textContent='הקנייה לא הושלמה. בדקו את המלאי לפני ניסיון נוסף.';});
    }});
    var form=h('section',{class:'purchase-review inline-purchase',id:'purchase-review-'+shop.id,'aria-label':'אישור קניית '+itemName(shop)},
      h('div',{class:'inline-purchase-fields'},
        h('label',{class:'editor-caption'},'כמות ('+unit+')',quantity),price.element,
        h('label',{class:'editor-caption'},'תאריך תפוגה',date)),
      error,h('div',{class:'actions'},confirm,h('button',{type:'button',class:'btn cancel',text:'ביטול',onclick:close})));
    form.addEventListener('keydown',function(event){if(event.key==='Escape')close();});
    trigger.setAttribute('aria-expanded','true');row.appendChild(form);form.scrollIntoView({block:'nearest'});
  }
  function purchaseShoppingItem(shop) {
    if(shop.purchased||shoppingDeletes[shop.id])return Promise.resolve();
    if(purchasesInFlight[shop.id])return purchasesInFlight[shop.id];
    var pending=completeShoppingPurchase(shop);
    purchasesInFlight[shop.id]=pending;
    pending.then(function(){delete purchasesInFlight[shop.id];},function(){
      delete purchasesInFlight[shop.id];refreshShopping();showToast('הקנייה לא הושלמה. בדקו את המלאי לפני ניסיון נוסף.');
    });
    return pending;
  }
  // Reverse only this purchase's surviving batch. Always read current stock:
  // later additions, consumption, photos, notes and price edits must survive.
  function reversePurchaseStock(transaction){
    return queueInventoryChange(transaction.after.id,async function(){
      var live=await window.PantryDB.getItem(transaction.after.id);
      if(!live)return;
      if(live.unit!==transaction.after.unit)throw new Error('purchase-unit-changed');
      if(transaction.createdNew&&JSON.stringify(live)===JSON.stringify(transaction.after)){
        await window.PantryDB.remove(live.id);return;
      }
      var next=window.HomePackages.normalize(live),removed=0;
      next.batches=next.batches.filter(function(batch){if(batch.id!==transaction.batchId)return true;removed+=batch.quantity;return false;});
      next.quantity=Math.max(0,next.quantity-removed);
      if(transaction.before){
        ['unitPriceAgorot','imageHash'].forEach(function(field){
          if(next[field]===transaction.after[field]){
            if(transaction.before[field]===undefined)delete next[field];else next[field]=transaction.before[field];
          }
        });
      }
      await window.PantryDB.put(window.HomePackages.normalize(next));
    });
  }
  function reversePurchaseCounter(month,quantity){
    var log=window.PantryDB.getMonthlyLog(),entry=monthEntry(log,month);
    entry.restocked=Math.max(0,entry.restocked-quantity);window.PantryDB.setMonthlyLog(log);
  }
  async function completeShoppingPurchase(shop) {
    if(!window.HomePackages)throw new Error('package-accounting-unavailable');
    var qty=typeof shop.quantity==='number'&&shop.quantity>0?shop.quantity:1;
    var unit=shop.unit||'pack',key=shopKey(shop);
    // The reviewed price is authoritative for this purchase. A blank price
    // preserves inventory pricing but never authorizes an expense at that price.
    var confirmedPrice=Number.isSafeInteger(shop.unitPriceAgorot)&&shop.unitPriceAgorot>=0?shop.unitPriceAgorot:null;
    items=await window.PantryDB.getAll();
    var inv=key?findInventoryByKey(key,unit):null;
    var transaction={before:null,after:null,createdNew:!inv,batchId:'purchase-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)};
    var expenseId=null,completed=false,counted=false,purchaseMonth=ym(),undoDone=false,undoPending=null;
    function addBatch(item){
      var next=window.HomePackages.normalize(item);
      next.batches.push({id:transaction.batchId,quantity:qty,expiryDate:shop.expiryDate||null});next.quantity+=qty;
      if(shop.imageHash)next.imageHash=shop.imageHash;
      if(confirmedPrice!==null)next.unitPriceAgorot=confirmedPrice;
      return window.HomePackages.normalize(next);
    }
    function reverseAccounting(){
      if(counted){reversePurchaseCounter(purchaseMonth,qty);counted=false;}
      undoExpense(expenseId);expenseId=null;
    }
    function undoPurchase(){
      if(undoDone)return Promise.resolve();if(undoPending)return undoPending;
      undoPending=reversePurchaseStock(transaction).then(async function(){
        reverseAccounting();
        var latest=(await window.PantryDB.getAllShopping()).find(function(row){return row.id===shop.id;});
        await window.PantryDB.putShopping(Object.assign({},latest||shop,{purchased:false,purchasedAt:null}));
        undoDone=true;await load();recomputeShortfall();refreshAfterMutation();
      }).catch(function(error){showToast('לא ניתן לבטל את הקנייה כרגע. השינויים המאוחרים נשמרו.');throw error;});
      undoPending.then(function(){undoPending=null;},function(){undoPending=null;});return undoPending;
    }
    try{
      var invItem;
      if(inv){
        invItem=await queueInventoryChange(inv.id,async function(){
          var live=await window.PantryDB.getItem(inv.id);
          if(!live||(live.unit||'pack')!==unit)throw new Error('purchase-inventory-changed');
          transaction.before=JSON.parse(JSON.stringify(live));return window.PantryDB.put(addBatch(live));
        });
      }else{
        invItem=await window.PantryDB.create({name:shop.name,nameEn:shop.nameEn,nameHe:shop.nameHe,location:defaultInventoryLocation(),unitPriceAgorot:confirmedPrice,imageHash:shop.imageHash||null,quantity:qty,unit:unit,categoryId:shop.categoryId||'other',expiryDate:shop.expiryDate||null,batches:[{id:transaction.batchId,quantity:qty,expiryDate:shop.expiryDate||null}]});
      }
      transaction.after=JSON.parse(JSON.stringify(invItem));
      var current=itemById(invItem.id);if(current)Object.assign(current,invItem);else items.push(invItem);
      recordDelta(qty);counted=true;
      expenseId=recordExpense(Object.assign({},invItem,{unitPriceAgorot:confirmedPrice}),qty);
      var saved=await window.PantryDB.putShopping(Object.assign({},shop,{purchased:true,purchasedAt:new Date().toISOString()}));
      if(!saved)throw new Error('purchase-shopping-write');
      completed=true;upsertLocalShopping(saved);recomputeShortfall();refreshAfterMutation(invItem);
      showToast(t('shopping.purchased'),function(){return undoPurchase().catch(function(){});});
    }catch(error){
      if(completed||!transaction.after)throw error;
      await reversePurchaseStock(transaction);reverseAccounting();await load();throw error;
    }
  }

  // Remove a shopping entry (does NOT touch inventory). Reversible via undo.
  var shoppingDeletes=Object.create(null);
  function removeShoppingItem(shop) {
    if(purchasesInFlight[shop.id]){showToast('הקנייה נשמרת כרגע. המתינו לסיום.');return Promise.resolve();}
    if(shoppingDeletes[shop.id])return shoppingDeletes[shop.id];
    var operation= window.PantryDB.removeShopping(shop.id).then(function () {
      shoppingItems = shoppingItems.filter(function (x) { return x.id !== shop.id; });
      refreshShopping();
      showToast(t('shopping.removed'), function () {
        window.PantryDB.putShopping(shop).then(function (saved) {
          upsertLocalShopping(saved);
          refreshShopping();
        }).catch(function(){showToast('לא ניתן לשחזר את הפריט כרגע.');});
      });
    }).catch(function(){showToast('הפריט לא נמחק. נסו שוב.');}).then(function(){delete shoppingDeletes[shop.id];});
    shoppingDeletes[shop.id]=operation;return operation;
  }

  var coverageSeen=Object.create(null);
  function announceCoveredShopping(){
    if(currentView==='shopping'||document.querySelector('.overlay'))return;
    var covered=Home.shoppingCoverage(items,shoppingItems);
    var fresh=covered.filter(function(review){return coverageSeen[review.shop.id]!==review.fingerprint;});
    if(!fresh.length)return;
    fresh.forEach(function(review){coverageSeen[review.shop.id]=review.fingerprint;});
    showToast(fresh.length===1?'יש מספיק '+itemName(fresh[0].shop)+' בבית. להשאיר בקניות?':fresh.length+' מוצרים בקניות כבר בכמות הרצויה בבית.',openShopping,'לבדיקה');
    var toast=document.querySelector('.toast');if(toast)toast.setAttribute('data-shopping-review','');
  }
  function coverageQuestion(review){
    var busy=false;
    var notice=h('div',{class:'shopping-coverage',role:'group','aria-label':'בדיקת הצורך ב'+itemName(review.shop)});
    function decide(keep){
      if(busy)return;busy=true;notice.querySelectorAll('button').forEach(function(button){button.disabled=true;});
      Promise.all([window.PantryDB.getAll(),window.PantryDB.getAllShopping()]).then(function(data){
        var liveShop=data[1].find(function(row){return row.id===review.shop.id;});
        var live=liveShop&&Home.shoppingCoverage(data[0],[liveShop])[0];
        if(!live){return refresh().then(function(){showToast('הנתונים השתנו. הרשימה עודכנה לבדיקה.');});}
        // Reconfirm when the quantities changed since the question was displayed.
        if(live.fingerprint!==review.fingerprint)return refresh().then(function(){showToast('הכמויות השתנו. בדקו את ההצעה המעודכנת.');});
        if(!keep)return removeShoppingItem(liveShop);
        return window.PantryDB.putShopping(Object.assign({},liveShop,{stockReviewKeep:live.fingerprint})).then(function(saved){upsertLocalShopping(saved);refreshShopping();});
      }).catch(function(){showToast('לא ניתן לעדכן כרגע. המוצר נשאר ברשימת הקניות.');}).then(function(){busy=false;notice.querySelectorAll('button').forEach(function(button){button.disabled=false;});});
    }
    notice.appendChild(h('p',{},h('strong',{text:'כבר יש מספיק בבית'}),h('span',{text:formatQty(review.quantity)+' '+t('units.'+review.unit)+' בבית · כמות רצויה '+formatQty(review.target)}),h('span',{text:'להסיר מרשימת הקניות?'})));
    notice.appendChild(h('div',{class:'shopping-coverage-actions'},h('button',{type:'button',class:'btn ghost',text:'הסרה מהקניות',onclick:function(){decide(false);}}),h('button',{type:'button',class:'btn ghost',text:'להשאיר',onclick:function(){decide(true);}})));
    return notice;
  }

  // THE single shared Shopping List renderer (both sidebar + page modes). Backed
  // by the separate shopping model; inventory shortfall is shown as suggestions.
  function renderShoppingList(container, mode) {
    shoppingListEl = container;
    shoppingListMode = mode;
    container.innerHTML = '';
    var collapsed = mode === 'sidebar' && shopCollapsed();
    var active = activeShopping();

    var head = h(
      'div',
      { class: 'shopping-head' },
      uiIcon('bag'),
      h('h2', { class: 'shopping-title', text: t('shopping.title') }),
      h('span', { class: 'section-count', text: String(active.length) })
    );
    if (mode === 'sidebar') {
      head.appendChild(
        h(
          'button',
          {
            class: 'shopping-collapse',
            type: 'button',
            'aria-label': collapsed ? t('shopping.expand') : t('shopping.collapse'),
            title: collapsed ? t('shopping.expand') : t('shopping.collapse'),
            onclick: function () {
              setShopCollapsed(!collapsed);
              var panel = document.querySelector('.shopping-panel');
              if (panel) panel.classList.toggle('collapsed', shopCollapsed());
              renderShoppingList(container, mode);
            },
          },
          collapsed ? '»' : '«'
        )
      );
    }
    if (mode === 'sidebar') container.appendChild(head);
    if (collapsed) return; // header-only when collapsed

    // Add-item control — opens the dedicated Shopping List add form (writes to
    // the shopping model only, never inventory).
    if(mode!=='page')container.appendChild(
      h(
        'button',
        {
          class: 'btn ghost shopping-add',
          type: 'button',
          onclick: function () { openShoppingForm(null); },
        },
        '＋ ' + t('shopping.addItem')
      )
    );

    // Suggestions from inventory "to restock" not already on the list.
    var activeKeys = {};
    active.forEach(function (s) { activeKeys[shopKey(s)] = true; });
    var suggestions=Home.shoppingPlan(items,shoppingItems).map(function(need){return Object.assign({},need.item,{missing:need.quantity});}).sort(function(a,b){return compareProducts(a,b);});

    if (!active.length) {
      container.appendChild(
        h(
          'div',
          { class: 'shopping-empty' },
          h('div', { class: 'shopping-empty-emoji' }, uiIcon('bag')),
          h('div', { class: 'shopping-empty-text', text: 'רשימת הקניות ריקה' })
        )
      );
    } else {
      var listWrap = h('div', { class: 'shopping-items' });
      active.forEach(function (s) { listWrap.appendChild(renderShoppingRow(s)); });
      container.appendChild(listWrap);
    }

    if (suggestions.length) {
      container.appendChild(
        h('div', { class: 'shopping-suggest-head' },
          h('h2', { class: 'shopping-suggest-title', text: 'חסרים בבית' })
        )
      );
      var sugWrap = h('div', { class: 'shopping-suggestions' });
      suggestions.forEach(function (sf) { sugWrap.appendChild(renderSuggestionRow(sf)); });
      container.appendChild(sugWrap);
    }
  }

  // One row of the Shopping List (a shopping-model item). name + needed qty +
  // stepper, a purchased checkbox (=> purchase flow), and remove.
  function renderShoppingRow(shop) {
    var unit=t('units.'+(shop.unit||'pack')),quantity=shop.quantity||1;
    var checkbox=h('button',{type:'button',class:'shopping-buy','aria-label':'נקנה: '+itemName(shop),'aria-expanded':'false',onclick:function(event){reviewShoppingPurchase(shop,row,event.currentTarget);}},uiIcon('check'),h('span',{text:'נקנה'}));
    var minus=h('button',{type:'button',class:'step-btn',disabled:quantity<=1,'aria-label':'הפחתת כמות '+itemName(shop),onclick:function(){changeShoppingQty(shop,-1);}},'−');
    var plus=h('button',{type:'button',class:'step-btn primary','aria-label':'הגדלת כמות '+itemName(shop),onclick:function(){changeShoppingQty(shop,1);}},'+');
    var known=Number.isSafeInteger(shop.unitPriceAgorot);
    var row=h('article',{class:'shopping-row','data-shopping-id':shop.id,'aria-label':itemName(shop)},
      h('button',{class:'shopping-item-open',type:'button','aria-label':'עריכת '+itemName(shop),onclick:function(){openShoppingForm(shop);}},
        itemThumb(shop.imageHash===undefined?(findInventoryByKey(shopKey(shop))||shop):shop),
        h('span',{class:'shopping-identity'},h('strong',{class:'card-name',dir:'auto',text:itemName(shop)}),
          h('span',{class:'card-meta',text:unit})),uiIcon('edit')),
      h('div',{class:'shopping-quantity'},h('div',{class:'shopping-step',role:'group','aria-label':'כמות '+itemName(shop)},minus,h('span',{class:'shopping-qty-value',text:formatQty(quantity)}),plus),h('span',{class:'shopping-unit',text:unit})),
      h('div',{class:'shopping-line-price'},h('strong',{dir:'auto',text:known?formatMoney(purchaseAmount(quantity,shop.unitPriceAgorot)):'—'}),
        h('span',{text:known?formatMoney(shop.unitPriceAgorot)+' ל'+unit:'ללא מחיר'})),
      checkbox,
      h('button',{type:'button',class:'shopping-remove','aria-label':'הסרת '+itemName(shop)+' מהרשימה',title:'הסרה מהרשימה',onclick:function(){removeShoppingItem(shop);}},uiIcon('trash')));
    var draft=document.getElementById('purchase-review-'+shop.id);
    if(draft){row.appendChild(draft);checkbox.setAttribute('aria-expanded','true');}
    var coverage=Home.shoppingCoverage(items,[shop])[0];
    if(coverage)row.appendChild(coverageQuestion(coverage));
    return row;
  }

  // A suggestion row (inventory running low). The ＋ writes to the shopping
  // list only — it does NOT modify inventory.
  function renderSuggestionRow(sf) {
    var inv = itemById(sf.id);
    var unit = t('units.' + ((inv && inv.unit) || 'pcs'));
    return h(
      'div',
      { class: 'card shopping-suggest-row' },
      h(
        'div',
        { class: 'card-info' },
        h('div', { class: 'card-name', dir: 'auto', text: itemName(sf) }),
        h('div', { class: 'card-meta', text: t('shopping.need', { missing: formatQty(sf.missing), unit: unit }) })
      ),
      h('button', {
        class: 'step-btn primary shopping-suggest-add',
        'aria-label': t('shopping.addToList'),
        title: t('shopping.addToList'),
        onclick: function (e) {
          e.stopPropagation();
          addToShoppingList({
            name: inv ? inv.name : sf.name,
            nameEn: sf.nameEn, nameHe: sf.nameHe,
            quantity: sf.missing, unit: inv ? inv.unit : 'pcs',
            categoryId: inv ? inv.categoryId : 'other',
            unitPriceAgorot: inv ? inv.unitPriceAgorot : null,
          });
        },
      }, '＋')
    );
  }

  // Compact add/edit form for a Shopping List item (writes to shopping only).
  function openShoppingForm(existing){
    var editing=!!existing,busy=false;
    var related=existing&&findInventoryByKey(shopKey(existing));
    var source=existing&&existing.imageHash!==undefined?existing:related||existing;
    var state={imageFull:fullImageFor(source),imageThumb:thumbImageFor(source),categoryId:existing&&existing.categoryId||related&&related.categoryId||'other'};
    var photo=photoControl(state),name=h('input',{class:'input',type:'text',value:editing?itemName(existing):'','aria-label':'שם המוצר לקנייה'});
    var qty=h('input',{class:'editor-quantity-input',type:'number',min:1,step:1,value:editing?existing.quantity:1,'aria-label':'כמות לקנייה'});
    var unit=window.HomeDropdown.create({label:'יחידת מידה',value:editing?existing.unit:'pack',options:UNITS.map(function(id){return {value:id,label:t('units.'+id)};})});
    var category=window.HomeDropdown.create({label:'קטגוריה',value:state.categoryId,options:CATEGORIES.map(function(cat){return {value:cat.id,label:cat.emoji+' '+t('categories.'+cat.id)};}),onChange:function(value){state.categoryId=value;photo.render();}});
    var price=priceField(editing?existing.unitPriceAgorot:null,function(){return Number(qty.value)||0;},'סה״כ משוער');
    function change(delta){qty.value=Math.max(1,(Number(qty.value)||1)+delta);price.update();}
    qty.addEventListener('input',price.update);
    function close(){if(busy)return;unit.destroy();category.destroy();overlay.remove();}
    var error=h('p',{class:'editor-error',role:'alert'});
    var save=h('button',{class:'btn save',type:'button',text:editing?'שמירת שינויים':'הוספה לרשימה',onclick:function(){
      if(busy)return;var quantity=Number(qty.value),cost;
      if(!name.value.trim()){name.focus();return;}
      if(!Number.isInteger(quantity)||quantity<1){error.textContent='הזינו מספר אריזות שלם וחיובי.';return;}
      try{cost=price.read();}catch(e){return;}
      busy=true;save.disabled=true;error.textContent='';
      var image=state.imageFull?storeImagePair({full:state.imageFull,thumb:state.imageThumb}):Promise.resolve(null);
      image.then(function(hash){
        var record=Object.assign({},existing||{},{name:name.value.trim(),nameHe:name.value.trim(),quantity:quantity,unit:unit.value,unitPriceAgorot:cost,imageHash:hash,categoryId:state.categoryId});
        return editing?queueShoppingWrite(function(){return window.PantryDB.putShopping(record).then(function(){return window.PantryDB.getAllShopping();}).then(reconcileShopping).then(function(rows){shoppingItems=rows;return null;});}):addToShoppingList(record);
      }).then(function(saved){if(saved)upsertLocalShopping(saved);busy=false;close();refreshShopping();}).catch(function(){busy=false;save.disabled=false;error.textContent='לא ניתן לשמור כרגע. נסו שוב.';});
    }});
    var overlay=h('div',{class:'overlay center shopping-editor-overlay'},h('div',{class:'dialog shopping-editor',role:'dialog','aria-modal':'true','aria-label':editing?'עריכת מוצר לקנייה':'מוצר לקנייה'},
      h('div',{class:'sheet-header'},h('h2',{text:editing?'עריכת מוצר לקנייה':'מוצר לקנייה'}),h('button',{class:'sheet-close',type:'button','aria-label':'סגירה',text:'✕',onclick:close})),
      h('label',{class:'editor-caption'},'שם המוצר',name),
      h('div',{class:'shopping-category'},h('h3',{class:'editor-caption',text:'קטגוריה'}),category.element),
      h('div',{class:'shopping-photo'},photo.row,photo.input),
      h('div',{class:'shopping-fields'},h('div',{},h('h3',{text:'כמות'}),h('div',{class:'stepper editor-quantity'},h('button',{type:'button',class:'step-btn','aria-label':'הפחתת כמות לקנייה',text:'−',onclick:function(){change(-1);}}),qty,h('button',{type:'button',class:'step-btn','aria-label':'הגדלת כמות לקנייה',text:'+',onclick:function(){change(1);}}))),h('div',{},h('h3',{text:'יחידה'}),unit.element),price.element),
      error,h('div',{class:'actions'},save,h('button',{class:'btn cancel',type:'button',text:'ביטול',onclick:close}))));
    overlay.addEventListener('click',function(event){if(event.target===overlay)close();});overlay.addEventListener('keydown',function(event){if(event.key==='Escape'){event.stopPropagation();close();}if(event.key==='Tab'){var controls=Array.from(overlay.querySelectorAll('button:not(:disabled),input:not([type=file]),textarea'));var first=controls[0],last=controls[controls.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});document.body.appendChild(overlay);var title=overlay.querySelector('h2');title.tabIndex=-1;title.focus({preventScroll:true});
  }

  // Re-render the current base screen (mobile page vs. inventory+panel) without
  // reloading data — used on breakpoint crossing and language change.
  var scannerCleanup=null;
  var restoringNavigation=false;
  function routeView(){
    var view=location.hash.slice(2);
    return ['inventory','stock','shopping','expenses','settings'].indexOf(view)>=0?view:'inventory';
  }
  function pageAddress(view) {
    if(view!=='scanner'&&scannerCleanup){var cleanup=scannerCleanup;scannerCleanup=null;cleanup();}
    if(restoringNavigation)return;
    var hash='#/'+view;
    try{
      if(location.hash!==hash){
        history.replaceState(Object.assign({},history.state,{scrollY:window.scrollY||0}),'');
        history.pushState({view:view,scrollY:0},'',hash);

      }
    }catch(error){console.warn('Navigation address unavailable',error);}
  }
  if(window.addEventListener)window.addEventListener('popstate',function(event){
    if(!window.CurrentUser||!window.CurrentUser.id())return;
    ++mobileNavigationId;if(mobileTransition){mobileTransition.cancel();mobileTransition=null;}
    restoringNavigation=true;
    try{
      // Close editor overlays through their cleanup handlers before restoring a page.
      var overlays=document.querySelectorAll('.overlay');
      if(overlays.length)overlays[overlays.length-1].dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      var nextView=routeView();
      if(nextView!=='scanner'&&scannerCleanup){var cleanup=scannerCleanup;scannerCleanup=null;cleanup();}
      currentView=nextView;renderCurrentView();
      window.scrollTo({top:event.state&&event.state.scrollY||0,behavior:'instant'});
    }finally{restoringNavigation=false;}
  });
  function renderCurrentView() {
    if(!hasDOM())return;
    if(!root)root=document.getElementById('root');
    var active=document.activeElement;
    var focusKey=active&&root&&root.contains(active)&&active.getAttribute('data-focus-key');
    var selection=focusKey==='inventory-search'?[active.selectionStart,active.selectionEnd]:null;
    if(currentView==='stock')renderStockTable();else if(currentView==='shopping')renderShopping();else if(currentView==='expenses')openMonthly();else if(currentView==='settings')openSettings();else renderMain();
    if(focusKey){
      var target=Array.prototype.find.call(root.querySelectorAll('[data-focus-key]'),function(node){return node.getAttribute('data-focus-key')===focusKey;});
      if(target){target.focus({preventScroll:true});if(selection)target.setSelectionRange(selection[0],selection[1]);}
      else {var search=root.querySelector('.inventory-search');if(search)search.focus({preventScroll:true});}
    }
    announceCoveredShopping();
  }

  // One render path keeps room counts, filters, planned totals and stock
  // statuses consistent after local edits and incoming device updates.
  function refreshAfterMutation() { renderCurrentView(); }

  function openShopping() { pageAddress('shopping');currentView='shopping';renderShopping();window.scrollTo({top:0,behavior:'auto'}); }

  function renderShopping() {
    if(!hasDOM())return;
    var reminder=document.querySelector('.toast[data-shopping-review]');if(reminder)reminder.remove();
    if(!root)root=document.getElementById('root');
    pageAddress('shopping');currentView='shopping';prepareWorkspace();
    var page=h('main',{class:'kitchen-workspace shopping-workspace',id:'main-content',tabindex:'-1'});
    page.appendChild(h('header',{class:'kitchen-header'},h('div',{},
      h('h1',{text:'קניות'})),actionButton('הוספת מוצר לקניות','plus','kitchen-button primary shopping-add',function(){openShoppingForm(null);})));
    var estimate=Home.shoppingEstimate(shoppingItems);
    var trip=h('section',{class:'shopping-brief','aria-label':'תכנון הקנייה'},
      h('div',{},h('span',{class:'brief-label',text:'סכום משוער'}),h('strong',{dir:'auto',text:formatMoney(estimate.totalAgorot)})),
      estimate.unknown?h('p',{text:productCount(estimate.unknown)+' ללא מחיר'}):null,
      h('span',{class:'trip-count',text:productCount(estimate.count)+' לקנייה'}));
    page.appendChild(trip);
    var list=h('div',{class:'shopping-page'});renderShoppingList(list,'page');page.appendChild(list);mountWorkspace(page);
  }

  // ---- Rendering (main screen) ----
  // Reopener for the top-most state-preserving modal. Each such dialog sets
  // this to a closure that re-creates itself with a snapshot of its in-progress
  // state, and restores the previous value on close (so nested dialogs unwind
  // correctly). On a language change we re-run it after the base re-render so
  // the open dialog comes back translated with its state intact.
  var reopenTop = null;

  var inventoryQuery = '';
  var inventoryLocation = 'all';
  var inventorySpace = 'Kitchen';

  function uiIcon(name) {
    var paths = {
      bath: '<path d="M3 12h18v3a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5v-3Zm3 8v2m12-2v2M5 12V5a3 3 0 0 1 6 0"/><path d="M9 6h4"/>',
      flash: '<path d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z"/>',
      edit: '<path d="m15 5 4 4M4 20l4-1L20 7a3 3 0 0 0-4-4L4 15v5Z"/>',
      house: '<path d="m3 11 9-8 9 8M5 10v11h14V10M10 21v-7h4v7"/>',
      trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"/>',
      box: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M5 9h14m-9 4h4"/>',
      shelf: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 12h16M9 7v2m0 6v2"/>',
      bag: '<path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>',
      scan: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M7 8v8m3-8v8m4-8v8m3-8v8"/>',
      calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18m-12 4h1m4 0h1"/>',
      settings: '<path d="m9 3-1 3-3 1 1 3-2 2 2 2-1 3 3 1 1 3h6l1-3 3-1-1-3 2-2-2-2 1-3-3-1-1-3Z"/><circle cx="12" cy="12" r="3"/>',
      search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      cloud: '<path d="M6 18a5 5 0 0 1-1-10 7 7 0 0 1 13-1 5.5 5.5 0 0 1 0 11H6Z"/>',
      check: '<path d="m5 12 4 4L19 6"/>',
      leaf: '<path d="M20 4C7 2 2 9 6 16c7 4 14-1 14-12Z"/><path d="M4 21 16 9"/>',
      arrow: '<path d="m14 6-6 6 6 6M8 12h13"/>'
    };
    return h('span', { class: 'ui-icon', 'aria-hidden': 'true', html:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.shelf) + '</svg>' });
  }

  var pageTransition=null,mobileTransition=null,mobileNavigationId=0;
  function transitionPage(action){
    ++mobileNavigationId;
    if(mobileTransition){mobileTransition.cancel();mobileTransition=null;}
    if(pageTransition){pageTransition.skipTransition();pageTransition=null;}
    // Commit navigation in the click itself. Never queue a route behind an
    // exit animation or a browser snapshot of the previous page.
    action();
    var next=document.getElementById('main-content');
    if(!next||!next.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    var enter=next.animate([{opacity:.94},{opacity:1}],{duration:110,easing:'ease-out'});
    mobileTransition=enter;
    enter.finished.catch(function(){}).then(function(){if(mobileTransition===enter)mobileTransition=null;});
  }
  function actionButton(label, icon, cls, action) {
    return h('button', { type: 'button', class: cls, 'aria-label':label, onclick: function(event){
      if(cls.split(' ').indexOf('nav-link')>=0){
        if(event.currentTarget.getAttribute('aria-current')==='page')return;
        transitionPage(function(){action();});
      }else action(event);
    } }, uiIcon(icon), h('span', {class:cls.split(' ').indexOf('nav-link')>=0?'nav-label-full':'',text:label}),
      cls.split(' ').indexOf('nav-link')>=0?h('span',{class:'nav-label-short','aria-hidden':'true',text:({'המלאי שלי':'מלאי','רשימת קניות':'קניות','סריקת מוצר':'סריקה'})[label]||label}):null);
  }

  function prepareWorkspace(){
    if(!root)root=document.getElementById('root');
    var nav=root.querySelector('.kitchen-nav');
    if(!nav)nav=renderNavigation();
    else{
      var views=['inventory','stock','shopping','expenses','settings'];
      nav.querySelectorAll('.nav-link').forEach(function(button,index){
        var active=views[index]===currentView;
        button.classList.toggle('active',active);
        if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
      });
    }
    if(nav.parentNode!==root)root.prepend(nav);
  }
  function mountWorkspace(page){
    var old=root.querySelector('#main-content'),same=old&&old.getAttribute('data-view')===currentView;
    var position=same?{x:window.scrollX||0,y:window.scrollY||0}:null;
    var regions=same?Array.prototype.map.call(old.querySelectorAll('[data-scroll-key]'),function(node){return {key:node.getAttribute('data-scroll-key'),left:node.scrollLeft,top:node.scrollTop};}):[];
    page.setAttribute('data-view',currentView);
    if(old)old.replaceWith(page);else root.replaceChildren(root.querySelector('.kitchen-nav'),page);
    if(position&&!restoringNavigation){
      regions.forEach(function(saved){var next=Array.prototype.find.call(page.querySelectorAll('[data-scroll-key]'),function(node){return node.getAttribute('data-scroll-key')===saved.key;});if(next){next.scrollLeft=saved.left;next.scrollTop=saved.top;}});
      window.scrollTo({left:position.x,top:position.y,behavior:'instant'});
    }
  }
  function renderNavigation() {
    var nav = h('nav', { class: 'kitchen-nav', 'aria-label': 'ניווט ראשי' });
    nav.appendChild(h('a', {class:'brand', href:'./', 'aria-label':'HomeStock — בית'},
      h('span',{class:'brand-mark','aria-hidden':'true',html:window.HomeStockBrand.svg()}),
      h('span',{class:'brand-word',dir:'ltr',text:'HomeStock'}),h('small',{class:'brand-version','data-app-version':'',text:'v.'+String(window.APP_VERSION||'').replace(/^v/,'')})));
    nav.appendChild(h('a',{class:'skip-link',href:'#main-content',text:'דילוג לתוכן'}));
    var links = h('div', {class:'nav-links'});
    links.appendChild(actionButton('בית','house','nav-link' + (currentView === 'inventory' ? ' active':''),function(){
      currentView='inventory'; inventoryLocation='all'; renderMain();window.scrollTo({top:0,behavior:'auto'});
    }));
    links.appendChild(actionButton('מלאי','shelf','nav-link'+(currentView==='stock'?' active':''),function(){stockQuery='';currentView='stock';renderStockTable();window.scrollTo({top:0,behavior:'auto'});}));
    links.appendChild(actionButton('רשימת קניות','bag','nav-link' + (currentView === 'shopping' ? ' active':''),openShopping));
    links.appendChild(actionButton('הוצאות','calendar','nav-link nav-monthly'+(currentView==='expenses'?' active':''),openMonthly));
    links.appendChild(actionButton('הגדרות','settings','nav-link nav-settings'+(currentView==='settings'?' active':''),openSettings));
    nav.appendChild(links);
    nav.appendChild(h('span',{class:'save-status','data-save-status':'',role:'status',text:githubStatusText()}));
    var current=links.querySelector('.active');if(current)current.setAttribute('aria-current','page');
    return nav;
  }

  var stockLocation='all',stockQuery='';
  function stockLocationKey(){return 'homestock.stockLocation:'+window.CurrentUser.id();}
  function renderStockTable(){
    if(!hasDOM())return;
    pageAddress('stock');currentView='stock';cardRefs={};prepareWorkspace();
    var page=h('main',{class:'kitchen-workspace stock-workspace',id:'main-content',tabindex:'-1'});
    page.appendChild(h('header',{class:'kitchen-header stock-header'},h('h1',{text:'מלאי'}),
      actionButton('הוספת מוצר','plus','kitchen-button primary header-add',openProductEntry)));
    var search=h('input',{type:'search',class:'input inventory-search',value:stockQuery,placeholder:'חיפוש במלאי…','aria-label':'חיפוש במלאי','data-focus-key':'inventory-search',autocomplete:'off',oninput:function(){stockQuery=search.value;renderCurrentView();}});
    var searchBox=h('div',{class:'stock-search'},uiIcon('search'),search);
    if(stockQuery)searchBox.appendChild(h('button',{type:'button',class:'stock-search-clear','aria-label':'ניקוי החיפוש',text:'×',onclick:function(){stockQuery='';renderStockTable();var field=document.querySelector('.stock-search input');if(field)field.focus({preventScroll:true});}}));
    page.appendChild(searchBox);
    var locations=h('div',{class:'location-tabs',role:'group','aria-label':'מיקום במלאי'});
    var locationGroups=[[{id:'all',label:'הכל'}]].concat(SPACES.map(function(space){
      return LOCATIONS.filter(function(place){return place.space===space.id;});
    }));
    locationGroups.forEach(function(group){
      var row=h('div',{class:'location-tab-row'});
      group.forEach(function(place){
        row.appendChild(h('button',{type:'button','aria-pressed':String(stockLocation===place.id),
          'data-focus-key':'stock-location-'+place.id,text:place.label||(place.id==='House'?'כללי':t('locations.'+place.id)),onclick:function(){
            stockLocation=place.id;
            try{localStorage.setItem(stockLocationKey(),stockLocation);}catch(error){}
            renderCurrentView();
          }}));
      });
      locations.appendChild(row);
    });
    page.appendChild(locations);
    var selected=Home.select(items,{query:stockQuery}).filter(function(item){return stockLocation==='all'||item.location===stockLocation;});
    selected.sort(function(a,b){return compareProducts(a,b);});
    var list=h('section',{class:'stock-ledger','aria-label':'מוצרים במלאי'});
    var nameCounts=new Map();
    items.forEach(function(item){
      var key=Home.nameKey(itemName(item));
      nameCounts.set(key,(nameCounts.get(key)||0)+1);
    });
    selected.forEach(function(item){
      var suffix=nameCounts.get(Home.nameKey(itemName(item)))>1?String(item.barcode||'').match(/\d{4}$/):null;
      var row=renderCard(item,suffix&&suffix[0]);
      row.dataset.itemId=item.id;cardRefs[item.id]=row;list.appendChild(row);
    });
    if(!selected.length)list.appendChild(h('p',{class:'stock-empty',text:stockQuery?'לא נמצאו מוצרים':'אין מוצרים במיקום הזה'}));
    page.appendChild(list);mountWorkspace(page);
  }

  function filteredInventory(rows, query, location, space) {
    query = String(query || '').trim().toLocaleLowerCase('he');
    return rows.filter(function(item){
      var matchesLocation = location === 'all' || item.location === location ||
        (location === 'low' && item.quantity < (item.desiredAmount || 0));
      var name = [item.name,item.nameHe,item.nameEn].filter(Boolean).join(' ').toLocaleLowerCase('he');
      return (!space || locationSpace(item.location) === space) && matchesLocation && (!query || name.indexOf(query) !== -1);
    });
  }

  var inventoryStatus='all',inventorySort='attention';
  var inventoryPresentation='list';
  try{inventoryPresentation=localStorage.getItem('homestock.inventoryView')||'list';}catch(e){}
  var inventoryFilterButtons=[],inventoryTitle=null;
  function inventorySelection(filter){return Home.select(items,{query:inventoryQuery,space:inventorySpace,location:inventoryLocation,filter:filter||inventoryStatus,sort:inventorySort});}

  function addMissingToShopping(button){
    var plan=Home.shoppingPlan(items,shoppingItems);
    if(!plan.length)return;
    button.disabled=true;
    var count=0;
    plan.reduce(function(chain,need){return chain.then(function(){
      var item=need.item;
      var rec=need.existing?Object.assign({},need.existing,{quantity:need.existing.quantity+need.quantity}):{
        name:item.name,nameHe:item.nameHe,nameEn:item.nameEn,quantity:need.quantity,unit:item.unit,
        categoryId:item.categoryId,unitPriceAgorot:item.unitPriceAgorot,note:item.note,purchased:false};
      return window.PantryDB.putShopping(rec).then(function(saved){upsertLocalShopping(saved);count++;});
    });},Promise.resolve()).then(function(){renderCurrentView();showToast(count+' מוצרים נוספו לרשימת הקניות');})
      .catch(function(){renderCurrentView();showToast('חלק מהמוצרים לא נשמרו. נסו שוב; מוצרים שכבר נוספו לא יתווספו פעמיים.');});
  }

  function renderInventoryShelf(container) {
    container.innerHTML='';cardRefs={};
    var filtered=inventorySelection();
    inventoryFilterButtons.forEach(function(entry){
      var count=inventorySelection(entry.id).length;
      entry.button.setAttribute('aria-pressed',String(inventoryStatus===entry.id));
      entry.button.classList.toggle('active',inventoryStatus===entry.id);
      entry.count.textContent=String(count);
    });
    var room=SPACES.find(function(space){return space.id===inventorySpace;});
    if(inventoryTitle)inventoryTitle.textContent=inventoryQuery?'תוצאות בכל הבית':room.label;
    container.appendChild(h('p',{class:'inventory-caption sr-only',role:'status',text:productCount(filtered.length)+' בתצוגה'}));
    if(!filtered.length){
      var isEmpty=!items.some(function(item){return Home.space(item)===inventorySpace;})&&!inventoryQuery;
      var title=inventoryQuery?'לא מצאנו התאמה.':isEmpty?'מה יש ב'+(inventorySpace==='Kitchen'?'מטבח':inventorySpace==='Bathroom'?'חדר הרחצה':'אזור הכללי')+'?':inventoryStatus==='attention'?'לא חסר כאן דבר.':inventoryStatus==='out'?'יש מהכול.':'לא מצאנו התאמה.';
      container.appendChild(h('section',{class:'kitchen-empty'},
        h('div',{class:'empty-room-symbol','aria-hidden':'true'},uiIcon(isEmpty?room.icon:'check')),
        h('h2',{text:title}),
        isEmpty?(!items.length?actionButton('הוספת מוצר ראשון','plus','kitchen-button primary',function(){openProductEntry();}):null):
          actionButton('הצגת כל המוצרים','shelf','kitchen-button secondary',function(){inventoryStatus='all';inventoryQuery='';inventoryLocation='all';renderMain();})));
      return;
    }
    LOCATIONS.forEach(function(loc){
      var rows=filtered.filter(function(item){return item.location===loc.id;});if(!rows.length)return;
      var roomLabel=SPACES.find(function(space){return space.id===loc.space;}).label;
      var heading=inventoryQuery?roomLabel+' / '+t('locations.'+loc.id):t('locations.'+loc.id);
      var section=h('section',{class:'storage-shelf storage-'+loc.id.toLowerCase(),'aria-label':heading},
        h('div',{class:'shelf-heading'},h('span',{class:'shelf-symbol','aria-hidden':'true',text:loc.emoji}),h('h3',{text:heading}),h('span',{class:'shelf-count',text:productCount(rows.length)})));
      var list=h('div',{class:'shelf-items'});
      rows.forEach(function(item){var card=renderCard(item);cardRefs[item.id]=card;list.appendChild(card);});
      section.appendChild(list);container.appendChild(section);
    });
  }

  function expiryStatus(item){
    var expiry=Home.expiry(item);
    if(!expiry)return null;
    return h('small',{class:expiry.severity?'expiry-status expiry-'+expiry.severity:'',text:item.expiryDate.split('-').reverse().join('.')+' · '+expiry.label});
  }

  function renderMain() {
    if(!hasDOM())return;if(!root)root=document.getElementById('root');
    pageAddress('inventory');currentView='inventory';shoppingListEl=null;shoppingListMode=null;
    inventoryFilterButtons=[];inventoryTitle=null;cardRefs={};prepareWorkspace();
    var page=h('main',{class:'kitchen-workspace home-overview',id:'main-content',tabindex:'-1'});
    page.appendChild(h('header',{class:'kitchen-header stock-header home-topbar'},
      actionButton('הוספת מוצר','plus','kitchen-button primary header-add',openProductEntry),
      h('div',{class:'home-mobile-brand brand',dir:'ltr'},
        h('span',{class:'brand-mark','aria-hidden':'true',html:window.HomeStockBrand.svg()}),
        h('span',{class:'brand-word',text:'HomeStock'}),
        h('small',{class:'brand-version','data-app-version':'',text:'v.'+String(window.APP_VERSION||'').replace(/^v/,'')}))));
    page.appendChild(h('h1',{class:'home-page-title',text:'בית'}));
    var overview=h('section',{class:'home-location-overview','aria-label':'מוצרים לפי מקום'},h('h2',{text:'מוצרים לפי מקום'}));
    var places=h('div',{class:'home-location-grid'}),placeCounts=Object.create(null);
    items.forEach(function(item){placeCounts[item.location]=(placeCounts[item.location]||0)+1;});
    LOCATIONS.forEach(function(place){
      var count=placeCounts[place.id]||0;
      places.appendChild(h('button',{type:'button',class:'home-location-card',onclick:function(){
        stockLocation=place.id;stockQuery='';try{localStorage.setItem(stockLocationKey(),place.id);}catch(e){}renderStockTable();window.scrollTo({top:0,behavior:'auto'});
      }},h('span',{text:place.id==='House'?'כללי':t('locations.'+place.id)}),h('strong',{text:String(count)}),h('small',{text:'מוצרים'})));
    });
    overview.appendChild(places);page.appendChild(overview);
    var expiring=items.filter(function(item){var due=Home.expiry(item);return item.quantity>0&&due&&due.urgent;});
    function section(title,rows,describe,empty){
      rows.sort(function(a,b){return compareProducts(a,b);});
      var list=h('section',{class:'home-action-list'},h('h2',{text:title}));
      if(!rows.length)list.appendChild(h('p',{class:'home-empty-status',text:empty}));
      rows.forEach(function(item){
        list.appendChild(h('div',{class:'home-action-row'},
          h('button',{type:'button',class:'home-item-link',onclick:function(){openForm(item);}},
            itemThumb(item),h('span',{},h('strong',{text:itemName(item)}),describe(item))),
          title==='חוסרים'?stockShoppingButton(item):null));
      });
      page.appendChild(list);
    }
    section('תוקף קרוב',expiring,expiryStatus,'אין מוצרים עם תוקף קרוב');
    section('חוסרים',items.filter(Home.attention),function(item){return h('small',{text:item.quantity<=0?'אזל מהמלאי':'נותרו '+formatQty(item.quantity)+' מתוך '+formatQty(item.desiredAmount)});},'אין חוסרים');
    mountWorkspace(page);
  }

  function itemById(id) {
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
    return null;
  }

  function renderCard(item,barcodeSuffix) {
    var stock=Home.state(item),unit=t('units.'+item.unit);
    var stepper=h('div',{class:'stepper','aria-label':'כמות '+itemName(item)},
      h('button',{type:'button',class:'step-btn',disabled:item.quantity<=0?'disabled':null,'aria-label':'הפחתת '+itemName(item),'data-focus-key':'minus-'+item.id,onclick:function(){changeQty(item,-1);}},'−'),
      h('div',{class:'step-value'},h('span',{class:'qty',text:formatQty(item.quantity)}),h('span',{class:'qty-unit',text:unit})),
      h('button',{type:'button',class:'step-btn primary','aria-label':'הוספת '+itemName(item),'data-focus-key':'plus-'+item.id,onclick:function(){changeQty(item,1);}},'+'));
    return h('article',{class:'inventory-line stock-'+stock},
      h('button',{type:'button',class:'item-open','aria-label':'עריכת '+itemName(item)+(barcodeSuffix?', ברקוד מסתיים ב־'+barcodeSuffix:''),'data-focus-key':'edit-'+item.id,onclick:function(){openForm(item);}},
        itemThumb(item),h('span',{class:'card-info'},h('strong',{class:'card-name',dir:'auto'},itemName(item),
          barcodeSuffix?h('bdi',{class:'stock-barcode-suffix',dir:'ltr',text:barcodeSuffix}):null),
          expiryStatus(item))),
      stepper,item.quantity<=0?stockShoppingButton(item):null);
  }

  function stockShoppingButton(item){
    var existing=findActiveShoppingByKey(shopKey(item),item.unit||'pcs');
    if(existing)return h('small',{class:'stock-shopping-status',text:'ברשימת הקניות'});
    return h('button',{type:'button',class:'stock-add-shopping',text:'הוספה לקניות',onclick:function(event){
      var button=event.currentTarget;button.disabled=true;
      addToShoppingList(Object.assign({},item,{quantity:Math.max(1,(item.desiredAmount||1)-item.quantity)}))
        .catch(function(){button.disabled=false;showToast('לא ניתן להוסיף לקניות כרגע.');});
    }});
  }

  // ---- Actions ----
  var quantityQueues=Object.create(null);
  function queueInventoryChange(id,task){
    var pending=(quantityQueues[id]||Promise.resolve()).catch(function(){}).then(task);
    quantityQueues[id]=pending;
    function cleanup(){if(quantityQueues[id]===pending)delete quantityQueues[id];}
    pending.then(cleanup,cleanup);return pending;
  }
  function changeQty(item,delta) {
    return queueInventoryChange(item.id,function(){
      return window.PantryDB.getItem(item.id).then(function(live){
        if(!live)return;
        var next=Math.max(0,live.quantity+delta),real=next-live.quantity;if(!real)return;
        return window.PantryDB.put(Object.assign({},live,{quantity:next})).then(function(saved){
          Object.assign(item,saved);var current=itemById(item.id);if(current)Object.assign(current,saved);
          recordDelta(real);recomputeShortfall();refreshAfterMutation();return saved;
        });
      });
    }).catch(function(){showToast('הכמות לא השתנתה. לא ניתן לשמור כרגע; נסו שוב.');refreshAfterMutation();});
  }

  function refresh() {
    return load().then(function () {
      recomputeShortfall();
      renderCurrentView();
    });
  }

  function parseStockQuantity(value) {
    var text=String(value == null ? '' : value).trim().replace(',','.');
    if(!/^\d+(?:\.\d+)?$/.test(text)) throw new Error('invalid quantity');
    var quantity=Number(text);
    if(!Number.isFinite(quantity) || quantity>Number.MAX_SAFE_INTEGER) throw new Error('invalid quantity');
    return quantity;
  }

  // A product passport: identity first, stock and place next, optional details
  // last. Only the body scrolls; the consequence of Save stays in view.
  function openProductEntry(){
    var previous=document.activeElement;
    function close(){overlay.remove();if(previous&&previous.isConnected)previous.focus({preventScroll:true});}
    var manual=h('button',{type:'button',class:'product-entry-option',onclick:function(){close();openForm(null,{review:true});}},uiIcon('plus'),h('span',{},h('strong',{text:'הוספה ידנית'})));
    var scan=h('button',{type:'button',class:'product-entry-option',onclick:function(){close();openScanner();}},uiIcon('scan'),h('span',{},h('strong',{text:'סריקת ברקוד'})));
    var cancel=h('button',{type:'button',class:'btn ghost',text:'ביטול',onclick:close});
    var overlay=h('div',{class:'overlay center product-entry-overlay'},h('div',{class:'dialog product-entry-dialog',role:'dialog','aria-modal':'true','aria-label':'הוספת מוצר'},h('h2',{text:'איך להוסיף את המוצר?'}),manual,scan,cancel));
    overlay.addEventListener('click',function(event){if(event.target===overlay)close();});
    overlay.addEventListener('keydown',function(event){if(event.key==='Escape'){event.stopPropagation();close();}if(event.key==='Tab'){var controls=[manual,scan,cancel],index=controls.indexOf(document.activeElement);event.preventDefault();controls[(index+(event.shiftKey?-1:1)+3)%3].focus();}});
    document.body.appendChild(overlay);manual.focus();
  }

  var editorCounter=0;
  function openForm(existing, opts) {
    opts=opts||{};
    var prefill=opts.prefill||{};
    var editing=!!existing;
    var previousFocus=document.activeElement;
    var originalQuantity=editing?existing.quantity:0;
    var adding=editing&&opts.addQuantity!=null;
    function addedQuantity(quantity){return adding?quantity:Math.max(0,quantity-originalQuantity);}
    var state=opts.stateOverride||{
      name:editing?itemName(existing):prefill.name||'',
      nameEn:editing?existing.nameEn:prefill.nameEn,
      nameHe:editing?existing.nameHe:prefill.nameHe,
      quantity:editing?(adding?opts.addQuantity:existing.quantity):prefill.quantity!=null?prefill.quantity:1,
      unit:editing?existing.unit:prefill.unit||'pack',
      unitPriceAgorot:editing?existing.unitPriceAgorot:prefill.unitPriceAgorot,
      categoryId:editing?opts.categoryId||existing.categoryId:prefill.categoryId||'other',
      location:editing?opts.location||existing.location:prefill.location||defaultInventoryLocation(),
      locationSource:editing?existing.locationSource:prefill.locationSource,
      packageSize:editing?existing.packageSize:prefill.packageSize,dataSource:editing?existing.dataSource:prefill.dataSource,
      note:editing?existing.note||'':'',
      desiredAmount:editing?existing.desiredAmount||0:0,
      expiryDate:editing?(adding?opts.expiryDate||'':existing.noExpiry?'':existing.expiryDate||''):prefill.expiryDate||'',
      barcode:editing?existing.barcode:prefill.barcode,
      emoji:editing?existing.emoji:prefill.emoji,
      imageUrl:editing?existing.imageUrl||null:prefill.imageUrl||null,photoRevision:0,
      imageFull:editing?fullImageFor(existing):prefill.imageFull||prefill.image||null,
      imageThumb:editing?thumbImageFor(existing):prefill.imageThumb||prefill.image||null
    };
    var saving=false, closed=false, suggestions=[], activeIndex=-1, searchTimer;
    var titleId='product-editor-title-'+(++editorCounter);
    var overlay=h('div',{class:'overlay editor-overlay'});
    var sheet=h('div',{class:'sheet product-editor',role:'dialog','aria-modal':'true','aria-labelledby':titleId});
    var body=h('div',{class:'sheet-body product-editor-body'});
    var headerLocation=h('p',{class:'editor-breadcrumb'});
    var title=h('h2',{class:'sheet-title',id:titleId,tabindex:'-1',text:adding?'הוספה למלאי · '+itemName(existing):editing?'עריכת מוצר':'מוצר חדש בבית'});
    var closeButton=h('button',{class:'sheet-close',type:'button','aria-label':'סגירה',onclick:function(){close();}},'✕');
    sheet.appendChild(h('div',{class:'grabber'}));
    sheet.appendChild(h('div',{class:'sheet-header editor-header'},h('div',{},title,headerLocation),closeButton));

    var prevReopen=reopenTop;
    var myReopen=function(){
      var snapshot=Object.assign({},state,{name:nameInput.value,note:noteInput.value,priceDraft:price.input.value,targetDraft:targetInput.value});
      close(true);
      openForm(existing,Object.assign({},opts,{prefill:prefill,stateOverride:snapshot}));
    };
    reopenTop=myReopen;
    function close(force) {
      if(closed || (saving && force!==true))return;
      closed=true;
      clearTimeout(searchTimer);
      window.removeEventListener('resize',fitEditorViewport);
      if(window.visualViewport){window.visualViewport.removeEventListener('resize',fitEditorViewport);window.visualViewport.removeEventListener('scroll',fitEditorViewport);}
      if(unitChoice)unitChoice.destroy();
      if(categoryChoice)categoryChoice.destroy();
      overlay.remove();
      if(reopenTop===myReopen)reopenTop=prevReopen;
      if(previousFocus && previousFocus.isConnected)previousFocus.focus({preventScroll:true});
      if(force!==true&&opts.onCancel)opts.onCancel();
    }
    overlay.addEventListener('click',function(event){if(event.target===overlay)close();});
    overlay.addEventListener('keydown',function(event){
      if(event.key==='Escape'){event.preventDefault();close();return;}
      if(event.key!=='Tab')return;
      var focusable=Array.prototype.slice.call(sheet.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]')).filter(function(el){return el.getClientRects().length>0;});
      if(!focusable.length)return;
      var first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey && (document.activeElement===first || document.activeElement===title)){event.preventDefault();last.focus();}
      else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus();}
    });

    var photo=photoControl(state);
    var imageStatus=h('p',{class:'settings-help',role:'status'});
    async function loadScannedPhoto(){
      var revision=state.photoRevision;
      try{
        if(!state.imageUrl&&opts.loadBarcodePhoto&&state.barcode&&!state.imageFull){
          imageStatus.textContent='בודק תמונה במאגר…';
          var result=await lookupBarcode(state.barcode,true);
          if(closed||state.photoRevision!==revision)return;
          if(result.product)state.imageUrl=result.product.imageUrl||null;
        }
        if(!state.imageUrl||state.imageFull){imageStatus.textContent=state.imageFull?'':opts.loadBarcodePhoto?'לא נמצאה תמונה במאגר. אפשר לצלם או לבחור תמונה.':'';return;}
        imageStatus.textContent='טוען תמונת מוצר…';photo.render();
        var image=await fetchImageLocal(state.imageUrl);
        if(closed||state.photoRevision!==revision)return;
        if(image){state.imageFull=image;state.imageThumb=null;photo.render();imageStatus.textContent='';}
        else imageStatus.textContent='לא ניתן לשמור את התמונה לשימוש ללא אינטרנט כרגע.';
      }catch(error){if(!closed)imageStatus.textContent='לא ניתן לטעון תמונה כרגע. אפשר לצלם או לבחור תמונה.';}
    }
    if(state.imageUrl||opts.loadBarcodePhoto){setTimeout(function(){if(!closed){photo.row.parentNode.appendChild(imageStatus);loadScannedPhoto();}},0);}

    var nameInput=h('input',{class:'input editor-name',type:'text',dir:'auto',value:state.name,'aria-label':'שם המוצר',placeholder:'מה מוסיפים לבית?',autocomplete:'off'});
    var acBox=h('div',{class:'ac-box editor-suggestions',role:'listbox','aria-label':'הצעות למוצר',id:titleId+'-suggestions',style:'display:none'});
    nameInput.setAttribute('aria-controls',acBox.id);
    nameInput.setAttribute('aria-autocomplete','list');
    nameInput.setAttribute('role','combobox');
    nameInput.setAttribute('aria-expanded','false');
    var categoryChoice=window.HomeDropdown.create({label:'קטגוריה',value:state.categoryId,
      options:CATEGORIES.map(function(cat){return{value:cat.id,label:cat.emoji+' '+t('categories.'+cat.id)};}),
      onChange:function(value){state.categoryId=value;state.emoji=null;photo.render();}
    });
    var identity=h('section',{class:'product-identity','aria-label':'פרטי המוצר'},
      h('div',{class:'editor-identity-fields'},h('label',{class:'editor-caption'},'שם המוצר',nameInput),acBox,
        h('div',{class:'editor-category'},h('span',{class:'editor-caption',text:'קטגוריה'}),categoryChoice.element)),
      h('div',{class:'editor-photo'},photo.row,photo.input));
    if(state.packageSize)identity.querySelector('.editor-identity-fields').appendChild(h('p',{class:'product-pack-size',text:'תכולת האריזה: '+state.packageSize}));
    if(state.dataSource==='priceil')identity.querySelector('.editor-identity-fields').appendChild(h('a',{class:'product-data-source',href:'https://priceil.dev/developers',target:'_blank',rel:'noopener noreferrer',text:'מקור נתוני המוצר: PriceIL'}));
    body.appendChild(identity);

    function closeSuggestions(){acBox.style.display='none';acBox.innerHTML='';nameInput.setAttribute('aria-expanded','false');nameInput.removeAttribute('aria-activedescendant');suggestions=[];activeIndex=-1;}
    function chooseFood(food){
      nameInput.value=foodLabel(food);state.name=nameInput.value;
      state.nameEn=food.name||null;state.nameHe=food.he||null;state.emoji=food.emoji||null;
      if(food.category){state.categoryId=food.category;categoryChoice.value=food.category;}
      if(food.unit && UNITS.indexOf(food.unit)!==-1){state.unit=food.unit;unitChoice.value=food.unit;}
      photo.render();closeSuggestions();updateSummary();
    }
    function highlightSuggestion(){
      Array.prototype.forEach.call(acBox.children,function(row,index){row.classList.toggle('active',index===activeIndex);row.setAttribute('aria-selected',String(index===activeIndex));});
      if(activeIndex>=0)nameInput.setAttribute('aria-activedescendant',titleId+'-food-'+activeIndex);
    }
    function showSuggestions(){
      if(closed)return;
      suggestions=foodSearch(nameInput.value.trim());activeIndex=-1;acBox.innerHTML='';
      if(!nameInput.value.trim() || !suggestions.length){closeSuggestions();return;}
      suggestions.forEach(function(food,index){
        acBox.appendChild(h('div',{class:'ac-item',role:'option',id:titleId+'-food-'+index,'aria-selected':'false',
          onpointerdown:function(event){if(event.pointerType!=='touch')event.preventDefault();},
          onclick:function(){chooseFood(food);nameInput.focus();}},
          h('span',{class:'ac-emoji',text:food.emoji}),h('span',{class:'ac-name',text:foodLabel(food)})));
      });
      acBox.style.display='block';nameInput.setAttribute('aria-expanded','true');
    }
    nameInput.addEventListener('input',function(){
      state.name=nameInput.value;state.nameEn=null;state.nameHe=null;state.emoji=null;
      nameInput.removeAttribute('aria-invalid');if(footerError)footerError.textContent='';clearTimeout(searchTimer);searchTimer=setTimeout(showSuggestions,100);
    });
    nameInput.addEventListener('blur',function(){clearTimeout(searchTimer);searchTimer=setTimeout(closeSuggestions,170);});
    nameInput.addEventListener('keydown',function(event){
      if(acBox.style.display==='none')return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeSuggestions();}
      else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        event.preventDefault();activeIndex=(activeIndex+(event.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length;highlightSuggestion();
      } else if(event.key==='Enter'&&activeIndex>=0){event.preventDefault();chooseFood(suggestions[activeIndex]);}
    });

    var quantityInput=h('input',{class:'editor-quantity-input',type:'text',inputmode:'decimal',dir:'ltr',value:formatQty(state.quantity),'aria-label':adding?'כמות להוספה':'כמות במלאי'});
    var minus=h('button',{class:'step-btn',type:'button','aria-label':'הפחתת הכמות',onclick:function(){
      state.quantity=Math.max(0,state.quantity-1);quantityInput.value=formatQty(state.quantity);quantityInput.removeAttribute('aria-invalid');updateSummary();
    }},'−');
    var plus=h('button',{class:'step-btn primary',type:'button','aria-label':'הגדלת הכמות',onclick:function(){
      state.quantity=state.quantity+1;quantityInput.value=formatQty(state.quantity);quantityInput.removeAttribute('aria-invalid');updateSummary();
    }},'+');
    var unitChoice=window.HomeDropdown.create({label:'יחידת מידה',value:state.unit,
      options:UNITS.map(function(unit){return{value:unit,label:t('units.'+unit)};}),
      onChange:function(value){state.unit=value;updateSummary();}
    });
    quantityInput.addEventListener('input',function(){
      try{state.quantity=parseStockQuantity(quantityInput.value);quantityInput.removeAttribute('aria-invalid');}
      catch(e){quantityInput.setAttribute('aria-invalid','true');}
      updateSummary();
    });
    var stock=h('section',{class:'editor-section editor-stock','aria-label':'כמות ומחיר'},
      h('h3',{class:'editor-section-title',text:'כמה יש בבית?'}),
      h('div',{class:'editor-stock-controls'},h('div',{class:'stepper editor-quantity'},minus,quantityInput,plus),
        h('div',{class:'editor-unit'},unitChoice.element)));
    var price=priceField(adding?null:state.unitPriceAgorot,function(){return addedQuantity(state.quantity);});
    if(state.priceDraft!=null)price.input.value=state.priceDraft;
    else if(adding&&opts.priceDraft!=null)price.input.value=opts.priceDraft;
    stock.appendChild(price.element);
    var where=h('section',{class:'editor-section editor-place','aria-label':'מיקום בבית'},
      h('h3',{class:'editor-section-title',text:'איפה המוצר נמצא?'}),
      locationPicker(function(){return state.location;},function(value){state.location=value;state.locationSource='user';updateSummary();}));
    body.appendChild(h('div',{class:'editor-main-grid'},stock,where));

    var targetInput=h('input',{class:'editor-quantity-input',type:'text',inputmode:'decimal',dir:'ltr',value:state.targetDraft!=null?state.targetDraft:formatQty(state.desiredAmount),'aria-label':'כמות רצויה בבית'});
    function changeTarget(delta){
      var value;
      try{value=parseStockQuantity(targetInput.value||'0');}
      catch(error){targetInput.setAttribute('aria-invalid','true');targetInput.focus();return;}
      targetInput.value=formatQty(Math.max(0,value+delta));
      targetInput.removeAttribute('aria-invalid');
      if(footerError)footerError.textContent='';
    }
    targetInput.addEventListener('input',function(){
      try{parseStockQuantity(targetInput.value||'0');targetInput.removeAttribute('aria-invalid');}
      catch(error){targetInput.setAttribute('aria-invalid','true');}
    });
    var targetStepper=h('div',{class:'stepper editor-quantity editor-target',role:'group','aria-label':'כמות רצויה בבית'},
      h('button',{class:'step-btn',type:'button','aria-label':'הפחתת הכמות הרצויה',onclick:function(){changeTarget(-1);}},'−'),
      targetInput,
      h('button',{class:'step-btn primary',type:'button','aria-label':'הגדלת הכמות הרצויה',onclick:function(){changeTarget(1);}},'+'));
    var noteInput=h('textarea',{class:'input note',rows:'2',value:state.note,'aria-label':'הערה למוצר',placeholder:'מותג מועדף, גודל אריזה או תזכורת לקנייה הבאה'});
    // textarea values are properties, not HTML value attributes.
    noteInput.value=state.note;
    where.appendChild(h('div',{class:'editor-location-details'},
      h('div',{class:'editor-detail-field'},h('h3',{class:'editor-section-title',text:'הערות'}),noteInput)));
    var expiryInput=h('input',{class:'input',type:'date',value:state.expiryDate,'aria-label':'תאריך תפוגה',oninput:function(){state.expiryDate=this.value;updateExpiryChoice();}});
    var expirySummary=h('span',{class:'expiry-selection',role:'status'});
    var expiryChoices=h('div',{class:'expiry-quick-choices','aria-label':'בחירת תוקף מהירה'});
    function updateExpiryChoice(){
      expirySummary.textContent=state.expiryDate?new Date(state.expiryDate+'T12:00:00').toLocaleDateString('he-IL',{day:'numeric',month:'long',year:'numeric'}):'';
      expiryChoices.querySelectorAll('button').forEach(function(button){button.setAttribute('aria-pressed',String(!!state.expiryDate&&state.expiryDate===Home.expiryPreset(button.dataset.offset)));});
    }
    [['1','מחר'],['7','בעוד שבוע'],['14','שבועיים'],['month','חודש']].forEach(function(option){
      expiryChoices.appendChild(h('button',{type:'button',class:'expiry-quick','data-offset':option[0],text:option[1],onclick:function(){state.expiryDate=Home.expiryPreset(option[0]);expiryInput.value=state.expiryDate;updateExpiryChoice();}}));
    });
    var clearExpiry=h('button',{type:'button',class:'expiry-clear','aria-label':'ניקוי תאריך תפוגה',text:'ניקוי',onclick:function(){state.expiryDate='';expiryInput.value='';updateExpiryChoice();}});
    stock.appendChild(h('section',{class:'editor-expiry'},
      h('h3',{class:'editor-section-title',text:'תאריך תפוגה'}),expiryChoices,
      h('div',{class:'expiry-exact'},expiryInput,clearExpiry),expirySummary));
    updateExpiryChoice();
    stock.appendChild(h('div',{class:'editor-location-details'},h('div',{class:'editor-detail-field'},h('h3',{class:'editor-section-title',text:'כמות רצויה בבית'}),targetStepper)));
    var purchaseInput=h('input',{type:'checkbox','aria-label':'קנייה חדשה',checked:opts.purchase===true});purchaseInput.checked=opts.purchase===true;
    stock.appendChild(h('label',{class:'purchase-choice'},purchaseInput,h('span',{text:'קנייה חדשה — לרשום כהוצאה'})));
    if(editing&&window.HomePackages){
      var batchList=h('div',{class:'package-list'},h('h3',{class:'editor-section-title',text:'האריזות בבית'}));
      var batchDraft=window.HomePackages.normalize(existing).batches;
      batchDraft.forEach(function(batch){var date=h('input',{class:'input',type:'date',value:batch.expiryDate||'','aria-label':'תוקף אריזות '+batch.id,oninput:function(){batch.expiryDate=this.value||null;}});batchList.appendChild(h('label',{class:'package-row'},h('span',{text:formatQty(batch.quantity)+' '+t('units.'+existing.unit)}),date));});
      where.appendChild(batchList);
    }
    // A single reading/tab order for manual entry, scan review and editing.
    var photoSection=identity.querySelector('.editor-photo');
    var categorySection=identity.querySelector('.editor-category');
    var expirySection=stock.querySelector('.editor-expiry');
    var targetSection=stock.querySelector('.editor-location-details');
    var noteSection=where.querySelector('.editor-location-details');
    var packagesSection=where.querySelector('.package-list');
    var quantityTitle=stock.querySelector('.editor-section-title');
    var quantityControls=stock.querySelector('.editor-stock-controls');
    var purchaseChoice=stock.querySelector('.purchase-choice');
    var priceSection=h('section',{class:'editor-price-section'},price.element,purchaseChoice);
    if(noteSection)noteSection.remove();if(packagesSection)packagesSection.remove();
    quantityTitle.textContent='כמה יש';
    var unitSection=quantityControls.querySelector('.editor-unit');
    unitSection.prepend(h('h3',{class:'editor-section-title',text:'סוג'}));
    stock.replaceChildren(h('div',{class:'editor-amount'},quantityTitle,quantityControls.querySelector('.editor-quantity')),unitSection,targetSection);
    identity.querySelector('.editor-identity-fields').appendChild(photoSection);
    body.replaceChildren(identity,categorySection,stock,priceSection,expirySection,where,noteSection);
    if(adding){
      quantityTitle.textContent='כמות להוספה';
      unitSection.replaceChildren(h('h3',{class:'editor-section-title',text:'יחידת מידה'}),h('span',{text:t('units.'+state.unit)}));
      targetSection.remove();
      var currentStock=h('p',{class:'editor-breadcrumb',text:'במלאי כרגע '+formatQty(originalQuantity)+' '+t('units.'+state.unit)});
      body.replaceChildren(currentStock,stock,expirySection,priceSection);
      if(opts.unitMismatch)currentStock.after(h('p',{role:'status',text:'יחידות המידה שונות. הזינו כמות להוספה ביחידה של המוצר הקיים.'}));
    }else if(packagesSection)body.appendChild(packagesSection);
    sheet.appendChild(body);

    var consequence=h('div',{class:'editor-save-summary','aria-live':'polite'});
    var footerError=h('p',{class:'editor-error',role:'alert'});
    var saveLabel=adding?'אישור הוספה':editing?'שמירת שינויים':'הוספת מוצר';
    var saveButton=actionButton(saveLabel,'check','btn save editor-save',save);
    var deleteButton=editing&&!adding?h('button',{class:'editor-delete',type:'button','aria-label':'מחיקת מוצר',title:'מחיקת מוצר',onclick:function(){confirmDelete(existing,function(){close(true);});}},uiIcon('trash')):null;
    sheet.appendChild(h('footer',{class:'product-editor-footer'},consequence,footerError,
      h('div',{class:'editor-actions'+(deleteButton?' with-delete':'')},deleteButton,saveButton)));

    function updateSummary(){
      if(!price)return;
      if(footerError)footerError.textContent='';
      price.update();
      var space=SPACES.filter(function(s){return s.id===locationSpace(state.location);})[0];
      headerLocation.textContent=space.label+(state.location==='House'?'':' / '+t('locations.'+state.location));
      minus.disabled=state.quantity<=0;
      if(quantityInput.getAttribute('aria-invalid')==='true'){
        consequence.textContent='הזינו כמות תקינה מאפס ומעלה.';return;
      }
      try{
        var unitPrice=parseUnitPrice(price.input.value);
        var added=addedQuantity(state.quantity);
        var amount=purchaseInput&&purchaseInput.checked?purchaseAmount(added,unitPrice):null;
        consequence.textContent=amount!==null ? 'תוספת של '+formatQty(added)+' '+t('units.'+state.unit)+' · הוצאה חדשה '+formatMoney(amount) :
          '';
        consequence.classList.toggle('has-expense',amount!==null);
      }catch(e){consequence.textContent='בדקו את המחיר: עד שתי ספרות אחרי הנקודה.';}
    }
    purchaseInput.addEventListener('change',updateSummary);
    price.input.addEventListener('input',updateSummary);
    updateSummary();
    function setSaving(value){
      saving=value;saveButton.disabled=value;closeButton.disabled=value;
      if(deleteButton)deleteButton.disabled=value;
      body.inert=value;
      saveButton.querySelector('span:last-child').textContent=value?'שומר…':saveLabel;
    }
    function save(createSeparate){
      if(saving)return;
      if(adding){saveValidated();return;}
      var typed=Home.nameKey(nameInput.value);
      if(!typed||(editing&&typed===Home.nameKey(itemName(existing)))){saveValidated();return;}
      var scanned=(!editing&&opts.loadBarcodePhoto)?state.barcode:null;
      var scannedKey=window.HomeBarcode.key(scanned);
      setSaving(true);footerError.textContent='';
      window.PantryDB.getAll().then(function(rows){
        var barcodeMatch=scannedKey&&rows.find(function(row){return window.HomeBarcode.key(row.barcode)===scannedKey;});
        var duplicate=barcodeMatch||rows.find(function(row){return (!editing||row.id!==existing.id)&&[row.name,row.nameHe,row.nameEn].some(function(value){return value&&Home.nameKey(value)===typed;});});
        setSaving(false);
        if(!duplicate){saveValidated();return;}
        if(!editing){
          var quantity;
          try{quantity=parseStockQuantity(quantityInput.value);price.read();}
          catch(error){footerError.textContent='בדקו שהכמות והמחיר תקינים.';return;}
          function addToExisting(){
            var sameUnit=duplicate.unit===state.unit;
            close(true);
            openAddUnits(duplicate,opts.onCancel,opts.onSaved,{addQuantity:sameUnit?quantity:0,
              unitMismatch:!sameUnit,expiryDate:state.expiryDate,purchase:purchaseInput.checked,
              scannedBarcode:scanned,priceDraft:sameUnit?price.input.value:undefined});
          }
          if(scannedKey&&duplicate.barcode&&!barcodeMatch){
            if(createSeparate===true){saveValidated();return;}
            footerError.textContent='כבר קיים מוצר בשם זה עם ברקוד אחר.';
            footerError.appendChild(h('span',{class:'editor-actions'},
              h('button',{type:'button',class:'btn ghost duplicate-open',text:'הוספת כמות למוצר הקיים',onclick:addToExisting}),
              h('button',{type:'button',class:'btn save duplicate-create',text:'יצירת מוצר חדש',onclick:function(){save(true);}})));
          }else addToExisting();
          return;
        }
        nameInput.setAttribute('aria-invalid','true');
        footerError.textContent='המוצר ״'+itemName(duplicate)+'״ כבר קיים במלאי.';
        footerError.appendChild(h('button',{type:'button',class:'btn ghost duplicate-open',text:'פתיחת המוצר הקיים',onclick:function(){
          close(true);openForm(duplicate,{onSaved:opts.onSaved});
        }}));
      }).catch(function(){setSaving(false);footerError.textContent='לא ניתן לבדוק אם המוצר קיים כרגע. נסו שוב.';});
    }
    function saveValidated(){
      if(saving)return;
      footerError.textContent='';
      var quantity,desired,unitPrice;
      if(!nameInput.value.trim()){
        nameInput.setAttribute('aria-invalid','true');nameInput.focus();consequence.textContent='';footerError.textContent='מה שם המוצר?';return;
      }
      try{quantity=parseStockQuantity(quantityInput.value);}catch(e){quantityInput.setAttribute('aria-invalid','true');quantityInput.focus();consequence.textContent='';footerError.textContent='הזינו כמות תקינה מאפס ומעלה.';return;}
      try{desired=parseStockQuantity(targetInput.value||'0');}catch(e){targetInput.setAttribute('aria-invalid','true');targetInput.focus();footerError.textContent='הזינו כמות רצויה תקינה מאפס ומעלה.';return;}
      try{unitPrice=price.read();}catch(e){consequence.textContent='';footerError.textContent='הזינו מחיר תקין עם עד שתי ספרות אחרי הנקודה.';return;}
      if(adding&&quantity<=0){quantityInput.focus();footerError.textContent='הזינו כמות גדולה מאפס להוספה.';return;}
      var added=addedQuantity(quantity);
      state.quantity=quantity;
      if(adding)quantity=originalQuantity+added;
      var name=nameInput.value.trim();
      var match=foodMatch(name);
      var names=resolveNames(name,state.nameEn,state.nameHe);
      var payload={name:name,nameEn:names.nameEn,nameHe:names.nameHe,quantity:quantity,
        unit:state.unit,unitPriceAgorot:unitPrice,categoryId:state.categoryId,
        location:state.location,locationSource:state.locationSource||'inferred',note:noteInput.value.trim()||null,desiredAmount:desired,
        expiryDate:state.expiryDate||null,noExpiry:false,
        packageSize:state.packageSize||null,dataSource:state.dataSource||null,imageUrl:state.imageUrl||null,barcode:state.barcode||null,emoji:state.emoji||(match&&match.emoji)||null};
      if(payload.categoryId==='other'&&match&&match.category)payload.categoryId=match.category;
      if(window.HomePackages){
        if(editing){var base=window.HomePackages.normalize(Object.assign({},existing,{batches:batchDraft}));
          if(added)payload.batches=window.HomePackages.add(base,added,state.expiryDate).batches;
          else {if(base.batches.length===1&&state.expiryDate!==(existing.expiryDate||''))base.batches[0].expiryDate=state.expiryDate||null;payload.batches=window.HomePackages.normalize(Object.assign({},base,{quantity:quantity})).batches;}
        }
      }
      var previousHash=editing?existing.imageHash:null;
      var savedId=null;
      setSaving(true);
      var image=!adding&&state.imageFull?storeImagePair({full:state.imageFull,thumb:state.imageThumb}):Promise.resolve(null);
      image.then(async function(hash){
        if(adding){
          var current=await window.PantryDB.getItem(existing.id);
          if(!current||current.unit!==existing.unit)throw new Error('stock-changed');
          var updated=Object.assign({},current,{quantity:current.quantity+added,unitPriceAgorot:unitPrice==null?current.unitPriceAgorot:unitPrice});
          if(!current.barcode&&opts.scannedBarcode){
            var scannedKey=window.HomeBarcode.key(opts.scannedBarcode);
            var stock=await window.PantryDB.getAll();
            if(scannedKey&&!stock.some(function(row){return row.id!==current.id&&window.HomeBarcode.key(row.barcode)===scannedKey;})){
              updated.barcode=opts.scannedBarcode;
            }
          }
          if(window.HomePackages)updated.batches=window.HomePackages.add(current,added,state.expiryDate).batches;
          else updated.expiryDate=current.expiryDate||state.expiryDate||null;
          return window.PantryDB.put(updated);
        }
        payload.imageHash=hash;payload.image=null;
        return editing?window.PantryDB.put(Object.assign({},existing,payload)):window.PantryDB.create(payload);
      }).then(function(saved){
        savedId=saved.id;
        if(editing)Object.assign(existing,saved);
        if(added){recordDelta(added);if(purchaseInput.checked)recordExpense(adding?Object.assign({},saved,{unitPriceAgorot:unitPrice}):saved,added);}
      }).then(function(){
        if(adding||!payload.barcode)return;
        return window.PantryDB.putBarcode(Object.assign({barcode:payload.barcode,name:payload.nameEn||payload.name,he:payload.nameHe||'',categoryId:payload.categoryId,unit:payload.unit,location:payload.location,locationSource:payload.locationSource,emoji:payload.emoji,imageUrl:state.imageUrl||null,packageSize:state.packageSize||null,dataSource:state.dataSource||null,source:'user'},state.photoRevision>0?{imageHash:payload.imageHash,image:state.imageFull||null}:{})).catch(function(){});
      }).then(function(){if(!adding&&previousHash&&previousHash!==payload.imageHash)return releaseImage(previousHash).catch(function(){});}).then(function(){close(true);return opts.onSaved?opts.onSaved():refresh();}).then(function(){
        var next=cardRefs[savedId]?cardRefs[savedId].querySelector('.item-open'):document.querySelector('.nav-link.active');
        if(next&&next.isConnected)next.focus({preventScroll:true});
      }).catch(function(error){
        console.error('Product save failed',error);
        if(!closed){setSaving(false);footerError.textContent=error.message==='stock-changed'?'המוצר או יחידת המידה השתנו. פתחו שוב את המוצר לפני ההוספה.':'לא ניתן לשמור כרגע. הפרטים נשמרו בטופס, נסו שוב.';}
      });
    }
    function fitEditorViewport(){
      var view=window.visualViewport;
      overlay.style.height=(view?view.height:window.innerHeight)+'px';
      overlay.style.top=(view?view.offsetTop:0)+'px';
      overlay.style.bottom='auto';
    }
    window.addEventListener('resize',fitEditorViewport);
    if(window.visualViewport){window.visualViewport.addEventListener('resize',fitEditorViewport);window.visualViewport.addEventListener('scroll',fitEditorViewport);}
    fitEditorViewport();
    overlay.appendChild(sheet);document.body.appendChild(overlay);
    setTimeout(function(){if(!closed)title.focus({preventScroll:true});},40);
  }

  // ---- Delete confirm ----
  function confirmDelete(item,afterClose){
    var busy=false,previousFocus=document.activeElement,snapshot=JSON.parse(JSON.stringify(item));
    var error=h('p',{class:'editor-error',role:'alert'});
    function close(){if(busy)return;overlay.remove();if(previousFocus&&previousFocus.isConnected)previousFocus.focus({preventScroll:true});}
    var cancel=h('button',{class:'btn cancel',type:'button',text:t('deleteConfirm.cancel'),onclick:close});
    var remove=h('button',{class:'btn danger',type:'button',text:t('deleteConfirm.confirm'),onclick:function(){
      if(busy)return;busy=true;remove.disabled=true;cancel.disabled=true;error.textContent='';
      window.PantryDB.remove(item.id).then(function(){
        items=items.filter(function(row){return row.id!==item.id;});
        busy=false;close();if(afterClose)afterClose();
        // A deleted scanned item must not leave an empty scanner review page.
        if(currentView==='scanner')currentView='inventory';
        return refresh().then(function(){showToast('המוצר נמחק. היסטוריית ההוצאות נשמרה.',function(){
          window.PantryDB.put(snapshot).then(function(){return refresh();}).catch(function(){showToast('לא ניתן לשחזר כרגע.');});
        });});
      }).catch(function(){busy=false;remove.disabled=false;cancel.disabled=false;error.textContent='המחיקה לא הושלמה. נסו שוב.';});
    }});
    var overlay=h('div',{class:'overlay center delete-confirm-overlay'},h('div',{class:'dialog',role:'dialog','aria-modal':'true','aria-label':t('deleteConfirm.title')},
      h('h2',{text:t('deleteConfirm.title')}),h('p',{text:t('deleteConfirm.message',{name:itemName(item)})}),error,h('div',{class:'actions'},cancel,remove)));
    overlay.addEventListener('click',function(event){if(event.target===overlay)close();});
    overlay.addEventListener('keydown',function(event){
      if(event.key==='Escape'){event.stopPropagation();close();}
      if(event.key==='Tab'){event.preventDefault();(document.activeElement===cancel?remove:cancel).focus();}
    });
    document.body.appendChild(overlay);cancel.focus();
  }

  // ---- Monthly restock view ----
  function openMonthly(opts) {
    currentView="expenses";pageAddress("expenses");
    opts = opts || {};
    var previousFocus=document.activeElement;
    recomputeShortfall();
    var log = window.PantryDB.getMonthlyLog();
    var current = ym();
    var keys = Home.expenseMonths(current,log);

    var overlay = h('div', { class: 'kitchen-workspace standalone-page',id:'main-content' });
    var content = h('div', { class: 'monthly-content' });

    function monthLabel(key) {
      var parts = key.split('-');
      var d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
      try {
        return d.toLocaleDateString('he-IL', {
          month: 'long',
          year: 'numeric',
        });
      } catch (e) {
        return key;
      }
    }

    function renderContent(key) {
      content.innerHTML = '';
      var e = log[key] || { restocked: 0, consumed: 0, shortfall: [] };
      // For the current month, show a live shortfall.

      var purchases = (e.expenses || []).slice().sort(function(a,b){return String(b.at||'').localeCompare(String(a.at||''));});
      content.appendChild(h('section',{class:'expense-summary','aria-label':'הוצאות החודש'},
        h('span',{class:'expense-heading',text:'הוצאות שנרשמו החודש'}),
        h('strong',{class:'expense-total',dir:'auto',text:formatMoney(expenseTotal(purchases))}),
        h('p',{text:purchases.length === 1 ? 'קנייה אחת' : purchases.length ? purchases.length+' קניות' : 'אין הוצאות החודש'})));
      if(purchases.length){
        var breakdown=Home.expensesBySpace(purchases),total=expenseTotal(purchases);
        var chart=h('section',{class:'expense-rooms','aria-label':'הוצאות לפי אזור בבית'},h('h3',{text:'לאן הכסף הלך?'}));
        SPACES.forEach(function(space){if(!breakdown[space.id])return;
          var share=total?Math.round(breakdown[space.id]/total*100):0;
          chart.appendChild(h('div',{class:'expense-room'},h('span',{},uiIcon(space.icon),space.label),
            h('div',{class:'expense-track','aria-hidden':'true'},h('i',{style:'width:'+share+'%'})),h('strong',{dir:'auto',text:formatMoney(breakdown[space.id])})));
        });content.appendChild(chart);
      }
      if(purchases.length) {
        var purchaseList=h('section',{class:'expense-list','aria-label':'פירוט הוצאות'},h('h2',{class:'expense-list-title',text:'פירוט הוצאות'}));
        purchases.forEach(function(entry){
          purchaseList.appendChild(h('div',{class:'expense-row'},
            h('div',{},h('strong',{text:entry.name,dir:'auto'}),h('span',{text:new Date(entry.at).toLocaleDateString('he-IL')+' · '+formatQty(entry.quantity)+' '+t('units.'+entry.unit)+' × '+formatMoney(entry.unitPriceAgorot)+(Number.isSafeInteger(entry.discountAgorot)&&entry.discountAgorot>0?' · הנחה '+formatMoney(entry.discountAgorot):'')})),
            h('strong',{class:'expense-row-amount',dir:'auto',text:formatMoney(entry.amountAgorot)}),
            h('button',{class:'expense-remove',type:'button','aria-label':'מחיקת רישום הוצאה של '+entry.name,onclick:function(){
              undoExpense(entry.id);log=window.PantryDB.getMonthlyLog();renderContent(key);
              showToast('רישום ההוצאה נמחק. המלאי לא השתנה.',function(){
                var latest=window.PantryDB.getMonthlyLog();
                if(!latest[key])latest[key]={restocked:0,consumed:0,shortfall:[],expenses:[]};
                if(!latest[key].expenses)latest[key].expenses=[];
                if(!latest[key].expenses.some(function(item){return item.id===entry.id;}))latest[key].expenses.push(entry);
                window.PantryDB.setMonthlyLog(latest);
                log=window.PantryDB.getMonthlyLog();
                if(content.isConnected)renderContent(select.value);
              });
            }},'×')));
        });
        content.appendChild(purchaseList);
      }

    }

    var select = window.HomeDropdown.create({
      label:t('monthly.month'),icon:'calendar',
      options:keys.map(function(key){return {value:key,label:monthLabel(key),description:key===current?'החודש הנוכחי':''};}),
      onChange:function(value){renderContent(value);}
    });

    var dialog = h(
      'div',
      { class: 'page-content monthly-page', role:'main','aria-label':t('monthly.title') },
      h(
        'div',
        { class: 'sheet-header' },
        h('h1', { class: 'page-title', text: t('monthly.title') })
      ),
      h('label', { class: 'field-label', text: t('monthly.month') }),
      select.element,
      content
    );
    overlay.appendChild(dialog);
    dialog.removeAttribute('aria-modal');dialog.setAttribute('role','main');
    var initial = opts.month && keys.indexOf(opts.month) !== -1 ? opts.month : current;
    select.value = initial;
    renderContent(initial);
    prepareWorkspace();mountWorkspace(overlay);
    dialog.setAttribute('tabindex','-1');dialog.focus({preventScroll:true});
  }

  // ---- Toast ----
  function showToast(message, undoFn, actionLabel) {
    if (!hasDOM()) return;
    var existing = document.querySelector('.toast');
    if (existing) existing.remove();
    var toast = h('div', { class: 'toast', role:'status', 'aria-live':'polite' }, h('span', { text: message }));
    var timer;
    function dismiss() {
      clearTimeout(timer);
      toast.remove();
    }
    if (undoFn) {
      toast.appendChild(
        h(
          'button',
          {
            class: 'toast-undo',
            onclick: function () {
              dismiss();
              undoFn();
            },
          },
          actionLabel||t('scan.undo')
        )
      );
    }
    document.body.appendChild(toast);
    timer = setTimeout(dismiss, 6000);
  }

  // ================= Smart barcode scanner =================

  // Find an existing inventory item that already carries this barcode.
  function itemByBarcode(code) {
    code = window.HomeBarcode.key(code);
    for (var i = 0; i < items.length; i++)
      if (items[i].barcode && window.HomeBarcode.key(items[i].barcode) === code) return items[i];
    return null;
  }

  // Success feedback: short vibration + a soft WebAudio beep (no asset needed).
  var audioCtx = null;
  function scanFeedback() {
    try {
      if (navigator.vibrate) navigator.vibrate(60);
    } catch (e) {}
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      g.gain.value = 0.05;
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start();
      setTimeout(function () { try { o.stop(); } catch (e) {} }, 110);
    } catch (e) {}
  }

  // Fetch + compress a remote (Open Food Facts) image to a local data URL so it
  // works offline afterwards. Resolves null on any failure (never a broken img).
  function fetchImageLocal(url) {
    return new Promise(function(resolve){
      var controller=new AbortController(),finished=false;
      function done(image){if(finished)return;finished=true;clearTimeout(timer);resolve(image);}
      var timer=setTimeout(function(){controller.abort();done(null);},8000);
      try{
        var source=new URL(url);
        if(source.protocol!=='https:'||!/(^|\.)open(food|beauty|products|petfood)facts\.(org|net)$/.test(source.hostname)){done(null);return;}
        fetch(source.href,{signal:controller.signal,credentials:'omit'}).then(function(response){return response.ok?response.blob():null;})
          .then(function(blob){if(!blob){done(null);return;}processImage(blob,function(pair){done(pair?pair.full:null);});}).catch(function(){done(null);});
      }catch(e){done(null);}
    });
  }

  function mapPublicProduct(product,code) {
    var name=String(product.product_name_en||product.product_name||product.generic_name||'').trim();
    var he=String(product.product_name_he||'').trim(),type=product.product_type||'food';
    if(!name&&!he)return Promise.resolve(null);
    var match=foodMatch(he||name),category=deriveCategory(product.categories_tags);
    var named=specificCategoryFromName([he,name,product.product_name,product.generic_name].filter(Boolean).join(' '));
    if(type==='beauty')category=['dental','hair','skincare','hygiene','care'].indexOf(named)>=0?named:'care';
    else if(type==='product')category=match?match.category:'household';
    else if(type==='petfood')category='pets';
    else if(named!=='other')category=named;
    else if(category==='other')category=categoryFromProductName([he,name,product.generic_name].filter(Boolean).join(' '));
    var image=product.image_front_url||product.image_front_small_url||product.image_small_url;
    try{var source=new URL(image);if(source.protocol!=='https:'||!/(^|\.)open(food|beauty|products|petfood)facts\.(org|net)$/.test(source.hostname))image=null;}catch(error){image=null;}
    var suggestedLocation=Home.scanLocation({name:name,he:he,categoryId:category,productType:type,categories_tags:product.categories_tags});
    return Promise.resolve({
      barcode:code,name:name,he:he||match&&match.he||'',productType:type,location:suggestedLocation,
      brand:String(product.brands||'').split(',')[0].trim(),size:String(product.quantity||'').trim(),packageSize:Home.packageSize(product.quantity)||Home.packageSize(product.product_quantity,product.product_quantity_unit),
      categoryId:category,unit:match&&match.unit||'pcs',emoji:match&&match.emoji||null,image:null,imageUrl:image||null,source:'off'
    });
  }

  function scanDisplayName(p) {
    return localName(p) || t('scan.unknownName');
  }

  // ---- Shared barcode lookup pipeline ----
  // THE single source of truth used by BOTH camera detection (single + session)
  // and manual barcode entry. Given a raw barcode, it resolves, in order:
  //   1) an existing inventory item carrying that barcode        -> 'inventory'
  //   2) the per-user saved barcode->product mapping / cache      -> 'cache'
  //   3) an Open Food Facts online lookup (cached on success)     -> 'off'
  //   4) otherwise a create-new-product fallback (barcode filled) -> 'new'
  //      ('offline' is a distinct new-product case with no network)
  // Never rejects; always resolves to a normalized { source, ... } descriptor.
  var israeliCatalog=null;
  function lookupIsraeliCatalog(code){
    if(!israeliCatalog){
      var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},2500);
      israeliCatalog=Promise.resolve().then(function(){return fetch('./data/israeli-products.json',{signal:controller.signal,credentials:'omit'});}).then(function(response){if(!response.ok)throw new Error('catalog');return response.json();}).then(function(data){return data.products||{};}).catch(function(){israeliCatalog=null;return {};}).finally(function(){clearTimeout(timer);});
    }
    return israeliCatalog.then(function(rows){
      var row=null;window.HomeBarcode.variants(code).some(function(alias){row=rows[alias];return !!row;});
      if(!row||typeof row.name!=='string'||!row.name.trim()||window.HomeBarcode.key(row.barcode)!==window.HomeBarcode.key(code))return null;
      return mapPublicProduct({product_name_he:row.name.slice(0,300),brands:row.brand||''},code).then(function(product){
        if(!product)return null;var embedded=row.name.match(/\d+(?:[.,]\d+)?\s*(?:ק[״"]?ג|גרם|גר|מ[״"]?ל|ליטר|kg|ml|g|l)(?=$|\s|[.,])/i);
        product.packageSize=row.weighted?null:Home.packageSize(row.quantity,row.unit)||Home.packageSize(embedded&&embedded[0]);product.size=product.packageSize||'';product.dataSource='priceil';product.source='priceil';return product;
      });
    });
  }
  var sharedBarcodeLookup=null;
  function lookupBarcode(code,refresh) {
    if(!sharedBarcodeLookup)sharedBarcodeLookup=window.HomeBarcode.createLookup({
      db:window.PantryDB,items:function(){return items;},online:function(){return navigator.onLine!==false;},
      fetch:function(url,options){return fetch(url,options);},map:mapPublicProduct
    });
    return sharedBarcodeLookup(code,refresh).then(async function(result){
      var current=result.product||result.item;
      if(!current||!current.packageSize){
        var extra=await lookupIsraeliCatalog(code);
        if(extra){
          if(result.source==='new'||result.source==='offline')result={source:'catalog',product:extra};
          else if(result.product)result.product=Object.assign({},result.product,{packageSize:extra.packageSize||null,dataSource:extra.packageSize?'priceil':result.product.dataSource});
          else if(result.item)result.item=Object.assign({},result.item,{packageSize:extra.packageSize||null,dataSource:extra.packageSize?'priceil':result.item.dataSource});
          if(result.product){try{await window.PantryDB.putBarcode(result.product);}catch(error){}}
        }
      }
      if(result.product)result.product=refineScannedProduct(result.product);
      return result;
    });
  }

  // Shared UI router: turn a lookupBarcode() result into the correct dialog.
  // Identical for camera single-scan and manual entry, so both paths behave the
  // same for the same barcode. onCancel/onSaved wire the calling flow.
  function openBarcodeResult(res, code, onCancel, onSaved) {
    if (res.source === 'inventory') { openAddUnits(res.item, onCancel, onSaved); return; }
    if (res.source === 'cache'||res.source==='catalog') {
      openBarcodeProduct({ barcode: code, product: res.product, hint: t('scan.fromCatalog') }, onCancel, onSaved);
      return;
    }
    if (res.source === 'off') {
      openBarcodeProduct({ barcode: code, product: res.product, hint: t('scan.fromOff') }, onCancel, onSaved);
      return;
    }
    // offline / new (not found / unreachable) -> create new, barcode prefilled.
    if (res.source === 'offline') showToast(t('scan.offline'));
    else if (res.reason === 'rate-limit') showToast('המאגר עמוס כרגע. אפשר למלא פרטים ידנית ולנסות שוב בעוד דקה.');
    else if (res.reason === 'unreachable') showToast(t('scan.offUnreachable'));
    else showToast(t('scan.notFound'));
    openBarcodeProduct({ barcode: code, product: res.product, isNew: true }, onCancel, onSaved);
  }

  function openScanner(){
    if(scannerCleanup)scannerCleanup();
    var aborted=false,host=h('div',{class:'overlay center scanner-shell'});
    function close(){aborted=true;if(scannerCleanup&&scannerCleanup!==close)scannerCleanup();host.remove();scannerCleanup=null;}
    var body=h('div',{class:'scanner-body'});
    host.appendChild(h('div',{class:'dialog scanner-dialog',role:'dialog','aria-modal':'true','aria-label':'סריקת ברקוד'},
      h('div',{class:'sheet-header'},h('h2',{text:'סריקת ברקוד'}),h('button',{type:'button',class:'sheet-close','aria-label':'סגירת הסורק',text:'✕',onclick:close})),body));
    host.addEventListener('keydown',function(event){if(event.key==='Escape'){event.stopPropagation();close();}});
    document.body.appendChild(host);scannerCleanup=close;
    function fallback(message){body.replaceChildren(h('p',{role:'status',text:message}),h('button',{type:'button',class:'btn ghost',text:'הוספה ידנית',onclick:function(){close();openForm(null);}}));}
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){fallback('המצלמה אינה זמינה בדפדפן הזה.');return;}
    body.appendChild(h('p',{role:'status',text:'פותח את הסורק…'}));
    loadZXing().then(function(){if(!aborted){body.replaceChildren();startScanner();}}).catch(function(){if(!aborted)fallback('לא ניתן לטעון את הסורק כרגע.');});
  }

  // Builds and runs the camera scanner UI. Assumes ZXing is loaded.
  function startScanner() {
    var nativeDetector=null,nativePending=false;
    if(window.BarcodeDetector){
      try{nativeDetector=new window.BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e']});}catch(error){}
    }
    var busy = false; // gate reads while a single-scan dialog is open
    var lastCode = null;
    var lastTime = 0;
    var closed = false;

    // Restrict to the 1D retail product symbologies (much more robust than
    // "try every format") and enable TRY_HARDER so slightly rotated / lower
    // quality codes still decode. This is the key fix for real EAN-13 codes
    // like 7290116537351 that failed under the default (all-format, no
    // try-harder, 2 fps) configuration.
    var SCAN_FORMATS = [
      ZXing.BarcodeFormat.EAN_13,
      ZXing.BarcodeFormat.UPC_A,
      ZXing.BarcodeFormat.UPC_E,
      ZXing.BarcodeFormat.EAN_8,
    ];
    var hints = new Map();
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, SCAN_FORMATS);
    hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
    // 2nd arg = ms between decode attempts. 80ms ≈ 12 attempts/sec (was 500 =
    // 2/sec), so a code in view is found far faster.
    var reader = new ZXing.MultiFormatReader();
    var captureCanvas=document.createElement('canvas'),captureContext;
    try{captureContext=captureCanvas.getContext('2d',{willReadFrequently:true});}catch(e){captureContext=captureCanvas.getContext('2d');}
    var controls = null;

    // Dev-only debug telemetry (see maybeAttachDebug). Cheap counters kept
    // regardless; the panel is only rendered when the debug flag is on.
    var dbg = { attempts: 0, lastAttempts: 0, fps: 0, lastCode: '-', w: 0, h: 0,
      running: false, format: '-', lastError: '-' };
    var dbgTimer = null;
    var dbgEls = null;

    // Own resilient decode loop state (see startLoop). We drive decoding
    // ourselves rather than relying on ZXing's decodeContinuously, whose loop
    // permanently STOPS on any non-decoding throw (e.g. decoding a not-yet-sized
    // video frame) — the root cause of "camera works but zero detections".
    var stream = null;
    var loopTimer = null;

    var overlay = h('div', { class: 'scanner-content' });
    var video = h('video', { class: 'scan-video' });
    video.muted=true;video.autoplay=true;video.playsInline=true;
    video.setAttribute('playsinline', 'true');
    video.setAttribute('muted', 'true');
    video.setAttribute('autoplay', 'true');
    var codeBadge = h('div', { class: 'scan-code', dir: 'ltr' });
    var frame = h('div', { class: 'scan-frame' }, video, h('div', { class: 'scan-reticle' }), codeBadge);
    var status = h('div', { class: 'scan-status', text: t('scan.point') });

    var torch=cameraTorch(status);
    var panel=h('div',{class:'scan-panel'},frame,status);
    var cameraTools=h('div',{class:'scanner-camera-tools'},
      h('button',{type:'button',class:'btn ghost',text:'מיקוד מחדש',onclick:function(){applyAdvancedCamera(true);}}),torch.button);
    panel.insertBefore(cameraTools,frame.nextSibling);
    overlay.appendChild(panel);
    var page=document.querySelector('.scanner-shell .scanner-body');
    if(!page)return;
    page.appendChild(overlay);
    scannerCleanup=close;

    // Pause decoding but KEEP the live stream (instant resume for the
    // single-scan result / manual dialogs). No camera re-acquisition needed.
    function pauseLoop() {
      dbg.running = false;
      if (loopTimer) { clearTimeout(loopTimer); loopTimer = null; }
    }
    // Full teardown: stop decoding, release the ZXing capture canvas, and stop
    // the camera tracks. Called on close.
    function stop() {
      torch.detach();
      pauseLoop();
      try { if (controls && controls.stop) controls.stop(); } catch (e) {}
      try { if (reader.reset) reader.reset(); } catch (e) {}
      try {
        if (stream && stream.getTracks) stream.getTracks().forEach(function (tr) { tr.stop(); });
      } catch (e) {}
      try { video.srcObject = null; } catch (e) {}
      stream = null;captureCanvas.width=0;captureCanvas.height=0;
    }

    // ---- Dev-only debug panel ----
    // Enabled via localStorage 'pantry.debug'==='1' or a ?debug=1 URL param.
    // Surfaces camera resolution, active decoder formats, live FPS (decode
    // attempts/sec), the last detected barcode, total attempts, and status.
    function debugOn() {
      try {
        return localStorage.getItem('pantry.debug') === '1' ||
          /[?&]debug=1/.test(location.search || '');
      } catch (e) { return false; }
    }
    function maybeAttachDebug() {
      if (!debugOn()) return;
      function row(label) {
        var val = h('span', { class: 'scan-debug-val', text: '-' });
        panel.appendChild(h('div', { class: 'scan-debug-row' },
          h('span', { class: 'scan-debug-label', text: label }), val));
        return val;
      }
      var box = h('div', { class: 'scan-debug' });
      panel.appendChild(box);
      panel.appendChild(h('div', { class: 'scan-debug-title', text: t('scan.debug.title') }));
      dbgEls = {
        camera: row(t('scan.debug.camera')),
        formats: row(t('scan.debug.formats')),
        fps: row(t('scan.debug.fps')),
        running: row(t('scan.debug.running')),
        frames: row(t('scan.debug.frames')),
        last: row(t('scan.debug.last')),
        format: row(t('scan.debug.format')),
        error: row(t('scan.debug.error')),
        status: row(t('scan.debug.status')),
      };
      dbgEls.formats.textContent = 'אירופי 13, אירופי 8, אמריקאי מלא ומקוצר';
      dbgTimer = setInterval(function () {
        dbg.fps = dbg.attempts - dbg.lastAttempts; // frames processed in the last second
        dbg.lastAttempts = dbg.attempts;
        dbgEls.camera.textContent = dbg.w && dbg.h ? dbg.w + '×' + dbg.h : '-';
        dbgEls.fps.textContent = String(dbg.fps);
        dbgEls.running.textContent = dbg.running ? t('scan.debug.yes') : t('scan.debug.no');
        dbgEls.running.classList.toggle('ok', !!dbg.running);
        dbgEls.frames.textContent = String(dbg.attempts);
        dbgEls.last.textContent = dbg.lastCode;
        dbgEls.format.textContent = {'EAN-13':'אירופי 13','EAN-8':'אירופי 8','UPC-A':'אמריקאי מלא','UPC-E':'אמריקאי מקוצר'}[dbg.format] || 'לא זוהה';
        dbgEls.error.textContent = dbg.lastError;
        dbgEls.error.classList.toggle('bad', dbg.lastError !== '-');
        dbgEls.status.textContent = (status.textContent || '').slice(0, 40);
      }, 1000);
    }
    function close() {
      if (closed) return;
      closed = true;
      if (dbgTimer) { clearInterval(dbgTimer); dbgTimer = null; }
      stop();
      overlay.remove();
      var host=page.closest('.scanner-shell');if(host)host.remove();
      scannerCleanup=null;
    }
    function flash() {
      frame.classList.add('hit');
      setTimeout(function () { frame.classList.remove('hit'); }, 320);
    }
    function hit() { flash(); scanFeedback(); }

    // Best-effort post-start camera tuning: continuous autofocus (where the
    // device/browser exposes it) and reading back the actual resolution for the
    // debug panel. Unsupported constraints are silently ignored — never fatal.
    function applyAdvancedCamera(manual) {
      var track=stream&&stream.getVideoTracks()[0];
      if(!track)return;
      var caps=track.getCapabilities?track.getCapabilities():{},modes=caps.focusMode||[];
      var focus=modes.indexOf('continuous')>=0?'continuous':modes.indexOf('single-shot')>=0?'single-shot':null;
      if(!focus){if(manual)status.textContent='הדפדפן אינו מאפשר שליטה במיקוד. הרחיקו מעט את הברקוד וודאו שיש אור טוב.';return;}
      var advanced=[{focusMode:focus}];
      if(caps.exposureMode&&caps.exposureMode.indexOf('continuous')>=0)advanced.push({exposureMode:'continuous'});
      updateCameraConstraints(track,advanced).then(function(){if(manual&&!closed)status.textContent='המיקוד האוטומטי פעיל';}).catch(function(){if(manual&&!closed)status.textContent='לא ניתן לשנות מיקוד דרך הדפדפן. נסו להרחיק מעט את המוצר.';});
    }

    // Map a ZXing BarcodeFormat enum value to a human label for the debug panel.
    var FORMAT_NAMES = {};
    (function () {
      var B = ZXing.BarcodeFormat;
      FORMAT_NAMES[B.EAN_13] = 'EAN-13';
      FORMAT_NAMES[B.UPC_A] = 'UPC-A';
      FORMAT_NAMES[B.UPC_E] = 'UPC-E';
      FORMAT_NAMES[B.EAN_8] = 'EAN-8';
    })();
    // NotFound/Checksum/Format => "no valid code in this frame": ignore & keep
    // looping. Anything else is a REAL error we surface (debug + never fatal).
    function isNoCode(err) {
      return err instanceof ZXing.NotFoundException ||
        err instanceof ZXing.ChecksumException ||
        err instanceof ZXing.FormatException;
    }

    // Explicitly acquire the REAR camera. We prefer facingMode:environment (the
    // proven path that already showed a rear preview) and, when the platform
    // exposes labels, refine to a back/rear/environment deviceId so multi-cam
    // devices don't grab a wide/ultrawide lens that focuses poorly on barcodes.
    function pickConstraints() {
      var base={audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}};
      if(!navigator.mediaDevices.enumerateDevices)return Promise.resolve(base);
      return navigator.mediaDevices.enumerateDevices().then(function(devices){
        var back=devices.filter(function(device){return device.kind==='videoinput'&&/back|rear|environment|אחור/i.test(device.label)&&!/ultra|telephoto|triple|dual|0[.,]5/i.test(device.label);})[0];
        if(back)base.video.deviceId={ideal:back.deviceId};
        return base;
      }).catch(function(){return base;});
    }

    function startDecode() {
      status.classList.remove('error');
      status.textContent = t('scan.point');
      pickConstraints()
        .then(function (constraints) { return navigator.mediaDevices.getUserMedia(constraints).catch(function(error){
          if(error.name!=='OverconstrainedError'&&error.name!=='NotFoundError')throw error;
          return navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});
        }); })
        .then(function (s) {
          if (closed) { s.getTracks().forEach(function (tr) { tr.stop(); }); return; }
          stream = s;
          video.srcObject = s;
          video.setAttribute('playsinline', 'true');
          var p = video.play();
          return Promise.resolve(p).then(function(){if(closed)return;torch.attach(s.getVideoTracks()[0]);applyAdvancedCamera();startLoop();});
        })
        .catch(function (err) {
          if (closed) return;
          status.textContent = t('scan.'+window.HomeBarcode.cameraErrorKey(err));
          status.classList.add('error');
          dbg.lastError = 'לא ניתן לגשת למצלמה';
        });
    }

    // The heart of the fix: our OWN frame-by-frame loop. It NEVER dies on an
    // unexpected throw, only decodes once the frame is genuinely ready (guarding
    // the 0×0-canvas throw that silently killed ZXing's own loop), ignores
    // "no code" exceptions, surfaces real ones, and keeps FPS/frame counters
    // that truly reflect decoding — visible in the debug overlay.
    function startLoop() {
      dbg.running = true;
      var DELAY = 90; // ~11 decode attempts/sec
      function tick() {
        if (closed || !dbg.running) return;
        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          dbg.w = video.videoWidth;
          dbg.h = video.videoHeight;
          dbg.attempts++; // FRAMES PROCESSED
          if(nativeDetector&&!nativePending){
            nativePending=true;
            nativeDetector.detect(video).then(function(results){
              if(!closed&&!busy&&dbg.running&&results.length)onCode(results[0].rawValue);
            }).catch(function(){nativeDetector=null;}).then(function(){nativePending=false;});
          }
          // Keep the main thread free for autofocus/preview on supported phones.
          // The bundled decoder still samples every fourth frame as a fallback.
          if(!nativeDetector||dbg.attempts%4===0)try {
            // Capture pixels explicitly. The legacy browser wrapper did not
            // decode otherwise valid live frames in the browser regression.
            // Keep the canvas sized to the current stream and use the same
            // core decode path verified by the image and video fixtures.
            var width=Math.min(video.videoWidth,1280),height=Math.max(1,Math.round(video.videoHeight*width/video.videoWidth));
            if(captureCanvas.width!==width||captureCanvas.height!==height){captureCanvas.width=width;captureCanvas.height=height;}
            var crop=dbg.attempts%2===0;
            var sourceHeight=crop?Math.round(video.videoHeight*.55):video.videoHeight;
            height=Math.max(1,Math.round(sourceHeight*width/video.videoWidth));
            if(captureCanvas.height!==height)captureCanvas.height=height;
            captureContext.drawImage(video,0,(video.videoHeight-sourceHeight)/2,video.videoWidth,sourceHeight,0,0,width,height);
            var luminance=new ZXing.HTMLCanvasElementLuminanceSource(captureCanvas,false);
            var bitmap=new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(luminance));
            var result = reader.decode(bitmap,hints);
            if (result) {
              var text = result.getText();
              dbg.lastCode = text;
              try {
                var fmt = result.getBarcodeFormat && result.getBarcodeFormat();
                dbg.format = FORMAT_NAMES[fmt] || String(fmt);
              } catch (e) {}
              onCode(text);
            }
          } catch (err) {
            if (!isNoCode(err)) dbg.lastError = 'לא ניתן לפענח את הברקוד';
          }
        }
        loopTimer = setTimeout(tick, DELAY);
      }
      tick();
    }

    // Re-arm after a single-scan / manual dialog was cancelled. Instant when the
    // stream is still live (OFF mode pauses rather than tears down); otherwise
    // re-acquires the camera.
    function resume() {
      if (closed) return;
      busy = false;
      lastCode = null;
      lastTime = 0;
      status.classList.remove('error');
      status.textContent = t('scan.point');
      codeBadge.classList.remove('show');
      if (stream && stream.active !== false) {
        startLoop();
      } else {
        startDecode();
      }
    }

    // Single-scan: resolve via the shared pipeline, then route to the same
    // dialogs that manual entry uses. resume() re-arms the camera on cancel;
    // closeSaved() closes the scanner + refreshes on success.
    function handleSingle(code) {
      lookupBarcode(code).then(function (res) {
        if(closed)return;
        openBarcodeResult(res, code, resume, closeSaved);
      });
    }

    // Called by single-scan dialogs on success (auto-close scanner + refresh).
    function closeSaved() {
      close();
      currentView='inventory';
      return refresh();
    }

    // Briefly surface the raw detected number so the user immediately knows a
    // scan landed (paired with the frame flash + beep + vibrate in hit()).
    function showCode(code) {
      codeBadge.textContent = code;
      codeBadge.classList.add('show');
    }

    function onCode(code) {
      code=window.HomeBarcode.normalize(code);
      var now = Date.now();
      if (closed||busy) return;
      if (window.HomeBarcode.key(code) === window.HomeBarcode.key(lastCode) && now - lastTime < 2500) return; // debounce dupes (~2.5s cooldown)
      lastCode = code;
      lastTime = now;
      hit();          // flash frame + beep + vibrate
      showCode(code); // show the detected barcode number
      busy=true;
      stop();
      status.textContent=t('scan.looking');
      handleSingle(code);
    }

    maybeAttachDebug();
    startDecode();
  }

  // Known product already in inventory: choose how many units to add, then
  // increment the existing item (no duplicate). onCancel/onSaved handle flow.
  function openAddUnits(item,onCancel,onSaved,details){
    openForm(item,Object.assign({addQuantity:1,onCancel:onCancel,onSaved:onSaved},details));
  }

  // Barcode recognition only prefills the same editor used everywhere else.
  function openBarcodeProduct(opts,onCancel,onSaved){
    var product=refineScannedProduct(opts.product||{}),barcode=String(opts.barcode||product.barcode||'');
    var existing=itemByBarcode(barcode);
    if(existing){openAddUnits(existing,onCancel,onSaved);return;}
    openForm(null,{review:true,loadBarcodePhoto:true,onCancel:onCancel,onSaved:onSaved,prefill:{
      barcode:barcode,name:product.he||product.name||'',nameHe:product.he||null,nameEn:product.name||null,
      categoryId:product.categoryId||'other',unit:product.source==='user'&&UNITS.indexOf(product.unit)>=0?product.unit:'pack',quantity:1,
      packageSize:product.packageSize||Home.packageSize(product.size),dataSource:product.dataSource,
      unitPriceAgorot:product.unitPriceAgorot,
      location:Home.scanLocation(product),locationSource:product.locationSource,
      emoji:product.emoji||null,imageFull:fullImageFor(product),imageThumb:thumbImageFor(product),imageUrl:product.imageUrl||null
    }});
  }

  // ---- Shared helpers for the passwordless profile UI ----
  function initialsOf(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  // Reusable avatar picker bound to state.avatar (a data URL or null). The
  // placeholder shows initials via getInitials(). Used by create/edit/profile.
  function avatarControl(state, getInitials) {
    var box = h('div', { class: 'profile-avatar' });
    var fileInput = h('input', { class: 'photo-file', type: 'file', accept: 'image/*' });
    function render() {
      box.innerHTML = '';
      var tile = state.avatar
        ? h('div', { class: 'avatar lg has-img' }, h('img', { class: 'avatar-img', src: state.avatar, alt: '' }))
        : h('div', { class: 'avatar lg', text: getInitials() });
      var addBtn = h('button', { class: 'btn ghost', type: 'button', onclick: function () { fileInput.click(); } },
        state.avatar ? t('auth.changeAvatar') : t('auth.addAvatar'));
      var rm = state.avatar
        ? h('button', { class: 'btn ghost danger', type: 'button', onclick: function () { state.avatar = null; render(); } }, t('auth.removeAvatar'))
        : null;
      box.appendChild(tile);
      box.appendChild(h('div', { class: 'photo-actions', style: 'justify-content:center' }, addBtn, rm));
    }
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      processImage(f, function (pair) {
        if (pair) { state.avatar = pair.thumb || pair.full; render(); }
        else showToast(t('form.imageError'));
        fileInput.value = '';
      });
    });
    render();
    return { box: box, input: fileInput, rerender: render };
  }

  // ---- Household profile ----
  function openProfile(opts) {
    opts = opts || {};
    var cu = window.CurrentUser;
    var overlay = h('div', { class: opts.inline ? 'profile-inline' : 'overlay center' });

    // State-preserving reopener for a live language switch from within.
    var prevReopen = reopenTop;
    var myReopen = function () {
      openProfile({ displayName: nameInput.value, avatar: state.avatar });
    };
    reopenTop = myReopen;
    function close() {
      overlay.remove();
      if (reopenTop === myReopen) reopenTop = prevReopen;
    }
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });

    var state = {
      avatar: opts.avatar !== undefined ? opts.avatar : cu.avatar(),
      lang: window.I18N.getLang(),
    };
    var nameInput = h('input', { class: 'input', type: 'text', dir: 'auto', value: opts.displayName != null ? opts.displayName : cu.displayName() || '', 'aria-label': t('auth.displayName') });
    var avc = avatarControl(state, function () { return initialsOf(nameInput.value) || cu.initials(); });
    nameInput.addEventListener('input', function () { avc.rerender(); });
    function save() {
      var dn = nameInput.value.trim() || cu.username() || cu.displayName();
      window.Auth.updateProfile({ displayName: dn, avatar: state.avatar, lang: state.lang });
      if(githubSync)githubSync.sync().catch(function(){showToast('הפרופיל נשמר במכשיר. הסנכרון ינסה שוב בהמשך.');});
      close();
      renderCurrentView();
    }

    var dialog = h(
      'div',
      { class: opts.inline ? 'profile-dialog profile-inline-form' : 'dialog profile-dialog' },
      h('div', { class: 'sheet-header' },
        h('h2', { class: 'dialog-title', text: t('auth.profile') }),
        h('button', { class: 'sheet-close', 'aria-label': t('a11y.close'), onclick: close }, '✕')
      ),
      avc.box,
      avc.input,
      h('label', { class: 'field-label', text: t('auth.displayName') }),
      nameInput,
      h('div', { class: 'actions' },
        h('button', { class: 'btn cancel', type: 'button', onclick: close }, t('form.cancel')),
        h('button', { class: 'btn save', type: 'button', onclick: save }, t('auth.save'))
      )
    );
    overlay.appendChild(dialog);
    if(opts.inline){opts.inline.appendChild(overlay);}else document.body.appendChild(overlay);
    setTimeout(function () { nameInput.focus(); }, 50);
  }

  // ---- Settings (gear) ----
  // Household details and synchronization settings.
  // ============================ Cross-device sync ============================
  // DORMANT by default. Nothing here touches the network unless the app has a
  // Supabase URL + anon key AND this profile is linked to a cloud identity.
  var SYNC_URL_KEY = 'pantry.sync.url';
  var SYNC_ANON_KEY = 'pantry.sync.anonKey';
  var syncMgr = null; // HomeSync.SyncManager instance (when active)
  var syncMgrProfile = null; // local profile id the running engine is bound to
  var homeSyncPromise = null; // lazy-load promise for sync/homesync.js
  var qrPromise = null; // lazy-load promise for vendor/qrcode.js
  var suppressSyncHook = false; // guard so remote-applied writes don't re-queue
  var pendingLinkToken = null; // a #link= token captured at startup (auto-join)
  var syncSchemaOutdated = false; // set when join_or_create_household is missing

  // Parse a device-link token from the current URL (#link= or ?link=).
  function parseLinkToken() {
    try {
      var m =
        /[#&?]link=([^&]+)/.exec(location.hash || '') ||
        /[?&]link=([^&]+)/.exec(location.search || '');
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) {
      return null;
    }
  }
  // Remove the link token from the URL so it isn't re-processed or shared.
  function cleanLinkUrl() {
    try {
      if (!history.replaceState) return;
      var search = (location.search || '').replace(/([?&])link=[^&]*/, '$1').replace(/[?&]$/, '');
      var hash = (location.hash || '').replace(/([#&])link=[^&]*/, '$1').replace(/[#&]$/, '');
      if (hash === '#') hash = '';
      history.replaceState(null, '', location.pathname + search + hash);
    } catch (e) {}
  }

  // Effective config: Settings (localStorage) overrides config.js. Pure read.
  function syncGetConfig() {
    if(window.HOMESTOCK_CONFIG && window.HOMESTOCK_CONFIG.CLOUD_SYNC_ENABLED === false) return {url:'',anonKey:''};
    var url = '';
    var anon = '';
    try {
      url = localStorage.getItem(SYNC_URL_KEY) || '';
      anon = localStorage.getItem(SYNC_ANON_KEY) || '';
    } catch (e) {}
    var c = window.HOMESTOCK_CONFIG || {};
    if (!url) url = c.SUPABASE_URL || '';
    if (!anon) anon = c.SUPABASE_ANON_KEY || '';
    return { url: String(url).trim(), anonKey: String(anon).trim() };
  }
  function syncConfigured() {
    var c = syncGetConfig();
    return !!(c.url && c.anonKey);
  }
  // Per-profile link state (cloud identity + anonymous session + device id).
  function syncStateKey() {
    var id = window.CurrentUser && window.CurrentUser.id() ? window.CurrentUser.id() : 'anon';
    return 'pantry.sync.state.' + id;
  }
  function syncLoadState() {
    try {
      return JSON.parse(localStorage.getItem(syncStateKey()) || 'null') || {};
    } catch (e) {
      return {};
    }
  }
  function syncSaveState(s) {
    try {
      localStorage.setItem(syncStateKey(), JSON.stringify(s || {}));
    } catch (e) {}
  }
  function syncLinked() {
    var s = syncLoadState();
    return !!(s && s.cloudUserId && s.session);
  }

  // ---- Automatic profile-based household (deterministic, no QR) -------------
  function syncProfileId() {
    return (window.CurrentUser && window.CurrentUser.id && window.CurrentUser.id()) || 'anon';
  }
  function syncProfileName() {
    try {
      return (window.CurrentUser && window.CurrentUser.displayName && window.CurrentUser.displayName()) || '';
    } catch (e) { return ''; }
  }
  // Optional "family sync code" (shared passphrase), persisted per profile.
  // Empty = auto-share by name only. When set, it must match on other devices.
  function syncFamilyCodeKey() { return 'pantry.sync.familyCode.' + syncProfileId(); }
  function syncGetFamilyCode() {
    try { return localStorage.getItem(syncFamilyCodeKey()) || ''; } catch (e) { return ''; }
  }
  function syncSetFamilyCode(v) {
    try {
      if (v) localStorage.setItem(syncFamilyCodeKey(), v);
      else localStorage.removeItem(syncFamilyCodeKey());
    } catch (e) {}
  }
  // Per-profile opt-out: set when the user taps Disconnect so we DON'T silently
  // auto-rejoin on the next login. Cleared by "Enable sync".
  function syncOptOutKey() { return 'pantry.sync.optout.' + syncProfileId(); }
  function syncOptedOut() {
    try { return localStorage.getItem(syncOptOutKey()) === '1'; } catch (e) { return false; }
  }
  function syncSetOptedOut(on) {
    try {
      if (on) localStorage.setItem(syncOptOutKey(), '1');
      else localStorage.removeItem(syncOptOutKey());
    } catch (e) {}
  }
  // Does an error from the join RPC mean the DB schema hasn't been re-run?
  function isSchemaMissingError(err) {
    var msg = (err && err.message) || '';
    return !!(
      (err && err.status === 404) ||
      /PGRST202|join_or_create_household|Could not find the function|does not exist|42883/i.test(msg)
    );
  }

  function loadHomeSync() {
    if (typeof window.HomeSync !== 'undefined' && window.HomeSync) {
      return Promise.resolve(window.HomeSync);
    }
    if (homeSyncPromise) return homeSyncPromise;
    homeSyncPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = './sync/homesync.js';
      s.async = true;
      s.onload = function () {
        if (window.HomeSync) resolve(window.HomeSync);
        else {
          homeSyncPromise = null;
          reject(new Error('HomeSync unavailable after load'));
        }
      };
      s.onerror = function () {
        homeSyncPromise = null;
        reject(new Error('Failed to load sync layer'));
      };
      document.head.appendChild(s);
    });
    return homeSyncPromise;
  }

  // ---- local <-> cloud record mapping ----
  function cloudTableFor(localTable) {
    if (localTable === 'inventoryItems') return 'inventory_items';
    if (localTable === 'barcodeMappings') return 'barcode_mappings';
    if (localTable === 'shoppingItems') return 'shopping_list_items';
    return localTable;
  }
  function mapItemToCloud(rec, uid) {
    return {
      id: rec.id,
      user_id: uid,
      product_id: rec.productId || null,
      barcode: rec.barcode || null,
      name: rec.name || null,
      name_en: rec.nameEn || null,
      name_he: rec.nameHe || null,
      quantity: typeof rec.quantity === 'number' ? rec.quantity : null,
      image_hash: rec.imageHash || null,
      data: rec,
      updated_at: rec.updatedAt || new Date().toISOString(),
    };
  }
  function mapBarcodeToCloud(rec, uid) {
    return {
      id: String(rec.barcode),
      user_id: uid,
      barcode: String(rec.barcode),
      product_id: rec.productId || null,
      data: rec,
      updated_at: rec.updatedAt || new Date().toISOString(),
    };
  }
  function cloudRowToItem(row) {
    var d = (row && row.data) || {};
    d.id = row.id;
    if (row.updated_at) d.updatedAt = row.updated_at;
    if (typeof row.quantity === 'number') d.quantity = row.quantity;
    return d;
  }
  // Shopping List <-> shopping_list_items. product_id/list_id are left null
  // (local refs live in `data`, same approach as inventory) to avoid uuid
  // coercion against the deployed schema.
  function mapShoppingToCloud(rec, uid) {
    return {
      id: rec.id,
      user_id: uid,
      list_id: null,
      product_id: null,
      name: rec.name || rec.nameEn || rec.nameHe || null,
      quantity: typeof rec.quantity === 'number' ? rec.quantity : null,
      checked: !!rec.purchased,
      data: rec,
      updated_at: rec.updatedAt || new Date().toISOString(),
    };
  }
  function cloudRowToShopping(row) {
    var d = (row && row.data) || {};
    d.id = row.id;
    if (row.updated_at) d.updatedAt = row.updated_at;
    if (typeof row.quantity === 'number') d.quantity = row.quantity;
    if (typeof row.checked === 'boolean') d.purchased = row.checked;
    return d;
  }

  // Tear down the running engine WITHOUT clearing stored credentials (used when
  // switching profiles or when a profile becomes unlinked). Safe to call anytime.
  function syncStopEngine() {
    if (syncMgr && syncMgr.stop) syncMgr.stop();
    syncMgr = null;
    syncMgrProfile = null;
    if (window.PantryDB && window.PantryDB.onMutation) window.PantryDB.onMutation(null);
  }

  // Boot / refresh cross-device sync. Called on every login (enterApp) and after
  // enabling/linking. Safe to call anytime; no-ops when dormant. When already
  // running for the SAME profile it just triggers a full sync (push + pull) so
  // each login pulls the latest; when the profile changed it rebinds cleanly.
  function syncBoot() {
    var profile = (window.CurrentUser && window.CurrentUser.id()) || null;
    if (!syncConfigured() || !syncLinked()) {
      // Dormant / unlinked for this profile — stop any engine from a prior one.
      if (syncMgr) syncStopEngine();
      return;
    }
    if (syncMgr && syncMgrProfile === profile) {
      // Already active for this profile: a login/return should pull latest now.
      syncMgr.syncNow();
      return;
    }
    if (syncMgr) syncStopEngine(); // profile changed -> rebind to the new one
    loadHomeSync()
      .then(function (HS) {
        // Guard against a profile switch mid-load.
        if (((window.CurrentUser && window.CurrentUser.id()) || null) !== profile) return;
        var cfg = syncGetConfig();
        var st = syncLoadState();
        var repo = new HS.CloudRepository(cfg, st.session);
        // Persist refreshed tokens so a stale JWT never resurfaces as an error.
        repo.onSession = function (sess) {
          var cur = syncLoadState();
          cur.session = sess;
          syncSaveState(cur);
        };
        var queue = new HS.SyncQueue(localStorage, 'pantry.sync.queue.' + st.cloudUserId);
        syncMgr = new HS.SyncManager({
          cfg: cfg,
          repo: repo,
          queue: queue,
          storage: localStorage,
          getUserId: function () { return st.cloudUserId; },
          onStatus: function (s) { updateSyncIndicator(s); },
          pullIntervalMs: 25000, // lightweight periodic pull while active + online
        });
        syncMgrProfile = profile;
        syncMgr.onPull = function () { return syncPull(HS, repo, st); };
        // Capture local mutations -> queue + debounced push (unless we are the
        // ones applying a remote change).
        window.PantryDB.onMutation(function (m) {
          if (!syncMgr || suppressSyncHook) return;
          var payload =
            m.table === 'inventoryItems'
              ? mapItemToCloud(m.record, st.cloudUserId)
              : m.table === 'barcodeMappings'
              ? mapBarcodeToCloud(m.record, st.cloudUserId)
              : m.table === 'shoppingItems'
              ? mapShoppingToCloud(m.record, st.cloudUserId)
              : Object.assign({}, m.record, { user_id: st.cloudUserId });
          var recordId = m.record && (m.record.id || m.record.barcode);
          syncMgr.notifyLocalMutation({
            table: cloudTableFor(m.table),
            opType: m.opType,
            recordId: recordId,
            payload: payload,
          });
        });
        syncMgr.start(); // attaches focus/visibility/online + periodic pull, runs a sync
        updateSyncIndicator(syncMgr.status);
      })
      .catch(function () {
        /* stay offline-first; sync just stays dormant */
      });
  }

  // Pure rule: is this a TRUE concurrent quantity conflict worth a dialog?
  // A pulled `remote` is already a delta (changed since `since`); it conflicts
  // only when the local copy ALSO changed since `since` and the quantities
  // disagree. Without a `since` (first sync) we can't tell, so it's not a
  // conflict (last-write-wins handles it).
  function isConcurrentQtyConflict(local, remote, since) {
    return !!(
      local && remote && since &&
      typeof local.quantity === 'number' &&
      typeof remote.quantity === 'number' &&
      local.quantity !== remote.quantity &&
      String(local.updatedAt || '') > String(since)
    );
  }

  // Pull remote inventory deltas and merge into local IDB. Last-write-wins by
  // updatedAt; a TRUE concurrent quantity conflict (both sides changed the same
  // item since the last sync, to different values) is surfaced via a dialog.
  // Remote-applied writes are guarded so they don't re-enter the sync queue.
  // Re-renders the CURRENT view live (only when something changed) so a device
  // "updates by itself" without losing the active profile or an open dialog.
  function syncPull(HS, repo, st) {
    var since = null;
    try { since = localStorage.getItem('pantry.sync.lastAt'); } catch (e) {}
    // Pull inventory first, then the (separate) Shopping List. Independent
    // tables, independent merges — a failure in one doesn't block the other's
    // resolution, and each re-renders live.
    return syncPullInventory(HS, repo, st, since).then(function () {
      return syncPullShopping(HS, repo, st, since);
    });
  }

  function syncPullInventory(HS, repo, st, since) {
    return repo.selectSince('inventory_items', st.cloudUserId, since).then(function (rows) {
      if (!rows || !rows.length) return null;
      return window.PantryDB.getAll().then(function (localItems) {
        var localById = {};
        localItems.forEach(function (x) { localById[x.id] = x; });
        var chain = Promise.resolve();
        var applied = 0;
        var conflicts = [];
        rows.map(cloudRowToItem).forEach(function (r) {
          var local = localById[r.id];
          // True concurrent quantity conflict: the local copy also changed
          // since the last sync (remote is a delta by definition) and the two
          // quantities disagree. First sync (no `since`) can't tell -> LWW.
          if (isConcurrentQtyConflict(local, r, since)) {
            conflicts.push({ local: local, remote: r });
            return;
          }
          var winner = HS.ConflictResolver.resolveRecord(local, r);
          if (winner === r) {
            applied++;
            chain = chain.then(function () {
              suppressSyncHook = true;
              return window.PantryDB.put(r).then(
                function () { suppressSyncHook = false; },
                function () { suppressSyncHook = false; }
              );
            });
          }
        });
        return chain.then(function () {
          var done = Promise.resolve();
          if (applied) {
            // Reload the merged rows into memory so the live re-render reflects
            // pulled changes (not the stale pre-merge snapshot).
            done = window.PantryDB.getAll().then(function (fresh) {
              items = (fresh || []).map(function (i) {
                if (typeof i.desiredAmount !== 'number') i.desiredAmount = 0;
                return i;
              });
              recomputeShortfall();
              renderCurrentView();
            });
          }
          return done.then(function () {
            if (conflicts.length) syncQueueConflicts(HS, conflicts);
          });
        });
      });
    });
  }

  // Pull the Shopping List (its own table). Last-write-wins by updatedAt; no
  // quantity-conflict dialog (needed-quantity edits are low-stakes) — remote
  // deletions/edits simply merge. Updates the in-memory model + re-renders.
  function syncPullShopping(HS, repo, st, since) {
    return repo.selectSince('shopping_list_items', st.cloudUserId, since).then(function (rows) {
      if (!rows || !rows.length) return null;
      return window.PantryDB.getAllShopping().then(function (localShop) {
        var localById = {};
        localShop.forEach(function (x) { localById[x.id] = x; });
        var chain = Promise.resolve();
        var applied = 0;
        rows.map(cloudRowToShopping).forEach(function (r) {
          var winner = HS.ConflictResolver.resolveRecord(localById[r.id], r);
          if (winner === r) {
            applied++;
            chain = chain.then(function () {
              suppressSyncHook = true;
              return window.PantryDB.putShopping(r).then(
                function () { suppressSyncHook = false; },
                function () { suppressSyncHook = false; }
              );
            });
          }
        });
        return chain.then(function () {
          if (applied) {
            return window.PantryDB.getAllShopping().then(function (fresh) {
              shoppingItems = fresh || [];
              refreshShopping();
            });
          }
        });
      });
    });
  }

  // Resolve true concurrent quantity conflicts one at a time via a small dialog.
  // While unresolved they sit in syncMgr.pendingConflicts so the status shows
  // "Conflict". Each choice is written locally (which re-queues a push).
  function syncQueueConflicts(HS, conflicts) {
    if (!syncMgr) return;
    conflicts.forEach(function (c) {
      // De-dupe by id so repeated pulls don't stack the same conflict.
      var exists = syncMgr.pendingConflicts.some(function (p) {
        return p.local && c.local && p.local.id === c.local.id;
      });
      if (!exists) syncMgr.pendingConflicts.push(c);
    });
    updateSyncIndicator('conflict');
    syncShowNextConflict(HS);
  }

  function syncShowNextConflict(HS) {
    if (!syncMgr || !syncMgr.pendingConflicts.length) {
      if (syncMgr) updateSyncIndicator(syncMgr.status);
      return;
    }
    var c = syncMgr.pendingConflicts[0];
    openQuantityConflict(c.local, c.remote, function (chosenQty) {
      var merged = Object.assign({}, c.remote, {
        quantity: chosenQty,
        updatedAt: new Date().toISOString(),
      });
      suppressSyncHook = false; // this local write SHOULD push our decision
      window.PantryDB.put(merged)
        .then(function () {})
        .catch(function () {})
        .then(function () {
          syncMgr.pendingConflicts.shift();
          recomputeShortfall();
          renderCurrentView();
          if (!syncMgr.pendingConflicts.length) updateSyncIndicator(syncMgr.status);
          syncShowNextConflict(HS);
        });
    });
  }

  // Dialog for a single quantity conflict: keep this device / keep other / add.
  function openQuantityConflict(local, remote, onChoose) {
    var name = itemName(local) || itemName(remote) || '';
    var lq = typeof local.quantity === 'number' ? local.quantity : 0;
    var rq = typeof remote.quantity === 'number' ? remote.quantity : 0;
    var overlay = h('div', { class: 'overlay center' });
    var card = h('div', { class: 'sync-body conflict-card' });
    card.appendChild(h('h3', { dir: 'auto', text: t('sync.conflictTitle') }));
    if (name) card.appendChild(h('p', { class: 'sync-note', dir: 'auto', text: name }));
    card.appendChild(h('p', { class: 'sync-note', dir: 'auto', text: t('sync.conflictBody') }));
    function pick(qty) { overlay.remove(); onChoose(qty); }
    var row = h('div', { class: 'conflict-actions' });
    row.appendChild(h('button', { class: 'btn', type: 'button',
      onclick: function () { pick(lq); } }, t('sync.keepLocal') + ' (' + lq + ')'));
    row.appendChild(h('button', { class: 'btn', type: 'button',
      onclick: function () { pick(rq); } }, t('sync.keepCloud') + ' (' + rq + ')'));
    row.appendChild(h('button', { class: 'btn ghost', type: 'button',
      onclick: function () { pick(lq + rq); } }, t('sync.addTogether') + ' (' + (lq + rq) + ')'));
    card.appendChild(row);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }

  // ===== Automatic profile-based join (the zero-friction path) =============
  // Derives a deterministic household key from the active profile (normalized
  // display name + optional family code), signs in anonymously (reusing any
  // saved session), and calls join_or_create_household so this device converges
  // to the SAME shared household as the same profile on any other device — with
  // NO QR/link step. Then it uploads local data (idempotent) and boots the
  // engine (push + pull) so the device shows the merged shared data.
  //
  // Idempotent + safe to call on every login: same profile => same household.
  // If the profile previously created its OWN separate household, this converges
  // it to the deterministic one and re-uploads local rows to the shared id.
  // Degrades gracefully if the RPC is missing (schema not re-run yet).
  function syncAutoJoin(opts) {
    opts = opts || {};
    if (!syncConfigured()) return Promise.resolve(false);
    if (syncOptedOut() && !opts.force) return Promise.resolve(false);
    var name = syncProfileName();
    if (!name) return Promise.resolve(false); // need an identity to derive a key
    var profile = syncProfileId();
    return loadHomeSync()
      .then(function (HS) {
        if (syncProfileId() !== profile) return false; // profile switched mid-load
        var cfg = syncGetConfig();
        var st = syncLoadState();
        var repo = new HS.CloudRepository(cfg, st.session);
        repo.onSession = function (sess) {
          var cur = syncLoadState();
          cur.session = sess;
          syncSaveState(cur);
        };
        return HS.HouseholdKey.deriveKeyHash(name, syncGetFamilyCode()).then(function (keyHash) {
          if (!keyHash) return false;
          var ensure = st.session ? Promise.resolve(st.session) : repo.signInAnonymously();
          return ensure
            .then(function () {
              // Persist the anon session immediately (before the RPC) so a
              // missing RPC / transient failure doesn't mint a brand-new
              // anonymous user on every login. No cloudUserId yet => still
              // dormant until the join succeeds.
              if (repo.session && repo.session !== st.session) {
                var cur = syncLoadState();
                cur.session = repo.session;
                if (!cur.deviceId) cur.deviceId = HS.DeviceLink.generateToken(8);
                syncSaveState(cur);
              }
              return repo.joinOrCreateHousehold(keyHash);
            })
            .then(function (hid) {
              hid = normalizeHouseholdId(hid);
              if (!hid) return false;
              syncSchemaOutdated = false;
              var changed = st.cloudUserId && st.cloudUserId !== hid;
              var next = {
                cloudUserId: hid,
                session: repo.session,
                deviceId: st.deviceId || HS.DeviceLink.generateToken(8),
                keyHash: keyHash,
              };
              syncSaveState(next);
              syncSetOptedOut(false);
              // Household changed (family code edited, or converging away from a
              // pre-existing separate household): pull the whole shared set and
              // re-upload local rows under the new household id.
              if (changed) { try { localStorage.removeItem('pantry.sync.lastAt'); } catch (e) {} }
              return syncMigrateLocal(HS, repo, next).then(function () {
                if (syncProfileId() === profile) syncBoot();
                return true;
              });
            });
        });
      })
      .catch(function (err) {
        if (isSchemaMissingError(err)) {
          // Not an app error: the user just needs to re-run schema.sql once.
          syncSchemaOutdated = true;
          updateSyncIndicator(syncMgr ? syncMgr.status : 'idle');
        }
        return false;
      });
  }

  // PostgREST scalar RPCs may return the bare uuid, a quoted string, or a
  // single-element array depending on version — normalize to a plain string.
  function normalizeHouseholdId(v) {
    if (v == null) return null;
    if (Array.isArray(v)) return v.length ? normalizeHouseholdId(v[0]) : null;
    if (typeof v === 'object') return v.household_id || v.id || null;
    return String(v);
  }

  // First device: anonymous sign-in, create household, migrate local data up.
  function syncEnableFirstDevice() {
    return loadHomeSync().then(function (HS) {
      var cfg = syncGetConfig();
      var repo = new HS.CloudRepository(cfg);
      return repo.signInAnonymously().then(function () {
        return repo.createHousehold().then(function (hid) {
          var st = {
            cloudUserId: hid,
            session: repo.session,
            deviceId: HS.DeviceLink.generateToken(8),
          };
          syncSaveState(st);
          return syncMigrateLocal(HS, repo, st).then(function () {
            syncBoot();
            return st;
          });
        });
      });
    });
  }

  // Other devices: anonymous sign-in, redeem a link code to join the household.
  function syncLinkThisDevice(code) {
    return loadHomeSync().then(function (HS) {
      var cfg = syncGetConfig();
      var repo = new HS.CloudRepository(cfg);
      return repo.signInAnonymously().then(function () {
        return repo.redeemLinkToken(String(code).trim()).then(function (hid) {
          var st = {
            cloudUserId: hid,
            session: repo.session,
            deviceId: HS.DeviceLink.generateToken(8),
          };
          syncSaveState(st);
          syncBoot();
          return st;
        });
      });
    });
  }

  // Auto-join from a #link= token (opened link / scanned QR). Reuses the same
  // redeem_link_token flow — no manual code entry. Backend config is baked, so
  // the token is all that's needed. No-op when unconfigured.
  function syncAutoRedeem(token) {
    if (!token || !syncConfigured()) return Promise.resolve(false);
    return loadHomeSync()
      .then(function (HS) {
        var cfg = syncGetConfig();
        var st = syncLoadState();
        var repo = new HS.CloudRepository(cfg, st.session);
        var ensure = st.session ? Promise.resolve() : repo.signInAnonymously();
        return ensure.then(function () {
          return repo.redeemLinkToken(String(token).trim()).then(function (hid) {
            syncSaveState({
              cloudUserId: hid,
              session: repo.session,
              deviceId: st.deviceId || HS.DeviceLink.generateToken(8),
            });
            syncBoot();
            if (typeof showToast === 'function') showToast(t('sync.linkedOk'));
            renderMain();
            return true;
          });
        });
      })
      .catch(function () {
        if (typeof showToast === 'function') showToast(t('sync.errLink'));
        return false;
      });
  }

  // Lazy-load the vendored (local, no-CDN) QR generator.
  function loadQR() {
    if (window.QRCodeMini) return Promise.resolve(window.QRCodeMini);
    if (qrPromise) return qrPromise;
    qrPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = './vendor/qrcode.js';
      s.async = true;
      s.onload = function () {
        if (window.QRCodeMini) resolve(window.QRCodeMini);
        else {
          qrPromise = null;
          reject(new Error('QR generator unavailable'));
        }
      };
      s.onerror = function () {
        qrPromise = null;
        reject(new Error('Failed to load QR generator'));
      };
      document.head.appendChild(s);
    });
    return qrPromise;
  }

  // Existing member: mint a fresh crypto-random link token for another device.
  function syncCreateLinkCode() {
    return loadHomeSync().then(function (HS) {
      var st = syncLoadState();
      var repo = new HS.CloudRepository(syncGetConfig(), st.session);
      var token = HS.DeviceLink.generateToken();
      return repo.createLinkToken(token, 60).then(function () { return token; });
    });
  }

  // Idempotent local -> cloud upload. Never deletes local data.
  function syncMigrationStateKey() {
    var s = syncLoadState();
    return 'pantry.sync.migration.' + (s.cloudUserId || 'none');
  }
  function syncMigrateLocal(HS, repo, st) {
    var key = 'pantry.sync.migration.' + st.cloudUserId;
    var state;
    try { state = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
    state = state || HS.Migration.emptyState();
    return window.PantryDB.getAll().then(function (items) {
      var plan = HS.Migration.planUploads(items, state);
      var uploadInv = Promise.resolve();
      if (plan.length) {
        var rows = plan.map(function (r) { return mapItemToCloud(r, st.cloudUserId); });
        uploadInv = repo.upsert('inventory_items', rows).then(function () {
          var next = HS.Migration.markUploaded(state, plan.map(function (r) { return r.id; }));
          try { localStorage.setItem(key, JSON.stringify(next)); } catch (e) {}
        });
      }
      return uploadInv.then(function () { return syncMigrateShopping(HS, repo, st); });
    });
  }

  // Idempotent upload of any locally-created Shopping List items (separate
  // store, separate migration checkpoint). Never deletes local data.
  function syncMigrateShopping(HS, repo, st) {
    var key = 'pantry.sync.migration.shopping.' + st.cloudUserId;
    var state;
    try { state = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
    state = state || HS.Migration.emptyState();
    return window.PantryDB.getAllShopping().then(function (shop) {
      var plan = HS.Migration.planUploads(shop || [], state);
      if (!plan.length) return null;
      var rows = plan.map(function (r) { return mapShoppingToCloud(r, st.cloudUserId); });
      return repo.upsert('shopping_list_items', rows).then(function () {
        var next = HS.Migration.markUploaded(state, plan.map(function (r) { return r.id; }));
        try { localStorage.setItem(key, JSON.stringify(next)); } catch (e) {}
      });
    });
  }

  function syncDisconnect() {
    syncStopEngine();
    try {
      localStorage.removeItem(syncStateKey());
    } catch (e) {}
    // Remember the opt-out so we don't silently auto-rejoin on the next login.
    syncSetOptedOut(true);
  }

  // Subtle header status indicator (only present when sync is configured).
  function syncStatusGlyph(status) {
    switch (status) {
      case 'syncing': return '🔄';
      case 'offline': return '📴';
      case 'conflict': return '⚠️';
      case 'error': return '⚠️';
      default: return '☁️'; // idle / synced
    }
  }
  function updateSyncIndicator(status) {
    var el = document.getElementById('sync-indicator');
    if (!el) return;
    el.textContent = syncStatusGlyph(status);
    var label = t('sync.status.' + (status || 'idle')) || t('sync.title');
    el.setAttribute('title', label);
    el.setAttribute('aria-label', t('sync.a11y') + ': ' + label);
  }

  function openSyncSettings() {
    var overlay = h('div', { class: 'overlay center' });
    var prevReopen = reopenTop;
    var myReopen = function () { openSyncSettings(); };
    reopenTop = myReopen;
    function close() {
      overlay.remove();
      if (reopenTop === myReopen) reopenTop = prevReopen;
    }
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });

    var body = h('div', { class: 'sync-body' });

    function note(msg, cls) {
      return h('p', { class: 'sync-note ' + (cls || ''), dir: 'auto', text: msg });
    }
    function btn(label, cls, onClick) {
      return h('button', { class: 'btn ' + (cls || 'ghost'), type: 'button', onclick: onClick }, label);
    }

    // Optional family sync code field (privacy). Empty = auto-share by name.
    function familyCodeField() {
      var wrap = h('div', { class: 'sync-family' });
      wrap.appendChild(h('label', { class: 'field-label', text: t('sync.familyCode') }));
      var input = h('input', {
        class: 'input', type: 'text', dir: 'auto',
        value: syncGetFamilyCode(), placeholder: t('sync.familyCodePlaceholder'),
      });
      wrap.appendChild(input);
      wrap.appendChild(note(t('sync.familyCodeHint')));
      wrap.appendChild(btn(t('sync.familyCodeSave'), 'save', function () {
        var v = input.value.trim();
        var changed = v !== syncGetFamilyCode();
        syncSetFamilyCode(v);
        if (!changed) { showToast(t('sync.saved')); return; }
        // Re-derive the household immediately so devices re-converge.
        input.disabled = true;
        syncAutoJoin({ force: true }).then(function () {
          showToast(t('sync.familyCodeApplied'));
          rebuild();
        });
      }));
      return wrap;
    }

    function rebuild() {
      body.innerHTML = '';
      var configured = syncConfigured();
      var linked = syncLinked();

      if (!configured) {
        body.appendChild(note(t('sync.dormantNote')));
      }

      // Schema not re-run yet: precise, non-alarming guidance (auto-join needs
      // the join_or_create_household RPC). Never surfaces as a data-sync error.
      if (configured && syncSchemaOutdated) {
        body.appendChild(note(t('sync.schemaOutdated'), 'sync-error'));
      }

      // Automatic profile-based sync explainer (the zero-friction default).
      if (configured) {
        body.appendChild(note(t('sync.autoInfo')));
      }

      // Status + last sync (when linked).
      if (linked) {
        var status = syncMgr ? syncMgr.status : 'idle';
        var lastAt = null;
        try { lastAt = localStorage.getItem('pantry.sync.lastAt'); } catch (e) {}
        body.appendChild(
          h('div', { class: 'sync-status-row' },
            h('span', { class: 'sync-status-glyph', text: syncStatusGlyph(status) }),
            h('span', { class: 'sync-status-text', text: t('sync.status.' + status) })
          )
        );
        body.appendChild(
          h('p', { class: 'sync-note', text: t('sync.lastSync') + ': ' + (lastAt ? new Date(lastAt).toLocaleString('he-IL') : t('sync.never')) })
        );
        body.appendChild(btn(t('sync.syncNow'), 'save', function () {
          if (syncMgr) syncMgr.scheduleSync(0);
        }));

        // Link another device -> reveal code + URL.
        var linkArea = h('div', { class: 'sync-link-area' });
        body.appendChild(btn(t('sync.linkAnother'), 'ghost', function () {
          linkArea.innerHTML = '';
          linkArea.appendChild(note('…'));
          syncCreateLinkCode().then(function (token) {
            linkArea.innerHTML = '';
            var base = location.origin + location.pathname;
            var url = window.HomeSync
              ? window.HomeSync.DeviceLink.buildLinkUrl(base, token)
              : base + '#link=' + encodeURIComponent(token);
            // QR of the deep link — scan on another device to auto-join.
            linkArea.appendChild(h('p', { class: 'sync-note', text: t('sync.scanToJoin') }));
            var qrWrap = h('div', { class: 'sync-qr' });
            var canvas = h('canvas', { 'aria-label': t('sync.linkUrl') });
            qrWrap.appendChild(canvas);
            linkArea.appendChild(qrWrap);
            loadQR()
              .then(function (QR) { QR.toCanvas(canvas, url, { scale: 5, border: 3 }); })
              .catch(function () { qrWrap.remove(); });
            var codeField = h('input', { class: 'input mono', type: 'text', readonly: 'readonly', value: token, dir: 'ltr' });
            var urlField = h('input', { class: 'input mono', type: 'text', readonly: 'readonly', value: url, dir: 'ltr' });
            linkArea.appendChild(h('label', { class: 'field-label', text: t('sync.linkCode') }));
            linkArea.appendChild(codeField);
            linkArea.appendChild(btn(t('sync.copy'), 'ghost', function () {
              try { navigator.clipboard.writeText(url); } catch (e) {}
            }));
            linkArea.appendChild(h('label', { class: 'field-label', text: t('sync.linkUrl') }));
            linkArea.appendChild(urlField);
          }).catch(function (err) {
            linkArea.innerHTML = '';
            // A failed link-token mint is a KNOWN pending user action (re-run
            // schema.sql for pgcrypto); it must never look like a data-sync
            // error. Show a precise, localized "linking unavailable" note.
            var msg = (err && err.message) || '';
            if ((err && err.status === 404) || /digest|42883|does not exist/i.test(msg)) {
              linkArea.appendChild(note(t('sync.linkUnavailable'), 'sync-error'));
            } else {
              linkArea.appendChild(note(t('sync.errGeneric'), 'sync-error'));
            }
          });
        }));
        body.appendChild(linkArea);

        body.appendChild(btn(t('sync.regenerate'), 'ghost', function () {
          var st = syncLoadState();
          loadHomeSync().then(function (HS) {
            var repo = new HS.CloudRepository(syncGetConfig(), st.session);
            return repo.revokeLinkTokens();
          }).then(function () {
            showToast(t('sync.regenerated'));
          }).catch(function () { showToast(t('sync.errGeneric')); });
        }));

        body.appendChild(btn(t('sync.disconnect'), 'danger', function () {
          if (window.confirm(t('sync.disconnectConfirm'))) {
            syncDisconnect();
            showToast(t('sync.disconnected'));
            close();
            renderMain();
          }
        }));
        // Optional family code (privacy) — also available before linking below.
        body.appendChild(familyCodeField());
      } else if (configured) {
        // Configured but not linked yet on this profile (fresh, or opted-out).
        // The primary path is now ONE tap "Enable" that auto-joins the shared,
        // profile-based household — no QR, no code.
        body.appendChild(btn(t('sync.enable'), 'save', function () {
          body.appendChild(note(t('sync.enabling')));
          syncAutoJoin({ force: true }).then(function (ok) {
            close();
            renderMain();
            openSyncSettings();
            if (!ok && !syncSchemaOutdated) showToast(t('sync.errGeneric'));
          });
        }));

        // Family code (optional, for privacy) applies to the auto-join above.
        body.appendChild(familyCodeField());

        // Advanced: join by a link code from another device (legacy/manual).
        var advLink = h('details', { class: 'sync-advanced' });
        advLink.appendChild(h('summary', { text: t('sync.advancedLink') }));
        var codeInput = h('input', { class: 'input', type: 'text', placeholder: t('sync.codePlaceholder'), dir: 'ltr' });
        advLink.appendChild(h('label', { class: 'field-label', text: t('sync.enterCode') }));
        advLink.appendChild(codeInput);
        advLink.appendChild(btn(t('sync.linkThisDevice'), 'ghost', function () {
          var code = codeInput.value.trim();
          if (!code) return;
          syncLinkThisDevice(code).then(function () {
            close();
            renderMain();
            openSyncSettings();
          }).catch(function () {
            advLink.appendChild(note(t('sync.errLink'), 'sync-error'));
          });
        }));
        body.appendChild(advLink);
      }

      // Backend override (URL + anon key) — ADVANCED + optional, tucked away in
      // a collapsed disclosure. Prefilled from the baked config; not needed for
      // normal use (every device ships already configured via config.js).
      var cfg = syncGetConfig();
      var urlInput = h('input', { class: 'input', type: 'url', value: cfg.url, placeholder: 'כתובת שרת הסנכרון', dir: 'ltr' });
      var anonInput = h('input', { class: 'input mono', type: 'text', value: cfg.anonKey, placeholder: 'הדביקו את מפתח הגישה הציבורי', dir: 'ltr' });
      var advanced = h('details', { class: 'sync-advanced' },
        h('summary', { text: t('sync.backendSettings') }),
        h('p', { class: 'sync-note', text: t('sync.backendSettingsSub') }),
        h('label', { class: 'field-label', text: t('sync.supabaseUrl') }),
        urlInput,
        h('label', { class: 'field-label', text: t('sync.anonKey') }),
        anonInput,
        h('p', { class: 'sync-note', text: t('sync.anonKeyHint') }),
        btn(t('sync.save'), 'save', function () {
          try {
            localStorage.setItem(SYNC_URL_KEY, urlInput.value.trim());
            localStorage.setItem(SYNC_ANON_KEY, anonInput.value.trim());
          } catch (e) {}
          showToast(t('sync.saved'));
          rebuild();
        })
      );
      body.appendChild(advanced);
    }

    var dialog = h('div', { class: 'page-content settings-page' },
      h('div', { class: 'sheet-header' },
        h('h2', { class: 'dialog-title', text: t('sync.title') }),
        h('button', { class: 'sheet-close', 'aria-label': t('a11y.close'), onclick: close }, '✕')
      ),
      h('p', { class: 'sync-subtitle', text: t('sync.subtitle') }),
      body
    );
    rebuild();
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
  }

  function clearInventoryRecords(db, remoteIds) {
    return db.getAll().then(function (rows) {
      var ids = {};
      rows.forEach(function (row) { ids[row.id] = true; });
      (remoteIds || []).forEach(function (id) { ids[id] = true; });
      return Object.keys(ids).reduce(function (chain, id) {
        return chain.then(function () { return db.remove(id); });
      }, Promise.resolve());
    });
  }

  function openClearInventory() {
    var overlay=h('div',{class:'overlay center'});
    var busy=false;
    function close(){if(!busy)overlay.remove();}
    var confirm=h('button',{class:'btn danger',type:'button',onclick:function(){
      if(busy)return;
      busy=true;confirm.disabled=true;
      clearInventoryRecords(window.PantryDB).then(function(){return load();}).then(function(){
        recomputeShortfall();overlay.remove();renderCurrentView();showToast('פריטי המלאי נמחקו. מכשירים מחוברים יתעדכנו אוטומטית.');
      }).catch(function(error){
        console.error('Local inventory reset failed',error);
        showToast('לא ניתן להשלים את המחיקה במכשיר. נסו שוב.');
      }).then(function(){busy=false;confirm.disabled=false;});
    }},'מחיקת כל המלאי');
    overlay.appendChild(h('div',{class:'dialog',role:'dialog','aria-modal':'true','aria-label':'מחיקת כל המלאי'},
      h('h2',{class:'dialog-title',text:'להתחיל עם מלאי ריק?'}),
      h('p',{text:'פריטי המלאי יימחקו מהמכשיר הזה וגם מהמכשירים המחוברים. רשימת הקניות והיסטוריית ההוצאות יישמרו. לא ניתן לבטל את המחיקה.'}),
      h('div',{class:'actions'},h('button',{class:'btn cancel',type:'button',onclick:close},'ביטול'),confirm)));
    overlay.addEventListener('click',function(event){if(event.target===overlay)close();});
    document.body.appendChild(overlay);
  }

  // GitHub is the only active cross-device adapter. The retired provider
  // stays disabled and never receives this adapter's credentials or data.
  var githubSync=null;
  var githubSyncError=false;
  function githubStatusText() {
    if(githubSyncError)return 'לא ניתן להפעיל שמירה משותפת בדפדפן הזה';
    var state=githubSync ? githubSync.status() : {phase:'local'};
    var labels={local:'נשמר במכשיר הזה · חיבור מכשיר נוסף',syncing:'מעדכן את הנתונים המשותפים…',
      pending:'השינויים נשמרו במכשיר וממתינים לשליחה',synced:'הנתונים המשותפים מעודכנים',
      offline:'אין חיבור כרגע · השינויים יישלחו אוטומטית',auth:'החיבור פג · יש לחבר את המכשיר מחדש',
      access:'אין גישה כרגע · בדקו את הרשאות החיבור',public:'השמירה נעצרה: מאגר הנתונים צריך להיות פרטי',
      storage:'אין מספיק מקום לשמירה במכשיר', 'invalid-data':'לא ניתן לקרוא את הנתונים המשותפים',
      size:'מאגר הנתונים גדול מדי · הנתונים המקומיים נשמרו',conflict:'מכשיר נוסף עדכן נתונים · מנסה שוב אוטומטית',
      missing:'לא ניתן לגשת למאגר הנתונים · בדקו הרשאות'};
    var text=labels[state.phase] || labels.local;
    return state.photosPending?text+' · '+state.photosPending+' תמונות ממתינות להורדה':text;
  }
  function consolidatedHousehold(){
    return (window.HOMESTOCK_CONFIG||{}).SYNC_GENERATION==='consolidated-v1'
      ? (window.CurrentUser.id()==='sigal'?'sigal':'aviraz') : undefined;
  }
  function startGitHubSync() {
    if(!window.GitHubSync)return Promise.resolve();
    var config=window.HOMESTOCK_CONFIG||{};
    githubSync=window.GitHubSync.create({db:window.PantryDB,userId:window.CurrentUser.id(),
      household:consolidatedHousehold(),backgroundPhotos:true,owner:config.GITHUB_OWNER,repo:window.CurrentUser.id()==='sigal'?config.SIGAL_DATA_REPO:config.GITHUB_DATA_REPO,
      getProfile:function(){return {displayName:window.CurrentUser.displayName(),avatar:window.CurrentUser.avatar()};},
      setProfile:function(value){window.Auth.updateProfile({displayName:value.displayName,avatar:value.avatar});},
      onRemote:function(){return load().then(function(){recomputeShortfall();if(!document.querySelector('.overlay,.profile-inline'))renderCurrentView();});}});
    var lastConnectionProblem='';
    githubSync.subscribe(function(state){
      document.querySelectorAll('[data-save-status]').forEach(function(node){node.textContent=githubStatusText();});
      var problem=['auth','access','missing'].indexOf(state.phase)>=0?state.phase:'';
      if(problem&&problem!==lastConnectionProblem&&document.querySelector('#main-content'))showToast(githubStatusText(),openGitHubConnection,'חידוש החיבור');
      lastConnectionProblem=problem;
    });
    return githubSync.start().catch(function(){githubSyncError=true;});
  }
  function openGitHubConnection() {
    var overlay=h('div',{class:'overlay center'}),busy=false;
    var config=window.HOMESTOCK_CONFIG||{};
    var state=githubSync?githubSync.status():{connected:false};
    var status=h('p',{class:'shared-status',role:'status',text:githubStatusText()});
    var lastSync=h('dd',{}),connection=h('dd',{});
    function updateConnectionInfo(){
      var live=githubSync?githubSync.status():{};
      status.textContent=githubStatusText();
      lastSync.textContent=live.lastSync?new Date(live.lastSync).toLocaleString('he-IL',{timeZone:'Asia/Jerusalem'}):'עדיין לא בוצע';
      connection.textContent=live.connected?'מחובר לסנכרון אוטומטי':'נתונים מקומיים בלבד';
    }
    updateConnectionInfo();
    var info=h('dl',{class:'shared-connection-info'},h('dt',{text:'המכשיר הזה'}),connection,h('dt',{text:'עדכון אחרון'}),lastSync);
    var token=h('input',{class:'input',type:'password',dir:'ltr',autocomplete:'off',spellcheck:'false',
      'aria-label':'מפתח חיבור אישי',placeholder:'github_pat_…'});
    var error=h('p',{class:'editor-error',role:'alert'});
    var unsub=function(){};
    function close(){if(busy)return;unsub();token.value='';overlay.remove();maybePromptExpiryNotifications();}
    var closeButton=h('button',{class:'sheet-close',type:'button','aria-label':'סגירה',onclick:close},'✕');
    var connect=h('button',{class:'btn save',type:'button',onclick:function(){
      if(busy||!githubSync)return;
      busy=true;connect.disabled=true;closeButton.disabled=true;error.textContent='';
      githubSync.connect(token.value,!!(confirmFresh&&confirmFresh.checked),true).then(function(){
        token.value='';form.remove();
        status.textContent=githubStatusText();
        showToast(githubSync.status().phase==='synced'?'המכשיר מחובר. הנתונים יתעדכנו אוטומטית.':'החיבור נשמר במכשיר. הסנכרון מתבצע ברקע.');
      }).catch(function(e){
        error.textContent=e.message==='token-format'?'הדביקו מפתח אישי מוגבל שמתחיל ב־github_pat_.':e.message==='public'?'מאגר הנתונים חייב להיות פרטי כדי להמשיך.':'החיבור לא הושלם. בדקו שהמפתח בתוקף ושיש לו גישה למאגר הנתונים עם הרשאת Contents לקריאה וכתיבה.';
      }).then(function(){busy=false;connect.disabled=!!(confirmFresh&&!confirmFresh.checked);closeButton.disabled=false;});
    }},'חיבור ושמירה אוטומטית');
    // GitHub requires its account owner to issue this restricted credential.
    // Never use the development CLI token or put a token in a URL/QR.
    var url='https://github.com/settings/personal-access-tokens/new?name=HomeStock&description=HomeStock+device+sync&target_name='+encodeURIComponent(config.GITHUB_OWNER)+'&contents=write&expires_in=365';
    var confirmFresh=consolidatedHousehold()?h('input',{type:'checkbox'}):null;
    if(confirmFresh){
      connect.disabled=true;
      confirmFresh.addEventListener('change',function(){connect.disabled=!confirmFresh.checked;});
    }
    var form=h('div',{class:'shared-connect-form'},
      confirmFresh?h('label',{},confirmFresh,' חיבור למלאי החדש. הנתונים מהגרסה הישנה לא יועלו.'):null,
      h('ol',{class:'shared-steps'},
        h('li',{},h('a',{href:url,target:'_blank',rel:'noopener noreferrer',text:'יצירת מפתח חיבור ב־GitHub'})),
        h('li',{text:'בחרו Only select repositories ואז את '+(consolidatedHousehold()?'HomeStock-priv':'מאגר הנתונים של המשתמש הזה')+'. ההרשאה הנדרשת היא Contents: Read and write.'}),
        h('li',{text:'צרו את המפתח והדביקו אותו כאן. אין לשלוח אותו בצ׳אט.'})),
      h('label',{class:'field-label'},'מפתח חיבור אישי',token),
      error,connect);
    var disconnect=state.connected?h('button',{class:'btn cancel',type:'button',onclick:function(){
      if(busy)return;busy=true;disconnect.disabled=true;
      githubSync.disconnect().then(function(){busy=false;close();showToast('המכשיר נותק. הנתונים המקומיים נשמרו.');}).catch(function(){busy=false;disconnect.disabled=false;error.textContent='לא ניתן לנתק כרגע. נסו שוב.';});
    }},'ניתוק המכשיר הזה'):null;
    overlay.appendChild(h('section',{class:'dialog shared-dialog',role:'dialog','aria-modal':'true','aria-label':'ניהול סנכרון'},
      h('div',{class:'sheet-header'},h('h2',{class:'dialog-title',text:'סנכרון'}),closeButton),
      status,info,state.connected && ['auth','access','missing'].indexOf(state.phase)<0 ? null : form,disconnect));
    if(githubSync)unsub=githubSync.subscribe(updateConnectionInfo);
    overlay.addEventListener('click',function(e){if(e.target===overlay)close();});
    overlay.addEventListener('keydown',function(e){
      if(e.key==='Escape'){e.preventDefault();close();}
      if(e.key==='Tab'){
        var targets=Array.prototype.filter.call(overlay.querySelectorAll('button,a,input'),function(el){return !el.disabled && el.getClientRects().length;});
        var first=targets[0],last=targets[targets.length-1];
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
      }
    });
    document.body.appendChild(overlay);closeButton.focus();
  }

  var expiryPromptShown=false;
  function supportsExpiryNotifications(){
    return !!(window.Notification&&'serviceWorker' in navigator&&window.PushManager);
  }

  function maybePromptExpiryNotifications(){
    if(expiryPromptShown||!window.matchMedia('(max-width:1023px), (pointer:coarse)').matches||
      !supportsExpiryNotifications()||Notification.permission!=='default'||
      !githubSync||!githubSync.status().connected||document.querySelector('.overlay'))return;

    expiryPromptShown=true;
    var previousFocus=document.activeElement;
    function close(){
      overlay.remove();
      if(previousFocus&&previousFocus.isConnected)previousFocus.focus({preventScroll:true});
    }
    var later=h('button',{class:'btn cancel',type:'button',text:'אחר כך',onclick:close});
    var enable=h('button',{class:'btn save',type:'button',text:'הפעלת התראות',onclick:function(){
      close();
      enableExpiryNotifications();
    }});
    var overlay=h('div',{class:'overlay center delete-confirm-overlay'},
      h('section',{class:'dialog',role:'dialog','aria-modal':'true','aria-label':'התראות תפוגה'},
        h('h2',{text:'התראות תפוגה'}),
        h('p',{text:'לקבל התראה בטלפון ביום שבו תוקף מוצר מסתיים?'}),
        h('div',{class:'actions'},later,enable)));
    overlay.addEventListener('click',function(event){if(event.target===overlay)close();});
    overlay.addEventListener('keydown',function(event){
      if(event.key==='Escape'){event.stopPropagation();close();}
      if(event.key==='Tab'){event.preventDefault();(document.activeElement===later?enable:later).focus();}
    });
    document.body.appendChild(overlay);
    later.focus();
  }

  async function enableExpiryNotifications(){
    if(!githubSync||!githubSync.status().connected){showToast('חברו תחילה את המכשיר לסנכרון כדי לקבל התראות גם כשהאפליקציה סגורה.');return;}
    if(!supportsExpiryNotifications()){showToast('הדפדפן הזה אינו תומך בהתראות רקע.');return;}
    try{
      var permission=await Notification.requestPermission();if(permission!=='granted'){showToast('לא ניתנה הרשאה להתראות.');return;}
      var reg=await navigator.serviceWorker.ready,key=window.CurrentUser.id()==='sigal'?window.HOMESTOCK_CONFIG.PUSH_PUBLIC_KEY_SIGAL:window.HOMESTOCK_CONFIG.PUSH_PUBLIC_KEY;
      var bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),function(c){return c.charCodeAt(0);});
      var subscription=await reg.pushManager.getSubscription();
      if(consolidatedHousehold()&&subscription){
        var actual=new Uint8Array(subscription.options.applicationServerKey||[]);
        if(actual.length!==bytes.length||!actual.every(function(byte,index){return byte===bytes[index];})){
          showToast('כבר רשומות התראות למשק בית אחר בדפדפן הזה. השתמשו בפרופיל דפדפן נפרד או בטלו תחילה את ההתראות בפרופיל הקודם.');return;
        }
      }
      if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
      await githubSync.registerPush(subscription.toJSON());
      if(consolidatedHousehold())localStorage.setItem('homestock.push.consolidated-v1',consolidatedHousehold());
      showToast('התראות תפוגה הופעלו למכשיר הזה.');
    }catch(error){showToast('לא ניתן להפעיל התראות כרגע. בדקו הרשאות וחיבור.');}
  }

  function subscriptionBelongsToHousehold(subscription){
    if(!subscription)return false;
    var key=(window.HOMESTOCK_CONFIG||{}).PUSH_PUBLIC_KEY;
    var actual=subscription.options&&subscription.options.applicationServerKey;
    if(key&&actual){
      var expected=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),function(c){return c.charCodeAt(0);});
      var bytes=new Uint8Array(actual);
      return bytes.length===expected.length&&bytes.every(function(byte,index){return byte===expected[index];});
    }
    try{return localStorage.getItem('homestock.push.consolidated-v1')===consolidatedHousehold();}catch(e){return false;}
  }

  async function disableExpiryNotifications(){
    try{var reg=await navigator.serviceWorker.ready,subscription=await reg.pushManager.getSubscription();
      if(consolidatedHousehold()&&subscription&&!subscriptionBelongsToHousehold(subscription))return;
      if(subscription)await subscription.unsubscribe();
      if(githubSync&&githubSync.status().connected)await githubSync.registerPush(null);
      if(consolidatedHousehold())localStorage.removeItem('homestock.push.consolidated-v1');
      showToast('התראות למכשיר הזה בוטלו.');
    }catch(error){showToast('לא ניתן לבטל את הרישום כרגע. אפשר לחסום התראות בהרשאות הדפדפן.');}
  }

  function openSettings() {
    currentView='settings';pageAddress('settings');
    var cu=window.CurrentUser;
    var page=h('main',{class:'kitchen-workspace standalone-page',id:'main-content'});
    var content=h('div',{class:'page-content settings-page settings-redesign settings-simple'},
      h('h1',{class:'page-title',text:'הגדרות'}));
    var profile=h('section',{class:'settings-section settings-profile-section','aria-label':'הפרופיל שלי'},
      h('h2',{class:'sr-only',text:'המשתמש שלי'}));
    profile.appendChild(h('div',{class:'settings-profile-line'},avatarEl('lg'),
      h('strong',{dir:'auto',text:cu?cu.displayName():''})));
    content.appendChild(profile);
    var syncProblem=h('section',{class:'settings-section settings-sync-problem',hidden:true},h('h2',{text:'חיבור הסנכרון'}),
      h('div',{class:'settings-action-row'},h('button',{type:'button',class:'btn settings-action',text:'חידוש החיבור',onclick:openGitHubConnection}),h('span',{class:'settings-help','data-sync-detail':'',text:''})));
    content.appendChild(syncProblem);
    function refreshSyncProblem(){var st=githubSync?githubSync.status():{phase:'local'};var needs=['auth','access','missing','local'].indexOf(st.phase)>=0;syncProblem.hidden=!needs;syncProblem.querySelector('[data-sync-detail]').textContent=githubStatusText();}
    refreshSyncProblem();
    var photoStatus=h('span',{class:'settings-help',role:'status'});
    var photoSection=h('section',{class:'settings-section',hidden:true},h('h2',{text:'תמונות'}),
      h('div',{class:'settings-action-row'},h('button',{type:'button',class:'btn settings-action',text:'ניסיון נוסף',onclick:function(){if(githubSync)githubSync.sync();}}),photoStatus));
    content.appendChild(photoSection);
    function refreshPhotoStatus(){var count=githubSync&&githubSync.status().photosPending||0;photoSection.hidden=!count;photoStatus.textContent=count?'ממתינות להורדה '+count+' תמונות. הסנכרון ינסה שוב אוטומטית.':'';}
    refreshPhotoStatus();
    if(githubSync){var unsubscribeSettings=githubSync.subscribe(function(){if(!syncProblem.isConnected){unsubscribeSettings();return;}refreshSyncProblem();refreshPhotoStatus();});}
    var notificationsOn=false,notificationCheckFailed=false;
    var notificationStatus=h('span',{class:'settings-help',role:'status',text:'בודק את מצב ההתראות…'});
    var notificationToggle=h('button',{type:'button',class:'btn settings-action',text:'בודק…',disabled:true,onclick:async function(){
      notificationToggle.disabled=true;
      if(!notificationCheckFailed){if(notificationsOn)await disableExpiryNotifications();else await enableExpiryNotifications();}
      await updateNotificationToggle();
    }});
    async function updateNotificationToggle(){
      try{
        notificationCheckFailed=false;
        var reg=navigator.serviceWorker&&await navigator.serviceWorker.getRegistration(new URL('./',location.href).href);
        var subscription=reg&&reg.pushManager&&await reg.pushManager.getSubscription();
        var localOn=!!subscription&&(!consolidatedHousehold()||subscriptionBelongsToHousehold(subscription))&&window.Notification&&Notification.permission==='granted';
        notificationsOn=!!localOn;
        if(localOn){
          if(!githubSync||!githubSync.status().connected){notificationStatus.textContent='הרשאה קיימת; יש לחדש את חיבור הסנכרון.';}
          else try{var registered=await githubSync.checkPush(subscription.toJSON());notificationStatus.textContent=registered?'ההתראות רשומות למכשיר הזה.':'יש להשלים את רישום ההתראות.';if(!registered)notificationsOn=false;}
          catch(e){notificationStatus.textContent='לא ניתן לאמת את רישום ההתראות כרגע.';notificationCheckFailed=true;}
        }else notificationStatus.textContent=window.Notification&&Notification.permission==='denied'?'ההתראות חסומות בהגדרות הדפדפן.':'קבלת התראות על מוצרים שתוקפם מסתיים.';
        notificationToggle.textContent=notificationCheckFailed?'בדיקה מחדש':notificationsOn?'ביטול התראות':'הפעלת התראות';
        notificationToggle.setAttribute('aria-pressed',String(!!notificationsOn));notificationToggle.disabled=false;
      }catch(error){notificationCheckFailed=true;notificationStatus.textContent='לא ניתן לבדוק את מצב ההתראות כרגע.';notificationToggle.textContent='בדיקה מחדש';notificationToggle.disabled=false;}
    }
    updateNotificationToggle();
    content.appendChild(h('section',{class:'settings-section settings-notifications-section','aria-label':'התראות תפוגה'},
      h('h2',{text:'התראות תפוגה'}),h('div',{class:'settings-action-row'},notificationToggle,notificationStatus)));
    function exportData(format,button){
      button.disabled=true;
      Promise.all([window.PantryDB.getAll(),window.PantryDB.getAllShopping()]).then(function(data){
        var rows=[['סוג','שם','מיקום','כמות','יחידה','תוקף','חודש','סכום בש״ח']];
        data[0].forEach(function(item){rows.push(['מלאי',itemName(item),item.location?t('locations.'+item.location):'',item.quantity,item.unit||'',item.expiryDate||'','','']);});
        data[1].forEach(function(item){rows.push(['קניות',itemName(item),'',item.quantity,item.unit||'','','','']);});
        var log=window.PantryDB.getMonthlyLog();Object.keys(log).sort().forEach(function(month){(log[month].expenses||[]).forEach(function(entry){rows.push(['הוצאה',entry.name||'',entry.location?t('locations.'+entry.location):'',entry.quantity||'',entry.unit||'','',month,Number.isSafeInteger(entry.amountAgorot)?entry.amountAgorot/100:'']);});});
        if(format==='excel'){
          var csv=rows.map(function(row){return row.map(function(value){var text=String(value==null?'':value);if(/^[\s]*[=+@\-]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';}).join(',');}).join('\r\n');
          var url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
          var link=h('a',{href:url,download:'HomeStock-'+ym()+'.csv'});document.body.appendChild(link);link.click();link.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);
        }else{
          var frame=document.createElement('iframe');frame.className='settings-print-frame';frame.title='ייצוא ל־PDF';document.body.appendChild(frame);
          var doc=frame.contentDocument;doc.open();doc.write('<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>HomeStock</title><style>body{font-family:Arial,sans-serif;direction:rtl;padding:20px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:6px;text-align:right;font-size:11px}h1{font-size:20px}@page{size:auto;margin:12mm}</style></head><body><h1>HomeStock — מלאי, קניות והוצאות</h1><table></table></body></html>');doc.close();
          var table=doc.querySelector('table');rows.forEach(function(row,i){var tr=doc.createElement('tr');row.forEach(function(value){var cell=doc.createElement(i?'td':'th');cell.textContent=String(value==null?'':value);tr.appendChild(cell);});table.appendChild(tr);});
          frame.contentWindow.focus();frame.contentWindow.print();setTimeout(function(){frame.remove();},60000);
        }
      }).catch(function(){showToast('לא ניתן לייצא כרגע. נסו שוב.');}).then(function(){button.disabled=false;});
    }
    var excel=h('button',{type:'button',class:'btn settings-action',text:'ייצוא לאקסל',onclick:function(){exportData('excel',excel);}});
    var pdf=h('button',{type:'button',class:'btn settings-action',text:'ייצוא ל־PDF',onclick:function(){exportData('pdf',pdf);}});
    content.appendChild(h('section',{class:'settings-section settings-data-section','aria-label':'ייצוא לקובץ'},
      h('h2',{text:'ייצוא לקובץ'}),h('div',{class:'settings-action-list'},
        h('div',{class:'settings-action-row'},excel,h('span',{class:'settings-help',text:'קובץ CSV הנפתח באקסל.'})),
        h('div',{class:'settings-action-row'},pdf,h('span',{class:'settings-help',text:'בחרו שמירה כ־PDF בחלון ההדפסה.'})))));
    var backupButton=h('button',{type:'button',class:'btn settings-action',text:'הורדת גיבוי מלא',onclick:async function(){
      backupButton.disabled=true;
      try{
        var backup=await window.HomeStockBackup.create(window.PantryDB,githubSync,consolidatedHousehold());
        var url=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));
        var link=h('a',{href:url,download:'HomeStock-backup-'+ym()+'.json'});document.body.appendChild(link);link.click();link.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);
        showToast('הגיבוי נוצר. שמרו אותו במקום פרטי.');
      }catch(error){showToast(error.message==='missing-images'?'חסרות תמונות במכשיר. המתינו להשלמת הסנכרון לפני יצירת גיבוי.':error.message==='changed-during-backup'?'הנתונים השתנו בזמן הגיבוי. נסו שוב.':'לא ניתן ליצור גיבוי מלא כרגע.');}
      finally{backupButton.disabled=false;}
    }});
    var backupPreview=h('p',{class:'settings-help',role:'status'});
    var backupFile=h('input',{type:'file',accept:'.json,application/json',class:'backup-file','aria-label':'בחירת קובץ גיבוי לבדיקה'});
    backupFile.addEventListener('change',async function(){
      try{var file=backupFile.files&&backupFile.files[0];if(!file)return;if(file.size>100*1024*1024)throw new Error('size');
        var summary=window.HomeStockBackup.inspect(JSON.parse(await file.text()),consolidatedHousehold());
        backupPreview.textContent='הקובץ תקין לבדיקה: '+summary.items+' מוצרים, '+summary.shopping+' פריטי קניות, '+summary.images+' תמונות'+(summary.missingImages?' · חסרות '+summary.missingImages+' תמונות.':'.')+' טרם בוצע שחזור.';
      }catch(error){backupPreview.textContent=error.message==='household'?'קובץ הגיבוי אינו שייך למשק הבית הזה.':'לא ניתן לקרוא את קובץ הגיבוי.';}
      backupFile.value='';
    });
    content.appendChild(h('section',{class:'settings-section settings-backup-section','aria-label':'גיבוי מלא'},h('h2',{text:'גיבוי מלא'}),
      h('div',{class:'settings-action-list'},h('div',{class:'settings-action-row'},backupButton,h('span',{class:'settings-help',text:'מכיל נתונים ותמונות. הקובץ פרטי ואינו מוצפן; שחזור ישיר עדיין אינו זמין.'})),
        h('label',{class:'settings-action-row'},h('span',{text:'בדיקת קובץ גיבוי'}),backupFile),backupPreview)));
    content.appendChild(h('section',{class:'settings-section settings-inventory-section','aria-label':'ניהול המלאי'},h('h2',{text:'מלאי'}),
      h('button',{type:'button',class:'btn settings-delete-link',onclick:openClearInventory},uiIcon('trash'),h('span',{text:'מחיקת המלאי'}))));
    content.appendChild(h('p',{class:'settings-version',id:'version',text:'v.'+String(window.APP_VERSION||'').replace(/^v/,'')}));
    page.appendChild(content);prepareWorkspace();mountWorkspace(page);
  }

  // The household remains fixed; the name is a guard against connecting a
  // different household, not a separate account or a security boundary.
  var showingConnectionLogin=false;
  function showConnectionLogin(continueToApp) {
    showingConnectionLogin=true;
    var root=document.getElementById('root');
    var user=h('input',{name:'username',dir:'ltr',autocomplete:'username',required:true});
    var token=h('input',{name:'token',type:'password',dir:'ltr',autocomplete:'off',spellcheck:'false',required:true});
    var confirm=h('input',{type:'checkbox',required:true});
    var error=h('p',{class:'hs-login-error',role:'alert'});
    var submit=h('button',{class:'hs-login-primary',type:'submit'},'כניסה');
    var guest=h('button',{type:'button'},'המשך במכשיר בלבד');
    var form=h('form',{},
      h('label',{},'שם משתמש',user),
      h('label',{},'אסימון GitHub (API key)',token),
      h('label',{class:'hs-login-confirm'},confirm,' חיבור למלאי של אבירז. הנתונים מהגרסה הישנה לא יועלו.'),
      error,submit,
      h('div',{class:'hs-login-guest'},guest,h('small',{},'אפשר להמשיך עם הנתונים השמורים במכשיר ולחבר סנכרון בהמשך.')));
    var card=h('main',{class:'hs-login'},
      h('div',{class:'hs-login-brand',dir:'ltr'},h('img',{src:'./icons/icon-192.png',alt:''}),h('span',{},'HomeStock')),
      h('h1',{},'כניסה ל־HomeStock'),form);
    root.replaceChildren(card);
    function proceed(){showingConnectionLogin=false;token.value='';continueToApp();}
    guest.addEventListener('click',proceed);
    form.addEventListener('submit',function(event){
      event.preventDefault();
      if(submit.disabled)return;
      if(user.value.trim().toLowerCase()!=='aviraz'){
        error.textContent='שם המשתמש למלאי הזה הוא aviraz.';return;
      }
      error.textContent='';submit.disabled=true;guest.disabled=true;submit.textContent='מתחבר ל־GitHub…';
      githubSync.connect(token.value,confirm.checked,true).then(proceed).catch(function(e){
        error.textContent=e.message==='token-format'?'הדביקו מפתח אישי מוגבל שמתחיל ב־github_pat_.':e.message==='public'?'מאגר הנתונים חייב להיות פרטי.':'החיבור לא הושלם. בדקו את המפתח ואת הרשאות הגישה למאגר.';
        submit.disabled=false;guest.disabled=false;submit.textContent='כניסה';
      });
    });
  }

  // ---- Auth / boot ----
  function enterApp() {
    var uid = window.CurrentUser.id();
    stockLocation='all';
    try{
      var savedLocation=localStorage.getItem(stockLocationKey());
      if(LOCATIONS.some(function(place){return place.id===savedLocation;}))stockLocation=savedLocation;
    }catch(error){}
    try{inventoryPresentation=localStorage.getItem('homestock.inventoryView:'+uid)||(uid==='sigal'?'list':localStorage.getItem('homestock.inventoryView'))||'list';}catch(error){inventoryPresentation='list';}
    var household=consolidatedHousehold();
    // A new local namespace leaves old records intact and outside new sync.
    window.PantryDB.setUser(household?'consolidated-v1-'+household:uid);
    window.I18N.setUser(uid); // load this user's language preference
    window.Auth.touchSession();
    return load()
      .then(function () {
        // One-time: fold any legacy inline images into the deduped image store.
        return migrateInlineImages();
      })
      .then(function () {
        // One-time: give legacy single-name items a bilingual name pair.
        return migrateItemNames();
      })
      .then(function () { return startGitHubSync(); })
      .then(function () {
        function finishEntering() {
        recomputeShortfall();
        currentView=routeView();
        try{history.replaceState({view:currentView,scrollY:0},'','#/'+currentView);}catch(error){}
        try{renderCurrentView();}catch(error){console.error('Page restore failed',error);currentView='inventory';renderMain();}
        // If we arrived via a device-link URL / QR, honor that explicit action
        // first (advanced path). Otherwise auto-join the deterministic,
        // profile-based household so the SAME profile shares across devices with
        // NO manual step. Falls back to a plain boot if unconfigured/opted-out.
        if (pendingLinkToken) {
          var tk = pendingLinkToken;
          pendingLinkToken = null;
          syncAutoRedeem(tk);
        } else if (syncConfigured() && !syncOptedOut()) {
          syncAutoJoin();
        } else {
          syncBoot(); // dormant unless already linked
        }
        maybePromptExpiryNotifications();
        }
        if(githubSync && !githubSyncError && !githubSync.status().connected) showConnectionLogin(finishEntering);
        else finishEntering();
      });
  }

  // Re-render on breakpoint crossing (space-based, via CSS matchMedia — NOT
  // user-agent). Uses in-memory data, so inventory is never reloaded and the
  // active user / current view is preserved. Fires only when the ~1024px line
  // is crossed, not on every resize.
  function watchBreakpoint() {
    if (typeof window.matchMedia !== 'function') return;
    mqWide = window.matchMedia('(min-width: ' + BREAKPOINT + 'px)');
    var onChange = function () {
      if (!showingConnectionLogin && window.CurrentUser && window.CurrentUser.id()) renderCurrentView();
    };
    if (mqWide.addEventListener) mqWide.addEventListener('change', onChange);
    else if (mqWide.addListener) mqWide.addListener(onChange); // older Safari
  }

  var pageWatcherStarted=false;
  function watchPageTransitions(){
    var host=document.getElementById('root');
    if(pageWatcherStarted||!host||typeof MutationObserver==='undefined')return;
    pageWatcherStarted=true;
    var lastView=null;
    new MutationObserver(function(){
      var page=host.querySelector('#main-content');
      if(!page||lastView===currentView)return;
      var previous=lastView;lastView=currentView;
      if(previous!==null)window.scrollTo({top:history.state&&history.state.scrollY||0,behavior:'instant'});
    }).observe(host,{childList:true});
  }
  function start() {
    watchPageTransitions();
    window.I18N.init();
    watchBreakpoint();
    document.addEventListener('keydown',function(e){
      if(e.key!=='/'||e.metaKey||e.ctrlKey||e.altKey||document.querySelector('.overlay'))return;
      if(e.target.closest('input,textarea,select,[contenteditable]'))return;
      var search=document.querySelector('.inventory-search');if(search){e.preventDefault();search.focus();}
    });
    // Capture a device-link token from the URL (opened link / scanned QR) and
    // scrub it from the address bar; it is redeemed once a profile is active.
    pendingLinkToken = parseLinkToken();
    if (pendingLinkToken) cleanLinkUrl();
    window.Auth.init()
      .then(function () {
        return consolidatedHousehold()||window.CurrentUser.id()==='sigal'?Promise.resolve(false):window.PantryDB.migrateLegacyInto(window.CurrentUser.id());
      })
      .then(function () {
        return enterApp();
      })
      .catch(function (err) {
        console.error('HomeStock startup failed', err);
        document.getElementById('root').replaceChildren(h('p', { role: 'alert', text: 'לא ניתן לטעון את המלאי. נסו לרענן את הדף.' }));
      });
  }

  window.App = {
    start: start,
    renderMain: renderMain,
    // Pure, DOM-free helpers exposed for the automated logic harness.
    _internals: {
      locationSpace: locationSpace,
      categoryFromProductName:categoryFromProductName,
      parseStockQuantity: parseStockQuantity,
      changeQty: changeQty,
      parseUnitPrice: parseUnitPrice,
      purchaseAmount: purchaseAmount,
      expenseTotal: expenseTotal,
      recordExpense: recordExpense,
      undoExpense: undoExpense,
      filteredInventory: filteredInventory,
      clearInventoryRecords: clearInventoryRecords,
      detectLang: detectLang,
      resolveNames: resolveNames,
      localName: localName,
      // THE single shared barcode lookup used by camera + manual entry.
      lookupBarcode: lookupBarcode,
      // Sync gating (dormant-by-default) — exposed for the logic harness.
      syncGetConfig: syncGetConfig,
      syncConfigured: syncConfigured,
      cloudTableFor: cloudTableFor,
      mapItemToCloud: mapItemToCloud,
      mapShoppingToCloud: mapShoppingToCloud,
      cloudRowToShopping: cloudRowToShopping,
      isConcurrentQtyConflict: isConcurrentQtyConflict,
      parseLinkToken: parseLinkToken,
      syncAutoRedeem: syncAutoRedeem,
      // Shopping List (separate model) — exposed for the logic harness.
      reconcileShopping: reconcileShopping,
      shopKey: shopKey,
      addToShoppingList: addToShoppingList,
      purchaseShoppingItem: purchaseShoppingItem,
      removeShoppingItem: removeShoppingItem,
      shoppingItems: function () { return shoppingItems; },
      setShoppingItems: function (a) { shoppingItems = a || []; },
      setItems: function (a) { items = a || []; },
      getItems: function () { return items; },
      // Responsive Shopping List — one shared renderer + pure breakpoint logic.
      renderShoppingList: renderShoppingList,
      layoutModeForWidth: layoutModeForWidth,
      computeShortfall: computeShortfall,
      BREAKPOINT: BREAKPOINT,
    },
  };
})();
