-- Riders' display names (FR-30.2). Safe to run again.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null
    check (display_name = btrim(display_name) and char_length(display_name) between 2 and 24),
  created_at timestamptz not null default now()
);

-- one rider per name, whatever its capitals
create unique index if not exists profiles_name on public.profiles (lower(display_name));

alter table public.profiles enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant insert (id, display_name) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

drop policy if exists "signed-in riders read names" on public.profiles;
create policy "signed-in riders read names" on public.profiles
  for select to authenticated using (true);

drop policy if exists "riders add their own name" on public.profiles;
create policy "riders add their own name" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);

drop policy if exists "riders change their own name" on public.profiles;
create policy "riders change their own name" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
