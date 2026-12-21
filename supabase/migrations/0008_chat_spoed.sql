-- Oppassen in de Bouvy Wijk, update 8 (21 dec 2026). Draai eerst update 7.
-- Taken bij een verzoek, verzoek aanpassen, reacties één voor één, contact pas na afronden,
-- spoedoproep (EUR 2,50 via bunq.me), chat die 12 uur na het oppassen verdwijnt,
-- geen telefoonnummers of e-mail in vrije tekst.
-- Eén keer draaien in de Supabase SQL-editor. Opnieuw draaien kan geen kwaad.

alter table public.app_settings add column if not exists boost_eur numeric(5,2) not null default 2.50 check (boost_eur between 0 and 20);
alter table public.requests add column if not exists tasks text[] not null default '{}';

create table if not exists public.request_boosts (
  request_id uuid primary key references public.requests(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  code text not null unique check (code ~ '^[0-9]{5}$'),
  amount numeric(5,2) not null,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  reached int
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  sitter_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists chat_messages_pair on public.chat_messages (request_id, sitter_id, created_at);

alter table public.request_boosts enable row level security;
alter table public.chat_messages enable row level security;
revoke all on public.request_boosts, public.chat_messages from anon;
revoke insert, update, delete, truncate on public.request_boosts, public.chat_messages from authenticated;

drop function if exists public.create_request(text, date, date, time, time, numeric, boolean, int, int[], int, text, boolean, int);
drop function if exists public.admin_mark_fee(uuid, boolean);
drop function if exists public.admin_set_fee(numeric, text);

-- De kern van de privacy: contactgegevens van p_target zijn alleen zichtbaar
-- voor jezelf, je gekoppelde ouder/kind, of als er een bevestigde (of afgeronde)
-- boeking is tussen jullie. De gekoppelde ouder van een tiener-oppas telt mee.
-- Contact van een bevestigde afspraak gaat open zodra de ouder de afspraak afrondt (de bijdrage via bunq.me),
-- of meteen als de bijdrage uit staat. Afspraken van de beheerder zijn altijd open.
create or replace function public.contact_open(p_request uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (select fee_eur = 0 or bunq_me = '' from app_settings)
      or exists (select 1 from fee_requests where request_id = p_request and opened_at is not null)
      or exists (select 1 from requests r join profiles p on p.id = r.parent_id where r.id = p_request and p.is_admin)
$$;

-- Tot wanneer ouder en oppas kunnen chatten: 12 uur na het laatste oppasmoment, en pas als het contact open is.
create or replace function public.chat_until(p_request uuid, p_sitter uuid) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
begin
  return (select max(upper(slot_range(o.date, r.start_time, r.end_time))) + interval '12 hours'
  from bookings b join request_occurrences o on o.id = b.occurrence_id join requests r on r.id = b.request_id
  where b.request_id = p_request and b.sitter_id = p_sitter and b.status in ('bevestigd', 'afgerond'));
end $$;

create or replace function public.chat_open(p_request uuid, p_sitter uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(chat_until(p_request, p_sitter) > now(), false) and contact_open(p_request)
$$;

create or replace function public.can_see_contact(p_target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    p_target = auth.uid()
    or exists (select 1 from guardian_links g
               where (g.minor_id = p_target and g.guardian_id = auth.uid())
                  or (g.minor_id = auth.uid() and g.guardian_id = p_target))
    or exists (
      select 1 from bookings b
      where b.status in ('bevestigd', 'afgerond') and contact_open(b.request_id)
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
      where b.status in ('bevestigd', 'afgerond') and b.parent_id = p_target and contact_open(b.request_id)
        and (b.sitter_id = auth.uid() or exists (
              select 1 from guardian_links g
              where g.minor_id = b.sitter_id and g.guardian_id = auth.uid() and g.approved_at is not null))
    )
  )
$$;

create or replace function public.save_sitter_profile(
  p_tags text[], p_text text, p_rate numeric
) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Log eerst in.'; end if;
  if has_contact_info(p_text) then raise exception 'Zet geen telefoonnummer of e-mailadres in je profiel. Contact gaat via de afspraak.'; end if;
  insert into sitter_profiles(user_id, experience_tags, experience_text, hourly_rate)
    values (v_uid, coalesce(p_tags, '{}'), coalesce(p_text, ''), coalesce(p_rate, 0))
  on conflict (user_id) do update set experience_tags = excluded.experience_tags,
    experience_text = excluded.experience_text, hourly_rate = excluded.hourly_rate;
end $$;

-- Taken die een ouder bij een verzoek kan aanvinken. Medicijnen geven: alleen een oppas van 18+.
create or replace function public.request_tasks() returns text[]
language sql immutable as $$
  select array['eten','fles','luier','bad','bed','voorlezen','spelen','huiswerk','ophalen','brengen','huisdier','medicijnen']
$$;

-- Telefoonnummers en e-mailadressen horen niet in vrije tekst: contact loopt via de afspraak.
create or replace function public.has_contact_info(p text) returns boolean
language sql immutable as $$
  select coalesce(p, '') ~* '([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})'
      or regexp_replace(coalesce(p, ''), '[\s().-]', '', 'g') ~ '(\+31|0031|06|0[1-9][0-9])[0-9]{7,}'
$$;

create or replace function public.clean_tasks(p_tasks text[]) returns text[]
language sql immutable as $$
  select coalesce(array(select distinct t from unnest(coalesce(p_tasks, '{}')) t where t = any(request_tasks()) order by t), '{}')
$$;

create or replace function public.create_request(
  p_kind text, p_start_date date, p_series_end_date date, p_start_time time, p_end_time time,
  p_budget numeric, p_allow_over_budget boolean, p_children_count int, p_children_ages int[],
  p_min_age int, p_note text, p_is_urgent boolean, p_escalate_after int, p_tasks text[] default '{}'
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
      is_urgent, escalate_after_minutes, tasks)
    values (v_uid, (select household_id from profiles where id = v_uid), p_kind, p_start_date,
      case when p_kind = 'wekelijks' then p_series_end_date end, p_start_time, p_end_time,
      p_budget, coalesce(p_allow_over_budget, false), coalesce(p_children_count, 1),
      coalesce(p_children_ages, '{}'), greatest(12, coalesce(p_min_age, 12)), coalesce(p_note, ''),
      coalesce(p_is_urgent, false), coalesce(p_escalate_after, 60), p_tasks)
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

-- Verzoek aanpassen. Andere tijd: wie al reageerde, moet opnieuw reageren (de matching draait opnieuw).
-- Staat er al een bevestigde afspraak, dan kan de tijd niet meer veranderen (annuleren kan wel).
create or replace function public.update_request(
  p_request uuid, p_start_time time, p_end_time time, p_note text, p_tasks text[],
  p_children_count int, p_children_ages int[], p_budget numeric, p_allow_over_budget boolean, p_min_age int
) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); r requests; v_retime boolean; v_min int;
begin
  select * into r from requests where id = p_request for update;
  if r.parent_id is distinct from v_uid then raise exception 'Niet jouw verzoek.'; end if;
  if r.status <> 'open' then raise exception 'Dit verzoek staat niet meer open.'; end if;
  if p_start_time = p_end_time then raise exception 'Begin- en eindtijd zijn gelijk.'; end if;
  if has_contact_info(p_note) then raise exception 'Zet geen telefoonnummer of e-mailadres in de notitie. Contact gaat via de afspraak.'; end if;
  p_tasks := clean_tasks(p_tasks);
  v_min := greatest(12, coalesce(p_min_age, r.min_sitter_age));
  if 'medicijnen' = any(p_tasks) then v_min := greatest(v_min, 18); end if;
  v_retime := p_start_time is distinct from r.start_time or p_end_time is distinct from r.end_time
    or v_min > r.min_sitter_age or coalesce(p_budget, -1) < coalesce(r.budget_per_hour, -1);
  if v_retime and exists (select 1 from bookings where request_id = p_request and status in ('bevestigd', 'afgerond')) then
    raise exception 'Er staat al een afspraak. Annuleer die eerst als de tijd anders moet.';
  end if;
  update requests set start_time = p_start_time, end_time = p_end_time, note = coalesce(p_note, ''), tasks = p_tasks,
    children_count = coalesce(p_children_count, children_count), children_ages = coalesce(p_children_ages, children_ages),
    budget_per_hour = p_budget, allow_over_budget = coalesce(p_allow_over_budget, false), min_sitter_age = v_min
  where id = p_request;
  if v_retime then
    update bookings set status = 'geannuleerd', cancelled_at = now(), cancelled_by = v_uid, cancel_reason = 'Verzoek aangepast'
      where request_id = p_request and status = 'voorgesteld';
    delete from responses where request_id = p_request;
    update notification_log set status = 'overgeslagen', reason = 'verzoek aangepast'
      where request_id = p_request and status = 'gepland';
  end if;
  perform emit('request_changed', jsonb_build_object('request_id', p_request, 'retimed', v_retime,
    'previous', (select coalesce(jsonb_agg(sitter_id), '[]') from request_matches where request_id = p_request),
    'at', extract(epoch from now())::bigint));
  if v_retime then delete from request_matches where request_id = p_request; end if;
end $$;

-- Alles wat de ouder over één verzoek moet zien, of wat de oppas mag zien.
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
    'boost', case when v_is_owner then (select jsonb_build_object('created_at', created_at, 'reached', reached)
                                         from request_boosts where request_id = r.id) end,
    'bookings', case when v_is_owner then coalesce((
        select jsonb_agg(to_jsonb(b) || jsonb_build_object('sitter_first_name', sp.first_name) order by b.proposed_at)
        from bookings b join profiles sp on sp.id = b.sitter_id where b.request_id = r.id), '[]') end);
end $$;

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
  insert into fee_requests(request_id, user_id, code, amount)
    values (p_request, v_uid, new_fee_code(), v_set.fee_eur) on conflict do nothing;
  select * into v from fee_requests where request_id = p_request;
  return jsonb_build_object('amount', v.amount, 'bunq_me', v_set.bunq_me, 'code', v.code,
    'first_name', (select first_name from profiles where id = v_uid),
    'opened', v.opened_at is not null, 'paid', v.paid_at is not null);
end $$;

-- Korte code van 5 cijfers, uniek over bijdragen en spoedoproepen; staat in de omschrijving van de betaling.
create or replace function public.new_fee_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text;
begin
  loop
    c := (10000 + floor(random() * 90000))::int::text;
    exit when not exists (select 1 from fee_requests where code = c) and not exists (select 1 from request_boosts where code = c);
  end loop;
  return c;
end $$;

-- De ouder rondt af (tikt op betalen via bunq.me): vanaf nu zien ouder en oppas elkaars gegevens.
create or replace function public.fee_opened(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update fee_requests set opened_at = now() where request_id = p_request and user_id = auth.uid() and opened_at is null;
  if found then perform emit('contact_open', jsonb_build_object('request_id', p_request)); end if;
end $$;

-- Kan de ouder voor dit verzoek een spoedoproep doen? Geeft ook de betaalgegevens terug.
create or replace function public.boost_offer(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_set app_settings; r requests; b request_boosts;
begin
  select * into v_set from app_settings;
  select * into r from requests where id = p_request;
  if r.parent_id is distinct from v_uid or v_set.boost_eur = 0 or v_set.bunq_me = '' then return null; end if;
  select * into b from request_boosts where request_id = p_request;
  return jsonb_build_object('amount', v_set.boost_eur, 'bunq_me', v_set.bunq_me,
    'first_name', (select first_name from profiles where id = v_uid),
    'sent', b.request_id is not null, 'code', b.code, 'reached', b.reached,
    'available', b.request_id is null and r.status = 'open'
      and exists (select 1 from request_occurrences o where o.request_id = r.id and o.status = 'open' and o.date >= current_date));
end $$;

-- Spoedoproep: één bericht aan oppassers die buiten hun rooster vallen. Eén keer per verzoek.
create or replace function public.boost_request(p_request uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_offer jsonb := boost_offer(p_request); v_code text;
begin
  if v_offer is null or not (v_offer->>'available')::boolean then raise exception 'Een spoedoproep kan hier (niet meer).'; end if;
  v_code := new_fee_code();
  insert into request_boosts(request_id, user_id, code, amount) values (p_request, v_uid, v_code, (v_offer->>'amount')::numeric);
  perform emit('request_boost', jsonb_build_object('request_id', p_request));
  return boost_offer(p_request);
end $$;

create or replace function public.svc_boost_reached(p_request uuid, p_n int) returns void
language sql security definer set search_path = public as $$
  update request_boosts set reached = p_n where request_id = p_request
$$;

-- Wie mag meelezen: ouder, oppas, en de gekoppelde ouder van een tiener-oppas.
create or replace function public.chat_member(p_request uuid, p_sitter uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() = p_sitter then 'oppas'
    when exists (select 1 from requests where id = p_request and parent_id = auth.uid()) then 'ouder'
    when is_guardian_of(p_sitter) then 'meekijker'
  end
$$;

create or replace function public.chat_thread(p_booking uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b bookings; v_role text;
begin
  select * into b from bookings where id = p_booking;
  v_role := chat_member(b.request_id, b.sitter_id);
  if b.id is null or v_role is null then raise exception 'Deze chat is niet voor jou.'; end if;
  return jsonb_build_object(
    'role', v_role, 'open', chat_open(b.request_id, b.sitter_id), 'until', chat_until(b.request_id, b.sitter_id),
    'parent_first_name', (select first_name from profiles where id = b.parent_id),
    'sitter_first_name', (select first_name from profiles where id = b.sitter_id),
    'messages', case when contact_open(b.request_id) then coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'body', c.body, 'created_at', c.created_at, 'mine', c.sender_id = auth.uid(),
        'from', case when c.sender_id = b.sitter_id then 'oppas' else 'ouder' end) order by c.created_at)
      from chat_messages c where c.request_id = b.request_id and c.sitter_id = b.sitter_id and c.expires_at > now()), '[]')
      else '[]'::jsonb end);
end $$;

create or replace function public.chat_send(p_booking uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); b bookings; v_role text;
begin
  select * into b from bookings where id = p_booking;
  v_role := chat_member(b.request_id, b.sitter_id);
  if b.id is null or v_role not in ('ouder', 'oppas') then raise exception 'Deze chat is niet voor jou.'; end if;
  if not chat_open(b.request_id, b.sitter_id) then raise exception 'Deze chat is gesloten.'; end if;
  p_body := trim(coalesce(p_body, ''));
  if p_body = '' then return; end if;
  insert into chat_messages(request_id, sitter_id, sender_id, body, expires_at)
    values (b.request_id, b.sitter_id, v_uid, left(p_body, 1000), chat_until(b.request_id, b.sitter_id));
  perform emit('chat_message', jsonb_build_object('booking_id', b.id, 'request_id', b.request_id,
    'to', case when v_role = 'oppas' then b.parent_id else b.sitter_id end, 'from', v_uid));
end $$;

create or replace function public.admin_fees() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return jsonb_build_object(
    'settings', (select jsonb_build_object('price', fee_eur, 'boost', boost_eur, 'bunq_me', bunq_me) from app_settings),
    'sent', (select count(*) from fee_requests),
    'opened', (select count(*) from fee_requests where opened_at is not null),
    'boosts', (select count(*) from request_boosts),
    'paid', (select count(*) from fee_requests where paid_at is not null) + (select count(*) from request_boosts where paid_at is not null),
    'amount', coalesce((select sum(amount) from fee_requests where paid_at is not null), 0)
            + coalesce((select sum(amount) from request_boosts where paid_at is not null), 0),
    'recent', coalesce((select jsonb_agg(x order by (x->>'created_at') desc) from (
        select jsonb_build_object('kind', 'bijdrage', 'request_id', f.request_id, 'created_at', f.created_at, 'amount', f.amount,
          'opened_at', f.opened_at, 'paid_at', f.paid_at, 'first_name', p.first_name, 'code', f.code) x
        from fee_requests f left join profiles p on p.id = f.user_id
        union all
        select jsonb_build_object('kind', 'spoed', 'request_id', b.request_id, 'created_at', b.created_at, 'amount', b.amount,
          'opened_at', b.created_at, 'paid_at', b.paid_at, 'first_name', p.first_name, 'code', b.code)
        from request_boosts b left join profiles p on p.id = b.user_id
        order by 1 desc limit 300) q), '[]'));
end $$;

-- Beheerder vinkt een betaling af (of weer aan) na controle in bunq.
create or replace function public.admin_mark_fee(p_request uuid, p_paid boolean, p_kind text default 'bijdrage') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  if p_kind = 'spoed' then
    update request_boosts set paid_at = case when p_paid then coalesce(paid_at, now()) end where request_id = p_request;
  else
    update fee_requests set paid_at = case when p_paid then coalesce(paid_at, now()) end where request_id = p_request;
  end if;
end $$;

create or replace function public.admin_set_fee(p_price numeric, p_bunq_me text, p_boost numeric default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update app_settings set fee_eur = coalesce(p_price, 0), boost_eur = coalesce(p_boost, boost_eur),
    bunq_me = regexp_replace(trim(coalesce(p_bunq_me, '')), '^(https?://)?(www\.)?bunq\.me/', '');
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
      where p.is_sitter and p.status = 'active' and p.household_id <> r.household_id),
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
    'declined', (select coalesce(jsonb_agg(distinct x.sitter_id), '[]') from responses x
                 where x.request_id = coalesce(p_request, (select request_id from bookings where id = p_booking))
                   and x.answer = 'afgewezen'),
    'interested', (select coalesce(jsonb_agg(distinct x.sitter_id), '[]') from responses x
                   where x.request_id = coalesce(p_request, (select request_id from bookings where id = p_booking))
                     and x.answer = 'interesse'),
    'names', (select coalesce(jsonb_object_agg(id, first_name), '{}') from profiles))
$$;

-- Herinneringen (avond van tevoren) en feedbackvragen (na afloop).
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
  return jsonb_build_object('reminders', v_rem, 'feedback', v_fb,
    'names', (select coalesce(jsonb_object_agg(id, first_name), '{}') from profiles));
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
