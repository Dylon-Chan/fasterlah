-- Run with an administrative database connection after applying 001_init.sql.
-- Player identities and scores exist only inside this transaction.
begin;
select set_config('test.player_one', gen_random_uuid()::text, true),
       set_config('test.player_two', gen_random_uuid()::text, true),
       set_config('test.run_key', gen_random_uuid()::text, true);
insert into auth.users (id)
values (current_setting('test.player_one')::uuid), (current_setting('test.player_two')::uuid);

insert into public.runs
  (user_id, nickname, score, drinks_served, perfect_count, best_combo, shift_id, created_at)
values
  (current_setting('test.player_one')::uuid, 'Old name', 600, 3, 3, 2, 1, date_trunc('week', now()) - interval '1 second'),
  (current_setting('test.player_one')::uuid, 'Old name', 100, 1, 1, 1, 2, now()),
  (current_setting('test.player_two')::uuid, 'Another player', 200, 1, 1, 1, 2, now());

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('test.player_one'), true);
insert into public.profiles (id, nickname) values (auth.uid(), 'Current name')
  on conflict (id) do update set id = excluded.id, nickname = excluded.nickname;
update public.profiles set nickname = 'New name' where id = auth.uid();
insert into public.runs
  (run_key, user_id, nickname, score, drinks_served, perfect_count, best_combo, shift_id)
values (current_setting('test.run_key')::uuid, auth.uid(), 'Current name', 250, 2, 2, 2, 2);
insert into public.runs
  (run_key, user_id, nickname, score, drinks_served, perfect_count, best_combo, shift_id)
values (current_setting('test.run_key')::uuid, auth.uid(), 'Current name', 250, 2, 2, 2, 2)
on conflict (run_key) do nothing;

do $verify_ownership$
declare
  other_player uuid := current_setting('test.player_two')::uuid;
  affected integer;
begin
  if (select count(*) from public.runs where run_key = current_setting('test.run_key')::uuid) <> 1 then
    raise exception 'Retry created a duplicate score';
  end if;
  update public.runs set score = 300 where run_key = current_setting('test.run_key')::uuid;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Player could not update their score'; end if;
  update public.runs set score = 0 where user_id = other_player;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'A player changed another player''s score'; end if;
  begin
    insert into public.profiles (id, nickname) values (other_player, 'Invalid');
    raise exception 'A player created a profile for another user';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.runs set user_id = other_player where run_key = current_setting('test.run_key')::uuid;
    raise exception 'A player reassigned a score to another player';
  exception when insufficient_privilege then null;
  end;
end;
$verify_ownership$;

set local role anon;
do $verify_public_read$
declare
  player uuid := current_setting('test.player_one')::uuid;
begin
  if (select count(*) from public.weekly_leaderboard where user_id = player) <> 1
      or (select score from public.weekly_leaderboard where user_id = player) <> 300
      or (select nickname from public.weekly_leaderboard where user_id = player) <> 'New name' then
    raise exception 'Weekly board must show one current-week best score with the current nickname';
  end if;
  if (select count(*) from public.all_time_leaderboard where user_id = player) <> 1
      or (select score from public.all_time_leaderboard where user_id = player) <> 600 then
    raise exception 'All-time board must include the best score from previous weeks';
  end if;
  begin
    insert into public.profiles (id, nickname) values (gen_random_uuid(), 'Unsigned');
    raise exception 'An unsigned visitor wrote a profile';
  exception when insufficient_privilege then null;
  end;
end;
$verify_public_read$;
rollback;
