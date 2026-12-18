// Run only on a separate rehearsal project. Each run creates its own room.
import { createClient } from '@supabase/supabase-js'
import WebSocket from 'ws'
import request from 'node-fetch'
import { Agent } from 'node:https'
import { setTimeout as sleep } from 'node:timers/promises'

function option(name, fallback, max, min = 1) {
  const raw = process.argv.slice(2).find((a) => a.startsWith('--' + name + '='))
  const n = raw ? Number(raw.split('=')[1]) : fallback
  if (!Number.isInteger(n) || n < min || n > max)
    throw new Error(name + ' は' + min + '〜' + max + 'で指定してください。')
  return n
}
const count = option('players', 50, 100)
const drawCount = option('draws', 5, 75)
const jitterMs = option('jitter-ms', 150, 10000, 0)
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
if (
  process.env.VITE_SUPABASE_URL &&
  new URL(url).origin === new URL(process.env.VITE_SUPABASE_URL).origin
)
  throw new Error('検証専用のSupabaseプロジェクトを指定してください。')
// Bound HTTP concurrency independently of the 51 long-lived sockets.
// Keep connections warm for clock samples and periodic status checks.
const pool = new Agent({
  keepAlive: true,
  maxSockets: 12,
  maxFreeSockets: 12,
  timeout: 30000,
})
const clients = []
const intervals = []
const players = []
const receipts = new Map()
const history = []
const now = () => performance.timeOrigin + performance.now()
let code
let stopping = false

function client() {
  const db = createClient(url, key, {
    // Keep long-lived realtime sockets independent of Node's shared fetch dispatcher.
    realtime: { transport: WebSocket, timeout: 15000 },
    global: {
      // Auth requests also need a deadline when the network stops responding.
      fetch: (input, init) =>
        request(input, {
          agent: pool,
          ...init,
          signal: init?.signal ?? AbortSignal.timeout(15000),
        }),
    },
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
async function rpc(db, fn, args = {}, timeout = 15000) {
  const { data, error } = await db
    .rpc('bingo_' + fn, args)
    .abortSignal(AbortSignal.timeout(timeout))
  if (error) throw Error('bingo_' + fn + ' ' + error.message)
  return data
}
const host = client()
const snapshot = (db) => rpc(db, 'snapshot', { p_code: code })

async function measureClock(db) {
  let best = Infinity
  let offset = 0
  for (let i = 0; i < 3; i++) {
    const start = now()
    const time = await rpc(db, 'now')
    const end = now()
    if (end - start < best) {
      best = end - start
      offset = time - (start + end) / 2
    }
  }
  return offset
}

function background(fn) {
  if (stopping) return
  fn().catch((error) => {
    console.error('定期通信エラー', error.message)
    process.exitCode = 1
  })
}
function every(ms, fn) {
  intervals.push(setInterval(() => background(fn), ms))
}

function receive(player, draw) {
  if (draw.round !== 1 || draw.room_code !== code) return
  const log = receipts.get(draw.idx) ?? new Map()
  receipts.set(draw.idx, log)
  // Model extra one-way delay without blocking other sockets or the event loop.
  const arrival = now() + player.offset + Math.random() * jitterMs
  const previous = log.get(player.id)
  const first = previous && previous.arrival <= arrival
  log.set(player.id, {
    arrival: first ? previous.arrival : arrival,
    number: first ? previous.number : draw.number,
    duplicates: previous ? previous.duplicates + 1 : 0,
  })
}

function watch(db, player) {
  return new Promise((resolve, reject) => {
    const id = player?.id ?? 'host'
    const timer = setTimeout(
      () => reject(Error('購読タイムアウト ' + id)),
      30000,
    )
    const channel = db.channel('rehearsal-' + code, {
      config: { postgres_changes_options: { wait: true } },
    })
    const roomFilter = { schema: 'public', filter: 'room_code=eq.' + code }
    if (player) {
      channel.on(
        'postgres_changes',
        {
          ...roomFilter,
          event: 'INSERT',
          table: 'draws',
        },
        ({ new: draw }) => receive(player, draw),
      )
      channel.on(
        'postgres_changes',
        {
          schema: 'public',
          event: 'UPDATE',
          table: 'rooms',
          filter: 'code=eq.' + code,
        },
        () => background(() => snapshot(db)),
      )
    } else {
      channel.on(
        'postgres_changes',
        {
          ...roomFilter,
          event: '*',
          table: 'winners',
        },
        () => background(() => snapshot(db)),
      )
    }
    let connected = false
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer)
        if (connected) background(() => snapshot(db))
        connected = true
        resolve()
      } else if (!stopping) {
        clearTimeout(timer)
        if (!connected) reject(Error('購読失敗 ' + id + ' ' + status))
        else console.warn('再接続中', id, status)
      }
    })
  })
}

// Wait for the current batch to settle before closing any of its clients.
async function batches(items, fn) {
  for (let i = 0; i < items.length; i += 8) {
    const results = await Promise.allSettled(items.slice(i, i + 8).map(fn))
    const error = results.find((r) => r.status === 'rejected')
    if (error) throw error.reason
    await sleep(160)
  }
}

async function joinPlayer(id) {
  const db = client()
  const auth = await db.auth.signInAnonymously()
  if (auth.error) throw Error('匿名認証 ' + id + ' ' + auth.error.message)
  await rpc(db, 'join', { p_code: code, p_nickname: '負荷試験 ' + id })
  const initial = await snapshot(db)
  const player = {
    db,
    id,
    card: initial.players[0].card,
    expectedMarks: new Set(initial.players[0].marks),
    offset: await measureClock(db),
  }
  await watch(db, player)
  const beat = () => rpc(db, 'heartbeat', { p_code: code })
  await beat()
  every(26000 + Math.random() * 7000, beat)
  every(14000 + Math.random() * 3000, () => snapshot(db))
  every(120000, async () => {
    player.offset = await measureClock(db)
  })
  players.push(player)
  if (players.length % 10 === 0 || players.length === count)
    console.log('接続完了', players.length + '/' + count)
}

async function checkDraw(draw) {
  history.push(draw)
  const start = draw.start_at
  const end = start + draw.duration
  const log = receipts.get(draw.idx) ?? new Map()
  const missed = [],
    late = [],
    wrong = []
  const times = []
  let duplicates = 0
  for (const { id } of players) {
    const event = log.get(id)
    if (!event || event.arrival >= end) {
      missed.push(id)
      continue
    }
    if (event.arrival > start) late.push(id)
    if (event.number !== draw.number) wrong.push(id)
    duplicates += event.duplicates
    times.push(event.arrival)
  }
  // Only clients that received the draw can respond immediately after reveal.
  const markRetries = []
  const marks = await Promise.allSettled(
    players.map(async ({ db, card, id, expectedMarks }) => {
      if (
        !card.includes(draw.number) ||
        missed.includes(id) ||
        wrong.includes(id)
      )
        return
      await sleep(Math.random() * 1200)
      const args = { p_code: code, p_round: 1, p_number: draw.number }
      try {
        await rpc(db, 'mark', args, 4500)
      } catch (error) {
        if (
          !/timeout|abort|network|failed to fetch|fetch failed|load failed|まだこの数字は開けられません/i.test(
            error.message,
          )
        )
          throw error
        markRetries.push(id)
        await sleep(650)
        await rpc(db, 'mark', args, 8000)
      }
      expectedMarks.add(draw.number)
    }),
  )
  const markFailures = []
  marks.forEach((result, i) => {
    if (result.status !== 'rejected') return
    const id = players[i].id
    markFailures.push(id)
    console.error('マーク失敗', draw.idx, id, result.reason.message)
  })
  const markMismatches = []
  const mismatches = []
  await batches(players, async ({ db, id, expectedMarks }) => {
    try {
      const data = await snapshot(db)
      if (
        data.draws.length !== history.length ||
        history.some((expected, i) =>
          [
            'room_code',
            'round',
            'idx',
            'number',
            'start_at',
            'duration',
            'seed',
          ].some((field) => data.draws[i][field] !== expected[field]),
        )
      )
        mismatches.push(id)
      const saved = data.players[0].marks
      if (
        saved.length !== expectedMarks.size ||
        saved.some((n) => !expectedMarks.has(n))
      )
        markMismatches.push(id)
    } catch (error) {
      console.error('履歴の取得失敗', id, error.message)
      mismatches.push(id)
    }
  })
  console.log({
    draw: draw.idx,
    expected: count,
    received: times.length,
    beforeStart: times.length - late.length,
    late: late.length,
    missed: missed.length,
    duplicates,
    arrivalSpreadMs: times.length
      ? Math.round(Math.max(...times) - Math.min(...times))
      : null,
    latestDelayMs: times.length
      ? Math.ceil(Math.max(0, Math.max(...times) - start))
      : null,
    snapshotsMatched: count - mismatches.length,
    lateIds: late,
    missedIds: missed,
    wrongNumberIds: wrong,
    markRetries,
    markFailures,
    markMismatches,
    mismatches,
  })
  if (
    duplicates ||
    late.length ||
    missed.length ||
    wrong.length ||
    mismatches.length ||
    markMismatches.length ||
    markFailures.length
  )
    process.exitCode = 1
}

try {
  const login = await host.auth.signInWithPassword({ email, password })
  if (login.error) throw Error(login.error.message)
  code = await rpc(host, 'create', {
    p_name: '通信リハーサル ' + new Date().toISOString().slice(0, 16),
  })
  console.log(
    '検証ルーム',
    code,
    '参加者',
    count,
    '追加の模擬受信遅延 0〜' + jitterMs + 'ms',
  )
  await watch(host)
  every(7000 + Math.random() * 3000, () => snapshot(host))
  await batches(
    Array.from({ length: count }, (_, i) => i + 1),
    joinPlayer,
  )
  await rpc(host, 'state', { p_code: code, p_round: 1, p_action: 'start' })
  await sleep(1500)
  let offset = await measureClock(host)
  for (let i = 0; i < drawCount; i++) {
    if (i > 0 && i % 10 === 0) offset = await measureClock(host)
    const draw = await rpc(host, 'draw', {
      p_code: code,
      p_round: 1,
      p_expected: i,
    })
    await sleep(
      Math.max(0, draw.start_at + draw.duration - now() - offset + 250),
    )
    await checkDraw(draw)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  stopping = true
  intervals.forEach(clearInterval)
  if (code)
    await rpc(host, 'state', {
      p_code: code,
      p_round: 1,
      p_action: 'end',
    }).catch((e) => {
      console.error('終了処理', e.message)
      process.exitCode = 1
    })
  await Promise.allSettled(clients.map((c) => c.removeAllChannels()))
  for (const db of clients) await db.auth.stopAutoRefresh()
  pool.destroy()
}
