import { expect, it } from 'vitest'
import { balls } from '../src/game'
import { profileFact } from '../src/profileFacts'

const roundFacts = (round: number) =>
  balls.map((idx) => profileFact({ round, idx }))

it('75球すべてに別の一言があり、途中復帰しても同じ一言を表示する', () => {
  const facts = roundFacts(1)
  expect(new Set(facts).size).toBe(balls.length)
  for (const fact of facts) expect(fact).toMatch(/\S/)
  expect(roundFacts(1)).toEqual(facts)
})

it('抽選中の自己紹介は学校名を指定どおりに書き、賞や期数を出さない', () => {
  const facts = roundFacts(1)
  const profile = facts.join('\n')
  expect(profile).toContain('慶應SFC')
  expect(profile).toContain('情報科学芸術大学院大学(IAMAS)')
  expect(profile).not.toMatch(/環境情報学部|賞|入選|佳作|採択|期生/)
  for (const fact of facts) {
    if (fact.includes('IAMAS')) {
      expect(fact).toContain('情報科学芸術大学院大学(IAMAS)')
    }
  }
})

it('次のゲームでは同じ75の一言を別の位置から始める', () => {
  const first = roundFacts(1)
  const second = roundFacts(2)
  expect(second[0]).not.toBe(first[0])
  expect(new Set(second)).toEqual(new Set(first))
})
