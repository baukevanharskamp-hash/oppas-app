-- Update 12: zelf je account op pauze zetten (week of maand, daarna vanzelf weer aan) en een melding + mail aan de beheerder bij elke nieuwe aanmelding.

alter table public.profiles add column if not exists away_until timestamptz;


create or replace function public.accept_invite(
  p_token text, p_first_name text, p_last_name text, p_birthdate date,
  p_phone text, p_email text, p_street_id uuid, p_house_number text,
  p_is_parent boolean, p_is_sitter boolean, p_postcode text default '', p_street_name text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v invites;
  v_uid uuid := auth.uid();
  v_household uuid;
  v_age int;
  v_status text := 'active';
begin
  if v_uid is null then raise exception 'Log eerst in.'; end if;
  if exists (select 1 from profiles where id = v_uid) then raise exception 'Je hebt al een account.'; end if;
  -- Zonder code meld je je gewoon zelf aan; met code hoor je bij het huishouden van wie je uitnodigde.
  if coalesce(p_token, '') <> '' then
    select * into v from invites where token = p_token for update;
    if v.id is null or v.used_at is not null or v.expires_at < now() then
      raise exception 'Deze uitnodiging is niet (meer) geldig.';
    end if;
  end if;
  if p_street_name is not null then p_street_id := coalesce(street_for(p_street_name), p_street_id); end if;
  if not exists (select 1 from streets where id = p_street_id and active) then
    raise exception 'Kies een straat uit de lijst.';
  end if;
  v_age := extract(year from age(current_date, p_birthdate))::int;
  if v_age < 12 then raise exception 'Je moet minstens 12 jaar zijn.'; end if;
  -- 12–15: alleen via een uitnodiging van een ouder/verzorger, die het account goedkeurt.
  -- 16–17: maken en beheren hun account zelf. Een ouder koppelen mag, maar hoeft niet. Oppas vragen kan vanaf 18.
  if v_age < 16 and (v.id is null or not v.for_minor or v.guardian_id is null) then
    raise exception 'Ben je jonger dan 16? Vraag je ouder/verzorger om in de app een uitnodiging voor je te maken.';
  end if;
  if v_age < 16 then v_status := 'pending'; end if;
  if v_age < 18 then
    p_is_parent := false;
    p_is_sitter := true;
  end if;
  -- Geen rol mag: dan kijk je alleen mee met je kind (ouder van een oppasser).
  if p_is_parent then perform require_area(p_postcode, p_street_id); end if;

  v_household := v.household_id;
  if v_household is null then
    insert into households(label) values (coalesce(nullif(v.label, ''), nullif(trim(p_last_name), ''), trim(p_first_name))) returning id into v_household;
  end if;

  insert into profiles(id, household_id, first_name, street_id, is_parent, is_sitter, status)
    values (v_uid, v_household, trim(p_first_name), p_street_id, p_is_parent, p_is_sitter, v_status);
  insert into user_private(user_id, last_name, phone, email)
    values (v_uid, trim(coalesce(p_last_name, '')), trim(coalesce(p_phone, '')), trim(coalesce(p_email, '')));
  insert into user_address(user_id, house_number, postcode)
    values (v_uid, trim(coalesce(p_house_number, '')), norm_postcode(p_postcode));
  insert into user_birthdate(user_id, birthdate) values (v_uid, p_birthdate);
  if p_is_sitter then insert into sitter_profiles(user_id) values (v_uid); end if;
  if v_age < 16 then
    insert into guardian_links(minor_id, guardian_id) values (v_uid, v.guardian_id);
    perform emit('minor_registered', jsonb_build_object('minor_id', v_uid, 'guardian_id', v.guardian_id));
  elsif v_age < 18 and v.for_minor and v.guardian_id is not null then
    -- 16 of 17 via de uitnodiging van een ouder: gekoppeld (meekijken), maar zonder goedkeuring vooraf.
    insert into guardian_links(minor_id, guardian_id, approved_at) values (v_uid, v.guardian_id, now());
  end if;
  if v.id is not null then update invites set used_at = now(), used_by = v_uid where id = v.id; end if;
  -- De beheerder hoort het van elke nieuwe aanmelding (melding in de app en een mail).
  perform emit('member_joined', jsonb_build_object('user_id', v_uid, 'first_name', trim(p_first_name),
    'street', (select name from streets where id = p_street_id), 'age', v_age,
    'is_parent', p_is_parent, 'is_sitter', p_is_sitter, 'status', v_status, 'invited', v.id is not null));
  return jsonb_build_object('id', v_uid, 'status', v_status);
end $$;

-- Account tijdelijk op pauze: 'week', 'maand', of '' om meteen weer aan te gaan. Er hoeft niets terug te worden gezet:
-- na away_until telt het account vanzelf weer mee.
create or replace function public.set_away(p_period text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_until timestamptz;
begin
  v_until := case p_period when 'week' then now() + interval '7 days' when 'maand' then now() + interval '1 month'
    when '' then null else null end;
  if p_period not in ('week', 'maand', '') then raise exception 'Kies een week of een maand.'; end if;
  update profiles set away_until = v_until where id = v_uid;
  return jsonb_build_object('away_until', v_until);
end $$;

create or replace function public.get_me() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from profiles where id = v_uid) then return null; end if;
  return (
    select jsonb_build_object(
      'id', p.id, 'first_name', p.first_name, 'street_id', p.street_id, 'street', s.name,
      'household_id', p.household_id,
      'is_parent', p.is_parent, 'is_sitter', p.is_sitter, 'is_admin', p.is_admin, 'status', p.status,
      'away_until', case when p.away_until > now() then p.away_until end,
      'photo_url', p.photo_url, 'contact_channels', to_jsonb(p.contact_channels),
      'last_name', up.last_name, 'phone', up.phone, 'email', up.email, 'iban', up.iban, 'pay_link', up.pay_link,
      'house_number', ua.house_number, 'postcode', ua.postcode, 'birthdate', ub.birthdate,
      'age', extract(year from age(current_date, ub.birthdate))::int,
      'sitter', (select to_jsonb(sp) - 'user_id' from sitter_profiles sp where sp.user_id = p.id),
      'push_count', (select count(*) from push_subscriptions where user_id = p.id),
      'guardians', coalesce((select jsonb_agg(jsonb_build_object(
          'guardian_id', g.guardian_id, 'first_name', gp.first_name, 'approved', g.approved_at is not null,
          'max_end_weekday', g.max_end_weekday, 'max_end_weekend', g.max_end_weekend))
        from guardian_links g join profiles gp on gp.id = g.guardian_id where g.minor_id = p.id), '[]'),
      'children', coalesce((select jsonb_agg(jsonb_build_object(
          'minor_id', g.minor_id, 'first_name', cp.first_name, 'status', cp.status,
          'approved', g.approved_at is not null, 'age', member_age(g.minor_id),
          'max_end_weekday', g.max_end_weekday, 'max_end_weekend', g.max_end_weekend))
        from guardian_links g join profiles cp on cp.id = g.minor_id where g.guardian_id = p.id), '[]'),
      'settings', (select jsonb_build_object('wijk', wijk_name, 'sms_enabled', sms_enabled) from app_settings)
    )
    from profiles p
    join streets s on s.id = p.street_id
    left join user_private up on up.user_id = p.id
    left join user_address ua on ua.user_id = p.id
    left join user_birthdate ub on ub.user_id = p.id
    where p.id = v_uid);
end $$;

create or replace function public.list_sitters() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(public_sitter(p.id) order by p.first_name), '[]')
  from profiles p where p.is_sitter and p.status = 'active' and p.id <> auth.uid()
    and not coalesce(p.away_until > now(), false)
$$;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from app_settings s),
    'streets', coalesce((select jsonb_agg(to_jsonb(s) order by name) from streets s), '[]'),
    'postcodes', coalesce((select jsonb_agg(code order by code) from allowed_postcodes), '[]'),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'token', i.token, 'label', i.label,
        'for_minor', i.for_minor, 'created_at', i.created_at, 'expires_at', i.expires_at, 'used_at', i.used_at,
        'used_by_name', (select first_name from profiles where id = i.used_by)) order by i.created_at desc)
        from invites i), '[]'),
    -- Beheer ziet voornaam, straat, rol en status. Geen telefoon, e-mail of huisnummer.
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'first_name', p.first_name,
        'street', s.name, 'is_parent', p.is_parent, 'is_sitter', p.is_sitter, 'is_admin', p.is_admin,
        'status', p.status, 'age', member_age(p.id), 'household', h.label,
        'away_until', case when p.away_until > now() then p.away_until end,
        'guardian_approved', (select bool_or(approved_at is not null) from guardian_links where minor_id = p.id))
        order by p.status <> 'pending', p.first_name)
        from profiles p join streets s on s.id = p.street_id join households h on h.id = p.household_id), '[]'),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'created_at', r.created_at,
        'handled_at', r.handled_at, 'reporter', (select first_name from profiles where id = r.reporter_id),
        'target', (select first_name from profiles where id = r.target_user_id), 'target_id', r.target_user_id,
        'booking_id', r.booking_id) order by r.created_at desc) from reports r), '[]'),
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('sitter', (select first_name from profiles where id = f.sitter_id),
        'parent', (select first_name from profiles where id = f.parent_id), 'would_ask_again', f.would_ask_again,
        'comment', f.comment, 'created_at', f.created_at) order by f.created_at desc) from private_feedback f), '[]'),
    'notifications', jsonb_build_object(
        'last_7_days', coalesce((select jsonb_object_agg(k, c) from (
            select channel || ':' || status as k, count(*) as c from notification_log
            where created_at > now() - interval '7 days' group by 1) x), '{}'),
        'recent', coalesce((select jsonb_agg(x) from (
            select n.created_at, n.channel, n.status, n.kind, n.reason, p.first_name
            from notification_log n join profiles p on p.id = n.user_id
            order by n.created_at desc limit 30) x), '[]')),
    'sms', jsonb_build_object(
        'spent_this_month', sms_spent_this_month(),
        'count_this_month', (select count(*) from notification_log where channel = 'sms'
            and status in ('verzonden', 'gesimuleerd') and sent_at >= date_trunc('month', now()))));
end $$;

-- Alles wat de matching nodig heeft voor één verzoek.
create or replace function public.svc_matching_context(p_request uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'request', to_jsonb(r),
    'occurrences', (select coalesce(jsonb_agg(to_jsonb(o) order by o.date), '[]') from request_occurrences o
                    where o.request_id = r.id and o.status = 'open'),
    'candidates', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'first_name', p.first_name, 'household_id', p.household_id,
        'birthdate', ub.birthdate, 'hourly_rate', coalesce(sp.hourly_rate, 0),
        'guardian_approved', exists (select 1 from guardian_links g where g.minor_id = p.id and g.approved_at is not null),
        'max_end_weekday', (select min(max_end_weekday) from guardian_links g where g.minor_id = p.id and g.approved_at is not null),
        'max_end_weekend', (select min(max_end_weekend) from guardian_links g where g.minor_id = p.id and g.approved_at is not null),
        'rules', (select coalesce(jsonb_agg(jsonb_build_object('weekday', a.weekday, 'start_time', a.start_time,
                    'end_time', a.end_time, 'kind', a.kind)), '[]') from availability_rules a where a.user_id = p.id),
        'exceptions', (select coalesce(jsonb_agg(jsonb_build_object('start_date', e.start_date, 'end_date', e.end_date)), '[]')
                       from availability_exceptions e where e.user_id = p.id and e.end_date >= r.start_date - 1),
        'bookings', (select coalesce(jsonb_agg(jsonb_build_object('date', xo.date, 'start_time', xr.start_time,
                       'end_time', xr.end_time, 'request_id', xr.id)), '[]')
                     from bookings x join request_occurrences xo on xo.id = x.occurrence_id
                     join requests xr on xr.id = x.request_id
                     where x.sitter_id = p.id and x.status = 'bevestigd'
                       and xo.date between r.start_date - 1 and coalesce(r.series_end_date, r.start_date) + 1)
      )), '[]')
      from profiles p
      join user_birthdate ub on ub.user_id = p.id
      left join sitter_profiles sp on sp.user_id = p.id
      where p.is_sitter and p.status = 'active' and p.household_id <> r.household_id
        and not coalesce(p.away_until > now(), false)),
    'matched', (select coalesce(jsonb_agg(sitter_id), '[]') from request_matches where request_id = r.id),
    'priority_minutes', (select admin_priority_minutes from app_settings),
    -- Oppassers die nog niet reageerden op een open, overlappend verzoek van de beheerder.
    'held_sitters', case when exists (select 1 from profiles where id = r.parent_id and is_admin) then '[]'::jsonb
      else (select coalesce(jsonb_agg(distinct m.sitter_id), '[]') from requests ra
        join profiles pa on pa.id = ra.parent_id and pa.is_admin
        join request_matches m on m.request_id = ra.id
        where ra.id <> r.id and ra.status = 'open'
          and not exists (select 1 from responses x where x.request_id = ra.id and x.sitter_id = m.sitter_id)
          and exists (select 1 from request_occurrences oa, request_occurrences ox
                      where oa.request_id = ra.id and oa.status = 'open' and ox.request_id = r.id and ox.status = 'open'
                        and slot_range(oa.date, ra.start_time, ra.end_time) && slot_range(ox.date, r.start_time, r.end_time))) end)
  from requests r where r.id = p_request
$$;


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
  public.get_me(), public.list_streets(), public.update_profile(text, text, text, text, uuid, text, boolean, boolean, text, text, text), public.check_postcode(text), public.set_photo(text), public.set_away(text),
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
