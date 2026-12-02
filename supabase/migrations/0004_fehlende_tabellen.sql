-- Die App schrieb für "Die Beraterfirma" in diese Tabellen, ohne dass es sie gab,
-- und meldete trotzdem "Gespeichert". Zugriff von Anfang an nur mit Anmeldung.

begin;

create table if not exists public.ai_strategy (
  id text primary key,
  strategy_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_maturity (
  id text primary key,
  scores jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_enablement (
  id text primary key,
  training_map jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.ai_strategy enable row level security;
alter table public.ai_maturity enable row level security;
alter table public.ai_enablement enable row level security;

drop policy if exists "ai_strategy_authenticated" on public.ai_strategy;
create policy "ai_strategy_authenticated" on public.ai_strategy
  for all to authenticated using (true) with check (true);

drop policy if exists "ai_maturity_authenticated" on public.ai_maturity;
create policy "ai_maturity_authenticated" on public.ai_maturity
  for all to authenticated using (true) with check (true);

drop policy if exists "ai_enablement_authenticated" on public.ai_enablement;
create policy "ai_enablement_authenticated" on public.ai_enablement
  for all to authenticated using (true) with check (true);

commit;
