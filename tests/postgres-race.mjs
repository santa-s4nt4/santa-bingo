// Dedicated empty test database. Uses independent psql sessions for real row-lock contention.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
const exec = promisify(execFile)
const pg = async (...args) =>
  (
    await exec('psql', ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1', ...args], {
      timeout: 30000,
    })
  ).stdout.trim()
const sql = (query) => pg('-c', query)
assert(
  process.env.PGDATABASE?.startsWith('santa_race_'),
  'Use a fresh PGDATABASE named santa_race_…',
)
assert.equal(
  await sql("select count(*) from pg_tables where schemaname='public'"),
  '0',
)
await sql(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
 grant usage on schema auth to authenticated;
 create publication supabase_realtime;`)
await pg(
  '-f',
  fileURLToPath(
    new URL('../supabase/migrations/202612020001_bingo.sql', import.meta.url),
  ),
)
const host = randomUUID(),
  players = Array.from({ length: 100 }, () => randomUUID())
await sql(`insert into auth.users values ${[host, ...players].map((id) => `('${id}')`).join(',')};
 insert into bingo_private.hosts values ('${host}')`)
const userSql = (uid, q) =>
  sql(`set role authenticated;set "request.jwt.claim.sub"='${uid}';${q}`)
const room = await userSql(host, "select bingo_create('競合試験')")
assert.match(room, /^[0-9A-F]{8}$/)
await userSql(host, `select bingo_state('${room}',1,'start')`)
const drawCalls = await Promise.allSettled(
  Array.from({ length: 24 }, () =>
    userSql(host, `select bingo_draw('${room}',1,0)`),
  ),
)
assert.equal(drawCalls.filter((c) => c.status === 'fulfilled').length, 1)
for (const c of drawCalls)
  if (c.status === 'rejected') assert.match(c.reason.stderr, /抽選履歴/)
assert.equal(await sql('select count(*) from draws'), '1')
console.log('24 concurrent draw requests produced one result.')

for (let i = 0; i < players.length; i += 25)
  await Promise.all(
    players
      .slice(i, i + 25)
      .map((id) =>
        userSql(id, `select bingo_join('${room}','${id.slice(0, 8)}')`),
      ),
  )

// Build an identical near-bingo fixture so everyone claims the same just-confirmed ball.
await sql(`delete from public.draws where room_code='${room}';
 update public.participants set card=array[1,16,31,46,61,2,17,32,47,62,3,18,0,48,63,4,19,34,49,64,5,20,35,50,65],marks='{0,1,16,31,46}',reach=1;
 insert into public.draws(room_code,round,idx,number,start_at,seed)
 select '${room}',1,i,n,0,i from unnest(array[1,16,31,46,61]) with ordinality as t(n,i);`)
for (let i = 0; i < players.length; i += 25)
  await Promise.all(
    players
      .slice(i, i + 25)
      .map((id) => userSql(id, `select bingo_mark('${room}',1,61)`)),
  )
assert.equal(
  await sql(
    "select concat_ws(',',count(*),min(rank),max(rank),count(distinct rank)) from winners",
  ),
  '100,1,100,100',
)
console.log(
  '100 participants marked under contention in groups of 25. Winner ranks 1–100 are unique.',
)
