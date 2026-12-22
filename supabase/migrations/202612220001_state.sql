-- Only the first line contains metadata. Leave legacy free text untouched.
create or replace function public.codex_is_state(content text)
returns boolean language plpgsql immutable strict set search_path = pg_catalog as $$
begin
  if left(content,9) <> '@cx:wiki:' or strpos(content,chr(10)) = 0 then return false; end if;
  return (substr(split_part(content,chr(10),1),10)::json #>> '{wiki,preset}') = 'state';
exception when data_exception then return false;
end;
$$;

-- A conflicting legacy pair stops migration without deleting either article.
create unique index codex_one_state_per_country on public.codex_entries(country)
where deleted_at is null and public.codex_is_state(body);
