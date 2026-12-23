-- Update 13: eerst je vaste oppassers vragen, het oppasbriefje, "vaker gevraagd in de wijk" en vrije avonden van oppassers.

-- ---------------------------------------------------------------- tabellen

-- Wanneer de automatische ronde (cron) voor het laatst draaide. Zonder die ronde houden we geen verzoeken vast.
alter table public.app_settings add column if not exists cron_last_at timestamptz;

-- Eerst de vaste oppassers (of één bepaalde oppas), daarna vanzelf de rest.
alter table public.requests add column if not exists regulars_minutes int check (regulars_minutes between 15 and 1440);
alter table public.requests add column if not exists regulars_until timestamptz;
alter table public.requests add column if not exists first_sitter_id uuid references public.profiles(id) on delete set null;

-- Tonen hoeveel gezinnen een oppas vaker vroegen; de oppas kan het uitzetten.
alter table public.sitter_profiles add column if not exists show_repeat boolean not null default true;

-- Oppasbriefje: één per huishouden, geschreven door de ouder.
create table public.sitter_notes (
  household_id uuid primary key references public.households(id) on delete cascade,
  bedtime text not null default '',
  food text not null default '',
  house text not null default '',
  emergency text not null default '',
  doctor text not null default '',
  -- Gezondheid (allergieën, medicijnen): vrijwillig, alleen met toestemming, wordt na een jaar vanzelf gewist.
  health text not null default '',
  other text not null default '',
  updated_at timestamptz not null default now()
);

-- "Zaterdag kan ik": een oppas geeft zelf een vrij moment door.
create table public.sitter_offers (
  id uuid primary key default gen_random_uuid(),
  sitter_id uuid not null references public.profiles(id) on delete cascade,
  date date not null,
  start_time time not null,
  end_time time not null, -- eindtijd <= begintijd betekent: tot na middernacht
  created_at timestamptz not null default now(),
  unique (sitter_id, date)
);

alter table public.sitter_notes enable row level security;
alter table public.sitter_offers enable row level security;
revoke all on public.sitter_notes, public.sitter_offers from anon;
revoke insert, update, delete, truncate on public.sitter_notes, public.sitter_offers from authenticated;
-- Alleen de ouders van het huishouden zelf. De oppas leest het via read_sitter_note; de beheerder niet.
create policy notes_read on public.sitter_notes for select to authenticated using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.is_parent and p.household_id = sitter_notes.household_id)
);
create policy offers_read on public.sitter_offers for select to authenticated
  using (sitter_id = auth.uid() or is_guardian_of(sitter_id));

-- ---------------------------------------------------------------- nieuwe functies

-- Oppassers die al bij dit huishouden waren, behalve als de ouder de laatste keer "liever niet" zei.
create or replace function public.regular_sitters(p_household uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct b.sitter_id from bookings b join requests r on r.id = b.request_id
  where r.household_id = p_household and b.status = 'afgerond'
    and (select f.would_ask_again from private_feedback f join profiles p on p.id = f.parent_id
         where f.sitter_id = b.sitter_id and p.household_id = p_household
         order by f.created_at desc limit 1) is distinct from false
$$;

create or replace function public.my_regulars() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := require_member();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'first_name', p.first_name, 'photo_url', face(p.id)) order by p.first_name), '[]')
    from profiles p
    where p.id in (select regular_sitters((select household_id from profiles where id = v_uid)))
      and p.is_sitter and p.status = 'active' and not coalesce(p.away_until > now(), false));
end $$;

-- De ouder wil niet langer wachten: vraag nu ook de rest.
create or replace function public.open_to_all(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member();
begin
  update requests set regulars_until = null, regulars_minutes = null, first_sitter_id = null
    where id = p_request and parent_id = v_uid and status = 'open' and regulars_until is not null;
  if found then perform emit('request_open_all', jsonb_build_object('request_id', p_request)); end if;
end $$;

-- Zet de wachttijd (of haal hem weg met null, dan gaat het verzoek meteen naar iedereen).
create or replace function public.svc_hold_request(p_request uuid, p_until timestamptz) returns void
language sql security definer set search_path = public as $$
  update requests set regulars_until = p_until,
    regulars_minutes = case when p_until is not null then regulars_minutes end,
    first_sitter_id = case when p_until is not null then first_sitter_id end
  where id = p_request
$$;

-- Verzoeken die nu naar de rest mogen: iedereen die eerst gevraagd is kan niet, of de wachttijd is om
-- en er is nog een datum waarop niemand van hen kan.
create or replace function public.svc_release_requests(p_now timestamptz) returns jsonb
language sql security definer set search_path = public as $$
  with x as (
    update requests r set regulars_until = null, regulars_minutes = null, first_sitter_id = null
    where r.status = 'open' and r.regulars_until is not null and (
      not exists (select 1 from request_matches m where m.request_id = r.id and not exists (
        select 1 from responses a where a.request_id = r.id and a.sitter_id = m.sitter_id and a.answer = 'afgewezen'))
      or (r.regulars_until <= p_now and exists (
        select 1 from request_occurrences o where o.request_id = r.id and o.status = 'open' and not exists (
          select 1 from responses a join request_matches m on m.request_id = a.request_id and m.sitter_id = a.sitter_id
          where a.request_id = r.id and a.answer = 'interesse' and o.id = any(m.fit_occurrence_ids)
            and (a.occurrence_id is null or a.occurrence_id = o.id)
            and not exists (select 1 from bookings b where b.occurrence_id = o.id and b.sitter_id = a.sitter_id and b.status = 'geannuleerd')))))
    returning r.id)
  select coalesce(jsonb_agg(id), '[]') from x
$$;

-- Hoeveel gezinnen deze oppas vaker dan één keer vroegen (geteld op afgeronde afspraken uit verschillende verzoeken).
create or replace function public.repeat_count(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from (
    select r.household_id from bookings b join requests r on r.id = b.request_id
    where b.sitter_id = p_user and b.status = 'afgerond'
    group by r.household_id having count(distinct r.id) >= 2) x
$$;

-- Wat anderen zien: pas vanaf drie gezinnen, zodat het niet te herleiden is, en alleen als de oppas het aan heeft staan.
create or replace function public.repeat_families(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when repeat_count(p_user) >= 3
    and (select show_repeat from sitter_profiles where user_id = p_user) then repeat_count(p_user) end
$$;

create or replace function public.my_repeat_count() returns int
language sql stable security definer set search_path = public as $$ select repeat_count(auth.uid()) $$;

create or replace function public.set_show_repeat(p_show boolean) returns void
language sql security definer set search_path = public as $$
  update sitter_profiles set show_repeat = coalesce(p_show, true) where user_id = auth.uid()
$$;

create or replace function public.my_sitter_note() returns jsonb
language sql stable security invoker set search_path = public as $$
  select to_jsonb(n) - 'household_id' from sitter_notes n
  where n.household_id = (select household_id from profiles where id = auth.uid())
$$;

-- Opslaan van het briefje. Alles leeg = briefje weg.
create or replace function public.save_sitter_note(p_note jsonb, p_health_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_house uuid; k text; n sitter_notes;
begin
  select household_id into v_house from profiles where id = v_uid and is_parent;
  if v_house is null then raise exception 'Alleen ouders kunnen een oppasbriefje maken.'; end if;
  foreach k in array array['bedtime', 'food', 'house', 'emergency', 'doctor', 'health', 'other'] loop
    if length(coalesce(p_note->>k, '')) > 600 then raise exception 'Houd het kort: hooguit 600 tekens per onderdeel.'; end if;
  end loop;
  n.bedtime := trim(coalesce(p_note->>'bedtime', '')); n.food := trim(coalesce(p_note->>'food', ''));
  n.house := trim(coalesce(p_note->>'house', '')); n.emergency := trim(coalesce(p_note->>'emergency', ''));
  n.doctor := trim(coalesce(p_note->>'doctor', '')); n.health := trim(coalesce(p_note->>'health', ''));
  n.other := trim(coalesce(p_note->>'other', ''));
  if n.health <> '' and not coalesce(p_health_ok, false) then
    raise exception 'Vink aan dat de app de gezondheidsinformatie mag bewaren, of laat dat vak leeg.';
  end if;
  if n.bedtime || n.food || n.house || n.emergency || n.doctor || n.health || n.other = '' then
    delete from sitter_notes where household_id = v_house;
    return;
  end if;
  insert into sitter_notes(household_id, bedtime, food, house, emergency, doctor, health, other)
    values (v_house, n.bedtime, n.food, n.house, n.emergency, n.doctor, n.health, n.other)
  on conflict (household_id) do update set bedtime = excluded.bedtime, food = excluded.food, house = excluded.house,
    emergency = excluded.emergency, doctor = excluded.doctor, health = excluded.health, other = excluded.other, updated_at = now();
end $$;

-- De oppas leest het briefje alleen bij een eigen bevestigde afspraak, als het contact open is, tot 12 uur na afloop
-- (dezelfde regel als de chat).
create or replace function public.read_sitter_note(p_booking uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(n) - 'household_id' from bookings b
  join requests r on r.id = b.request_id join sitter_notes n on n.household_id = r.household_id
  where b.id = p_booking and b.sitter_id = auth.uid() and b.status in ('bevestigd', 'afgerond')
    and chat_open(b.request_id, b.sitter_id)
$$;

-- Of er bij deze afspraak een briefje is: voor de ouder of het is ingevuld, voor de oppas of het nu te lezen is.
create or replace function public.has_sitter_note(p_booking uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select read_sitter_note(p_booking) is not null or exists (
    select 1 from bookings b join requests r on r.id = b.request_id join sitter_notes n on n.household_id = r.household_id
    where b.id = p_booking and b.parent_id = auth.uid())
$$;

create or replace function public.my_offers() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(o) - 'sitter_id' order by o.date), '[]') from sitter_offers o
  where o.sitter_id = auth.uid() and upper(slot_range(o.date, o.start_time, o.end_time)) > now()
$$;

-- Een vrij moment doorgeven. Eén per dag; opnieuw doorgeven past het aan. De eindtijden van een tiener gelden ook hier.
create or replace function public.add_offer(p_date date, p_start time, p_end time) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_max time; v_legal time; v_new boolean;
begin
  if not (select is_sitter from profiles where id = v_uid) then raise exception 'Alleen oppassers kunnen een vrij moment doorgeven.'; end if;
  if p_start = p_end then raise exception 'Begin- en eindtijd zijn gelijk.'; end if;
  if lower(slot_range(p_date, p_start, p_end)) <= now() then raise exception 'Dit moment is al begonnen. Kies een later moment.'; end if;
  if p_date > current_date + 28 then raise exception 'Kies een dag in de komende vier weken.'; end if;
  if exists (select 1 from availability_exceptions where user_id = v_uid and p_date between start_date and end_date) then
    raise exception 'Je hebt op deze dag afwezigheid ingevuld. Haal die eerst weg.';
  end if;
  if member_age(v_uid, p_date) < 13 then raise exception 'Oppassen kan vanaf 13 jaar.'; end if;
  -- Onder de 16 gelden de wettelijke werktijden: 07:00 tot 19:00, in het weekend tot 20:00 (net als in matching.ts).
  if member_age(v_uid, p_date) < 16 then
    v_legal := case when extract(isodow from p_date) >= 6 then time '20:00' else time '19:00' end;
    if p_start < time '07:00' or p_end <= p_start or p_end > v_legal then
      raise exception 'Onder de 16 mag je op deze dag oppassen tussen 07:00 en %.', to_char(v_legal, 'HH24:MI');
    end if;
  end if;
  if member_age(v_uid, p_date) < 18 then
    select min(case when extract(isodow from p_date) in (5, 6) then max_end_weekend else max_end_weekday end) into v_max
      from guardian_links where minor_id = v_uid and approved_at is not null;
    -- Een maximum vóór 06:00 betekent na middernacht.
    if v_max is not null and (p_end - time '00:00' + case when p_end <= p_start then interval '24 hours' else interval '0' end
        > v_max - time '00:00' + case when v_max < time '06:00' then interval '24 hours' else interval '0' end) then
      raise exception 'Je ouder heeft ingesteld dat je op deze dag tot % mag oppassen.', to_char(v_max, 'HH24:MI');
    end if;
  end if;
  v_new := not exists (select 1 from sitter_offers where sitter_id = v_uid and date = p_date);
  insert into sitter_offers(sitter_id, date, start_time, end_time) values (v_uid, p_date, p_start, p_end)
    on conflict (sitter_id, date) do update set start_time = excluded.start_time, end_time = excluded.end_time;
  -- De ouder van een tiener kijkt mee.
  if v_new and exists (select 1 from guardian_links where minor_id = v_uid) and member_age(v_uid) < 18 then
    perform emit('offer_added', jsonb_build_object('sitter_id', v_uid, 'date', p_date, 'start_time', p_start, 'end_time', p_end));
  end if;
end $$;

create or replace function public.delete_offer(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from sitter_offers where id = p_id and sitter_id = auth.uid()
$$;

-- Vrije momenten van oppassers, voor ouders. Niet meer te zien zodra de oppas dan al een afspraak heeft.
create or replace function public.open_offers() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_house uuid;
begin
  select household_id into v_house from profiles where id = v_uid and is_parent;
  if v_house is null then return '[]'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'date', o.date, 'start_time', o.start_time,
      'end_time', o.end_time, 'sitter', public_sitter(p.id)) order by o.date, o.start_time, p.first_name), '[]')
    from sitter_offers o join profiles p on p.id = o.sitter_id
    where p.is_sitter and p.status = 'active' and not coalesce(p.away_until > now(), false) and p.household_id <> v_house
      and lower(slot_range(o.date, o.start_time, o.end_time)) > now()
      and not exists (select 1 from availability_exceptions e where e.user_id = p.id and o.date between e.start_date and e.end_date)
      and not exists (select 1 from bookings b join request_occurrences bo on bo.id = b.occurrence_id join requests r on r.id = b.request_id
        where b.sitter_id = p.id and b.status in ('voorgesteld', 'bevestigd')
          and slot_range(bo.date, r.start_time, r.end_time) && slot_range(o.date, o.start_time, o.end_time)));
end $$;

-- ---------------------------------------------------------------- aangepaste functies

drop function if exists public.create_request(text, date, date, time, time, numeric, boolean, int, int[], int, text, boolean, int, text[]);

create or replace function public.create_request(
  p_kind text, p_start_date date, p_series_end_date date, p_start_time time, p_end_time time,
  p_budget numeric, p_allow_over_budget boolean, p_children_count int, p_children_ages int[],
  p_min_age int, p_note text, p_is_urgent boolean, p_escalate_after int, p_tasks text[] default '{}',
  p_first_minutes int default null, p_first_sitter uuid default null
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
  if has_contact_info(p_note) then raise exception 'Zet geen telefoonnummer of e-mailadres in de notitie. Contact gaat via de afspraak.'; end if;
  p_tasks := clean_tasks(p_tasks);
  if 'medicijnen' = any(p_tasks) then p_min_age := greatest(coalesce(p_min_age, 12), 18); end if;
  if p_kind = 'wekelijks' and (p_series_end_date is null or p_series_end_date < p_start_date
                               or p_series_end_date > p_start_date + 182) then
    raise exception 'Een wekelijkse reeks duurt maximaal een half jaar.';
  end if;
  insert into requests(parent_id, household_id, kind, start_date, series_end_date, start_time, end_time,
      budget_per_hour, allow_over_budget, children_count, children_ages, min_sitter_age, note,
      is_urgent, escalate_after_minutes, tasks, regulars_minutes, first_sitter_id)
    values (v_uid, (select household_id from profiles where id = v_uid), p_kind, p_start_date,
      case when p_kind = 'wekelijks' then p_series_end_date end, p_start_time, p_end_time,
      p_budget, coalesce(p_allow_over_budget, false), coalesce(p_children_count, 1),
      coalesce(p_children_ages, '{}'), greatest(13, coalesce(p_min_age, 13)), coalesce(p_note, ''),
      coalesce(p_is_urgent, false), coalesce(p_escalate_after, 60), p_tasks,
      case when p_first_minutes is not null then least(greatest(p_first_minutes, 15), 1440) end,
      case when p_first_minutes is not null then (select id from profiles where id = p_first_sitter and is_sitter and status = 'active') end)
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

create or replace function public.public_sitter(p_user uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'first_name', p.first_name, 'street', s.name, 'photo_url', face(p.id),
    'age', member_age(p.id), 'is_minor', member_age(p.id) < 18,
    'experience_tags', to_jsonb(sp.experience_tags), 'experience_text', sp.experience_text,
    'hourly_rate', sp.hourly_rate, 'repeat_families', repeat_families(p.id))
  from profiles p join streets s on s.id = p.street_id
  left join sitter_profiles sp on sp.user_id = p.id
  where p.id = p_user
$$;

create or replace function public.get_request(p_request uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_uid uuid := auth.uid(); r requests; v_is_owner boolean;
begin
  select * into r from requests where id = p_request; -- RLS bepaalt of je hem ziet
  if r.id is null then return null; end if;
  v_is_owner := r.parent_id = v_uid;
  return jsonb_build_object(
    'request', to_jsonb(r) || jsonb_build_object(
        'parent_first_name', (select first_name from profiles where id = r.parent_id),
        'parent_photo_url', face(r.parent_id),
        'street', (select s.name from profiles p join streets s on s.id = p.street_id where p.id = r.parent_id)),
    'is_owner', v_is_owner,
    'occurrences', coalesce((select jsonb_agg(to_jsonb(o) order by o.date)
                             from request_occurrences o where o.request_id = r.id), '[]'),
    'my_match', (select to_jsonb(m) from request_matches m where m.request_id = r.id and m.sitter_id = v_uid),
    'my_responses', coalesce((select jsonb_agg(to_jsonb(x)) from responses x
                              where x.request_id = r.id and x.sitter_id = v_uid), '[]'),
    'my_bookings', coalesce((select jsonb_agg(to_jsonb(b)) from bookings b
                             where b.request_id = r.id and b.sitter_id = v_uid), '[]'),
    'watching', coalesce((select jsonb_agg(jsonb_build_object(
        'minor_id', g.minor_id, 'first_name', cp.first_name,
        'answer', (select x.answer from responses x where x.request_id = r.id and x.sitter_id = g.minor_id
                   order by x.created_at desc limit 1),
        'proposed', exists (select 1 from bookings b where b.request_id = r.id and b.sitter_id = g.minor_id and b.status = 'voorgesteld'),
        'confirmed', exists (select 1 from bookings b where b.request_id = r.id and b.sitter_id = g.minor_id and b.status = 'bevestigd')))
      from guardian_links g join profiles cp on cp.id = g.minor_id
      where g.guardian_id = v_uid and (
        exists (select 1 from request_matches m where m.request_id = r.id and m.sitter_id = g.minor_id)
        or exists (select 1 from bookings b where b.request_id = r.id and b.sitter_id = g.minor_id))), '[]'),
    'responses', case when v_is_owner then coalesce((
        select jsonb_agg(jsonb_build_object(
          'sitter', public_sitter(x.sitter_id),
          'answer', x.answer, 'occurrence_id', x.occurrence_id, 'created_at', x.created_at,
          'fit_occurrence_ids', to_jsonb(m.fit_occurrence_ids), 'total_count', m.total_count,
          'over_budget', m.over_budget)
          order by coalesce(m.over_budget, false), cardinality(m.fit_occurrence_ids) desc nulls last, x.created_at)
        from responses x left join request_matches m on m.request_id = x.request_id and m.sitter_id = x.sitter_id
        where x.request_id = r.id), '[]') end,
    'matched_count', case when v_is_owner then (select count(*) from request_matches where request_id = r.id) end,
    -- Zolang het verzoek alleen bij de vaste oppassers ligt: wie dat zijn.
    'first_asked', case when v_is_owner and r.regulars_until is not null then (select coalesce(jsonb_agg(p.first_name order by p.first_name), '[]')
        from request_matches m join profiles p on p.id = m.sitter_id where m.request_id = r.id) end,
    'boost', case when v_is_owner then (select jsonb_build_object('created_at', created_at, 'reached', reached)
                                         from request_boosts where request_id = r.id) end,
    'bookings', case when v_is_owner then coalesce((
        select jsonb_agg(to_jsonb(b) || jsonb_build_object('sitter_first_name', sp.first_name) order by b.proposed_at)
        from bookings b join profiles sp on sp.id = b.sitter_id where b.request_id = r.id), '[]') end);
end $$;

create or replace function public.my_bookings() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'status', b.status, 'request_id', b.request_id, 'occurrence_id', b.occurrence_id,
      'date', o.date, 'start_time', r.start_time, 'end_time', r.end_time,
      'children_count', r.children_count, 'children_ages', to_jsonb(r.children_ages), 'note', r.note,
      'role', case when b.parent_id = auth.uid() then 'ouder' when b.sitter_id = auth.uid() then 'oppas' else 'meekijker' end,
      'has_feedback', feedback_given(b.id), 'has_note', has_sitter_note(b.id),
      'unlocked', contact_open(b.request_id),
      'chat_open', chat_open(b.request_id, b.sitter_id),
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
        'offers', (select coalesce(jsonb_agg(jsonb_build_object('date', f.date, 'start_time', f.start_time, 'end_time', f.end_time)), '[]')
                   from sitter_offers f where f.sitter_id = p.id and f.date between r.start_date - 1 and coalesce(r.series_end_date, r.start_date) + 1),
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
    -- Wie eerst gevraagd wordt: de oppas die de ouder aantikte, anders de vaste oppassers van dit huishouden.
    'first_sitters', case when r.first_sitter_id is not null then jsonb_build_array(r.first_sitter_id)
      else (select coalesce(jsonb_agg(x), '[]') from regular_sitters(r.household_id) x) end,
    'cron_ok', (select coalesce(cron_last_at > now() - interval '30 minutes', false) from app_settings),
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

create or replace function public.svc_cron_work(p_now timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_local timestamp := p_now at time zone 'Europe/Amsterdam'; v_hour int; v_rem jsonb; v_fb jsonb;
begin
  select reminder_hour into v_hour from app_settings;
  -- Herinnering: voor afspraken van morgen, vanaf het herinneringsuur vandaag (of later als er nu pas geboekt is).
  with x as (
    update bookings b set reminder_sent_at = p_now
    from request_occurrences o, requests r
    where o.id = b.occurrence_id and r.id = b.request_id and b.status = 'bevestigd' and b.reminder_sent_at is null
      and o.date = (v_local::date + 1) and extract(hour from v_local) >= v_hour
    returning b.id, b.parent_id, b.sitter_id, o.date, r.start_time, r.end_time)
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v_rem from x;
  -- Afgelopen afspraken afronden en de ouder om privé feedback vragen.
  with y as (
    update bookings b set status = 'afgerond', feedback_asked_at = p_now
    from request_occurrences o, requests r
    where o.id = b.occurrence_id and r.id = b.request_id and b.status = 'bevestigd'
      and upper(slot_range(o.date, r.start_time, r.end_time)) <= p_now
    returning b.id, b.parent_id, b.sitter_id, o.date)
  select coalesce(jsonb_agg(to_jsonb(y)), '[]') into v_fb from y;
  -- Chats verdwijnen 12 uur na het oppassen.
  delete from chat_messages where expires_at <= p_now;
  -- Oude vrije momenten weg; gezondheidsinformatie in een oppasbriefje bewaren we hooguit een jaar na de laatste wijziging.
  delete from sitter_offers where date < v_local::date - 1;
  update sitter_notes set health = '' where health <> '' and updated_at < p_now - interval '1 year';
  update app_settings set cron_last_at = p_now where true;
  return jsonb_build_object('reminders', v_rem, 'feedback', v_fb,
    'names', (select coalesce(jsonb_object_agg(id, first_name), '{}') from profiles));
end $$;

create or replace function public.export_my_data() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'export_gemaakt', now(),
    'profiel', get_me(),
    'beschikbaarheid', get_availability(null),
    'verzoeken', my_requests(),
    'afspraken', my_bookings(),
    'oppasbriefje', my_sitter_note(),
    'vrije_momenten', my_offers(),
    'reacties', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from responses x where sitter_id = auth.uid()),
    'meldingen', my_notifications(),
    'mijn_meldingen_aan_beheer', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from reports r where reporter_id = auth.uid()))
$$;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); b record;
begin
  if v_uid is null then raise exception 'Log eerst in.'; end if;
  for b in update bookings set status = 'geannuleerd', cancelled_at = now(), cancel_reason = 'Account verwijderd'
           where (parent_id = v_uid or sitter_id = v_uid) and status in ('voorgesteld', 'bevestigd') returning id, occurrence_id, request_id loop
    update request_occurrences set status = 'open' where id = b.occurrence_id and status = 'ingevuld';
  end loop;
  delete from reports where reporter_id = v_uid;
  delete from profiles where id = v_uid; -- cascade: privégegevens, regels, verzoeken, boekingen, logs
  delete from sitter_notes n where not exists (select 1 from profiles p where p.household_id = n.household_id and p.is_parent);
  delete from households h where not exists (select 1 from profiles p where p.household_id = h.id)
    and not exists (select 1 from invites i where i.household_id = h.id and i.used_at is null);
end $$;

-- ---------------------------------------------------------------- rechten

revoke execute on function public.regular_sitters(uuid), public.repeat_count(uuid), public.svc_hold_request(uuid, timestamptz),
  public.svc_release_requests(timestamptz),
  public.create_request(text, date, date, time, time, numeric, boolean, int, int[], int, text, boolean, int, text[], int, uuid),
  public.my_regulars(), public.open_to_all(uuid), public.repeat_families(uuid), public.my_repeat_count(), public.set_show_repeat(boolean),
  public.my_sitter_note(), public.save_sitter_note(jsonb, boolean), public.read_sitter_note(uuid), public.has_sitter_note(uuid),
  public.my_offers(), public.add_offer(date, time, time), public.delete_offer(uuid), public.open_offers()
from public, anon, authenticated;
grant execute on function
  public.create_request(text, date, date, time, time, numeric, boolean, int, int[], int, text, boolean, int, text[], int, uuid),
  public.my_regulars(), public.open_to_all(uuid), public.repeat_families(uuid), public.my_repeat_count(), public.set_show_repeat(boolean),
  public.my_sitter_note(), public.save_sitter_note(jsonb, boolean), public.read_sitter_note(uuid), public.has_sitter_note(uuid),
  public.my_offers(), public.add_offer(date, time, time), public.delete_offer(uuid), public.open_offers()
to authenticated;
grant execute on all functions in schema public to service_role;
