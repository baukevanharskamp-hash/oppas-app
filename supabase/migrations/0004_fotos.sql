-- Oppassen in de Bouvy Wijk, update 4 (21 dec 2026).
-- Profielfoto of avatar. Foto's van tieners zie je pas na een bevestigde afspraak.
-- Eén keer draaien in de Supabase SQL-editor. Opnieuw draaien kan geen kwaad.

create or replace function public.face(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p.photo_url is null then null
    when p.photo_url like 'avatar:%' then p.photo_url
    when p.id = auth.uid() or is_guardian_of(p.id) then p.photo_url
    when coalesce(member_age(p.id), 18) >= 18 and is_active_member() then p.photo_url
    when can_see_contact(p.id) then p.photo_url
    else null
  end from profiles p where p.id = p_user
$$;

create or replace function public.set_photo(p_photo text) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Log eerst in.'; end if;
  p_photo := nullif(trim(coalesce(p_photo, '')), '');
  if p_photo is not null and not (p_photo ~ '^avatar:[a-z0-9]{1,12}$'
      or (p_photo like 'data:image/jpeg;base64,%' and length(p_photo) < 300000)) then
    raise exception 'Deze foto kunnen we niet gebruiken. Kies een andere.';
  end if;
  update profiles set photo_url = p_photo where id = v_uid;
end $$;

create or replace function public.public_sitter(p_user uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'first_name', p.first_name, 'street', s.name, 'photo_url', face(p.id),
    'age', member_age(p.id), 'is_minor', member_age(p.id) < 18,
    'experience_tags', to_jsonb(sp.experience_tags), 'experience_text', sp.experience_text,
    'hourly_rate', sp.hourly_rate, 'vog_self_declared', sp.vog_self_declared)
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
          'over_budget', m.over_budget) order by x.created_at)
        from responses x left join request_matches m on m.request_id = x.request_id and m.sitter_id = x.sitter_id
        where x.request_id = r.id), '[]') end,
    'matched_count', case when v_is_owner then (select count(*) from request_matches where request_id = r.id) end,
    'bookings', case when v_is_owner then coalesce((
        select jsonb_agg(to_jsonb(b) || jsonb_build_object('sitter_first_name', sp.first_name) order by b.proposed_at)
        from bookings b join profiles sp on sp.id = b.sitter_id where b.request_id = r.id), '[]') end);
end $$;

create or replace function public.sitter_inbox() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'request', to_jsonb(r) || jsonb_build_object(
          'parent_first_name', pp.first_name, 'parent_photo_url', face(pp.id), 'street', s.name),
      'fit_count', cardinality(m.fit_occurrence_ids), 'total_count', m.total_count, 'over_budget', m.over_budget,
      'my_answer', (select x.answer from responses x where x.request_id = r.id and x.sitter_id = auth.uid()
                    order by x.created_at desc limit 1),
      'proposed', exists (select 1 from bookings b where b.request_id = r.id and b.sitter_id = auth.uid()
                          and b.status = 'voorgesteld'))
    order by pp.is_admin desc, r.start_date, r.start_time), '[]')
  from request_matches m
  join requests r on r.id = m.request_id
  join profiles pp on pp.id = r.parent_id
  join streets s on s.id = pp.street_id
  where m.sitter_id = auth.uid() and r.status = 'open'
    and exists (select 1 from request_occurrences o where o.request_id = r.id and o.status = 'open' and o.date >= current_date)
$$;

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

create or replace function public.guardian_overview() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'minor_id', g.minor_id, 'first_name', cp.first_name, 'photo_url', cp.photo_url, 'status', cp.status,
      'approved', g.approved_at is not null, 'age', member_age(g.minor_id),
      'max_end_weekday', g.max_end_weekday, 'max_end_weekend', g.max_end_weekend,
      'requests', coalesce((select jsonb_agg(jsonb_build_object(
            'id', r.id, 'kind', r.kind, 'start_date', r.start_date, 'start_time', r.start_time, 'end_time', r.end_time,
            'status', r.status, 'is_urgent', r.is_urgent, 'children_count', r.children_count,
            'parent_first_name', pp.first_name, 'parent_photo_url', face(pp.id), 'street', s.name,
            'fit_count', cardinality(m.fit_occurrence_ids), 'total_count', m.total_count,
            'answer', (select x.answer from responses x where x.request_id = r.id and x.sitter_id = g.minor_id
                       order by x.created_at desc limit 1),
            'proposed', exists (select 1 from bookings b where b.request_id = r.id and b.sitter_id = g.minor_id
                                and b.status = 'voorgesteld'),
            'confirmed', exists (select 1 from bookings b where b.request_id = r.id and b.sitter_id = g.minor_id
                                 and b.status = 'bevestigd'))
          order by r.start_date, r.start_time)
        from request_matches m
        join requests r on r.id = m.request_id
        join profiles pp on pp.id = r.parent_id
        join streets s on s.id = pp.street_id
        where m.sitter_id = g.minor_id and r.status <> 'geannuleerd'
          and exists (select 1 from request_occurrences o where o.request_id = r.id and o.date >= current_date)), '[]'),
      'upcoming_count', (select count(*) from bookings b join request_occurrences o on o.id = b.occurrence_id
                         where b.sitter_id = g.minor_id and b.status in ('voorgesteld', 'bevestigd') and o.date >= current_date))
    order by cp.first_name), '[]')
  from guardian_links g join profiles cp on cp.id = g.minor_id
  where g.guardian_id = auth.uid()
$$;

create or replace function public.admin_sitter_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return (select coalesce(jsonb_agg(x order by (x->>'confirmed')::int desc, x->>'first_name'), '[]') from (
    select jsonb_build_object(
      'id', p.id, 'first_name', p.first_name, 'photo_url', face(p.id), 'age', member_age(p.id), 'status', p.status,
      'street', (select name from streets where id = p.street_id),
      'hourly_rate', sp.hourly_rate, 'vog', sp.vog_self_declared,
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

grant execute on function public.face(uuid), public.set_photo(text) to authenticated;
grant execute on all functions in schema public to service_role;
