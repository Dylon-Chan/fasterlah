import {createClient} from '@supabase/supabase-js'

const PROFILE_KEY = 'fasterlah-profile'
const PENDING_KEY = 'fasterlah-pending-runs'
const NAMES = ['Uncle Ah Beng','Auntie Mei','Uncle Ah Huat','Auntie Siew Lan','Uncle Kok Leong','Auntie Lily','Uncle Ah Seng','Auntie Bee Hoon','Uncle Robert','Auntie Rosie']

export function randomNickname(random = Math.random) {
  return NAMES[Math.floor(random()*NAMES.length)] + ' #' + (1 + Math.floor(random()*99))
}

export function shiftIdAt(now = Date.now()) {
  return Math.floor(now/60000)
}

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
}

export function createBackend({url = import.meta.env.NEXT_PUBLIC_SUPABASE_URL, key = import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY} = {}) {
  const local = read(PROFILE_KEY, null)
  const profile = {id: local?.id || 'local', nickname: local?.nickname || randomNickname()}
  write(PROFILE_KEY, profile)
  const listeners = new Set()
  const client = url && key ? createClient(url, key, {auth:{persistSession:true,autoRefreshToken:true}}) : null
  let signedIn = false

  function changed() {
    write(PROFILE_KEY, profile)
    listeners.forEach(fn => fn(profile))
  }

  async function pushProfile() {
    const {error} = await client.from('profiles').upsert({id:profile.id, nickname:profile.nickname})
    if (error) throw error
  }

  async function flushRuns() {
    const pending = read(PENDING_KEY, [])
    if (!signedIn || !pending.length) return pending.length === 0
    const rows = pending.map(row => ({...row, user_id:profile.id}))
    const {error} = await client.from('runs').upsert(rows, {onConflict:'run_key', ignoreDuplicates:true})
    if (error) return false
    write(PENDING_KEY, [])
    return true
  }

  const ready = (async () => {
    if (!client) return false
    try {
      let {data:{session}} = await client.auth.getSession()
      if (!session) {
        const {data, error} = await client.auth.signInAnonymously()
        if (error) throw error
        session = data.session
      }
      profile.id = session.user.id
      const {data:saved} = await client.from('profiles').select('nickname').eq('id', profile.id).maybeSingle()
      if (saved?.nickname) profile.nickname = saved.nickname
      else await pushProfile()
      signedIn = true
      changed()
      await flushRuns()
      return true
    } catch (error) {
      console.warn('Playing offline:', error.message || error)
      return false
    }
  })()

  return {
    client,
    ready,
    profile: () => profile,
    isOnline: () => signedIn,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    async setNickname(name) {
      profile.nickname = name.trim().slice(0,32)
      changed()
      if (!await ready) return false
      await pushProfile()
      return true
    },
    async leaderboard(period) {
      if (!client) throw new Error('Scores are offline')
      const view = period === 'week' ? 'weekly_leaderboard' : 'all_time_leaderboard'
      const {data, error} = await client.from(view).select('user_id,nickname,score').order('score',{ascending:false}).order('created_at').limit(20)
      if (error) throw error
      return data
    },
    startRun(now = Date.now()) {
      return {runKey: crypto.randomUUID(), shiftId: shiftIdAt(now)}
    },
    async saveRun(ticket, game) {
      const run = {
        run_key: ticket?.runKey || crypto.randomUUID(),
        nickname: profile.nickname,
        score: game.score,
        drinks_served: game.drinksServed,
        perfect_count: game.perfectCount,
        best_combo: game.bestCombo,
        shift_id: ticket?.shiftId ?? shiftIdAt(),
      }
      write(PENDING_KEY, [...read(PENDING_KEY, []), run])
      if (!await ready) return false
      return flushRuns()
    },
  }
}
