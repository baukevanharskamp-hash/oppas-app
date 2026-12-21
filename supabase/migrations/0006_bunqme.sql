-- Oppassen in de Bouvy Wijk, update 6 (21 dec 2026). Draai eerst update 5.
-- Bijdrage via bunq.me op vertrouwen (geen Mollie): na een bevestigde afspraak zien ouder en oppas meteen
-- elkaars gegevens, en vraagt de app de ouder om €1 via bunq.me. In de omschrijving staan voornaam en een
-- code van 5 cijfers; die zoekt de beheerder op in Beheer -> Bijdragen om de betaling af te vinken.
-- Eén keer draaien in de Supabase SQL-editor. Opnieuw draaien kan geen kwaad.

do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_settings' and column_name = 'unlock_price_eur') then
    alter table public.app_settings rename column unlock_price_eur to fee_eur;
    update public.app_settings set fee_eur = 1;
  end if;
end $$;
alter table public.app_settings add column if not exists fee_eur numeric(5,2) not null default 1 check (fee_eur between 0 and 20);
alter table public.app_settings alter column fee_eur set default 1;
alter table public.app_settings add column if not exists bunq_me text not null default '' check (bunq_me ~ '^[A-Za-z0-9._-]{0,40}$');
alter table public.profiles add column if not exists donation_asked_at timestamptz;

-- Betaalverzoeken voor de app (bunq.me, op vertrouwen). De code staat in de omschrijving van de betaling,
-- zodat de beheerder hem in bunq terugziet en hier kan afvinken.
create table if not exists public.fee_requests (
  request_id uuid primary key references public.requests(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  code text not null unique check (code ~ '^[0-9]{5}$'),
  amount numeric(5,2) not null,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  paid_at timestamptz
);
alter table public.fee_requests enable row level security;
revoke all on public.fee_requests from anon;
revoke insert, update, delete, truncate on public.fee_requests from authenticated;

-- De kern van de privacy: contactgegevens van p_target zijn alleen zichtbaar
-- voor jezelf, je gekoppelde ouder/kind, of als er een bevestigde (of afgeronde)
-- boeking is tussen jullie. De gekoppelde ouder van een tiener-oppas telt mee.
create or replace function public.can_see_contact(p_target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    p_target = auth.uid()
    or exists (select 1 from guardian_links g
               where (g.minor_id = p_target and g.guardian_id = auth.uid())
                  or (g.minor_id = auth.uid() and g.guardian_id = p_target))
    or exists (
      select 1 from bookings b
      where b.status in ('bevestigd', 'afgerond')
        and (
          (b.parent_id = auth.uid() and b.sitter_id = p_target)
          or (b.sitter_id = auth.uid() and b.parent_id = p_target)
          or (b.parent_id = p_target and exists (
                select 1 from guardian_links g
                where g.minor_id = b.sitter_id and g.guardian_id = auth.uid() and g.approved_at is not null))
          or (b.parent_id = auth.uid() and exists (
                select 1 from guardian_links g
                where g.minor_id = b.sitter_id and g.guardian_id = p_target and g.approved_at is not null))
        )
    )
  )
$$;

-- Het huisnummer van een ouder gaat alleen naar de oppas (en diens gekoppelde ouder)
-- van een bevestigde boeking. Huisgenoten zien elkaars huisnummer ook.
create or replace function public.can_see_address(p_target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    p_target = auth.uid()
    or exists (select 1 from profiles a, profiles b
               where a.id = auth.uid() and b.id = p_target and a.household_id = b.household_id)
    or exists (
      select 1 from bookings b
      where b.status in ('bevestigd', 'afgerond') and b.parent_id = p_target
        and (b.sitter_id = auth.uid() or exists (
              select 1 from guardian_links g
              where g.minor_id = b.sitter_id and g.guardian_id = auth.uid() and g.approved_at is not null))
    )
  )
$$;

-- Mijn afspraken. Security invoker: contactgegevens komen uit user_private/user_address
-- en zijn dus alleen gevuld als de RLS dat toestaat (bevestigde boeking).
create or replace function public.my_bookings() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'status', b.status, 'request_id', b.request_id, 'occurrence_id', b.occurrence_id,
      'date', o.date, 'start_time', r.start_time, 'end_time', r.end_time,
      'children_count', r.children_count, 'children_ages', to_jsonb(r.children_ages), 'note', r.note,
      'role', case when b.parent_id = auth.uid() then 'ouder' when b.sitter_id = auth.uid() then 'oppas' else 'meekijker' end,
      'has_feedback', feedback_given(b.id),
      'parent', jsonb_build_object('id', pp.id, 'first_name', pp.first_name, 'photo_url', face(pp.id), 'street', ps.name,
                  'last_name', ppr.last_name, 'phone', ppr.phone, 'email', ppr.email,
                  'house_number', ppa.house_number),
      'sitter', jsonb_build_object('id', sp.id, 'first_name', sp.first_name, 'photo_url', face(sp.id), 'street', ss.name,
                  'age', member_age(sp.id), 'last_name', spr.last_name, 'phone', spr.phone, 'email', spr.email,
                  'iban', spr.iban, 'pay_link', spr.pay_link,
                  'hourly_rate', (select hourly_rate from sitter_profiles where user_id = sp.id)),
      'hours', (select to_jsonb(h) from hours_claims h where h.booking_id = b.id),
      'sitter_guardians', (select coalesce(jsonb_agg(jsonb_build_object('first_name', gp.first_name,
                              'last_name', gpr.last_name, 'phone', gpr.phone, 'email', gpr.email)), '[]')
                           from guardian_links g join profiles gp on gp.id = g.guardian_id
                           left join user_private gpr on gpr.user_id = g.guardian_id
                           where g.minor_id = b.sitter_id),
      'cancel_reason', b.cancel_reason)
    order by o.date, r.start_time), '[]')
  from bookings b
  join request_occurrences o on o.id = b.occurrence_id
  join requests r on r.id = b.request_id
  join profiles pp on pp.id = b.parent_id join streets ps on ps.id = pp.street_id
  join profiles sp on sp.id = b.sitter_id join streets ss on ss.id = sp.street_id
  left join user_private ppr on ppr.user_id = b.parent_id
  left join user_address ppa on ppa.user_id = b.parent_id
  left join user_private spr on spr.user_id = b.sitter_id
  where b.parent_id = auth.uid() or b.sitter_id = auth.uid() or is_guardian_of(b.sitter_id)
$$;

-- Vaste code per lid, zodat de beheerder een betaling in bunq kan herkennen.
create or replace function public.fee_code(p_user uuid) returns text
language sql immutable as $$
  select 'OPPAS-' || upper(substr(md5(p_user::text), 1, 5))
$$;

-- Afspraak staat: het betaalverzoek voor de app (bunq.me). Null als het uit staat of niet van toepassing is.
-- Contactgegevens zijn hier niet van afhankelijk: betalen is op vertrouwen.
create or replace function public.fee_request(p_request uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_set app_settings; v fee_requests;
begin
  select * into v_set from app_settings;
  if v_set.fee_eur = 0 or v_set.bunq_me = '' or (select is_admin from profiles where id = v_uid) then return null; end if;
  if (select parent_id from requests where id = p_request) is distinct from v_uid then return null; end if;
  if not exists (select 1 from bookings where request_id = p_request and status in ('bevestigd', 'afgerond')) then return null; end if;
  select * into v from fee_requests where request_id = p_request;
  while v.request_id is null loop
    -- Korte code van 5 cijfers, uniek; staat in de omschrijving van de betaling.
    begin
      insert into fee_requests(request_id, user_id, code, amount)
        values (p_request, v_uid, (10000 + floor(random() * 90000))::int::text, v_set.fee_eur);
    exception when unique_violation then null;
    end;
    select * into v from fee_requests where request_id = p_request;
  end loop;
  return jsonb_build_object('amount', v.amount, 'bunq_me', v_set.bunq_me, 'code', v.code,
    'first_name', (select first_name from profiles where id = v_uid),
    'opened', v.opened_at is not null, 'paid', v.paid_at is not null);
end $$;

-- De ouder heeft op de bunq.me-knop getikt.
create or replace function public.fee_opened(p_request uuid) returns void
language sql security definer set search_path = public as $$
  update fee_requests set opened_at = coalesce(opened_at, now()) where request_id = p_request and user_id = auth.uid()
$$;

create or replace function public.admin_fees() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return jsonb_build_object(
    'settings', (select jsonb_build_object('price', fee_eur, 'bunq_me', bunq_me) from app_settings),
    'sent', (select count(*) from fee_requests),
    'opened', (select count(*) from fee_requests where opened_at is not null),
    'paid', (select count(*) from fee_requests where paid_at is not null),
    'amount', coalesce((select sum(amount) from fee_requests where paid_at is not null), 0),
    'recent', coalesce((select jsonb_agg(x order by (x->>'created_at') desc) from (
        select jsonb_build_object('request_id', f.request_id, 'created_at', f.created_at, 'amount', f.amount,
          'opened_at', f.opened_at, 'paid_at', f.paid_at, 'first_name', p.first_name, 'code', f.code) x
        from fee_requests f left join profiles p on p.id = f.user_id order by f.created_at desc limit 300) q), '[]'));
end $$;

-- Beheerder vinkt een betaling af (of weer aan) na controle in bunq.
create or replace function public.admin_mark_fee(p_request uuid, p_paid boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update fee_requests set paid_at = case when p_paid then coalesce(paid_at, now()) end where request_id = p_request;
end $$;

create or replace function public.admin_set_fee(p_price numeric, p_bunq_me text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update app_settings set fee_eur = coalesce(p_price, 0),
    bunq_me = regexp_replace(trim(coalesce(p_bunq_me, '')), '^(https?://)?(www\.)?bunq\.me/', '');
end $$;

create or replace function public.svc_booking_context(p_request uuid, p_booking uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'request', (select to_jsonb(r) || jsonb_build_object('parent_first_name', p.first_name,
                  'fee_eur', (select case when bunq_me = '' or p.is_admin then 0 else fee_eur end from app_settings))
                from requests r join profiles p on p.id = r.parent_id
                where r.id = coalesce(p_request, (select request_id from bookings where id = p_booking))),
    'booking', (select to_jsonb(b) || jsonb_build_object('date', o.date) from bookings b
                join request_occurrences o on o.id = b.occurrence_id where b.id = p_booking),
    'bookings', (select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object('date', o.date) order by o.date), '[]')
                 from bookings b join request_occurrences o on o.id = b.occurrence_id
                 where b.request_id = coalesce(p_request, (select request_id from bookings where id = p_booking))),
    'interested', (select coalesce(jsonb_agg(distinct x.sitter_id), '[]') from responses x
                   where x.request_id = coalesce(p_request, (select request_id from bookings where id = p_booking))
                     and x.answer = 'interesse'),
    'names', (select coalesce(jsonb_object_agg(id, first_name), '{}') from profiles))
$$;

-- Opruimen: de Mollie-variant van update 5.
drop function if exists public.demo_pay(uuid);
drop function if exists public.unlock_request(uuid);
drop function if exists public.my_unlock_offer();
drop function if exists public.unlock_offer(uuid);
drop function if exists public.svc_create_payment(text, uuid, uuid, numeric, int);
drop function if exists public.svc_payment_status(text, text);
drop function if exists public.svc_open_payments(uuid);
drop function if exists public.admin_set_fee(numeric, int, int, text);
drop function if exists public.is_unlocked(uuid);
drop table if exists public.request_unlocks;
drop table if exists public.payments;
drop table if exists public.unlock_credits;
alter table public.app_settings drop column if exists unlock_bundle;
alter table public.app_settings drop column if exists unlock_bundle_after;
alter table public.app_settings drop column if exists demo;

-- ---------------------------------------------------------------- rechten op functies

revoke execute on all functions in schema public from public, anon, authenticated;

-- Hulpfuncties die in policies gebruikt worden.
grant execute on function public.is_admin(), public.is_active_member(), public.is_guardian_of(uuid),
  public.can_see_contact(uuid), public.can_see_address(uuid), public.can_see_request(uuid),
  public.member_age(uuid, date), public.slot_range(date, time, time), public.feedback_given(uuid), public.face(uuid) to authenticated;

grant execute on function public.check_invite(text) to anon, authenticated;

grant execute on function
  public.accept_invite(text, text, text, date, text, text, uuid, text, boolean, boolean, text, text),
  public.create_household_invite(text, boolean),
  public.get_me(), public.list_streets(), public.update_profile(text, text, text, text, uuid, text, boolean, boolean, text, text, text), public.check_postcode(text), public.set_photo(text),
  public.save_sitter_profile(text[], text, numeric, boolean), public.set_contact_channels(text[]),
  public.save_push_subscription(text, text, text), public.delete_push_subscription(text),
  public.get_availability(uuid), public.set_availability(text, jsonb),
  public.add_exception(date, date, text), public.delete_exception(uuid),
  public.create_request(text, date, date, time, time, numeric, boolean, int, int[], int, text, boolean, int),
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
  public.my_fees(), public.donation_seen(), public.admin_fees(), public.admin_set_fee(numeric, text), public.admin_mark_fee(uuid, boolean),
  public.fee_request(uuid), public.fee_opened(uuid)
to authenticated;

-- De svc_-functies zijn alleen voor de server (service_role).
grant execute on all functions in schema public to service_role;
