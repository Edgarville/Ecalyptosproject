create table public.codex_institutions(
  country text not null check(length(country) between 1 and 120),
  version int not null check(version>0),
  effective date not null,
  config jsonb not null check(jsonb_typeof(config)='object' and octet_length(config::text)<500000),
  primary key(country,version)
);
alter table public.codex_institutions enable row level security;
revoke all on public.codex_institutions from public,anon,authenticated;
grant select on public.codex_institutions to anon,authenticated;
create policy institutions_read on public.codex_institutions for select to anon,authenticated using(true);
create function public.codex_govern(nation text,expected int,day date,model jsonb)
returns int language plpgsql security definer set search_path='' as $$
declare last_version int; last_day date; slot jsonb; house jsonb;
begin
  if not exists(select 1 from public.codex_members m where m.user_id=auth.uid() and m.enabled and
    (m.is_admin or (m.world_editor and nation<>'edgarville') or (not m.world_editor and nation=any(m.countries)))) then
    raise exception 'Accès refusé' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(61923,hashtext(nation));
  select version,effective into last_version,last_day from public.codex_institutions where country=nation order by version desc limit 1;
  if expected is distinct from coalesce(last_version,0) then raise exception 'Version obsolète' using errcode='40001'; end if;
  if day<last_day or jsonb_typeof(model->'posts') is distinct from 'array' or jsonb_typeof(model->'houses') is distinct from 'array' then raise exception 'Configuration invalide'; end if;
  for slot in select value from jsonb_array_elements(model->'posts') union all select value->'chair' from jsonb_array_elements(model->'houses') loop
    if coalesce(trim(slot->>'name'),'')='' then raise exception 'Intitulé manquant'; end if;
    if nullif(slot->>'person','') is not null and not exists(select 1 from public.codex_entries where country=nation and id=(slot->>'person')::uuid and section='characters' and published and deleted_at is null) then raise exception 'Personnage indisponible'; end if;
  end loop;
  for house in select value from jsonb_array_elements(model->'houses') loop
    if coalesce((house->>'size')::int,0) not between 1 and 5000 or jsonb_typeof(house->'groups') is distinct from 'array'
      or exists(select 1 from jsonb_array_elements(house->'groups') g where coalesce((g->>'seats')::int,-1)<0)
      or (select sum((g->>'seats')::int) from jsonb_array_elements(house->'groups') g)>(house->>'size')::int then raise exception 'Sièges invalides'; end if;
  end loop;
  insert into public.codex_institutions values(nation,expected+1,day,model);
  return expected+1;
end $$;
revoke all on function public.codex_govern(text,int,date,jsonb) from public,anon;
grant execute on function public.codex_govern(text,int,date,jsonb) to authenticated;
