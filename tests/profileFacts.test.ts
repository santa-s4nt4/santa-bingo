import { expect, it } from 'vitest'
import { balls } from '../src/game'
import { profileFact } from '../src/profileFacts'

const roundFacts = (round: number) =>
  balls.map((idx) => profileFact({ round, idx }))

it('75球すべてに別の一言があり、途中復帰しても同じ一言を表示する', () => {
  const facts = roundFacts(1)
  expect(new Set(facts).size).toBe(balls.length)
  for (const fact of facts) expect(fact).toMatch(/\S/)
  expect(facts.join('')).toContain('Googleマップ')
  expect(facts.join('')).toContain('MUTEK.JP')
  expect(roundFacts(1)).toEqual(facts)
})

it('次のゲームでは同じ75の一言を別の位置から始める', () => {
  const first = roundFacts(1)
  const second = roundFacts(2)
  expect(second[0]).not.toBe(first[0])
  expect(new Set(second)).toEqual(new Set(first))
})
