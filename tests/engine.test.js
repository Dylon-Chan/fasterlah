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

test('each new cup is separate and starts hot with no milk or sugar', () => {
  const cup = emptyCup();
  cup.sugar++;
  assert.deepEqual(emptyCup(), { base: null, milk: 'none', sugar: 0, iced: false });
});

test('the first tin stays in the cup even if another tin or no milk is selected', () => {
  for (const first of ['condensed', 'evaporated']) {
    const shift = createShift({ now: 0 });
    shift.setMilk('none');
    shift.setMilk(first);
    shift.pour('teh');
    shift.ice();
    for (const attempted of ['condensed', 'evaporated', 'none']) {
      shift.setMilk(attempted);
      assert.deepEqual(shift.cup, { base: 'teh', milk: first, sugar: 0, iced: true });
    }
  }
});

test('only the first valid base sticks, independently of when milk is poured', () => {
  for (const first of ['kopi', 'teh']) {
    for (const milkFirst of [true, false]) {
      const shift = createShift({ now: 0 });
      shift.pour('water');
      assert.equal(shift.cup.base, null);
      if (milkFirst) shift.setMilk('evaporated');
      shift.pour(first);
      if (!milkFirst) shift.setMilk('evaporated');
      shift.pour(first === 'kopi' ? 'teh' : 'kopi');
      shift.setMilk('condensed');
      assert.equal(shift.cup.base, first);
      assert.equal(shift.cup.milk, 'evaporated');
    }
  }
});

test('binning a wrong base preserves the ticket and score and allows a new base', () => {
  const shift = createShift({ now: 0 });
  buildOrder(shift);
  shift.serve(0);
  const customer = shift.queue[0];
  shift.pour(customer.order.base === 'kopi' ? 'teh' : 'kopi');
  shift.pour(customer.order.base);
  assert.notEqual(shift.cup.base, customer.order.base);
  shift.bin();
  assert.equal(shift.cup.base, null);
  assert.equal(shift.queue[0], customer);
  assert.equal(shift.score, 200);
  assert.equal(shift.combo, 1);
  assert.equal(shift.strikes, 0);
  buildOrder(shift);
  assert.equal(shift.serve(0)[0].points, 400);
  assert.equal(shift.cup.base, null);
  shift.pour('teh');
  assert.equal(shift.cup.base, 'teh');
  assert.equal(shift.tick(shift.queue[0].expiresAt)[0].type, 'timeout');
  assert.equal(shift.cup.base, null);
  shift.pour('kopi');
  assert.equal(shift.cup.base, 'kopi');
});

test('binning wrong milk keeps the same ticket and streak and allows the correct tin', () => {
  const shift = createShift({ now: 0 });
  buildOrder(shift);
  shift.serve(0);
  const customer = shift.queue[0];
  customer.order = { base: 'teh', milk: 'evaporated', sugar: 0, iced: false };
  shift.pour('teh');
  shift.setMilk('condensed');
  shift.setMilk('evaporated');
  assert.equal(shift.cup.milk, 'condensed');
  shift.bin();
  assert.deepEqual(shift.cup, emptyCup());
  assert.equal(shift.queue[0], customer);
  assert.equal(shift.strikes, 0);
  assert.equal(shift.score, 200);
  assert.equal(shift.combo, 1);
  buildOrder(shift);
  assert.equal(shift.serve(0)[0].points, 400);
});

test('serving and patience expiry each allow a fresh milk choice', () => {
  const shift = createShift({ now: 0 });
  shift.setMilk('condensed');
  assert.equal(shift.serve(0)[0].type, 'wrong');
  assert.equal(shift.cup.milk, 'none');
  shift.setMilk('evaporated');
  assert.equal(shift.cup.milk, 'evaporated');
  assert.equal(shift.tick(shift.queue[0].expiresAt)[0].type, 'timeout');
  assert.equal(shift.cup.milk, 'none');
  shift.setMilk('condensed');
  assert.equal(shift.cup.milk, 'condensed');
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

function buildOrder(shift) {
  const { base, milk, sugar, iced } = shift.queue[0].order;
  shift.pour(base);
  if (milk !== 'none') shift.setMilk(milk);
  for (let n = 0; n < sugar; n++) shift.addSugar();
  if (iced) shift.ice();
}

test('all 44 menu recipes score when made with exactly the ingredients on the ticket', () => {
  let count = 0;
  for (const base of ['kopi', 'teh']) {
    for (const milk of ['none', 'condensed', 'evaporated']) {
      for (const sugar of milk === 'condensed' ? [1, 2, 3] : [0, 1, 2, 3]) {
        for (const iced of [false, true]) {
          const shift = createShift({ now: 0 });
          const ticket = { base, milk, sugar, iced };
          shift.queue[0].order = ticket;
          buildOrder(shift);
          const [result] = shift.serve(2500);
          assert.equal(result.type, 'correct', orderName(ticket));
          assert.equal(result.points, 190);
          assert.equal(shift.strikes, 0);
          count++;
        }
      }
    }
  }
  assert.equal(count, 44);
});

test('milk corrections distinguish an omitted pour from a pour of the wrong milk', () => {
  for (const [ordered, poured, expected] of [
    ['condensed', 'none', 'condensed milk'],
    ['evaporated', 'none', 'evaporated milk'],
    ['none', 'condensed', 'no milk'],
    ['none', 'evaporated', 'no milk'],
    ['evaporated', 'condensed', 'evaporated milk'],
    ['condensed', 'evaporated', 'condensed milk'],
  ]) {
    const shift = createShift({ now: 0 });
    shift.queue[0].order = { base: 'kopi', milk: ordered, sugar: 2, iced: false };
    shift.pour('kopi');
    shift.addSugar();
    shift.addSugar();
    if (poured !== 'none') shift.setMilk(poured);
    const [event] = shift.serve(1000);
    assert.equal(event.type, 'wrong');
    assert.equal(event.line, 'Aiyo, I want ' + expected + ' leh!');
    assert.equal(shift.score, 0);
    assert.equal(shift.strikes, 1);
  }
});

test('scores speed and consecutive perfect drinks, resetting the streak on mistakes', () => {
  const shift = createShift({ now: 0, random: () => 0.8 });
  buildOrder(shift);
  const [first] = shift.serve(5000);
  assert.equal(first.points, 180);
  assert.equal(first.elapsedMs, 5000);
  assert.equal(shift.queue.length, 1);
  assert.deepEqual(shift.cup, emptyCup());
  buildOrder(shift);
  assert.equal(shift.serve(5000)[0].points, 400);
  assert.equal(shift.serve(5000)[0].type, 'wrong');
  assert.equal(shift.combo, 0);
  assert.equal(shift.bestCombo, 2);
  assert.equal(shift.strikes, 1);
  assert.equal(shift.score, 580);
  assert.equal(shift.drinksServed, 2);
  assert.equal(shift.perfectCount, 2);
});

test('the sixth drink keeps the fivefold multiplier, and a timeout resets only the current streak', () => {
  const shift = createShift({ now: 0 });
  for (const points of [200, 400, 600, 800, 1000, 1000]) {
    buildOrder(shift);
    const [event] = shift.serve(0);
    assert.equal(event.points, points);
  }
  assert.equal(shift.score, 4000);
  const deadline = shift.queue[0].expiresAt;
  assert.equal(shift.tick(deadline)[0].type, 'timeout');
  assert.equal(shift.strikes, 1);
  assert.equal(shift.score, 4000);
  assert.equal(shift.combo, 0);
  assert.equal(shift.bestCombo, 6);
  buildOrder(shift);
  const [next] = shift.serve(deadline);
  assert.equal(next.multiplier, 1);
  assert.equal(shift.bestCombo, 6);
});

test('serving just before patience runs out still earns the base 100 points', () => {
  const shift = createShift({ now: 0 });
  buildOrder(shift);
  assert.equal(shift.serve(shift.queue[0].expiresAt - 1)[0].points, 100);
  assert.equal(shift.strikes, 0);
});

test('bin clears the cup, preserving the waiting order, clock and score', () => {
  const shift = createShift({ now: 1000 });
  const customer = shift.queue[0];
  buildOrder(shift);
  shift.addSugar();
  shift.bin();
  assert.equal(shift.queue[0], customer);
  assert.deepEqual(shift.cup, emptyCup());
  assert.equal(shift.strikes, 0);
  assert.equal(shift.endsAt, 91_000);
});

test('a late swipe cannot serve a departed customer’s cup to the next customer', () => {
  const shift = createShift({ now: 0 });
  buildOrder(shift);
  const events = shift.serve(shift.queue[0].expiresAt);
  assert.deepEqual(events.map((e) => e.type), ['timeout']);
  assert.equal(shift.strikes, 1);
  assert.equal(shift.queue[0].id, 2);
  assert.deepEqual(shift.cup, emptyCup());
});

test('three wrong drinks close the stall and lock cup input', () => {
  const shift = createShift({ now: 0 });
  shift.serve(100);
  shift.serve(200);
  assert.deepEqual(shift.serve(300).map((e) => e.type), ['wrong', 'over']);
  shift.pour('kopi');
  shift.ice();
  shift.addSugar();
  assert.deepEqual(shift.cup, emptyCup());
  assert.deepEqual(shift.serve(400), []);
});

test('a busy shift ends at exactly 90 seconds without accepting a final late serve', () => {
  const shift = createShift({ now: 0 });
  for (let now = 1000; now < 90_000; now += 1000) {
    shift.tick(now);
    buildOrder(shift);
    shift.serve(now);
  }
  const score = shift.score;
  const [last] = shift.serve(90_000);
  assert.equal(last.reason, 'time');
  assert.ok(shift.over);
  assert.equal(shift.score, score);
});
