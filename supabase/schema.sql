-- =============================================================================
-- F1 2026 SIMULATOR — Schema Supabase (Account Multi-PC + Telemetrie + Top 20)
-- =============================================================================
-- Istruzioni:
-- 1. Apri Supabase Dashboard -> SQL Editor -> New query
-- 2. Incolla l'intero contenuto di questo file e premi RUN
-- 3. In Authentication -> Providers -> Email disattiva "Confirm email"
--    così i giocatori possono accedere subito con Username + Password.
-- =============================================================================

create extension if not exists pgcrypto;

-- 1. PROFILI ACCOUNT
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  display_name text not null default 'Pilota F1',
  code text not null default 'PIL',
  preferred_team_id text not null default 'ferrari',
  preferred_driver_id text not null default 'leclerc',
  quick_stats jsonb not null default '{"races":0,"wins":0,"podiums":0,"mpRaces":0,"mpWins":0,"totalLaps":0}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_username on public.profiles (lower(username));

-- 2. SNAPSHOT COMPLETO ACCOUNT (Carriera, Record Pista, Tutte le Impostazioni)
create table if not exists public.account_snapshots (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  career_state jsonb not null default '{}'::jsonb,
  track_records jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 3. LIBRERIA TELEMETRIE PERSONALI SALVATE IN CLOUD
create table if not exists public.saved_telemetries (
  id text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  track_id text not null,
  track_name text not null default '',
  lap_number integer not null default 1,
  lap_time_sec double precision not null,
  valid boolean not null default true,
  session_mode text not null default 'practice',
  qualifying_stage text,
  weather text not null default 'dry',
  compound text not null default 'M',
  driver_name text not null default 'Pilota F1',
  driver_code text not null default 'PIL',
  team_id text not null default 'ferrari',
  car_name text not null default 'Ferrari SF-26',
  physics_active_count integer not null default 7,
  physics_label text not null default 'Fisica 7/7',
  sectors jsonb not null default '[null,null,null]'::jsonb,
  track_length_m double precision not null default 5000,
  sector_splits jsonb not null default '[0.333,0.666,1]'::jsonb,
  samples jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_saved_telemetries_user_track
  on public.saved_telemetries (user_id, track_id, lap_time_sec asc);

-- 4. RECORD MONDIALI PER PISTA (Top 20 Globale + Telemetria On-Demand)
--    1 riga migliore per (track_id, user_id, weather, session_mode), così:
--    - vista "Assoluto" usa DISTINCT ON (user_id) => 1 miglior tempo per giocatore
--    - viste filtrate (Asciutto / Pioggia / Qualifica / Gara / Prove) mostrano
--      comunque il miglior tempo del giocatore in quella specifica categoria!
create table if not exists public.global_lap_records (
  id uuid primary key default gen_random_uuid(),
  track_id text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  username text not null,
  driver_name text not null,
  driver_code text not null default 'PIL',
  team_id text not null default 'ferrari',
  car_name text not null default 'Ferrari SF-26',
  lap_time_sec double precision not null check (lap_time_sec >= 15.0),
  sectors jsonb not null default '[null,null,null]'::jsonb,
  session_mode text not null check (session_mode in ('qualifying', 'race', 'practice')),
  weather text not null check (weather in ('dry', 'rain')),
  compound text not null default 'M',
  physics_active_count integer not null default 7,
  physics_label text not null default 'Fisica 7/7',
  track_length_m double precision not null default 5000,
  sector_splits jsonb not null default '[0.333,0.666,1]'::jsonb,
  telemetry_samples jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_global_lap_bucket unique (track_id, user_id, weather, session_mode)
);

create index if not exists idx_global_lap_records_track_time
  on public.global_lap_records (track_id, lap_time_sec asc);

create index if not exists idx_global_lap_records_filter
  on public.global_lap_records (track_id, weather, session_mode, lap_time_sec asc);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.account_snapshots enable row level security;
alter table public.saved_telemetries enable row level security;
alter table public.global_lap_records enable row level security;

-- Profiles: lettura pubblica (nomi in classifica), scrittura solo sul proprio profilo
drop policy if exists "profiles_select_public" on public.profiles;
create policy "profiles_select_public" on public.profiles
  for select using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- Account Snapshots: strettamente privati al proprietario
drop policy if exists "snapshots_select_own" on public.account_snapshots;
create policy "snapshots_select_own" on public.account_snapshots
  for select using (auth.uid() = user_id);

drop policy if exists "snapshots_insert_own" on public.account_snapshots;
create policy "snapshots_insert_own" on public.account_snapshots
  for insert with check (auth.uid() = user_id);

drop policy if exists "snapshots_update_own" on public.account_snapshots;
create policy "snapshots_update_own" on public.account_snapshots
  for update using (auth.uid() = user_id);

-- Saved Telemetries: strettamente private al proprietario
drop policy if exists "saved_tel_select_own" on public.saved_telemetries;
create policy "saved_tel_select_own" on public.saved_telemetries
  for select using (auth.uid() = user_id);

drop policy if exists "saved_tel_insert_own" on public.saved_telemetries;
create policy "saved_tel_insert_own" on public.saved_telemetries
  for insert with check (auth.uid() = user_id);

drop policy if exists "saved_tel_update_own" on public.saved_telemetries;
create policy "saved_tel_update_own" on public.saved_telemetries
  for update using (auth.uid() = user_id);

drop policy if exists "saved_tel_delete_own" on public.saved_telemetries;
create policy "saved_tel_delete_own" on public.saved_telemetries
  for delete using (auth.uid() = user_id);

-- Global Lap Records: lettura pubblica (classifica + telemetrie Top 20), scrittura solo propria
drop policy if exists "global_laps_select_public" on public.global_lap_records;
create policy "global_laps_select_public" on public.global_lap_records
  for select using (true);

drop policy if exists "global_laps_insert_own" on public.global_lap_records;
create policy "global_laps_insert_own" on public.global_lap_records
  for insert with check (auth.uid() = user_id);

drop policy if exists "global_laps_update_own" on public.global_lap_records;
create policy "global_laps_update_own" on public.global_lap_records
  for update using (auth.uid() = user_id);

-- =============================================================================
-- FUNZIONI RPC OTTIMIZZATE (senza inviare i campioni telemetrici nelle liste!)
-- =============================================================================

-- A) Miglior tempo assoluto (#1) per ciascuna pista (per il carosello & Track Select)
create or replace function public.get_all_tracks_world_records()
returns table (
  id uuid,
  track_id text,
  user_id uuid,
  username text,
  driver_name text,
  driver_code text,
  team_id text,
  car_name text,
  lap_time_sec double precision,
  sectors jsonb,
  session_mode text,
  weather text,
  compound text,
  physics_active_count integer,
  physics_label text,
  recorded_at timestamptz
)
language sql
stable
as $$
  select distinct on (g.track_id)
    g.id,
    g.track_id,
    g.user_id,
    g.username,
    g.driver_name,
    g.driver_code,
    g.team_id,
    g.car_name,
    g.lap_time_sec,
    g.sectors,
    g.session_mode,
    g.weather,
    g.compound,
    g.physics_active_count,
    g.physics_label,
    g.recorded_at
  from public.global_lap_records g
  order by g.track_id, g.lap_time_sec asc, g.recorded_at asc;
$$;

-- B) Classifica Top 20 di una pista (1 miglior tempo per giocatore + filtri opzionali)
create or replace function public.get_track_leaderboard(
  p_track_id text,
  p_weather text default null,
  p_mode text default null,
  p_limit integer default 20
)
returns table (
  id uuid,
  track_id text,
  user_id uuid,
  username text,
  driver_name text,
  driver_code text,
  team_id text,
  car_name text,
  lap_time_sec double precision,
  sectors jsonb,
  session_mode text,
  weather text,
  compound text,
  physics_active_count integer,
  physics_label text,
  recorded_at timestamptz
)
language sql
stable
as $$
  with best_per_user as (
    select distinct on (g.user_id)
      g.id,
      g.track_id,
      g.user_id,
      g.username,
      g.driver_name,
      g.driver_code,
      g.team_id,
      g.car_name,
      g.lap_time_sec,
      g.sectors,
      g.session_mode,
      g.weather,
      g.compound,
      g.physics_active_count,
      g.physics_label,
      g.recorded_at
    from public.global_lap_records g
    where g.track_id = p_track_id
      and (p_weather is null or p_weather = '' or p_weather = 'all' or g.weather = p_weather)
      and (p_mode is null or p_mode = '' or p_mode = 'all' or g.session_mode = p_mode)
    order by g.user_id, g.lap_time_sec asc, g.recorded_at asc
  )
  select *
  from best_per_user
  order by lap_time_sec asc, recorded_at asc
  limit greatest(1, least(coalesce(p_limit, 20), 50));
$$;

-- C) Scarica la telemetria completa di una singola voce della Top 20 on-demand
create or replace function public.get_global_lap_telemetry(p_record_id uuid)
returns table (
  id uuid,
  track_id text,
  user_id uuid,
  username text,
  driver_name text,
  driver_code text,
  team_id text,
  car_name text,
  lap_time_sec double precision,
  sectors jsonb,
  session_mode text,
  weather text,
  compound text,
  physics_active_count integer,
  physics_label text,
  track_length_m double precision,
  sector_splits jsonb,
  telemetry_samples jsonb,
  recorded_at timestamptz
)
language sql
stable
as $$
  select
    g.id,
    g.track_id,
    g.user_id,
    g.username,
    g.driver_name,
    g.driver_code,
    g.team_id,
    g.car_name,
    g.lap_time_sec,
    g.sectors,
    g.session_mode,
    g.weather,
    g.compound,
    g.physics_active_count,
    g.physics_label,
    g.track_length_m,
    g.sector_splits,
    g.telemetry_samples,
    g.recorded_at
  from public.global_lap_records g
  where g.id = p_record_id
  limit 1;
$$;

-- D) Inserimento / aggiornamento atomico (sovrascrive solo se il nuovo tempo è migliore)
create or replace function public.upsert_global_lap_record(
  p_track_id text,
  p_username text,
  p_driver_name text,
  p_driver_code text,
  p_team_id text,
  p_car_name text,
  p_lap_time_sec double precision,
  p_sectors jsonb,
  p_session_mode text,
  p_weather text,
  p_compound text,
  p_physics_active_count integer,
  p_physics_label text,
  p_track_length_m double precision,
  p_sector_splits jsonb,
  p_telemetry_samples jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_existing_id uuid;
  v_existing_time double precision;
  v_result_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_lap_time_sec is null or p_lap_time_sec < 15.0 then
    raise exception 'Invalid lap time';
  end if;

  select id, lap_time_sec into v_existing_id, v_existing_time
  from public.global_lap_records
  where track_id = p_track_id
    and user_id = v_uid
    and weather = p_weather
    and session_mode = p_session_mode
  limit 1;

  if v_existing_id is not null then
    if p_lap_time_sec < v_existing_time - 0.0005 then
      update public.global_lap_records
      set
        username = p_username,
        driver_name = p_driver_name,
        driver_code = p_driver_code,
        team_id = p_team_id,
        car_name = p_car_name,
        lap_time_sec = p_lap_time_sec,
        sectors = coalesce(p_sectors, '[null,null,null]'::jsonb),
        compound = coalesce(p_compound, 'M'),
        physics_active_count = coalesce(p_physics_active_count, 7),
        physics_label = coalesce(p_physics_label, 'Fisica 7/7'),
        track_length_m = coalesce(p_track_length_m, 5000),
        sector_splits = coalesce(p_sector_splits, '[0.333,0.666,1]'::jsonb),
        telemetry_samples = coalesce(p_telemetry_samples, '{}'::jsonb),
        recorded_at = now(),
        updated_at = now()
      where id = v_existing_id
      returning id into v_result_id;
      return v_result_id;
    else
      return v_existing_id;
    end if;
  else
    insert into public.global_lap_records (
      track_id, user_id, username, driver_name, driver_code, team_id, car_name,
      lap_time_sec, sectors, session_mode, weather, compound,
      physics_active_count, physics_label, track_length_m, sector_splits, telemetry_samples
    ) values (
      p_track_id, v_uid, p_username, p_driver_name, p_driver_code, p_team_id, p_car_name,
      p_lap_time_sec, coalesce(p_sectors, '[null,null,null]'::jsonb), p_session_mode, p_weather,
      coalesce(p_compound, 'M'), coalesce(p_physics_active_count, 7),
      coalesce(p_physics_label, 'Fisica 7/7'), coalesce(p_track_length_m, 5000),
      coalesce(p_sector_splits, '[0.333,0.666,1]'::jsonb), coalesce(p_telemetry_samples, '{}'::jsonb)
    )
    returning id into v_result_id;
    return v_result_id;
  end if;
end;
$$;

grant execute on function public.get_all_tracks_world_records() to anon, authenticated;
grant execute on function public.get_track_leaderboard(text, text, text, integer) to anon, authenticated;
grant execute on function public.get_global_lap_telemetry(uuid) to anon, authenticated;
grant execute on function public.upsert_global_lap_record(
  text, text, text, text, text, text, double precision, jsonb, text, text, text, integer, text, double precision, jsonb, jsonb
) to authenticated;
