import assert from 'node:assert/strict';
import test from 'node:test';
import { createShift, emptyCup, makeOrder, orderName, patienceLeft } from '../src/engine.js';

test('displays orders in kopitiam shorthand, including the implied defaults', () => {
  const named = (base, milk, sugar, iced = false) => orderName({ base, milk, sugar, iced });
  assert.equal(named('kopi', 'none', 1), 'Kopi O Siew Dai');
  assert.equal(named('teh', 'evaporated', 2, true), 'Teh C Peng');
  assert.equal(named('kopi', 'condensed', 2), 'Kopi');
  assert.equal(named('teh', 'none', 0, true), 'Teh O Kosong Peng');
  assert.equal(named('kopi', 'evaporated', 3), 'Kopi C Ga Dai');
});

test('generates the full menu with no condensed-milk kosong orders', () => {
  const names = new Set();
  for (const base of [0.25, 0.75]) {
    for (const milk of [0.16, 0.5, 0.84]) {
      for (const sugar of [0, 0.3, 0.6, 0.99]) {
        for (const ice of [0.25, 0.75]) {
          const values = [base, milk, sugar, ice];
          const order = makeOrder(() => values.shift());
          assert.ok(order.milk !== 'condensed' || order.sugar > 0);
          names.add(orderName(order));
        }
      }
    }
  }
  assert.equal(names.size, 44);
});

test('each new cup is separate and starts hot with zero sugar', () => {
  const cup = emptyCup();
  cup.sugar++;
  assert.deepEqual(emptyCup(), { base: null, milk: 'condensed', sugar: 0, iced: false });
});

test('patience is a clamped fraction of the customer’s original window', () => {
  const customer = { arrivedAt: 1000, expiresAt: 5000 };
  assert.equal(patienceLeft(customer, 0), 1);
  assert.equal(patienceLeft(customer, 2000), 0.75);
  assert.equal(patienceLeft(customer, 8000), 0);
});

test('starts with an order, speeds up arrivals and caps the queue at three', () => {
  const shift = createShift({ now: 0 });
  assert.equal(shift.queue.length, 1);
  const firstGap = shift.nextArrivalAt;
  shift.tick(firstGap);
  assert.equal(shift.queue.length, 2);
  assert.ok(shift.nextArrivalAt - firstGap < firstGap);
  shift.tick(24_000);
  assert.equal(shift.queue.length, 3);
  assert.equal(shift.strikes, 0);
});

test('a delayed update resolves each missed deadline and stops at three strikes', () => {
  const shift = createShift({ now: 1000 });
  const events = shift.tick(101_000);
  assert.deepEqual(events.map((event) => event.type), ['timeout', 'timeout', 'timeout', 'over']);
  assert.equal(shift.strikes, 3);
  assert.equal(events.at(-1).reason, 'strikes');
  assert.ok(shift.over);
  assert.deepEqual(shift.tick(110_000), []);
});
