-- Ruokavahti phase 2b: a user's own product photo, for products that have none.
--
-- * Photos go to the private bucket product-photos as <gtin>/<random uuid>.jpg (no user id in the
--   path). The app resizes them to ~800 px JPEG, which also drops EXIF (location, device).
-- * Who can see a photo follows the same rule as other corrections: the uploader and their group
--   at once, everyone after an admin approves it (products.image_path points at it).
-- * The app shows photos through short-lived signed URLs; the bucket is never public.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

alter table public.products add column image_path text;
comment on column public.products.image_path is 'Approved user photo in storage bucket product-photos.';

alter table public.submissions add column photo_path text
  check (photo_path ~ '^\d{8,14}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');
alter table public.submissions drop constraint submissions_has_content;
alter table public.submissions add constraint submissions_has_content
  check (ingredients_text is not null or origin_zone is not null or photo_path is not null);

-- True when the given user is in the caller's group (for group-visible photos).
create or replace function private.in_my_group(p_user text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and exists (
    select 1 from public.group_members m
    where m.user_id::text = p_user and m.group_id = private.my_group_id()
  );
$$;
revoke all on function private.in_my_group(text) from public;
grant execute on function private.in_my_group(text) to anon, authenticated;

-- True when an admin has approved this photo for everyone.
create or replace function private.photo_is_public(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.products p where p.image_path = p_name);
$$;
revoke all on function private.photo_is_public(text) from public;
grant usage on schema private to anon;
grant execute on function private.photo_is_public(text) to anon, authenticated;

create policy product_photos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-photos'
    and name ~ '^\d{8,14}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
  );

create policy product_photos_read on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'product-photos'
    and (
      owner_id = (select auth.uid())::text
      or private.in_my_group(owner_id)
      or private.photo_is_public(name)
    )
  );

-- An uploader may remove a photo that is not public yet.
create policy product_photos_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-photos' and owner_id = (select auth.uid())::text and not private.photo_is_public(name));

-- ---------------------------------------------------------------------------
create or replace function public.submit_photo(p_gtin text, p_path text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id bigint;
begin
  if v_uid is null then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  if p_gtin is null or not (p_gtin ~ '^\d{8}$' or p_gtin ~ '^\d{12,13}$') or p_path is null
     or split_part(p_path, '/', 1) <> p_gtin then
    raise exception 'invalid photo' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o
                 where o.bucket_id = 'product-photos' and o.name = p_path and o.owner_id = v_uid::text) then
    raise exception 'photo not uploaded' using errcode = '22023';
  end if;
  if (select count(*) from public.submissions s
      where s.user_id = v_uid and s.created_at > now() - interval '1 day') >= 30 then
    raise exception 'daily limit reached' using errcode = '54000';
  end if;
  insert into public.submissions (gtin, user_id, group_id, photo_path)
  values (p_gtin, v_uid, private.my_group_id(), p_path)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.submit_photo(text, text) from public, anon;
grant execute on function public.submit_photo(text, text) to authenticated;

-- The admin queue and approval learn about photos.
drop function public.admin_pending_submissions();
create function public.admin_pending_submissions()
returns table (
  id bigint,
  gtin text,
  name text,
  ingredients_text text,
  origin_zone text,
  origin_country text,
  photo_path text,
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
    select s.id, s.gtin, s.name, s.ingredients_text, s.origin_zone, s.origin_country, s.photo_path,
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
  v_has_text boolean;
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
    v_has_text := s.ingredients_text is not null;
    v_status := case when s.user_confirmed then 'community_verified' else 'community_ocr_unverified' end;
    insert into public.products as p (gtin, name, ingredients_text, ingredients_lang, origin_zone, origin_country,
                                      image_path, source, verification_status, ocr_uncertain,
                                      ingredients_updated_at, approved_at)
    values (s.gtin, s.name, s.ingredients_text, case when v_has_text then 'fi' end,
            s.origin_zone, s.origin_country, s.photo_path, 'community',
            case when v_has_text then v_status else 'community_verified' end,
            case when v_has_text then s.ocr_uncertain else false end, now(), now())
    on conflict (gtin) do update
      set name = coalesce(excluded.name, p.name),
          ingredients_text = coalesce(excluded.ingredients_text, p.ingredients_text),
          ingredients_lang = coalesce(excluded.ingredients_lang, p.ingredients_lang),
          origin_zone = coalesce(excluded.origin_zone, p.origin_zone),
          origin_country = case when excluded.origin_zone is null then p.origin_country else excluded.origin_country end,
          image_path = coalesce(excluded.image_path, p.image_path),
          source = 'community',
          verification_status = case when v_has_text then excluded.verification_status else p.verification_status end,
          ocr_uncertain = case when v_has_text then excluded.ocr_uncertain else p.ocr_uncertain end,
          ingredients_updated_at = case when v_has_text then now() else p.ingredients_updated_at end,
          approved_at = now(),
          updated_at = now();

    if v_has_text or s.origin_zone is not null then
      insert into public.product_submissions (gtin, ingredients_text, origin_zone, verification_status, ocr_uncertain)
      values (s.gtin, s.ingredients_text, s.origin_zone, v_status, s.ocr_uncertain);
    end if;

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
