-- 0010: instellingen in Beheer opslaan (Supabase eist WHERE bij UPDATE) en Google-login overdragen naar de iPhone-beginscherm-app.

-- 0010: Google-login overdragen naar de app op het iPhone-beginscherm.
create table if not exists public.login_handoffs (
  nonce text primary key check (length(nonce) between 32 and 128),
  refresh_token text not null,
  created_at timestamptz not null default now()
);
alter table public.login_handoffs enable row level security;
revoke all on public.login_handoffs from anon, authenticated;
grant select, insert, update, delete on public.login_handoffs to service_role;


create or replace function public.admin_set_fee(p_price numeric, p_bunq_me text, p_boost numeric default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update app_settings set fee_eur = coalesce(p_price, 0), boost_eur = coalesce(p_boost, boost_eur),
    bunq_me = regexp_replace(trim(coalesce(p_bunq_me, '')), '^(https?://)?(www\.)?bunq\.me/', '')
    where true; -- Supabase weigert een UPDATE zonder WHERE
end $$;

create or replace function public.admin_update_settings(
  p_wijk text, p_sms_enabled boolean, p_limit numeric, p_cost numeric
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update app_settings set wijk_name = coalesce(nullif(trim(p_wijk), ''), wijk_name),
    sms_enabled = p_sms_enabled, sms_monthly_limit_eur = greatest(0, p_limit), sms_cost_eur = greatest(0, p_cost)
    where true; -- Supabase weigert een UPDATE zonder WHERE
end $$;

create or replace function public.admin_set_priority(p_minutes int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update app_settings set admin_priority_minutes = least(240, greatest(0, coalesce(p_minutes, 0)))
    where true; -- Supabase weigert een UPDATE zonder WHERE
end $$;


-- ---------------------------------------------------------------- rechten op functies

revoke execute on all functions in schema public from public, anon, authenticated;

-- Hulpfuncties die in policies gebruikt worden.
grant execute on function public.is_admin(), public.is_active_member(), public.is_guardian_of(uuid),
  public.can_see_contact(uuid), public.can_see_address(uuid), public.can_see_request(uuid),
  public.member_age(uuid, date), public.slot_range(date, time, time), public.feedback_given(uuid), public.face(uuid),
  public.contact_open(uuid), public.chat_open(uuid, uuid), public.chat_until(uuid, uuid) to authenticated;

grant execute on function public.check_invite(text) to anon, authenticated;

grant execute on function
  public.accept_invite(text, text, text, date, text, text, uuid, text, boolean, boolean, text, text),
  public.create_household_invite(text, boolean),
  public.get_me(), public.list_streets(), public.update_profile(text, text, text, text, uuid, text, boolean, boolean, text, text, text), public.check_postcode(text), public.set_photo(text),
  public.save_sitter_profile(text[], text, numeric), public.set_contact_channels(text[]),
  public.save_push_subscription(text, text, text), public.delete_push_subscription(text),
  public.get_availability(uuid), public.set_availability(text, jsonb),
  public.add_exception(date, date, text), public.delete_exception(uuid),
  public.create_request(text, date, date, time, time, numeric, boolean, int, int[], int, text, boolean, int, text[]),
  public.cancel_request(uuid), public.cancel_occurrence(uuid),
  public.public_sitter(uuid), public.list_sitters(), public.get_request(uuid), public.my_requests(),
  public.sitter_inbox(), public.respond(uuid, text, uuid[]), public.choose_sitter(uuid, uuid, uuid[]),
  public.confirm_bookings(uuid), public.decline_proposal(uuid), public.cancel_booking(uuid, text),
  public.my_bookings(), public.give_feedback(uuid, boolean, text), public.report(uuid, uuid, text),
  public.guardian_set(uuid, boolean, time, time), public.guardian_overview(), public.guardian_decline(uuid, uuid),
  public.set_payment_details(text, text), public.submit_hours(uuid, time, time, numeric, text), public.answer_hours(uuid, boolean, text), public.mark_paid(uuid), public.my_notifications(), public.export_my_data(),
  public.delete_my_account(),
  public.admin_overview(), public.admin_create_invite(text), public.admin_revoke_invite(uuid),
  public.admin_save_street(text, boolean), public.admin_save_postcode(text, boolean), public.admin_set_status(uuid, text),
  public.admin_update_settings(text, boolean, numeric, numeric), public.admin_handle_report(uuid),
  public.admin_sitter_stats(), public.admin_set_priority(int),
  public.my_fees(), public.donation_seen(), public.admin_fees(), public.admin_set_fee(numeric, text, numeric), public.admin_mark_fee(uuid, boolean, text),
  public.update_request(uuid, time, time, text, text[], int, int[], numeric, boolean, int), public.boost_offer(uuid), public.boost_request(uuid),
  public.chat_thread(uuid), public.chat_send(uuid, text), public.request_tasks(),
  public.fee_request(uuid), public.fee_opened(uuid)
to authenticated;

-- De svc_-functies zijn alleen voor de server (service_role).
grant execute on all functions in schema public to service_role;
