-- Ruokaskanneri: shared product cache filled by Open Food Facts lookups and the community.
-- The app works without sign-in: anonymous clients may READ products directly, but every
-- write goes through public.submit_product(), which validates input and never lets an
-- unverified photo read overwrite text a user has confirmed.

create table public.products (
  gtin text primary key
    check (gtin ~ '^\d{8}$' or gtin ~ '^\d{12,13}$'),
  name text check (char_length(name) <= 300),
  brand text check (char_length(brand) <= 300),
  ingredients_text text check (char_length(ingredients_text) <= 8000),
  ingredients_lang text check (ingredients_lang ~ '^[a-z]{2}$'),
  -- Manual quick pick or classifier result: FINLAND | NORDIC | EUROPE | WORLD
  origin_zone text check (origin_zone in ('FINLAND', 'NORDIC', 'EUROPE', 'WORLD')),
  manufacturing_places_tags text[] not null default '{}',
  origins_tags text[] not null default '{}',
  traces_tags text[] not null default '{}',
  allergens_tags text[] not null default '{}',
  source text not null default 'community'
    check (source in ('community', 'openfoodfacts')),
  verification_status text not null default 'community_ocr_unverified'
    check (verification_status in ('external', 'community_verified', 'community_ocr_unverified')),
  -- True if any part of the text was uncertain when read from a photo ([EPÄSELVÄ] / low confidence).
  ocr_uncertain boolean not null default false,
  ingredients_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.products is 'Product ingredient data. Safety decisions are made in the app rule engine, never here.';
comment on column public.products.verification_status is
  'external = copied from Open Food Facts; community_verified = a user confirmed the text; community_ocr_unverified = read from a photo, not confirmed';

-- Every submission is kept for moderation and to undo vandalism. Not readable by clients.
create table public.product_submissions (
  id bigint generated always as identity primary key,
  gtin text not null references public.products (gtin) on delete cascade,
  ingredients_text text,
  origin_zone text,
  verification_status text not null,
  ocr_uncertain boolean not null,
  created_at timestamptz not null default now()
);

create index product_submissions_gtin_idx on public.product_submissions (gtin);

alter table public.products enable row level security;
alter table public.product_submissions enable row level security;

-- Anyone (also without sign-in) can read products.
create policy products_read_all on public.products
  for select to anon, authenticated
  using (true);

-- No direct writes from clients; submit_product() is the only write path.
grant select on public.products to anon, authenticated;
revoke insert, update, delete, truncate on public.products from anon, authenticated;
revoke all on public.product_submissions from anon, authenticated;

create or replace function public.submit_product(
  p_gtin text,
  p_name text,
  p_ingredients_text text,
  p_origin_zone text,
  p_user_confirmed boolean,
  p_ocr_uncertain boolean
)
returns public.products
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text := case when p_user_confirmed then 'community_verified' else 'community_ocr_unverified' end;
  v_text text := nullif(btrim(p_ingredients_text), '');
  v_row public.products;
begin
  if p_gtin is null or not (p_gtin ~ '^\d{8}$' or p_gtin ~ '^\d{12,13}$') then
    raise exception 'invalid gtin' using errcode = '22023';
  end if;
  if v_text is null or char_length(v_text) < 3 or char_length(v_text) > 8000 then
    raise exception 'invalid ingredients text' using errcode = '22023';
  end if;
  if p_origin_zone is not null and p_origin_zone not in ('FINLAND', 'NORDIC', 'EUROPE', 'WORLD') then
    raise exception 'invalid origin zone' using errcode = '22023';
  end if;

  insert into public.products as p (gtin, name, ingredients_text, ingredients_lang, origin_zone,
                                    source, verification_status, ocr_uncertain, ingredients_updated_at)
  values (p_gtin, left(nullif(btrim(p_name), ''), 300), v_text, 'fi', p_origin_zone,
          'community', v_status, coalesce(p_ocr_uncertain, false), now())
  on conflict (gtin) do update
    set name = coalesce(excluded.name, p.name),
        ingredients_text = excluded.ingredients_text,
        ingredients_lang = 'fi',
        origin_zone = coalesce(excluded.origin_zone, p.origin_zone),
        source = 'community',
        verification_status = excluded.verification_status,
        ocr_uncertain = excluded.ocr_uncertain,
        ingredients_updated_at = now(),
        updated_at = now()
    -- An unconfirmed photo read must never replace text that a user has confirmed.
    where not (p.verification_status = 'community_verified'
               and excluded.verification_status = 'community_ocr_unverified')
  returning * into v_row;

  if v_row.gtin is null then
    select * into v_row from public.products where gtin = p_gtin;
  end if;

  insert into public.product_submissions (gtin, ingredients_text, origin_zone, verification_status, ocr_uncertain)
  values (p_gtin, v_text, p_origin_zone, v_status, coalesce(p_ocr_uncertain, false));

  return v_row;
end;
$$;

revoke execute on function public.submit_product(text, text, text, text, boolean, boolean) from public;
grant execute on function public.submit_product(text, text, text, text, boolean, boolean) to anon, authenticated;
