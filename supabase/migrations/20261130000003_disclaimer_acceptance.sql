alter table public.business_settings
  add column refund_disclaimer_version integer not null default 1
  check (refund_disclaimer_version > 0);

create or replace function public.bump_refund_disclaimer_version()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.refund_disclaimers is distinct from old.refund_disclaimers then
    new.refund_disclaimer_version := old.refund_disclaimer_version + 1;
  else
    new.refund_disclaimer_version := old.refund_disclaimer_version;
  end if;

  return new;
end;
$$;

revoke all on function public.bump_refund_disclaimer_version() from public, anon, authenticated;

create trigger bump_refund_disclaimer_version
  before update of refund_disclaimers on public.business_settings
  for each row
  execute function public.bump_refund_disclaimer_version();

create table public.user_disclaimer_acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  disclaimer_version integer not null check (disclaimer_version > 0),
  accepted_at timestamptz not null default now(),
  primary key (user_id, disclaimer_version)
);

revoke all on public.user_disclaimer_acceptances from public, anon, authenticated;
grant select, insert on public.user_disclaimer_acceptances to authenticated;

alter table public.user_disclaimer_acceptances enable row level security;

create policy "users read own disclaimer acceptances"
  on public.user_disclaimer_acceptances
  for select
  to authenticated
  using (user_id = auth.uid());

create policy "users accept current disclaimer"
  on public.user_disclaimer_acceptances
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and disclaimer_version = (
      select refund_disclaimer_version
      from public.business_settings
      where id = 1
    )
  );

do $migration$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'user_disclaimer_acceptances'
    ) then
    execute 'alter publication supabase_realtime add table public.user_disclaimer_acceptances';
  end if;
end;
$migration$;
