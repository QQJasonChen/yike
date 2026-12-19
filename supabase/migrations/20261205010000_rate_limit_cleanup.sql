create index rate_limits_expiry_idx on public.rate_limits(expires_at) where expires_at is not null;

create or replace function public.rate_limit_bump(k text, cap int, window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  w timestamptz;
  c int;
begin
  w := to_timestamp(floor(extract(epoch from now()) / window_seconds) * window_seconds);
  insert into public.rate_limits(bucket, window_start, count, expires_at)
  values (k, w, 1, w + make_interval(secs => window_seconds))
  on conflict (bucket, window_start)
    do update set count = public.rate_limits.count + 1
  returning count into c;
  if random() < 0.02 then
    delete from public.rate_limits where (bucket, window_start) in (
      select bucket, window_start from public.rate_limits
      where expires_at < now() order by expires_at limit 128 for update skip locked
    );
  end if;
  return c <= cap;
end;
$$;

revoke execute on function public.rate_limit_bump(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_bump(text, int, int) to service_role;
