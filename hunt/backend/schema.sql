-- CAB Limits hunt forecast: member backend (Supabase / Postgres). Reference copy of the applied migrations.
-- Privacy rules:
--   * reports carry a zone (fixed grid about 10 miles across), never coordinates
--   * raw reports and saved spots are readable only by their owner (row level security)
--   * other members read only through zone_reports / zone_map / photo_feed, which need is_subscriber
--   * is_subscriber and is_admin can only be set from the dashboard, never by the member

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  is_subscriber boolean not null default false,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "own profile read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.profiles from authenticated, anon;
grant update (display_name) on public.profiles to authenticated;

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles (id) values (new.id); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.is_subscriber() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select is_subscriber from public.profiles where id = auth.uid()), false) $$;

create table public.reports (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  hunt_date date not null,
  zone text not null check (zone ~ '^g[0-9]{1,4}_[0-9]{1,4}$'),
  guns smallint not null check (guns between 1 and 8),
  birds smallint not null check (birds >= 0 and birds <= guns * 7),
  species jsonb,
  anonymous boolean not null default false,
  photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[0-9a-z_-]{1,40}\.(jpg|webp)$'),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, zone, hunt_date)
);
create index reports_zone_date on public.reports (zone, hunt_date);
create index reports_user on public.reports (user_id);
alter table public.reports enable row level security;
create policy "own reports read" on public.reports for select to authenticated using (user_id = (select auth.uid()));
create policy "subscribers post own" on public.reports for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_subscriber()) and hidden = false
              and (photo_path is null or split_part(photo_path, '/', 1) = (select auth.uid())::text));
create policy "own reports delete" on public.reports for delete to authenticated using (user_id = (select auth.uid()));

-- Hunt date: today or up to 3 days back, California time
create function public.check_report_date() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.hunt_date > (now() at time zone 'America/Los_Angeles')::date or new.hunt_date < (now() at time zone 'America/Los_Angeles')::date - 3 then
    raise exception 'Hunt date must be today or up to 3 days back';
  end if;
  return new;
end $$;
create trigger reports_date before insert on public.reports for each row execute function public.check_report_date();

create table public.saved_spots (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) <= 60),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  created_at timestamptz not null default now()
);
create index saved_spots_user on public.saved_spots (user_id);
alter table public.saved_spots enable row level security;
create policy "own spots" on public.saved_spots for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.zone_reports(zones text[], since date)
returns table (zone text, hunt_date date, bpg numeric)
language sql stable security definer set search_path = '' as $$
  select r.zone, r.hunt_date, round(r.birds::numeric / r.guns, 2)
  from public.reports r
  where public.is_subscriber() and not r.hidden
    and r.zone = any (zones[1:50]) and r.hunt_date >= greatest(since, current_date - 8)
$$;

create function public.zone_map(since date)
returns table (zone text, reports int, median_bpg numeric, last_date date)
language sql stable security definer set search_path = '' as $$
  select r.zone, count(*)::int,
         round(percentile_cont(0.5) within group (order by r.birds::numeric / r.guns)::numeric, 1),
         max(r.hunt_date)
  from public.reports r
  where public.is_subscriber() and not r.hidden and r.hunt_date >= greatest(since, current_date - 8)
  group by r.zone
$$;

create function public.photo_feed(zones text[], since date)
returns table (id bigint, zone text, hunt_date date, guns smallint, birds smallint, poster text, photo_path text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.zone, r.hunt_date, r.guns, r.birds,
         case when r.anonymous then 'Anonymous hunter' else coalesce(p.display_name, 'Member') end,
         r.photo_path
  from public.reports r join public.profiles p on p.id = r.user_id
  where public.is_subscriber() and not r.hidden and r.photo_path is not null
    and r.zone = any (zones[1:50]) and r.hunt_date >= greatest(since, current_date - 14)
  order by r.created_at desc limit 50
$$;

revoke execute on function public.zone_reports, public.zone_map, public.photo_feed, public.is_subscriber from anon, public;
grant execute on function public.zone_reports, public.zone_map, public.photo_feed, public.is_subscriber to authenticated;
revoke execute on function public.handle_new_user, public.check_report_date from anon, authenticated, public;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hunt-photos', 'hunt-photos', false, 2097152, array['image/jpeg','image/webp']);
create policy "subscribers upload own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'hunt-photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_subscriber()));
create policy "owners delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'hunt-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "subscribers view photos" on storage.objects for select to authenticated
  using (bucket_id = 'hunt-photos' and (select public.is_subscriber()));
