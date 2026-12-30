-- Daily question counters for the Ask chat's spend caps. Run once in the hunt app's Supabase project.
-- "who" is a short hash of the visitor's address plus the date, so no address is stored and it cannot be
-- matched across days. Only the Edge Function (service role) can call ask_hit.
create table if not exists public.ask_usage (
  day date not null,
  who text not null,
  n integer not null default 0,
  primary key (day, who)
);
alter table public.ask_usage enable row level security; -- no policies: nobody but the service role reads or writes

create or replace function public.ask_hit(who text, per_limit integer, total_limit integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Los_Angeles')::date; mine integer; total integer;
begin
  delete from ask_usage where day < d - 7;
  select coalesce(sum(n), 0) into total from ask_usage where day = d;
  if total >= total_limit then return false; end if;
  insert into ask_usage(day, who, n) values (d, ask_hit.who, 1)
    on conflict (day, who) do update set n = ask_usage.n + 1 returning n into mine;
  if mine > per_limit then update ask_usage set n = per_limit where day = d and ask_usage.who = ask_hit.who; return false; end if;
  return true;
end $$;
revoke all on function public.ask_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.ask_hit(text, integer, integer) to service_role;
