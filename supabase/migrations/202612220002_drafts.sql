create table public.codex_drafts (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 slot text not null check(length(slot) between 1 and 350),
 content jsonb not null check(octet_length(content::text)<=300000),
 primary key(owner_id,slot)
);
alter table public.codex_drafts enable row level security;
revoke all on public.codex_drafts from public,anon,authenticated;
grant select,insert,update,delete on public.codex_drafts to authenticated;
create policy personal_drafts on public.codex_drafts for all to authenticated
using (owner_id=auth.uid() and exists(select 1 from public.codex_members where user_id=auth.uid() and enabled))
with check (owner_id=auth.uid() and exists(select 1 from public.codex_members where user_id=auth.uid() and enabled));
