-- Die Daten von "Die Beraterfirma" nur noch für angemeldete Nutzer.
-- Demo und Kundenmandate lesen diese Tabellen nicht und laufen weiter ohne Login.
-- Voraussetzung: Neue Registrierungen sind in Supabase Auth abgeschaltet.

begin;

-- Bisher ohne Login les- und schreibbar
drop policy if exists "ai_case_checks_open" on public.ai_case_checks;
create policy "ai_case_checks_authenticated" on public.ai_case_checks
  for all to authenticated using (true) with check (true);

drop policy if exists "allow all" on public.ai_risks;
create policy "ai_risks_authenticated" on public.ai_risks
  for all to authenticated using (true) with check (true);

-- Bisher ohne Login lesbar
drop policy if exists "read_public" on public.ai_use_cases;
create policy "read_authenticated" on public.ai_use_cases
  for select to authenticated using (true);

-- Angemeldete lesen hier weiter über die bestehende Schreib-Regel (für alle Aktionen)
drop policy if exists "select governance" on public.ai_governance;
drop policy if exists "anon read meetings" on public.ai_meetings;
drop policy if exists "anon read" on public.ai_coe_roles;

commit;
