export type Status = 'waiting' | 'playing' | 'paused' | 'ended'
export type Action = 'start' | 'pause' | 'resume' | 'end' | 'reset'
export interface Room {
  code: string
  name: string
  status: Status
  round: number
}
export interface Player {
  id: string
  nickname: string
  card: number[]
  marks: number[]
  reach: number
  lines: number
  seen_at: string
}
export interface Draw {
  room_code: string
  round: number
  idx: number
  number: number
  start_at: number
  duration: number
  seed: number
}
export interface Winner {
  participant_id: string
  rank: number
  awarded: boolean
}
export interface Snapshot {
  room: Room
  players: Player[]
  draws: Draw[]
  winners: Winner[]
}

export const balls = Array.from({ length: 75 }, (_, i) => i + 1)
export function letter(n: number) {
  return 'BINGO'[Math.floor((n - 1) / 15)]
}
// Only the announcement is personal. The host has no card of their own.
export function drawAnnouncement(n: number, card?: readonly number[]) {
  if (card && !card.includes(n)) return '残念！'
  return `${letter(n)}列の ${n} 番！`
}

export function cardHint(n: number, player: Pick<Player, 'card' | 'marks'>) {
  if (!player.card.includes(n)) return `残念！ ${n}番はカードにありません。`
  if (player.marks.includes(n)) return `${n}番を開けました！`
  return `${letter(n)}列の ${n} 番をタップ！`
}
export function shuffled<T>(list: T[]): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
export function newCard() {
  const columns = Array.from({ length: 5 }, (_, c) =>
    shuffled(balls.slice(c * 15, c * 15 + 15)),
  )
  return Array.from({ length: 25 }, (_, i) =>
    i === 12 ? 0 : columns[i % 5][Math.floor(i / 5)],
  )
}
const five = [0, 1, 2, 3, 4]
export const lines = [
  ...five.map((r) => five.map((c) => r * 5 + c)),
  ...five.map((c) => five.map((r) => r * 5 + c)),
  five.map((i) => i * 6),
  five.map((i) => 4 + i * 4),
]
export function evaluate(card: number[], marks: number[]) {
  const counts = lines.map(
    (line) => line.filter((i) => marks.includes(card[i])).length,
  )
  return {
    reach: counts.filter((n) => n === 4).length,
    lines: counts.filter((n) => n === 5).length,
    near: new Set(lines.filter((_, i) => counts[i] === 4).flat()),
  }
}
export function mergeDraw(draws: Draw[], next: Draw, room: Room) {
  if (
    next.round !== room.round ||
    next.room_code !== room.code ||
    draws.some((d) => d.idx === next.idx)
  )
    return draws
  return [...draws, next].sort((a, b) => a.idx - b.idx)
}
export function drawPhase(d: Draw, now: number) {
  const elapsed = now - d.start_at
  if (elapsed < 0) return 'pending'
  if (elapsed >= d.duration) return 'done'
  return elapsed < d.duration * 0.65 ? 'spinning' : 'reveal'
}
// Identical elapsed time maps to an identical decelerating sequence on every phone.
export function roulette(d: Draw, now: number) {
  if (drawPhase(d, now) !== 'spinning') return d.number
  const t = (now - d.start_at) / (d.duration * 0.65)
  const tick = Math.floor(34 * (1 - (1 - t) ** 2))
  let hash = Math.imul((tick + 1) ^ d.seed, 0x45d9f3b)
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b)
  return (((hash ^ (hash >>> 16)) >>> 0) % 75) + 1
}
export const statusText: Record<Status, string> = {
  waiting: '開始待ち',
  playing: 'ゲーム中',
  paused: '一時停止中',
  ended: '終了',
}
export const testSlot =
  import.meta.env.DEV && typeof location !== 'undefined'
    ? new URLSearchParams(location.search).get('player') || 'default'
    : 'default'
