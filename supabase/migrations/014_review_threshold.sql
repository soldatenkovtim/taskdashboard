-- Apply after 013. Changing the threshold is explicit and scoped to one live cycle.
create or replace function public.review_threshold(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
 cid uuid;
begin
 if jsonb_typeof(p->'min') is distinct from 'number'
    or (p->>'min')::numeric < 3
    or trunc((p->>'min')::numeric) <> (p->>'min')::numeric then
   raise exception 'invalid threshold';
 end if;
 -- Reuse the edit window and concurrency checks. Both writes roll back on conflict.
 cid := public.review_settings(p);
 update public.review_cycles set spec = jsonb_set(spec, '{min}', p->'min')
 where id=cid and spec->'min'=p->'original'->'min';
 if not found then raise exception 'changed'; end if;
 return cid;
end $$;
revoke all on function public.review_threshold(jsonb) from public,anon,authenticated;
grant execute on function public.review_threshold(jsonb) to service_role;
