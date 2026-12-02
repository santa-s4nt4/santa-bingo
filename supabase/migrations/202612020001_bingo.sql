begin;
create schema if not exists bingo_private;
revoke all on schema bingo_private from public, anon, authenticated;

create table bingo_private.hosts (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on bingo_private.hosts from public, anon, authenticated;
alter table bingo_private.hosts enable row level security;
create table public.rooms (
  code text primary key,
  owner_id uuid not null references auth.users(id),
  name text not null check (length(name) between 1 and 40),
  status text not null default 'waiting' check (status in ('waiting','playing','paused','ended')),
  round integer not null default 1,
  created_at timestamptz not null default now()
);
create table public.participants (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.rooms(code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (length(nickname) between 1 and 20),
  card smallint[] not null check (cardinality(card) = 25 and card[13] = 0),
  marks smallint[] not null default '{0}',
  reach integer not null default 0,
  lines integer not null default 0,
  seen_at timestamptz not null default now(),
  unique(room_code,user_id)
);
create table public.draws (
  room_code text not null references public.rooms(code) on delete cascade,
  round integer not null, idx integer not null check(idx between 1 and 75),
  number integer not null check(number between 1 and 75),
  start_at bigint not null, duration integer not null default 3800, seed integer not null,
  primary key(room_code,round,idx), unique(room_code,round,number)
);
create table public.winners (
  room_code text not null references public.rooms(code) on delete cascade,
  round integer not null, participant_id uuid not null references public.participants(id),
  rank integer not null, awarded boolean not null default false,
  won_at timestamptz not null default clock_timestamp(),
  primary key(room_code, round, participant_id), unique(room_code,round,rank)
);

create function bingo_private.host_of(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.rooms r join bingo_private.hosts h on h.user_id=r.owner_id
               where r.code=p_code and r.owner_id=auth.uid())
$$;
create function bingo_private.member_of(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.participants where room_code=p_code and user_id=auth.uid())
$$;

alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table public.draws enable row level security;
alter table public.winners enable row level security;
revoke all on public.rooms,public.participants,public.draws,public.winners from public,anon,authenticated;
grant select on public.rooms,public.participants,public.draws,public.winners to authenticated;
create policy room_read on public.rooms for select to authenticated using (bingo_private.host_of(code) or bingo_private.member_of(code));
create policy player_read on public.participants for select to authenticated using (user_id=auth.uid() or bingo_private.host_of(room_code));
create policy draw_read on public.draws for select to authenticated using (bingo_private.host_of(room_code) or bingo_private.member_of(room_code));
create policy winner_read on public.winners for select to authenticated using (
 bingo_private.host_of(room_code) or exists(select 1 from public.participants p where p.id=participant_id and p.user_id=auth.uid())
);

create function bingo_private.new_card() returns smallint[] language sql volatile set search_path='' as $$
 with balls as (
   select c, n, row_number() over (partition by c order by random()) as r
   from generate_series(0,4) c cross join lateral generate_series(15*c+1,15*c+15) n
 )
 select array_agg((case when c=2 and r=3 then 0 else n end)::smallint order by r,c)
 from balls where r<=5
$$;
create function public.bingo_now() returns bigint language sql volatile set search_path='' as $$
 select floor(extract(epoch from clock_timestamp())*1000)::bigint
$$;
create function public.bingo_is_host() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from bingo_private.hosts where user_id=auth.uid())
$$;
create function public.bingo_create(p_name text) returns text language plpgsql security definer set search_path='' as $$
declare c text;
begin
 if not public.bingo_is_host() then raise exception '司会者の権限が必要です。'; end if;
 if nullif(btrim(p_name),'') is null or length(btrim(p_name))>40 then raise exception 'ルーム名は1〜40文字です。'; end if;
 loop
   c:=upper(left(replace(gen_random_uuid()::text,'-',''),8));
   insert into public.rooms(code,owner_id,name) values(c,auth.uid(),btrim(p_name)) on conflict do nothing;
   exit when found;
 end loop;
 return c;
end $$;
create function public.bingo_join(p_code text,p_nickname text) returns uuid language plpgsql security definer set search_path='' as $$
declare r public.rooms; pid uuid;
begin
 if auth.uid() is null then raise exception '認証が必要です。'; end if;
 select * into r from public.rooms where code=p_code for share;
 if not found then raise exception 'ルームが見つかりません。コードを確認してください。'; end if;
 select id into pid from public.participants where room_code=p_code and user_id=auth.uid();
 if found then return pid; end if;
 if r.status='ended' then raise exception 'このゲームは終了しました。'; end if;
 if nullif(btrim(p_nickname),'') is null or length(btrim(p_nickname))>20 then raise exception 'ニックネームは1〜20文字です。'; end if;
 insert into public.participants(room_code,user_id,nickname,card) values(p_code,auth.uid(),btrim(p_nickname),bingo_private.new_card())
 on conflict (room_code,user_id) do update set seen_at=now() returning id into pid;
 return pid;
end $$;
create function public.bingo_state(p_code text,p_round integer,p_action text) returns void language plpgsql security definer set search_path='' as $$
declare r public.rooms; s text;
begin
 if not bingo_private.host_of(p_code) then raise exception '司会者の権限が必要です。'; end if;
 select * into strict r from public.rooms where code=p_code for update;
 if p_round is distinct from r.round then raise exception 'ゲームが更新されました。'; end if;
 if p_action='reset' then
   update public.participants set card=bingo_private.new_card(), marks='{0}',reach=0,lines=0 where room_code=p_code;
   update public.rooms set round=round+1,status='waiting' where code=p_code;
   return;
 end if;
 s:=case when p_action='start' and r.status='waiting' then 'playing'
         when p_action='pause' and r.status='playing' then 'paused'
         when p_action='resume' and r.status='paused' then 'playing'
         when p_action='end' and r.status<>'ended' then 'ended' end;
 if s is null then raise exception '現在の状態では操作できません。'; end if;
 update public.rooms set status=s where code=p_code;
end $$;

create function public.bingo_draw(p_code text,p_round integer,p_expected integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.rooms; last_draw public.draws; result public.draws; next_ball integer; t bigint;
begin
 if not bingo_private.host_of(p_code) then raise exception '司会者の権限が必要です。'; end if;
 select * into strict r from public.rooms where code=p_code for update;
 if p_round is distinct from r.round or r.status<>'playing' then raise exception '抽選できる状態ではありません。'; end if;
 select * into last_draw from public.draws where room_code=p_code and round=r.round order by idx desc limit 1;
 t:=public.bingo_now();
 if p_expected is distinct from coalesce(last_draw.idx,0) then raise exception '抽選履歴を更新しました。'; end if;
 if t < last_draw.start_at+last_draw.duration then raise exception '抽選演出中です。'; end if;
 select n into next_ball from generate_series(1,75) n where not exists (
   select 1 from public.draws d where d.room_code=p_code and d.round=r.round and d.number=n
 ) order by random() limit 1;
 if not found then raise exception 'すべての数字を抽選しました。'; end if;
 insert into public.draws(room_code,round,idx,number,start_at,seed)
 values(p_code,r.round,p_expected+1,next_ball,t+1800,floor(random()*2147483647)::integer) returning * into result;
 return to_jsonb(result);
end $$;

create function public.bingo_mark(p_code text,p_round integer,p_number integer) returns void
language plpgsql security definer set search_path='' as $$
declare r public.rooms; p public.participants; hits smallint[]; n_reach int; n_lines int;
begin
 if not bingo_private.member_of(p_code) then raise exception '参加者の認証が必要です。'; end if;
 -- Serialize marks with reset, draw, and first-bingo ranking inside this room.
 select * into strict r from public.rooms where code=p_code for update;
 select * into strict p from public.participants where room_code=p_code and user_id=auth.uid();
 if p_round is distinct from r.round then raise exception '新しいカードに更新してください。'; end if;
 if p_number=any(p.marks) then return; end if;
 if r.status not in ('playing','paused') or not(p_number=any(p.card)) or not exists (
   select 1 from public.draws where room_code=p_code and round=r.round and number=p_number
     and start_at+duration<=public.bingo_now()
 ) then raise exception 'まだこの数字は開けられません。'; end if;
 hits:=array_append(p.marks,p_number::smallint);
 with counts as (
   select l, count(*) filter(where p.card[1+case when l<5 then l*5+i when l<10 then i*5+l-5 when l=10 then i*6 else 4+i*4 end]=any(hits)) as cnt
   from generate_series(0,11) l cross join generate_series(0,4) i group by l
 )
 select count(*) filter(where cnt=4),count(*) filter(where cnt=5) into n_reach,n_lines from counts;
 update public.participants set marks=hits,reach=n_reach,lines=n_lines,seen_at=now() where id=p.id;
 if n_lines>0 and p.lines=0 then
   insert into public.winners(room_code,round,participant_id,rank)
   select p_code,r.round,p.id,coalesce(max(rank),0)+1 from public.winners where room_code=p_code and round=r.round;
 end if;
end $$;
create function public.bingo_award(p_code text,p_round integer,p_id uuid,p_awarded boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not bingo_private.host_of(p_code) then raise exception '司会者の権限が必要です。'; end if;
 perform 1 from public.rooms where code=p_code and round=p_round for share;
 if not found then raise exception 'ゲームが更新されました。'; end if;
 update public.winners set awarded=p_awarded where room_code=p_code and round=p_round and participant_id=p_id;
 if not found then raise exception '成立記録が見つかりません。'; end if;
end $$;
create function public.bingo_heartbeat(p_code text) returns void language sql security definer set search_path='' as $$
 update public.participants set seen_at=clock_timestamp() where user_id=auth.uid() and room_code=p_code
$$;

-- One MVCC snapshot, scoped by RLS. Keep player data out of Realtime.
create function public.bingo_head(p_code text) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('round',r.round,'status',r.status,'idx',coalesce((
   select max(idx) from public.draws d where d.room_code=r.code and d.round=r.round
 ),0)) from public.rooms r where r.code=p_code
$$;
create function public.bingo_snapshot(p_code text) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('room',to_jsonb(r),
   'players',coalesce((select jsonb_agg(to_jsonb(p)-'user_id') from public.participants p where p.room_code=r.code),'[]'::jsonb),
   'draws',coalesce((select jsonb_agg(to_jsonb(d) order by idx) from public.draws d where d.room_code=r.code and d.round=r.round),'[]'::jsonb),
   'winners',coalesce((select jsonb_agg(to_jsonb(w) order by rank) from public.winners w where w.room_code=r.code and w.round=r.round),'[]'::jsonb)
 ) from public.rooms r where r.code=p_code
$$;

revoke all on all functions in schema bingo_private from public,anon,authenticated;
grant usage on schema bingo_private to authenticated;
grant execute on function bingo_private.host_of(text),bingo_private.member_of(text) to authenticated;
do $$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and left(proname,6)='bingo_' loop
   execute format('revoke all on function %s from public,anon,authenticated',f);
   execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
alter publication supabase_realtime add table public.rooms, public.draws, public.winners;
notify pgrst, 'reload schema';
commit;
