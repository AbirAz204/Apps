/* Client-side persistence via IndexedDB (no server).
   Exposed as global `PantryDB`. Falls back to localStorage if IndexedDB is
   unavailable.

   Per-user namespacing: call PantryDB.setUser(userId) right after login. Each
   user gets an isolated IndexedDB database ("pantry-tracker-u-<id>") plus
   per-user localStorage keys for the monthly log and fallbacks, so inventory,
   shopping/to-restock, monthly tracking, barcode mappings and settings are all
   independent between users. setUser(null) selects the legacy (pre-auth) space.

   Stores:
     items    — inventory records (keyPath id); indexes: barcode, categoryId,
                location (enable direct lookups instead of full scans at scale)
     barcodes — barcode -> product mapping / OFF lookup cache (keyPath barcode)
     images   — de-duplicated product images keyed by SHA-256 content hash
                (keyPath hash): { hash, full, thumb }. Shared per user; items
                reference an image by imageHash so identical photos are stored
                once (dedup-on-write).
*/
(function () {
  'use strict';

  var BASE = 'pantry-tracker';
  var DB_VERSION = 4;
  var STORE = 'items';
  var BC_STORE = 'barcodes';
  var IMG_STORE = 'images';
  // Shopping List is a SEPARATE feature with its OWN model — NOT derived from
  // inventory. Its records (shopping_list_items) live in this dedicated store.
  var SHOP_STORE = 'shopping';

  var useIDB = typeof indexedDB !== 'undefined';

  // Namespaced identifiers — updated by setUser().
  var currentUser = null;
  var DB_NAME = BASE;
  var LS_KEY = 'pantry.items.fallback';
  var BC_LS_KEY = 'pantry.barcodes.fallback';
  var IMG_LS_KEY = 'pantry.images.fallback';
  var SHOP_LS_KEY = 'pantry.shopping.fallback';
  var MONTHLY_KEY = 'pantry.monthly.v1';
  var dbPromise = null;
  // When true (only during migration), unscoped access is temporarily allowed.
  var _bypass = false;

  // Optional mutation hook. Stays null (inert) unless the sync layer registers
  // one via PantryDB.onMutation(). Fired AFTER a successful write so the sync
  // queue can capture local changes. Never throws into the DB path.
  var mutationHook = null;
  function notifyMutation(table, opType, record) {
    if (typeof mutationHook !== 'function') return;
    try {
      mutationHook({ table: table, opType: opType, record: record, userId: currentUser });
    } catch (e) {
      /* a broken hook must never break persistence */
    }
  }

  // Repository-level scope enforcement: every user-owned read/write must run
  // under an authenticated user (set via setUser) unless we are migrating.
  function scoped() {
    return currentUser !== null || _bypass;
  }
  function scopeError() {
    return Promise.reject(new Error('PantryDB: no authenticated user scope'));
  }

  function suffix(id) {
    return id ? '-u-' + id : '';
  }
  function dot(id) {
    return id ? '.' + id : '';
  }

  // Switch the active data namespace (per logged-in user). Resets the cached
  // DB connection so the next operation targets the new database.
  function setUser(id) {
    currentUser = id || null;
    DB_NAME = BASE + suffix(currentUser);
    LS_KEY = 'pantry.items.fallback' + dot(currentUser);
    BC_LS_KEY = 'pantry.barcodes.fallback' + dot(currentUser);
    IMG_LS_KEY = 'pantry.images.fallback' + dot(currentUser);
    SHOP_LS_KEY = 'pantry.shopping.fallback' + dot(currentUser);
    MONTHLY_KEY = 'pantry.monthly.v1' + dot(currentUser);
    dbPromise = null;
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    var name = DB_NAME;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(name, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        var upgradeTx = req.transaction; // versionchange tx (for existing stores)
        var itemsStore;
        if (!db.objectStoreNames.contains(STORE)) {
          itemsStore = db.createObjectStore(STORE, { keyPath: 'id' });
        } else {
          itemsStore = upgradeTx.objectStore(STORE);
        }
        // Indexes so lookups/filters use IndexedDB keys instead of scanning the
        // whole collection at scale (barcode lookup, category/location filters).
        if (itemsStore && !itemsStore.indexNames.contains('barcode')) {
          itemsStore.createIndex('barcode', 'barcode', { unique: false });
        }
        if (itemsStore && !itemsStore.indexNames.contains('categoryId')) {
          itemsStore.createIndex('categoryId', 'categoryId', { unique: false });
        }
        if (itemsStore && !itemsStore.indexNames.contains('location')) {
          itemsStore.createIndex('location', 'location', { unique: false });
        }
        if (!db.objectStoreNames.contains(BC_STORE)) {
          db.createObjectStore(BC_STORE, { keyPath: 'barcode' });
        }
        // De-duplicated image store, keyed by content hash (dedup-on-write).
        if (!db.objectStoreNames.contains(IMG_STORE)) {
          db.createObjectStore(IMG_STORE, { keyPath: 'hash' });
        }
        // Shopping List store (v4). A standalone model, independent of items.
        if (!db.objectStoreNames.contains(SHOP_STORE)) {
          db.createObjectStore(SHOP_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error);
      };
    });
    return dbPromise;
  }

  function tx(mode, storeName) {
    var s = storeName || STORE;
    return openDB().then(function (db) {
      return db.transaction(s, mode).objectStore(s);
    });
  }

  // ---- localStorage fallback ----
  function readLocalJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || fallback); }
    catch (error) { throw new Error('invalid-storage'); }
  }
  function lsRead() {
    var rows=readLocalJson(LS_KEY, '[]');
    if(!Array.isArray(rows))throw new Error('invalid-storage');
    return rows;
  }
  function lsWrite(arr) {
    localStorage.setItem(LS_KEY, JSON.stringify(arr));
  }

  // Resolve and notify synchronization only after the transaction commits.
  function committedWrite(storeName, method, value, table, opType, record, result) {
    return openDB().then(function(db){return new Promise(function(resolve,reject){
      var transaction=db.transaction(storeName,'readwrite');
      transaction.objectStore(storeName)[method](value);
      transaction.oncomplete=function(){notifyMutation(table,opType,record);resolve(result);};
      transaction.onerror=transaction.onabort=function(){reject(transaction.error || new Error('storage'));};
    });});
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function getAll() {
    if (!scoped()) return scopeError();
    if (!useIDB) {
      return Promise.resolve().then(function(){return lsRead().sort(function (a, b) {
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });});
    }
    return tx('readonly').then(function (store) {
      return new Promise(function (resolve, reject) {
        var req = store.getAll();
        req.onsuccess = function () {
          var arr = req.result || [];
          arr.sort(function (a, b) {
            return a.name.localeCompare(b.name, undefined, {
              sensitivity: 'base',
            });
          });
          resolve(arr);
        };
        req.onerror = function () {
          reject(req.error);
        };
      });
    });
  }

  // Indexed lookup for queued quantity updates; no inventory-wide scan.
  function getItem(id) {
    if(!scoped())return scopeError();
    if(!useIDB)return Promise.resolve().then(function(){return lsRead().find(function(item){return item.id===id;})||null;});
    return tx('readonly').then(function(store){return new Promise(function(resolve,reject){
      var req=store.get(id);req.onsuccess=function(){resolve(req.result||null);};req.onerror=function(){reject(req.error);};
    });});
  }

  function create(input) {
    if (!scoped()) return scopeError();
    var now = new Date().toISOString();
    var item = {
      id: newId(),
      name: (input.name || '').trim(),
      // Bilingual names. Either may be empty; display code falls back to the
      // available side (and finally to the legacy `name`).
      nameEn: (input.nameEn || '').trim() || null,
      nameHe: (input.nameHe || '').trim() || null,
      quantity: typeof input.quantity === 'number' ? input.quantity : 1,
      unit: input.unit || 'pcs',
      unitPriceAgorot: Number.isSafeInteger(input.unitPriceAgorot) && input.unitPriceAgorot >= 0 ? input.unitPriceAgorot : null,
      categoryId: input.categoryId || 'other',
      location: input.location || 'Fridge',
      locationSource:input.locationSource||null,
      packageSize:input.packageSize||null,dataSource:input.dataSource||null,
      note: input.note || null,
      expiryDate:input.noExpiry?null:input.expiryDate||null,
      noExpiry:!!input.noExpiry,
      batches:input.batches,
      // Specific item emoji (from the food DB); null → fall back to category.
      emoji: input.emoji || null,
      // Legacy inline image (data URL). Retained for backward compat but no
      // longer populated: images are deduped in the `images` store and
      // referenced via imageHash below.
      image: input.image || null,
      // Content-hash reference into the deduped per-user image store.
      imageHash: input.imageHash || null,
      imageUrl:input.imageUrl||null,
      // Desired amount / par level (target stock). 0 = not tracked.
      desiredAmount:
        typeof input.desiredAmount === 'number' ? input.desiredAmount : 0,
      // Reserved for future features:
      lowStockThreshold:
        typeof input.lowStockThreshold === 'number'
          ? input.lowStockThreshold
          : null,
      barcode: input.barcode || null,
      createdAt: now,
      updatedAt: now,
    };
    return put(item).then(function () {
      return item;
    });
  }

  // Stock writes may seed a missing catalog photo, never replace one.
  function rememberBarcodePhoto(item){
    if(!item||!item.barcode||!item.imageHash)return Promise.resolve();
    return putBarcode({barcode:String(item.barcode),name:item.nameEn||item.name,he:item.nameHe||'',categoryId:item.categoryId,unit:item.unit,location:item.location,packageSize:item.packageSize||null,imageHash:item.imageHash,source:'user'},{fillPhotoOnly:true}).then(function(saved){if(!saved)throw new Error('barcode-photo-save');});
  }
  function put(item){return rememberBarcodePhoto(item).then(function(){return putItemRecord(item);});}
  function putItemRecord(item) {
    if (!scoped()) return scopeError();
    if(window.HomePackages)Object.assign(item,window.HomePackages.normalize(item));
    item.updatedAt = new Date().toISOString();
    if (!useIDB) {
      var arr = lsRead();
      var idx = arr.findIndex(function (x) {
        return x.id === item.id;
      });
      if (idx >= 0) arr[idx] = item;
      else arr.push(item);
      lsWrite(arr);
      notifyMutation('inventoryItems', 'upsert', item);
      return Promise.resolve(item);
    }
    return committedWrite(STORE,'put',item,'inventoryItems','upsert',item,item);
  }

  function remove(id){return getItem(id).then(function(item){return rememberBarcodePhoto(item);}).then(function(){return removeItemRecord(id);});}
  function removeItemRecord(id) {
    if (!scoped()) return scopeError();
    if (!useIDB) {
      lsWrite(
        lsRead().filter(function (x) {
          return x.id !== id;
        })
      );
      notifyMutation('inventoryItems', 'delete', { id: id });
      return Promise.resolve();
    }
    return committedWrite(STORE,'delete',id,'inventoryItems','delete',{id:id});
  }

  // ---- Barcode -> product mapping / OFF lookup cache (per user) ----
  function bcLsRead() {
    var map=readLocalJson(BC_LS_KEY, '{}');
    if(map===null)map={}; // Legacy versions treated explicit null as empty.
    if(!map || typeof map!=='object' || Array.isArray(map))throw new Error('invalid-storage');
    return map;
  }
  function bcLsWrite(map) {
    localStorage.setItem(BC_LS_KEY, JSON.stringify(map || {}));
  }

  function barcodeMetadata(rec){var value=Object.assign({},rec);delete value.image;return value;}
  // Shared catalog exports metadata only. Photos remain in the local cache.
  function getAllBarcodes(){
    if(!scoped())return scopeError();
    if(!useIDB)return Promise.resolve().then(function(){var map=bcLsRead();return Object.keys(map).map(function(key){return barcodeMetadata(map[key]);});});
    return tx('readonly',BC_STORE).then(function(store){return new Promise(function(resolve,reject){
      var req=store.getAll();req.onsuccess=function(){resolve((req.result||[]).map(barcodeMetadata));};req.onerror=function(){reject(req.error);};
    });});
  }

  function getBarcode(code) {
    if (!scoped()) return scopeError();
    if (!code) return Promise.resolve(null);
    code = String(code);
    if (!useIDB) {
      return Promise.resolve().then(function(){return bcLsRead()[code] || null;});
    }
    return tx('readonly', BC_STORE).then(function (store) {
      return new Promise(function (resolve) {
        var req = store.get(code);
        req.onsuccess = function () {
          resolve(req.result || null);
        };
        req.onerror = function () {
          resolve(null);
        };
      });
    });
  }

  function putBarcode(rec, options) {
    if (!scoped()) return scopeError();
    if (!rec || !rec.barcode) return Promise.resolve(null);
    options=options||{};
    var code=String(rec.barcode);
    function prepare(previous){
      // An explicit null also owns the photo: old stock must not resurrect it.
      if(options.fillPhotoOnly&&previous&&Object.prototype.hasOwnProperty.call(previous,'imageHash'))return null;
      var next=Object.assign({},rec,{barcode:code});
      if(previous&&next.imageHash===undefined&&Object.prototype.hasOwnProperty.call(previous,'imageHash'))next.imageHash=previous.imageHash;
      next.updatedAt=new Date().toISOString();return next;
    }
    if (!useIDB) {
      return Promise.resolve().then(function(){
        var map=bcLsRead(),next=prepare(map[code]);
        if(!next)return map[code];
        map[code]=next;bcLsWrite(map);notifyMutation('barcodeMappings','upsert',next);return next;
      });
    }
    // Read the authoritative photo and conditionally write in one transaction.
    return openDB().then(function (db) {
      return new Promise(function (resolve,reject) {
        var transaction=db.transaction(BC_STORE,'readwrite'),store=transaction.objectStore(BC_STORE);
        var result=null,changed=false,read=store.get(code);
        read.onsuccess=function(){
          var next=prepare(read.result);
          if(!next){result=read.result;return;}
          result=next;changed=true;store.put(next);
        };
        transaction.oncomplete=function(){if(changed)notifyMutation('barcodeMappings','upsert',result);resolve(result);};
        transaction.onerror=transaction.onabort=function(){reject(transaction.error || new Error('storage'));};
      });
    });
  }

  // ---- De-duplicated image store (per user, keyed by content hash) ----
  // Identical photos (same SHA-256) are stored exactly once; inventory items
  // reference an image via item.imageHash. Records: { hash, full, thumb }.
  function imgLsRead() {
    var map=readLocalJson(IMG_LS_KEY, '{}');
    if(map===null)map={}; // Preserve the legacy empty value.
    if(!map || typeof map!=='object' || Array.isArray(map))throw new Error('invalid-storage');
    return map;
  }
  function imgLsWrite(map) {
    localStorage.setItem(IMG_LS_KEY, JSON.stringify(map || {}));
  }

  function getAllImages() {
    if (!scoped()) return scopeError();
    if (!useIDB) {
      return Promise.resolve().then(function(){
        var map=imgLsRead();return Object.keys(map).map(function(k){return map[k];});
      });
    }
    return tx('readonly', IMG_STORE).then(function (store) {
      return new Promise(function (resolve, reject) {
        var req = store.getAll();
        req.onsuccess = function () {
          resolve(req.result || []);
        };
        req.onerror = function () {
          reject(req.error || new Error('image-read'));
        };
      });
    });
  }

  function getImage(hash) {
    if (!scoped()) return scopeError();
    if (!hash) return Promise.resolve(null);
    if (!useIDB) {
      return Promise.resolve().then(function(){return imgLsRead()[hash] || null;});
    }
    return tx('readonly', IMG_STORE).then(function (store) {
      return new Promise(function (resolve, reject) {
        var req = store.get(hash);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(new Error('storage')); };
      });
    });
  }

  function putImage(rec) {
    if (!scoped()) return scopeError();
    if (!rec || !rec.hash) return Promise.resolve(null);
    if (!useIDB) {
      return Promise.resolve().then(function(){
        var map=imgLsRead();
        // Dedup-on-write: only store once per hash.
        if(!map[rec.hash]){map[rec.hash]=rec;imgLsWrite(map);}
        return rec;
      });
    }
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var transaction=db.transaction(IMG_STORE, 'readwrite');
        transaction.objectStore(IMG_STORE).put(rec);
        // A successful request can still be rolled back before commit.
        transaction.oncomplete=function(){resolve(rec);};
        transaction.onerror=transaction.onabort=function(){reject(transaction.error || new Error('image-storage'));};
      });
    });
  }

  function deleteImage(hash) {
    if (!scoped()) return scopeError();
    if (!hash) return Promise.resolve();
    if (!useIDB) {
      return Promise.resolve().then(function(){
        var map=imgLsRead();if(map[hash]){delete map[hash];imgLsWrite(map);}
      });
    }
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var transaction=db.transaction(IMG_STORE,'readwrite');
        transaction.objectStore(IMG_STORE).delete(hash);
        transaction.oncomplete=function(){resolve();};
        transaction.onerror=transaction.onabort=function(){reject(transaction.error || new Error('image-storage'));};
      });
    });
  }

  // ---- Shopping List store (per user) ---------------------------------------
  // A SEPARATE feature with its own model (shopping_list_items). Independent of
  // inventory: writes here never touch the `items` store. Records look like:
  //   { id, name, nameEn, nameHe, quantity, unit, categoryId, note,
  //     purchased(bool), createdAt, updatedAt }
  function shopLsRead() {
    var rows=readLocalJson(SHOP_LS_KEY, '[]');
    if(rows===null)rows=[]; // Preserve the legacy empty value.
    if(!Array.isArray(rows))throw new Error('invalid-storage');
    return rows;
  }
  function shopLsWrite(arr) {
    localStorage.setItem(SHOP_LS_KEY, JSON.stringify(arr || []));
  }
  function getAllShopping() {
    if (!scoped()) return scopeError();
    if (!useIDB) {
      return Promise.resolve().then(function(){return shopLsRead().slice().sort(function (a, b) {
        return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      });});
    }
    return tx('readonly', SHOP_STORE).then(function (store) {
      return new Promise(function (resolve, reject) {
        var req = store.getAll();
        req.onsuccess = function () {
          var arr = req.result || [];
          arr.sort(function (a, b) {
            return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
          });
          resolve(arr);
        };
        req.onerror = function () { reject(req.error); };
      });
    });
  }
  function putShopping(rec) {
    if (!scoped()) return scopeError();
    if (!rec) return Promise.resolve(null);
    if (!rec.id) rec.id = 'sl_' + newId();
    if (!rec.createdAt) rec.createdAt = new Date().toISOString();
    rec.updatedAt = new Date().toISOString();
    if (!useIDB) {
      return Promise.resolve().then(function(){
        var arr = shopLsRead();
        var idx = arr.findIndex(function (x) { return x.id === rec.id; });
        if (idx >= 0) arr[idx] = rec; else arr.push(rec);
        shopLsWrite(arr);notifyMutation('shoppingItems', 'upsert', rec);return rec;
      });
    }
    return committedWrite(SHOP_STORE,'put',rec,'shoppingItems','upsert',rec,rec);
  }
  function removeShopping(id) {
    if (!scoped()) return scopeError();
    if (!id) return Promise.resolve();
    if (!useIDB) {
      try { shopLsWrite(shopLsRead().filter(function (x) { return x.id !== id; })); } catch(error) { return Promise.reject(error); }
      notifyMutation('shoppingItems', 'delete', { id: id });
      return Promise.resolve();
    }
    return committedWrite(SHOP_STORE,'delete',id,'shoppingItems','delete',{id:id});
  }

  // ---- Monthly restock log (on-device, keyed by YYYY-MM, per user) ----
  //   { "2026-08": { restocked: n, consumed: n, shortfall: [ {name,missing,have,target} ] } }
  function getMonthlyLogStrict() {
    var value=readLocalJson(MONTHLY_KEY, '{}');
    if(value===null)value={}; // Preserve the legacy empty value.
    if(!value || typeof value!=='object' || Array.isArray(value))throw new Error('invalid-storage');
    return value;
  }
  function getMonthlyLog() {
    try { return getMonthlyLogStrict(); } catch (e) { return {}; }
  }
  function setMonthlyLog(obj) {
    try {
      getMonthlyLogStrict(); // Never replace unreadable existing data.
      localStorage.setItem(MONTHLY_KEY, JSON.stringify(obj || {}));
      notifyMutation('monthlyLog', 'upsert', obj || {});
      return true;
    } catch (e) { return false; }
  }

  // Apply incoming sync records without emitting local mutations or changing
  // timestamps. Compare against the observed local value inside the write
  // transaction: a local edit made during a fetch always survives import.
  function applySyncSnapshot(expected, desired) {
    if (!scoped()) return scopeError();
    try { getMonthlyLogStrict(); } catch(error) { return Promise.reject(error); }
    var observed = JSON.parse(JSON.stringify(expected));
    var changed = false;
    function same(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
    function plan(table, actual, write, remove) {
      var old=Object.create(null),next=Object.create(null),current=Object.create(null),result=Object.create(null);
      function key(row){return table==='barcodes'?row.barcode:row.id;}
      (expected[table]||[]).forEach(function(r){old[key(r)]=r;result[key(r)]=r;});
      (desired[table]||[]).forEach(function(r){next[key(r)]=r;});
      actual.forEach(function(r){current[key(r)]=r;});
      Object.keys(Object.assign({},old,next)).forEach(function(id){
        if(!same(current[id],old[id]) || same(current[id],next[id])) return;
        if(next[id]) { write(next[id]); result[id]=next[id]; }
        else { remove(id); delete result[id]; }
        changed=true;
      });
      observed[table]=Object.keys(result).map(function(id){return result[id];});
    }
    function monthly() {
      var current=getMonthlyLogStrict();
      if(same(current,expected.monthly) && !same(current,desired.monthly)) {
        // Synchronous write: no other mutation can interleave with this check.
        localStorage.setItem(MONTHLY_KEY,JSON.stringify(desired.monthly));
        observed.monthly=desired.monthly;changed=true;
      }
      return {observed:observed,changed:changed};
    }
    if(!useIDB) {
      try {
        var inv=lsRead(),shop=shopLsRead();
        function update(arr,rec){var i=arr.findIndex(function(x){return x.id===rec.id;});if(i<0)arr.push(rec);else arr[i]=rec;}
        plan('items',inv,function(r){update(inv,r);},function(id){inv=inv.filter(function(r){return r.id!==id;});});
        plan('shopping',shop,function(r){update(shop,r);},function(id){shop=shop.filter(function(r){return r.id!==id;});});
        if(Array.isArray(desired.barcodes)){
          var codes=bcLsRead();
          plan('barcodes',Object.keys(codes).map(function(key){return barcodeMetadata(codes[key]);}),function(r){codes[r.barcode]=Object.assign({},r,{image:codes[r.barcode]&&codes[r.barcode].image||null});},function(code){delete codes[code];});
          localStorage.setItem(BC_LS_KEY,JSON.stringify(codes));
        }
        localStorage.setItem(LS_KEY,JSON.stringify(inv));
        localStorage.setItem(SHOP_LS_KEY,JSON.stringify(shop));
        return Promise.resolve(monthly());
      } catch(e) { return Promise.reject(e); }
    }
    return openDB().then(function(db){return new Promise(function(resolve,reject){
      var tables=['items','shopping'];if(Array.isArray(desired.barcodes))tables.push('barcodes');
      var stores={items:STORE,shopping:SHOP_STORE,barcodes:BC_STORE};
      var tx=db.transaction(tables.map(function(table){return stores[table];}),'readwrite');
      tables.forEach(function(table){
        var store=tx.objectStore(stores[table]),req=store.getAll();
        req.onsuccess=function(){
          var raw=req.result||[],byCode=Object.create(null);raw.forEach(function(r){byCode[r.barcode]=r;});
          plan(table,table==='barcodes'?raw.map(barcodeMetadata):raw,function(r){
            if(table==='barcodes')r=Object.assign({},r,{image:byCode[r.barcode]&&byCode[r.barcode].image||null});
            store.put(r);
          },function(id){store.delete(id);});
        };
      });
      tx.oncomplete=function(){try{resolve(monthly());}catch(e){reject(e);}};
      tx.onerror=tx.onabort=function(){reject(tx.error || new Error('Sync import failed'));};
    });});
  }

  // ---- Delete ALL of a user's data (used by optional profile deletion) ----
  // Removes the per-user IndexedDB database and every per-user localStorage
  // key (inventory/barcodes/images fallbacks, monthly log, language, flags).
  // Never touches other users' namespaces. Resolves when done.
  function deleteUserData(userId) {
    if (!userId) return Promise.resolve();
    try {
      [
        'pantry.items.fallback.' + userId,
        'pantry.barcodes.fallback.' + userId,
        'pantry.images.fallback.' + userId,
        'pantry.shopping.fallback.' + userId,
        'pantry.monthly.v1.' + userId,
        'pantry.lang.' + userId,
        'pantry.imgmig.v1.' + userId,
      ].forEach(function (k) {
        localStorage.removeItem(k);
      });
    } catch (e) {}
    if (!useIDB) return Promise.resolve();
    return new Promise(function (resolve) {
      try {
        var name = BASE + '-u-' + userId;
        if (DB_NAME === name) dbPromise = null; // drop any cached connection
        var req = indexedDB.deleteDatabase(name);
        req.onsuccess = function () { resolve(); };
        req.onerror = function () { resolve(); };
        req.onblocked = function () { resolve(); };
      } catch (e) {
        resolve();
      }
    });
  }

  // ---- Migration registry (versioned + checkpointed) ----
  // Records which migrations have completed so they run exactly once and are
  // safe across interrupted/partial runs. Stored as:
  //   pantry.migrations.v1 = { "<id>": { done:true, ts } }
  var MIGRATIONS_KEY = 'pantry.migrations.v1';
  function getMigrations() {
    try {
      return JSON.parse(localStorage.getItem(MIGRATIONS_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }
  function hasMigration(id) {
    var m = getMigrations();
    return !!(m[id] && m[id].done);
  }
  function markMigration(id) {
    var m = getMigrations();
    m[id] = { done: true, ts: new Date().toISOString() };
    try {
      localStorage.setItem(MIGRATIONS_KEY, JSON.stringify(m));
    } catch (e) {}
  }

  // ---- One-time migration of pre-auth (single-user) data into a user ----
  // Copies legacy items + monthly log + language into the target user's
  // namespace. IDEMPOTENT and PARTIAL-SAFE: items are written by their existing
  // id (put overwrites, never duplicates), so re-running after an interruption
  // simply completes the copy. IDs and relationships are preserved. Guarded by
  // a versioned migration record (and honours the v1.4.0 flag if present).
  function migrateLegacyInto(userId) {
    var MIG_ID = 'legacy-into-user-v1';
    if (hasMigration(MIG_ID)) return Promise.resolve(false);

    var alreadyV14 = false;
    try {
      alreadyV14 = !!localStorage.getItem('pantry.legacyMigrated.v1');
    } catch (e) {}

    var legMonthly = null;
    var legLang = null;
    try {
      legMonthly = localStorage.getItem('pantry.monthly.v1');
      legLang = localStorage.getItem('pantry.lang');
    } catch (e) {}

    _bypass = true; // allow unscoped legacy read + target write during migration
    setUser(null); // legacy (pre-auth) namespace
    return getAll()
      .then(function (legacyItems) {
        setUser(userId); // target user namespace
        var chain = Promise.resolve();
        // Only copy items when this device hasn't already migrated in v1.4.0.
        // (If it had, the target already contains them.) id-based put = safe.
        if (!alreadyV14 && legacyItems && legacyItems.length) {
          legacyItems.forEach(function (it) {
            chain = chain.then(function () {
              return put(it);
            });
          });
        }
        return chain;
      })
      .then(function () {
        try {
          var tMonthly = 'pantry.monthly.v1.' + userId;
          if (legMonthly && !localStorage.getItem(tMonthly))
            localStorage.setItem(tMonthly, legMonthly);
          var tLang = 'pantry.lang.' + userId;
          if (legLang && !localStorage.getItem(tLang))
            localStorage.setItem(tLang, legLang);
          localStorage.setItem('pantry.legacyMigrated.v1', '1');
        } catch (e) {}
        markMigration(MIG_ID); // checkpoint only after success
        _bypass = false;
        return true;
      })
      .catch(function () {
        _bypass = false;
        return false;
      });
  }

  window.PantryDB = {
    setUser: setUser,
    currentUser: function () {
      return currentUser;
    },
    getAll: getAll,
    getItem: getItem,
    applySyncSnapshot: applySyncSnapshot,
    create: create,
    put: put,
    remove: remove,
    rememberBarcodePhoto: rememberBarcodePhoto,
    getBarcode: getBarcode,
    getAllBarcodes: getAllBarcodes,
    putBarcode: putBarcode,
    // Shopping List — separate model, independent write path.
    getAllShopping: getAllShopping,
    putShopping: putShopping,
    removeShopping: removeShopping,
    getAllImages: getAllImages,
    getImage: getImage,
    putImage: putImage,
    deleteImage: deleteImage,
    getMonthlyLog: getMonthlyLog,
    getMonthlyLogStrict: getMonthlyLogStrict,
    setMonthlyLog: setMonthlyLog,
    deleteUserData: deleteUserData,
    migrateLegacyInto: migrateLegacyInto,
    hasMigration: hasMigration,
    getMigrations: getMigrations,
    // Optional sync hook — inert until the (lazy-loaded) sync layer registers.
    onMutation: function (cb) {
      mutationHook = typeof cb === 'function' ? cb : null;
    },
  };
})();
