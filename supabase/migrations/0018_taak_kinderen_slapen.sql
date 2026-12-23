-- Update 18: bij een verzoek kun je aangeven dat de kinderen al slapen. De tariefhulp rekent daarmee.

create or replace function public.request_tasks() returns text[]
language sql immutable as $$
  select array['slapen','eten','fles','luier','bad','bed','voorlezen','spelen','huiswerk','ophalen','brengen','huisdier','medicijnen']
$$;

-- Gegevens downloaden: ook de eindtijden per oppasdienst (tabel uit update 17).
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
