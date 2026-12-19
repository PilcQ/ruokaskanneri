-- Run after the migrations as a superuser: psql -v ON_ERROR_STOP=1 -f groups_test.sql
begin;

create temp table t (k text primary key, v text);
grant all on t to authenticated;

-- A creates a group and an invite; A's earlier pending correction joins the group.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select public.submit_correction('6412345678907', 'Leipä', 'ruisjauho, vesi', null, null, true, false);
select public.create_group('Äiti');
insert into t select 'code', code from public.create_group_invite();
do $$ begin
  if (select count(*) from public.group_members) <> 1 then raise exception 'owner not member'; end if;
  if (select role from public.group_members) <> 'owner' then raise exception 'not owner'; end if;
  if (select group_id from public.submissions) is null then raise exception 'earlier correction not shared'; end if;
  begin perform public.create_group('x');
        raise exception 'second group allowed';
  exception when unique_violation then null; end;
end $$;

-- B cannot see A's data before joining, then joins with the code.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
do $$ begin
  if (select count(*) from public.submissions) <> 0 then raise exception 'outsider sees group rows'; end if;
  if (select count(*) from public.group_members) <> 0 then raise exception 'outsider sees members'; end if;
  begin perform public.join_group('0000000000');
        raise exception 'bad code accepted';
  exception when sqlstate 'P0002' then null; end;
  begin perform 1 from public.group_invites;
        raise exception 'invites readable';
  exception when insufficient_privilege then null; end;
end $$;
-- Code accepted with a dash and lower case.
select public.join_group(lower(substr(v, 1, 5) || '-' || substr(v, 6)), 'Isä') from t where k = 'code';
select public.submit_correction('96385074', null, 'kaura', 'FINLAND', 'FI', true, false);
do $$ begin
  if (select count(*) from public.group_members) <> 2 then raise exception 'B does not see members'; end if;
  if (select count(*) from public.submissions) <> 2 then raise exception 'B does not see group corrections'; end if;
end $$;

-- C (outsider) still sees nothing.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
do $$ begin
  if (select count(*) from public.submissions) <> 0 then raise exception 'C sees group rows'; end if;
end $$;

-- B (member) cannot remove A; A (owner) cannot be removed by self via remove_group_member.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
do $$ begin
  begin perform public.remove_group_member('00000000-0000-0000-0000-00000000000a');
        raise exception 'member removed owner';
  exception when insufficient_privilege then null; end;
end $$;

-- Approval detaches user and group (trigger); the group no longer sees approved rows.
reset role;
select set_config('request.jwt.claims', '', true);
select public.review_submission((select id from public.submissions where gtin = '96385074'), true);
do $$ begin
  if exists (select 1 from public.submissions where gtin = '96385074' and (user_id is not null or group_id is not null))
  then raise exception 'approved row not detached'; end if;
end $$;

-- Owner A leaves: B becomes owner, A's pending correction leaves the group.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select public.leave_group();
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
do $$ begin
  if (select role from public.group_members) <> 'owner' then raise exception 'ownership not passed on'; end if;
  if (select count(*) from public.submissions) <> 0 then raise exception 'left member rows still shared'; end if;
end $$;

-- Last member leaves: group is deleted.
select public.leave_group();
reset role;
do $$ begin
  if exists (select 1 from public.groups) then raise exception 'empty group kept'; end if;
end $$;

-- anon has no access at all.
set local role anon;
do $$ begin
  begin perform public.create_group('x');
        raise exception 'anon created group';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.group_members;
        raise exception 'anon reads members';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
rollback;
select 'GROUPS SQL TESTS PASSED';
