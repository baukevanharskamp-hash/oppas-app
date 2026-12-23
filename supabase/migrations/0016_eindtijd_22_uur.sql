-- Update 16: onder de 16 kan oppassen tot 22:00 (de grens zelf staat in matching.ts, teenEnd).
-- Een ouder kan een vroegere tijd kiezen. Wat ouders al hebben goedgekeurd, blijft staan.
alter table public.guardian_links alter column max_end_weekday set default '22:00';
alter table public.guardian_links alter column max_end_weekend set default '22:00';
update public.guardian_links set max_end_weekday = '22:00', max_end_weekend = '22:00'
  where approved_at is null and max_end_weekday = '21:00' and max_end_weekend = '23:00';
