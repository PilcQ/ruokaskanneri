-- Ruokavahti phase 1: user corrections are private until an admin approves them.
--
-- * The app no longer writes to the shared products table. A signed-in user (anonymous sign-in
--   is enough) sends a correction with submit_correction(); it lands in public.submissions as
--   'pending' and only that user can read it back.
-- * An admin approves or rejects with review_submission(). Approval copies the data to
--   public.products for everyone and detaches the submitter (user_id is cleared).
-- * Admins see the queue through admin_pending_submissions(), which never returns user ids.
-- * The allergy profile is never sent to the server; a correction holds product data only.
-- * Group sharing (group_id) arrives in phase 2; the column is reserved here.

-- ---------------------------------------------------------------------------
-- Helpers in a schema that is not exposed through the Data API.
create schema if not exists private;
revoke all on schema private from public;

create table private.app_admins (
  user_id uuid primary key,
  note text,
  created_at timestamptz not null default now()
);
comment on table private.app_admins is
  'Users allowed to review submissions. Add one in the SQL editor: insert into private.app_admins (user_id) values (''<uuid>'');';

-- True for an admin user, and for trusted direct database sessions (SQL editor, service role),
-- which carry no end-user JWT.
create or replace function private.can_review()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
    or nullif(current_setting('request.jwt.claims', true), '') is null
       and nullif(current_setting('request.jwt.claim.sub', true), '') is null
    or exists (select 1 from private.app_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function private.can_review() from public;

-- ---------------------------------------------------------------------------
alter table public.products add column approved_at timestamptz;
alter table public.products add column origin_country text check (origin_country ~ '^[A-Z]{2}$');
comment on column public.products.origin_country is 'ISO 3166-1 alpha-2 country picked by a user and approved by an admin.';
comment on column public.products.approved_at is 'When an admin approved community data into this row.';

create table public.submissions (
  id bigint generated always as identity primary key,
  gtin text not null check (gtin ~ '^\d{8}$' or gtin ~ '^\d{12,13}$'),
  -- Cleared on approval, so approved data cannot be traced back to a person.
  user_id uuid default auth.uid(),
  -- Phase 2: the submitter's group, so family members see the correction too.
  group_id uuid,
  name text check (char_length(name) <= 300),
  ingredients_text text check (char_length(ingredients_text) between 3 and 8000),
  origin_zone text check (origin_zone in ('FINLAND', 'NORDIC', 'EUROPE', 'WORLD')),
  origin_country text check (origin_country ~ '^[A-Z]{2}$'),
  user_confirmed boolean not null default false,
  ocr_uncertain boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  reject_reason text check (char_length(reject_reason) <= 500),
  created_at timestamptz not null default now(),
  constraint submissions_has_content check (ingredients_text is not null or origin_zone is not null)
);
comment on table public.submissions is
  'Product corrections from users. Private to the submitter until an admin approves them into products.';

create index submissions_user_idx on public.submissions (user_id, created_at desc);
create index submissions_pending_idx on public.submissions (created_at) where status = 'pending';
create index submissions_gtin_idx on public.submissions (gtin);

alter table public.submissions enable row level security;

create policy submissions_read_own on public.submissions
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- A user may withdraw a correction that has not been reviewed yet.
create policy submissions_delete_own_pending on public.submissions
  for delete to authenticated
  using ((select auth.uid()) = user_id and status = 'pending');

revoke all on public.submissions from anon, authenticated;
grant select, delete on public.submissions to authenticated;

-- ---------------------------------------------------------------------------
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
  -- Simple abuse guard: 30 corrections per user per day.
  if (select count(*) from public.submissions s
      where s.user_id = v_uid and s.created_at > now() - interval '1 day') >= 30 then
    raise exception 'daily limit reached' using errcode = '54000';
  end if;

  insert into public.submissions (gtin, user_id, name, ingredients_text, origin_zone, origin_country,
                                  user_confirmed, ocr_uncertain)
  values (p_gtin, v_uid, left(nullif(btrim(p_name), ''), 300), v_text, p_origin_zone, v_country,
          coalesce(p_user_confirmed, false), coalesce(p_ocr_uncertain, false))
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.submit_correction(text, text, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.submit_correction(text, text, text, text, text, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Review queue for admins. No user ids are returned.
create or replace function public.admin_pending_submissions()
returns table (
  id bigint,
  gtin text,
  name text,
  ingredients_text text,
  origin_zone text,
  origin_country text,
  user_confirmed boolean,
  ocr_uncertain boolean,
  created_at timestamptz,
  current_ingredients_text text,
  current_origin_zone text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_review() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
    select s.id, s.gtin, s.name, s.ingredients_text, s.origin_zone, s.origin_country,
           s.user_confirmed, s.ocr_uncertain, s.created_at,
           p.ingredients_text, p.origin_zone
    from public.submissions s
    left join public.products p on p.gtin = s.gtin
    where s.status = 'pending'
    order by s.created_at;
end;
$$;

revoke execute on function public.admin_pending_submissions() from public, anon;
grant execute on function public.admin_pending_submissions() to authenticated;

create or replace function public.review_submission(p_id bigint, p_approve boolean, p_reason text default null)
returns public.submissions
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.submissions;
  v_status text;
begin
  if not private.can_review() then
    raise exception 'admin only' using errcode = '42501';
  end if;

  select * into s from public.submissions where id = p_id for update;
  if s.id is null then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;
  if s.status <> 'pending' then
    raise exception 'already reviewed' using errcode = '22023';
  end if;

  if p_approve then
    v_status := case when s.user_confirmed then 'community_verified' else 'community_ocr_unverified' end;
    insert into public.products as p (gtin, name, ingredients_text, ingredients_lang, origin_zone, origin_country,
                                      source, verification_status, ocr_uncertain,
                                      ingredients_updated_at, approved_at)
    values (s.gtin, s.name, s.ingredients_text, case when s.ingredients_text is null then null else 'fi' end,
            s.origin_zone, s.origin_country, 'community', v_status, s.ocr_uncertain, now(), now())
    on conflict (gtin) do update
      set name = coalesce(excluded.name, p.name),
          ingredients_text = coalesce(excluded.ingredients_text, p.ingredients_text),
          ingredients_lang = coalesce(excluded.ingredients_lang, p.ingredients_lang),
          origin_zone = coalesce(excluded.origin_zone, p.origin_zone),
          origin_country = case when excluded.origin_zone is null then p.origin_country else excluded.origin_country end,
          source = 'community',
          verification_status = case when excluded.ingredients_text is null then p.verification_status
                                     else excluded.verification_status end,
          ocr_uncertain = case when excluded.ingredients_text is null then p.ocr_uncertain
                               else excluded.ocr_uncertain end,
          ingredients_updated_at = case when excluded.ingredients_text is null then p.ingredients_updated_at
                                        else now() end,
          approved_at = now(),
          updated_at = now();

    insert into public.product_submissions (gtin, ingredients_text, origin_zone, verification_status, ocr_uncertain)
    values (s.gtin, s.ingredients_text, s.origin_zone, v_status, s.ocr_uncertain);

    update public.submissions
      set status = 'approved', reviewed_at = now(), user_id = null
      where id = p_id
      returning * into s;
  else
    update public.submissions
      set status = 'rejected', reviewed_at = now(), reject_reason = left(nullif(btrim(p_reason), ''), 500)
      where id = p_id
      returning * into s;
  end if;
  return s;
end;
$$;

revoke execute on function public.review_submission(bigint, boolean, text) from public, anon;
grant execute on function public.review_submission(bigint, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- The app may no longer write to the shared table directly.
revoke execute on function public.submit_product(text, text, text, text, boolean, boolean) from anon, authenticated;

-- Community rows written before this migration were never reviewed. Queue them for review;
-- they stay in products until an admin decides (nothing is deleted here).
insert into public.submissions (gtin, user_id, name, ingredients_text, origin_zone, user_confirmed, ocr_uncertain, created_at)
select p.gtin, null, p.name, p.ingredients_text, p.origin_zone,
       p.verification_status = 'community_verified', p.ocr_uncertain, p.ingredients_updated_at
from public.products p
where p.source = 'community'
  and (p.ingredients_text is not null and char_length(p.ingredients_text) >= 3 or p.origin_zone is not null);
