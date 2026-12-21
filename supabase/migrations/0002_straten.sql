-- Oppassen in de Bouvy Wijk, update 2 (21 dec 2026).
-- Straten van de wijk, en: wie oppas vraagt woont in de wijk; oppassers mogen erbuiten wonen.
-- Eén keer draaien in de Supabase SQL-editor. Opnieuw draaien kan geen kwaad.

alter table public.streets add column if not exists outside boolean not null default false;

insert into public.streets (name) values
  ('Herengracht'), ('Kerkstraat'), ('Kloosterstraat'), ('Naarderstraat'),
  ('Kazernestraat'), ('Ravelijnsplein'), ('Ravelijnspad'), ('Zuidpolderweg'),
  ('Kalkovens'), ('Het Hert'), ('Nooit Gedacht')
on conflict (name) do update set active = true;
insert into public.streets (name, outside) values ('Buiten de wijk', true)
on conflict (name) do update set outside = true, active = true;

-- De tijdelijke straat van de start kan niet meer gekozen worden.
update public.streets set active = false where name = 'Bouvy Wijk (straat volgt)';

create or replace function public.check_invite(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v invites;
begin
  select * into v from invites where token = p_token;
  if v.id is null or v.used_at is not null or v.expires_at < now() then
    return jsonb_build_object('valid', false);
  end if;
  return jsonb_build_object(
    'valid', true,
    'label', v.label,
    'for_minor', v.for_minor,
    'wijk', (select wijk_name from app_settings),
    'guardian_first_name', (select first_name from profiles where id = v.guardian_id),
    'streets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'outside', outside) order by outside, name)
                         from streets where active), '[]'::jsonb));
end $$;

create or replace function public.accept_invite(
  p_token text, p_first_name text, p_last_name text, p_birthdate date,
  p_phone text, p_email text, p_street_id uuid, p_house_number text,
  p_is_parent boolean, p_is_sitter boolean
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
  if not exists (select 1 from streets where id = p_street_id and active) then
    raise exception 'Kies een straat uit de lijst.';
  end if;
  v_age := extract(year from age(current_date, p_birthdate))::int;
  if v_age < 12 then raise exception 'Je moet minstens 12 jaar zijn.'; end if;
  if v_age < 18 then
    if not v.for_minor or v.guardian_id is null then
      raise exception 'Tieners (12–17) melden zich aan via een uitnodiging van hun ouder/verzorger.';
    end if;
    v_status := 'pending';
    p_is_parent := false;
    p_is_sitter := true;
  end if;
  if not (p_is_parent or p_is_sitter) then raise exception 'Kies minstens één rol.'; end if;
  if p_is_parent and (select outside from streets where id = p_street_id) then
    raise exception 'Oppas vragen kan alleen als je in de wijk woont. Woon je erbuiten, kies dan alleen oppassen.';
  end if;

  v_household := v.household_id;
  if v_household is null then
    insert into households(label) values (v.label) returning id into v_household;
  end if;

  insert into profiles(id, household_id, first_name, street_id, is_parent, is_sitter, status)
    values (v_uid, v_household, trim(p_first_name), p_street_id, p_is_parent, p_is_sitter, v_status);
  insert into user_private(user_id, last_name, phone, email)
    values (v_uid, trim(coalesce(p_last_name, '')), trim(coalesce(p_phone, '')), trim(coalesce(p_email, '')));
  insert into user_address(user_id, house_number) values (v_uid, trim(coalesce(p_house_number, '')));
  insert into user_birthdate(user_id, birthdate) values (v_uid, p_birthdate);
  if p_is_sitter then insert into sitter_profiles(user_id) values (v_uid); end if;
  if v_age < 18 then
    insert into guardian_links(minor_id, guardian_id) values (v_uid, v.guardian_id);
    perform emit('minor_registered', jsonb_build_object('minor_id', v_uid, 'guardian_id', v.guardian_id));
  end if;
  update invites set used_at = now(), used_by = v_uid where id = v.id;
  return jsonb_build_object('id', v_uid, 'status', v_status);
end $$;

create or replace function public.update_profile(
  p_first_name text, p_last_name text, p_phone text, p_email text,
  p_street_id uuid, p_house_number text, p_is_parent boolean, p_is_sitter boolean, p_photo_url text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_minor boolean;
begin
  if v_uid is null then raise exception 'Log eerst in.'; end if;
  v_minor := member_age(v_uid) < 18;
  if v_minor then p_is_parent := false; p_is_sitter := true; end if;
  if not (p_is_parent or p_is_sitter) then raise exception 'Kies minstens één rol.'; end if;
  if not exists (select 1 from streets where id = p_street_id) then raise exception 'Onbekende straat.'; end if;
  if p_is_parent and (select outside from streets where id = p_street_id) then
    raise exception 'Oppas vragen kan alleen als je in de wijk woont. Woon je erbuiten, kies dan alleen oppassen.';
  end if;
  update profiles set first_name = trim(p_first_name), street_id = p_street_id,
    is_parent = p_is_parent, is_sitter = p_is_sitter, photo_url = nullif(p_photo_url, '')
    where id = v_uid;
  update user_private set last_name = trim(p_last_name), phone = trim(p_phone), email = trim(p_email)
    where user_id = v_uid;
  update user_address set house_number = trim(p_house_number) where user_id = v_uid;
  if p_is_sitter then insert into sitter_profiles(user_id) values (v_uid) on conflict do nothing; end if;
end $$;

create or replace function public.list_streets() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'outside', outside) order by outside, name), '[]') from streets where active
$$;

create or replace function public.create_request(
  p_kind text, p_start_date date, p_series_end_date date, p_start_time time, p_end_time time,
  p_budget numeric, p_allow_over_budget boolean, p_children_count int, p_children_ages int[],
  p_min_age int, p_note text, p_is_urgent boolean, p_escalate_after int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_id uuid; d date; v_n int := 0;
begin
  if not (select is_parent from profiles where id = v_uid) then
    raise exception 'Alleen ouders kunnen een oppas vragen.';
  end if;
  if (select s.outside from profiles p join streets s on s.id = p.street_id where p.id = v_uid) then
    raise exception 'Oppas vragen kan alleen als je in de wijk woont. Woon je erbuiten, kies dan alleen oppassen.';
  end if;
  if p_start_date < current_date then raise exception 'Kies een datum vanaf vandaag.'; end if;
  if p_start_time = p_end_time then raise exception 'Begin- en eindtijd zijn gelijk.'; end if;
  if p_kind = 'wekelijks' and (p_series_end_date is null or p_series_end_date < p_start_date
                               or p_series_end_date > p_start_date + 182) then
    raise exception 'Een wekelijkse reeks duurt maximaal een half jaar.';
  end if;
  insert into requests(parent_id, household_id, kind, start_date, series_end_date, start_time, end_time,
      budget_per_hour, allow_over_budget, children_count, children_ages, min_sitter_age, note,
      is_urgent, escalate_after_minutes)
    values (v_uid, (select household_id from profiles where id = v_uid), p_kind, p_start_date,
      case when p_kind = 'wekelijks' then p_series_end_date end, p_start_time, p_end_time,
      p_budget, coalesce(p_allow_over_budget, false), coalesce(p_children_count, 1),
      coalesce(p_children_ages, '{}'), greatest(12, coalesce(p_min_age, 12)), coalesce(p_note, ''),
      coalesce(p_is_urgent, false), coalesce(p_escalate_after, 60))
    returning id into v_id;
  d := p_start_date;
  loop
    insert into request_occurrences(request_id, date) values (v_id, d);
    v_n := v_n + 1;
    exit when p_kind = 'eenmalig';
    d := d + 7;
    exit when d > p_series_end_date;
  end loop;
  perform emit('request_created', jsonb_build_object('request_id', v_id));
  return v_id;
end $$;
