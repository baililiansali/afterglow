alter table public.business_settings
  add column show_disclaimer_after_login boolean not null default true;
