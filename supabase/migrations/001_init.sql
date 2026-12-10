create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 32),
  created_at timestamptz not null default now()
);

create table public.runs (
  id bigserial primary key,
  run_key uuid not null unique default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 32),
  score integer not null check (score >= 0),
  drinks_served integer not null check (drinks_served >= 0),
  perfect_count integer not null check (perfect_count between 0 and drinks_served),
  best_combo integer not null check (best_combo between 0 and perfect_count),
  shift_id bigint not null check (shift_id >= 0),
  created_at timestamptz not null default now()
);

create index runs_user_best on public.runs (user_id, score desc, created_at, id);
create index runs_created_at on public.runs (created_at);

alter table public.profiles enable row level security;
alter table public.runs enable row level security;

create policy profiles_public_read on public.profiles for select
  to anon, authenticated using (true);
create policy profiles_owner_insert on public.profiles for insert
  to authenticated with check (id = (select auth.uid()));
create policy profiles_owner_update on public.profiles for update
  to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy runs_public_read on public.runs for select
  to anon, authenticated using (true);
create policy runs_owner_insert on public.runs for insert
  to authenticated with check (user_id = (select auth.uid()));
create policy runs_owner_update on public.runs for update
  to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all privileges on public.profiles, public.runs from public, anon, authenticated;
grant select on public.profiles, public.runs to anon, authenticated;
grant insert (id, nickname), update (id, nickname)
  on public.profiles to authenticated;
grant insert (run_key, user_id, nickname, score, drinks_served, perfect_count, best_combo, shift_id),
      update (run_key, user_id, nickname, score, drinks_served, perfect_count, best_combo, shift_id)
  on public.runs to authenticated;
revoke all privileges on sequence public.runs_id_seq from public, anon, authenticated;
grant usage on sequence public.runs_id_seq to authenticated;

create view public.weekly_leaderboard with (security_invoker = true) as
  select distinct on (r.user_id)
    r.user_id, coalesce(p.nickname, r.nickname) as nickname, r.score, r.drinks_served,
    r.perfect_count, r.best_combo, r.shift_id, r.created_at
  from public.runs r
  left join public.profiles p on p.id = r.user_id
  where r.created_at >= date_trunc('week', now())
  order by r.user_id, r.score desc, r.created_at, r.id;

create view public.all_time_leaderboard with (security_invoker = true) as
  select distinct on (r.user_id)
    r.user_id, coalesce(p.nickname, r.nickname) as nickname, r.score, r.drinks_served,
    r.perfect_count, r.best_combo, r.shift_id, r.created_at
  from public.runs r
  left join public.profiles p on p.id = r.user_id
  order by r.user_id, r.score desc, r.created_at, r.id;

revoke all privileges on public.weekly_leaderboard, public.all_time_leaderboard
  from public, anon, authenticated;
grant select on public.weekly_leaderboard, public.all_time_leaderboard to anon, authenticated;
