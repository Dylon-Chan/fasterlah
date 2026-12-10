const BASES = ['kopi', 'teh'];
const MILKS = ['condensed', 'evaporated', 'none'];
const MILK_NAMES = { condensed: '', evaporated: 'C', none: 'O' };
const SUGAR_NAMES = ['Kosong', 'Siew Dai', '', 'Ga Dai'];

export function emptyCup() {
  return { base: null, milk: 'condensed', sugar: 0, iced: false };
}

export function makeOrder(random = Math.random) {
  const sample = (values) => values[Math.floor(random() * values.length)];
  const base = sample(BASES);
  const milk = sample(MILKS);
  const sugar = sample(milk === 'condensed' ? [1, 2, 3] : [0, 1, 2, 3]);
  return { base, milk, sugar, iced: random() < 0.5 };
}

export function orderName(order) {
  return [
    order.base === 'kopi' ? 'Kopi' : 'Teh',
    MILK_NAMES[order.milk],
    SUGAR_NAMES[order.sugar],
    order.iced ? 'Peng' : '',
  ].filter(Boolean).join(' ');
}

function matchesOrder(cup, order) {
  return cup.base === order.base && cup.milk === order.milk
    && cup.sugar === order.sugar && cup.iced === order.iced;
}

export function patienceLeft(customer, now = Date.now()) {
  const fraction = (customer.expiresAt - now) / (customer.expiresAt - customer.arrivedAt);
  return Math.max(0, Math.min(1, fraction));
}
