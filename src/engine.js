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

const SHIFT_MS = 90_000;
const MAX_QUEUE = 3;

class Shift {
  constructor({ now, random }) {
    this.random = random;
    this.startedAt = now;
    this.endsAt = now + SHIFT_MS;
    this.over = false;
    this.queue = [];
    this.cup = emptyCup();
    this.score = 0;
    this.drinksServed = 0;
    this.perfectCount = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.strikes = 0;
    this.customerNumber = 0;
    this.addCustomer(now);
    this.scheduleArrival(now);
  }

  addCustomer(now) {
    const progress = (now - this.startedAt) / SHIFT_MS;
    const patienceMs = Math.round(25_000 - 9_000 * progress);
    this.queue.push({
      id: ++this.customerNumber,
      order: makeOrder(this.random),
      arrivedAt: now,
      expiresAt: now + patienceMs,
    });
  }

  scheduleArrival(now) {
    const progress = (now - this.startedAt) / SHIFT_MS;
    this.nextArrivalAt = now + Math.round(8_000 - 4_000 * progress);
  }

  finish(reason) {
    this.over = true;
    return { type: 'over', reason, line: reason === 'time' ? 'Time up, uncle!' : 'Close stall liao!' };
  }

  tick(now = Date.now()) {
    const events = [];
    // Resolve events in clock order, including when a background tab wakes up.
    while (!this.over) {
      const firstExpiry = this.queue[0]?.expiresAt ?? Infinity;
      const at = Math.min(this.endsAt, firstExpiry, this.nextArrivalAt);
      if (at > now) break;
      if (at === this.endsAt) {
        events.push(this.finish('time'));
      } else if (at === firstExpiry) {
        const customer = this.queue.shift();
        this.strikes++;
        this.combo = 0;
        this.cup = emptyCup();
        events.push({ type: 'timeout', order: customer.order, line: 'Aiyo, wait too long already!' });
        if (this.strikes === 3) events.push(this.finish('strikes'));
        else if (!this.queue.length) this.addCustomer(at);
      } else {
        if (this.queue.length < MAX_QUEUE) this.addCustomer(at);
        this.scheduleArrival(at);
      }
    }
    return events;
  }
}

export function createShift({ now = Date.now(), random = Math.random } = {}) {
  return new Shift({ now, random });
}
