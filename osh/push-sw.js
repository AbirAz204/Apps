/* Osh push handlers. Loaded by sw.js with importScripts. Classic script, no imports. */
(function (root) {
  const DB = 'osh-push', STORE = 'config', KEY = 'current';
  const SCOPE_URL = () => (root.registration && root.registration.scope) || './';
  const whole = new Intl.NumberFormat('he-IL');
  const fractional = new Intl.NumberFormat('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const base = { lang: 'he', dir: 'rtl', badge: './badge-96.png?v=1.17.59' };
  function itemTitle(item) {
    const minor = Number(item.amount) || 0;
    const value = (minor % 100 ? fractional : whole).format(minor / 100);
    // Isolate merchant names and amounts even when the system UI defaults to English.
    const name = String(item.name || 'תנועה').replace(/[\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
    return `\u200f\u2068${name}\u2069 · \u2066${value} ₪\u2069`;
  }
  function timing(item, date) {
    if (!item.overdue) return item.type === 'savings' ? 'מתוכנן להיום' : 'מתוכננת להיום';
    // Both ISO calendar dates come from the sender in Israel, independent of DST.
    const days = (Date.parse(date) - Date.parse(item.date)) / 86400000;
    if (days === 1) return 'באיחור ביום';
    if (days === 2) return 'באיחור ביומיים';
    return Number.isInteger(days) && days > 2 ? `באיחור של ${days} ימים` : 'באיחור';
  }
  const types = { income: 'הכנסה', expenses: 'הוצאה', savings: 'חיסכון' };

  // Pure: turns a push payload into notification specs. Always returns at least one.
  function render(payload) {
    if (payload?.kind === 'digest' && Array.isArray(payload.smart) && payload.smart.length) {
      const text = { bank:'סיכון ליתרה שלילית', budget:'חריגה צפויה מתקציב', renewal:'מנוי מתחדש מחר' };
      const specs = payload.items?.length ? render({ ...payload, smart:null }) : [];
      const body = payload.smart.map(k=>text[k]).filter(Boolean).join(' · ');
      if (body) specs.push({ title:'עדכונים מ־Osh', tag:'osh-smart', options:{ ...base, body, data:{ url:SCOPE_URL()+'#smart' } } });
      if (specs.length) return specs;
    }
    if (payload && payload.kind === 'result') {
      const labels = {
        confirmed: 'אושר בסכום המתוכנן', skipped: 'דולג בחודש הזה', already: 'כבר טופל',
        missing: 'הפריט לא נמצא', test: 'התראות Osh פעילות', failed: 'הפעולה נכשלה. יש לפתוח את Osh'
      };
      const title = labels[payload.status] || labels.failed;
      return [{
        title, tag: payload.planId ? 'osh-item-' + payload.planId : 'osh-test',
        options: { ...base, body: payload.name ? itemTitle(payload) : '', silent: true, data: { url: SCOPE_URL() } }
      }];
    }
    if (!payload || payload.kind !== 'digest' || !Array.isArray(payload.items) || !payload.items.length) {
      return [{ title: 'Osh', tag: 'osh-fallback', options: { ...base, body: 'יש פריטים לטיפול', data: { url: SCOPE_URL() } } }];
    }
    const actions = [
      { action: 'confirm', title: 'אישור' },
      { action: 'edit', title: 'שינוי' }
    ].slice(0, root.Notification?.maxActions ?? 2);
    return payload.items.map(item => ({
      title: itemTitle(item), tag: 'osh-item-' + item.id,
      options: {
        ...base, body: `${types[item.type] || 'תנועה'} · ${timing(item, payload.date)}`, requireInteraction: true,
        actions,
        data: { planId: item.id, url: SCOPE_URL() }
      }
    }));
  }

  function idb(mode, op) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction(STORE, mode), request = op(tx.objectStore(STORE));
        tx.oncomplete = () => { db.close(); resolve(request.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64 = text => { const bytes = new TextEncoder().encode(text); let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };

  async function tokenOf(saved) {
    if (!saved || !saved.deviceKey || !saved.tokenBox) throw Error('not configured');
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(saved.tokenBox.iv) }, saved.deviceKey, unb64(saved.tokenBox.body)));
  }
  const contents = (saved, path) => `https://api.github.com/repos/${root.OshCore.canonicalRepo(saved.repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  const headers = token => ({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' });

  // Fast path: read the encrypted vault with the account token, apply the tap with the app's own model code,
  // and write it back with a SHA check. Takes a second or two instead of waiting for a repository workflow.
  async function directApply(saved, action, planId, fetchFn, now) {
    const core = root.OshCore;
    if (!core) throw Error('core missing');
    now = now || new Date();
    const token = await tokenOf(saved), h = headers(token), base = `data/users/${saved.user}/`;
    for (let attempt = 0; attempt < 3; attempt++) {
      const read = await fetchFn(contents(saved, base + 'osh-vault.json'), { headers: h });
      if (!read.ok) throw Error('GitHub ' + read.status);
      const file = await read.json();
      if (!file.sha) throw Error('missing vault revision');
      if (!file.content) throw Error('vault too large');
      const box = JSON.parse(new TextDecoder().decode(core.unb64(file.content.replace(/\s/g, ''))));
      let encoded = box.repositoryKey;
      if (!encoded) {
        const keyFile = await fetchFn(contents(saved, base + 'osh-key.json'), { headers: h });
        if (keyFile.ok) { const record = JSON.parse(new TextDecoder().decode(core.unb64((await keyFile.json()).content.replace(/\s/g, '')))); if (record.id === box.id) encoded = record.key; }
      }
      if (!encoded) throw Error('no key');
      const session = await core.openRepositoryVault(box, encoded);
      const result = core.applyIntent(session.data, { action, planId }, core.localParts(now).date);
      if (result.status !== 'confirmed' && result.status !== 'skipped') return result;
      const next = { ...box, payload: await core.seal(session.key, session.data), exportedAt: now.toISOString() };
      const write = await fetchFn(contents(saved, base + 'osh-vault.json'), {
        method: 'PUT', headers: h,
        body: JSON.stringify({ message: 'Osh notification action', content: core.b64(new TextEncoder().encode(JSON.stringify(next))), sha: file.sha })
      });
      if (write.ok) return result;
      if (write.status !== 409 && write.status !== 422) throw Error('GitHub ' + write.status);
    }
    throw Error('conflict');
  }

  // Slow path: write a small intent file; the repository workflow applies it to the vault.
  async function putIntent(saved, action, planId, fetchFn) {
    const token = await tokenOf(saved);
    const name = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.json`;
    const path = `data/users/${saved.user}/intents/${name}`;
    const response = await fetchFn(contents(saved, path), {
      method: 'PUT',
      headers: headers(token),
      body: JSON.stringify({ message: 'Osh notification action', content: b64(JSON.stringify({ action, planId, requestedAt: new Date().toISOString() })) })
    });
    if (!response.ok) throw Error('GitHub ' + response.status);
  }
  const realFetch = (url, init) => fetch(url, init);
  async function sendIntent(action, planId) {
    return putIntent(await idb('readonly', store => store.get(KEY)), action, planId, realFetch);
  }
  async function actWith(saved, action, planId, fetchFn) {
    try { return { result: await directApply(saved, action, planId, fetchFn) }; }
    catch (error) { await putIntent(saved, action, planId, fetchFn); return { queued: true }; }
  }
  const act = async (action, planId) => actWith(await idb('readonly', store => store.get(KEY)), action, planId, realFetch);

  async function onPush(event) {
    let payload = null;
    try { payload = event.data ? event.data.json() : null; } catch (e) { payload = null; }
    for (const spec of render(payload)) await root.registration.showNotification(spec.title, { ...spec.options, tag: spec.tag });
  }

  async function onClick(event) {
    const notification = event.notification, data = notification.data || {}, tag = notification.tag;
    notification.close();
    if ((event.action === 'confirm' || event.action === 'skip') && data.planId) {
      const body = notification.title || notification.body;
      const done = event.action === 'confirm' ? 'שולח אישור…' : 'שולח דילוג…';
      await root.registration.showNotification(done, { ...base, tag, silent: true, body, data });
      try {
        const outcome = await act(event.action, data.planId);
        if (outcome.result) {
          for (const spec of render({ kind: 'result', ...outcome.result, planId: data.planId })) await root.registration.showNotification(spec.title, { ...spec.options, tag: spec.tag });
        }
      } catch (e) {
        await root.registration.showNotification('לא נשלח. יש לפתוח את Osh', { ...base, tag, body, data: { url: data.url } });
      }
      return;
    }
    const review = data.planId && (event.action === 'edit' || !event.action);
    const url = review ? SCOPE_URL() + '#review=' + encodeURIComponent(data.planId) : data.url || SCOPE_URL();
    const windows = await root.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) if (client.url.startsWith(SCOPE_URL()) && !client.url.startsWith(SCOPE_URL() + 'cards.html') && 'focus' in client) {
      if (review) client.postMessage({type:'osh-review', planId:data.planId});
      else if (tag === 'osh-smart') client.postMessage({type:'osh-smart'});
      return client.focus();
    }
    return root.clients.openWindow(url);
  }

  root.OshPush = { render, onClick, sendIntent, putIntent, directApply, actWith, act };
  if (typeof root.addEventListener === 'function' && root.registration) {
    root.addEventListener('push', event => event.waitUntil(onPush(event)));
    root.addEventListener('notificationclick', event => event.waitUntil(onClick(event)));
  }
})(typeof self !== 'undefined' ? self : globalThis);
