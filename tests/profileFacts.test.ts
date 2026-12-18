import { expect, it } from 'vitest'
import { balls } from '../src/game'
import { profileLine } from '../src/profileFacts'

const roundLines = (round: number) =>
  balls.map((idx) => profileLine({ round, idx }))

it('75球の自己紹介とお題は重複せず、途中復帰しても変わらない', () => {
  const lines = roundLines(1)
  expect(new Set(lines.map((line) => line.text)).size).toBe(balls.length)
  for (const { text, isQuestion } of lines) {
    expect(text).toMatch(/\S/)
    expect(text.endsWith('？')).toBe(isQuestion)
  }
  expect(roundLines(1)).toEqual(lines)
})

it('お題だけが連続せず、ゲームの開始位置が変わっても間に自己紹介が入る', () => {
  const lines = roundLines(1)
  expect(lines.filter((line) => line.isQuestion)).toHaveLength(35)
  lines.forEach((line, i) => {
    if (line.isQuestion)
      expect(lines[(i + 1) % lines.length].isQuestion).toBe(false)
  })
})

it('身近な話題と学校名を入れ、同じエピソードは1球にまとめる', () => {
  const facts = roundLines(1)
    .filter((line) => !line.isQuestion)
    .map((line) => line.text)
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
