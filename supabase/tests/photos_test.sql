-- Run after the migrations as a superuser: psql -v ON_ERROR_STOP=1 -f photos_test.sql
begin;

-- A and B share a group; C is an outsider.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.create_group('Koti');
create temp table inv as select code from public.create_group_invite();
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select public.join_group((select code from inv), 'B');

-- A uploads a photo (the Storage API inserts the object as A) and submits it.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
insert into storage.objects (bucket_id, name)
values ('product-photos', '6412345678907/11111111-2222-4333-8444-555555555555.jpg');
do $$ begin
  begin insert into storage.objects (bucket_id, name) values ('product-photos', 'not-a-gtin/x.jpg');
        raise exception 'bad path accepted';
  exception when insufficient_privilege then null; end;
  begin perform public.submit_photo('6412345678907', '6412345678907/99999999-2222-4333-8444-555555555555.jpg');
        raise exception 'missing photo accepted';
  exception when sqlstate '22023' then null; end;
  begin perform public.submit_photo('96385074', '6412345678907/11111111-2222-4333-8444-555555555555.jpg');
        raise exception 'gtin mismatch accepted';
  exception when sqlstate '22023' then null; end;
end $$;
select public.submit_photo('6412345678907', '6412345678907/11111111-2222-4333-8444-555555555555.jpg');
do $$ begin
  if (select group_id from public.submissions where photo_path is not null) is null then
    raise exception 'photo not shared with group';
  end if;
end $$;

-- B (group) sees the photo and the submission; C sees neither; anon sees nothing.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
do $$ begin
  if (select count(*) from storage.objects) <> 1 then raise exception 'group member cannot see photo'; end if;
  if (select count(*) from public.submissions where photo_path is not null) <> 1 then raise exception 'group row hidden'; end if;
  -- B cannot delete A's photo.
  delete from storage.objects;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
do $$ begin
  if (select count(*) from storage.objects) <> 0 then raise exception 'outsider sees photo'; end if;
  begin perform public.submit_photo('6412345678907', '6412345678907/11111111-2222-4333-8444-555555555555.jpg');
        raise exception 'outsider submitted someone else''s photo';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
do $$ begin
  if (select count(*) from storage.objects) <> 0 then raise exception 'anon sees private photo'; end if;
end $$;

-- An admin approves: products.image_path is set and the photo becomes readable by anyone.
reset role;
select public.review_submission((select id from public.submissions where photo_path is not null), true);
do $$ begin
  if (select image_path from public.products where gtin = '6412345678907')
     <> '6412345678907/11111111-2222-4333-8444-555555555555.jpg' then
    raise exception 'image_path not set';
  end if;
  if (select verification_status from public.products where gtin = '6412345678907') <> 'community_verified' then
    raise exception 'unexpected status';
  end if;
  if exists (select 1 from public.product_submissions where gtin = '6412345678907') then
    raise exception 'photo-only row written to text history';
  end if;
end $$;
set local role anon;
do $$ begin
  if (select count(*) from storage.objects) <> 1 then raise exception 'approved photo not public'; end if;
end $$;
-- A can no longer delete the now-public photo.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
delete from storage.objects;
reset role;
do $$ begin
  if (select count(*) from storage.objects) <> 1 then raise exception 'public photo deleted by uploader'; end if;
end $$;

-- Admin queue lists photo_path.
insert into storage.objects (bucket_id, name, owner_id)
values ('product-photos', '96385074/11111111-2222-4333-8444-666666666666.jpg', '00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select public.submit_photo('96385074', '96385074/11111111-2222-4333-8444-666666666666.jpg');
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  if (select photo_path from public.admin_pending_submissions() where gtin = '96385074') is null then
    raise exception 'queue lacks photo_path';
  end if;
end $$;

rollback;
\echo photos_test OK
