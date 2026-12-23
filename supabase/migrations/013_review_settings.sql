-- Only cycle metadata is editable after launch. No change to links or ballots.
create or replace function public.review_settings(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
 cid uuid := (p->>'id')::uuid;
 today date := (clock_timestamp() at time zone 'Europe/Moscow')::date;
begin
 update review_cycles set spec = spec || jsonb_build_object(
   'title', p->>'title', 'description', p->>'description', 'end', p->>'end'
 )
 where id=cid and phase='live' and (spec->>'end')::date >= today
   and (p->>'end')::date >= greatest(today,(spec->>'start')::date)
   and spec->>'title'=p->'original'->>'title'
   and spec->>'description'=p->'original'->>'description'
   and spec->>'end'=p->'original'->>'end';
 if not found then raise exception 'changed'; end if;
 return cid;
end $$;
revoke all on function public.review_settings(jsonb) from public,anon,authenticated;
grant execute on function public.review_settings(jsonb) to service_role;
