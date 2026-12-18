-- CAB Limits hunt forecast: usernames, password sign-in by username, free vs paid limits.
-- Migration "accounts_paid". Runs after schema.sql.
-- Rules:
--   * a username is private to its owner: no summary function or other member ever reads it
--   * signing in by username never hands out an email unless the password for that account is right
--   * five wrong passwords on a username lock it for 15 minutes
--   * free accounts keep one spot on the account; paid (is_subscriber) keep any number

create extension if not exists pgcrypto with schema extensions;

alter table public.profiles add column username text unique
  check (username ~ '^[a-z0-9_]{3,20}$' and username not in ('admin','cablimits','cab_limits','support','hunt','member','anonymous','moderator'));
revoke update on public.profiles from authenticated, anon;
grant update (display_name, username) on public.profiles to authenticated;

-- New accounts carry the username they signed up with. A clash leaves it empty and the app asks for another.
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

create function public.username_taken(u text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where username = lower(trim(u))) $$;

create table public.login_fails (
  username text not null,
  at timestamptz not null default now()
);
create index login_fails_user_at on public.login_fails (username, at);
alter table public.login_fails enable row level security; -- no policies: only the functions below touch it

-- Username + password: returns the account email only when the password matches, so the app can finish a normal
-- password sign-in. Wrong password, unknown name or a locked name all return null.
create function public.login_email(u text, pw text) returns text language plpgsql volatile security definer set search_path = '' as $$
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

-- Free accounts keep one spot on the account.
create function public.can_add_spot() returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_subscriber() or not exists (select 1 from public.saved_spots where user_id = auth.uid()) $$;
drop policy "own spots" on public.saved_spots;
create policy "own spots read" on public.saved_spots for select to authenticated using (user_id = (select auth.uid()));
create policy "own spots update" on public.saved_spots for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own spots delete" on public.saved_spots for delete to authenticated using (user_id = (select auth.uid()));
create policy "own spots add" on public.saved_spots for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.can_add_spot()));

revoke execute on function public.username_taken, public.login_email, public.can_add_spot from public;
grant execute on function public.username_taken, public.login_email to anon, authenticated;
grant execute on function public.can_add_spot to authenticated;
revoke execute on function public.handle_new_user from anon, authenticated, public;
