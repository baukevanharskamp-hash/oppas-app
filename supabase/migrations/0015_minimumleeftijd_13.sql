-- Update 15: aanmelden als oppas kan vanaf 13 jaar (was 12). De wettelijke eindtijden onder de 16 staan in matching.ts.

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
  if v_age < 13 then raise exception 'Je moet minstens 13 jaar zijn.'; end if;
  -- 13–15: alleen via een uitnodiging van een ouder/verzorger, die het account goedkeurt.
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
