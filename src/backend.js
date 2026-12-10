let clientPromise;

export async function getSupabaseClient() {
  const url = import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) => createClient(url, key, {
        auth: { detectSessionInUrl: false },
      }))
      .catch((error) => { clientPromise = undefined; throw error; });
  }
  return clientPromise;
}

const PLAYER = 'fasterlah.player.v1';
const OWNER = 'fasterlah.owner.';
const RUN = 'fasterlah.run.';
const names = ['Uncle Ah Beng', 'Auntie Mei', 'Uncle Ravi', 'Auntie Salmah', 'Uncle Boon', 'Auntie Lian'];
export function randomNickname(random = Math.random) {
  return names[Math.floor(random() * names.length)] + ' #' + (10 + Math.floor(random() * 90));
}

export function shiftIdAt(now = Date.now()) {
  return Math.floor(now / 60_000);
}

function uuid() {
  // getRandomValues also works when testing a phone against a local HTTP server.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function browserStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

function records(storage) {
  const memory = new Map();
  return {
    read(key) {
      if (memory.has(key)) return memory.get(key);
      try {
        const raw = storage?.getItem(key);
        if (raw) return JSON.parse(raw);
      } catch { /* Private browsing can deny storage access. */ }
    },
    write(key, value) {
      try {
        if (storage) {
          storage.setItem(key, JSON.stringify(value));
          memory.delete(key);
          return;
        }
      } catch { /* Keep the current session playable if the storage quota is full. */ }
      memory.set(key, value);
    },
    remove(key) {
      memory.delete(key);
      try { storage?.removeItem(key); } catch { /* The database deduplicates a replay. */ }
    },
    runs() {
      const keys = new Set(memory.keys());
      try {
        for (let i = 0; i < (storage?.length || 0); i++) keys.add(storage.key(i));
      } catch { /* The in-memory queue is still available. */ }
      return [...keys].filter((key) => key?.startsWith(RUN));
    },
  };
}

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

export function createBackend({ getClient = getSupabaseClient, storage = browserStorage() } = {}) {
  const db = records(storage);
  if (!db.read(PLAYER)?.key) {
    const previous = db.read('fasterlah-profile');
    const guestKey = uuid();
    const ownerId = previous?.id && previous.id !== 'local' ? previous.id : null;
    const player = { key: guestKey, id: ownerId, nickname: previous?.nickname || randomNickname(), edited: false };
    // A previous release kept one array of runs under the saved player profile.
    const pending = db.read('fasterlah-pending-runs');
    if (previous && Array.isArray(pending)) {
      for (const row of pending) {
        if (row?.run_key) db.write(RUN + row.run_key, { ownerId, guestKey, row });
      }
    }
    db.write(PLAYER, player);
  }
  const listeners = new Set();
  let syncing;
  let requested = false;

  function profile() {
    const { id, nickname } = db.read(PLAYER);
    return { id, nickname };
  }

  function publish(player) {
    const previous = profile();
    db.write(PLAYER, player);
    if (previous.id !== player.id || previous.nickname !== player.nickname) {
      for (const listener of listeners) listener(profile());
    }
  }

  async function identify(client) {
    const session = unwrap(await client.auth.getSession()).session;
    if (session) return session.user;
    let player = db.read(PLAYER);
    if (player.id || db.read(OWNER + player.key)) {
      player = { key: uuid(), id: null, nickname: randomNickname(), edited: false };
      publish(player);
    }
    return unwrap(await client.auth.signInAnonymously({
      options: { data: { fasterlah_player: player.key } },
    })).user;
  }

  async function syncOnce() {
    const client = await getClient();
    if (!client) return false;
    // First visits in two tabs must share the same anonymous account.
    const locks = globalThis.navigator?.locks;
    const user = locks ? await locks.request('fasterlah-first-visit', () => identify(client)) : await identify(client);
    const guestKey = user.user_metadata?.fasterlah_player;
    if (guestKey && guestKey === db.read(PLAYER).key && !db.read(OWNER + guestKey)) {
      db.write(OWNER + guestKey, user.id);
    }
    const remote = unwrap(await client.from('profiles').select('nickname').eq('id', user.id).maybeSingle());
    const current = db.read(PLAYER);
    const samePlayer = current.id === user.id || (!current.id && current.key === guestKey);
    const chosen = (samePlayer && current.edited ? current.nickname : remote?.nickname)
      || (samePlayer ? current.nickname : randomNickname());
    if (!remote || remote.nickname !== chosen) {
      unwrap(await client.from('profiles').upsert({ id: user.id, nickname: chosen }, { onConflict: 'id' }));
    }
    const latest = db.read(PLAYER);
    if (latest.nickname === current.nickname && latest.edited === current.edited && latest.id === current.id) {
      publish({ ...current, id: user.id, nickname: chosen, edited: false });
    } else {
      requested = true;
    }

    for (const key of db.runs()) {
      const pending = db.read(key);
      if (!pending) continue;
      // Only a newly created account bearing this install's marker can claim
      // a pre-auth run. An existing session on a shared device cannot inherit it.
      const own = (pending.ownerId || db.read(OWNER + pending.guestKey)) === user.id;
      if (!own) continue;
      unwrap(await client.from('runs').upsert({ ...pending.row, user_id: user.id }, {
        onConflict: 'run_key', ignoreDuplicates: true,
      }));
      db.remove(key);
    }
    return true;
  }

  function init() {
    requested = true;
    if (!syncing) {
      syncing = (async () => {
        let ok = false;
        do {
          requested = false;
          try { ok = await syncOnce(); } catch { ok = false; }
        } while (requested);
        return ok;
      })().finally(() => { syncing = null; });
    }
    return syncing;
  }

  return {
    init,
    profile,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async setNickname(value) {
      const text = Array.from(String(value).trim()).slice(0, 32).join('');
      if (!text) return false;
      publish({ ...db.read(PLAYER), nickname: text, edited: true });
      return init();
    },
    startRun() {
      const player = db.read(PLAYER);
      return { key: uuid(), ownerId: player.id, guestKey: player.key, nickname: player.nickname };
    },
    async saveRun(ticket, shift) {
      const key = RUN + ticket.key;
      const player = db.read(PLAYER);
      // Retain one storage record per run so simultaneous tabs cannot overwrite
      // each other's pending scores.
      if (!db.read(key)) db.write(key, {
        ownerId: ticket.ownerId,
        guestKey: ticket.guestKey,
        row: {
          run_key: ticket.key,
          nickname: player.id === ticket.ownerId ? player.nickname : ticket.nickname,
          score: shift.score,
          drinks_served: shift.drinksServed,
          perfect_count: shift.perfectCount,
          best_combo: shift.bestCombo,
          shift_id: shiftIdAt(shift.startedAt),
        },
      });
      await init();
      return !db.read(key);
    },
    async leaderboard(period) {
      const client = await getClient();
      if (!client) throw new Error('Leaderboard offline');
      const table = period === 'all' ? 'all_time_leaderboard' : 'weekly_leaderboard';
      return unwrap(await client.from(table).select('user_id,nickname,score')
        .order('score', { ascending: false }).order('created_at').order('user_id').limit(20));
    },
    hasPending() {
      return db.read(PLAYER).edited || !db.read(PLAYER).id || db.runs().length > 0;
    },
  };
}

export const backend = createBackend();
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void backend.init(); });
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine && backend.hasPending()) void backend.init();
  }, 30_000);
}
