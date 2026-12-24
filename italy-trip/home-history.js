// A dated comparison of the former Venice itinerary, not a current quote.
(async () => {
  const note = document.getElementById('budget-note');
  try {
    const responses = await Promise.all(['data/flights.json', 'data/hotels.json'].map(url => fetch(url, { cache: 'no-cache' })));
    if (responses.some(response => !response.ok)) throw new Error('Unable to load research');
    const [flights, hotels] = await Promise.all(responses.map(response => response.json()));
    const cost = calculateTripCost(flights, hotels);
    if (!cost) throw new Error('Incomplete research');
    const money = amount => `${new Intl.NumberFormat('he-IL').format(amount)} ₪`;
    for (const [id, value] of [['budget-hotels', cost.current.hotelTotal], ['budget-flight', cost.current.flightTotal], ['budget-total', cost.current.total]]) {
      document.getElementById(id).textContent = money(value);
    }
    const date = value => value.split('-').reverse().join('.');
    note.textContent = `נתוני עבר: מלונות נבדקו ב־${date(cost.current.hotelCheckedAt)}, וטיסות ב־${date(cost.current.flightCheckedAt)}. המחירים והזמינות לא אומתו כעת ואין להסתמך עליהם להזמנה. החישוב אינו כולל תחבורה, אוכל ואטרקציות; החדר הזול בקומו כולל שתי מיטות יחיד.`;
  } catch (error) {
    console.error(error);
    note.textContent = 'לא ניתן לטעון את נתוני ההשוואה ההיסטורית.';
  }
})();
