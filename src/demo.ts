import { createStore, get, set, update, values } from 'idb-keyval'
import {
  balls,
  evaluate,
  newCard,
  shuffled,
  type Action,
  type Draw,
  type Player,
  type Room,
  type Snapshot,
  testSlot,
} from './game'

const prefix = 'santa.demo.v1.'
export const demoCode = 'SANTA75'
const rooms = createStore('santa-bingo-demo', 'rooms')
const changeKey = (code: string) => prefix + 'change.' + code
const legacyPrefix = prefix + 'room.'
const presenceKey = (code: string) => prefix + 'presence.' + code + '.'
const playerKey = prefix + 'player.' + testSlot
export function demoId() {
  let id = localStorage.getItem(playerKey)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(playerKey, id)
  }
  return id
}
// Rooms created before IndexedDB are imported on their first update.
function legacyRoom(code: string): Snapshot | null {
  const raw = localStorage.getItem(legacyPrefix + code)
  return raw ? JSON.parse(raw) : null
}
export async function readDemo(code: string): Promise<Snapshot | null> {
  const state = (await get<Snapshot>(code, rooms)) ?? legacyRoom(code)
  if (!state) return null
  for (const p of state.players) {
    const seen = localStorage.getItem(presenceKey(code) + p.id)
    if (seen && seen > p.seen_at) p.seen_at = seen
  }
  return state
}
function notify(code: string) {
  localStorage.setItem(changeKey(code), crypto.randomUUID())
  window.dispatchEvent(new CustomEvent('bingo-demo', { detail: code }))
}
function empty(code: string, name: string): Snapshot {
  return {
    room: { code, name, status: 'waiting', round: 1 },
    draws: [],
    players: [],
    winners: [],
  }
}
export async function ensureDemo() {
  await update<Snapshot>(
    demoCode,
    (current) => {
      const existing = current ?? legacyRoom(demoCode)
      if (existing) return existing
      const s = empty(demoCode, 'さんたの忘年会')
      s.room.status = 'playing'
      s.draws = shuffled(balls)
        .slice(0, 8)
        .map((number, i) => ({
          room_code: demoCode,
          round: 1,
          idx: i + 1,
          number,
          start_at: Date.now() - (9 - i) * 6500,
          duration: 3800,
          seed: i + 1,
        }))
      return s
    },
    rooms,
  )
}
async function edit<T>(code: string, fn: (s: Snapshot) => T) {
  // Read and commit inside one transaction. Tabs can receive localStorage
  // events too late to safely use a cached snapshot for a read-modify-write.
  let result!: T
  await update<Snapshot>(
    code,
    (current) => {
      const s = current ?? legacyRoom(code)
      if (!s)
        throw new Error('ルームが見つかりません。コードを確認してください。')
      result = fn(s)
      return s
    },
    rooms,
  )
  notify(code)
  return result
}
export async function demoRooms(): Promise<Room[]> {
  const list = (await values<Snapshot>(rooms)).map((s) => s.room)
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(legacyPrefix)) continue
    const code = key.slice(legacyPrefix.length)
    if (list.some((room) => room.code === code)) continue
    const legacy = legacyRoom(code)
    if (legacy) list.push(legacy.room)
  }
  return list
}
export async function createDemo(name: string) {
  const code = crypto.randomUUID().slice(0, 8).toUpperCase()
  await set(code, empty(code, name), rooms)
  notify(code)
  return code
}
function player(id: string, nickname: string): Player {
  return {
    id,
    nickname,
    card: newCard(),
    marks: [0],
    reach: 0,
    lines: 0,
    seen_at: new Date().toISOString(),
  }
}
export async function joinDemo(code: string, nickname: string) {
  return edit(code, (s) => {
    const id = demoId()
    if (s.players.some((p) => p.id === id)) return id
    if (s.room.status === 'ended') throw new Error('このゲームは終了しました。')
    s.players.push(player(id, nickname))
    return id
  })
}
export function addDemoPlayers(code: string) {
  return edit(code, (s) => {
    const count = s.players.length
    for (let i = 0; i < 5; i++)
      s.players.push({
        ...player(crypto.randomUUID(), 'テスト参加者 ' + (count + i + 1)),
        seen_at: new Date(0).toISOString(),
      })
  })
}
function checkRound(s: Snapshot, round: number) {
  if (s.room.round !== round)
    throw new Error('新しいゲームに更新してください。')
}
export async function demoAction(code: string, round: number, action: Action) {
  return edit(code, (s) => {
    checkRound(s, round)
    const status = s.room.status
    if (action === 'reset') {
      s.room.round++
      s.room.status = 'waiting'
      s.players = s.players.map((p) => ({
        ...player(p.id, p.nickname),
        seen_at: p.seen_at,
      }))
      s.draws = []
      s.winners = []
    } else if (
      (action === 'start' && status === 'waiting') ||
      (action === 'resume' && status === 'paused')
    )
      s.room.status = 'playing'
    else if (action === 'pause' && status === 'playing')
      s.room.status = 'paused'
    else if (action === 'end' && status !== 'ended') s.room.status = 'ended'
    else throw new Error('現在の状態では操作できません。')
  })
}
export function drawDemo(code: string, round: number, expected: number) {
  return edit(code, (s) => {
    checkRound(s, round)
    const last = s.draws.at(-1)
    if (
      s.room.status !== 'playing' ||
      s.draws.length !== expected ||
      (last && Date.now() < last.start_at + last.duration)
    )
      throw new Error('抽選できる状態ではありません。')
    const number = shuffled(
      balls.filter((n) => !s.draws.some((d) => d.number === n)),
    )[0]
    if (!number) throw new Error('すべての数字を抽選しました。')
    const d: Draw = {
      room_code: code,
      round,
      idx: expected + 1,
      number,
      start_at: Date.now() + 1800,
      duration: 3800,
      seed: Math.floor(Math.random() * 2147483647),
    }
    s.draws.push(d)
    return d
  })
}
export function markDemo(code: string, round: number, number: number) {
  return edit(code, (s) => {
    checkRound(s, round)
    const p = s.players.find((p) => p.id === demoId())
    if (
      !p ||
      !p.card.includes(number) ||
      !['playing', 'paused'].includes(s.room.status) ||
      !s.draws.some(
        (d) => d.number === number && Date.now() >= d.start_at + d.duration,
      )
    )
      throw new Error('まだこの数字は開けられません。')
    if (p.marks.includes(number)) return
    p.marks.push(number)
    const score = evaluate(p.card, p.marks)
    p.lines = score.lines
    p.reach = score.reach
    if (p.lines && !s.winners.some((w) => w.participant_id === p.id))
      s.winners.push({
        participant_id: p.id,
        rank: s.winners.length + 1,
        awarded: false,
      })
  })
}
export function awardDemo(
  code: string,
  round: number,
  id: string,
  awarded: boolean,
) {
  return edit(code, (s) => {
    checkRound(s, round)
    const w = s.winners.find((w) => w.participant_id === id)
    if (w) w.awarded = awarded
  })
}
export function heartbeatDemo(code: string) {
  // Another tab may still be delivering a join event. Never write a cached
  // copy of the whole game just to record one participant's last activity.
  localStorage.setItem(presenceKey(code) + demoId(), new Date().toISOString())
}
export function observeDemo(code: string, change: () => void) {
  const storage = (e: StorageEvent) => {
    if (e.key === changeKey(code) || e.key?.startsWith(presenceKey(code)))
      change()
  }
  const custom = (e: Event) => {
    if ((e as CustomEvent).detail === code) change()
  }
  window.addEventListener('storage', storage)
  window.addEventListener('bingo-demo', custom)
  return () => {
    window.removeEventListener('storage', storage)
    window.removeEventListener('bingo-demo', custom)
  }
}
