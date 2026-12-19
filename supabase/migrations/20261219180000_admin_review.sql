-- Ruokavahti: in-app review screen for admins.
--
-- * public.am_i_admin() tells the app whether to show the review screen. Admins are rows in
--   private.app_admins (added in the SQL editor); nothing here makes anyone an admin.
-- * Admins may view pending photos so they can judge them. A dedicated check is used here instead of
--   private.can_review(), which also allows calls with no JWT (SQL editor), on purpose never for Storage.

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and exists (select 1 from private.app_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

create or replace function public.am_i_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin();
$$;
revoke execute on function public.am_i_admin() from public, anon;
grant execute on function public.am_i_admin() to authenticated;

create policy product_photos_read_admin on storage.objects
  for select to authenticated
  using (bucket_id = 'product-photos' and private.is_admin());
