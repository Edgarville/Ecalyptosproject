alter table public.codex_members add column world_editor boolean not null default false;
create or replace function public.codex_save(payload jsonb, entry uuid default null, expected int default null, action text default 'save')
returns uuid language plpgsql security definer set search_path='' as $$
declare m public.codex_members; r public.codex_entries; pic uuid; uid uuid:=auth.uid();
begin
  select * into m from public.codex_members where user_id=uid and enabled;
  if not found then raise exception 'Accès refusé' using errcode='42501'; end if;
  if entry is null then
    r.country:=payload->>'country'; r.section:=payload->>'section'; r.owner_id:=uid;
    if action is distinct from 'save' or not coalesce(m.is_admin or
      (m.world_editor and r.country <> 'edgarville') or
      (not m.world_editor and (r.section='characters' or r.country=any(m.countries))),false) then
      raise exception 'Territoire non autorisé' using errcode='42501';
    end if;
  else
    select * into r from public.codex_entries where id=entry for update;
    if not found or not coalesce(m.is_admin or
      (m.world_editor and r.country <> 'edgarville' and (r.owner_id=uid or
        (r.published and r.deleted_at is null and action='save' and (payload->>'published')::boolean))) or
      (not m.world_editor and r.owner_id=uid and (r.section='characters' or r.country=any(m.countries))),false) then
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
