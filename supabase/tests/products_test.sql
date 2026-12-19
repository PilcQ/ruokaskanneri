-- Run after the migration as a superuser: psql -v ON_ERROR_STOP=1 -f products_test.sql
-- Each block raises an exception if an expectation fails.
begin;
-- Since the submissions migration, submit_product() is server-side only (admin approval path).

-- 0) the app (anon / authenticated) can no longer call it
set local role anon;
do $$ begin
  begin perform public.submit_product('6412345678907', null, 'riisi', null, true, false);
        raise exception 'anon may still call submit_product';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 1) a server-side call can submit a photo read, and it is stored as unverified
select public.submit_product('6412345678907', 'Leipä', 'ruisjauho, vesi, [EPÄSELVÄ]', 'FINLAND', false, true);
do $$ begin
  if (select verification_status from public.products where gtin = '6412345678907') <> 'community_ocr_unverified'
  then raise exception 'expected unverified'; end if;
end $$;

-- 2) a confirmed submission upgrades it
select public.submit_product('6412345678907', null, 'ruisjauho, vesi, suola', null, true, false);
do $$ begin
  if (select verification_status || ':' || ingredients_text || ':' || name || ':' || origin_zone
      from public.products where gtin = '6412345678907') <> 'community_verified:ruisjauho, vesi, suola:Leipä:FINLAND'
  then raise exception 'expected verified with kept name and origin'; end if;
end $$;

-- 3) an unconfirmed photo read can NOT overwrite confirmed text
select public.submit_product('6412345678907', null, 'roskaa', null, false, true);
do $$ begin
  if (select ingredients_text from public.products where gtin = '6412345678907') <> 'ruisjauho, vesi, suola'
  then raise exception 'verified text was overwritten'; end if;
end $$;

-- 4) invalid input is rejected
do $$ begin
  begin perform public.submit_product('123', null, 'riisi', null, true, false);
        raise exception 'invalid gtin accepted';
  exception when sqlstate '22023' then null; end;
  begin perform public.submit_product('6412345678907', null, 'riisi', 'MARS', true, false);
        raise exception 'invalid zone accepted';
  exception when sqlstate '22023' then null; end;
end $$;

-- 5) direct writes and reading submissions are denied
set local role anon;
do $$ begin
  begin insert into public.products (gtin, ingredients_text) values ('96385074', 'x');
        raise exception 'direct insert allowed';
  exception when insufficient_privilege then null; end;
  begin update public.products set ingredients_text = 'x';
        raise exception 'direct update allowed';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.product_submissions;
        raise exception 'submissions readable';
  exception when insufficient_privilege then null; end;
end $$;

-- 6) anon can read products
do $$ begin
  if (select count(*) from public.products) <> 1 then raise exception 'read failed'; end if;
end $$;

reset role;
do $$ begin
  if (select count(*) from public.product_submissions) <> 3 then raise exception 'expected 3 submissions'; end if;
end $$;
rollback;
select 'ALL SQL TESTS PASSED';
