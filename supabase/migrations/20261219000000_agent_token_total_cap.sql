-- Final review F2 (Gemini): rows inserted already revoked skipped the 20-slot
-- cap, so one signed-in account could grow agent_tokens without bound.
-- New rows must start live; each owner keeps at most 20 revoked rows (oldest
-- pruned on insert), so an account holds at most 40 rows in total.
begin;
create or replace function public.agent_token_assign_slot() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'INSERT' and new.revoked_at is not null then
    raise exception 'YIKE_AGENT_TOKEN_REVOKED_INSERT' using errcode = '23514';
  end if;
  if new.revoked_at is not null then
    new.active_slot := null;
  elsif tg_op = 'UPDATE' and old.revoked_at is null and old.user_id = new.user_id then
    new.active_slot := old.active_slot;
  else
    -- Serialize assignment per owner; the unique index enforces the cap even
    -- if another transaction's snapshot cannot yet see a concurrent write.
    perform pg_advisory_xact_lock(hashtextextended('agent-token:' || new.user_id::text, 0));
    if tg_op = 'INSERT' then
      delete from public.agent_tokens t
      where t.user_id = new.user_id and t.revoked_at is not null
        and t.id not in (
          select k.id from public.agent_tokens k
          where k.user_id = new.user_id and k.revoked_at is not null
          order by k.revoked_at desc, k.id desc limit 20);
    end if;
    select i into new.active_slot from generate_series(1,20) i
    where not exists (select 1 from public.agent_tokens t where t.user_id=new.user_id and t.active_slot=i)
    order by i limit 1;
    if new.active_slot is null then
      raise exception 'YIKE_AGENT_TOKEN_LIMIT' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
commit;
