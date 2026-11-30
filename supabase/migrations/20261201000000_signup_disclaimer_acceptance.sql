create function public.record_signup_disclaimer_acceptance()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.raw_user_meta_data ->> 'disclaimer_accepted' = 'true' then
    insert into public.user_disclaimer_acceptances (user_id, disclaimer_version)
    select new.id, settings.refund_disclaimer_version
    from public.business_settings as settings
    where settings.id = 1
      and settings.refund_disclaimer_version::text =
        new.raw_user_meta_data ->> 'disclaimer_version'
    on conflict (user_id, disclaimer_version) do nothing;
  end if;

  return new;
end;
$$;

revoke all on function public.record_signup_disclaimer_acceptance()
  from public, anon, authenticated;

create trigger record_signup_disclaimer_acceptance
  after insert on auth.users
  for each row
  execute function public.record_signup_disclaimer_acceptance();
