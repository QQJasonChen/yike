-- Old installations may contain counts for previously deleted users.
-- NOT VALID preserves those records while enforcing all new writes and deletes.
alter table public.ai_usage add constraint ai_usage_owner
  foreign key (user_id) references auth.users(id) on delete cascade not valid;
