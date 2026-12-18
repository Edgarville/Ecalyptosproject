grant select(id,country,territory,section,title,subtitle,body,media_id,published,version,updated_at,deleted_at) on public.codex_entries to anon;
create policy codex_public_read on public.codex_entries for select to anon using (published and deleted_at is null);
create policy codex_public_photos on storage.objects for select to anon using (
  bucket_id='codex-images' and exists(
    select 1 from public.codex_entries e where e.published and e.deleted_at is null and storage.objects.name=e.media_id::text||'.webp'
  )
);
