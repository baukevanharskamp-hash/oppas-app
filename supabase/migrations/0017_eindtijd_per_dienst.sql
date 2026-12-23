-- Update 17: de eindtijd onder de 16 is een advies. Ouder en kind kiezen zelf een vaste tijd,
-- en de oppas (onder de 16 ook de ouder) kan per oppasdienst een andere eindtijd instellen.

-- Tot hoe laat een oppas bij één verzoek kan. Geen rij = tot het einde van het verzoek.
create table public.shift_ends (
  request_id uuid not null references public.requests(id) on delete cascade,
  sitter_id uuid not null references public.profiles(id) on delete cascade,
  end_time time not null,
  set_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (request_id, sitter_id)
);
alter table public.shift_ends enable row level security;
revoke all on public.shift_ends from anon, authenticated;
grant all on public.shift_ends to service_role;

-- De eindtijd die ouder en kind voor deze dag hebben gekozen. Alleen onder de 16; anders null.
create or replace function public.family_end(p_sitter uuid, p_on date) returns time
language sql stable security definer set search_path = public as $$
  select t from (
    select case when extract(isodow from p_on) in (5, 6) then max_end_weekend else max_end_weekday end as t
    from guardian_links where minor_id = p_sitter and approved_at is not null) x
  where member_age(p_sitter, p_on) < 16
  order by t < '06:00', t limit 1
$$;

-- Minuten sinds middernacht; een eindtijd op of voor de begintijd valt op de volgende dag.
create or replace function public.end_minutes(p_start time, p_end time) returns int
language sql immutable as $$
  select (extract(epoch from p_end) / 60)::int + case when p_end <= p_start then 1440 else 0 end
$$;

-- De oppas, of onder de 16 ook de gekoppelde ouder, kiest per oppasdienst de eindtijd.
-- Later dan de eigen gezinstijd kan onder de 16 alleen de ouder instellen.
create or replace function public.set_shift_end(p_request uuid, p_sitter uuid, p_end time) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); r requests; v_guardian boolean; v_family time; v_now time;
begin
  select * into r from requests where id = p_request;
  v_guardian := member_age(p_sitter, r.start_date) < 16 and exists (
    select 1 from guardian_links where minor_id = p_sitter and guardian_id = v_uid and approved_at is not null);
  if v_uid <> p_sitter and not coalesce(v_guardian, false) then raise exception 'Je kunt deze eindtijd niet instellen.'; end if;
  if not exists (select 1 from request_matches where request_id = p_request and sitter_id = p_sitter) then
    raise exception 'Dit verzoek is niet voor deze oppas.';
  end if;
  if r.status <> 'open' then raise exception 'Dit verzoek staat niet meer open.'; end if;
  if exists (select 1 from bookings where request_id = p_request and sitter_id = p_sitter
             and status in ('voorgesteld', 'bevestigd', 'afgerond')) then
    raise exception 'De oppas is al gekozen. Overleg een andere eindtijd met elkaar.';
  end if;
  if p_end is null or p_end = r.start_time or end_minutes(r.start_time, p_end) > end_minutes(r.start_time, r.end_time) then
    raise exception 'Kies een tijd tussen het begin en het einde van het verzoek.';
  end if;
  if v_uid = p_sitter then
    v_family := family_end(p_sitter, r.start_date);
    select end_time into v_now from shift_ends where request_id = p_request and sitter_id = p_sitter;
    if v_family is not null
      and end_minutes(r.start_time, p_end) > end_minutes(r.start_time, v_family)
      and (v_now is null or end_minutes(r.start_time, p_end) > end_minutes(r.start_time, v_now)) then
      raise exception 'Later dan % kan alleen je ouder/verzorger instellen.', to_char(v_family, 'HH24:MI');
    end if;
  end if;
  insert into shift_ends(request_id, sitter_id, end_time, set_by) values (p_request, p_sitter, p_end, v_uid)
    on conflict (request_id, sitter_id) do update set end_time = excluded.end_time, set_by = excluded.set_by, updated_at = now();
end $$;

-- Gekozen eindtijden die ik mag zien: als vragende ouder, als oppas of als gekoppelde ouder.
create or replace function public.my_shift_ends() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('request_id', e.request_id, 'sitter_id', e.sitter_id, 'end_time', e.end_time)), '[]')
  from shift_ends e join requests r on r.id = e.request_id
  where r.parent_id = auth.uid() or e.sitter_id = auth.uid() or is_guardian_of(e.sitter_id)
$$;

-- Voor het instellen: de gekozen tijd en de gezinstijd. Alleen voor de oppas en de gekoppelde ouder.
create or replace function public.shift_end_info(p_request uuid, p_sitter uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('minor', member_age(p_sitter, r.start_date) < 16,
    'family_end', family_end(p_sitter, r.start_date),
    'end_time', (select end_time from shift_ends where request_id = r.id and sitter_id = p_sitter))
  from requests r where r.id = p_request and (p_sitter = auth.uid() or is_guardian_of(p_sitter))
    and exists (select 1 from request_matches m where m.request_id = r.id and m.sitter_id = p_sitter)
$$;

create or replace function public.svc_shift_end(p_request uuid, p_sitter uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(end_time) from shift_ends where request_id = p_request and sitter_id = p_sitter
$$;

create or replace function public.svc_booking_end(p_booking uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(e.end_time) from bookings b join shift_ends e on e.request_id = b.request_id and e.sitter_id = b.sitter_id
  where b.id = p_booking
$$;

-- Past de vragende ouder de tijd aan, dan kiest de oppas opnieuw.
create or replace function public.clear_shift_ends() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from shift_ends where request_id = new.id;
  return new;
end $$;

create or replace function public.respond(p_request uuid, p_answer text, p_occurrence_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_occ uuid; r requests; v_family time;
begin
  if p_answer not in ('interesse', 'afgewezen') then raise exception 'Ongeldig antwoord.'; end if;
  if not exists (select 1 from request_matches where request_id = p_request and sitter_id = v_uid) then
    raise exception 'Dit verzoek is niet voor jou.';
  end if;
  if (select status from requests where id = p_request) <> 'open' then
    raise exception 'Dit verzoek is al ingevuld.';
  end if;
  delete from responses where request_id = p_request and sitter_id = v_uid;
  if p_occurrence_ids is null or cardinality(p_occurrence_ids) = 0 or p_answer = 'afgewezen' then
    insert into responses(request_id, sitter_id, answer) values (p_request, v_uid, p_answer);
  else
    foreach v_occ in array p_occurrence_ids loop
      if exists (select 1 from request_occurrences where id = v_occ and request_id = p_request) then
        insert into responses(request_id, occurrence_id, sitter_id, answer) values (p_request, v_occ, v_uid, p_answer);
      end if;
    end loop;
  end if;
  -- Onder de 16 en geen eindtijd gekozen? Dan geldt de gezinstijd als die eerder is dan het einde van het verzoek.
  if p_answer = 'interesse' then
    select * into r from requests where id = p_request;
    v_family := family_end(v_uid, r.start_date);
    if v_family is not null and end_minutes(r.start_time, v_family) < end_minutes(r.start_time, r.end_time) then
      insert into shift_ends(request_id, sitter_id, end_time, set_by) values (p_request, v_uid, v_family, v_uid)
        on conflict do nothing;
    end if;
  end if;
  -- Reactie gegeven: geplande spoedmeldingen voor deze oppas vervallen.
  update notification_log set status = 'overgeslagen', reason = 'al gereageerd'
    where request_id = p_request and user_id = v_uid and status = 'gepland';
  perform emit('response_given', jsonb_build_object('request_id', p_request, 'sitter_id', v_uid, 'answer', p_answer));
end $$;

create trigger requests_clear_shift_ends after update of start_time, end_time on public.requests
  for each row when (old.start_time is distinct from new.start_time or old.end_time is distinct from new.end_time)
  execute function public.clear_shift_ends();

revoke execute on function public.family_end(uuid, date), public.end_minutes(time, time), public.set_shift_end(uuid, uuid, time),
  public.my_shift_ends(), public.shift_end_info(uuid, uuid), public.svc_shift_end(uuid, uuid), public.svc_booking_end(uuid), public.clear_shift_ends()
  from public, anon, authenticated;
grant execute on function public.set_shift_end(uuid, uuid, time), public.my_shift_ends(), public.shift_end_info(uuid, uuid) to authenticated;
grant execute on all functions in schema public to service_role;
