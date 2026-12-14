-- A2Z Tracker schema (safe to run more than once).
create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    display_name text not null default 'Player',
    created_at timestamptz not null default now()
);
update public.profiles set display_name = left(coalesce(nullif(trim(display_name), ''), 'Player'), 40)
where char_length(display_name) not between 1 and 40;
alter table public.profiles drop constraint if exists profiles_display_name_length;
alter table public.profiles add constraint profiles_display_name_length
    check (char_length(display_name) between 1 and 40);
create table if not exists public.user_progress (
    user_id uuid not null references auth.users (id) on delete cascade,
    topic_id text not null,
    completed_at timestamptz not null default now(),
    primary key (user_id, topic_id)
);
create table if not exists public.user_solutions (
    user_id uuid not null references auth.users (id) on delete cascade,
    topic_id text not null,
    solution text not null default '',
    remarks text not null default '',
    updated_at timestamptz not null default now(),
    primary key (user_id, topic_id)
);
create index if not exists user_progress_topic_idx on public.user_progress (topic_id);
create index if not exists user_solutions_topic_idx on public.user_solutions (topic_id);
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    insert into public.profiles (id, display_name)
    values (new.id, left(coalesce(
        nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        'Player'), 40))
    on conflict (id) do nothing;
    return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
    for each row execute function public.handle_new_user();
insert into public.profiles (id, display_name)
select u.id, left(coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'Player'), 40)
from auth.users u on conflict (id) do nothing;
alter table public.profiles enable row level security;
alter table public.user_progress enable row level security;
alter table public.user_solutions enable row level security;
drop policy if exists "Members can view all profiles" on public.profiles;
create policy "Members can view all profiles" on public.profiles for select to authenticated using (true);
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
drop policy if exists "Members can view all progress" on public.user_progress;
create policy "Members can view all progress" on public.user_progress for select to authenticated using (true);
drop policy if exists "Users can insert own progress" on public.user_progress;
create policy "Users can insert own progress" on public.user_progress for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update own progress" on public.user_progress;
create policy "Users can update own progress" on public.user_progress for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete own progress" on public.user_progress;
create policy "Users can delete own progress" on public.user_progress for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Members can view all solutions" on public.user_solutions;
create policy "Members can view all solutions" on public.user_solutions for select to authenticated using (true);
drop policy if exists "Users can insert own solutions" on public.user_solutions;
create policy "Users can insert own solutions" on public.user_solutions for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update own solutions" on public.user_solutions;
create policy "Users can update own solutions" on public.user_solutions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete own solutions" on public.user_solutions;
create policy "Users can delete own solutions" on public.user_solutions for delete to authenticated using ((select auth.uid()) = user_id);
create or replace view public.leaderboard with (security_invoker = false) as
select p.id, coalesce(nullif(p.display_name, ''), 'Player') as display_name,
    (count(up.topic_id) filter (where up.topic_id not like 'cf:%'))::int as a2z_solved,
    (count(up.topic_id) filter (where up.topic_id like 'cf:%'))::int as cf_solved,
    count(up.topic_id)::int as total_solved
from public.profiles p left join public.user_progress up on up.user_id = p.id
group by p.id, p.display_name;
revoke all on public.leaderboard from anon, authenticated;
grant select on public.leaderboard to authenticated;
grant select on public.profiles to authenticated;
grant insert, update on public.profiles to authenticated;
revoke all on public.profiles from anon;
grant select, insert, update, delete on public.user_progress to authenticated;
revoke all on public.user_progress from anon;
grant select, insert, update, delete on public.user_solutions to authenticated;
revoke all on public.user_solutions from anon;
notify pgrst, 'reload schema';
