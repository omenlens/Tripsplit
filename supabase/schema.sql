-- Tripsplit Supabase Schema + RLS + Atomic RPCs for Clerk JWT Auth
-- Initial install for a Supabase project with no TripSplit tables.

begin;

-- 1. Helper to read Clerk user ID from JWT (`sub` claim)
create or replace function public.clerk_user_id()
returns text
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'sub', '')
$$;

-- 2. Tables
create table if not exists public.profiles (
  id text primary key,
  username text unique not null,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.trips (
  id text primary key,
  name text not null,
  start_location text not null,
  end_location text not null,
  start_date text not null default '',
  end_date text not null default '',
  base_currency text not null default 'INR',
  max_travellers integer not null default 4 check (max_travellers >= 1 and max_travellers <= 50),
  join_code text unique not null,
  is_open boolean not null default true,
  admin_user_id text not null,
  admin_username text not null,
  stops jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trip_members (
  id text primary key,
  trip_id text not null references public.trips(id) on delete cascade,
  user_id text not null,
  username text not null,
  name text not null,
  color_index integer not null default 0,
  is_admin boolean not null default false,
  is_account_member boolean not null default true,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  created_at timestamptz not null default now(),
  unique (trip_id, user_id)
);

create table if not exists public.trip_expenses (
  id text primary key,
  trip_id text not null references public.trips(id) on delete cascade,
  scope text not null check (scope in ('group', 'personal')),
  owner_id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trip_settlements (
  id text primary key,
  trip_id text not null references public.trips(id) on delete cascade,
  from_user_id text not null,
  to_user_id text not null,
  from_confirmed boolean not null default false,
  to_confirmed boolean not null default false,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trip_notices (
  id text primary key,
  trip_id text not null references public.trips(id) on delete cascade,
  author_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.trip_todos (
  id text primary key,
  trip_id text not null references public.trips(id) on delete cascade,
  text text not null,
  completed boolean not null default false,
  created_by text not null,
  scope text not null default 'group' check (scope in ('group', 'personal')),
  owner_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Migration for existing trip_todos tables
alter table public.trip_todos add column if not exists scope text not null default 'group';
alter table public.trip_todos add column if not exists owner_id text;
alter table public.trip_todos add column if not exists payload jsonb not null default '{}'::jsonb;

create table if not exists public.trip_notes (
  trip_id text not null references public.trips(id) on delete cascade,
  user_id text not null,
  content text not null default '',
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

-- 3. Membership & Admin helpers (SECURITY DEFINER to avoid RLS recursion)
create or replace function public.is_active_trip_member(p_trip_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trip_members tm
    where tm.trip_id = p_trip_id
      and tm.user_id = public.clerk_user_id()
      and tm.left_at is null
  );
$$;

create or replace function public.is_trip_participant(p_trip_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trip_members tm
    where tm.trip_id = p_trip_id
      and tm.user_id = public.clerk_user_id()
  );
$$;

create or replace function public.member_left_at(p_trip_id text)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select tm.left_at
  from public.trip_members tm
  where tm.trip_id = p_trip_id
    and tm.user_id = public.clerk_user_id()
  limit 1;
$$;

create or replace function public.is_trip_admin(p_trip_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trips t
    where t.id = p_trip_id
      and t.admin_user_id = public.clerk_user_id()
  );
$$;

-- 4. Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_expenses enable row level security;
alter table public.trip_settlements enable row level security;
alter table public.trip_notices enable row level security;
alter table public.trip_todos enable row level security;
alter table public.trip_notes enable row level security;

-- Profiles policies
drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self" on public.profiles
  for select using (id = public.clerk_user_id());

drop policy if exists "profiles_upsert_self" on public.profiles;
create policy "profiles_upsert_self" on public.profiles
  for insert with check (id = public.clerk_user_id());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (id = public.clerk_user_id());

-- Trips policies (participants keep saved trip in My Trips; only active members can update)
drop policy if exists "trips_select_member" on public.trips;
create policy "trips_select_member" on public.trips
  for select using (public.is_trip_participant(id));

drop policy if exists "trips_insert_auth" on public.trips;
create policy "trips_insert_auth" on public.trips
  for insert with check (admin_user_id = public.clerk_user_id());

drop policy if exists "trips_update_member" on public.trips;
create policy "trips_update_member" on public.trips
  for update using (public.is_active_trip_member(id));

-- Trip members policies
drop policy if exists "trip_members_select_member" on public.trip_members;
create policy "trip_members_select_member" on public.trip_members
  for select using (public.is_active_trip_member(trip_id));

-- Expenses policies (active members see all group; left members see only up to left_at; personal ONLY owner)
drop policy if exists "trip_expenses_select" on public.trip_expenses;
create policy "trip_expenses_select" on public.trip_expenses
  for select using (
    (
      public.is_active_trip_member(trip_id)
      or (
        public.is_trip_participant(trip_id)
        and public.member_left_at(trip_id) is not null
        and created_at <= public.member_left_at(trip_id)
      )
    )
    and (
      scope = 'group'
      or (scope = 'personal' and owner_id = public.clerk_user_id())
    )
  );

drop policy if exists "trip_expenses_insert" on public.trip_expenses;
create policy "trip_expenses_insert" on public.trip_expenses
  for insert with check (
    public.is_active_trip_member(trip_id)
    and owner_id = public.clerk_user_id()
  );

drop policy if exists "trip_expenses_update" on public.trip_expenses;
create policy "trip_expenses_update" on public.trip_expenses
  for update using (
    public.is_active_trip_member(trip_id)
    and (
      (scope = 'group' and (owner_id = public.clerk_user_id() or public.is_trip_admin(trip_id)))
      or (scope = 'personal' and owner_id = public.clerk_user_id())
    )
  );

drop policy if exists "trip_expenses_delete" on public.trip_expenses;
create policy "trip_expenses_delete" on public.trip_expenses
  for delete using (
    public.is_active_trip_member(trip_id)
    and (
      (scope = 'group' and (owner_id = public.clerk_user_id() or public.is_trip_admin(trip_id)))
      or (scope = 'personal' and owner_id = public.clerk_user_id())
    )
  );

-- Settlements policies
drop policy if exists "trip_settlements_select" on public.trip_settlements;
create policy "trip_settlements_select" on public.trip_settlements
  for select using (public.is_active_trip_member(trip_id));

drop policy if exists "trip_settlements_insert" on public.trip_settlements;
create policy "trip_settlements_insert" on public.trip_settlements
  for insert with check (public.is_active_trip_member(trip_id));

drop policy if exists "trip_settlements_update" on public.trip_settlements;
create policy "trip_settlements_update" on public.trip_settlements
  for update using (
    public.is_active_trip_member(trip_id)
    and (from_user_id = public.clerk_user_id() or to_user_id = public.clerk_user_id())
  );

-- Notices policies
drop policy if exists "trip_notices_select" on public.trip_notices;
create policy "trip_notices_select" on public.trip_notices
  for select using (public.is_active_trip_member(trip_id));

drop policy if exists "trip_notices_insert" on public.trip_notices;
create policy "trip_notices_insert" on public.trip_notices
  for insert with check (
    public.is_active_trip_member(trip_id)
    and author_id = public.clerk_user_id()
  );

drop policy if exists "trip_notices_delete" on public.trip_notices;
create policy "trip_notices_delete" on public.trip_notices
  for delete using (
    public.is_active_trip_member(trip_id)
    and (author_id = public.clerk_user_id() or public.is_trip_admin(trip_id))
  );

-- Todos policies (group visible to active members; personal visible/editable ONLY to owner)
drop policy if exists "trip_todos_select" on public.trip_todos;
create policy "trip_todos_select" on public.trip_todos
  for select using (
    public.is_active_trip_member(trip_id)
    and (
      scope = 'group'
      or (scope = 'personal' and coalesce(owner_id, created_by) = public.clerk_user_id())
    )
  );

drop policy if exists "trip_todos_insert" on public.trip_todos;
create policy "trip_todos_insert" on public.trip_todos
  for insert with check (
    public.is_active_trip_member(trip_id)
    and (
      scope = 'group'
      or (scope = 'personal' and coalesce(owner_id, created_by) = public.clerk_user_id())
    )
  );

drop policy if exists "trip_todos_update" on public.trip_todos;
create policy "trip_todos_update" on public.trip_todos
  for update using (
    public.is_active_trip_member(trip_id)
    and (
      scope = 'group'
      or (scope = 'personal' and coalesce(owner_id, created_by) = public.clerk_user_id())
    )
  );

drop policy if exists "trip_todos_delete" on public.trip_todos;
create policy "trip_todos_delete" on public.trip_todos
  for delete using (
    public.is_active_trip_member(trip_id)
    and (
      scope = 'group'
      or (scope = 'personal' and coalesce(owner_id, created_by) = public.clerk_user_id())
    )
  );

-- Private Notes policies (ONLY owner can read/write, even if someone else is Trip Admin)
drop policy if exists "trip_notes_select_owner" on public.trip_notes;
create policy "trip_notes_select_owner" on public.trip_notes
  for select using (
    public.is_active_trip_member(trip_id)
    and user_id = public.clerk_user_id()
  );

drop policy if exists "trip_notes_insert_owner" on public.trip_notes;
create policy "trip_notes_insert_owner" on public.trip_notes
  for insert with check (
    public.is_active_trip_member(trip_id)
    and user_id = public.clerk_user_id()
  );

drop policy if exists "trip_notes_update_owner" on public.trip_notes;
create policy "trip_notes_update_owner" on public.trip_notes
  for update using (
    public.is_active_trip_member(trip_id)
    and user_id = public.clerk_user_id()
  );

-- 5. Atomic RPCs

-- Create trip + admin member atomically
create or replace function public.create_online_trip(
  p_id text,
  p_name text,
  p_start_location text,
  p_end_location text,
  p_start_date text,
  p_end_date text,
  p_base_currency text,
  p_max_travellers integer,
  p_join_code text,
  p_admin_username text,
  p_stops jsonb
)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := public.clerk_user_id();
  v_trip public.trips;
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.trips (
    id, name, start_location, end_location, start_date, end_date,
    base_currency, max_travellers, join_code, is_open,
    admin_user_id, admin_username, stops, created_at, updated_at
  ) values (
    p_id, trim(p_name), trim(p_start_location), trim(p_end_location),
    coalesce(p_start_date, ''), coalesce(p_end_date, ''),
    coalesce(p_base_currency, 'INR'), greatest(1, least(50, p_max_travellers)),
    upper(trim(p_join_code)), true,
    v_uid, p_admin_username, coalesce(p_stops, '[]'::jsonb), v_now, v_now
  )
  returning * into v_trip;

  insert into public.trip_members (
    id, trip_id, user_id, username, name, color_index,
    is_admin, is_account_member, joined_at, left_at, created_at
  ) values (
    'mem-' || pg_catalog.gen_random_uuid()::text,
    v_trip.id,
    v_uid,
    p_admin_username,
    '@' || ltrim(p_admin_username, '@'),
    0,
    true,
    true,
    v_now,
    null,
    v_now
  );

  return v_trip;
end;
$$;

-- Join trip immediately by code with FOR UPDATE capacity lock
create or replace function public.join_trip_by_code(
  p_code text,
  p_display_name text,
  p_username text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := public.clerk_user_id();
  v_clean_code text := upper(trim(coalesce(p_code, '')));
  v_trip public.trips;
  v_existing public.trip_members;
  v_active_count integer;
  v_next_color integer;
  v_now timestamptz := now();
  v_name text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'status', 'unauthorized', 'error', 'Please sign in first.');
  end if;

  if v_clean_code = '' then
    return jsonb_build_object('ok', false, 'status', 'invalid', 'error', 'Enter a join code.');
  end if;

  -- Lock the trip row so two concurrent joins cannot take the last spot
  select * into v_trip
  from public.trips
  where upper(join_code) = v_clean_code
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'invalid', 'error', 'Invalid join code. Check the code and try again.');
  end if;

  -- Check if already an active member (idempotent re-open)
  select * into v_existing
  from public.trip_members
  where trip_id = v_trip.id and user_id = v_uid;

  if found and v_existing.left_at is null then
    return jsonb_build_object('ok', true, 'status', 'already_member', 'trip_id', v_trip.id);
  end if;

  if not v_trip.is_open then
    return jsonb_build_object('ok', false, 'status', 'closed', 'error', 'This trip is closed to new members.');
  end if;

  select count(*) into v_active_count
  from public.trip_members
  where trip_id = v_trip.id and left_at is null;

  if v_active_count >= v_trip.max_travellers then
    return jsonb_build_object('ok', false, 'status', 'full', 'error', 'This trip is full.');
  end if;

  v_name := coalesce(nullif(trim(p_display_name), ''), '@' || ltrim(coalesce(p_username, 'traveller'), '@'));

  if v_existing.id is not null then
    -- Re-joining after previously leaving
    update public.trip_members
    set name = v_name,
        username = p_username,
        joined_at = v_now,
        left_at = null
    where id = v_existing.id;
  else
    select count(*) into v_next_color
    from public.trip_members
    where trip_id = v_trip.id;

    insert into public.trip_members (
      id, trip_id, user_id, username, name, color_index,
      is_admin, is_account_member, joined_at, left_at, created_at
    ) values (
      'mem-' || pg_catalog.gen_random_uuid()::text,
      v_trip.id,
      v_uid,
      p_username,
      v_name,
      v_next_color % 5,
      false,
      true,
      v_now,
      null,
      v_now
    );
  end if;

  return jsonb_build_object('ok', true, 'status', 'joined', 'trip_id', v_trip.id, 'joined_at', v_now);
end;
$$;

-- Admin-only remove crew member (soft-leave preserving history)
create or replace function public.remove_trip_member(
  p_trip_id text,
  p_member_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := public.clerk_user_id();
  v_trip public.trips;
  v_target public.trip_members;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Authentication required.');
  end if;

  select * into v_trip from public.trips where id = p_trip_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Trip not found.');
  end if;

  if v_trip.admin_user_id <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'Only the Trip Admin can remove crew members.');
  end if;

  select * into v_target from public.trip_members where id = p_member_id and trip_id = p_trip_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Crew member not found.');
  end if;

  if v_target.is_admin or v_target.user_id = v_trip.admin_user_id then
    return jsonb_build_object('ok', false, 'error', 'The Trip Admin cannot be removed.');
  end if;

  update public.trip_members
  set left_at = now()
  where id = p_member_id and trip_id = p_trip_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- Member self-leave RPC (marks left_at = now(), preserves trip in My Trips up to left_at)
create or replace function public.leave_trip(
  p_trip_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := public.clerk_user_id();
  v_trip public.trips;
  v_target public.trip_members;
  v_now timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Authentication required.');
  end if;

  select * into v_trip from public.trips where id = p_trip_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Trip not found.');
  end if;

  if v_trip.admin_user_id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'The Trip Admin cannot leave their own trip.');
  end if;

  select * into v_target from public.trip_members where trip_id = p_trip_id and user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'You are not a member of this trip.');
  end if;

  if v_target.left_at is not null then
    return jsonb_build_object('ok', true, 'left_at', v_target.left_at);
  end if;

  update public.trip_members
  set left_at = v_now
  where id = v_target.id;

  return jsonb_build_object('ok', true, 'left_at', v_now);
end;
$$;

-- Transfer Admin to another active crewmate and leave trip
create or replace function public.transfer_admin_and_leave(
  p_trip_id text,
  p_new_admin_member_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := public.clerk_user_id();
  v_trip public.trips;
  v_old_admin public.trip_members;
  v_new_admin public.trip_members;
  v_now timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Authentication required.');
  end if;

  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Trip not found.');
  end if;

  if v_trip.admin_user_id <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'Only the current Admin can transfer Admin.');
  end if;

  select * into v_old_admin from public.trip_members where trip_id = p_trip_id and user_id = v_uid;
  select * into v_new_admin from public.trip_members
  where id = p_new_admin_member_id and trip_id = p_trip_id and left_at is null and user_id <> v_uid;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Select an active crewmate to become the new Admin.');
  end if;

  update public.trips
  set admin_user_id = v_new_admin.user_id,
      admin_username = v_new_admin.username,
      updated_at = v_now
  where id = p_trip_id;

  update public.trip_members set is_admin = true where id = v_new_admin.id;
  update public.trip_members set is_admin = false, left_at = v_now where id = v_old_admin.id;

  return jsonb_build_object('ok', true, 'left_at', v_now);
end;
$$;

-- Confirm one side of a settlement (only sender or recipient can confirm their own side)
create or replace function public.confirm_settlement_side(
  p_settlement_id text,
  p_side text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := public.clerk_user_id();
  v_row public.trip_settlements;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Authentication required.');
  end if;

  select * into v_row from public.trip_settlements where id = p_settlement_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Settlement not found.');
  end if;

  if p_side = 'from' and v_row.from_user_id = v_uid then
    update public.trip_settlements set from_confirmed = true, updated_at = now() where id = p_settlement_id;
    return jsonb_build_object('ok', true);
  elsif p_side = 'to' and v_row.to_user_id = v_uid then
    update public.trip_settlements set to_confirmed = true, updated_at = now() where id = p_settlement_id;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'error', 'Only the sender or recipient can confirm their own side.');
end;
$$;

-- Expose only operations the app's row-level policies allow.
grant select, insert, update on public.profiles, public.trips,
  public.trip_settlements, public.trip_notes to authenticated;
grant select on public.trip_members to authenticated;
grant select, insert, update, delete on public.trip_expenses, public.trip_todos to authenticated;
grant select, insert, delete on public.trip_notices to authenticated;

grant execute on function public.create_online_trip(
  text, text, text, text, text, text, text, integer, text, text, jsonb
) to authenticated;
grant execute on function public.join_trip_by_code(text, text, text),
  public.remove_trip_member(text, text),
  public.leave_trip(text),
  public.transfer_admin_and_leave(text, text),
  public.confirm_settlement_side(text, text) to authenticated;

-- 6. Enable Realtime
alter publication supabase_realtime add table public.trips;
alter publication supabase_realtime add table public.trip_members;
alter publication supabase_realtime add table public.trip_expenses;
alter publication supabase_realtime add table public.trip_settlements;
alter publication supabase_realtime add table public.trip_notices;
alter publication supabase_realtime add table public.trip_todos;

-- 7. Memories Storage bucket (1 GB free tier)
insert into storage.buckets (id, name, public)
values ('trip-memories', 'trip-memories', true)
on conflict (id) do nothing;

drop policy if exists "trip_memories_select" on storage.objects;
create policy "trip_memories_select" on storage.objects
  for select using (bucket_id = 'trip-memories');

drop policy if exists "trip_memories_insert" on storage.objects;
create policy "trip_memories_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'trip-memories');

notify pgrst, 'reload schema';

commit;
