-- Admission has a classroom-sized burst limit. Only definitive purchase
-- failures consume the smaller unverified allowance in the same fixed window.
create function public.rate_limit_bump(k text, cap int, window_seconds int, unverified_cap int)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / window_seconds) * window_seconds);
begin
  if exists (
    select 1 from public.rate_limits
    where bucket = k || ':unverified' and window_start = w and count >= unverified_cap
  ) then return false; end if;
  return public.rate_limit_bump(k, cap, window_seconds);
end;
$$;
revoke all on function public.rate_limit_bump(text,int,int,int) from public, anon, authenticated;
grant execute on function public.rate_limit_bump(text,int,int,int) to service_role;
