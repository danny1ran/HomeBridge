begin;
set local lock_timeout='5s';
alter table public.properties
 add column kijiji_url text check (length(kijiji_url)<=1500 and kijiji_url ~ '^https://www[.]kijiji[.]ca/v-[^/?#]+/([^/?#]+/)*[0-9]+$'),
 add column marketplace_url text check (marketplace_url ~ '^https://www[.]facebook[.]com/marketplace/item/[0-9]+/$');
create table public.ad_prices(
 property_id uuid not null references public.properties(id) on delete cascade,
 url text not null,
 rent integer not null check(rent between 1 and 50000),
 observed_at timestamptz not null check(isfinite(observed_at)),
 primary key(property_id,url,observed_at)
);
alter table public.ad_prices enable row level security;
revoke all on public.ad_prices from public,anon,authenticated;
grant select on public.ad_prices to anon,authenticated;
grant insert,select on public.ad_prices to service_role;
create policy current_ad_prices on public.ad_prices for select to anon,authenticated using (
 exists(select from public.properties p where p.id=property_id and p.status='active'
 and ad_prices.url in(p.kijiji_url,p.marketplace_url))
);
create function public.check_linked_ad() returns trigger language plpgsql set search_path='' as $$
begin
 perform 1 from public.properties p where p.id=new.property_id and p.status='active'
 and new.url in(p.kijiji_url,p.marketplace_url) for share;
 if not found or new.observed_at>now()+interval '5 minutes' then return null; end if;
 return new;
end; $$;
revoke execute on function public.check_linked_ad() from public,anon,authenticated;
create trigger check_linked_ad before insert on public.ad_prices for each row execute function public.check_linked_ad();
notify pgrst,'reload schema';
commit;
