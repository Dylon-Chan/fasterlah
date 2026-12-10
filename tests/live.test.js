import test from 'node:test';
import assert from 'node:assert/strict';
import { makeOrder } from '../src/engine.js';
import { seededRandom } from '../src/live.js';

test('the same minute yields identical orders regardless of player speed', () => {
  const stream = (started) => {
    const random = seededRandom(Math.floor(started / 60_000));
    return Array.from({ length: 40 }, () => makeOrder(random));
  };
  assert.deepEqual(stream(60_000), stream(119_999));
  assert.notDeepEqual(stream(119_999), stream(120_000));
});
