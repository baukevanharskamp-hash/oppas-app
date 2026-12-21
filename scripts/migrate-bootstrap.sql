-- Houdt bij welke database-updates al gedraaid zijn (voor de automatische updates via GitHub).
create table if not exists public.schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);
alter table public.schema_migrations enable row level security;
revoke all on public.schema_migrations from public;
do $$ begin
  revoke all on public.schema_migrations from anon, authenticated;
exception when undefined_object then null; end $$;

-- Eerste keer: kijk wat er al met de hand gedraaid is, zodat dat niet nog eens gebeurt.
do $$
begin
  if exists (select 1 from public.schema_migrations) then return; end if;
  if to_regclass('public.profiles') is null then return; end if; -- lege database: alles draait gewoon
  insert into public.schema_migrations(name) values ('0001_schema');
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'streets' and column_name = 'outside') then
    insert into public.schema_migrations(name) values ('0002_straten'); end if;
  if to_regclass('public.allowed_postcodes') is not null then
    insert into public.schema_migrations(name) values ('0003_postcodes'); end if;
  if to_regprocedure('public.face(uuid)') is not null then
    insert into public.schema_migrations(name) values ('0004_fotos'); end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_settings' and column_name in ('unlock_price_eur', 'fee_eur')) then
    insert into public.schema_migrations(name) values ('0005_bijdrage'); end if;
  if to_regclass('public.fee_requests') is not null then
    insert into public.schema_migrations(name) values ('0006_bunqme'); end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sitter_profiles' and column_name = 'vog_self_declared') then
    insert into public.schema_migrations(name) values ('0007_rollen'); end if;
  if to_regclass('public.chat_messages') is not null then
    insert into public.schema_migrations(name) values ('0008_chat_spoed'); end if;
end $$;

select name from public.schema_migrations order by name;
