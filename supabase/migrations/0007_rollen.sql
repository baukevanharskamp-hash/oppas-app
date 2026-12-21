-- Oppassen in de Bouvy Wijk, update 7 (21 dec 2026). Draai eerst update 6.
-- Vanaf 16 zelf aanmelden en beheren (12-15 via ouder). VOG-optie weg.
-- Eén keer draaien in de Supabase SQL-editor. Opnieuw draaien kan geen kwaad.


drop function if exists public.save_sitter_profile(text[], text, numeric, boolean);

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
  select * into v from invites where token = p_token for update;
  if v.id is null or v.used_at is not null or v.expires_at < now() then
    raise exception 'Deze uitnodiging is niet (meer) geldig.';
  end if;
  if p_street_name is not null then p_street_id := coalesce(street_for(p_street_name), p_street_id); end if;
  if not exists (select 1 from streets where id = p_street_id and active) then
    raise exception 'Kies een straat uit de lijst.';
  end if;
  v_age := extract(year from age(current_date, p_birthdate))::int;
  if v_age < 12 then raise exception 'Je moet minstens 12 jaar zijn.'; end if;
  -- 12–15: alleen via een uitnodiging van een ouder/verzorger, die het account goedkeurt.
  -- 16–17: maken en beheren hun account zelf. Een ouder koppelen mag, maar hoeft niet. Oppas vragen kan vanaf 18.
  if v_age < 16 and (not v.for_minor or v.guardian_id is null) then
    raise exception 'Tieners van 12 tot 16 melden zich aan via een uitnodiging van hun ouder/verzorger.';
  end if;
  if v_age < 16 then v_status := 'pending'; end if;
  if v_age < 18 then
    p_is_parent := false;
    p_is_sitter := true;
  end if;
  if not (p_is_parent or p_is_sitter) then raise exception 'Kies minstens één rol.'; end if;
  if p_is_parent then perform require_area(p_postcode, p_street_id); end if;

  v_household := v.household_id;
  if v_household is null then
    insert into households(label) values (v.label) returning id into v_household;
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
  update invites set used_at = now(), used_by = v_uid where id = v.id;
  return jsonb_build_object('id', v_uid, 'status', v_status);
end $$;

create or replace function public.save_sitter_profile(
  p_tags text[], p_text text, p_rate numeric
) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Log eerst in.'; end if;
  insert into sitter_profiles(user_id, experience_tags, experience_text, hourly_rate)
    values (v_uid, coalesce(p_tags, '{}'), coalesce(p_text, ''), coalesce(p_rate, 0))
  on conflict (user_id) do update set experience_tags = excluded.experience_tags,
    experience_text = excluded.experience_text, hourly_rate = excluded.hourly_rate;
end $$;

-- Openbaar oppasprofiel zoals andere leden het zien (geen achternaam, geen contact).
create or replace function public.public_sitter(p_user uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'first_name', p.first_name, 'street', s.name, 'photo_url', face(p.id),
    'age', member_age(p.id), 'is_minor', member_age(p.id) < 18,
    'experience_tags', to_jsonb(sp.experience_tags), 'experience_text', sp.experience_text,
    'hourly_rate', sp.hourly_rate)
  from profiles p join streets s on s.id = p.street_id
  left join sitter_profiles sp on sp.user_id = p.id
  where p.id = p_user
$$;

create or replace function public.admin_set_status(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  if p_user = auth.uid() then raise exception 'Je kunt jezelf niet pauzeren.'; end if;
  if p_status = 'paused' then
    update profiles set status = 'paused' where id = p_user;
  elsif p_status = 'active' then
    update profiles set status = case
        when member_age(p_user) < 16 and not exists (
          select 1 from guardian_links where minor_id = p_user and approved_at is not null) then 'pending'
        else 'active' end
      where id = p_user;
  else
    raise exception 'Ongeldige status.';
  end if;
end $$;

-- Inzicht per oppas voor de beheerder (staat in de privacyverklaring).
create or replace function public.admin_sitter_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return (select coalesce(jsonb_agg(x order by (x->>'confirmed')::int desc, x->>'first_name'), '[]') from (
    select jsonb_build_object(
      'id', p.id, 'first_name', p.first_name, 'photo_url', face(p.id), 'age', member_age(p.id), 'status', p.status,
      'street', (select name from streets where id = p.street_id),
      'hourly_rate', sp.hourly_rate,
      'asked', (select count(*) from request_matches m where m.sitter_id = p.id),
      'said_yes', (select count(distinct request_id) from responses x where x.sitter_id = p.id and x.answer = 'interesse'),
      'said_no', (select count(distinct request_id) from responses x where x.sitter_id = p.id and x.answer = 'afgewezen'),
      'no_answer', (select count(*) from request_matches m where m.sitter_id = p.id
                    and not exists (select 1 from responses x where x.request_id = m.request_id and x.sitter_id = p.id)),
      'chosen', (select count(*) from bookings b where b.sitter_id = p.id),
      'confirmed', (select count(*) from bookings b where b.sitter_id = p.id and b.status in ('bevestigd', 'afgerond')),
      'done', (select count(*) from bookings b where b.sitter_id = p.id and b.status = 'afgerond'),
      'cancelled_by_sitter', (select count(*) from bookings b where b.sitter_id = p.id and b.status = 'geannuleerd'
                              and (b.cancelled_by = p.id or is_guardian_of_x(p.id, b.cancelled_by))),
      'declined_proposals', (select count(*) from bookings b where b.sitter_id = p.id and b.status = 'geannuleerd'
                             and b.confirmed_at is null and b.cancelled_by = p.id),
      'median_response_min', (select round(percentile_cont(0.5) within group (order by extract(epoch from (x.created_at - m.notified_at)) / 60)::numeric)
                              from (select request_id, min(created_at) created_at from responses where sitter_id = p.id group by request_id) x
                              join request_matches m on m.request_id = x.request_id and m.sitter_id = p.id
                              where m.notified_at is not null and x.created_at >= m.notified_at),
      'feedback_yes', (select count(*) from private_feedback f where f.sitter_id = p.id and f.would_ask_again),
      'feedback_no', (select count(*) from private_feedback f where f.sitter_id = p.id and not f.would_ask_again),
      'reports', (select count(*) from reports r where r.target_user_id = p.id),
      'last_booking', (select max(o.date) from bookings b join request_occurrences o on o.id = b.occurrence_id
                       where b.sitter_id = p.id and b.status in ('bevestigd', 'afgerond'))) x
    from profiles p left join sitter_profiles sp on sp.user_id = p.id
    where p.is_sitter) t);
end $$;

alter table public.sitter_profiles drop column if exists vog_self_declared;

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
  public.save_sitter_profile(text[], text, numeric), public.set_contact_channels(text[]),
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
