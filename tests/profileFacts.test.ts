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

it('リセット後も入社の動機と2つのアルバイトは序盤に、締めのあいさつは最後に出す', () => {
  const first = roundLines(1)
  expect(first[3]).toBe('好きなことを仕事にしたくて電通へ。')
  expect(first[10]).toContain('クリエーティブピクチャーズでバイト')
  expect(first[21]).toContain('バイトでプログラミング教室の先生')
  expect(first.indexOf('親の勧めでプログラミング教室へ。')).toBe(8)
  const second = roundLines(2)
  expect(second[0]).not.toBe(first[0])
  expect(second[22]).not.toBe(first[22])
  for (const round of [2, 3, 50, 51, 150, 151]) {
    const lines = roundLines(round)
    expect(new Set(lines)).toEqual(new Set(first))
    expect(lines.slice(3, 22)).toEqual(first.slice(3, 22))
    expect(lines.slice(-3)).toEqual(first.slice(-3))
  }
})
