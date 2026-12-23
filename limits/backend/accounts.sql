-- CAB Limits: usernames and password sign-in by username. Runs after schema.sql.
-- Additive and safe to run more than once. The app works before this is run (sign-in by email and password);
-- this adds the username.
-- Rules:
--   * a username is private to its owner: no summary function or other member ever reads it
--   * signing in by username never hands out an email unless the password for that account is right
--   * five wrong passwords on a username lock it for 15 minutes

create extension if not exists pgcrypto with schema extensions;

alter table public.profiles add column if not exists username text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_username_key') then
    alter table public.profiles add constraint profiles_username_key unique (username);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_username_check') then
    alter table public.profiles add constraint profiles_username_check
      check (username ~ '^[a-z0-9_]{3,20}$' and username not in ('admin','cablimits','cab_limits','support','hunt','member','anonymous','moderator'));
  end if;
end $$;
revoke update on public.profiles from authenticated, anon;
grant update (display_name, username) on public.profiles to authenticated;

-- New accounts carry the username they signed up with. A clash or a bad name leaves it empty; the hunter sets one in the app.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare u text := lower(trim(new.raw_user_meta_data->>'username'));
begin
  begin
    insert into public.profiles (id, username) values (new.id, case when u ~ '^[a-z0-9_]{3,20}$' then u end);
  exception when unique_violation or check_violation then
    insert into public.profiles (id) values (new.id);
  end;
  return new;
end $$;

create or replace function public.username_taken(u text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where username = lower(trim(u))) $$;

create table if not exists public.login_fails (
  username text not null,
  at timestamptz not null default now()
);
create index if not exists login_fails_user_at on public.login_fails (username, at);
alter table public.login_fails enable row level security; -- no policies: only the function below touches it
revoke all on public.login_fails from anon, authenticated;

-- Username + password: returns the account email only when the password matches, so the app can finish a normal
-- password sign-in. Wrong password, unknown name or a locked name all return null.
create or replace function public.login_email(u text, pw text) returns text language plpgsql volatile security definer set search_path = '' as $$
declare n text := lower(trim(u)); uid uuid; em text; hash text;
begin
  if n !~ '^[a-z0-9_]{3,20}$' or pw is null or length(pw) > 200 then return null; end if;
  delete from public.login_fails where at < now() - interval '1 day';
  if (select count(*) from public.login_fails where username = n and at > now() - interval '15 minutes') >= 5 then return null; end if;
  select p.id into uid from public.profiles p where p.username = n;
  if uid is null then return null; end if;
  select a.email, a.encrypted_password into em, hash from auth.users a where a.id = uid;
  if hash is null or hash = '' or extensions.crypt(pw, hash) <> hash then
    insert into public.login_fails (username) values (n);
    return null;
  end if;
  delete from public.login_fails where username = n;
  return em;
end $$;

revoke execute on function public.username_taken, public.login_email from public;
grant execute on function public.username_taken, public.login_email to anon, authenticated;
revoke execute on function public.handle_new_user from anon, authenticated, public;
