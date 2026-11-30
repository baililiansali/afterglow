alter table public.business_settings
  add column if not exists terms_of_service text not null default '',
  add column if not exists privacy_policy text not null default '';

do $migration$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'business_settings'
      and column_name = 'show_disclaimer_after_login'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'business_settings'
      and column_name = 'show_disclaimer_on_site_load'
  ) then
    alter table public.business_settings
      rename column show_disclaimer_after_login to show_disclaimer_on_site_load;
  end if;
end;
$migration$;
