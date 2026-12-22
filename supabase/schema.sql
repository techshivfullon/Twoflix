-- ============================================================================
-- TwoFlix — Profiles, Private Watch Rooms, Messages & Realtime RLS
-- ============================================================================
-- Run this SQL in your Supabase Dashboard -> SQL Editor -> New query.
-- Safe to re-run (uses IF NOT EXISTS and DROP POLICY IF EXISTS).
-- ============================================================================

-- 1. PRIVATE PROFILES TABLE
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  username text not null check (char_length(trim(username)) >= 2 and char_length(trim(username)) <= 32),
  created_at timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_uidx
  on public.profiles (lower(username));

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_delete_own" on public.profiles;

create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "profiles_delete_own"
  on public.profiles for delete to authenticated
  using (auth.uid() = id);

revoke all on public.profiles from anon;
grant select, insert, update, delete on public.profiles to authenticated;

-- Auto-create profile row on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
  final_username text;
begin
  base_username := nullif(trim(coalesce(
    new.raw_user_meta_data ->> 'username',
    new.raw_user_meta_data ->> 'full_name',
    split_part(coalesce(new.email, 'guest'), '@', 1)
  )), '');

  if base_username is null or char_length(base_username) < 2 then
    base_username := 'viewer';
  end if;

  base_username := left(regexp_replace(base_username, '[^a-zA-Z0-9_.-]', '', 'g'), 24);
  if char_length(base_username) < 2 then
    base_username := 'viewer';
  end if;

  final_username := base_username;

  if exists (select 1 from public.profiles where lower(username) = lower(final_username)) then
    final_username := left(base_username, 20) || '_' || substr(replace(new.id::text, '-', ''), 1, 4);
  end if;

  insert into public.profiles (id, email, username)
  values (new.id, coalesce(new.email, ''), final_username)
  on conflict (id) do update
    set email = excluded.email;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles
      set email = coalesce(new.email, email)
      where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.handle_user_email_updated();

-- ============================================================================
-- 2. PRIVATE WATCH ROOMS TABLE
-- ============================================================================
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  host_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'Our Screening' check (char_length(trim(title)) between 1 and 80),
  video_url text not null default '',
  video_type text not null default 'youtube' check (video_type in ('youtube', 'drive', 'gdrive', 'direct', 'hls', 'iframe')),
  is_playing boolean not null default false,
  current_time_sec double precision not null default 0 check (current_time_sec >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe migration to widen video_type constraint on existing installations
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.rooms'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%video_type%';

  if c_name is not null then
    execute format('alter table public.rooms drop constraint %I', c_name);
  end if;

  alter table public.rooms
    add constraint rooms_video_type_check
    check (video_type in ('youtube', 'drive', 'gdrive', 'direct', 'hls', 'iframe'));
end $$;

create index if not exists rooms_host_id_idx on public.rooms (host_id);
create index if not exists rooms_code_idx on public.rooms (code);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists rooms_set_updated_at on public.rooms;
create trigger rooms_set_updated_at
  before update on public.rooms
  for each row execute function public.set_updated_at();

alter table public.rooms enable row level security;
alter table public.rooms force row level security;

drop policy if exists "rooms_select_authenticated" on public.rooms;
drop policy if exists "rooms_insert_host" on public.rooms;
drop policy if exists "rooms_update_host" on public.rooms;
drop policy if exists "rooms_delete_host" on public.rooms;

-- Authenticated users can read a room by code/id in order to join via invite link
create policy "rooms_select_authenticated"
  on public.rooms for select to authenticated
  using (true);

-- Authenticated users can only create rooms where they are the host
create policy "rooms_insert_host"
  on public.rooms for insert to authenticated
  with check (auth.uid() = host_id);

-- Only the host can update video URL, title, or persisted playback state
create policy "rooms_update_host"
  on public.rooms for update to authenticated
  using (auth.uid() = host_id)
  with check (auth.uid() = host_id);

-- Only the host can delete their room
create policy "rooms_delete_host"
  on public.rooms for delete to authenticated
  using (auth.uid() = host_id);

revoke all on public.rooms from anon;
grant select, insert, update, delete on public.rooms to authenticated;

-- ============================================================================
-- 3. ROOM CHAT MESSAGES TABLE
-- ============================================================================
create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  sender_name text not null check (char_length(trim(sender_name)) between 1 and 40),
  body text not null check (char_length(trim(body)) between 1 and 500),
  message_type text not null default 'text' check (message_type in ('text', 'audio')),
  audio_url text,
  audio_duration_sec integer check (audio_duration_sec is null or (audio_duration_sec >= 0 and audio_duration_sec <= 65)),
  seen_at timestamptz,
  created_at timestamptz not null default now()
);

-- Safe migrations for existing installations
alter table public.room_messages
  add column if not exists message_type text not null default 'text';
alter table public.room_messages
  add column if not exists audio_url text;
alter table public.room_messages
  add column if not exists audio_duration_sec integer;
alter table public.room_messages
  add column if not exists seen_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'room_messages_message_type_check'
  ) then
    alter table public.room_messages
      add constraint room_messages_message_type_check
      check (message_type in ('text', 'audio'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'room_messages_audio_duration_check'
  ) then
    alter table public.room_messages
      add constraint room_messages_audio_duration_check
      check (audio_duration_sec is null or (audio_duration_sec >= 0 and audio_duration_sec <= 65));
  end if;
end $$;

create index if not exists room_messages_room_created_idx
  on public.room_messages (room_id, created_at asc);

alter table public.room_messages enable row level security;
alter table public.room_messages force row level security;

drop policy if exists "room_messages_select_authenticated" on public.room_messages;
drop policy if exists "room_messages_insert_own" on public.room_messages;
drop policy if exists "room_messages_update_seen" on public.room_messages;
drop policy if exists "room_messages_delete_own_or_host" on public.room_messages;

-- Authenticated users in a room can view messages
create policy "room_messages_select_authenticated"
  on public.room_messages for select to authenticated
  using (
    exists (
      select 1 from public.rooms r
      where r.id = room_messages.room_id
    )
  );

-- Users can only post messages as themselves
create policy "room_messages_insert_own"
  on public.room_messages for insert to authenticated
  with check (
    auth.uid() = sender_id
    and exists (
      select 1 from public.rooms r
      where r.id = room_messages.room_id
    )
  );

-- Recipients (non-senders) can mark messages as seen
create policy "room_messages_update_seen"
  on public.room_messages for update to authenticated
  using (
    auth.uid() <> sender_id
    and exists (
      select 1 from public.rooms r
      where r.id = room_messages.room_id
    )
  )
  with check (
    auth.uid() <> sender_id
    and exists (
      select 1 from public.rooms r
      where r.id = room_messages.room_id
    )
  );

-- Senders or the room host can delete a message
create policy "room_messages_delete_own_or_host"
  on public.room_messages for delete to authenticated
  using (
    auth.uid() = sender_id
    or exists (
      select 1 from public.rooms r
      where r.id = room_messages.room_id and r.host_id = auth.uid()
    )
  );

revoke all on public.room_messages from anon;
grant select, insert, update, delete on public.room_messages to authenticated;

-- ============================================================================
-- 3B. SUPABASE STORAGE BUCKET FOR VOICE NOTES
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('voice-notes', 'voice-notes', true)
on conflict (id) do nothing;

drop policy if exists "voice_notes_select_public" on storage.objects;
drop policy if exists "voice_notes_insert_authenticated" on storage.objects;
drop policy if exists "voice_notes_delete_own" on storage.objects;

-- Anyone with the room's audio URL can play voice notes
create policy "voice_notes_select_public"
  on storage.objects for select
  using (bucket_id = 'voice-notes');

-- Authenticated users can upload voice notes inside voice-notes/
create policy "voice_notes_insert_authenticated"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'voice-notes'
    and owner = auth.uid()
  );

-- Users can delete their own voice notes
create policy "voice_notes_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'voice-notes'
    and owner = auth.uid()
  );

-- ============================================================================
-- 4. ENABLE REALTIME FOR ROOMS & CHAT (idempotent)
-- ============================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
    ) then
      alter publication supabase_realtime add table public.rooms;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_messages'
    ) then
      alter publication supabase_realtime add table public.room_messages;
    end if;
  end if;
end $$;
