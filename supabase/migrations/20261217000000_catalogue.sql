-- Full Quick OTP catalogue: every 5sim country × app in stock, and TextVerified's US apps.
-- Prices are computed in the database so tens of thousands of rows can be synced and
-- re-priced in one statement. All money maths matches src/lib/pricing.ts exactly.

alter table public.price_list add column if not exists label text;          -- display name, when the provider gives one
alter table public.price_list add column if not exists synced_at timestamptz; -- last time a provider sync saw this row

create index if not exists price_list_service_idx on public.price_list (service) where active;
create index if not exists price_list_country_idx on public.price_list (country) where active;
create index if not exists price_list_provider_synced_idx on public.price_list (provider, synced_at);

-- Cost (USD, numeric) → price in kobo with `markup` percent profit, rounded up to a whole naira.
-- Same steps as pricing.ts: USD → 1/10000 units → kobo (rounded) → × (100 + markup) → ceil to 100 kobo.
create or replace function public.otp_price_kobo(p_cost numeric, p_fx numeric, p_markup integer)
returns bigint
language sql
immutable
as $$
  select (ceil(round(round(p_cost * 10000) * p_fx / 100) * (100 + p_markup) / 10000.0) * 100)::bigint
$$;

-- Re-price every Quick OTP row that follows the margin. Returns how many prices changed.
create or replace function public.reprice_otp(p_fx numeric, p_markup integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.price_list
     set price_kobo = public.otp_price_kobo(cost_usd, p_fx, p_markup),
         updated_at = now()
   where auto_price
     and cost_usd > 0
     and public.otp_price_kobo(cost_usd, p_fx, p_markup) > 0
     and price_kobo <> public.otp_price_kobo(cost_usd, p_fx, p_markup);
  get diagnostics n = row_count;
  return n;
end
$$;

-- Bulk sync from a provider. p_rows: [{service, provider_service, country, provider_country, cost, stock, label}]
-- Existing rows get fresh cost/stock (admin choices like `active` and custom prices are kept).
-- New rows are added on sale, following the margin, only when in stock and when no other
-- provider already sells that app in that country.
create or replace function public.catalogue_upsert(p_provider text, p_rows jsonb, p_fx numeric, p_markup integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  n_upd integer;
  n_ins integer;
begin
  create temporary table _sync on commit drop as
    select * from jsonb_to_recordset(p_rows)
      as x(service text, provider_service text, country text, provider_country text, cost numeric, stock integer, label text);

  update public.price_list p
     set cost_usd = case when r.cost > 0 then r.cost else p.cost_usd end,
         stock = greatest(coalesce(r.stock, 0), 0),
         provider_service = r.provider_service,
         provider_country = r.provider_country,
         label = coalesce(r.label, p.label),
         price_kobo = case when p.auto_price and public.otp_price_kobo(r.cost, p_fx, p_markup) > 0 then public.otp_price_kobo(r.cost, p_fx, p_markup) else p.price_kobo end,
         synced_at = now(),
         updated_at = now()
    from _sync r
   where p.provider = p_provider and p.service = r.service and p.country = r.country;
  get diagnostics n_upd = row_count;

  insert into public.price_list (provider, service, provider_service, country, provider_country, cost_usd, price_kobo, stock, active, auto_price, label, synced_at)
  select p_provider, r.service, r.provider_service, r.country, r.provider_country, r.cost,
         public.otp_price_kobo(r.cost, p_fx, p_markup), r.stock, true, true, r.label, now()
    from _sync r
   where r.stock > 0 and r.cost > 0 and public.otp_price_kobo(r.cost, p_fx, p_markup) > 0
     and not exists (select 1 from public.price_list p where p.service = r.service and p.country = r.country)
  on conflict do nothing;
  get diagnostics n_ins = row_count;

  return jsonb_build_object('updated', n_upd, 'inserted', n_ins);
end
$$;

-- After a full sync: anything the provider no longer lists is out of stock.
create or replace function public.catalogue_mark_missing(p_provider text, p_before timestamptz)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.price_list
     set stock = 0, updated_at = now()
   where provider = p_provider and stock > 0 and (synced_at is null or synced_at < p_before);
  get diagnostics n = row_count;
  return n;
end
$$;

-- One entry per app on sale: lowest in-stock price, countries in stock, total stock.
-- Returned as one jsonb value so it isn't cut off by the API's row limit.
create or replace function public.otp_apps()
returns jsonb
language sql
stable
as $$
  select coalesce(jsonb_agg(a order by a.stock desc), '[]'::jsonb)
    from (
      select service as slug,
             max(label) as label,
             min(price_kobo) filter (where stock > 0) as from_kobo,
             count(*) filter (where stock > 0) as countries,
             sum(stock) filter (where stock > 0) as stock
        from public.price_list
       where active
       group by service
      having count(*) filter (where stock > 0) > 0
    ) a
$$;

revoke all on function public.reprice_otp(numeric, integer) from public, anon, authenticated;
revoke all on function public.catalogue_upsert(text, jsonb, numeric, integer) from public, anon, authenticated;
revoke all on function public.catalogue_mark_missing(text, timestamptz) from public, anon, authenticated;
grant execute on function public.reprice_otp(numeric, integer) to service_role;
grant execute on function public.catalogue_upsert(text, jsonb, numeric, integer) to service_role;
grant execute on function public.catalogue_mark_missing(text, timestamptz) to service_role;
grant execute on function public.otp_price_kobo(numeric, numeric, integer) to anon, authenticated, service_role;
grant execute on function public.otp_apps() to anon, authenticated, service_role;
