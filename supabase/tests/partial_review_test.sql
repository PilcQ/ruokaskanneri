-- Run after the migrations as a superuser: psql -v ON_ERROR_STOP=1 -f partial_review_test.sql
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
create temp table ids as select public.submit_correction('6412345678907', 'Leipä', 'ruisjauho, vesi, suola', 'EUROPE', 'IT', true, false) as id;
-- A normal user cannot approve parts.
do $$ begin
  begin perform public.review_submission_parts((select id from ids), array['ingredients']);
        raise exception 'user approved';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  begin perform public.review_submission_parts((select id from ids), array['bogus']);
        raise exception 'bad part accepted';
  exception when sqlstate '22023' then null; end;
end $$;
select public.review_submission_parts((select id from ids), array['ingredients']);
do $$ begin
  if (select ingredients_text from public.products where gtin = '6412345678907') <> 'ruisjauho, vesi, suola' then
    raise exception 'ingredients not approved';
  end if;
  if (select origin_zone from public.products where gtin = '6412345678907') is not null then
    raise exception 'origin approved although not chosen';
  end if;
  if (select status from public.submissions where id = (select id from ids)) <> 'approved' then
    raise exception 'not approved';
  end if;
end $$;
rollback;
\echo partial_review_test OK
