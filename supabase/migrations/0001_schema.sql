-- Oppassen in de Bouvy Wijk: schema, Row Level Security en RPC-functies.
-- Draai dit in de Supabase SQL-editor (of met `supabase db push`).
--
-- Uitgangspunten
-- * Elke tabel heeft RLS aan. Clients schrijven alleen via RPC-functies die
--   zelf controleren wie wat mag (security definer).
-- * Leesfuncties die privégegevens raken zijn security invoker, zodat de
--   RLS-policies de echte grens zijn: telefoon, e-mail, achternaam en
--   huisnummer komen alleen terug bij een bevestigde boeking.
-- * Achtergrondwerk (matching, meldingen) gebeurt via een outbox-tabel die de
--   server met de service_role-sleutel verwerkt.


-- ---------------------------------------------------------------- tabellen

create table public.app_settings (
  id boolean primary key default true check (id),
  wijk_name text not null default 'Bouvy Wijk',
  sms_enabled boolean not null default false,
  sms_monthly_limit_eur numeric(8,2) not null default 10,
  sms_cost_eur numeric(6,3) not null default 0.09,
  reminder_hour int not null default 19 check (reminder_hour between 12 and 22),
  -- Verzoeken van de beheerder gaan voor: een gelijktijdig verzoek van een ander gaat
  -- zoveel minuten later naar oppassers die het verzoek van de beheerder nog open hebben (0 = uit).
  admin_priority_minutes int not null default 30 check (admin_priority_minutes between 0 and 240),
  -- Na een bevestigde afspraak vraagt de app de ouder om een kleine bijdrage via bunq.me (op vertrouwen; 0 = uit).
  fee_eur numeric(5,2) not null default 1 check (fee_eur between 0 and 20),
  -- bunq.me-naam van de beheerder, bv. 'JanJansen'. Leeg = geen betaalverzoek en geen doneerknop.
  bunq_me text not null default '' check (bunq_me ~ '^[A-Za-z0-9._-]{0,40}$'),
  -- Spoedoproep: ook oppassers buiten hun rooster krijgen één bericht. Het bedrag houdt het zeldzaam (0 = uit).
  boost_eur numeric(5,2) not null default 2.50 check (boost_eur between 0 and 20),
  -- Wanneer de automatische ronde (cron) voor het laatst draaide. Zonder die ronde houden we geen verzoeken vast.
  cron_last_at timestamptz
);
insert into public.app_settings default values;

create table public.streets (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  -- Buiten de wijk: alleen voor oppassers. Wie oppas vraagt, woont in een straat van de wijk.
  outside boolean not null default false
);
insert into public.streets (name, outside) values ('Buiten de wijk', true);

create table public.households (
  id uuid primary key default gen_random_uuid(),
  label text not null default '',
  created_at timestamptz not null default now()
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  household_id uuid references public.households(id) on delete cascade,
  label text not null default '',
  for_minor boolean not null default false,
  guardian_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  used_at timestamptz,
  used_by uuid
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id),
  first_name text not null check (length(first_name) between 1 and 40),
  street_id uuid not null references public.streets(id),
  is_parent boolean not null default false,
  is_sitter boolean not null default false,
  is_admin boolean not null default false,
  status text not null default 'active' check (status in ('pending', 'active', 'paused')),
  photo_url text,
  contact_channels text[] not null default array['push', 'email', 'sms'],
  donation_asked_at timestamptz,
  -- Zelf op pauze (week of maand): tot dit moment geen oppasverzoeken en niet in de oppaslijst. Daarna vanzelf weer aan.
  away_until timestamptz,
  created_at timestamptz not null default now()
);

-- Contactgegevens: alleen jijzelf, je gekoppelde ouder/kind en je bevestigde boekingspartner.
create table public.user_private (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_name text not null default '',
  phone text not null default '',
  email text not null default '',
  -- Betaalgegevens van een oppas: alleen zichtbaar onder dezelfde regel als telefoon/e-mail.
  iban text not null default '',
  pay_link text not null default ''
);

-- Huisnummer: jijzelf, je huishouden, en de oppas (+ diens ouder) van een bevestigde boeking.
create table public.user_address (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  house_number text not null default '',
  postcode text not null default ''
);

-- Postcodes van de wijk (4 cijfers = hele reeks, of 6 tekens). Leeg = de straatlijst beslist.
-- Wie oppas vraagt, moet hier wonen. Oppassers mogen overal wonen.
create table public.allowed_postcodes (
  code text primary key check (code ~ '^[0-9]{4}([A-Z]{2})?$'),
  created_at timestamptz not null default now()
);

-- Geboortedatum: alleen jijzelf en je gekoppelde ouder. Anderen zien alleen de leeftijd.
create table public.user_birthdate (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  birthdate date not null
);

create table public.guardian_links (
  id uuid primary key default gen_random_uuid(),
  minor_id uuid not null references public.profiles(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  approved_at timestamptz,
  max_end_weekday time not null default '22:00',
  max_end_weekend time not null default '22:00',
  unique (minor_id, guardian_id)
);

create table public.sitter_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  experience_tags text[] not null default '{}',
  experience_text text not null default '',
  hourly_rate numeric(5,2) not null default 0 check (hourly_rate >= 0 and hourly_rate < 100),
  -- Tonen hoeveel gezinnen deze oppas vaker vroegen.
  show_repeat boolean not null default true
);

create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  weekday int not null check (weekday between 1 and 7), -- 1 = maandag (ISO)
  start_time time not null,
  end_time time not null, -- eindtijd <= begintijd betekent: tot na middernacht
  kind text not null check (kind in ('beschikbaar', 'niet_beschikbaar'))
);

create table public.availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text not null default '',
  check (end_date >= start_date)
);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.profiles(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  kind text not null check (kind in ('eenmalig', 'wekelijks')),
  start_date date not null,
  series_end_date date,
  start_time time not null,
  end_time time not null,
  budget_per_hour numeric(5,2),
  allow_over_budget boolean not null default false,
  children_count int not null default 1 check (children_count between 1 and 8),
  children_ages int[] not null default '{}',
  min_sitter_age int not null default 12 check (min_sitter_age between 12 and 99),
  note text not null default '',
  -- Wat de oppas o.a. doet (vaste lijst, zie request_tasks()).
  tasks text[] not null default '{}',
  is_urgent boolean not null default false,
  escalate_after_minutes int not null default 60 check (escalate_after_minutes between 5 and 1440),
  status text not null default 'open' check (status in ('open', 'ingevuld', 'geannuleerd')),
  created_at timestamptz not null default now(),
  -- Eerst de vaste oppassers (of één bepaalde oppas), daarna vanzelf de rest.
  regulars_minutes int check (regulars_minutes between 15 and 1440),
  regulars_until timestamptz,
  first_sitter_id uuid references public.profiles(id) on delete set null,
  check (kind = 'eenmalig' or series_end_date is not null)
);

create table public.request_occurrences (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  date date not null,
  status text not null default 'open' check (status in ('open', 'ingevuld', 'geannuleerd')),
  unique (request_id, date)
);

-- Resultaat van de matching (door de server geschreven).
create table public.request_matches (
  request_id uuid not null references public.requests(id) on delete cascade,
  sitter_id uuid not null references public.profiles(id) on delete cascade,
  fit_occurrence_ids uuid[] not null default '{}',
  total_count int not null,
  over_budget boolean not null default false,
  notified_at timestamptz,
  primary key (request_id, sitter_id)
);

create table public.responses (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  occurrence_id uuid references public.request_occurrences(id) on delete cascade, -- null = hele reeks
  sitter_id uuid not null references public.profiles(id) on delete cascade,
  answer text not null check (answer in ('interesse', 'afgewezen')),
  created_at timestamptz not null default now()
);
create unique index responses_unique on public.responses
  (request_id, sitter_id, coalesce(occurrence_id, '00000000-0000-0000-0000-000000000000'));

-- Tot hoe laat een oppas bij één verzoek kan. Geen rij = tot het einde van het verzoek.
create table public.shift_ends (
  request_id uuid not null references public.requests(id) on delete cascade,
  sitter_id uuid not null references public.profiles(id) on delete cascade,
  end_time time not null,
  set_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (request_id, sitter_id)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  occurrence_id uuid not null references public.request_occurrences(id) on delete cascade,
  parent_id uuid not null references public.profiles(id) on delete cascade,
  sitter_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'voorgesteld'
    check (status in ('voorgesteld', 'bevestigd', 'geannuleerd', 'afgerond')),
  proposed_at timestamptz not null default now(),
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  reminder_sent_at timestamptz,
  feedback_asked_at timestamptz
);
create unique index bookings_one_active_per_occurrence on public.bookings (occurrence_id)
  where status in ('voorgesteld', 'bevestigd', 'afgerond');

-- Gewerkte uren: een van beide partijen dient in, de ander bevestigt. Geld loopt nooit via de app.
create table public.hours_claims (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  submitted_by uuid references public.profiles(id) on delete set null,
  start_time time not null,
  end_time time not null,
  hours numeric(5,2) not null check (hours > 0 and hours <= 24),
  rate numeric(5,2) not null check (rate >= 0 and rate < 100),
  amount numeric(7,2) not null,
  note text not null default '',
  status text not null default 'ingediend' check (status in ('ingediend', 'bevestigd', 'afgewezen')),
  answered_by uuid references public.profiles(id) on delete set null,
  answered_at timestamptz,
  answer_note text not null default '',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- Betaalverzoeken voor de app (bunq.me, op vertrouwen). De code staat in de omschrijving van de betaling,
-- zodat de beheerder hem in bunq terugziet en hier kan afvinken.
create table public.fee_requests (
  request_id uuid primary key references public.requests(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  code text not null unique check (code ~ '^[0-9]{5}$'),
  amount numeric(5,2) not null,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  paid_at timestamptz
);

-- Spoedoproepen: één per verzoek, betaald via bunq.me op vertrouwen (zelfde afvinklijst als de bijdrage).
create table public.request_boosts (
  request_id uuid primary key references public.requests(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  code text not null unique check (code ~ '^[0-9]{5}$'),
  amount numeric(5,2) not null,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  reached int
);

-- Overdracht van een Google-login naar de app op het iPhone-beginscherm (daar opent Google in een apart venster).
-- Alleen de server (service_role) leest en schrijft; regels zijn hooguit 10 minuten geldig.
create table public.login_handoffs (
  nonce text primary key check (length(nonce) between 32 and 128),
  refresh_token text not null,
  created_at timestamptz not null default now()
);

-- Chat tussen ouder en oppas van een afspraak. Verdwijnt 12 uur na het oppassen.
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  sitter_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index chat_messages_pair on public.chat_messages (request_id, sitter_id, created_at);

create table public.private_feedback (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  parent_id uuid not null references public.profiles(id) on delete cascade,
  sitter_id uuid not null references public.profiles(id) on delete cascade,
  would_ask_again boolean not null,
  comment text not null default '',
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  target_user_id uuid references public.profiles(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete set null,
  reason text not null check (length(reason) between 3 and 2000),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);

create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  channel text not null check (channel in ('push', 'email', 'sms', 'inapp')),
  title text not null,
  body text not null,
  url text not null default '/',
  status text not null default 'gepland'
    check (status in ('gepland', 'verzonden', 'gesimuleerd', 'overgeslagen', 'mislukt')),
  reason text not null default '',
  request_id uuid references public.requests(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete cascade,
  scheduled_for timestamptz not null default now(),
  escalation_step int not null default 0,
  cost_eur numeric(6,3) not null default 0,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notification_log_due on public.notification_log (scheduled_for) where status = 'gepland';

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

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- Outbox: elke actie die iemand moet bereiken zet hier een event neer.
create table public.events (
  id bigint generated always as identity primary key,
  type text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------------------------------------------------------------- helpers

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_admin and status = 'active')
$$;

create or replace function public.is_active_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and status = 'active')
$$;

-- Is de ingelogde gebruiker een gekoppelde ouder/verzorger van dit kind?
create or replace function public.is_guardian_of(p_minor uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from guardian_links where minor_id = p_minor and guardian_id = auth.uid())
$$;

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

create or replace function public.member_age(p_user uuid, p_on date default current_date) returns int
language sql stable security definer set search_path = public as $$
  select extract(year from age(p_on, birthdate))::int from user_birthdate where user_id = p_user
$$;

create or replace function public.require_member() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_active_member() then
    raise exception 'Je account is (nog) niet actief.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- ---------------------------------------------------------------- RLS

alter table public.app_settings enable row level security;
alter table public.streets enable row level security;
alter table public.allowed_postcodes enable row level security;
alter table public.households enable row level security;
alter table public.invites enable row level security;
alter table public.profiles enable row level security;
alter table public.user_private enable row level security;
alter table public.user_address enable row level security;
alter table public.user_birthdate enable row level security;
alter table public.guardian_links enable row level security;
alter table public.sitter_profiles enable row level security;
alter table public.availability_rules enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.requests enable row level security;
alter table public.request_occurrences enable row level security;
alter table public.request_matches enable row level security;
alter table public.responses enable row level security;
alter table public.bookings enable row level security;
alter table public.private_feedback enable row level security;
alter table public.fee_requests enable row level security;
alter table public.request_boosts enable row level security;
alter table public.chat_messages enable row level security;
alter table public.login_handoffs enable row level security;
revoke all on public.login_handoffs from anon, authenticated;
alter table public.hours_claims enable row level security;
alter table public.reports enable row level security;
alter table public.shift_ends enable row level security;
alter table public.notification_log enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.events enable row level security;

-- Niemand leest of schrijft rechtstreeks behalve via onderstaande policies.
revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate on all tables in schema public from authenticated;

create policy settings_read on public.app_settings for select to authenticated using (true);
create policy streets_read on public.streets for select to authenticated using (true);
create policy households_read on public.households for select to authenticated
  using (id in (select household_id from profiles where id = auth.uid()) or is_admin());
create policy invites_read on public.invites for select to authenticated
  using (is_admin() or created_by = auth.uid());

-- Profielen: actieve leden zien elkaars actieve profiel (voornaam, straat, rol).
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid()
  or is_admin()
  or is_guardian_of(id)
  or (status = 'active' and is_active_member())
);

create policy private_read on public.user_private for select to authenticated
  using (can_see_contact(user_id));
create policy address_read on public.user_address for select to authenticated
  using (can_see_address(user_id));
create policy birthdate_read on public.user_birthdate for select to authenticated
  using (user_id = auth.uid() or is_guardian_of(user_id));

create policy guardian_read on public.guardian_links for select to authenticated
  using (minor_id = auth.uid() or guardian_id = auth.uid() or is_admin());

create policy sitter_profiles_read on public.sitter_profiles for select to authenticated using (
  user_id = auth.uid() or is_guardian_of(user_id) or is_admin()
  or (is_active_member() and exists (select 1 from profiles p where p.id = user_id and p.status = 'active'))
);

create policy rules_read on public.availability_rules for select to authenticated
  using (user_id = auth.uid() or is_guardian_of(user_id));
create policy exceptions_read on public.availability_exceptions for select to authenticated
  using (user_id = auth.uid() or is_guardian_of(user_id));

create or replace function public.can_see_request(p_request uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from requests r where r.id = p_request and (
      r.parent_id = auth.uid()
      or r.household_id in (select household_id from profiles where id = auth.uid())
      or exists (select 1 from request_matches m where m.request_id = r.id
                 and (m.sitter_id = auth.uid() or is_guardian_of(m.sitter_id)))
      or exists (select 1 from bookings b where b.request_id = r.id
                 and (b.sitter_id = auth.uid() or is_guardian_of(b.sitter_id)))
  )) or is_admin()
$$;

create policy requests_read on public.requests for select to authenticated using (can_see_request(id));
create policy occurrences_read on public.request_occurrences for select to authenticated
  using (can_see_request(request_id));
create policy matches_read on public.request_matches for select to authenticated using (
  sitter_id = auth.uid() or is_guardian_of(sitter_id)
  or exists (select 1 from requests r where r.id = request_id and r.parent_id = auth.uid())
);
create policy responses_read on public.responses for select to authenticated using (
  sitter_id = auth.uid() or is_guardian_of(sitter_id)
  or exists (select 1 from requests r where r.id = request_id and r.parent_id = auth.uid())
);
create policy bookings_read on public.bookings for select to authenticated using (
  parent_id = auth.uid() or sitter_id = auth.uid() or is_guardian_of(sitter_id) or is_admin()
);
create policy hours_read on public.hours_claims for select to authenticated using (
  exists (select 1 from bookings b where b.id = booking_id
          and (b.parent_id = auth.uid() or b.sitter_id = auth.uid() or is_guardian_of(b.sitter_id)))
);
create policy feedback_read on public.private_feedback for select to authenticated using (is_admin());
create policy reports_read on public.reports for select to authenticated
  using (is_admin() or reporter_id = auth.uid());
create policy notifications_read on public.notification_log for select to authenticated
  using (user_id = auth.uid() or is_admin());
create policy push_read on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());
-- events: geen policy = onzichtbaar voor clients.
revoke all on public.events from authenticated;
-- shift_ends: alleen via functies.
revoke all on public.shift_ends from anon, authenticated;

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

-- ---------------------------------------------------------------- tijd-hulpjes

-- Begin en eind van een datum+tijdvak in Nederlandse tijd. Eindtijd <= begintijd = volgende dag.
create or replace function public.slot_range(p_date date, p_start time, p_end time) returns tstzrange
language sql immutable as $$
  select tstzrange(
    (p_date + p_start) at time zone 'Europe/Amsterdam',
    (case when p_end <= p_start then p_date + 1 else p_date end + p_end) at time zone 'Europe/Amsterdam',
    '[)')
$$;

create or replace function public.emit(p_type text, p_payload jsonb) returns void
language sql security definer set search_path = public as $$
  insert into events(type, payload) values (p_type, p_payload)
$$;

-- ---------------------------------------------------------------- vaste oppassers, briefje en vrije momenten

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
declare v_uid uuid := require_member(); v_max time; v_new boolean;
begin
  if not (select is_sitter from profiles where id = v_uid) then raise exception 'Alleen oppassers kunnen een vrij moment doorgeven.'; end if;
  if p_start = p_end then raise exception 'Begin- en eindtijd zijn gelijk.'; end if;
  if lower(slot_range(p_date, p_start, p_end)) <= now() then raise exception 'Dit moment is al begonnen. Kies een later moment.'; end if;
  if p_date > current_date + 28 then raise exception 'Kies een dag in de komende vier weken.'; end if;
  if exists (select 1 from availability_exceptions where user_id = v_uid and p_date between start_date and end_date) then
    raise exception 'Je hebt op deze dag afwezigheid ingevuld. Haal die eerst weg.';
  end if;
  if member_age(v_uid, p_date) < 13 then raise exception 'Oppassen kan vanaf 13 jaar.'; end if;
  -- Onder de 16 geldt de tijd die ouder en kind samen hebben gekozen (family_end). Vóór 06:00 betekent na middernacht.
  v_max := family_end(v_uid, p_date);
  if v_max is not null and end_minutes(p_start, p_end)
      > extract(epoch from v_max) / 60 + (case when v_max < time '06:00' then 1440 else 0 end) then
    raise exception 'Jullie hebben gekozen dat je op deze dag tot % oppast.', to_char(v_max, 'HH24:MI');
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

-- ---------------------------------------------------------------- onboarding

-- Mag zonder inloggen: controleert een uitnodiging en geeft de straten terug.
create or replace function public.check_invite(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v invites;
begin
  -- Zonder code: gewoon zelf aanmelden (open sinds dec 2026). Met code: uitnodiging van huisgenoot of ouder.
  if coalesce(p_token, '') = '' then
    return jsonb_build_object('valid', true, 'open', true, 'label', '', 'for_minor', false,
      'wijk', (select wijk_name from app_settings), 'guardian_first_name', null,
      'streets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'outside', outside) order by outside, name)
                           from streets where active), '[]'::jsonb));
  end if;
  select * into v from invites where token = p_token;
  if v.id is null or v.used_at is not null or v.expires_at < now() then
    return jsonb_build_object('valid', false);
  end if;
  return jsonb_build_object(
    'valid', true, 'open', false,
    'label', v.label,
    'for_minor', v.for_minor,
    'wijk', (select wijk_name from app_settings),
    'guardian_first_name', (select first_name from profiles where id = v.guardian_id),
    'streets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'outside', outside) order by outside, name)
                         from streets where active), '[]'::jsonb));
end $$;

create or replace function public.norm_postcode(p text) returns text
language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '\s', '', 'g'))
$$;

-- Woont iemand met deze postcode/straat in de wijk?
create or replace function public.in_area(p_postcode text, p_street uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from allowed_postcodes) and norm_postcode(p_postcode) <> '' then
      exists (select 1 from allowed_postcodes a where norm_postcode(p_postcode) like a.code || '%')
    else not coalesce((select outside from streets where id = p_street), false)
  end
$$;

-- Voor het aanmeldscherm: valt deze postcode binnen de wijk? Geeft verder niets prijs.
create or replace function public.check_postcode(p_postcode text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from allowed_postcodes)
      or exists (select 1 from allowed_postcodes a where norm_postcode(p_postcode) like a.code || '%')
$$;

-- Straat uit de adreszoeker: bestaat hij nog niet, dan komt hij erbij.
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

-- Een lid maakt een uitnodiging voor iemand uit het eigen huishouden (partner of tiener).
create or replace function public.create_household_invite(p_label text, p_for_minor boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); v invites;
begin
  if (select count(*) from invites where created_by = v_uid and used_at is null and expires_at > now()) >= 5 then
    raise exception 'Je hebt al 5 openstaande uitnodigingen.';
  end if;
  insert into invites(household_id, label, for_minor, guardian_id, created_by)
    values ((select household_id from profiles where id = v_uid), coalesce(p_label, ''), p_for_minor,
            case when p_for_minor then v_uid end, v_uid)
    returning * into v;
  return jsonb_build_object('token', v.token, 'expires_at', v.expires_at);
end $$;

-- ---------------------------------------------------------------- eigen profiel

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

create or replace function public.set_contact_channels(p_channels text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log eerst in.'; end if;
  if exists (select 1 from unnest(p_channels) c where c not in ('push', 'email', 'sms'))
     or cardinality(p_channels) = 0 then
    raise exception 'Ongeldige kanalen.';
  end if;
  update profiles set contact_channels = p_channels where id = auth.uid();
end $$;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log eerst in.'; end if;
  insert into push_subscriptions(user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

create or replace function public.delete_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

create or replace function public.list_streets() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'outside', outside) order by outside, name), '[]') from streets where active
$$;

-- ---------------------------------------------------------------- beschikbaarheid

create or replace function public.get_availability(p_user uuid default null) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'rules', coalesce((select jsonb_agg(to_jsonb(r) order by weekday, start_time) from availability_rules r
                       where user_id = coalesce(p_user, auth.uid())), '[]'),
    'exceptions', coalesce((select jsonb_agg(to_jsonb(e) order by start_date) from availability_exceptions e
                            where user_id = coalesce(p_user, auth.uid()) and end_date >= current_date), '[]'))
$$;

-- Vervangt alle regels van één soort in één keer (weekrooster opslaan).
create or replace function public.set_availability(p_kind text, p_rules jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); r jsonb;
begin
  if v_uid is null then raise exception 'Log eerst in.'; end if;
  if p_kind not in ('beschikbaar', 'niet_beschikbaar') then raise exception 'Ongeldig soort.'; end if;
  delete from availability_rules where user_id = v_uid and kind = p_kind;
  for r in select * from jsonb_array_elements(coalesce(p_rules, '[]')) loop
    insert into availability_rules(user_id, weekday, start_time, end_time, kind)
      values (v_uid, (r->>'weekday')::int, (r->>'start_time')::time, (r->>'end_time')::time, p_kind);
  end loop;
end $$;

create or replace function public.add_exception(p_start date, p_end date, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log eerst in.'; end if;
  insert into availability_exceptions(user_id, start_date, end_date, reason)
    values (auth.uid(), p_start, p_end, coalesce(p_reason, ''));
end $$;

create or replace function public.delete_exception(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from availability_exceptions where id = p_id and user_id = auth.uid()
$$;

-- ---------------------------------------------------------------- verzoeken

-- Taken die een ouder bij een verzoek kan aanvinken. Medicijnen geven: alleen een oppas van 18+.
create or replace function public.request_tasks() returns text[]
language sql immutable as $$
  select array['slapen','eten','fles','luier','bad','bed','voorlezen','spelen','huiswerk','ophalen','brengen','huisdier','medicijnen']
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

create or replace function public.cancel_request(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b record;
begin
  if not exists (select 1 from requests where id = p_request and parent_id = auth.uid()) then
    raise exception 'Niet jouw verzoek.';
  end if;
  update requests set status = 'geannuleerd' where id = p_request;
  update request_occurrences set status = 'geannuleerd' where request_id = p_request and status <> 'geannuleerd';
  for b in update bookings set status = 'geannuleerd', cancelled_at = now(), cancelled_by = auth.uid(),
             cancel_reason = 'Verzoek ingetrokken'
           where request_id = p_request and status in ('voorgesteld', 'bevestigd') returning id loop
    perform emit('booking_cancelled', jsonb_build_object('booking_id', b.id, 'by', auth.uid()));
  end loop;
  update notification_log set status = 'overgeslagen', reason = 'verzoek ingetrokken'
    where request_id = p_request and status = 'gepland';
end $$;

create or replace function public.cancel_occurrence(p_occurrence uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_req uuid; b record;
begin
  select o.request_id into v_req from request_occurrences o join requests r on r.id = o.request_id
    where o.id = p_occurrence and r.parent_id = auth.uid();
  if v_req is null then raise exception 'Niet jouw verzoek.'; end if;
  update request_occurrences set status = 'geannuleerd' where id = p_occurrence;
  for b in update bookings set status = 'geannuleerd', cancelled_at = now(), cancelled_by = auth.uid(),
             cancel_reason = 'Datum vervallen'
           where occurrence_id = p_occurrence and status in ('voorgesteld', 'bevestigd') returning id loop
    perform emit('booking_cancelled', jsonb_build_object('booking_id', b.id, 'by', auth.uid()));
  end loop;
  perform refresh_request_status(v_req);
end $$;

create or replace function public.refresh_request_status(p_request uuid) returns void
language sql security definer set search_path = public as $$
  update requests r set status = case
      when not exists (select 1 from request_occurrences o where o.request_id = r.id and o.status <> 'geannuleerd')
        then 'geannuleerd'
      when not exists (select 1 from request_occurrences o where o.request_id = r.id and o.status = 'open')
        then 'ingevuld'
      else 'open' end
  where r.id = p_request and r.status <> 'geannuleerd'
$$;

-- Profielfoto zoals een ander hem ziet. Een avatar ("avatar:...") ziet iedereen.
-- Foto's van volwassenen zien actieve leden; die van tieners pas na een bevestigde afspraak.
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

-- Foto (verkleinde JPEG als data-URL) of avatar instellen. Leeg = weghalen.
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

-- Openbaar oppasprofiel zoals andere leden het zien (geen achternaam, geen contact).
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

create or replace function public.list_sitters() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(public_sitter(p.id) order by p.first_name), '[]')
  from profiles p where p.is_sitter and p.status = 'active' and p.id <> auth.uid()
    and not coalesce(p.away_until > now(), false)
$$;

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
    -- Zolang het verzoek alleen bij de vaste oppassers ligt: wie dat zijn.
    'first_asked', case when v_is_owner and r.regulars_until is not null then (select coalesce(jsonb_agg(p.first_name order by p.first_name), '[]')
        from request_matches m join profiles p on p.id = m.sitter_id where m.request_id = r.id) end,
    'boost', case when v_is_owner then (select jsonb_build_object('created_at', created_at, 'reached', reached)
                                         from request_boosts where request_id = r.id) end,
    'bookings', case when v_is_owner then coalesce((
        select jsonb_agg(to_jsonb(b) || jsonb_build_object('sitter_first_name', sp.first_name) order by b.proposed_at)
        from bookings b join profiles sp on sp.id = b.sitter_id where b.request_id = r.id), '[]') end);
end $$;

create or replace function public.my_requests() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object(
      'occurrences', (select jsonb_agg(to_jsonb(o) order by o.date) from request_occurrences o where o.request_id = r.id),
      'interest_count', (select count(distinct sitter_id) from responses x where x.request_id = r.id and x.answer = 'interesse'),
      'matched_count', (select count(*) from request_matches m where m.request_id = r.id))
    order by r.start_date desc, r.start_time), '[]')
  from requests r where r.parent_id = auth.uid()
$$;

-- Verzoeken waarvoor ik (als oppas) een melding kreeg.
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

-- Ouder kiest een oppas. Zonder p_occurrence_ids: alle open datums waarop de oppas kan.
create or replace function public.choose_sitter(p_request uuid, p_sitter uuid, p_occurrence_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); r requests; o record; v_n int := 0;
begin
  select * into r from requests where id = p_request;
  if r.parent_id is distinct from v_uid then raise exception 'Niet jouw verzoek.'; end if;
  if r.status <> 'open' then raise exception 'Dit verzoek staat niet meer open.'; end if;
  for o in
    select oc.id from request_occurrences oc
    join request_matches m on m.request_id = oc.request_id and m.sitter_id = p_sitter
    where oc.request_id = p_request and oc.status = 'open' and oc.date >= current_date
      and oc.id = any(m.fit_occurrence_ids)
      and (p_occurrence_ids is null or oc.id = any(p_occurrence_ids))
      and exists (select 1 from responses x where x.request_id = p_request and x.sitter_id = p_sitter
                  and x.answer = 'interesse' and (x.occurrence_id is null or x.occurrence_id = oc.id))
      and not exists (select 1 from bookings b where b.occurrence_id = oc.id
                      and b.status in ('voorgesteld', 'bevestigd', 'afgerond'))
  loop
    insert into bookings(request_id, occurrence_id, parent_id, sitter_id) values (p_request, o.id, v_uid, p_sitter);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Er is geen datum die je aan deze oppas kunt voorstellen.'; end if;
  perform emit('booking_proposed', jsonb_build_object('request_id', p_request, 'sitter_id', p_sitter));
  return v_n;
end $$;

-- Oppas bevestigt alle voorgestelde datums van een verzoek.
create or replace function public.confirm_bookings(p_request uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_member(); b record; v_n int := 0;
begin
  for b in select bk.*, o.date, r.start_time, r.end_time from bookings bk
           join request_occurrences o on o.id = bk.occurrence_id
           join requests r on r.id = bk.request_id
           where bk.request_id = p_request and bk.sitter_id = v_uid and bk.status = 'voorgesteld'
  loop
    if exists (
      select 1 from bookings x join request_occurrences xo on xo.id = x.occurrence_id
      join requests xr on xr.id = x.request_id
      where x.sitter_id = v_uid and x.status = 'bevestigd' and x.id <> b.id
        and slot_range(xo.date, xr.start_time, xr.end_time) && slot_range(b.date, b.start_time, b.end_time)
    ) then
      update bookings set status = 'geannuleerd', cancelled_at = now(), cancelled_by = v_uid,
        cancel_reason = 'Oppas had al een afspraak op dit moment' where id = b.id;
      continue;
    end if;
    update bookings set status = 'bevestigd', confirmed_at = now() where id = b.id;
    update request_occurrences set status = 'ingevuld' where id = b.occurrence_id;
    v_n := v_n + 1;
  end loop;
  perform refresh_request_status(p_request);
  if v_n > 0 then
    perform emit('booking_confirmed', jsonb_build_object('request_id', p_request, 'sitter_id', v_uid));
  end if;
  return v_n;
end $$;

create or replace function public.decline_proposal(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  update bookings set status = 'geannuleerd', cancelled_at = now(), cancelled_by = v_uid,
    cancel_reason = 'Oppas kan toch niet'
    where request_id = p_request and sitter_id = v_uid and status = 'voorgesteld';
  update responses set answer = 'afgewezen' where request_id = p_request and sitter_id = v_uid;
  perform emit('proposal_declined', jsonb_build_object('request_id', p_request, 'sitter_id', v_uid));
end $$;

-- Annuleren mag door de ouder, de oppas, of de gekoppelde ouder van een tiener-oppas.
create or replace function public.cancel_booking(p_booking uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare b bookings;
begin
  select * into b from bookings where id = p_booking;
  if b.id is null or not (b.parent_id = auth.uid() or b.sitter_id = auth.uid() or is_guardian_of(b.sitter_id)) then
    raise exception 'Je mag deze afspraak niet annuleren.';
  end if;
  if b.status not in ('voorgesteld', 'bevestigd') then raise exception 'Deze afspraak loopt niet meer.'; end if;
  update bookings set status = 'geannuleerd', cancelled_at = now(), cancelled_by = auth.uid(),
    cancel_reason = coalesce(p_reason, '') where id = p_booking;
  update request_occurrences set status = 'open' where id = b.occurrence_id and status = 'ingevuld';
  perform refresh_request_status(b.request_id);
  perform emit('booking_cancelled', jsonb_build_object('booking_id', p_booking, 'by', auth.uid()));
end $$;

-- Of de ingelogde ouder al feedback gaf (de feedback zelf is alleen voor de beheerder).
create or replace function public.feedback_given(p_booking uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from private_feedback where booking_id = p_booking and parent_id = auth.uid())
$$;

-- Mijn afspraken. Security invoker: contactgegevens komen uit user_private/user_address
-- en zijn dus alleen gevuld als de RLS dat toestaat (bevestigde boeking).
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

create or replace function public.give_feedback(p_booking uuid, p_again boolean, p_comment text) returns void
language plpgsql security definer set search_path = public as $$
declare b bookings;
begin
  select * into b from bookings where id = p_booking and parent_id = auth.uid() and status in ('bevestigd', 'afgerond');
  if b.id is null then raise exception 'Geen afspraak van jou.'; end if;
  insert into private_feedback(booking_id, parent_id, sitter_id, would_ask_again, comment)
    values (b.id, b.parent_id, b.sitter_id, p_again, coalesce(p_comment, ''))
  on conflict (booking_id) do update set would_ask_again = excluded.would_ask_again, comment = excluded.comment;
end $$;

create or replace function public.report(p_target uuid, p_booking uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log eerst in.'; end if;
  insert into reports(reporter_id, target_user_id, booking_id, reason) values (auth.uid(), p_target, p_booking, p_reason);
  perform emit('report_created', jsonb_build_object('target', p_target));
end $$;

-- ---------------------------------------------------------------- ouders van tieners

create or replace function public.guardian_set(p_minor uuid, p_approve boolean, p_max_weekday time, p_max_weekend time)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_guardian_of(p_minor) then raise exception 'Je bent niet gekoppeld aan dit kind.'; end if;
  update guardian_links set max_end_weekday = p_max_weekday, max_end_weekend = p_max_weekend,
    approved_at = case when p_approve then coalesce(approved_at, now()) else null end
    where minor_id = p_minor and guardian_id = auth.uid();
  update profiles set status = case
      when status = 'paused' then 'paused'
      when exists (select 1 from guardian_links where minor_id = p_minor and approved_at is not null) then 'active'
      else 'pending' end
    where id = p_minor;
end $$;

-- Alles waar een gekoppelde ouder van een tiener-oppas mee kan kijken: per kind de status,
-- de eindtijden, de verzoeken die het kind kreeg (met het antwoord) en de afspraken.
-- Security invoker: de RLS-policies bepalen wat zichtbaar is.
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

-- De ouder van een tiener zegt namens het kind "liever niet": het kind reageert niet meer
-- op dit verzoek, een voorstel vervalt en de vragende ouder hoort het meteen.
create or replace function public.guardian_decline(p_request uuid, p_minor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_had_proposal boolean;
begin
  if not is_guardian_of(p_minor) then raise exception 'Je bent niet gekoppeld aan dit kind.'; end if;
  if not exists (select 1 from request_matches where request_id = p_request and sitter_id = p_minor) then
    raise exception 'Dit verzoek is niet aan je kind gestuurd.';
  end if;
  if exists (select 1 from bookings where request_id = p_request and sitter_id = p_minor and status = 'bevestigd') then
    raise exception 'Deze afspraak is al bevestigd. Annuleer hem bij Afspraken.';
  end if;
  update bookings set status = 'geannuleerd', cancelled_at = now(), cancelled_by = auth.uid(),
    cancel_reason = 'Ouder/verzorger van de oppas heeft afgezegd'
    where request_id = p_request and sitter_id = p_minor and status = 'voorgesteld';
  v_had_proposal := found;
  delete from responses where request_id = p_request and sitter_id = p_minor;
  insert into responses(request_id, sitter_id, answer) values (p_request, p_minor, 'afgewezen');
  update notification_log set status = 'overgeslagen', reason = 'ouder/verzorger heeft afgezegd'
    where request_id = p_request and user_id = p_minor and status = 'gepland';
  if v_had_proposal then
    perform emit('proposal_declined', jsonb_build_object('request_id', p_request, 'sitter_id', p_minor));
  end if;
  perform emit('guardian_declined', jsonb_build_object('request_id', p_request, 'minor_id', p_minor, 'by', auth.uid()));
end $$;

-- ---------------------------------------------------------------- uren en betalen

create or replace function public.set_payment_details(p_iban text, p_pay_link text) returns void
language plpgsql security definer set search_path = public as $$
declare v_iban text := upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g'));
begin
  if auth.uid() is null then raise exception 'Log eerst in.'; end if;
  if v_iban <> '' and v_iban !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{8,30}$' then raise exception 'Dit lijkt geen geldig IBAN.'; end if;
  if coalesce(p_pay_link, '') <> '' and p_pay_link !~ '^https://' then raise exception 'Een betaallink begint met https://'; end if;
  update user_private set iban = v_iban, pay_link = coalesce(p_pay_link, '') where user_id = auth.uid();
end $$;

-- Wie mag namens welke kant iets doen? 'ouder' = de vragende ouder, 'oppas' = oppas of diens gekoppelde ouder.
create or replace function public.booking_side(b bookings) returns text
language sql stable security definer set search_path = public as $$
  select case when b.parent_id = auth.uid() then 'ouder'
              when b.sitter_id = auth.uid() or is_guardian_of(b.sitter_id) then 'oppas' end
$$;

create or replace function public.submit_hours(p_booking uuid, p_start time, p_end time, p_rate numeric, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b bookings; o request_occurrences; v_side text; v_hours numeric; h hours_claims;
begin
  select * into b from bookings where id = p_booking;
  if b.id is null then raise exception 'Afspraak niet gevonden.'; end if;
  v_side := booking_side(b);
  if v_side is null then raise exception 'Dit is niet jouw afspraak.'; end if;
  if b.status not in ('bevestigd', 'afgerond') then raise exception 'Uren doorgeven kan alleen bij een bevestigde afspraak.'; end if;
  select * into o from request_occurrences where id = b.occurrence_id;
  if (o.date + (select start_time from requests where id = b.request_id)) at time zone 'Europe/Amsterdam' > now() then
    raise exception 'Uren doorgeven kan zodra het oppassen begonnen is.';
  end if;
  select * into h from hours_claims where booking_id = p_booking;
  if h.status = 'bevestigd' then raise exception 'De uren zijn al bevestigd.'; end if;
  v_hours := round((extract(epoch from upper(slot_range(o.date, p_start, p_end)) - lower(slot_range(o.date, p_start, p_end))) / 3600)::numeric, 2);
  if v_hours <= 0 or v_hours > 24 then raise exception 'Controleer de begin- en eindtijd.'; end if;
  if p_rate is null or p_rate < 0 or p_rate >= 100 then raise exception 'Controleer het uurtarief.'; end if;
  insert into hours_claims(booking_id, submitted_by, start_time, end_time, hours, rate, amount, note)
    values (p_booking, auth.uid(), p_start, p_end, v_hours, p_rate, round(v_hours * p_rate, 2), coalesce(p_note, ''))
    on conflict (booking_id) do update set submitted_by = excluded.submitted_by, start_time = excluded.start_time,
      end_time = excluded.end_time, hours = excluded.hours, rate = excluded.rate, amount = excluded.amount,
      note = excluded.note, status = 'ingediend', answered_by = null, answered_at = null, answer_note = '',
      created_at = now()
    returning * into h;
  perform emit('hours_submitted', jsonb_build_object('booking_id', p_booking, 'by', auth.uid(), 'side', v_side));
  return to_jsonb(h);
end $$;

create or replace function public.answer_hours(p_booking uuid, p_accept boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare b bookings; h hours_claims; v_side text; v_sub_side text;
begin
  select * into b from bookings where id = p_booking;
  select * into h from hours_claims where booking_id = p_booking;
  if b.id is null or h.booking_id is null then raise exception 'Er zijn nog geen uren doorgegeven.'; end if;
  v_side := booking_side(b);
  if v_side is null then raise exception 'Dit is niet jouw afspraak.'; end if;
  if h.status <> 'ingediend' then raise exception 'Deze uren zijn al beantwoord.'; end if;
  v_sub_side := case when h.submitted_by = b.parent_id then 'ouder' else 'oppas' end;
  if v_side = v_sub_side then raise exception 'De andere partij moet de uren bevestigen.'; end if;
  update hours_claims set status = case when p_accept then 'bevestigd' else 'afgewezen' end,
    answered_by = auth.uid(), answered_at = now(), answer_note = coalesce(p_note, '')
    where booking_id = p_booking;
  perform emit('hours_answered', jsonb_build_object('booking_id', p_booking, 'by', auth.uid(), 'accepted', p_accept));
end $$;

create or replace function public.mark_paid(p_booking uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b bookings;
begin
  select * into b from bookings where id = p_booking;
  if b.id is null or booking_side(b) is null then raise exception 'Dit is niet jouw afspraak.'; end if;
  update hours_claims set paid_at = coalesce(paid_at, now()) where booking_id = p_booking and status = 'bevestigd';
  if not found then raise exception 'Eerst moeten de uren bevestigd zijn.'; end if;
end $$;

create or replace function public.svc_hours_context(p_booking uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('booking', to_jsonb(b), 'hours', to_jsonb(h), 'date', o.date,
    'names', (select coalesce(jsonb_object_agg(id, first_name), '{}') from profiles where id in (b.parent_id, b.sitter_id, h.submitted_by, h.answered_by)))
  from bookings b join request_occurrences o on o.id = b.occurrence_id
  left join hours_claims h on h.booking_id = b.id where b.id = p_booking
$$;

-- ---------------------------------------------------------------- meldingen / privacy

create or replace function public.my_notifications() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at desc), '[]')
  from (select * from notification_log where user_id = auth.uid() order by created_at desc limit 100) n
$$;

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
    'gekozen_eindtijden', my_shift_ends(),
    'reacties', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from responses x where sitter_id = auth.uid()),
    'meldingen', my_notifications(),
    'mijn_meldingen_aan_beheer', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from reports r where reporter_id = auth.uid()))
$$;

-- Verwijdert alle gegevens. De server verwijdert daarna ook het inlog-account (auth.users),
-- waardoor alles via "on delete cascade" weg is. Deze functie doet het deel in public.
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

-- ---------------------------------------------------------------- beheer

-- ---------------------------------------------------------------- bijdrage en doneren

-- Vaste code per lid, zodat de beheerder een betaling in bunq kan herkennen.
create or replace function public.fee_code(p_user uuid) returns text
language sql immutable as $$
  select 'OPPAS-' || upper(substr(md5(p_user::text), 1, 5))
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

-- ---------------------------------------------------------------- spoedoproep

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

-- ---------------------------------------------------------------- chat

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

create or replace function public.successful_bookings(p_parent uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from bookings b
  join request_occurrences o on o.id = b.occurrence_id join requests r on r.id = b.request_id
  where b.parent_id = p_parent and b.status in ('bevestigd', 'afgerond')
    and upper(slot_range(o.date, r.start_time, r.end_time)) < now()
$$;

-- Doneren: bunq.me-naam, eigen code, en of de app één keer vriendelijk mag vragen (na 3 geslaagde beurten).
create or replace function public.my_fees() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := require_member(); v_set app_settings;
begin
  select * into v_set from app_settings;
  return jsonb_build_object(
    'bunq_me', v_set.bunq_me, 'code', fee_code(v_uid),
    'donation_due', v_set.bunq_me <> '' and successful_bookings(v_uid) >= 3
      and (select donation_asked_at is null and not is_admin from profiles where id = v_uid));
end $$;

create or replace function public.donation_seen() returns void
language sql security definer set search_path = public as $$
  update profiles set donation_asked_at = now() where id = auth.uid()
$$;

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
    bunq_me = regexp_replace(trim(coalesce(p_bunq_me, '')), '^(https?://)?(www\.)?bunq\.me/', '')
    where true; -- Supabase weigert een UPDATE zonder WHERE
end $$;

create or replace function public.require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Alleen voor de beheerder.' using errcode = '42501'; end if;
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

create or replace function public.sms_spent_this_month() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(cost_eur), 0) from notification_log
  where channel = 'sms' and status in ('verzonden', 'gesimuleerd')
    and sent_at >= date_trunc('month', now() at time zone 'Europe/Amsterdam') at time zone 'Europe/Amsterdam'
$$;

create or replace function public.admin_create_invite(p_label text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v invites;
begin
  perform require_admin();
  insert into invites(label, created_by) values (coalesce(p_label, ''), auth.uid()) returning * into v;
  return jsonb_build_object('token', v.token, 'expires_at', v.expires_at);
end $$;

create or replace function public.admin_revoke_invite(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  delete from invites where id = p_id and used_at is null;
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

create or replace function public.admin_save_street(p_name text, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  insert into streets(name, active) values (trim(p_name), p_active)
  on conflict (name) do update set active = excluded.active;
end $$;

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

create or replace function public.admin_update_settings(
  p_wijk text, p_sms_enabled boolean, p_limit numeric, p_cost numeric
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update app_settings set wijk_name = coalesce(nullif(trim(p_wijk), ''), wijk_name),
    sms_enabled = p_sms_enabled, sms_monthly_limit_eur = greatest(0, p_limit), sms_cost_eur = greatest(0, p_cost)
    where true; -- Supabase weigert een UPDATE zonder WHERE
end $$;

create or replace function public.admin_set_priority(p_minutes int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update app_settings set admin_priority_minutes = least(240, greatest(0, coalesce(p_minutes, 0)))
    where true; -- Supabase weigert een UPDATE zonder WHERE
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

create or replace function public.is_guardian_of_x(p_minor uuid, p_guardian uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from guardian_links where minor_id = p_minor and guardian_id = p_guardian)
$$;

create or replace function public.admin_handle_report(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update reports set handled_at = now() where id = p_id;
end $$;

-- ---------------------------------------------------------------- service (server)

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

create or replace function public.svc_save_matches(p_request uuid, p_matches jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare m jsonb;
begin
  for m in select * from jsonb_array_elements(p_matches) loop
    insert into request_matches(request_id, sitter_id, fit_occurrence_ids, total_count, over_budget, notified_at)
      values (p_request, (m->>'sitter_id')::uuid,
              array(select jsonb_array_elements_text(m->'fit_occurrence_ids'))::uuid[],
              (m->>'total_count')::int, coalesce((m->>'over_budget')::boolean, false), now())
    on conflict (request_id, sitter_id) do update set fit_occurrence_ids = excluded.fit_occurrence_ids,
      total_count = excluded.total_count, over_budget = excluded.over_budget;
  end loop;
end $$;

-- Gegevens om iemand te bereiken (alleen voor de server).
create or replace function public.svc_recipients(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'first_name', p.first_name, 'channels', to_jsonb(p.contact_channels),
    'email', up.email, 'phone', up.phone, 'is_minor', coalesce(member_age(p.id) < 18, false),
    'status', p.status,
    'guardian_ids', (select coalesce(jsonb_agg(guardian_id), '[]') from guardian_links g where g.minor_id = p.id),
    'push', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]')
             from push_subscriptions s where s.user_id = p.id))), '[]')
  from profiles p left join user_private up on up.user_id = p.id
  where p.id = any(p_ids)
$$;

create or replace function public.svc_claim_events(p_limit int default 50) returns jsonb
language sql security definer set search_path = public as $$
  with c as (
    update events set processed_at = now()
    where id in (select id from events where processed_at is null order by id limit p_limit for update skip locked)
    returning *)
  select coalesce(jsonb_agg(to_jsonb(c) order by id), '[]') from c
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

create or replace function public.svc_insert_notifications(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; v_out jsonb := '[]'; v_id uuid;
begin
  for v in select * from jsonb_array_elements(p_rows) loop
    insert into notification_log(user_id, kind, channel, title, body, url, status, reason, request_id, booking_id,
                                 scheduled_for, escalation_step, dedupe_key)
    values ((v->>'user_id')::uuid, v->>'kind', v->>'channel', v->>'title', v->>'body', coalesce(v->>'url', '/'),
            coalesce(v->>'status', 'gepland'), coalesce(v->>'reason', ''), (v->>'request_id')::uuid,
            (v->>'booking_id')::uuid, coalesce((v->>'scheduled_for')::timestamptz, now()),
            coalesce((v->>'escalation_step')::int, 0), v->>'dedupe_key')
    on conflict (dedupe_key) do nothing
    returning id into v_id;
    if v_id is not null then v_out := v_out || to_jsonb(v_id); end if;
  end loop;
  return v_out;
end $$;

-- Geplande meldingen die nu verstuurd moeten worden, met alles wat de server nodig heeft.
create or replace function public.svc_due_notifications(p_now timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(n) || jsonb_build_object(
      'responded', exists (select 1 from responses x where x.request_id = n.request_id and x.sitter_id = n.user_id),
      'request_open', coalesce((select status = 'open' from requests r where r.id = n.request_id), true),
      'is_urgent', coalesce((select is_urgent from requests r where r.id = n.request_id), false))
    order by n.scheduled_for), '[]')
  from notification_log n where n.status = 'gepland' and n.scheduled_for <= p_now
$$;

create or replace function public.svc_mark_notification(p_id uuid, p_status text, p_reason text, p_cost numeric)
returns void language sql security definer set search_path = public as $$
  update notification_log set status = p_status, reason = coalesce(p_reason, ''), cost_eur = coalesce(p_cost, 0),
    sent_at = case when p_status in ('verzonden', 'gesimuleerd') then now() else sent_at end
  where id = p_id
$$;

create or replace function public.svc_sms_budget() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('enabled', sms_enabled, 'limit', sms_monthly_limit_eur, 'cost', sms_cost_eur,
                            'spent', sms_spent_this_month(), 'reminder_hour', reminder_hour, 'wijk', wijk_name,
                            'admins', (select coalesce(jsonb_agg(id), '[]') from profiles where is_admin and status = 'active'))
  from app_settings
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
  -- Oude vrije momenten weg; gezondheidsinformatie in een oppasbriefje bewaren we hooguit een jaar na de laatste wijziging.
  delete from sitter_offers where date < v_local::date - 1;
  update sitter_notes set health = '' where health <> '' and updated_at < p_now - interval '1 year';
  update app_settings set cron_last_at = p_now where true;
  return jsonb_build_object('reminders', v_rem, 'feedback', v_fb,
    'names', (select coalesce(jsonb_object_agg(id, first_name), '{}') from profiles));
end $$;

create or replace function public.svc_delete_push(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint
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
  public.create_request(text, date, date, time, time, numeric, boolean, int, int[], int, text, boolean, int, text[], int, uuid),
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
  public.set_shift_end(uuid, uuid, time), public.my_shift_ends(), public.shift_end_info(uuid, uuid),
  public.fee_request(uuid), public.fee_opened(uuid),
  public.my_regulars(), public.open_to_all(uuid), public.repeat_families(uuid), public.my_repeat_count(), public.set_show_repeat(boolean),
  public.my_sitter_note(), public.save_sitter_note(jsonb, boolean), public.read_sitter_note(uuid), public.has_sitter_note(uuid),
  public.my_offers(), public.add_offer(date, time, time), public.delete_offer(uuid), public.open_offers()
to authenticated;

-- De svc_-functies zijn alleen voor de server (service_role).
grant execute on all functions in schema public to service_role;
