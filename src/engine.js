const BASES = ['kopi', 'teh'];
const MILKS = ['condensed', 'evaporated', 'none'];
const MILK_NAMES = { condensed: '', evaporated: 'C', none: 'O' };
const SUGAR_NAMES = ['Kosong', 'Siew Dai', '', 'Ga Dai'];

export function emptyCup() {
  return { base: null, milk: 'condensed', milkPoured: false, sugar: 0, iced: false };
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

function correction(cup, order) {
  if (cup.base !== order.base) return 'Aiyo, I ordered ' + (order.base === 'kopi' ? 'kopi' : 'teh') + ' leh!';
  if (cup.milk !== order.milk) {
    const milk = { none: 'no milk', condensed: 'condensed milk', evaporated: 'evaporated milk' };
    return 'Aiyo, I want ' + milk[order.milk] + ' leh!';
  }
  if (cup.sugar !== order.sugar) return 'Aiyo, I say ' + (SUGAR_NAMES[order.sugar].toLowerCase() || 'normal sugar') + ' leh!';
  return order.iced ? 'Aiyo, where my ice?' : 'Aiyo, I want hot one!';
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

  pour(base) {
    if (!this.over && BASES.includes(base)) this.cup.base = base;
  }

  setMilk(milk) {
    if (this.over || !MILKS.includes(milk)) return;
    this.cup.milk = milk;
    this.cup.milkPoured = milk !== 'none';
  }

  addSugar() {
    if (!this.over) this.cup.sugar++;
  }

  ice() {
    if (!this.over) this.cup.iced = true;
  }

  bin() {
    if (!this.over) this.cup = emptyCup();
  }

  serve(now = Date.now()) {
    const intended = this.queue[0];
    const events = this.tick(now);
    if (this.over || intended !== this.queue[0]) return events;

    const customer = this.queue.shift();
    const { order } = customer;
    if (matchesOrder(this.cup, order)) {
      this.combo++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.drinksServed++;
      this.perfectCount++;
      const speedBonus = Math.round(patienceLeft(customer, now) * 100);
      const multiplier = Math.min(this.combo, 5);
      const points = (100 + speedBonus) * multiplier;
      this.score += points;
      events.push({
        type: 'correct', order, elapsedMs: Math.max(0, now - customer.arrivedAt), points,
        combo: this.combo, multiplier, score: this.score,
        line: this.combo % 2 ? 'Shiok!' : 'Wah, steady lah!',
      });
    } else {
      this.strikes++;
      this.combo = 0;
      events.push({ type: 'wrong', order, line: correction(this.cup, order) });
      if (this.strikes === 3) events.push(this.finish('strikes'));
    }
    this.cup = emptyCup();
    if (!this.over && !this.queue.length) this.addCustomer(now);
    return events;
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
