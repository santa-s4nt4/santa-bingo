import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import type { Player, Snapshot } from '../src/game'

const owner = '00000000-0000-4000-a000-000000000001'
const alice = '00000000-0000-4000-a000-000000000002'
const bob = '00000000-0000-4000-a000-000000000003'
const other = '00000000-0000-4000-a000-000000000004'
let db: PGlite, code: string, another: string, a: Player, b: Player
async function as(uid: string) {
  await db.exec('reset role; set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
}
async function one<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ v: T }>(sql, args)
  return rows[0].v
}
const state = () => one<Snapshot>('select bingo_snapshot($1) v', [code])
async function root(sql: string, args: unknown[] = []) {
  await db.exec('reset role')
  await db.query(sql, args)
}
describe.sequential('PostgreSQL migration / RPC / RLS', () => {
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create role anon; create role authenticated;create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated;create publication supabase_realtime;`)
    await db.exec(
      readFileSync(
        new URL(
          '../supabase/migrations/202612020001_bingo.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    for (const uid of [owner, alice, bob, other])
      await db.query('insert into auth.users values ($1)', [uid])
    await db.query('insert into bingo_private.hosts values ($1),($2)', [
      owner,
      other,
    ])
    await as(owner)
    code = await one('select bingo_create($1) v', ['忘年会'])
    await as(other)
    another = await one('select bingo_create($1) v', ['別会場'])
  })
  afterAll(() => db?.close())
  it('匿名参加者は司会操作や直接更新ができず、別ルームは非公開', async () => {
    await as(alice)
    expect(await state()).toBeNull()
    await expect(db.query("select bingo_create('test')")).rejects.toThrow(
      '司会者',
    )
    await expect(db.query('select bingo_draw($1,1,0)', [code])).rejects.toThrow(
      '司会者',
    )
    await expect(db.query("update rooms set status='playing'")).rejects.toThrow(
      'permission denied',
    )
    await expect(
      db.query('insert into bingo_private.hosts values ($1)', [alice]),
    ).rejects.toThrow('permission denied')
    await as(other)
    expect(await state()).toBeNull()
    await expect(
      db.query("select bingo_state($1,1,'start')", [code]),
    ).rejects.toThrow('司会者')
  })
  it('再参加で同じIDとカードを取得し、参加者は自分の情報だけを取得する', async () => {
    await as(alice)
    const id = await one('select bingo_join($1,$2) v', [code, 'アリス'])
    a = (await state()).players[0]
    expect(new Set(a.card).size).toBe(25)
    expect(a.card[12]).toBe(0)
    a.card.forEach((n, i) => {
      if (i !== 12) {
        expect(n).toBeGreaterThan((i % 5) * 15)
        expect(n).toBeLessThanOrEqual(((i % 5) + 1) * 15)
      }
    })
    expect(await one('select bingo_join($1,$2) v', [code, '再訪'])).toBe(id)
    expect((await state()).players[0].card).toEqual(a.card)
    await as(bob)
    await db.query('select bingo_join($1,$2)', [code, 'ボブ'])
    b = (await state()).players[0]
    expect(b.card).not.toEqual(a.card)
    expect((await state()).players).toHaveLength(1)
    expect(await one('select bingo_snapshot($1) v', [another])).toBeNull()
    await expect(
      db.query("update participants set marks='{0,1}' where id=$1", [a.id]),
    ).rejects.toThrow('permission denied')
    await as(owner)
    expect((await state()).players).toHaveLength(2)
  })
  it('二重抽選・演出中の追加抽選と早押しを拒否し、75球を重複なく保存する', async () => {
    await as(owner)
    await db.query("select bingo_state($1,1,'start')", [code])
    await db.query('select bingo_draw($1,1,0)', [code])
    const first = (await state()).draws[0]
    await expect(db.query('select bingo_draw($1,1,0)', [code])).rejects.toThrow(
      '抽選履歴',
    )
    await expect(db.query('select bingo_draw($1,1,1)', [code])).rejects.toThrow(
      '演出中',
    )
    // Set a known on-card ball while keeping the actual RPC's future reveal timestamp.
    await root('update draws set number=$1 where room_code=$2', [
      a.card[0],
      code,
    ])
    await as(alice)
    await expect(
      db.query('select bingo_mark($1,1,$2)', [code, a.card[0]]),
    ).rejects.toThrow('まだ')
    expect(first.start_at).toBeGreaterThan(0)
    for (let i = 1; i < 75; i++) {
      await root('update draws set start_at=0 where room_code=$1 and idx=$2', [
        code,
        i,
      ])
      await as(owner)
      await db.query('select bingo_draw($1,1,$2)', [code, i])
    }
    await root('update draws set start_at=0 where room_code=$1', [code])
    await as(owner)
    expect(new Set((await state()).draws.map((d) => d.number)).size).toBe(75)
    await expect(
      db.query('select bingo_draw($1,1,75)', [code]),
    ).rejects.toThrow('すべて')
  })
  it('タップを再送しても二重計上せず、サーバーでリーチ・成立順・景品を確定する', async () => {
    for (const [uid, player] of [
      [alice, a],
      [bob, b],
    ] as const) {
      await as(uid)
      for (const n of player.card.slice(0, 4))
        await db.query('select bingo_mark($1,1,$2)', [code, n])
      expect((await state()).players[0].reach).toBeGreaterThan(0)
      for (let i = 0; i < 2; i++)
        await db.query('select bingo_mark($1,1,$2)', [code, player.card[4]])
      const s = await state()
      expect(s.players[0].lines).toBe(1)
      expect(s.winners).toHaveLength(1)
    }
    await expect(
      db.query('select bingo_award($1,1,$2,true)', [code, b.id]),
    ).rejects.toThrow('司会者')
    await as(owner)
    expect((await state()).winners.map((w) => w.rank)).toEqual([1, 2])
    await db.query('select bingo_award($1,1,$2,true)', [code, b.id])
    expect((await state()).winners[1].awarded).toBe(true)
  })
  it('停止・再開・終了・リセットを復元し、旧ラウンドの要求を拒否する', async () => {
    await as(owner)
    for (const [action, status] of [
      ['pause', 'paused'],
      ['resume', 'playing'],
      ['end', 'ended'],
      ['reset', 'waiting'],
    ]) {
      await db.query('select bingo_state($1,1,$2)', [code, action])
      expect((await state()).room.status).toBe(status)
    }
    const s = await state()
    expect(s.room.round).toBe(2)
    expect(s.draws).toEqual([])
    expect(s.winners).toEqual([])
    await as(alice)
    const me = (await state()).players[0]
    expect(me.id).toBe(a.id)
    expect(me.card).not.toEqual(a.card)
    expect(me.marks).toEqual([0])
    await expect(
      db.query('select bingo_mark($1,1,$2)', [code, a.card[0]]),
    ).rejects.toThrow('新しいカード')
  })
})
