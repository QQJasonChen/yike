begin;
alter table public.agent_tokens
  add constraint agent_token_label_bytes check (octet_length(label) <= 256),
  add constraint agent_token_sha256 check (token_hash ~ '^[0-9a-f]{64}$'),
  add column active_slot smallint;

-- An account with more than 20 live tokens needs owner review. Roll back
-- the migration rather than revoking an arbitrary existing credential.
with ranked as (
  select id, row_number() over (partition by user_id order by created_at,id) as n
  from public.agent_tokens where revoked_at is null
)
update public.agent_tokens t set active_slot = ranked.n from ranked where t.id = ranked.id;

alter table public.agent_tokens add constraint agent_token_slot_range check (
  (revoked_at is null and active_slot is not null and active_slot between 1 and 20)
  or (revoked_at is not null and active_slot is null)
);
create unique index agent_token_active_slot on public.agent_tokens(user_id, active_slot)
where active_slot is not null;

create function public.agent_token_assign_slot() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if new.revoked_at is not null then
    new.active_slot := null;
  elsif tg_op = 'UPDATE' and old.revoked_at is null and old.user_id = new.user_id then
    new.active_slot := old.active_slot;
  else
    -- Serialize assignment per owner; the unique index enforces the cap even
    -- if another transaction's snapshot cannot yet see a concurrent write.
    perform pg_advisory_xact_lock(hashtextextended('agent-token:' || new.user_id::text, 0));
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
create trigger assign_agent_token_slot before insert or update on public.agent_tokens
for each row execute function public.agent_token_assign_slot();
commit;
