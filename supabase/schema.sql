-- A2Z Tracker schema (safe to run more than once).

-- Profiles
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
alter table public.profiles add column if not exists is_admin boolean not null default false;
alter table public.profiles add column if not exists group_onboarding_complete boolean not null default true;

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

-- Groups
create table if not exists public.groups (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    code text not null unique,
    created_by uuid default auth.uid() references auth.users (id) on delete set null,
    created_at timestamptz not null default now()
);
alter table public.groups drop constraint if exists groups_name_length;
alter table public.groups add constraint groups_name_length
    check (char_length(trim(name)) between 1 and 60);
alter table public.groups drop constraint if exists groups_code_format;
alter table public.groups add constraint groups_code_format
    check (code ~ '^[0-9]{6}$');

create table if not exists public.group_members (
    group_id uuid not null references public.groups (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    role text not null default 'member',
    joined_at timestamptz not null default now(),
    primary key (group_id, user_id)
);
alter table public.group_members drop constraint if exists group_members_role_check;
alter table public.group_members add constraint group_members_role_check
    check (role in ('admin', 'member'));
create index if not exists group_members_user_idx on public.group_members (user_id);

create table if not exists public.schema_migrations (
    id text primary key,
    applied_at timestamptz not null default now()
);
revoke all on public.schema_migrations from anon, authenticated;

-- New accounts get a profile and are prompted to create/join a group.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    v_is_admin boolean := lower(coalesce(new.email, '')) = 'mohitchhirang08@gmail.com';
begin
    insert into public.profiles (id, display_name, is_admin, group_onboarding_complete)
    values (
        new.id,
        left(coalesce(
            nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
            nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
            'Player'), 40),
        v_is_admin,
        false
    )
    on conflict (id) do nothing;

    -- If the site admin signs up after the default group exists, add them to it.
    if v_is_admin then
        insert into public.group_members (group_id, user_id, role)
        select g.id, new.id, 'admin'
        from public.groups g
        where g.name = 'Techiiieeesss !'
        order by g.created_at asc
        limit 1
        on conflict (group_id, user_id) do update set role = 'admin';
        if found then
            update public.profiles set group_onboarding_complete = true where id = new.id;
        end if;
    end if;

    return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
    for each row execute function public.handle_new_user();

-- Backfill profiles for existing accounts (existing accounts keep onboarding complete).
insert into public.profiles (id, display_name)
select u.id, left(coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'Player'), 40)
from auth.users u on conflict (id) do nothing;

-- Site admin is the account with this email.
update public.profiles p
set is_admin = exists (
    select 1 from auth.users u
    where u.id = p.id and lower(coalesce(u.email, '')) = 'mohitchhirang08@gmail.com'
);

-- Helper functions used by RLS and RPCs (security definer avoids RLS recursion).
create or replace function public.is_site_admin()
returns boolean language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.is_admin
    );
$$;

create or replace function public.is_group_member(p_group_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from public.group_members gm
        where gm.group_id = p_group_id and gm.user_id = auth.uid()
    );
$$;

create or replace function public.shares_group_with(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (
        select 1
        from public.group_members me
        join public.group_members other on other.group_id = me.group_id
        where me.user_id = auth.uid() and other.user_id = p_user
    );
$$;

-- Default group for all existing accounts. The bulk membership migration runs
-- once (tracked in schema_migrations); future sign-ups choose their own groups
-- through onboarding.
do $$
declare
    v_group_id uuid;
    v_code text;
    v_admin_id uuid;
    v_attempt int;
    v_created boolean := false;
    v_migration text := 'default_group_existing_accounts_v1';
    v_needs_migration boolean := false;
begin
    select u.id into v_admin_id
    from auth.users u
    where lower(coalesce(u.email, '')) = 'mohitchhirang08@gmail.com'
    limit 1;

    select g.id into v_group_id
    from public.groups g
    where g.name = 'Techiiieeesss !'
    order by g.created_at asc
    limit 1;

    if v_group_id is null then
        v_attempt := 0;
        loop
            v_attempt := v_attempt + 1;
            v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
            begin
                insert into public.groups (name, code, created_by)
                values ('Techiiieeesss !', v_code, v_admin_id)
                returning id into v_group_id;
                exit;
            exception when unique_violation then
                if v_attempt >= 25 then
                    raise exception 'Could not generate a unique code for the default group.';
                end if;
            end;
        end loop;
        v_created := true;
    end if;

    select not exists (
        select 1 from public.schema_migrations sm where sm.id = v_migration
    ) into v_needs_migration;

    if v_needs_migration or v_created then
        insert into public.group_members (group_id, user_id, role)
        select v_group_id, u.id,
            case when v_admin_id is not null and u.id = v_admin_id then 'admin' else 'member' end
        from auth.users u
        on conflict (group_id, user_id) do nothing;

        update public.profiles
        set group_onboarding_complete = true
        where id in (
            select gm.user_id from public.group_members gm where gm.group_id = v_group_id
        );

        insert into public.schema_migrations (id)
        values (v_migration)
        on conflict (id) do nothing;
    end if;

    if v_admin_id is not null then
        insert into public.group_members (group_id, user_id, role)
        values (v_group_id, v_admin_id, 'admin')
        on conflict (group_id, user_id) do update set role = 'admin';

        update public.profiles
        set group_onboarding_complete = true
        where id = v_admin_id;
    end if;
end;
$$;

-- RPC: create a group with an auto-generated unique 6-digit code.
create or replace function public.create_group(p_name text)
returns public.groups language plpgsql security definer set search_path = public as $$
declare
    v_uid uuid := auth.uid();
    v_name text := left(trim(coalesce(p_name, '')), 60);
    v_code text;
    v_group public.groups;
    v_attempt int := 0;
begin
    if v_uid is null then
        raise exception 'You must be signed in.' using errcode = '42501';
    end if;
    if char_length(v_name) < 2 then
        raise exception 'Group name must be at least 2 characters.';
    end if;

    loop
        v_attempt := v_attempt + 1;
        v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
        begin
            insert into public.groups (name, code, created_by)
            values (v_name, v_code, v_uid)
            returning * into v_group;
            exit;
        exception when unique_violation then
            if v_attempt >= 25 then
                raise exception 'Could not generate a unique group code. Please try again.';
            end if;
        end;
    end loop;

    insert into public.group_members (group_id, user_id, role)
    values (v_group.id, v_uid, 'admin')
    on conflict (group_id, user_id) do update set role = 'admin';

    update public.profiles set group_onboarding_complete = true where id = v_uid;
    return v_group;
end;
$$;

-- RPC: join a group with its 6-digit code.
create or replace function public.join_group_by_code(p_code text)
returns public.groups language plpgsql security definer set search_path = public as $$
declare
    v_uid uuid := auth.uid();
    v_code text := regexp_replace(coalesce(p_code, ''), '\s', '', 'g');
    v_group public.groups;
begin
    if v_uid is null then
        raise exception 'You must be signed in.' using errcode = '42501';
    end if;
    if v_code !~ '^[0-9]{6}$' then
        raise exception 'Group code must be exactly 6 digits.';
    end if;

    select * into v_group from public.groups where code = v_code;
    if not found then
        raise exception 'No group found with that code.';
    end if;

    insert into public.group_members (group_id, user_id, role)
    values (v_group.id, v_uid, 'member')
    on conflict (group_id, user_id) do nothing;

    update public.profiles set group_onboarding_complete = true where id = v_uid;
    return v_group;
end;
$$;

-- RPC: leave a group. Promote another member if the last admin leaves, and
-- delete the group if it becomes empty.
create or replace function public.leave_group(p_group_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_uid uuid := auth.uid();
    v_role text;
begin
    if v_uid is null then
        raise exception 'You must be signed in.' using errcode = '42501';
    end if;

    select gm.role into v_role
    from public.group_members gm
    where gm.group_id = p_group_id and gm.user_id = v_uid;
    if v_role is null then
        raise exception 'You are not a member of this group.';
    end if;

    delete from public.group_members
    where group_id = p_group_id and user_id = v_uid;

    if not exists (select 1 from public.group_members gm where gm.group_id = p_group_id) then
        delete from public.groups g where g.id = p_group_id;
        return;
    end if;

    if v_role = 'admin' and not exists (
        select 1 from public.group_members gm
        where gm.group_id = p_group_id and gm.role = 'admin'
    ) then
        update public.group_members gm
        set role = 'admin'
        where gm.group_id = p_group_id
          and gm.user_id = (
              select gm2.user_id from public.group_members gm2
              where gm2.group_id = p_group_id
              order by gm2.joined_at asc
              limit 1
          );
    end if;
end;
$$;

-- RPC: groups the signed-in user belongs to.
create or replace function public.get_my_groups()
returns table (
    id uuid,
    name text,
    code text,
    created_by uuid,
    created_at timestamptz,
    role text,
    member_count int
) language sql stable security definer set search_path = public as $$
    select
        g.id,
        g.name,
        g.code,
        g.created_by,
        g.created_at,
        gm.role,
        (select count(*)::int from public.group_members m2 where m2.group_id = g.id)
    from public.group_members gm
    join public.groups g on g.id = gm.group_id
    where gm.user_id = auth.uid()
    order by gm.joined_at asc, g.created_at asc;
$$;

-- RPC: members of a group (only for group members or the site admin).
create or replace function public.get_group_members(p_group_id uuid)
returns table (
    user_id uuid,
    display_name text,
    role text,
    joined_at timestamptz,
    is_admin boolean,
    is_me boolean
) language plpgsql stable security definer set search_path = public as $$
begin
    if auth.uid() is null then
        raise exception 'You must be signed in.' using errcode = '42501';
    end if;
    if not public.is_group_member(p_group_id) and not public.is_site_admin() then
        raise exception 'You are not a member of this group.' using errcode = '42501';
    end if;

    return query
        select
            p.id,
            coalesce(nullif(p.display_name, ''), 'Player'),
            gm.role,
            gm.joined_at,
            p.is_admin,
            gm.user_id = auth.uid()
        from public.group_members gm
        join public.profiles p on p.id = gm.user_id
        where gm.group_id = p_group_id
        order by
            case when gm.role = 'admin' then 0 else 1 end,
            gm.joined_at asc;
end;
$$;

-- RPC: leaderboard for one group. The caller must be a member of that group.
create or replace function public.get_group_leaderboard(p_group_id uuid)
returns table (
    id uuid,
    display_name text,
    a2z_solved int,
    cf_solved int,
    total_solved int,
    is_admin boolean
) language plpgsql stable security definer set search_path = public as $$
begin
    if auth.uid() is null then
        raise exception 'You must be signed in.' using errcode = '42501';
    end if;
    if not public.is_group_member(p_group_id) then
        raise exception 'You are not a member of this group.' using errcode = '42501';
    end if;

    return query
        select
            p.id,
            coalesce(nullif(p.display_name, ''), 'Player'),
            (count(up.topic_id) filter (where up.topic_id not like 'cf:%'))::int,
            (count(up.topic_id) filter (where up.topic_id like 'cf:%'))::int,
            count(up.topic_id)::int,
            p.is_admin
        from public.group_members gm
        join public.profiles p on p.id = gm.user_id
        left join public.user_progress up on up.user_id = p.id
        where gm.group_id = p_group_id
        group by p.id, p.display_name, p.is_admin;
end;
$$;

-- RPCs: site-admin group management.
create or replace function public.admin_remove_group_member(p_group_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_uid uuid := auth.uid();
begin
    if not public.is_site_admin() then
        raise exception 'Only the site admin can remove group members.' using errcode = '42501';
    end if;
    if p_user_id = v_uid then
        raise exception 'The admin cannot remove themselves from a group.';
    end if;

    delete from public.group_members gm
    where gm.group_id = p_group_id and gm.user_id = p_user_id;
    if not found then
        raise exception 'That user is not a member of this group.';
    end if;

    if not exists (
        select 1 from public.group_members gm
        where gm.group_id = p_group_id and gm.role = 'admin'
    ) then
        update public.group_members gm
        set role = 'admin'
        where gm.group_id = p_group_id
          and gm.user_id = (
              select gm2.user_id from public.group_members gm2
              where gm2.group_id = p_group_id
              order by gm2.joined_at asc
              limit 1
          );
    end if;
end;
$$;

create or replace function public.admin_delete_group(p_group_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
    if not public.is_site_admin() then
        raise exception 'Only the site admin can delete groups.' using errcode = '42501';
    end if;
    delete from public.groups g where g.id = p_group_id;
    if not found then
        raise exception 'Group not found.';
    end if;
end;
$$;

-- Row Level Security
alter table public.profiles enable row level security;
alter table public.user_progress enable row level security;
alter table public.user_solutions enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

drop policy if exists "Members can view all profiles" on public.profiles;
drop policy if exists "Users can view own and group profiles" on public.profiles;
create policy "Users can view own and group profiles" on public.profiles
    for select to authenticated
    using (
        id = (select auth.uid())
        or public.is_site_admin()
        or public.shares_group_with(id)
    );
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles
    for insert to authenticated with check ((select auth.uid()) = id);
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
    for update to authenticated
    using ((select auth.uid()) = id)
    with check ((select auth.uid()) = id);

drop policy if exists "Members can view all progress" on public.user_progress;
drop policy if exists "Users can view own and group progress" on public.user_progress;
create policy "Users can view own and group progress" on public.user_progress
    for select to authenticated
    using (
        user_id = (select auth.uid())
        or public.is_site_admin()
        or public.shares_group_with(user_id)
    );
drop policy if exists "Users can insert own progress" on public.user_progress;
create policy "Users can insert own progress" on public.user_progress
    for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update own progress" on public.user_progress;
create policy "Users can update own progress" on public.user_progress
    for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete own progress" on public.user_progress;
create policy "Users can delete own progress" on public.user_progress
    for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Members can view all solutions" on public.user_solutions;
drop policy if exists "Users can view own and group solutions" on public.user_solutions;
create policy "Users can view own and group solutions" on public.user_solutions
    for select to authenticated
    using (
        user_id = (select auth.uid())
        or public.is_site_admin()
        or public.shares_group_with(user_id)
    );
drop policy if exists "Users can insert own solutions" on public.user_solutions;
create policy "Users can insert own solutions" on public.user_solutions
    for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update own solutions" on public.user_solutions;
create policy "Users can update own solutions" on public.user_solutions
    for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete own solutions" on public.user_solutions;
create policy "Users can delete own solutions" on public.user_solutions
    for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Members can view their groups" on public.groups;
create policy "Members can view their groups" on public.groups
    for select to authenticated
    using (public.is_group_member(id) or public.is_site_admin());

drop policy if exists "Members can view group membership" on public.group_members;
create policy "Members can view group membership" on public.group_members
    for select to authenticated
    using (
        public.is_group_member(group_id)
        or public.is_site_admin()
        or user_id = (select auth.uid())
    );

-- The old global leaderboard view is replaced by get_group_leaderboard().
drop view if exists public.leaderboard;

-- Grants
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, group_onboarding_complete) on public.profiles to authenticated;
revoke all on public.user_progress from anon;
grant select, insert, update, delete on public.user_progress to authenticated;
revoke all on public.user_solutions from anon;
grant select, insert, update, delete on public.user_solutions to authenticated;
revoke all on public.groups from anon, authenticated;
grant select on public.groups to authenticated;
revoke all on public.group_members from anon, authenticated;
grant select on public.group_members to authenticated;

revoke all on function public.is_site_admin() from public, anon, authenticated;
grant execute on function public.is_site_admin() to authenticated;
revoke all on function public.is_group_member(uuid) from public, anon, authenticated;
grant execute on function public.is_group_member(uuid) to authenticated;
revoke all on function public.shares_group_with(uuid) from public, anon, authenticated;
grant execute on function public.shares_group_with(uuid) to authenticated;

revoke all on function public.create_group(text) from public, anon;
grant execute on function public.create_group(text) to authenticated;
revoke all on function public.join_group_by_code(text) from public, anon;
grant execute on function public.join_group_by_code(text) to authenticated;
revoke all on function public.leave_group(uuid) from public, anon;
grant execute on function public.leave_group(uuid) to authenticated;
revoke all on function public.get_my_groups() from public, anon;
grant execute on function public.get_my_groups() to authenticated;
revoke all on function public.get_group_members(uuid) from public, anon;
grant execute on function public.get_group_members(uuid) to authenticated;
revoke all on function public.get_group_leaderboard(uuid) from public, anon;
grant execute on function public.get_group_leaderboard(uuid) to authenticated;
revoke all on function public.admin_remove_group_member(uuid, uuid) from public, anon;
grant execute on function public.admin_remove_group_member(uuid, uuid) to authenticated;
revoke all on function public.admin_delete_group(uuid) from public, anon;
grant execute on function public.admin_delete_group(uuid) to authenticated;

notify pgrst, 'reload schema';
