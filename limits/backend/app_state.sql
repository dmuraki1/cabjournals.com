-- Hunt log, bird reports, per-spot settings and the hunter's own factor numbers, kept on the account so they
-- come back on any phone or browser the member signs in on. One private row per member; the app merges and
-- writes the whole document. Only the owner can read or write it. Deleted with the account.
-- Additive: creates one new table. Safe to run more than once.
create table if not exists public.app_state (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  data jsonb not null check (pg_column_size(data) < 400000),
  updated_at timestamptz not null default now()
);
alter table public.app_state enable row level security;
drop policy if exists "own state" on public.app_state;
create policy "own state" on public.app_state for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.app_state to authenticated;
revoke all on public.app_state from anon;
