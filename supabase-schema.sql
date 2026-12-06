-- Run this once in your Supabase project's SQL Editor
create table if not exists public.day2_user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.day2_user_data enable row level security;

drop policy if exists "Users can read own day2 data" on public.day2_user_data;
create policy "Users can read own day2 data"
  on public.day2_user_data for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own day2 data" on public.day2_user_data;
create policy "Users can insert own day2 data"
  on public.day2_user_data for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own day2 data" on public.day2_user_data;
create policy "Users can update own day2 data"
  on public.day2_user_data for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
