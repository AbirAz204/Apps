(() => {
  const key = 'italy-trip-booked-flights-v1';
  const rate = 3.6166;
  const read = () => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const text = (tag, value, cls) => { const el = document.createElement(tag); if (cls) el.className = cls; el.textContent = value; return el; };
  const isolated = value => { const el = text('bdi', value); el.dir = 'ltr'; return el; };
  const eur = n => `€${Number(n).toLocaleString('en-GB', {maximumFractionDigits: 2})}`;
  const ils = n => `₪${Math.round(n * rate).toLocaleString('en-GB')}`;
  const date = value => { const [y,m,d] = value.split('-'); return `${d}.${m}.${y}`; };
  const prices = n => `${eur(n)} · כ־${ils(n)}`;
  const data = read();
  const home = document.getElementById('booked-overview');
  if (home && data) {
    const nights = Math.round((Date.parse(data.inDate) - Date.parse(data.outDate)) / 86400000);
    const set = (id, value) => { const node = document.getElementById(id); if (node) node.textContent = value; };
    const dates = document.getElementById('home-trip-dates');
    if (dates) dates.replaceChildren(isolated(`${date(data.outDate)}–${date(data.inDate)}`));
    set('home-trip-nights', `${nights} לילות`);
    set('home-out-route', data.outRoute);
    set('home-in-route', data.inRoute);
    set('home-out-info', `${date(data.outDate)}  |  ${data.outTime}`);
    set('home-in-info', `${date(data.inDate)}  |  ${data.inTime}`);
    set('home-flight-price', prices(Number(data.outPrice) + Number(data.inPrice)));
    home.hidden = true;
    const details = document.getElementById('home-flight-details');
    if (details) details.hidden = false;
  }
  const stayForm = document.getElementById('stay-form');
  if (stayForm) {
    const stayKey = 'italy-trip-stays-v1';
    let stays;
    try { stays = JSON.parse(localStorage.getItem(stayKey)); } catch { stays = null; }
    const message = document.getElementById('stay-message');
    const showStays = (values) => {
      if (!values || !data?.outDate || !data?.inDate) return;
      const total = Math.round((Date.parse(data.inDate) - Date.parse(data.outDate)) / 86400000);
      if (values.reduce((a, b) => a + b, 0) !== total) {
        message.textContent = 'חלוקת הלילות אינה תואמת לתאריכי הטיסות. אפשר לעדכן אותה כאן.';
        return;
      }
      let day = new Date(`${data.outDate}T00:00:00Z`);
      const shortDate = d => `${d.getUTCDate()}.${d.getUTCMonth() + 1}`;
      ['stay-milan', 'stay-como', 'stay-rome'].forEach((id, i) => {
        const start = shortDate(day);
        day = new Date(day.getTime() + values[i] * 86400000);
        const container = document.getElementById(id);
        container.replaceChildren(document.createTextNode(`${values[i]} לילות · `), isolated(`${start}–${shortDate(day)}`));
      });
      ['milan', 'como', 'rome'].forEach((name, i) => { stayForm.elements[name].value = values[i]; });
      message.textContent = '';
    };
    showStays(stays);
    stayForm.addEventListener('submit', event => {
      event.preventDefault();
      const values = ['milan', 'como', 'rome'].map(name => Number(stayForm.elements[name].value));
      if (!data?.outDate || !data?.inDate) { message.textContent = 'יש להוסיף תחילה את תאריכי הטיסות.'; return; }
      const total = Math.round((Date.parse(data.inDate) - Date.parse(data.outDate)) / 86400000);
      if (values.some(n => !Number.isInteger(n) || n < 0) || values.reduce((a, b) => a + b, 0) !== total) {
        message.textContent = `סך הלילות צריך להתאים למשך הטיול: ${total} לילות.`;
        return;
      }
      localStorage.setItem(stayKey, JSON.stringify(values));
      showStays(values);
      stayForm.closest('details').open = false;
    });
  }
  const panel = document.getElementById('booked-flights');
  if (!panel) return;
  const form = panel.querySelector('form');
  const summary = panel.querySelector('[data-booking-summary]');
  const editor = panel.querySelector('details');
  const old = document.getElementById('current-options');
  function show(value) {
    summary.replaceChildren();
    if (!value) { summary.append(text('p','עדיין לא נוספו טיסות שהוזמנו.')); editor.open = true; return; }
    if (old) old.hidden = true;
    const dates = document.getElementById('booked-dates');
    if (dates) dates.textContent = `${date(value.outDate)}–${date(value.inDate)}`;
    const table = document.createElement('table');
    const caption = text('caption', 'טיסות שהוזמנו ומחיר לזוג', 'sr-only');
    const head = document.createElement('thead');
    const hr = document.createElement('tr');
    ['כיוון','תאריך','מסלול','שעות','מחיר לזוג'].forEach(v => hr.append(text('th',v)));
    head.append(hr); table.append(caption,head);
    const body = document.createElement('tbody');
    [["הלוך",value.outDate,value.outRoute,value.outTime,value.outPrice],["חזור",value.inDate,value.inRoute,value.inTime,value.inPrice]].forEach(([label,day,route,time,price]) => {
      const tr = document.createElement('tr');
      [label,date(day),route,time,prices(price)].forEach((v,i) => { const td = document.createElement('td'); if (i === 1 || i === 3 || i === 4) td.append(isolated(v)); else td.textContent = v; tr.append(td); }); body.append(tr);
    });
    table.append(body); const wrap = text('div','','table-scroll'); wrap.tabIndex = 0; wrap.append(table); summary.append(wrap);
    const total = Number(value.outPrice) + Number(value.inPrice);
    const p = document.createElement('p'); p.append('סה״כ לזוג: ',isolated(prices(total)),' · לאדם: ',isolated(prices(total / 2))); summary.append(p);
    summary.append(text('p','הסכומים בשקלים הם אומדן לפי שער ECB מ־16.12.2026: €1 = ₪3.6166. החיוב בפועל תלוי בשער ובעמלות חברת האשראי.','comparison-note'));
    editor.open = false;
  }
  if (data) Object.entries(data).forEach(([name,value]) => { if (form.elements[name]) form.elements[name].value = value; });
  show(data);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const fd = new FormData(form);
    const result = Object.fromEntries(fd.entries());
    result.outPrice = Number(result.outPrice); result.inPrice = Number(result.inPrice);
    if (!result.outDate || !result.inDate || result.inDate <= result.outDate || !Number.isFinite(result.outPrice) || !Number.isFinite(result.inPrice)) return;
    localStorage.setItem(key,JSON.stringify(result)); show(result);
  });
})();
