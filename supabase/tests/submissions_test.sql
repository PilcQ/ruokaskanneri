-- Run after the migrations as a superuser: psql -v ON_ERROR_STOP=1 -f submissions_test.sql
-- Simulates PostgREST requests by setting the role and request.jwt.claims.
begin;

insert into private.app_admins (user_id) values ('00000000-0000-0000-0000-00000000a0a0');

-- ---------------------------------------------------------------- user A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- 1) a signed-in user can submit a correction; it is pending and products is untouched
select public.submit_correction('6412345678907', 'Leipä', 'ruisjauho, vesi, suola', 'FINLAND', 'fi', true, false);
select public.submit_correction('6412345678907', null, null, 'EUROPE', 'DE', true, false);
do $$ begin
  if (select count(*) from public.submissions) <> 2 then raise exception 'own submissions not readable'; end if;
  if (select string_agg(status || ':' || coalesce(origin_country, '-'), ',' order by id) from public.submissions)
     <> 'pending:FI,pending:DE' then raise exception 'unexpected status or country'; end if;
  if exists (select 1 from public.products where gtin = '6412345678907') then
    raise exception 'correction leaked into products';
  end if;
end $$;

-- 2) invalid input is rejected
do $$ begin
  begin perform public.submit_correction('123', null, 'riisi', null, null, true, false);
        raise exception 'invalid gtin accepted';
  exception when sqlstate '22023' then null; end;
  begin perform public.submit_correction('6412345678907', null, null, null, null, true, false);
        raise exception 'empty correction accepted';
  exception when sqlstate '22023' then null; end;
  begin perform public.submit_correction('6412345678907', null, null, 'EUROPE', 'DEU', true, false);
        raise exception 'invalid country accepted';
  exception when sqlstate '22023' then null; end;
end $$;

-- 3) a normal user cannot review or see the admin queue, nor insert directly
do $$ begin
  begin perform public.admin_pending_submissions();
        raise exception 'user saw admin queue';
  exception when insufficient_privilege then null; end;
  begin perform public.review_submission(1, true);
        raise exception 'user could review';
  exception when insufficient_privilege then null; end;
  begin insert into public.submissions (gtin, ingredients_text) values ('96385074', 'xxx');
        raise exception 'direct insert allowed';
  exception when insufficient_privilege then null; end;
end $$;

-- ---------------------------------------------------------------- user B
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select public.submit_correction('96385074', null, 'kaurahiutale', null, null, false, true);
do $$ begin
  if (select count(*) from public.submissions) <> 1 then raise exception 'user B sees other users'' rows'; end if;
end $$;
-- B can withdraw its own pending correction
delete from public.submissions where gtin = '96385074';
do $$ begin
  if (select count(*) from public.submissions) <> 0 then raise exception 'withdraw failed'; end if;
end $$;

-- ---------------------------------------------------------------- anon
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  begin perform public.submit_correction('6412345678907', null, 'riisi', null, null, true, false);
        raise exception 'anon could submit';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.submissions;
        raise exception 'anon could read submissions';
  exception when insufficient_privilege then null; end;
end $$;

-- ---------------------------------------------------------------- admin
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000a0a0","role":"authenticated"}', true);

-- 4) the admin queue lists pending rows without user ids
do $$ begin
  if (select count(*) from public.admin_pending_submissions()) <> 2 then raise exception 'queue size'; end if;
end $$;

-- 5) approving copies to products and detaches the submitter
select public.review_submission((select min(id) from public.admin_pending_submissions()), true);
-- origin-only approval keeps the existing text
select public.review_submission((select min(id) from public.admin_pending_submissions()), true);
do $$ begin
  if (select count(*) from public.admin_pending_submissions()) <> 0 then raise exception 'queue not emptied'; end if;
end $$;

reset role;
do $$ begin
  if (select ingredients_text || ':' || origin_zone || ':' || origin_country || ':' || verification_status || ':' || (approved_at is not null)
      from public.products where gtin = '6412345678907')
     <> 'ruisjauho, vesi, suola:EUROPE:DE:community_verified:true'
  then raise exception 'approved data wrong in products'; end if;
  if exists (select 1 from public.submissions where gtin = '6412345678907' and user_id is not null) then
    raise exception 'user id kept after approval';
  end if;
  begin perform public.review_submission((select min(id) from public.submissions where gtin = '6412345678907'), false, 'again');
        raise exception 'reviewed twice';
  exception when sqlstate '22023' then null; end;
end $$;

-- 6) rejecting keeps it out of products; the submitter sees the result
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select public.submit_correction('40084107', null, 'sokeri, kaakao', null, null, true, false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000a0a0","role":"authenticated"}', true);
select public.review_submission((select min(id) from public.admin_pending_submissions()), false, 'Ei vastaa pakkausta');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
do $$ begin
  if (select status || ':' || reject_reason from public.submissions where gtin = '40084107')
     <> 'rejected:Ei vastaa pakkausta' then raise exception 'reject not visible to submitter'; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.products where gtin = '40084107') then raise exception 'rejected row in products'; end if;
end $$;

-- 7) a trusted session without a JWT (SQL editor) can review
select set_config('request.jwt.claims', '', true);
do $$ begin
  if not private.can_review() then raise exception 'SQL editor session cannot review'; end if;
end $$;

-- 8) daily limit
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000cc","role":"authenticated"}', true);
do $$ begin
  for i in 1..30 loop
    perform public.submit_correction('96385074', null, 'kaura ' || i, null, null, true, false);
  end loop;
  begin perform public.submit_correction('96385074', null, 'liikaa', null, null, true, false);
        raise exception 'daily limit not enforced';
  exception when sqlstate '54000' then null; end;
end $$;

reset role;
rollback;
select 'SUBMISSIONS SQL TESTS PASSED';
