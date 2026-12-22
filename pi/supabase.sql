-- Run once in the SQL editor of the user-owned project.
create table if not exists public.pi_records (
  owner uuid not null default auth.uid(),
  profile text not null,
  record_id text not null,
  revision bigint generated always as identity,
  payload jsonb not null,
  primary key (owner,profile,record_id),
  check (length(profile) between 1 and 80 and length(record_id) between 1 and 180),
  check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 262144)
);
alter table public.pi_records add column if not exists updated_at timestamptz not null default now();
create index if not exists pi_records_cursor on public.pi_records(owner,profile,revision);
alter table public.pi_records enable row level security;
revoke all on public.pi_records from anon, authenticated;
grant select (owner,profile,record_id,revision,payload,updated_at) on public.pi_records to authenticated;
drop policy if exists pi_read_own on public.pi_records;
create policy pi_read_own on public.pi_records for select to authenticated using (owner = (select auth.uid()));

create or replace function public.pi_push(p_profile text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  entry jsonb;
  id text;
  known bigint;
  existing public.pi_records%rowtype;
  written public.pi_records%rowtype;
  result jsonb := '[]'::jsonb;
begin
  if uid is null or p_profile is null or length(p_profile) not between 1 and 80 or
     jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 80 then
    raise exception 'Invalid request';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  for entry in select value from jsonb_array_elements(p_rows) loop
    id := entry->>'record_id';
    known := coalesce((entry->>'revision')::bigint,0);
    select * into existing from public.pi_records
      where owner=uid and profile=p_profile and record_id=id;
    if coalesce(existing.revision,0) <> known then
      result := result || jsonb_build_array(jsonb_build_object('record_id',id,'revision',existing.revision,'payload',existing.payload,'conflict',true));
    elsif existing.payload = entry->'payload' then
      result := result || jsonb_build_array(jsonb_build_object('record_id',id,'revision',existing.revision,'payload',existing.payload));
    else
      delete from public.pi_records where owner=uid and profile=p_profile and record_id=id;
      insert into public.pi_records(owner,profile,record_id,payload)
        values (uid,p_profile,id,entry->'payload') returning * into written;
      result := result || jsonb_build_array(jsonb_build_object('record_id',id,'revision',written.revision,'payload',written.payload));
    end if;
  end loop;
  return result;
end $$;
revoke all on function public.pi_push(text,jsonb) from public, anon;
grant execute on function public.pi_push(text,jsonb) to authenticated;

-- Refresh PostgREST after applying the schema in an existing Supabase project.
notify pgrst, 'reload schema';
