-- Run after the migrations as a superuser: psql -v ON_ERROR_STOP=1 -f ocr_quota_test.sql
begin;

-- 1) the limit is enforced per bucket
do $$ begin
  if not public.ocr_quota_take('client:test', 2) then raise exception 'first slot refused'; end if;
  if not public.ocr_quota_take('client:test', 2) then raise exception 'second slot refused'; end if;
  if public.ocr_quota_take('client:test', 2) then raise exception 'third slot allowed over limit 2'; end if;
  if not public.ocr_quota_take('client:other', 2) then raise exception 'other bucket affected'; end if;
end $$;

-- 2) anon cannot take slots or read counters
set local role anon;
do $$ begin
  begin perform public.ocr_quota_take('client:x', 100);
        raise exception 'anon could take a slot';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.ocr_quota;
        raise exception 'anon could read counters';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 3) service_role (the Edge Function's secret key) can take slots
set local role service_role;
do $$ begin
  if not public.ocr_quota_take('total', 10) then raise exception 'service_role refused'; end if;
end $$;
reset role;

-- 4) invalid input is rejected
do $$ begin
  begin perform public.ocr_quota_take('', 1);
        raise exception 'empty bucket accepted';
  exception when sqlstate '22023' then null; end;
end $$;

rollback;
select 'OCR QUOTA TESTS PASSED';
