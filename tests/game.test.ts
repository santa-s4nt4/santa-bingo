import { describe, expect, it } from 'vitest'
import {
  drawPhase,
  evaluate,
  lines,
  mergeDraw,
  newCard,
  roulette,
  type Draw,
  type Room,
} from '../src/game'
const room: Room = { code: 'TEST', round: 1, status: 'playing', name: 'test' }
const draw: Draw = {
  room_code: 'TEST',
  round: 1,
  idx: 3,
  number: 14,
  start_at: 10000,
  duration: 3800,
  seed: 425,
}
describe('75球カード', () => {
  it('100枚すべてで列の範囲・重複禁止・中央FREEを満たす', () => {
    const cards = Array.from({ length: 100 }, newCard)
    expect(new Set(cards.map((c) => JSON.stringify(c))).size).toBe(100)
    for (const c of cards) {
      expect(c).toHaveLength(25)
      expect(c[12]).toBe(0)
      expect(new Set(c).size).toBe(25)
      c.forEach((n, i) => {
        if (i !== 12) {
          expect(n).toBeGreaterThan((i % 5) * 15)
          expect(n).toBeLessThanOrEqual((i % 5) * 15 + 15)
        }
      })
    }
  })
  it.each(lines.map((l, i) => [i, l] as const))(
    'ライン %i のリーチとビンゴ',
    (_, indices) => {
      const card = newCard(),
        numbers = indices.map((i) => card[i]).filter(Boolean)
      const marks = [0, ...numbers.slice(0, -1)]
      expect(evaluate(card, marks).lines).toBe(0)
      expect(evaluate(card, marks).reach).toBeGreaterThanOrEqual(1)
      expect(evaluate(card, [...marks, numbers.at(-1)!]).lines).toBe(1)
    },
  )
  it('同時に12ライン成立する', () => {
    const c = newCard()
    expect(evaluate(c, c)).toMatchObject({ lines: 12, reach: 0 })
  })
})
describe('同期再生', () => {
  it('順序逆転を整列し重複・別ルーム・過去ゲームのイベントを除外', () => {
    const history = mergeDraw([draw], { ...draw, idx: 1 }, room)
    expect(history.map((d) => d.idx)).toEqual([1, 3])
    for (const d of [
      draw,
      { ...draw, idx: 2, round: 0 },
      { ...draw, idx: 2, room_code: 'elsewhere' },
    ])
      expect(mergeDraw(history, d, room)).toBe(history)
  })
  it('遅延受信・再接続でも同じ時刻に同じ数字を表示して確定する', () => {
    expect(drawPhase(draw, 9999)).toBe('pending')
    for (const t of [10000, 10200, 11234, 12469]) {
      expect(drawPhase(draw, t)).toBe('spinning')
      expect(roulette({ ...draw }, t)).toBe(roulette(draw, t))
    }
    expect(drawPhase(draw, 12470)).toBe('reveal')
    expect(roulette(draw, 12470)).toBe(14)
    expect(drawPhase(draw, 13800)).toBe('done')
  })
})
