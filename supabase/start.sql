-- Oppassen in de Bouvy Wijk: eerste keer klaarzetten. Eén keer draaien.

-- 1. Een tijdelijke straat, zodat je je kunt aanmelden.
--    Echte straten voeg je later toe in de app onder Beheer.
insert into public.streets (name) values ('Bouvy Wijk (straat volgt)')
on conflict (name) do nothing;

-- 2. Wie zich als eerste aanmeldt terwijl er nog geen beheerder is, wordt beheerder.
--    Daarna doet dit niets meer.
create or replace function public.first_member_is_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where is_admin) then
    new.is_admin := true;
  end if;
  return new;
end $$;
drop trigger if exists first_member_is_admin on public.profiles;
create trigger first_member_is_admin before insert on public.profiles
  for each row execute function public.first_member_is_admin();

-- 3. Jouw eigen uitnodiging. Het resultaat onderaan is je token.
insert into public.invites (label) values ('Huishouden Bauke') returning token;
