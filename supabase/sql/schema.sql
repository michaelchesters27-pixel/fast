create extension if not exists pgcrypto;

create table if not exists command_center_settings (
  id integer primary key default 1,
  settings jsonb not null,
  updated_at timestamptz not null default now(),
  constraint command_center_settings_singleton check (id = 1)
);

create table if not exists command_center_state (
  id integer primary key default 1,
  status text not null default 'WAITING',
  final_decision text,
  final_action text,
  action_class text,
  selected_scanner text,
  selected_direction text,
  liquidity_state jsonb,
  expansion_state jsonb,
  referee_state jsonb,
  raw_payload jsonb,
  last_refresh_time timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint command_center_state_singleton check (id = 1)
);

create table if not exists command_center_decisions (
  id uuid primary key default gen_random_uuid(),
  status text not null,
  final_decision text,
  final_action text,
  action_class text,
  selected_scanner text,
  selected_direction text,
  liquidity_direction text,
  expansion_direction text,
  referee_bias text,
  referee_priority text,
  liquidity_score integer,
  expansion_score integer,
  bullish_score integer,
  bearish_score integer,
  raw_payload jsonb,
  refresh_time timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists command_center_decisions_refresh_time_idx on command_center_decisions (refresh_time desc);
create index if not exists command_center_decisions_action_class_idx on command_center_decisions (action_class);
create index if not exists command_center_decisions_selected_scanner_idx on command_center_decisions (selected_scanner);

alter table command_center_settings enable row level security;
alter table command_center_state enable row level security;
alter table command_center_decisions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'command_center_settings' and policyname = 'Public read command_center_settings'
  ) then
    create policy "Public read command_center_settings" on command_center_settings for select using (true);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'command_center_state' and policyname = 'Public read command_center_state'
  ) then
    create policy "Public read command_center_state" on command_center_state for select using (true);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'command_center_decisions' and policyname = 'Public read command_center_decisions'
  ) then
    create policy "Public read command_center_decisions" on command_center_decisions for select using (true);
  end if;
end $$;
