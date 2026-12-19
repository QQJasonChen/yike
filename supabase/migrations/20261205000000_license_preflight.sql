-- Read-only preflight. The locked grant remains authoritative if requests overlap.
create function public.license_activation_available(p_license_key text, p_email text, p_seed_uses integer)
returns boolean language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
  select coalesce(bool_or(email = lower(p_email)), false)
      or coalesce(min(seed_at_insert), p_seed_uses)::bigint + count(*) < 3
  from public.license_redemptions where license_key = lower(p_license_key);
$$;
revoke all on function public.license_activation_available(text,text,integer) from public, anon, authenticated;
grant execute on function public.license_activation_available(text,text,integer) to service_role;
