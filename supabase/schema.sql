-- סכמת מסד נתונים PostgreSQL / Supabase לאפליקציית "מוכן לשלישי"
-- כוללת אכיפת Row Level Security (RLS) מלאה ברמת משתמש (auth.uid() = user_id)

create extension if not exists "pgcrypto";

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  morning_peak_start text not null default '08:30',
  morning_peak_end text not null default '13:00',
  afternoon_end text not null default '19:00',
  daily_home_errands_cap_minutes integer not null default 30 check (daily_home_errands_cap_minutes between 20 and 45),
  selected_calendar_ids text[] not null default array['primary']::text[],
  write_calendar_id text,
  os_focus_shortcut_url text,
  night_guard jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_settings add column if not exists night_guard jsonb;

create table if not exists public.weekly_sprints (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start_date text not null,
  status text not null check (status in ('planning', 'active', 'completed')),
  has_active_studio_project boolean not null default false,
  anchor_task_id text,
  motzash_completed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_weekly_sprints_user_id on public.weekly_sprints (user_id);

create table if not exists public.tasks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  sprint_id text references public.weekly_sprints(id) on delete set null,
  title text not null,
  hat text not null check (hat in ('teaching', 'studio', 'home_errands', 'personal_projects')),
  tier text not null check (tier in ('must_this_week', 'buffer_next_week', 'errand', 'bonus_project')),
  energy_slot text not null check (energy_slot in ('morning_peak', 'afternoon_light')),
  done_definition text not null default '',
  first_micro_step text not null default '',
  estimated_minutes integer not null default 30 check (estimated_minutes > 0),
  actual_minutes integer not null default 0 check (actual_minutes >= 0),
  status text not null check (status in ('backlog', 'planned', 'in_progress', 'done')),
  rollover_count integer not null default 0 check (rollover_count >= 0),
  scheduled_start text,
  scheduled_end text,
  google_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_user_id on public.tasks (user_id);
create index if not exists idx_tasks_sprint_id on public.tasks (sprint_id);

create table if not exists public.recurring_templates (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  hat text not null check (hat in ('teaching', 'studio', 'home_errands', 'personal_projects')),
  tier text not null check (tier in ('must_this_week', 'buffer_next_week', 'errand', 'bonus_project')),
  default_estimated_minutes integer not null default 30 check (default_estimated_minutes > 0),
  default_done_definition text,
  default_first_micro_step text
);

create index if not exists idx_recurring_templates_user_id on public.recurring_templates (user_id);

create table if not exists public.parking_lot_items (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  text text not null,
  captured_during_task_id text references public.tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  processed boolean not null default false
);

create index if not exists idx_parking_lot_user_id on public.parking_lot_items (user_id);

create table if not exists public.focus_sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id text not null references public.tasks(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  planned_minutes integer not null check (planned_minutes > 0),
  actual_minutes integer not null default 0 check (actual_minutes >= 0),
  extensions_used integer not null default 0 check (extensions_used in (0, 1)),
  focus_breaks_count integer not null default 0 check (focus_breaks_count >= 0),
  outcome text check (outcome in ('completed', 'paused', 'stopped_at_limit')),
  paused_at timestamptz,
  accumulated_paused_ms bigint not null default 0 check (accumulated_paused_ms >= 0),
  first_step_done boolean not null default false,
  is_active boolean not null default false
);

create index if not exists idx_focus_sessions_user_id on public.focus_sessions (user_id);
create index if not exists idx_focus_sessions_task_id on public.focus_sessions (task_id);

create table if not exists public.external_calendar_events (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null default 'google_external' check (source in ('google_external', 'sprint_block')),
  title text not null,
  start_time text not null,
  end_time text not null,
  calendar_id text,
  is_locked boolean not null default true
);

create index if not exists idx_external_calendar_events_user_id on public.external_calendar_events (user_id);

create table if not exists public.night_logs (
  user_id uuid not null references auth.users(id) on delete cascade,
  night_date text not null,
  status text not null check (status in ('on_time', 'minor_slip', 'late_night')),
  closed_at timestamptz not null default now(),
  trigger text check (trigger is null or trigger in ('youtube', 'browsing', 'local_series', 'gaming', 'work_spillover', 'other')),
  note text,
  primary key (user_id, night_date)
);

create index if not exists idx_night_logs_user_id on public.night_logs (user_id);

-- הפעלת Row Level Security על כל הטבלאות
alter table public.user_settings enable row level security;
alter table public.weekly_sprints enable row level security;
alter table public.tasks enable row level security;
alter table public.recurring_templates enable row level security;
alter table public.parking_lot_items enable row level security;
alter table public.focus_sessions enable row level security;
alter table public.external_calendar_events enable row level security;
alter table public.night_logs enable row level security;

-- מדיניות גישה מבודדת למשתמש המאומת בלבד
drop policy if exists "user_settings_owner_policy" on public.user_settings;
create policy "user_settings_owner_policy"
  on public.user_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "weekly_sprints_owner_policy" on public.weekly_sprints;
create policy "weekly_sprints_owner_policy"
  on public.weekly_sprints
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "tasks_owner_policy" on public.tasks;
create policy "tasks_owner_policy"
  on public.tasks
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "recurring_templates_owner_policy" on public.recurring_templates;
create policy "recurring_templates_owner_policy"
  on public.recurring_templates
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "parking_lot_items_owner_policy" on public.parking_lot_items;
create policy "parking_lot_items_owner_policy"
  on public.parking_lot_items
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "focus_sessions_owner_policy" on public.focus_sessions;
create policy "focus_sessions_owner_policy"
  on public.focus_sessions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "external_calendar_events_owner_policy" on public.external_calendar_events;
create policy "external_calendar_events_owner_policy"
  on public.external_calendar_events
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "night_logs_owner_policy" on public.night_logs;
create policy "night_logs_owner_policy"
  on public.night_logs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
