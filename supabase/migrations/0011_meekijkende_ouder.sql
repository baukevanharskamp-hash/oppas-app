-- 0011: account zonder rol mag (ouder van een oppasser die alleen meekijkt).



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
  return jsonb_build_object('id', v_uid, 'status', v_status);
end $$;

create or replace function public.update_profile(
  p_first_name text, p_last_name text, p_phone text, p_email text,
  p_street_id uuid, p_house_number text, p_is_parent boolean, p_is_sitter boolean, p_photo_url text,
  p_postcode text default null, p_street_name text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_minor boolean;
begin
  if v_uid is null then raise exception 'Log eerst in.'; end if;
  v_minor := member_age(v_uid) < 18;
  if v_minor then p_is_parent := false; p_is_sitter := true; end if;
  -- Geen rol mag: dan kijk je alleen mee met je kind (ouder van een oppasser).
  if p_street_name is not null then p_street_id := coalesce(street_for(p_street_name), p_street_id); end if;
  if not exists (select 1 from streets where id = p_street_id) then raise exception 'Onbekende straat.'; end if;
  -- Geen nieuwe postcode meegegeven: de bewaarde geldt.
  p_postcode := coalesce(p_postcode, (select postcode from user_address where user_id = v_uid), '');
  if p_is_parent then perform require_area(p_postcode, p_street_id); end if;
  update profiles set first_name = trim(p_first_name), street_id = p_street_id,
    is_parent = p_is_parent, is_sitter = p_is_sitter, photo_url = nullif(p_photo_url, '')
    where id = v_uid;
  update user_private set last_name = trim(p_last_name), phone = trim(p_phone), email = trim(p_email)
    where user_id = v_uid;
  update user_address set house_number = trim(p_house_number), postcode = norm_postcode(p_postcode) where user_id = v_uid;
  if p_is_sitter then insert into sitter_profiles(user_id) values (v_uid) on conflict do nothing; end if;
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
