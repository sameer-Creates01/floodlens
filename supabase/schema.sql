-- FloodLens Supabase Schema (Phase 1 + ready for Phase 2 voting)
-- Paste into Supabase Dashboard -> SQL Editor -> Run.
-- All reads/writes go through Next.js API Route Handlers using SUPABASE_SERVICE_ROLE_KEY.
-- RLS is enabled with NO anon policies so direct client DB access is completely blocked.

create extension if not exists pgcrypto;

create table if not exists public.reports (
  id text primary key,
  lat double precision not null check (lat >= -90 and lat <= 90),
  lng double precision not null check (lng >= -180 and lng <= 180),
  area_label text,
  image_path text not null,
  image_url text not null,
  depth_class text not null check (depth_class in ('ankle', 'knee', 'waist')),
  moving_water boolean not null default false,
  hazards jsonb not null default '[]'::jsonb,
  confidence double precision not null check (confidence >= 0 and confidence <= 1),
  reasoning text not null,
  rain_mm_3h double precision,
  rain_unavailable boolean not null default false,
  nearby_count_3h integer not null default 0 check (nearby_count_3h >= 0),
  risk_score integer not null check (risk_score >= 0 and risk_score <= 100),
  risk_rating text not null check (risk_rating in ('lower', 'medium', 'high', 'uncertain')),
  risk_label text not null,
  moving_water_override boolean not null default false,
  low_confidence boolean not null default false,
  ai_source text not null default 'gemini' check (ai_source in ('gemini', 'mock')),
  is_demo boolean not null default false,
  device_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz, -- NULL means never expires (used for Demo pins)
  cleared_at timestamptz,
  clear_votes_count integer not null default 0,
  still_flooded_count integer not null default 0
);

create index if not exists idx_reports_active_created
  on public.reports (created_at desc)
  where cleared_at is null;

create index if not exists idx_reports_geo
  on public.reports (lat, lng)
  where cleared_at is null;

create table if not exists public.report_votes (
  id uuid primary key default gen_random_uuid(),
  report_id text not null references public.reports(id) on delete cascade,
  device_hash text not null,
  vote_type text not null check (vote_type in ('still_flooded', 'water_cleared')),
  created_at timestamptz not null default now(),
  unique (report_id, device_hash, vote_type)
);

create table if not exists public.rate_limits (
  key_hash text not null,
  action text not null check (action in ('upload', 'vote')),
  window_start timestamptz not null default now(),
  count integer not null default 1,
  primary key (key_hash, action)
);

-- Enable RLS on all tables (service_role bypasses RLS; anon/authenticated have ZERO access).
alter table public.reports enable row level security;
alter table public.report_votes enable row level security;
alter table public.rate_limits enable row level security;

revoke all on public.reports from anon, authenticated;
revoke all on public.report_votes from anon, authenticated;
revoke all on public.rate_limits from anon, authenticated;

-- Explicitly grant server-only service_role access (prevents "permission denied for table reports"
-- on projects where default privileges do not auto-grant public tables to service_role).
grant usage on schema public to service_role;
grant select, insert, update, delete on public.reports to service_role;
grant select, insert, update, delete on public.report_votes to service_role;
grant select, insert, update, delete on public.rate_limits to service_role;

-- Atomic serverless-safe rate limiter RPC (callable only by service_role).
create or replace function public.check_and_increment_rate_limit(
  p_key_hash text,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  retry_after_seconds integer,
  remaining integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_row public.rate_limits%rowtype;
  v_elapsed integer;
begin
  select * into v_row
  from public.rate_limits
  where key_hash = p_key_hash and action = p_action
  for update;

  if not found then
    insert into public.rate_limits (key_hash, action, window_start, count)
    values (p_key_hash, p_action, v_now, 1);
    return query select true, 0, greatest(0, p_limit - 1);
    return;
  end if;

  v_elapsed := extract(epoch from (v_now - v_row.window_start))::integer;

  if v_elapsed >= p_window_seconds then
    update public.rate_limits
    set window_start = v_now, count = 1
    where key_hash = p_key_hash and action = p_action;
    return query select true, 0, greatest(0, p_limit - 1);
    return;
  end if;

  if v_row.count >= p_limit then
    return query select false, greatest(1, p_window_seconds - v_elapsed), 0;
    return;
  end if;

  update public.rate_limits
  set count = v_row.count + 1
  where key_hash = p_key_hash and action = p_action;

  return query select true, 0, greatest(0, p_limit - (v_row.count + 1));
end;
$$;

revoke all on function public.check_and_increment_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_and_increment_rate_limit(text, text, integer, integer) to service_role;

-- Storage bucket: public READ ONLY (uploads occur ONLY via Next.js server using service_role).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'flood-photos',
  'flood-photos',
  true,
  1048576,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = true,
  file_size_limit = 1048576,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
