-- Run after the profile and availability migrations, as the database owner.
create table public.bookclub_login_aliases (
  login_id uuid primary key,
  profile_id text not null references public.bookclub_profiles(id) on delete restrict,
  check (login_id::text <> profile_id)
);
create index bookclub_login_aliases_profile_idx on public.bookclub_login_aliases(profile_id);
alter table public.bookclub_login_aliases enable row level security;
revoke all on public.bookclub_login_aliases from public, anon, authenticated;
grant select on public.bookclub_login_aliases to authenticated;
create policy "Read own login mapping" on public.bookclub_login_aliases
  for select to authenticated using (login_id = (select auth.uid()));

create function public.bookclub_profile_id() returns text
language sql stable security invoker set search_path = '' as $$
  select coalesce((select profile_id from public.bookclub_login_aliases
                   where login_id = auth.uid()), auth.uid()::text)
$$;
revoke execute on function public.bookclub_profile_id() from public, anon;
grant execute on function public.bookclub_profile_id() to authenticated;

-- Keep the existing signup checks and prevent a linked login recreating its old row.
create policy "Only primary logins create profiles" on public.bookclub_profiles
  as restrictive for insert to authenticated
  with check (id = (select public.bookclub_profile_id()));

-- A linked login may edit the shared name, never the primary email, ID or role.
revoke update on public.bookclub_profiles from public, anon, authenticated;
grant update ("displayName", "updatedAt") on public.bookclub_profiles to authenticated;
drop policy if exists "Users can update own profile" on public.bookclub_profiles;
drop policy if exists "Users can update their own bookclub profile" on public.bookclub_profiles;
create policy "Edit shared display name" on public.bookclub_profiles
  for update to authenticated using (id = (select public.bookclub_profile_id()))
  with check (id = (select public.bookclub_profile_id()));

drop policy if exists "Insert own availability" on public.bookclub_availabilities;
drop policy if exists "Update own availability" on public.bookclub_availabilities;
drop policy if exists "Delete own availability" on public.bookclub_availabilities;
create policy "Insert own availability" on public.bookclub_availabilities
  for insert to authenticated with check ("userId" = (select public.bookclub_profile_id()));
create policy "Update own availability" on public.bookclub_availabilities
  for update to authenticated using ("userId" = (select public.bookclub_profile_id()))
  with check ("userId" = (select public.bookclub_profile_id()));
create policy "Delete own availability" on public.bookclub_availabilities
  for delete to authenticated using ("userId" = (select public.bookclub_profile_id()));

-- Owner-only merge for two existing member logins. A conflicting vote aborts
-- the entire transaction so an operator can review it without losing data.
create function public.bookclub_link_member(source_login uuid, primary_login uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform id from public.bookclub_profiles
    where id in (source_login::text, primary_login::text) order by id for update;
  if (select count(*) from public.bookclub_profiles
      where id in (source_login::text, primary_login::text) and not "isAdmin") <> 2
    or exists (select from public.bookclub_login_aliases where login_id in (source_login, primary_login))
    or exists (select from public.bookclub_book_polls p where strpos(to_jsonb(p)::text, source_login::text)>0)
  then raise exception 'Review profiles, existing links and book polls before linking'; end if;

  update public.bookclub_availabilities set "userId" = primary_login::text where "userId" = source_login::text;
  update public.bookclub_books set "recommenderId" = primary_login::text where "recommenderId" = source_login::text;
  if to_regclass('public.bookclub_recommendations') is not null then
    update public.bookclub_recommendations set "recommenderId" = primary_login::text where "recommenderId" = source_login::text;
  end if;
  update public.bookclub_login_aliases set profile_id = primary_login::text where profile_id = source_login::text;
  insert into public.bookclub_login_aliases values (source_login, primary_login::text);
  delete from public.bookclub_profiles where id = source_login::text;
end
$$;
revoke execute on function public.bookclub_link_member(uuid,uuid) from public, anon, authenticated, service_role;
