alter table public.business_settings
  add column refund_threshold_hours integer not null default 24,
  add column refund_within_threshold_percent integer not null default 100,
  add column refund_after_threshold_percent integer not null default 50,
  add column refund_disclaimers text[] not null default array[]::text[],
  add constraint business_settings_refund_threshold_positive
    check (refund_threshold_hours > 0),
  add constraint business_settings_refund_within_percent_range
    check (refund_within_threshold_percent between 0 and 100),
  add constraint business_settings_refund_after_percent_range
    check (refund_after_threshold_percent between 0 and 100);

create table public.refund_records (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null unique references public.reservations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  reservation_reference text not null,
  original_payment_amount numeric(10, 2) not null check (original_payment_amount >= 0),
  payment_method text not null,
  payment_reference text,
  refund_percentage integer not null check (refund_percentage between 0 and 100),
  refund_amount numeric(10, 2) not null check (refund_amount >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'refunded', 'not_required')),
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  constraint refund_records_processed_at_matches_status
    check (
      (status = 'pending' and processed_at is null)
      or (status = 'refunded' and processed_at is not null)
      or (status = 'not_required' and processed_at is null)
    )
);

create index refund_records_requested_at_idx
    on public.refund_records (requested_at desc);

alter table public.refund_records enable row level security;

revoke all on public.refund_records from anon, authenticated;
grant select on public.refund_records to authenticated;
grant update (status) on public.refund_records to authenticated;

create policy "Admins can read refund records"
  on public.refund_records
  for select
  to authenticated
  using (public.has_role(auth.uid(), 'admin'));

create policy "Admins can confirm refunds"
  on public.refund_records
  for update
  to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

create function public.set_refund_processed_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  if old.status = 'pending' and new.status = 'refunded' then
    new.processed_at := clock_timestamp();
  elsif new.status is distinct from old.status
    or new.processed_at is distinct from old.processed_at then
    raise exception 'Refund records can only be confirmed once.';
  end if;

  return new;
end;
$function$;

revoke all on function public.set_refund_processed_at() from public, anon, authenticated;

create trigger set_refund_processed_at_before_update
  before update on public.refund_records
  for each row
  execute function public.set_refund_processed_at();

create function public.record_reservation_refund()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_threshold_hours integer;
  v_within_percent integer;
  v_after_percent integer;
  v_booking_at timestamp;
  v_requested_at timestamp;
  v_refund_percentage integer;
begin
  if new.status <> 'cancelled'::public.reservation_status
    or old.status = 'cancelled'::public.reservation_status
    or new.payment_status <> 'paid'::public.payment_status then
    return new;
  end if;

  v_booking_at := new.booking_date + new.start_time;
  -- Reservation date and time are stored as Philippine local wall-clock values.
  v_requested_at := timezone('Asia/Manila', clock_timestamp());

  if v_booking_at <= v_requested_at then
    return new;
  end if;

  select
    settings.refund_threshold_hours,
    settings.refund_within_threshold_percent,
    settings.refund_after_threshold_percent
  into
    v_threshold_hours,
    v_within_percent,
    v_after_percent
  from public.business_settings as settings
  where settings.id = 1;

  if not found then
    raise exception 'Refund policy settings are not configured.';
  end if;

  if v_booking_at <= v_requested_at + make_interval(hours => v_threshold_hours) then
    v_refund_percentage := v_within_percent;
  else
    v_refund_percentage := v_after_percent;
  end if;

  insert into public.refund_records (
    reservation_id,
    user_id,
    reservation_reference,
    original_payment_amount,
    payment_method,
    payment_reference,
    refund_percentage,
    refund_amount,
    requested_at,
    status
  )
  values (
    new.id,
    new.user_id,
    new.reference_code,
    new.room_total,
    new.payment_method,
    new.payment_reference,
    v_refund_percentage,
    round(new.room_total * v_refund_percentage / 100.0, 2),
    clock_timestamp(),
    case
      when v_refund_percentage = 0 then 'not_required'
      else 'pending'
    end
  )
  on conflict (reservation_id) do nothing;

  return new;
end;
$function$;

revoke all on function public.record_reservation_refund() from public, anon, authenticated;

create trigger record_reservation_refund_after_cancellation
  after update of status on public.reservations
  for each row
  execute function public.record_reservation_refund();

do $migration$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'refund_records'
    ) then
    execute 'alter publication supabase_realtime add table public.refund_records';
  end if;
end;
$migration$;
