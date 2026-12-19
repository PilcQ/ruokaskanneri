-- Run after the migrations as a superuser: psql -v ON_ERROR_STOP=1 -f admin_review_test.sql
begin;

insert into private.app_admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
insert into storage.objects (bucket_id, name, owner_id)
values ('product-photos', '6412345678907/11111111-2222-4333-8444-555555555555.jpg', '00000000-0000-0000-0000-0000000000a1');

set local role authenticated;
-- A normal user is not an admin and cannot see someone else's pending photo.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
do $$ begin
  if public.am_i_admin() then raise exception 'user reported as admin'; end if;
  if (select count(*) from storage.objects) <> 0 then raise exception 'user sees pending photo'; end if;
  begin perform * from public.admin_pending_submissions();
        raise exception 'user read the queue';
  exception when insufficient_privilege then null; end;
end $$;

-- The admin is told so, sees the photo and the queue.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
do $$ begin
  if not public.am_i_admin() then raise exception 'admin not recognised'; end if;
  if (select count(*) from storage.objects) <> 1 then raise exception 'admin cannot see pending photo'; end if;
  perform * from public.admin_pending_submissions();
end $$;

-- anon cannot ask.
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
do $$ begin
  begin perform public.am_i_admin();
        raise exception 'anon may call am_i_admin';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
\echo admin_review_test OK
