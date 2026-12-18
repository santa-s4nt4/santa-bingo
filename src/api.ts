import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import * as local from './demo'
import {
  mergeDraw,
  testSlot,
  type Action,
  type Draw,
  type Room,
  type Snapshot,
} from './game'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const demo =
  (!url && !key) || new URLSearchParams(location.search).get('demo') === '1'
export const modeLabel = demo ? 'デモモード' : 'オンライン'
const clients = new Map<boolean, SupabaseClient>()
function client(host: boolean) {
  if (!url || !key)
    throw new Error('SupabaseのURLと公開用キーを設定してください。')
  if (!clients.has(host))
    clients.set(
      host,
      createClient(url, key, {
        auth: {
          storageKey:
            'santa.' +
            new URL(url).hostname +
            '.' +
            (host ? 'host' : 'player.' + testSlot),
          detectSessionInUrl: false,
        },
      }),
    )
  return clients.get(host)!
}
async function rpc<T>(
  host: boolean,
  name: string,
  args: Record<string, unknown> = {},
  timeoutMs = 15000,
): Promise<T> {
  const { data, error } = await client(host)
    .rpc('bingo_' + name, args)
    .abortSignal(AbortSignal.timeout(timeoutMs))
  if (error) throw new Error(error.message)
  return data as T
}
export async function session(host: boolean) {
  if (demo) return true
  const { data, error } = await client(host).auth.getSession()
  if (error) throw error
  return !!data.session
}
export async function hostReady() {
  return (
    demo || ((await session(true)) && (await rpc<boolean>(true, 'is_host')))
  )
}
export async function login(email: string, password: string) {
  const { error } = await client(true).auth.signInWithPassword({
    email,
    password,
  })
  if (error)
    throw new Error(
      'ログインできません。メールアドレスとパスワードを確認してください。',
    )
  if (!(await hostReady())) {
    await logout()
    throw new Error('このアカウントには司会者の権限がありません。')
  }
}
export async function logout() {
  if (!demo) {
    const { error } = await client(true).auth.signOut({ scope: 'local' })
    if (error) throw error
  }
}
export async function rooms(): Promise<Room[]> {
  if (demo) {
    await local.ensureDemo()
    return local.demoRooms()
  }
  const { data, error } = await client(true)
    .from('rooms')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}
export async function createRoom(name: string) {
  return demo
    ? local.createDemo(name)
    : rpc<string>(true, 'create', { p_name: name })
}
export async function join(code: string, nickname: string) {
  if (demo) {
    await local.ensureDemo()
    return local.joinDemo(code, nickname)
  }
  if (!(await session(false))) {
    const { error } = await client(false).auth.signInAnonymously()
    if (error)
      throw new Error(
        error.status === 429
          ? '参加が集中しています。モバイル回線でお試しください。'
          : '匿名認証に失敗しました。通信と会場の認証設定を確認してください。',
      )
  }
  return rpc<string>(false, 'join', { p_code: code, p_nickname: nickname })
}
export async function snapshot(
  code: string,
  host: boolean,
): Promise<Snapshot | null> {
  if (demo) {
    const s = await local.readDemo(code)
    if (!s || host) return s
    s.players = s.players.filter((p) => p.id === local.demoId())
    s.winners = s.winners.filter((w) => w.participant_id === local.demoId())
    return s.players.length ? s : null
  }
  if (!(await session(host))) return null
  return rpc(host, 'snapshot', { p_code: code })
}
export async function action(room: Room, a: Action) {
  return demo
    ? local.demoAction(room.code, room.round, a)
    : rpc(true, 'state', {
        p_code: room.code,
        p_round: room.round,
        p_action: a,
      })
}
export async function draw(s: Snapshot) {
  return demo
    ? local.drawDemo(s.room.code, s.room.round, s.draws.length)
    : rpc<Draw>(true, 'draw', {
        p_code: s.room.code,
        p_round: s.room.round,
        p_expected: s.draws.length,
      })
}
export async function mark(room: Room, n: number) {
  if (demo) return local.markDemo(room.code, room.round, n)
  // The server serializes a mark by round, player and number. Retrying a tap
  // is safe even when the response to a successful first request was lost.
  const args = { p_code: room.code, p_round: room.round, p_number: n }
  try {
    return await rpc(false, 'mark', args, 4500)
  } catch (e) {
    if (
      !(e instanceof Error) ||
      !/timeout|abort|network|failed to fetch|fetch failed|load failed|まだこの数字は開けられません/i.test(
        e.message,
      )
    )
      throw e
    await new Promise((resolve) => setTimeout(resolve, 650))
    return rpc(false, 'mark', args, 8000)
  }
}
export async function award(room: Room, id: string, value: boolean) {
  return demo
    ? local.awardDemo(room.code, room.round, id, value)
    : rpc(true, 'award', {
        p_code: room.code,
        p_round: room.round,
        p_id: id,
        p_awarded: value,
      })
}
export async function heartbeat(code: string) {
  return demo
    ? local.heartbeatDemo(code)
    : rpc(false, 'heartbeat', { p_code: code })
}
export async function measureClock(
  host: boolean,
  firstSample?: (offset: number) => void,
) {
  if (demo) return 0
  let best = Infinity
  let offset: number | undefined
  for (let i = 0; i < 3; i++) {
    const start = performance.timeOrigin + performance.now()
    const time = await rpc<number>(host, 'now', {}, 2500).catch(() => null)
    const end = performance.timeOrigin + performance.now()
    if (time === null || !Number.isFinite(time) || end - start >= best) continue
    // Newly joined phones can start an in-progress draw after the first good sample.
    const next = time - (start + end) / 2
    if (offset === undefined) firstSample?.(next)
    best = end - start
    offset = next
  }
  if (offset === undefined)
    throw new Error('サーバー時刻を取得できませんでした。')
  return offset
}
export function subscribe(
  code: string,
  host: boolean,
  onChange: () => void,
  onDraw: (d: Draw) => void,
  onStatus: (ok: boolean) => void,
) {
  if (demo) {
    onStatus(true)
    return local.observeDemo(code, onChange)
  }
  const db = client(host)
  const channel = db.channel(
    'bingo-' + code + '-' + (host ? 'host' : 'player'),
    {
      // Keep the HTTP fallback active until the DB changefeed itself is ready.
      config: { postgres_changes_options: { wait: true } },
    },
  )
  if (host) {
    // The host receives its draw in the RPC response, leaving the fan-out for the phones.
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'winners',
        filter: 'room_code=eq.' + code,
      },
      onChange,
    )
  } else {
    channel
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'draws',
          filter: 'room_code=eq.' + code,
        },
        (e) => onDraw(e.new as Draw),
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rooms',
          filter: 'code=eq.' + code,
        },
        onChange,
      )
  }
  channel.subscribe((status) => onStatus(status === 'SUBSCRIBED'))
  return () => {
    void db.removeChannel(channel)
  }
}
export const appendDraw = (s: Snapshot, d: Draw) => ({
  ...s,
  draws: mergeDraw(s.draws, d, s.room),
})
// A snapshot read can start just before a Realtime event arrives, including one
// with a missing predecessor. Keep the newer tail while filling holes from SQL.
export function reconcileSnapshot(previous: Snapshot, incoming: Snapshot) {
  if (incoming.room.round < previous.room.round) return previous
  if (incoming.room.round > previous.room.round) return incoming
  const tail = previous.draws.filter((d) => d.idx > incoming.draws.length)
  return tail.length
    ? { ...incoming, draws: [...incoming.draws, ...tail] }
    : incoming
}
export function joinUrl(code: string) {
  const u = new URL(location.href)
  u.searchParams.delete('player')
  u.hash = '/room/' + code
  return u.toString()
}

export function head(code: string, host: boolean) {
  return rpc<{ round: number; status: Room['status']; idx: number } | null>(
    host,
    'head',
    { p_code: code },
  )
}
