import { expect, it } from 'vitest'
import { balls } from '../src/game'
import { profileFact } from '../src/profileFacts'

const roundLines = (round: number) =>
  balls.map((idx) => profileFact({ round, idx }))

it('全75球で異なる自己紹介文だけを表示し、途中復帰しても変わらない', () => {
  const lines = roundLines(1)
  expect(new Set(lines).size).toBe(balls.length)
  for (const line of lines) {
    expect(line).toMatch(/\S/)
    expect(line).not.toMatch(/[?？]|お題|質問/)
  }
  expect(roundLines(1)).toEqual(lines)
})

it('身近な話題と学校名を入れ、同じエピソードは1球にまとめる', () => {
  const facts = roundLines(1)
  for (const topic of [
    'カレー',
    '自転車',
    'ToLOVEる',
    '金魚',
    'オペラ',
    'Perfume',
    'ソニー',
    'プラレール',
    '慶應SFC',
    '情報科学芸術大学院大学(IAMAS)',
  ]) {
    expect(
      facts.filter((text) => text.includes(topic)),
      topic,
    ).toHaveLength(1)
  }
  expect(facts.join('\n')).not.toMatch(/環境情報学部|賞|入選|佳作|採択|期生/)
})

it('次のゲームでは同じ75の一言を別の位置から始める', () => {
  const first = roundLines(1)
  const second = roundLines(2)
  expect(second[0]).not.toEqual(first[0])
  expect(new Set(second)).toEqual(new Set(first))
})
