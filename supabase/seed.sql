-- Voorbeelddata: 5 ouders, 6 oppassers (waarvan 2 tieners met gekoppelde ouder) en een beheerder.
-- Alle namen, telefoonnummers en e-mailadressen zijn verzonnen. De straatnamen zijn voorbeelden:
-- vervang ze in Beheer door de echte straten van de wijk.
-- Datums zijn relatief aan vandaag, zodat de demo altijd "vers" is.

insert into public.streets (id, name) values
  ('00000000-0000-4000-8000-000000000a01', 'Voorbeeldstraat'),
  ('00000000-0000-4000-8000-000000000a02', 'Kastanjelaan'),
  ('00000000-0000-4000-8000-000000000a03', 'Vestingpad'),
  ('00000000-0000-4000-8000-000000000a04', 'Sluisweg'),
  ('00000000-0000-4000-8000-000000000a05', 'Kruitmolenhof');

insert into public.households (id, label) values
  ('00000000-0000-4000-8000-000000000b01', 'Fam. de Vries'),
  ('00000000-0000-4000-8000-000000000b02', 'Fam. Jansen'),
  ('00000000-0000-4000-8000-000000000b03', 'Fam. El Amrani'),
  ('00000000-0000-4000-8000-000000000b04', 'Fam. Bakker'),
  ('00000000-0000-4000-8000-000000000b05', 'Fam. Visser'),
  ('00000000-0000-4000-8000-000000000b06', 'Noor'),
  ('00000000-0000-4000-8000-000000000b07', 'Ahmed'),
  ('00000000-0000-4000-8000-000000000b08', 'Ingrid'),
  ('00000000-0000-4000-8000-000000000b09', 'Ruben');

-- id-schema: ...c01-c05 ouders, ...d01-d06 oppassers
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000c01', 'marieke@example.com'),
  ('00000000-0000-4000-8000-000000000c02', 'joost@example.com'),
  ('00000000-0000-4000-8000-000000000c03', 'fatima@example.com'),
  ('00000000-0000-4000-8000-000000000c04', 'sanne@example.com'),
  ('00000000-0000-4000-8000-000000000c05', 'pieter@example.com'),
  ('00000000-0000-4000-8000-000000000d01', 'lotte@example.com'),
  ('00000000-0000-4000-8000-000000000d02', 'daan@example.com'),
  ('00000000-0000-4000-8000-000000000d03', 'noor@example.com'),
  ('00000000-0000-4000-8000-000000000d04', 'ahmed@example.com'),
  ('00000000-0000-4000-8000-000000000d05', 'ingrid@example.com'),
  ('00000000-0000-4000-8000-000000000d06', 'ruben@example.com');

insert into public.profiles (id, household_id, first_name, street_id, is_parent, is_sitter, is_admin, status, contact_channels) values
  ('00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000b01', 'Marieke', '00000000-0000-4000-8000-000000000a01', true, false, true, 'active', '{push,email,sms}'),
  ('00000000-0000-4000-8000-000000000c02', '00000000-0000-4000-8000-000000000b02', 'Joost', '00000000-0000-4000-8000-000000000a02', true, false, false, 'active', '{email,push}'),
  ('00000000-0000-4000-8000-000000000c03', '00000000-0000-4000-8000-000000000b03', 'Fatima', '00000000-0000-4000-8000-000000000a03', true, true, false, 'active', '{push,sms}'),
  ('00000000-0000-4000-8000-000000000c04', '00000000-0000-4000-8000-000000000b04', 'Sanne', '00000000-0000-4000-8000-000000000a04', true, false, false, 'active', '{push,email}'),
  ('00000000-0000-4000-8000-000000000c05', '00000000-0000-4000-8000-000000000b05', 'Pieter', '00000000-0000-4000-8000-000000000a05', true, false, false, 'active', '{email,push}'),
  ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000b04', 'Lotte', '00000000-0000-4000-8000-000000000a04', false, true, false, 'active', '{push,email}'),
  ('00000000-0000-4000-8000-000000000d02', '00000000-0000-4000-8000-000000000b05', 'Daan', '00000000-0000-4000-8000-000000000a05', false, true, false, 'pending', '{push,email}'),
  ('00000000-0000-4000-8000-000000000d03', '00000000-0000-4000-8000-000000000b06', 'Noor', '00000000-0000-4000-8000-000000000a02', false, true, false, 'active', '{push,sms,email}'),
  ('00000000-0000-4000-8000-000000000d04', '00000000-0000-4000-8000-000000000b07', 'Ahmed', '00000000-0000-4000-8000-000000000a03', false, true, false, 'active', '{email,sms}'),
  ('00000000-0000-4000-8000-000000000d05', '00000000-0000-4000-8000-000000000b08', 'Ingrid', '00000000-0000-4000-8000-000000000a01', false, true, false, 'active', '{sms,email}'),
  ('00000000-0000-4000-8000-000000000d06', '00000000-0000-4000-8000-000000000b09', 'Ruben', '00000000-0000-4000-8000-000000000a05', false, true, false, 'active', '{push,email}');

-- Demo: avatars, zodat je ziet hoe het eruitziet.
update public.profiles set photo_url = 'avatar:' || v.k from (values
  ('Marieke','a2'),('Joost','a8'),('Fatima','a9'),('Sanne','a4'),('Pieter','a12'),('Lotte','a6'),
  ('Daan','a10'),('Noor','a7'),('Ahmed','a5'),('Ingrid','a11'),('Ruben','a1')) v(n, k)
where first_name = v.n;

insert into public.user_private (user_id, last_name, phone, email) values
  ('00000000-0000-4000-8000-000000000c01', 'de Vries', '+31600000001', 'marieke@example.com'),
  ('00000000-0000-4000-8000-000000000c02', 'Jansen', '+31600000002', 'joost@example.com'),
  ('00000000-0000-4000-8000-000000000c03', 'El Amrani', '+31600000003', 'fatima@example.com'),
  ('00000000-0000-4000-8000-000000000c04', 'Bakker', '+31600000004', 'sanne@example.com'),
  ('00000000-0000-4000-8000-000000000c05', 'Visser', '+31600000005', 'pieter@example.com'),
  ('00000000-0000-4000-8000-000000000d01', 'Bakker', '+31600000011', 'lotte@example.com'),
  ('00000000-0000-4000-8000-000000000d02', 'Visser', '+31600000012', 'daan@example.com'),
  ('00000000-0000-4000-8000-000000000d03', 'Hendriks', '+31600000013', 'noor@example.com'),
  ('00000000-0000-4000-8000-000000000d04', 'Yilmaz', '+31600000014', 'ahmed@example.com'),
  ('00000000-0000-4000-8000-000000000d05', 'Smit', '+31600000015', 'ingrid@example.com'),
  ('00000000-0000-4000-8000-000000000d06', 'Mulder', '+31600000016', 'ruben@example.com');

insert into public.user_address (user_id, house_number) values
  ('00000000-0000-4000-8000-000000000c01', '12'), ('00000000-0000-4000-8000-000000000c02', '3a'),
  ('00000000-0000-4000-8000-000000000c03', '41'), ('00000000-0000-4000-8000-000000000c04', '7'),
  ('00000000-0000-4000-8000-000000000c05', '22'), ('00000000-0000-4000-8000-000000000d01', '7'),
  ('00000000-0000-4000-8000-000000000d02', '22'), ('00000000-0000-4000-8000-000000000d03', '9'),
  ('00000000-0000-4000-8000-000000000d04', '15'), ('00000000-0000-4000-8000-000000000d05', '2'),
  ('00000000-0000-4000-8000-000000000d06', '30');

insert into public.user_birthdate (user_id, birthdate) values
  ('00000000-0000-4000-8000-000000000c01', current_date - interval '41 years'),
  ('00000000-0000-4000-8000-000000000c02', current_date - interval '38 years'),
  ('00000000-0000-4000-8000-000000000c03', current_date - interval '36 years'),
  ('00000000-0000-4000-8000-000000000c04', current_date - interval '44 years'),
  ('00000000-0000-4000-8000-000000000c05', current_date - interval '47 years'),
  ('00000000-0000-4000-8000-000000000d01', current_date - interval '15 years 3 months'),
  ('00000000-0000-4000-8000-000000000d02', current_date - interval '16 years 1 month'),
  ('00000000-0000-4000-8000-000000000d03', current_date - interval '21 years 5 months'),
  ('00000000-0000-4000-8000-000000000d04', current_date - interval '34 years'),
  ('00000000-0000-4000-8000-000000000d05', current_date - interval '67 years'),
  ('00000000-0000-4000-8000-000000000d06', current_date - interval '19 years 8 months');

-- Lotte (15) is goedgekeurd door Sanne. Daan (16) wacht nog op goedkeuring van Pieter.
insert into public.guardian_links (minor_id, guardian_id, approved_at, max_end_weekday, max_end_weekend) values
  ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000c04', now(), '21:30', '23:30'),
  ('00000000-0000-4000-8000-000000000d02', '00000000-0000-4000-8000-000000000c05', null, '21:00', '23:00');

insert into public.sitter_profiles (user_id, experience_tags, experience_text, hourly_rate) values
  ('00000000-0000-4000-8000-000000000c03', '{peuters,schoolkinderen}', 'Moeder van twee, pas graag af en toe op bij buren.', 8),
  ('00000000-0000-4000-8000-000000000d01', '{schoolkinderen,huiswerk}', 'Ik pas al een jaar op mijn neefje van 6. Heb een cursus Kinder-EHBO gedaan.', 6),
  ('00000000-0000-4000-8000-000000000d02', '{schoolkinderen,sport}', 'Ik voetbal veel en vind het leuk om met kinderen buiten te spelen.', 6),
  ('00000000-0000-4000-8000-000000000d03', '{babys,peuters,schoolkinderen}', 'Pedagogiekstudent, werk ook bij de BSO.', 11),
  ('00000000-0000-4000-8000-000000000d04', '{schoolkinderen,huiswerk}', 'Vader van een tiener. Kan goed helpen met rekenen.', 10),
  ('00000000-0000-4000-8000-000000000d05', '{babys,peuters}', 'Oma van vier kleinkinderen. Overdag en vroege avond.', 7),
  ('00000000-0000-4000-8000-000000000d06', '{schoolkinderen,sport}', 'Student, vaak thuis in de avond om te studeren.', 9);

-- Weekrooster (1 = maandag ... 7 = zondag)
insert into public.availability_rules (user_id, weekday, start_time, end_time, kind)
select '00000000-0000-4000-8000-000000000d01'::uuid, d, '15:00'::time, '21:30'::time, 'beschikbaar' from generate_series(1, 5) d
union all select '00000000-0000-4000-8000-000000000d01', d, '10:00', '23:30', 'beschikbaar' from generate_series(6, 7) d
union all select '00000000-0000-4000-8000-000000000d02', d, '15:00', '21:00', 'beschikbaar' from generate_series(1, 7) d
union all select '00000000-0000-4000-8000-000000000d03', d, '17:00', '01:00', 'beschikbaar' from generate_series(1, 7) d
union all select '00000000-0000-4000-8000-000000000d03', 4, '17:00', '23:00', 'niet_beschikbaar' -- donderdagavond werken
union all select '00000000-0000-4000-8000-000000000d04', d, '18:00', '23:30', 'beschikbaar' from generate_series(5, 6) d
union all select '00000000-0000-4000-8000-000000000d05', d, '08:00', '20:00', 'beschikbaar' from generate_series(1, 5) d
union all select '00000000-0000-4000-8000-000000000d06', d, '18:00', '00:00', 'beschikbaar' from generate_series(1, 7) d
union all select '00000000-0000-4000-8000-000000000c03', d, '09:00', '17:00', 'beschikbaar' from generate_series(6, 7) d;

-- Ruben is over drie weken een week op vakantie.
insert into public.availability_exceptions (user_id, start_date, end_date, reason) values
  ('00000000-0000-4000-8000-000000000d06', current_date + 21, current_date + 28, 'Wintersport');

-- Een afgeronde afspraak van vorige week (Marieke ↔ Noor) en een bevestigde voor overmorgen.
insert into public.requests (id, parent_id, household_id, kind, start_date, start_time, end_time, budget_per_hour,
  children_count, children_ages, min_sitter_age, note, status, created_at) values
  ('00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000b01',
   'eenmalig', current_date - 6, '19:00', '23:00', 12, 2, '{4,7}', 16, 'Kinderen liggen om 20:00 in bed.', 'ingevuld', now() - interval '9 days'),
  ('00000000-0000-4000-8000-000000000e02', '00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000b01',
   'eenmalig', current_date + 2, '18:30', '22:30', 12, 2, '{4,7}', 16, '', 'ingevuld', now() - interval '1 day');
insert into public.request_occurrences (id, request_id, date, status) values
  ('00000000-0000-4000-8000-000000000f01', '00000000-0000-4000-8000-000000000e01', current_date - 6, 'ingevuld'),
  ('00000000-0000-4000-8000-000000000f02', '00000000-0000-4000-8000-000000000e02', current_date + 2, 'ingevuld');
insert into public.request_matches (request_id, sitter_id, fit_occurrence_ids, total_count, notified_at) values
  ('00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000d03', '{00000000-0000-4000-8000-000000000f01}', 1, now()),
  ('00000000-0000-4000-8000-000000000e02', '00000000-0000-4000-8000-000000000d03', '{00000000-0000-4000-8000-000000000f02}', 1, now());
insert into public.responses (request_id, sitter_id, answer) values
  ('00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000d03', 'interesse'),
  ('00000000-0000-4000-8000-000000000e02', '00000000-0000-4000-8000-000000000d03', 'interesse');
insert into public.bookings (request_id, occurrence_id, parent_id, sitter_id, status, confirmed_at, feedback_asked_at) values
  ('00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000f01', '00000000-0000-4000-8000-000000000c01',
   '00000000-0000-4000-8000-000000000d03', 'afgerond', now() - interval '8 days', now() - interval '6 days'),
  ('00000000-0000-4000-8000-000000000e02', '00000000-0000-4000-8000-000000000f02', '00000000-0000-4000-8000-000000000c01',
   '00000000-0000-4000-8000-000000000d03', 'bevestigd', now() - interval '20 hours', null);

-- Open verzoeken: de server berekent de matches en stuurt meldingen via de outbox.
insert into public.requests (id, parent_id, household_id, kind, start_date, start_time, end_time, budget_per_hour,
  allow_over_budget, children_count, children_ages, min_sitter_age, note) values
  ('00000000-0000-4000-8000-000000000e03', '00000000-0000-4000-8000-000000000c02', '00000000-0000-4000-8000-000000000b02',
   'eenmalig', current_date + 4, '19:00', '23:00', 10, true, 1, '{5}', 14, 'Hij slaapt meestal snel. Pizza staat klaar!');
insert into public.request_occurrences (request_id, date) values
  ('00000000-0000-4000-8000-000000000e03', current_date + 4);

insert into public.requests (id, parent_id, household_id, kind, start_date, series_end_date, start_time, end_time,
  budget_per_hour, children_count, children_ages, min_sitter_age, note) values
  ('00000000-0000-4000-8000-000000000e04', '00000000-0000-4000-8000-000000000c03', '00000000-0000-4000-8000-000000000b03',
   'wekelijks', current_date + 3, current_date + 3 + 35, '16:00', '19:00', 9, 2, '{3,8}', 15, 'Elke week: ophalen van school is niet nodig, alleen thuis oppassen.');
insert into public.request_occurrences (request_id, date)
  select '00000000-0000-4000-8000-000000000e04', (current_date + 3 + 7 * n)::date from generate_series(0, 5) n;

insert into public.events (type, payload) values
  ('request_created', '{"request_id": "00000000-0000-4000-8000-000000000e03"}'),
  ('request_created', '{"request_id": "00000000-0000-4000-8000-000000000e04"}'),
  ('minor_registered', '{"minor_id": "00000000-0000-4000-8000-000000000d02", "guardian_id": "00000000-0000-4000-8000-000000000c05"}');

-- Eén ongebruikte uitnodiging om de onboarding te proberen.
insert into public.invites (token, label, created_by) values
  ('demo-uitnodiging', 'Fam. Nieuw', '00000000-0000-4000-8000-000000000c01');

-- Betaalgegevens van Noor (voorbeeld-IBAN uit de documentatie, geen echte rekening).
update public.user_private set iban = 'NL91ABNA0417164300', pay_link = 'https://bunq.me/voorbeeld'
  where user_id = '00000000-0000-4000-8000-000000000d03';

-- Demo: betalen wordt nagespeeld; voorbeeld-bunq.me voor donaties.
update public.app_settings set bunq_me = 'voorbeeld';

-- Vrije momenten die oppassers zelf doorgaven, en het oppasbriefje van Marieke.
insert into public.sitter_offers (sitter_id, date, start_time, end_time) values
  ('00000000-0000-4000-8000-000000000d06', current_date + 5, '19:00', '23:30'),
  ('00000000-0000-4000-8000-000000000d03', current_date + 6, '18:00', '23:00');
insert into public.sitter_notes (household_id, bedtime, food, house, emergency, doctor, other) values
  ('00000000-0000-4000-8000-000000000b01', 'Tim (4) om 19:30, Saar (7) om 20:15. Eerst tanden poetsen, dan één boekje.', 'Fruit of een cracker mag. Geen snoep na het eten.',
   'Wifi: staat op het briefje op de koelkast. De achterdeur klemt een beetje.', 'Bel eerst mij. Neem ik niet op, bel dan oma Els (nummer op de koelkast).', 'Huisartsenpost: nummer op de koelkast. Bij levensgevaar 112.', 'De kat mag niet naar boven.');
