-- Ruokavahti phase 2: groups (e.g. a family).
--
-- * A user belongs to at most one group. Members see each other's not yet reviewed corrections
--   at once; everyone else still sees them only after an admin approves them.
-- * The group has no name on the server. A member may give a short display name ("Äiti") that
--   only the other members see. No email, no phone number.
-- * Joining needs an invite code from a member: 10 hex characters, valid 7 days, max 10 uses.
-- * Allergy profiles are never shared through the group: only product corrections.

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table public.group_members (
  -- One group per user.
  user_id uuid primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  display_name text check (char_length(display_name) between 1 and 40),
  joined_at timestamptz not null default now()
);
create index group_members_group_idx on public.group_members (group_id);

create table public.group_invites (
  code text primary key check (code ~ '^[0-9A-F]{10}$'),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid not null,
  expires_at timestamptz not null default now() + interval '7 days',
  uses int not null default 0,
  max_uses int not null default 10
);
create index group_invites_group_idx on public.group_invites (group_id);

comment on table public.groups is 'A family or other small group. Members see each other''s pending corrections.';
comment on table public.group_invites is 'Invite codes. Never readable by clients; joined through join_group().';

-- The caller's group, or null.
create or replace function private.my_group_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.group_id from public.group_members m where m.user_id = (select auth.uid());
$$;
revoke all on function private.my_group_id() from public;
grant usage on schema private to authenticated;
grant execute on function private.my_group_id() to authenticated;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;

create policy groups_read_own on public.groups
  for select to authenticated
  using (id = (select private.my_group_id()));

create policy group_members_read_same_group on public.group_members
  for select to authenticated
  using (group_id = (select private.my_group_id()));

revoke all on public.groups, public.group_members, public.group_invites from anon, authenticated;
grant select on public.groups, public.group_members to authenticated;

-- Group members see each other's corrections (pending and rejected; approved rows are detached).
create policy submissions_read_group on public.submissions
  for select to authenticated
  using (group_id is not null and group_id = (select private.my_group_id()));

create index submissions_group_idx on public.submissions (group_id, created_at desc) where group_id is not null;

-- ---------------------------------------------------------------------------
-- Corrections are tagged with the sender's group when they are made.
create or replace function public.submit_correction(
  p_gtin text,
  p_name text,
  p_ingredients_text text,
  p_origin_zone text,
  p_origin_country text,
  p_user_confirmed boolean,
  p_ocr_uncertain boolean
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_text text := nullif(btrim(p_ingredients_text), '');
  v_country text := upper(nullif(btrim(p_origin_country), ''));
  v_id bigint;
begin
  if v_uid is null then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  if p_gtin is null or not (p_gtin ~ '^\d{8}$' or p_gtin ~ '^\d{12,13}$') then
    raise exception 'invalid gtin' using errcode = '22023';
  end if;
  if v_text is not null and (char_length(v_text) < 3 or char_length(v_text) > 8000) then
    raise exception 'invalid ingredients text' using errcode = '22023';
  end if;
  if p_origin_zone is not null and p_origin_zone not in ('FINLAND', 'NORDIC', 'EUROPE', 'WORLD') then
    raise exception 'invalid origin zone' using errcode = '22023';
  end if;
  if v_country is not null and v_country !~ '^[A-Z]{2}$' then
    raise exception 'invalid origin country' using errcode = '22023';
  end if;
  if v_text is null and p_origin_zone is null then
    raise exception 'nothing to submit' using errcode = '22023';
  end if;
  if (select count(*) from public.submissions s
      where s.user_id = v_uid and s.created_at > now() - interval '1 day') >= 30 then
    raise exception 'daily limit reached' using errcode = '54000';
  end if;

  insert into public.submissions (gtin, user_id, group_id, name, ingredients_text, origin_zone, origin_country,
                                  user_confirmed, ocr_uncertain)
  values (p_gtin, v_uid, private.my_group_id(), left(nullif(btrim(p_name), ''), 300), v_text, p_origin_zone,
          v_country, coalesce(p_user_confirmed, false), coalesce(p_ocr_uncertain, false))
  returning id into v_id;
  return v_id;
end;
$$;

-- Approval detaches the group too.
create or replace function private.detach_on_approve()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'approved' then
    new.user_id := null;
    new.group_id := null;
  end if;
  return new;
end;
$$;

create trigger submissions_detach_on_approve
  before update of status on public.submissions
  for each row execute function private.detach_on_approve();

-- ---------------------------------------------------------------------------
create or replace function private.clean_name(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(nullif(btrim(p), ''), 40);
$$;

create or replace function public.create_group(p_display_name text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid;
begin
  if v_uid is null then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  if exists (select 1 from public.group_members where user_id = v_uid) then
    raise exception 'already in a group' using errcode = '23505';
  end if;
  insert into public.groups default values returning id into v_group;
  insert into public.group_members (user_id, group_id, role, display_name)
  values (v_uid, v_group, 'owner', private.clean_name(p_display_name));
  -- Earlier pending corrections become visible to the new group.
  update public.submissions set group_id = v_group where user_id = v_uid and status = 'pending';
  return v_group;
end;
$$;

create or replace function public.create_group_invite()
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid := private.my_group_id();
  v_code text;
begin
  if v_group is null then
    raise exception 'not in a group' using errcode = '42501';
  end if;
  -- At most 20 live invites per group.
  delete from public.group_invites i where i.group_id = v_group and (i.expires_at < now() or i.uses >= i.max_uses);
  if (select count(*) from public.group_invites i where i.group_id = v_group) >= 20 then
    raise exception 'too many invites' using errcode = '54000';
  end if;
  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.group_invites as i (code, group_id, created_by)
  values (v_code, v_group, v_uid)
  returning i.code, i.expires_at into code, expires_at;
  return next;
end;
$$;

create or replace function public.join_group(p_code text, p_display_name text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Fa-f]', '', 'g'));
  inv public.group_invites;
begin
  if v_uid is null then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select * into inv from public.group_invites where code = v_code for update;
  if inv.code is null or inv.expires_at < now() or inv.uses >= inv.max_uses then
    raise exception 'invalid or expired invite' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.group_members where user_id = v_uid) then
    if private.my_group_id() = inv.group_id then
      return inv.group_id;
    end if;
    raise exception 'already in a group' using errcode = '23505';
  end if;
  update public.group_invites set uses = uses + 1 where code = v_code;
  insert into public.group_members (user_id, group_id, role, display_name)
  values (v_uid, inv.group_id, 'member', private.clean_name(p_display_name));
  update public.submissions set group_id = inv.group_id where user_id = v_uid and status = 'pending';
  return inv.group_id;
end;
$$;

-- Leaving: the user's pending corrections stop being visible to the group.
-- The oldest remaining member becomes owner; an empty group is deleted.
create or replace function private.leave(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
  v_role text;
begin
  delete from public.group_members where user_id = p_user returning group_id, role into v_group, v_role;
  if v_group is null then
    return;
  end if;
  update public.submissions set group_id = null where user_id = p_user and group_id = v_group;
  if not exists (select 1 from public.group_members where group_id = v_group) then
    delete from public.groups where id = v_group;
  elsif v_role = 'owner' then
    update public.group_members set role = 'owner'
    where user_id = (select user_id from public.group_members where group_id = v_group order by joined_at limit 1);
  end if;
end;
$$;
revoke all on function private.leave(uuid) from public;

create or replace function public.leave_group()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  perform private.leave((select auth.uid()));
end;
$$;

create or replace function public.remove_group_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.group_members where user_id = v_uid and role = 'owner') then
    raise exception 'owner only' using errcode = '42501';
  end if;
  if p_user_id = v_uid or private.my_group_id() is distinct from
     (select group_id from public.group_members where user_id = p_user_id) then
    raise exception 'not a member of your group' using errcode = '22023';
  end if;
  perform private.leave(p_user_id);
end;
$$;

create or replace function public.set_group_display_name(p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.group_members set display_name = private.clean_name(p_display_name)
  where user_id = (select auth.uid());
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.create_group(text)', 'public.create_group_invite()', 'public.join_group(text, text)',
    'public.leave_group()', 'public.remove_group_member(uuid)', 'public.set_group_display_name(text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
