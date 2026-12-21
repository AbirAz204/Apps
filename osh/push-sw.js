/* Osh push handlers. Loaded by sw.js with importScripts. Classic script, no imports. */
(function (root) {
  const DB = 'osh-push', STORE = 'config', KEY = 'current';
  const TYPES = { income: 'הכנסה', expenses: 'הוצאה', savings: 'חיסכון' };
  const SCOPE_URL = () => (root.registration && root.registration.scope) || './';
  const amount = minor => new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS' }).format((Number(minor) || 0) / 100);
  const line = item => `${item.overdue ? 'באיחור · ' : ''}${TYPES[item.type] || ''} · ${item.name} · ${amount(item.amount)}`;
  const base = { lang: 'he', dir: 'rtl', icon: './icon-192.png', badge: './icon-192.png' };

  // Pure: turns a push payload into notification specs. Always returns at least one.
  function render(payload) {
    if (payload && payload.kind === 'result') {
      const labels = {
        confirmed: 'אושר בסכום המתוכנן', skipped: 'דולג בחודש הזה', already: 'כבר טופל',
        missing: 'הפריט לא נמצא', test: 'התראות Osh פעילות', failed: 'הפעולה נכשלה. יש לפתוח את Osh'
      };
      const title = labels[payload.status] || labels.failed;
      return [{
        title, tag: payload.planId ? 'osh-item-' + payload.planId : 'osh-test',
        options: { ...base, body: payload.name ? `${payload.name} · ${amount(payload.amount)}` : '', silent: true, data: { url: SCOPE_URL() } }
      }];
    }
    if (!payload || payload.kind !== 'digest' || !Array.isArray(payload.items) || !payload.items.length) {
      return [{ title: 'Osh', tag: 'osh-summary', options: { ...base, body: 'יש פריטים לטיפול', data: { url: SCOPE_URL() } } }];
    }
    const items = payload.items, today = items.filter(i => !i.overdue).length, late = items.length - today;
    const total = Math.max(payload.total || items.length, items.length);
    const parts = [];
    if (today) parts.push(`${today} להיום`);
    if (late) parts.push(`${late} באיחור`);
    const lines = items.slice(0, 6).map(line);
    if (total > lines.length) lines.push(`ועוד ${total - lines.length}`);
    const specs = items.slice(0, 3).map(item => ({
      title: item.overdue ? 'באיחור' : 'מתוכנן להיום', tag: 'osh-item-' + item.id,
      options: {
        ...base, body: `${item.name} · ${amount(item.amount)}`, requireInteraction: true,
        actions: [{ action: 'confirm', title: 'אשר' }, { action: 'skip', title: 'דלג' }],
        data: { planId: item.id, url: SCOPE_URL() }
      }
    }));
    specs.push({ title: 'Osh · ' + parts.join(' · '), tag: 'osh-summary', options: { ...base, body: lines.join('\n'), data: { url: SCOPE_URL() } } });
    return specs;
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

  // Writes a small intent file with the device-sealed GitHub token. The repository workflow applies it to the vault.
  async function putIntent(saved, action, planId, fetchFn) {
    if (!saved || !saved.deviceKey || !saved.tokenBox) throw Error('not configured');
    const token = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(saved.tokenBox.iv) }, saved.deviceKey, unb64(saved.tokenBox.body)));
    const name = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.json`;
    const path = `data/users/${saved.user}/intents/${name}`;
    const response = await fetchFn(`https://api.github.com/repos/${saved.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'PUT',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Osh notification action', content: b64(JSON.stringify({ action, planId, requestedAt: new Date().toISOString() })) })
    });
    if (!response.ok) throw Error('GitHub ' + response.status);
  }
  async function sendIntent(action, planId) {
    return putIntent(await idb('readonly', store => store.get(KEY)), action, planId, (url, init) => fetch(url, init));
  }

  async function onPush(event) {
    let payload = null;
    try { payload = event.data ? event.data.json() : null; } catch (e) { payload = null; }
    for (const spec of render(payload)) await root.registration.showNotification(spec.title, { ...spec.options, tag: spec.tag });
  }

  async function onClick(event) {
    const notification = event.notification, data = notification.data || {}, tag = notification.tag;
    notification.close();
    if ((event.action === 'confirm' || event.action === 'skip') && data.planId) {
      const done = event.action === 'confirm' ? 'שולח אישור…' : 'שולח דילוג…';
      await root.registration.showNotification(done, { ...base, tag, silent: true, body: notification.body, data });
      try { await sendIntent(event.action, data.planId); }
      catch (e) {
        await root.registration.showNotification('לא נשלח. יש לפתוח את Osh', { ...base, tag, body: notification.body, data: { url: data.url } });
      }
      return;
    }
    const url = data.url || SCOPE_URL();
    const windows = await root.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) if (client.url.startsWith(SCOPE_URL()) && 'focus' in client) return client.focus();
    return root.clients.openWindow(url);
  }

  root.OshPush = { render, sendIntent, putIntent };
  if (typeof root.addEventListener === 'function' && root.registration) {
    root.addEventListener('push', event => event.waitUntil(onPush(event)));
    root.addEventListener('notificationclick', event => event.waitUntil(onClick(event)));
  }
})(typeof self !== 'undefined' ? self : globalThis);
