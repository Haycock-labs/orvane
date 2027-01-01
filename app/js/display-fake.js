/* ==========================================================================
   Hivora — Kitchen Display: made-up sample data (Stage 2 only).
   Stage 3 replaces this with the household's real chores, shopping and reminders.
   0.60.0: sample Little Helpers star charts (the demo PIN is 1234).
   ========================================================================== */
export function fakeData(now = new Date()) {
  const evening = now.getHours() >= 16;
  return {
    place: 'Our kitchen',
    weather: evening ? { temp: 4, text: 'Clear tonight', icon: 'moon' } : { temp: 6, text: 'Cloudy', icon: 'cloud' },
    bin: { day: 'tomorrow', label: 'Recycling (blue bin)' },
    meals: { breakfast: { title: 'Porridge & berries', note: '' }, lunch: { title: 'Ham sandwiches', note: 'Packed for school' }, dinner: { title: 'Spag bol', note: 'Sam’s at Nana’s' } },
    tomorrow: { title: 'Fish pie', note: 'Defrost the fish tonight' },
    helpers: { pin: true, starPin: false, kids: [
      { id: 'k1', name: 'Sam', emoji: '🚀', colour: 'blue', goal: 10, prize: 'Toy car', jobs: ['Make my bed', 'Brush teeth', 'Put toys away'], stars: 6, today: 1, jobsDone: ['Make my bed'] },
      { id: 'k2', name: 'Ella', emoji: '🦄', colour: 'pink', goal: 7, prize: 'Chocolate bar', jobs: ['Brush teeth'], stars: 7, today: 2, jobsDone: [] },
    ] },
    chores: [
      { id: 'c1', title: 'Empty the dishwasher', who: 'Sam', done: true },
      { id: 'c2', title: 'Feed the cat', who: 'Sam', done: evening },
      { id: 'c3', title: 'Hoover downstairs', who: 'Luke', done: false },
      { id: 'c4', title: 'Put a wash on', who: 'Sonya', done: false },
    ],
    upcoming: evening
      ? [{ time: '18:30', label: 'Swimming · Sam' }, { time: '19:00', label: 'Put the bins out' }, { day: 'Wed', time: '09:00', label: 'Parents’ evening' }]
      : [{ time: '09:15', label: 'School drop-off' }, { time: '14:00', label: 'Dentist · Sam' }, { time: '15:15', label: 'School pick-up' }],
    message: 'Good luck at school today Sam ❤️',   // 0.106.0
    // 0.104.0 pages: sample calendar, chores later this week and kitchen stock
    events: (() => { const d = (n) => { const t = new Date(now); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
      return [{ id: 'e1', kind: 'event', title: 'Dentist · Sam', date: d(0), time: '14:00', repeat: '' }, { id: 'e2', kind: 'event', title: 'Parents’ evening', date: d(2), time: '18:00', repeat: '' },
        { id: 'e3', kind: 'event', title: 'Swimming', date: d(1), time: '18:30', repeat: 'weekly' }, { id: 'e4', kind: 'reminder', title: 'Renew car tax', date: d(9), time: '', repeat: '' }]; })(),
    // 0.107.1 sample week: chores with days (the Chores page) and a meal plan (the Meals page)
    weekChores: (() => { const d = (n) => { const t = new Date(now); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
      return [{ id: 'w1', kind: 'chore', title: 'Walk the dog', due: d(1), every: 'daily' }, { id: 'w2', kind: 'chore', title: 'Change the beds', due: d(2), every: 'weekly' },
        { id: 'w3', kind: 'chore', title: 'Clean the bathroom', due: d(3), every: 'weekly' }, { id: 'w4', kind: 'chore', title: 'Green bin out', due: d(4), every: 'fortnightly' }, { id: 'w5', kind: 'chore', title: 'Iron school uniform', due: d(3), every: '' }]; })(),
    mealPlan: (() => { const d = (n) => { const t = new Date(now); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
      const m = (n, slot, title, note = '') => ({ kind: 'plan', date: d(n), slot, title, note });
      return [m(0, 'breakfast', 'Porridge & berries'), m(0, 'lunch', 'Ham sandwiches', 'Packed for school'), m(0, 'dinner', 'Spag bol'), m(1, 'breakfast', 'Pancakes'), m(1, 'dinner', 'Roast chicken'),
        m(2, 'dinner', 'Fish pie'), m(3, 'lunch', 'Soup & rolls'), m(3, 'dinner', 'Chilli'), m(4, 'dinner', 'Pizza night', 'Homemade'), m(5, 'dinner', 'Sausage & mash'), m(6, 'breakfast', 'Fry-up')]; })(),
    ahead: [{ id: 'a1', title: 'Change the beds', day: 'Sat' }, { id: 'a2', title: 'Clean the bathroom', day: 'Sun' }],
    stock: [
      { id: 'k1', kind: 'stock', title: 'Milk', count: 1, cat: 'dairy' }, { id: 'k2', kind: 'stock', title: 'Baked beans', count: 4, cat: 'pantry' },
      { id: 'k3', kind: 'stock', title: 'Pasta', count: 2, cat: 'pantry' }, { id: 'k4', kind: 'stock', title: 'Bread', count: 2, cat: 'bakery' },
      { id: 'k5', kind: 'stock', title: 'Orange juice', count: 0, cat: 'drinks' }, { id: 'k6', kind: 'stock', title: 'Eggs', count: 6, cat: 'dairy' },
    ],
    shopping: [
      { id: 's1', name: 'Milk', got: false }, { id: 's2', name: 'Bread', got: false }, { id: 's3', name: 'Bananas', got: true },
      { id: 's4', name: 'Chicken thighs', got: false }, { id: 's5', name: 'Tortilla wraps', got: false }, { id: 's6', name: 'Washing-up liquid', got: false },
    ],
  };
}
