-- Oppassen in de Bouvy Wijk, update 3 (21 dec 2026).
-- Adres via postcode + huisnummer, en een lijst met postcodes van de wijk.
-- Wie oppas vraagt, moet op zo'n postcode wonen; oppassers mogen overal wonen.
-- Eén keer draaien in de Supabase SQL-editor. Opnieuw draaien kan geen kwaad.

alter table public.user_address add column if not exists postcode text not null default '';

create table if not exists public.allowed_postcodes (
  code text primary key check (code ~ '^[0-9]{4}([A-Z]{2})?$'),
  created_at timestamptz not null default now()
);
alter table public.allowed_postcodes enable row level security;
revoke all on public.allowed_postcodes from anon, authenticated;

-- Postcodes van de 11 straten (opgezocht in de BAG via PDOK). Aan te passen onder Beheer.
insert into public.allowed_postcodes (code) values
  ('1398AA'), ('1398AB'), ('1398AC'), ('1398AD'), ('1398AE'), ('1398AJ'), ('1398AK'), ('1398AL'), ('1398AM'), ('1398AN'), ('1398EA'), ('1398EB'), ('1398EC'), ('1398ED'), ('1398EE'), ('1398EG'), ('1398EJ'), ('1398EK'), ('1398PM'), ('1398VA'), ('1398VB'), ('1398XR')
on conflict do nothing;

drop function if exists public.accept_invite(text, text, text, date, text, text, uuid, text, boolean, boolean);
drop function if exists public.update_profile(text, text, text, text, uuid, text, boolean, boolean, text);


create or replace function public.norm_postcode(p text) returns text
language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '\s', '', 'g'))
$$;

create or replace function public.in_area(p_postcode text, p_street uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from allowed_postcodes) and norm_postcode(p_postcode) <> '' then
      exists (select 1 from allowed_postcodes a where norm_postcode(p_postcode) like a.code || '%')
    else not coalesce((select outside from streets where id = p_street), false)
  end
$$;

create or replace function public.check_postcode(p_postcode text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from allowed_postcodes)
      or exists (select 1 from allowed_postcodes a where norm_postcode(p_postcode) like a.code || '%')
$$;

create or replace function public.street_for(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; v_name text := trim(coalesce(p_name, ''));
begin
  if length(v_name) not between 2 and 80 then return null; end if;
  select id into v from streets where lower(name) = lower(v_name);
  if v is null then insert into streets(name) values (v_name) returning id into v; end if;
  return v;
end $$;

create or replace function public.require_area(p_postcode text, p_street uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if exists (select 1 from allowed_postcodes) and norm_postcode(p_postcode) = '' then
    raise exception 'Vul je postcode in.';
  end if;
  if not in_area(p_postcode, p_street) then
    raise exception 'Oppas vragen kan alleen als je in de wijk woont. Woon je erbuiten, kies dan alleen oppassen.';
  end if;
end $$;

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
  if v_age < 18 then
    if not v.for_minor or v.guardian_id is null then
      raise exception 'Tieners (12–17) melden zich aan via een uitnodiging van hun ouder/verzorger.';
    end if;
    v_status := 'pending';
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
  if v_age < 18 then
    insert into guardian_links(minor_id, guardian_id) values (v_uid, v.guardian_id);
    perform emit('minor_registered', jsonb_build_object('minor_id', v_uid, 'guardian_id', v.guardian_id));
  end if;
  update invites set used_at = now(), used_by = v_uid where id = v.id;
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
  if not (p_is_parent or p_is_sitter) then raise exception 'Kies minstens één rol.'; end if;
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
  if not in_area((select postcode from user_address where user_id = v_uid), (select street_id from profiles where id = v_uid)) then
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

create or replace function public.admin_save_postcode(p_code text, p_add boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v text := norm_postcode(p_code);
begin
  perform require_admin();
  if p_add then
    if v !~ '^[0-9]{4}([A-Z]{2})?$' then raise exception 'Gebruik 4 cijfers (1398) of een hele postcode (1398AB).'; end if;
    insert into allowed_postcodes(code) values (v) on conflict do nothing;
  else
    delete from allowed_postcodes where code = v;
  end if;
end $$;


revoke execute on function public.norm_postcode(text), public.in_area(text, uuid), public.street_for(text),
  public.require_area(text, uuid) from public, anon, authenticated;
grant execute on function
  public.accept_invite(text, text, text, date, text, text, uuid, text, boolean, boolean, text, text),
  public.update_profile(text, text, text, text, uuid, text, boolean, boolean, text, text, text),
  public.check_postcode(text), public.admin_save_postcode(text, boolean)
to authenticated;
grant execute on all functions in schema public to service_role;
