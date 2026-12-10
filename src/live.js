import { orderName } from "./engine.js";

// Each call creates an independent Mulberry32 stream; only order generation
// consumes it, so animations, bots and network timing cannot change the menu.
export function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let hash = Math.imul(value ^ (value >>> 15), value | 1);
    hash ^= hash + Math.imul(hash ^ (hash >>> 7), hash | 61);
    return ((hash ^ (hash >>> 14)) >>> 0) / 4294967296;
  };
}

const validId = (value) => typeof value === 'string' && /^[\w:-]{1,80}$/.test(value);
const validNumber = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const minute = (time) => Math.floor(time / 60_000);
const orderPattern = /^(Kopi|Teh)( [OC])?( Kosong| Siew Dai| Ga Dai)?( Peng)?$/;

function cleanName(value) {
  return typeof value === 'string'
    ? Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim()).slice(0, 32).join('')
    : '';
}

function person(payload) {
  const nickname = cleanName(payload?.nickname);
  if (!nickname || !validId(payload.id) || !validId(payload.run) || !validNumber(payload.turn, 1_000_000)
      || !validNumber(payload.score, 100_000_000)) return null;
  return { id: payload.id, nickname, run: payload.run, turn: payload.turn, score: payload.score };
}

function tickerItem(payload, now) {
  const nickname = cleanName(payload?.nickname);
  if (!nickname || !validId(payload.id) || !Number.isSafeInteger(payload.at)
      || payload.at < now - 24 * 3600_000 || payload.at > now + 60_000) return null;
  const item = { id: payload.id, at: payload.at, nickname, kind: payload.kind };
  if (payload.kind === 'drink' && typeof payload.order === 'string' && orderPattern.test(payload.order)
      && validNumber(payload.ms, 90_000)) {
    return { ...item, order: payload.order, ms: payload.ms,
      text: nickname + ' served ' + payload.order + ' in ' + (payload.ms / 1000).toFixed(1) + 's 🔥' };
  }
  if (payload.kind === 'combo' && validNumber(payload.combo, 100_000) && payload.combo >= 5 && payload.combo % 5 === 0) {
    return { ...item, combo: payload.combo, text: nickname + ' served ' + payload.combo + ' drinks in a row!' };
  }
  return null;
}

function makeId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
}

function bots(shiftId, elapsed) {
  const names = ['Uncle Heng', 'Auntie Bee'];
  return names.map((nickname, index) => {
    const random = seededRandom(shiftId + 37 * (index + 1));
    let next = (4 + random() * 5) * 1000, score = 0, combo = 0;
    while (next <= Math.min(90_000, elapsed)) {
      if (random() < 0.18) combo = 0;
      else score += Math.round(142 + random() * 46) * Math.min(5, ++combo);
      next += (6 + random() * 7) * 1000;
    }
    return { id: 'bot-' + index, nickname, score, bot: true, me: false };
  });
}

export function createLive({ backend, getClient, onState = () => {}, now = Date.now, id = makeId() }) {
  let shiftId = minute(now()), startedAt = 0, local = null;
  let client, loading, room, global, clock, historyReply;
  let disposed = false, ticker = [], previous;
  let pendingServes = [], pendingActivity = [];
  const members = new Map();
  const retiring = new Set();

  function state() {
    const others = [...members.values()].filter((p) => p.id !== id);
    const humans = others.length + Number(Boolean(local));
    const ranking = [];
    if (local) {
      for (const player of [local, ...others]) {
        ranking.push({ id: player.id, nickname: player.nickname, score: player.score, bot: false, me: player.id === id });
      }
      if (!others.length) ranking.push(...bots(shiftId, now() - startedAt));
      ranking.sort((a,b) => b.score - a.score || a.id.localeCompare(b.id, 'en'));
      let place = 0;
      ranking.forEach((player, index) => {
        if (player.score !== ranking[index - 1]?.score) place = index + 1;
        player.place = place;
      });
    }
    return { shiftId, humans, ranking, ticker: ticker.map(({id, at, text}) => ({id, at, text})),
      connected: Boolean(room?.ready && global?.ready) };
  }

  function publish() {
    if (disposed) return;
    const snapshot = state();
    const signature = JSON.stringify(snapshot);
    if (signature !== previous) { previous = signature; onState(snapshot); }
  }

  function send(slot, event, payload) {
    if (slot?.ready) void slot.channel.send({ type: 'broadcast', event, payload }).catch(() => {});
  }

  function merge(items) {
    const seen = new Map(ticker.map((item) => [item.id, item]));
    for (const raw of items.slice(0, 10)) {
      const item = tickerItem(raw, now());
      if (item) seen.set(item.id, item);
    }
    ticker = [...seen.values()].sort((a,b) => b.at - a.at || b.id.localeCompare(a.id)).slice(0, 10);
    publish();
  }

  function track() {
    if (room?.ready && local) void room.channel.track({ ...local }).catch(() => {});
  }

  function syncPresence() {
    const current = new Map();
    for (const [key, sessions] of Object.entries(room.channel.presenceState())) {
      if (!validId(key) || !Array.isArray(sessions)) continue;
      for (const raw of sessions) {
        const member = person(raw);
        if (!member || member.id !== key) continue;
        const update = members.get(key);
        current.set(key, update?.run === member.run && update.turn > member.turn
          ? { ...member, turn: update.turn, score: update.score } : member);
      }
    }
    members.clear();
    for (const [key, value] of current) members.set(key, value);
    publish();
  }

  function bind(slot, event, callback) {
    slot.channel.on('broadcast', { event }, ({payload}) => {
      if (slot === room || slot === global) callback(payload);
    });
  }

  function open(topic, isRoom) {
    if (!client || disposed || retiring.has(topic)) return;
    const config = isRoom ? { presence: { key: id }, broadcast: { self: false } } : { broadcast: { self: false } };
    const slot = { topic, channel: client.channel(topic, { config }), ready: false, failedAt: null };
    if (isRoom) {
      room = slot;
      slot.channel.on('presence', { event:'sync' }, () => { if (slot === room) syncPresence(); });
      bind(slot, 'serve', (payload) => {
        const update = person(payload);
        const member = update && members.get(update.id);
        if (member && update.run === member.run && update.turn > member.turn && update.score >= member.score) {
          members.set(update.id, update); publish();
        }
      });
    } else {
      global = slot;
      bind(slot, 'activity', (payload) => { if (Array.isArray(payload?.items)) merge(payload.items); });
      bind(slot, 'history-request', () => {
        if (!ticker.length || historyReply) return;
        // Stagger replies so a full room shares a single recent history.
        historyReply = setTimeout(() => {
          historyReply = null;
          send(slot, 'history', {items:ticker});
        }, 100 + Math.random() * 350);
      });
      bind(slot, 'history', (payload) => {
        if (!Array.isArray(payload?.items)) return;
        merge(payload.items);
        if (ticker.length && payload.items.some(item => item?.id === ticker[0].id)) {
          clearTimeout(historyReply); historyReply = null;
        }
      });
    }
    slot.channel.subscribe((status) => {
      if (slot !== room && slot !== global) return;
      slot.ready = status === 'SUBSCRIBED';
      if (slot.ready) {
        slot.failedAt = null;
        if (isRoom) {
          track(); syncPresence();
          for (const update of pendingServes) send(slot, 'serve', update);
          pendingServes = [];
        } else {
          if (pendingActivity.length) send(slot, 'activity', {items:pendingActivity});
          pendingActivity = [];
          send(slot, 'history-request', {});
        }
      } else {
        slot.failedAt ??= now();
        if (isRoom) members.clear();
      }
      publish();
    });
  }

  function close(slot) {
    if (!slot) return;
    if (slot === room) { room = null; members.clear(); }
    if (slot === global) { global = null; clearTimeout(historyReply); historyReply = null; }
    slot.ready = false;
    retiring.add(slot.topic);
    void client.removeChannel(slot.channel).catch(() => {}).finally(() => {
      retiring.delete(slot.topic);
      if (!disposed) ensureChannels();
    });
  }

  function ensureChannels() {
    if (!client || disposed) return;
    if (!global) open('kopitiam-ticker', false);
    if (!room) open('shift-' + shiftId, true);
  }

  function setRoom(next) {
    if (shiftId !== next) {
      shiftId = next;
      close(room);
      ensureChannels();
    }
  }

  async function connect() {
    if (disposed) return;
    if (!clock) clock = setInterval(heartbeat, 2000);
    if (!client && !loading) {
      loading = Promise.resolve().then(getClient).then((value) => { client = value; }).catch(() => {})
        .finally(() => { loading = null; });
    }
    if (loading) await loading;
    ensureChannels();
    publish();
  }

  function heartbeat() {
    if (!local) setRoom(minute(now()));
    // The SDK rejoins interrupted sockets. Replace a channel if it remains
    // closed after that grace period (for example after sleeping a phone).
    for (const slot of [global,room]) {
      if (slot?.failedAt != null && now() - slot.failedAt > 15_000) close(slot);
    }
    if (!client) void connect();
    else ensureChannels();
    publish();
  }

  const unsubscribe = backend.subscribe(() => {
    if (local) { local.nickname = cleanName(backend.profile().nickname); track(); publish(); }
  });
  return {
    state, connect,
    start(next, at = now()) {
      if (disposed) return;
      startedAt = at;
      pendingServes = [];
      local = { id, nickname: cleanName(backend.profile().nickname), run: makeId(), turn: 0, score: 0 };
      setRoom(next); track(); publish();
      void connect();
    },
    serve(event, game) {
      if (!local || !['correct','wrong'].includes(event.type)) return;
      local.score = game.score;
      local.turn++;
      const serve = { ...local, outcome: event.type };
      if (room?.ready) send(room, 'serve', serve);
      else pendingServes = [...pendingServes, serve].slice(-10);
      track();
      if (event.type === 'correct') {
        const common = { at: now(), nickname: local.nickname };
        const prefix = local.run + ':' + local.turn;
        const items = [{ ...common, kind: 'drink', id: prefix + ':1', order: orderName(event.order), ms: Math.round(event.elapsedMs) }];
        if (event.combo >= 5 && event.combo % 5 === 0) items.push({ ...common, kind: 'combo', id: prefix + ':2', combo: event.combo });
        merge(items);
        if (global?.ready) send(global, 'activity', {items});
        else pendingActivity = [...pendingActivity, ...items].slice(-10);
      }
      publish();
    },
    finish() {
      if (!local) return;
      local = null;
      pendingServes = [];
      if (room?.ready) void room.channel.untrack().catch(() => {});
      setRoom(minute(now())); publish();
    },
    destroy() {
      disposed = true;
      clearInterval(clock); clearTimeout(historyReply); unsubscribe();
      close(room); close(global);
    },
  };
}
