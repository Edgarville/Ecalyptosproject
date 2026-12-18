-- Écalyptos. Seul un opérateur SQL attribue les accès.
create table public.codex_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 80),
  countries text[] not null default '{}',
  is_admin boolean not null default false,
  enabled boolean not null default true
);
create table public.codex_media (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  bytes integer not null check (bytes between 1 and 250000),
  created_at timestamptz not null default now()
);
create table public.codex_entries (
  id uuid primary key default gen_random_uuid(),
  country text not null check(length(country) between 1 and 120),
  territory text not null default '' check(length(territory)<=150),
  section text not null check(section in ('country','politics','culture','history','diplomacy','characters')),
  owner_id uuid not null references auth.users(id),
  title text not null check(length(trim(title)) between 1 and 150),
  subtitle text not null default '' check(length(subtitle)<=160),
  body text not null default '' check(length(body)<=60000),
  media_id uuid references public.codex_media(id),
  published boolean not null default false,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index codex_browse on public.codex_entries(country,section,title,id) where deleted_at is null;
create index codex_media_lookup on public.codex_entries(media_id);
create table public.codex_revisions(
  entry_id uuid not null references public.codex_entries(id),
  version int not null, editor uuid not null, snapshot jsonb not null,
  recorded_at timestamptz not null default now(), primary key(entry_id,version)
);
alter table public.codex_members enable row level security;
alter table public.codex_entries enable row level security;
alter table public.codex_media enable row level security;
alter table public.codex_revisions enable row level security;
revoke all on public.codex_members,public.codex_entries,public.codex_media,public.codex_revisions from public,anon,authenticated;
grant select on public.codex_members,public.codex_entries,public.codex_media to authenticated;
create policy self on public.codex_members for select to authenticated using (enabled and user_id=(select auth.uid()));
create policy visible on public.codex_entries for select to authenticated using (
  exists(select 1 from public.codex_members m where m.user_id=(select auth.uid())
    and (m.is_admin or owner_id=m.user_id or (published and deleted_at is null)))
);
create policy visible_media on public.codex_media for select to authenticated using (
  exists(select 1 from public.codex_members m where m.user_id=(select auth.uid())
    and (m.is_admin or m.user_id=owner_id or exists(
      select 1 from public.codex_entries e where e.media_id=codex_media.id)))
);
create function public.codex_reserve(size_bytes int) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not exists(select 1 from public.codex_members where enabled and user_id=auth.uid()) then
    raise exception 'Accès refusé' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(804316);
  if (select count(*) from public.codex_media)>=3600
     or (select count(*) from public.codex_media where owner_id=auth.uid() and created_at>now()-interval '1 hour')>=100 then
    raise exception 'Quota média atteint';
  end if;
  insert into public.codex_media(owner_id,bytes) values(auth.uid(),size_bytes) returning id into result;
  return result;
end $$;

-- Mode normal, mise à la corbeille et restauration partagent le même verrou de version.
create function public.codex_save(payload jsonb, entry uuid default null, expected int default null, action text default 'save')
returns uuid language plpgsql security definer set search_path='' as $$
declare m public.codex_members; r public.codex_entries; pic uuid; uid uuid:=auth.uid();
begin
  select * into m from public.codex_members where user_id=uid and enabled;
  if not found then raise exception 'Accès refusé' using errcode='42501'; end if;
  if entry is null then
    r.country:=payload->>'country'; r.section:=payload->>'section'; r.owner_id:=uid;
    if action is distinct from 'save' or not (m.is_admin or r.section='characters' or r.country=any(m.countries)) then
      raise exception 'Territoire non autorisé' using errcode='42501';
    end if;
  else
    select * into r from public.codex_entries where id=entry for update;
    if not found or not (m.is_admin or (r.owner_id=uid and (r.section='characters' or r.country=any(m.countries)))) then
      raise exception 'Accès refusé' using errcode='42501';
    end if;
    if expected is distinct from r.version then raise exception 'Version obsolète' using errcode='40001'; end if;
    insert into public.codex_revisions values(entry,r.version,uid,to_jsonb(r),now());
  end if;
  if action='save' and r.deleted_at is null then
    pic:=(payload->>'media_id')::uuid;
    if pic is not null and pic is distinct from r.media_id and not exists(
      select 1 from public.codex_media where id=pic and owner_id=uid
    ) then raise exception 'Image non autorisée' using errcode='42501'; end if;
    r.title:=trim(payload->>'title'); r.subtitle:=coalesce(payload->>'subtitle','');
    r.territory:=coalesce(payload->>'territory',''); r.body:=coalesce(payload->>'body','');
    r.media_id:=pic; r.published:=coalesce((payload->>'published')::boolean,false);
  elsif action='trash' and r.deleted_at is null then r.deleted_at:=now();
  elsif action='restore' and r.deleted_at is not null then r.deleted_at:=null;
  else raise exception 'Action invalide'; end if;
  if entry is null then
    insert into public.codex_entries(country,section,owner_id,title,subtitle,territory,body,media_id,published)
      values(r.country,r.section,uid,r.title,r.subtitle,r.territory,r.body,r.media_id,r.published) returning id into entry;
  else
    update public.codex_entries set title=r.title,subtitle=r.subtitle,territory=r.territory,body=r.body,
      media_id=r.media_id,published=r.published,deleted_at=r.deleted_at,version=r.version+1,updated_at=now() where id=entry;
  end if;
  return entry;
end $$;
revoke all on function public.codex_save(jsonb,uuid,int,text), public.codex_reserve(int) from public, anon;
grant execute on function public.codex_save(jsonb,uuid,int,text), public.codex_reserve(int) to authenticated;

-- Un nom immutable par réservation. Limite réelle appliquée par le bucket.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('codex-images','codex-images',false,250000,array['image/webp']);
create policy codex_upload on storage.objects for insert to authenticated with check (
  bucket_id='codex-images' and exists(
    select 1 from public.codex_media m where m.owner_id=(select auth.uid())
      and storage.objects.name=m.id::text||'.webp'
  )
);
create policy codex_read on storage.objects for select to authenticated using (
  bucket_id='codex-images' and exists(
    select 1 from public.codex_media m where storage.objects.name=m.id::text||'.webp'
  )
);
