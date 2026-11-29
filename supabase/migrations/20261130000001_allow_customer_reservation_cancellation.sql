create or replace function public.guard_staff_reservation_updates()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if auth.uid() is not null
    and old.user_id = auth.uid()
    and old.status in (
      'pending'::reservation_status,
      'approved'::reservation_status
    )
    and new.status = 'cancelled'::reservation_status
    and new.id is not distinct from old.id
    and new.reference_code is not distinct from old.reference_code
    and new.user_id is not distinct from old.user_id
    and new.room_id is not distinct from old.room_id
    and new.booking_date is not distinct from old.booking_date
    and new.start_time is not distinct from old.start_time
    and new.end_time is not distinct from old.end_time
    and new.guest_count is not distinct from old.guest_count
    and new.room_total is not distinct from old.room_total
    and new.room_rate_snapshot is not distinct from old.room_rate_snapshot
    and new.payment_status is not distinct from old.payment_status
    and new.payment_method is not distinct from old.payment_method
    and new.payer_name is not distinct from old.payer_name
    and new.payer_account_number is not distinct from old.payer_account_number
    and new.payment_reference is not distinct from old.payment_reference
    and new.special_requests is not distinct from old.special_requests
    and new.rejection_reason is not distinct from old.rejection_reason
    and new.created_at is not distinct from old.created_at
    and new.checked_in_at is not distinct from old.checked_in_at
    and new.checked_out_at is not distinct from old.checked_out_at
  then
    return new;
  end if;

  if has_role(auth.uid(), 'admin'::app_role) then
    return new;
  end if;

  if not has_role(auth.uid(), 'staff'::app_role) then
    raise exception 'You are not authorized to update reservations.';
  end if;

  if new.id is distinct from old.id
    or new.reference_code is distinct from old.reference_code
    or new.user_id is distinct from old.user_id
    or new.guest_count is distinct from old.guest_count
    or (
      new.payment_status is distinct from old.payment_status
      and not (
        current_setting('afterglow.accept_payment_reservation_id', true) = old.id::text
        and old.payment_status = 'unpaid'::payment_status
        and new.payment_status = 'paid'::payment_status
      )
    )
    or new.payment_method is distinct from old.payment_method
    or new.payer_name is distinct from old.payer_name
    or new.payer_account_number is distinct from old.payer_account_number
    or new.payment_reference is distinct from old.payment_reference
    or new.special_requests is distinct from old.special_requests
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Staff cannot modify protected reservation information.';
  end if;

  if old.status = 'pending'::reservation_status then
    if new.status not in (
      'pending'::reservation_status,
      'approved'::reservation_status,
      'rejected'::reservation_status
    ) then
      raise exception 'Invalid status transition for a pending reservation.';
    end if;
  elsif old.status = 'approved'::reservation_status then
    if new.status not in (
      'approved'::reservation_status,
      'checked_in'::reservation_status
    ) then
      raise exception 'Invalid status transition for an approved reservation.';
    end if;

    if new.room_id is distinct from old.room_id
      or new.booking_date is distinct from old.booking_date
      or new.start_time is distinct from old.start_time
      or new.end_time is distinct from old.end_time
      or new.room_rate_snapshot is distinct from old.room_rate_snapshot
      or new.room_total is distinct from old.room_total
      or new.rejection_reason is distinct from old.rejection_reason
    then
      raise exception 'Staff can only edit booking details while a reservation is pending.';
    end if;
  elsif old.status = 'checked_in'::reservation_status then
    if new.status not in (
      'checked_in'::reservation_status,
      'completed'::reservation_status
    ) then
      raise exception 'Invalid status transition for an active session.';
    end if;

    if new.room_id is distinct from old.room_id
      or new.booking_date is distinct from old.booking_date
      or new.start_time is distinct from old.start_time
      or new.end_time is distinct from old.end_time
      or new.room_rate_snapshot is distinct from old.room_rate_snapshot
      or new.room_total is distinct from old.room_total
      or new.rejection_reason is distinct from old.rejection_reason
    then
      raise exception 'Staff cannot edit booking details after check-in.';
    end if;
  else
    if new.status is distinct from old.status
      or new.room_id is distinct from old.room_id
      or new.booking_date is distinct from old.booking_date
      or new.start_time is distinct from old.start_time
      or new.end_time is distinct from old.end_time
      or new.room_rate_snapshot is distinct from old.room_rate_snapshot
      or new.room_total is distinct from old.room_total
      or new.rejection_reason is distinct from old.rejection_reason
      or new.checked_out_at is distinct from old.checked_out_at
    then
      raise exception 'This reservation can no longer be modified by staff.';
    end if;
  end if;

  return new;
end;
$function$;
