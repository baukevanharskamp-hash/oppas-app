-- Update 17: bij een verzoek kun je aangeven dat de kinderen al slapen. De tariefhulp rekent daarmee.

create or replace function public.request_tasks() returns text[]
language sql immutable as $$
  select array['slapen','eten','fles','luier','bad','bed','voorlezen','spelen','huiswerk','ophalen','brengen','huisdier','medicijnen']
$$;
