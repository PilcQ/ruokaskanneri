-- Daily request counters for the ocr-transcribe Edge Function.
-- Each photo sent to the cloud text reader costs money, so the function asks for a slot
-- before it calls the model. Only the Edge Function (secret key = service_role) can do this.
-- Buckets: 'total' (whole service) and 'client:<sha256 of ip>' (no raw IPs are stored).

create table if not exists public.ocr_quota (
  bucket text not null check (length(bucket) <= 100),
  day date not null default ((now() at time zone 'utc')::date),
  count integer not null default 0,
  primary key (bucket, day)
);

alter table public.ocr_quota enable row level security;
revoke all on table public.ocr_quota from public, anon, authenticated;

-- Takes one slot from the bucket for today (UTC). Returns false when the limit is used up.
create or replace function public.ocr_quota_take(p_bucket text, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_bucket is null or length(p_bucket) = 0 or length(p_bucket) > 100 or p_limit is null or p_limit < 0 then
    raise exception 'invalid quota request' using errcode = '22023';
  end if;

  insert into public.ocr_quota as q (bucket, day, count)
  values (p_bucket, (now() at time zone 'utc')::date, 1)
  on conflict (bucket, day) do update set count = q.count + 1
  returning q.count into v_count;

  -- Old days are not needed; keep the table small.
  delete from public.ocr_quota where day < (now() at time zone 'utc')::date - 7;

  return v_count <= p_limit;
end;
$$;

revoke execute on function public.ocr_quota_take(text, integer) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ocr_quota_take(text, integer) to service_role;
  end if;
end $$;
