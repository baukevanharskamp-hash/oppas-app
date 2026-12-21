-- Oppassen in de Bouvy Wijk, update 5 (21 dec 2026).
-- Bijdrage voor de app: na een bevestigde afspraak rondt de ouder af met een kleine betaling via iDEAL (Mollie).
-- Pas daarna zien ouder en oppas elkaars telefoon en adres. Donatie via bunq.me na 3 afspraken.
-- De prijs begint op 0 (alles gratis, zoals nu). Zet hem in Beheer -> Bijdragen op 1 zodra Mollie is ingesteld.
-- Eén keer draaien in de Supabase SQL-editor. Opnieuw draaien kan geen kwaad.

alter table public.app_settings add column if not exists unlock_price_eur numeric(5,2) not null default 0 check (unlock_price_eur between 0 and 20);
alter table public.app_settings alter column unlock_price_eur set default 1;
alter table public.app_settings add column if not exists unlock_bundle int not null default 3 check (unlock_bundle between 1 and 20);
alter table public.app_settings add column if not exists unlock_bundle_after int not null default 3 check (unlock_bundle_after between 0 and 50);
alter table public.app_settings add column if not exists bunq_me text not null default '' check (bunq_me ~ '^[A-Za-z0-9._-]{0,40}$');
alter table public.app_settings add column if not exists demo boolean not null default false;
alter table public.profiles add column if not exists donation_asked_at timestamptz;

create table if not exists public.unlock_credits (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance int not null default 0 check (balance >= 0),
  purchased int not null default 0
);

create table if not exists public.payments (
  id text primary key,
  user_id uuid references public.profiles(id) on delete set null,
  request_id uuid references public.requests(id) on delete set null,
  amount numeric(6,2) not null,
  credits int not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create table if not exists public.request_unlocks (
  request_id uuid primary key references public.requests(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  via text not null default 'tegoed',
  unlocked_at timestamptz not null default now()
);

alter table public.unlock_credits enable row level security;
alter table public.payments enable row level security;
alter table public.request_unlocks enable row level security;
revoke all on public.unlock_credits, public.payments, public.request_unlocks from anon;
revoke insert, update, delete, truncate on public.unlock_credits, public.payments, public.request_unlocks from authenticated;

-- Contactgegevens van een bevestigde afspraak gaan open zodra de ouder de kleine bijdrage voor de app heeft betaald
-- (of de beheerder de prijs op 0 heeft gezet). Afspraken van de beheerder zelf zijn altijd open.
create or replace function public.is_unlocked(p_request uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (select unlock_price_eur = 0 from app_settings)
      or exists (select 1 from request_unlocks where request_id = p_request)
      or exists (select 1 from requests r join profiles p on p.id = r.parent_id where r.id = p_request and p.is_admin)
$$;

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
      where b.status in ('bevestigd', 'afgerond') and is_unlocked(b.request_id)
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
      where b.status in ('bevestigd', 'afgerond') and b.parent_id = p_target and is_unlocked(b.request_id)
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
      'unlocked', is_unlocked(b.request_id),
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

-- Vaste code per lid, zodat de beheerder een donatie in bunq kan herkennen.
create or replace function public.fee_code(p_user uuid) returns text
language sql immutable as $$
  select 'OPPAS-' || upper(substr(md5(p_user::text), 1, 5))
$$;

-- Wat de volgende aankoop is: eerst per stuk, daarna per bundel.
create or replace function public.unlock_offer(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'balance', coalesce((select balance from unlock_credits where user_id = p_user), 0),
    'credits', case when coalesce((select purchased from unlock_credits where user_id = p_user), 0) < s.unlock_bundle_after
                    then 1 else s.unlock_bundle end,
    'amount', s.unlock_price_eur * case when coalesce((select purchased from unlock_credits where user_id = p_user), 0) < s.unlock_bundle_after
                    then 1 else s.unlock_bundle end,
    'price', s.unlock_price_eur, 'demo', s.demo)
  from app_settings s
$$;

create or replace function public.my_unlock_offer() returns jsonb
language sql stable security definer set search_path = public as $$
  select unlock_offer(auth.uid())
$$;

-- Eén tegoed gebruiken om een verzoek te ontgrendelen.
create or replace function public.unlock_request(p_request uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member();
begin
  if (select parent_id from requests where id = p_request) is distinct from v_uid then raise exception 'Niet jouw verzoek.'; end if;
  if is_unlocked(p_request) then return true; end if;
  if not exists (select 1 from bookings where request_id = p_request and status in ('bevestigd', 'afgerond')) then
    raise exception 'Er is nog geen bevestigde afspraak.';
  end if;
  update unlock_credits set balance = balance - 1 where user_id = v_uid and balance > 0;
  if not found then return false; end if;
  insert into request_unlocks(request_id, user_id) values (p_request, v_uid) on conflict do nothing;
  perform emit('contact_unlocked', jsonb_build_object('request_id', p_request));
  return true;
end $$;

-- Server: een betaling is aangemaakt bij Mollie.
create or replace function public.svc_create_payment(p_id text, p_user uuid, p_request uuid, p_amount numeric, p_credits int) returns void
language sql security definer set search_path = public as $$
  insert into payments(id, user_id, request_id, amount, credits) values (p_id, p_user, p_request, p_amount, p_credits)
  on conflict (id) do nothing
$$;

-- Server: Mollie meldt een status. Bij 'paid' komt er tegoed bij en gaat het verzoek open. Twee keer melden kan geen kwaad.
create or replace function public.svc_payment_status(p_id text, p_status text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v payments;
begin
  select * into v from payments where id = p_id for update;
  if v.id is null then return false; end if;
  if v.status = 'paid' then return true; end if;
  update payments set status = p_status, paid_at = case when p_status = 'paid' then now() end where id = p_id;
  if p_status <> 'paid' then return false; end if;
  insert into unlock_credits(user_id, balance, purchased) values (v.user_id, v.credits, v.credits)
    on conflict (user_id) do update set balance = unlock_credits.balance + excluded.balance,
                                        purchased = unlock_credits.purchased + excluded.purchased;
  if v.request_id is not null and not is_unlocked(v.request_id) then
    update unlock_credits set balance = balance - 1 where user_id = v.user_id and balance > 0;
    insert into request_unlocks(request_id, user_id, via) values (v.request_id, v.user_id, 'betaling') on conflict do nothing;
    perform emit('contact_unlocked', jsonb_build_object('request_id', v.request_id));
  end if;
  return true;
end $$;

-- Server: openstaande betalingen van een lid (om na terugkomst bij Mollie te controleren).
create or replace function public.svc_open_payments(p_user uuid) returns setof text
language sql stable security definer set search_path = public as $$
  select id from payments where user_id = p_user and status = 'open' and created_at > now() - interval '1 day'
$$;

-- Alleen in de demo: betaling naspelen.
create or replace function public.demo_pay(p_request uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_offer jsonb := unlock_offer(auth.uid()); v_id text := 'demo_' || gen_random_uuid();
begin
  if not (select demo from app_settings) then raise exception 'Alleen in de demo.'; end if;
  perform svc_create_payment(v_id, v_uid, p_request, (v_offer->>'amount')::numeric, (v_offer->>'credits')::int);
  return svc_payment_status(v_id, 'paid');
end $$;

create or replace function public.successful_bookings(p_parent uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from bookings b
  join request_occurrences o on o.id = b.occurrence_id join requests r on r.id = b.request_id
  where b.parent_id = p_parent and b.status in ('bevestigd', 'afgerond')
    and upper(slot_range(o.date, r.start_time, r.end_time)) < now()
$$;

-- Doneren: bunq.me-naam, eigen code, en of de app één keer vriendelijk mag vragen (na 3 geslaagde beurten).
create or replace function public.my_fees() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_set app_settings;
begin
  select * into v_set from app_settings;
  return jsonb_build_object(
    'bunq_me', v_set.bunq_me, 'code', fee_code(v_uid),
    'donation_due', v_set.bunq_me <> '' and successful_bookings(v_uid) >= 3
      and (select donation_asked_at is null and not is_admin from profiles where id = v_uid));
end $$;

create or replace function public.donation_seen() returns void
language sql security definer set search_path = public as $$
  update profiles set donation_asked_at = now() where id = auth.uid()
$$;

create or replace function public.admin_fees() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return jsonb_build_object(
    'settings', (select jsonb_build_object('price', unlock_price_eur, 'bundle', unlock_bundle,
                   'bundle_after', unlock_bundle_after, 'bunq_me', bunq_me) from app_settings),
    'total_paid', coalesce((select sum(amount) from payments where status = 'paid'), 0),
    'paid_count', (select count(*) from payments where status = 'paid'),
    'unlocks', (select count(*) from request_unlocks),
    'recent', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('created_at', p.created_at, 'amount', p.amount, 'credits', p.credits, 'status', p.status,
          'first_name', (select first_name from profiles where id = p.user_id)) x
        from payments p order by p.created_at desc limit 30) q), '[]'));
end $$;

create or replace function public.admin_set_fee(p_price numeric, p_bundle int, p_bundle_after int, p_bunq_me text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update app_settings set unlock_price_eur = coalesce(p_price, 0), unlock_bundle = coalesce(p_bundle, 3),
    unlock_bundle_after = coalesce(p_bundle_after, 3),
    bunq_me = regexp_replace(trim(coalesce(p_bunq_me, '')), '^(https?://)?(www\.)?bunq\.me/', '');
end $$;

-- ---------------------------------------------------------------- rechten op functies

revoke execute on all functions in schema public from public, anon, authenticated;

-- Hulpfuncties die in policies gebruikt worden.
grant execute on function public.is_admin(), public.is_active_member(), public.is_guardian_of(uuid),
  public.can_see_contact(uuid), public.can_see_address(uuid), public.can_see_request(uuid),
  public.member_age(uuid, date), public.slot_range(date, time, time), public.feedback_given(uuid), public.face(uuid), public.is_unlocked(uuid) to authenticated;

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
  public.my_fees(), public.donation_seen(), public.admin_fees(), public.admin_set_fee(numeric, int, int, text),
  public.my_unlock_offer(), public.unlock_request(uuid), public.demo_pay(uuid)
to authenticated;

-- De svc_-functies zijn alleen voor de server (service_role).
grant execute on all functions in schema public to service_role;
