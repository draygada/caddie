-- Part 35: one row per signed-in player, holding what the phone saves.
-- Run this once in the Supabase SQL editor of the project.

create table if not exists public.caddie_data (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.caddie_data enable row level security;

-- The public key ships in the app, so these policies are the only access control.
create policy "read own row" on public.caddie_data for select using (auth.uid() = user_id);
create policy "insert own row" on public.caddie_data for insert with check (auth.uid() = user_id);
create policy "update own row" on public.caddie_data for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete own row" on public.caddie_data for delete using (auth.uid() = user_id);
