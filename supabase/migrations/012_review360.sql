-- Only the Next server can operate these tables. Never expose the secret key.
create table public.review_cycles (
 id uuid primary key default gen_random_uuid(),
 spec jsonb not null, phase text not null check(phase in ('draft','live','closed','published','archive')),
 created timestamptz not null default now()
);
create table public.review_links (
 token uuid primary key default gen_random_uuid(),
 cycle uuid references public.review_cycles not null, target text not null,
 unique(cycle,target)
);
create table public.review_progress (
 token uuid references public.review_links, actor text, draft jsonb, finished timestamptz,
 primary key(token,actor)
);
create table public.review_votes (
 id uuid primary key default gen_random_uuid(),
 token uuid references public.review_links not null, kind text not null, scores jsonb not null
);
create index review_votes_token on public.review_votes(token);
create table public.review_notes (
 id uuid primary key default gen_random_uuid(),
 token uuid references public.review_links not null, question text not null, body text not null, approved boolean default false
);
create index review_notes_token on public.review_notes(token);
alter table public.review_cycles enable row level security;
alter table public.review_links enable row level security;
alter table public.review_progress enable row level security;
alter table public.review_votes enable row level security;
alter table public.review_notes enable row level security;
revoke all on public.review_cycles,public.review_links,public.review_progress,public.review_votes,public.review_notes from public,anon,authenticated;

create function public.review_store(op text, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
 cid uuid := (p->>'id')::uuid;
 link uuid := (p->>'token')::uuid;
 who text := p->>'actor';
 c review_cycles;
 result jsonb;
begin
 if op='list' then
   select jsonb_agg(to_jsonb(x) || jsonb_build_object('links',(
     select jsonb_object_agg(l.target,jsonb_build_object('token',l.token,
       'progress',(select coalesce(jsonb_object_agg(actor,finished),'{}') from review_progress where token=l.token and actor not like 'guest:%'),
       'guests',(select count(*) from review_progress where token=l.token and actor like 'guest:%' and finished is null),
       'dates',(select coalesce(jsonb_agg(to_char(finished at time zone 'Europe/Moscow','YYYY-MM-DD')),'[]') from review_progress where token=l.token and actor like 'guest:%' and finished is not null)
     )) from review_links l where l.cycle=x.id
   )) order by x.created desc) into result from review_cycles x;
   return coalesce(result,'[]');
 elsif op='get' then
   return (select jsonb_build_object('spec',x.spec,'phase',x.phase,'target',l.target,
     'draft',r.draft,'done',r.finished is not null)
     from review_links l join review_cycles x on l.cycle=x.id
     left join review_progress r on r.token=l.token and r.actor=who where l.token=link);
 elsif op='results' then
   return jsonb_build_object('votes',(select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'scores',scores) order by id),'[]') from review_votes where token=link),
    'notes',(select coalesce(jsonb_agg(to_jsonb(n)-'token' order by id),'[]') from review_notes n where token=link));
 elsif op='create' then
   if cid is null then
     insert into review_cycles(spec,phase) values(p->'spec',p->>'phase') returning id into cid;
   else
     update review_cycles set spec=p->'spec',phase=p->>'phase' where id=cid and phase='draft';
     if not found then raise exception 'changed'; end if;
     delete from review_links where cycle=cid;
   end if;
   insert into review_links(cycle,target) select cid,jsonb_array_elements_text(p->'spec'->'targets');
 elsif op in ('save','send') then
   select x.* into c from review_cycles x join review_links l on l.cycle=x.id where l.token=link for share of x;
   if c.phase is distinct from 'live' or (now() at time zone 'Europe/Moscow')::date not between
      (c.spec->>'start')::date and (c.spec->>'end')::date then raise exception 'closed'; end if;
   insert into review_progress(token,actor,draft,finished) values(link,who,p->'draft',case when op='send' then now() end)
   on conflict(token,actor) do update set draft=excluded.draft,finished=excluded.finished where review_progress.finished is null;
   if not found then raise exception 'duplicate'; end if;
   if op='send' then
     insert into review_votes(token,kind,scores) values(link,p->>'kind',p->'scores');
     insert into review_notes(token,question,body) select link,key,value from jsonb_each_text(p->'notes');
   end if;
   return '{}';
 else
   select * into strict c from review_cycles where id=cid for update;
   if c.phase<>p->>'expected' then raise exception 'changed'; end if;
   if op='moderate' then
     update review_notes set approved=(p->>'approved')::boolean where id=(p->>'note')::uuid and token in (select token from review_links where cycle=cid);
   elsif op='phase' then
     update review_cycles set phase=p->>'phase' where id=cid;
   elsif op<>'notify' then raise exception 'invalid'; end if;
 end if;
 insert into notifications(recipient_id,type)
 select id,p->>'notice' from profiles where access_status='active' and (p->'recipients') ? id::text;
 return to_jsonb(cid);
end $$;
revoke all on function public.review_store(text,jsonb) from public,anon,authenticated;
grant execute on function public.review_store(text,jsonb) to service_role;

-- Reminders are generated once per cycle on workspace sync.
create table public.review_alerts (
 cycle uuid references public.review_cycles, actor text, kind text,
 primary key(cycle,actor,kind)
);
alter table public.review_alerts enable row level security;
revoke all on public.review_alerts from public,anon,authenticated;
create function public.review_due() returns void language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
 me text := auth.uid()::text;
 today date := (now() at time zone 'Europe/Moscow')::date;
begin
 if not exists(select 1 from profiles where id::text=me and access_status='active') then return; end if;
 with pending as (
   select c.id, (c.spec->>'end')::date - today as remaining, r.draft is not null as started
   from review_cycles c join review_links l on l.cycle=c.id
   left join review_progress r on r.token=l.token and r.actor=me
   where c.phase='live' and today between (c.spec->>'start')::date and (c.spec->>'end')::date
   and (c.spec->'matrix'->l.target) ? me and r.finished is null
 ), alerts as (
   insert into review_alerts(cycle,actor,kind)
   select distinct id,me,case when remaining<=2 then 'review_deadline' else 'review_unfinished' end
   from pending where remaining<=2 or started
   on conflict do nothing returning kind
 )
 insert into notifications(recipient_id,type)
 select p.id,a.kind from profiles p cross join alerts a where p.id::text=me;
end $$;
revoke all on function public.review_due() from public,anon;
grant execute on function public.review_due() to authenticated;
