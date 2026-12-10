import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackend } from '../src/backend.js';

function store() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key: (i) => [...data.keys()][i],
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

function database() {
  const profiles = new Map(), runs = new Map(), calls = [];
  const db = {
    profiles, runs, calls, session: null, newUsers: 0, failNextAfterWrite: false,
    auth: {
      getSession: async () => ({ data: { session: db.session } }),
      signInAnonymously: async ({ options }) => {
        const user = { id: 'guest-' + ++db.newUsers, user_metadata: options.data };
        db.session = { user };
        return { data: { user } };
      },
    },
    from(table) {
      const q = {
        select(fields) { calls.push([table, 'select', fields]); return q; },
        eq(_field, id) { q.id = id; return q; },
        async maybeSingle() { return { data: profiles.get(q.id) ?? null }; },
        order(...args) { calls.push([table, 'order', ...args]); return q; },
        async limit(count) { calls.push([table, 'limit', count]); return { data: [] }; },
        async upsert(row, options) {
          if (table === 'profiles') profiles.set(row.id, row);
          else {
            assert.equal(options.onConflict, 'run_key');
            assert.equal(options.ignoreDuplicates, true);
            if (!runs.has(row.run_key)) runs.set(row.run_key, row);
            if (db.failNextAfterWrite) {
              db.failNextAfterWrite = false;
              return { error: new Error('connection lost after commit') };
            }
          }
          return { data: null };
        },
      };
      return q;
    },
  };
  return db;
}

const shift = { score: 410, drinksServed: 2, perfectCount: 2, bestCombo: 2, startedAt: 180_500 };

test('a queued first shift and edited nickname survive an offline reload', async () => {
  const storage = store(), db = database();
  const offline = createBackend({ storage, getClient: async () => null });
  assert.match(offline.profile().nickname, /^(Uncle|Auntie) .+ #\d\d$/);
  const ticket = offline.startRun();
  await offline.setNickname(' Uncle Teo ');
  assert.equal(await offline.saveRun(ticket, shift), false);
  const online = createBackend({ storage, getClient: async () => db });
  assert.equal(await online.init(), true);
  assert.deepEqual(online.profile(), { id: 'guest-1', nickname: 'Uncle Teo' });
  assert.equal(db.profiles.get('guest-1').nickname, 'Uncle Teo');
  assert.deepEqual(db.runs.get(ticket.key), {
    run_key: ticket.key, user_id: 'guest-1', nickname: 'Uncle Teo', score: 410,
    drinks_served: 2, perfect_count: 2, best_combo: 2, shift_id: 3,
  });
  assert.equal(online.hasPending(), false);
});

test('an interrupted acknowledgement replays the same run without duplicating it', async () => {
  const storage = store(), db = database();
  const game = createBackend({ storage, getClient: async () => db });
  await game.init();
  const ticket = game.startRun();
  db.failNextAfterWrite = true;
  assert.equal(await game.saveRun(ticket, shift), false);
  assert.equal(db.runs.size, 1);
  const next = createBackend({ storage, getClient: async () => db });
  assert.equal(await next.init(), true);
  assert.equal(next.hasPending(), false);
  assert.equal(db.runs.size, 1);
  assert.equal(db.newUsers, 1);
});

test('an unrelated restored session cannot claim a pre-auth shift or offline rename', async () => {
  const storage = store(), db = database();
  const offline = createBackend({ storage, getClient: async () => null });
  await offline.setNickname('Guest waiting');
  await offline.saveRun(offline.startRun(), shift);
  db.session = { user: { id: 'someone-else', user_metadata: {} } };
  db.profiles.set('someone-else', { nickname: 'Existing player' });
  const restored = createBackend({ storage, getClient: async () => db });
  await restored.init();
  assert.equal(db.runs.size, 0);
  assert.equal(restored.profile().nickname, 'Existing player');
  const fresh = restored.startRun();
  assert.equal(await restored.saveRun(fresh, shift), true);
  assert.equal(db.runs.size, 1);
});

test('an expired identity cannot move its queued scores to a fresh anonymous account', async () => {
  const storage = store(), db = database();
  let online = true;
  const game = createBackend({ storage, getClient: async () => online ? db : null });
  const first = game.startRun();
  await game.init();
  const second = game.startRun();
  online = false;
  await game.saveRun(first, shift);
  await game.saveRun(second, shift);
  db.session = null;
  online = true;
  await game.init();
  assert.equal(game.profile().id, 'guest-2');
  assert.equal(db.runs.size, 0);
});

test('concurrent init and save complete one signup and retain the score', async () => {
  const db = database();
  const game = createBackend({ storage: store(), getClient: async () => db });
  const task = game.init();
  const ticket = game.startRun();
  const [, saved] = await Promise.all([task, game.saveRun(ticket, shift)]);
  assert.equal(saved, true);
  assert.equal(db.runs.size, 1);
  assert.equal(db.newUsers, 1);
});

test('leaderboards request twenty rows in score order with deterministic ties', async () => {
  const db = database(), game = createBackend({ storage: store(), getClient: async () => db });
  await game.leaderboard('week');
  await game.leaderboard('all');
  for (const table of ['weekly_leaderboard', 'all_time_leaderboard']) {
    assert.deepEqual(db.calls.filter(([name]) => name === table), [
      [table, 'select', 'user_id,nickname,score'],
      [table, 'order', 'score', { ascending: false }], [table, 'order', 'created_at'], [table, 'order', 'user_id'], [table, 'limit', 20],
    ]);
  }
});

test('imports a previous player and pending run under the original anonymous account', async () => {
  const storage = store(), db = database();
  const id = 'existing-player';
  const row = { run_key:'legacy-ticket', score:100, nickname:'Uncle Heng #22' };
  storage.setItem('fasterlah-profile', JSON.stringify({id,nickname:row.nickname}));
  storage.setItem('fasterlah-pending-runs', JSON.stringify([row]));
  db.session = {user:{id,user_metadata:{}}};
  const backend = createBackend({storage,getClient:async()=>db});
  assert.deepEqual(backend.profile(), {id,nickname:row.nickname});
  await backend.init();
  assert.equal(db.newUsers,0);
  assert.deepEqual(db.runs.get(row.run_key), {...row,user_id:id});
});
