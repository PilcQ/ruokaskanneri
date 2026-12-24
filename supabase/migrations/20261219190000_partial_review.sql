-- Ruokavahti: an admin may approve only part of a submission (e.g. the ingredients but not the origin).
-- The parts not chosen are cleared from the submission first, then it is approved as usual.

create or replace function public.review_submission_parts(p_id bigint, p_parts text[])
returns public.submissions
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.submissions;
  v_parts text[] := coalesce(p_parts, '{}');
begin
  if not private.can_review() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if not v_parts <@ array['ingredients', 'origin', 'photo'] or cardinality(v_parts) = 0 then
    raise exception 'invalid parts' using errcode = '22023';
  end if;
  select * into s from public.submissions where id = p_id for update;
  if s.id is null then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;
  if s.status <> 'pending' then
    raise exception 'already reviewed' using errcode = '22023';
  end if;
  if not (('ingredients' = any(v_parts) and s.ingredients_text is not null)
          or ('origin' = any(v_parts) and s.origin_zone is not null)
          or ('photo' = any(v_parts) and s.photo_path is not null)) then
    raise exception 'nothing to approve' using errcode = '22023';
  end if;
  update public.submissions
    set ingredients_text = case when 'ingredients' = any(v_parts) then ingredients_text end,
        user_confirmed = case when 'ingredients' = any(v_parts) then user_confirmed else true end,
        ocr_uncertain = case when 'ingredients' = any(v_parts) then ocr_uncertain else false end,
        origin_zone = case when 'origin' = any(v_parts) then origin_zone end,
        origin_country = case when 'origin' = any(v_parts) then origin_country end,
        photo_path = case when 'photo' = any(v_parts) then photo_path end
    where id = p_id;
  return public.review_submission(p_id, true);
end;
$$;
revoke execute on function public.review_submission_parts(bigint, text[]) from public, anon;
grant execute on function public.review_submission_parts(bigint, text[]) to authenticated;
