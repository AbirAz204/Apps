async function loadTripFlight() {
  const note = document.getElementById('price-note');
  try {
    const response = await fetch('../data/flights.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const comparisonBody = document.getElementById('comparison-body');
    if (comparisonBody && data.tripComparisons) {
      data.tripComparisons.options.forEach(option => {
        const row = document.createElement('tr');
        const total = option.amount == null ? null : option.amount * option.exchangeRate;
        const values = [option.airline, option.returnCity, option.outboundTime, option.returnTime || option.availability, total == null ? 'לא אומת' : `כ־${Math.round(total).toLocaleString('he-IL')} ₪`, total == null ? 'לא אומת' : `כ־${Math.round(total / 2).toLocaleString('he-IL')} ₪`];
        values.forEach((value, index) => { const cell = document.createElement('td'); if (index >= 2 && total != null) { const isolated = document.createElement('bdi'); isolated.dir = 'ltr'; isolated.textContent = value; cell.append(isolated); } else { cell.textContent = value; } row.append(cell); });
        comparisonBody.append(row);
      });
    }
    const preferred = data.recommendations.find(item => item.isBestChoice);
    if (!preferred) throw new Error('Preferred dates missing');
    const check = data.priceChecks.filter(item => item.departure === preferred.departure && item.return === preferred.return && item.checkedAt && item.status === 'verified').sort((a, b) => b.checkedAt.localeCompare(a.checkedAt))[0];
    if (!check) throw new Error('No verified fare');
    const date = value => { const [year, month, day] = value.split('-').map(Number); return `${day}/${month}`; };
    const setText = (id, value) => { const element = document.getElementById(id); if (element) element.textContent = value; };
    const money = amount => `₪${new Intl.NumberFormat('he-IL').format(amount)}`;
    setText('trip-dates', `${date(preferred.departure)}–${date(preferred.return)}/2027`);
    setText('passengers', `${check.passengers} מבוגרים`);
    setText('outbound-flight', `${check.outbound.flight} · ${check.outbound.time}`);
    setText('return-flight', `${check.returnFlight.flight} · ${check.returnFlight.time.replace('+1', '')}`);
    setText('price-person', money(check.pricePerAdultILS));
    setText('price-couple', money(check.priceForTwoILS));
    const checked = check.checkedAt.split('-').reverse().join('/');
    note.textContent = `המחיר נבדק ב־${checked} באל על: ${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(check.priceForTwoUSD)} לזוג. הסכום בשקלים הוא אומדן לפי שער ${check.usdToIlsRate} ₪ לדולר במועד הבדיקה. המחיר והזמינות עשויים להשתנות; יש לבדוק שוב לפני הזמנה.`;
  } catch (error) {
    console.error('Unable to load flight data', error);
    note.textContent = 'לא ניתן לטעון את בדיקת הטיסה. כדאי לרענן את העמוד.';
  }
}
loadTripFlight();
