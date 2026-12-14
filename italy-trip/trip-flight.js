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
        const cities = { 'ונציה': 'Venice', 'מילאנו': 'Milan' };
        const airline = option.airline === 'אל על' ? 'EL AL' : option.airline;
        const values = [airline, cities[option.returnCity] || option.returnCity, option.outboundTime, option.returnTime || 'No flight displayed; date error', total == null ? 'Not verified' : `Approx. ₪${Math.round(total).toLocaleString('en-US')}`, total == null ? 'Not verified' : `Approx. ₪${Math.round(total / 2).toLocaleString('en-US')}`];
        values.forEach(value => { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); });
        comparisonBody.append(row);
      });
    }
    const preferred = data.recommendations.find(item => item.isBestChoice);
    if (!preferred) throw new Error('Preferred dates missing');
    const check = data.priceChecks.filter(item => item.departure === preferred.departure && item.return === preferred.return && item.checkedAt && item.status === 'verified').sort((a, b) => b.checkedAt.localeCompare(a.checkedAt))[0];
    if (!check) throw new Error('No verified fare');
    const date = value => { const [year, month, day] = value.split('-').map(Number); return `${day}/${month}`; };
    const setText = (id, value) => { const element = document.getElementById(id); if (element) element.textContent = value; };
    const money = amount => `₪${new Intl.NumberFormat('en-US').format(amount)}`;
    setText('trip-dates', `${date(preferred.departure)}–${date(preferred.return)}/2027`);
    setText('passengers', `${check.passengers} adults`);
    setText('outbound-flight', `${check.outbound.flight} · ${check.outbound.time}`);
    setText('return-flight', `${check.returnFlight.flight} · ${check.returnFlight.time.replace('+1', '')}`);
    setText('price-person', money(check.pricePerAdultILS));
    setText('price-couple', money(check.priceForTwoILS));
    const checked = check.checkedAt.split('-').reverse().join('/');
    note.textContent = `Checked with EL AL on ${checked}: ${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(check.priceForTwoUSD)} for two. The shekel amount is an estimate using ₪${check.usdToIlsRate} per US dollar at the time. Prices and availability may change; check again before booking.`;
  } catch (error) {
    console.error('Unable to load flight data', error);
    note.textContent = 'Could not load the flight price check. Please refresh the page.';
  }
}
loadTripFlight();
