// Run with a separate Supabase rehearsal project. Each run owns a fresh room.
import { createClient } from '@supabase/supabase-js'
import { setTimeout as sleep } from 'node:timers/promises'

function option(name, fallback, max) {
  const raw = process.argv.slice(2).find((a) => a.startsWith('--' + name + '='))
  const n = raw ? Number(raw.split('=')[1]) : fallback
  if (!Number.isInteger(n) || n < 1 || n > max)
    throw new Error(name + ' は1〜' + max + 'で指定してください。')
  return n
}
const count = option('players', 30, 100),
  drawCount = option('draws', 5, 75)
const {
  STAGING_SUPABASE_URL: url,
  STAGING_PUBLISHABLE_KEY: key,
  STAGING_HOST_EMAIL: email,
  STAGING_HOST_PASSWORD: password,
} = process.env
if (!url || !key || !email || !password)
  throw new Error(
    '検証用プロジェクトのSTAGING環境変数を設定してください。READMEに手順があります。',
  )
const clients = []
function client() {
  const db = createClient(url, key, {
    auth: {
      storageKey: 'rehearsal-' + clients.length,
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
  clients.push(db)
  return db
}
async function rpc(db, fn, args = {}) {
  const { data, error } = await db
    .rpc('bingo_' + fn, args)
    .abortSignal(AbortSignal.timeout(15000))
  if (error) throw Error(error.message)
  return data
}
const host = client(),
  players = [],
  receipts = new Map()
let code
function watch(db, id) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error('購読タイムアウト ' + id)),
      20000,
    )
    db.channel('rehearsal-' + code)
      .on(
        'postgres_changes',
        {
          event: id === 'host' ? '*' : 'INSERT',
          schema: 'public',
          table: id === 'host' ? 'winners' : 'draws',
          filter: 'room_code=eq.' + code,
        },
        ({ new: d }) => {
          if (id === 'host') return
          const log = receipts.get(d.idx) ?? new Map()
          log.set(id, { number: d.number, arrival: Date.now() })
          receipts.set(d.idx, log)
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timer)
          resolve()
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timer)
          reject(Error('購読失敗 ' + id))
        }
      })
  })
}
// Limit concurrent Auth and HTTP requests during setup and recovery.
async function batches(items, fn) {
  for (let i = 0; i < items.length; i += 4) {
    await Promise.all(items.slice(i, i + 4).map(fn))
    await sleep(160)
  }
}
try {
  const login = await host.auth.signInWithPassword({ email, password })
  if (login.error) throw Error(login.error.message)
  code = await rpc(host, 'create', {
    p_name: '通信リハーサル ' + new Date().toISOString().slice(0, 16),
  })
  console.log('検証ルーム', code, '参加者', count)
  await watch(host, 'host')
  await batches(
    Array.from({ length: count }, (_, i) => i + 1),
    async (id) => {
      const db = client(),
        auth = await db.auth.signInAnonymously()
      if (auth.error) throw Error('匿名認証 ' + auth.error.message)
      await rpc(db, 'join', { p_code: code, p_nickname: '負荷試験 ' + id })
      await watch(db, id)
      players.push({ db, id })
    },
  )
  await rpc(host, 'state', { p_code: code, p_round: 1, p_action: 'start' })
  const start = Date.now(),
    server = await rpc(host, 'now'),
    offset = server - (start + Date.now()) / 2
  for (let i = 0; i < drawCount; i++) {
    const d = await rpc(host, 'draw', {
      p_code: code,
      p_round: 1,
      p_expected: i,
    })
    await sleep(
      Math.max(0, d.start_at + d.duration - Date.now() - offset + 250),
    )
    const log = [...(receipts.get(d.idx)?.values() ?? [])],
      due = log.filter((r) => r.arrival + offset <= d.start_at)
    const times = log.map((r) => r.arrival),
      wrong = log.filter((r) => r.number !== d.number)
    let recovered = 0
    await batches(players, async ({ db }) => {
      const s = await rpc(db, 'snapshot', { p_code: code })
      if (s.draws.length !== d.idx || s.draws.at(-1).number !== d.number)
        throw Error('履歴不一致')
      recovered++
      if (s.players[0].card.includes(d.number))
        await rpc(db, 'mark', { p_code: code, p_round: 1, p_number: d.number })
    })
    console.log({
      draw: d.idx,
      expected: count,
      received: log.length,
      beforeStart: due.length,
      arrivalSpreadMs: times.length
        ? Math.max(...times) - Math.min(...times)
        : null,
      snapshotsMatched: recovered,
    })
    if (wrong.length || log.length !== count || due.length !== count)
      process.exitCode = 1
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  if (code)
    await rpc(host, 'state', {
      p_code: code,
      p_round: 1,
      p_action: 'end',
    }).catch((e) => console.error('終了処理:', e.message))
  await Promise.allSettled(clients.map((c) => c.removeAllChannels()))
  for (const db of clients) await db.auth.stopAutoRefresh()
}
