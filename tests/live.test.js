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

import { createLive } from '../src/live.js';

function realtime() {
  const rooms = new Map();
  function client() {
    const joined = new Set();
    return {
      channel(topic, {config}) {
        if (!rooms.has(topic)) rooms.set(topic, new Set());
        const room = rooms.get(topic);
        const callbacks = new Map();
        const ch = {
          topic, key:config.presence?.key,
          on(type, {event}, fn) { callbacks.set(type + ':' + event, fn); return ch; },
          dispatch(type, event, payload) { callbacks.get(type + ':' + event)?.(payload); },
          subscribe(fn) {
            ch.status = fn; joined.add(ch); room.add(ch); fn('SUBSCRIBED'); return ch;
          },
          presenceState() {
            return Object.fromEntries([...room].filter(c=>c.meta).map(c=>[c.key,[c.meta]]));
          },
          async track(meta) { ch.meta = meta; for (const c of room) c.dispatch('presence','sync'); },
          async untrack() { ch.meta = null; for (const c of room) c.dispatch('presence','sync'); },
          async send({event,payload}) {
            for(const c of room) if(c !== ch) c.dispatch('broadcast',event,{payload});
          },
        };
        return ch;
      },
      async removeChannel(ch) {
        rooms.get(ch.topic).delete(ch); joined.delete(ch); await ch.untrack(); ch.status('CLOSED');
      },
      joined,
    };
  }
  return { client, rooms };
}

const drink = { base:'kopi', milk:'evaporated', sugar:1, iced:true };
function actor(bus, id, time, onState) {
  const client = bus.client();
  const backend = {profile:()=>({nickname:'Uncle '+id}),subscribe:()=>()=>{}};
  const live = createLive({backend, getClient:async()=>client, onState, id, now:()=>time.value});
  return { live, client };
}

test('lobby observers see active people, two players see each other and solo bots leave the room', async () => {
  const bus = realtime(), time = {value:120_000};
  const {live:a} = actor(bus,'a',time), {live:b} = actor(bus,'b',time);
  try {
    await Promise.all([a.connect(),b.connect()]);
    assert.equal(a.state().humans,0);
    a.start(2);
    assert.equal(b.state().humans,1);
    assert.equal(a.state().ranking.filter(p=>p.bot).length,2);
    b.start(2);
    assert.equal(a.state().humans,2);
    assert.deepEqual(b.state().ranking.map(p=>p.bot),[false,false]);
    a.serve({type:'correct',order:drink,elapsedMs:2100,combo:1},{score:188});
    assert.equal(b.state().ranking[0].id,'a');
    assert.equal(b.state().ranking[0].score,188);
    assert.equal(b.state().ticker[0].text,'Uncle a served Kopi C Siew Dai Peng in 2.1s 🔥');
    a.finish();
    assert.equal(b.state().humans,1);
    time.value += 45_000;
    assert.ok(b.state().ranking.some(p=>p.bot && p.score>0));
    assert.deepEqual(a.state().ranking,[]);
  } finally { a.destroy(); b.destroy(); }
});

test('global ticker shares the ten newest events and gives late joiners a replay', async () => {
  const bus = realtime(), time = {value:120_000};
  const {live:a} = actor(bus,'a',time), {live:b} = actor(bus,'b',time);
  try {
    await a.connect(); a.start(2);
    for(let n=1;n<=10;n++) {
      time.value+=1000;
      a.serve({type:'correct',order:drink,elapsedMs:2100,combo:n},{score:188*n});
    }
    a.serve({type:'wrong',order:drink},{score:1880});
    assert.equal(a.state().ticker.length,10);
    assert.ok(a.state().ticker.some(e=>e.text === 'Uncle a served 5 drinks in a row!'));
    assert.ok(a.state().ticker.some(e=>e.text === 'Uncle a served 10 drinks in a row!'));
    await b.connect();
    await new Promise(resolve=>setTimeout(resolve,500));
    assert.deepEqual(b.state().ticker,a.state().ticker);
    assert.equal(b.state().humans,1);
    time.value+=1000;
    a.serve({type:'correct',order:drink,elapsedMs:900,combo:1},{score:1891});
    assert.equal(b.state().ticker.length,10);
    assert.equal(b.state().ticker[0].text,'Uncle a served Kopi C Siew Dai Peng in 0.9s 🔥');
  } finally { a.destroy(); b.destroy(); }
});

test('all clients give equal scores a shared place in the same order', async () => {
  const bus = realtime(), time = {value:120_000};
  const players = ['c','b','a'].map(id => actor(bus,id,time).live);
  try {
    await Promise.all(players.map(player => player.connect()));
    for (const player of players) player.start(2);
    const serve = {type:'correct', order:drink, elapsedMs:1500, combo:1};
    players[1].serve(serve, {score:190});
    players[2].serve(serve, {score:190});
    for (const player of players) {
      const places = player.state().ranking.map(({id, score, place}) => [id, score, place]);
      assert.deepEqual(places, [['a',190,1], ['b',190,1], ['c',0,3]]);
    }
  } finally { for (const player of players) player.destroy(); }
});

test('bad incoming payloads stay out of a ranking and ticker; leaving disposes channels', async () => {
  const bus = realtime(), time = {value:120_000}, {live:a,client} = actor(bus,'a',time);
  try {
    await a.connect(); a.start(2);
    const room=[...client.joined].find(c=>c.topic==='shift-2');
    const global=[...client.joined].find(c=>c.topic==='kopitiam-ticker');
    for(const malformed of [{},null,{items:[{id:'last',at:Infinity,nickname:'x',kind:'combo',combo:5}]}]){
      global.dispatch('broadcast','activity',{payload:malformed});
      room.dispatch('broadcast','serve',{payload:malformed});
    }
    assert.deepEqual(a.state().ticker,[]);
    assert.equal(a.state().humans,1);
    time.value = 180_000;
    a.finish();
    assert.equal(a.state().shiftId,3);
    assert.equal(bus.rooms.get('shift-2').size,0);
    assert.equal(bus.rooms.get('shift-3').size,1);
    room.status('SUBSCRIBED'); // A delayed callback from the previous minute.
    assert.equal(a.state().shiftId,3);
  } finally { a.destroy(); }
  assert.equal(client.joined.size,0);
});

test('offline play keeps two labelled bots, a local score and local activity', async () => {
  const now = 120_000;
  const backend = {profile:()=>({nickname:'Player'}),subscribe:()=>()=>{}};
  const game = createLive({backend,getClient:async()=>null,now:()=>now,id:'me'});
  try {
    await game.connect(); game.start(2);
    game.serve({type:'correct',order:drink,elapsedMs:1000,combo:1},{score:199});
    assert.equal(game.state().connected,false);
    assert.equal(game.state().humans,1);
    assert.equal(game.state().ranking.filter(p=>p.bot).length,2);
    assert.equal(game.state().ranking[0].score,199);
    assert.equal(game.state().ticker.length,1);
  } finally { game.destroy(); }
});

test('rejoining a dropped socket publishes the score and activity earned while disconnected', async () => {
  const bus = realtime(), time = {value:120_000};
  const {live:a, client} = actor(bus,'a',time), {live:b} = actor(bus,'b',time);
  try {
    await Promise.all([a.connect(),b.connect()]);
    a.start(2); b.start(2);
    for(const channel of client.joined) channel.status('CHANNEL_ERROR');
    a.serve({type:'correct',order:drink,elapsedMs:1800,combo:1},{score:189});
    assert.deepEqual(b.state().ticker,[]);
    for(const channel of client.joined) channel.status('SUBSCRIBED');
    assert.equal(a.state().connected,true);
    assert.equal(b.state().ranking[0].id,'a');
    assert.equal(b.state().ranking[0].score,189);
    assert.equal(b.state().ticker[0].text,'Uncle a served Kopi C Siew Dai Peng in 1.8s 🔥');
  } finally { a.destroy(); b.destroy(); }
});
