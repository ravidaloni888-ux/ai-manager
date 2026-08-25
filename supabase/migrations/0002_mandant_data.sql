-- ─────────────────────────────────────────────────────────────────────────
-- Kundenmandate geräteübergreifend — nur für angemeldete Nutzer.
--
-- Bildet dasselbe Bucket-Modell ab, das die App lokal längst nutzt
-- (m_<mandantId>_<bucket> in localStorage): eine Zeile pro Mandant und
-- Datenbereich, als JSON. Kein Schema pro Feature nötig — neue Buckets
-- brauchen keine neue Spalte, nur einen neuen Bucket-Namen.
--
-- mandant_id = '_meta', bucket = 'mandantenliste' ist ein Sonderfall:
-- dort liegt die Liste der Kundenmandate selbst, damit ein zweites Gerät
-- überhaupt weiß, dass ein Kunde existiert, bevor es dessen Daten laden
-- kann.
--
-- WICHTIG — anders als die übrigen Tabellen dieses Projekts: Die Policy
-- verlangt eine echte Anmeldung (auth.uid() is not null). Der anonyme
-- Schlüssel im Frontend-Code reicht hier NICHT aus, lesen oder schreiben
-- kann nur, wer sich mit Passwort angemeldet hat. Kundendaten verließen
-- vorher den Browser nie — diese Policy ist die Mindestvoraussetzung,
-- damit das so bleibt, sobald sie es jetzt tun.
-- ─────────────────────────────────────────────────────────────────────────

create table if not exists public.mandant_data (
  mandant_id  text        not null,
  bucket      text        not null,
  data        jsonb       not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  primary key (mandant_id, bucket)
);

alter table public.mandant_data enable row level security;

drop policy if exists "mandant_data_authenticated" on public.mandant_data;
create policy "mandant_data_authenticated" on public.mandant_data
  for all using (auth.uid() is not null) with check (auth.uid() is not null);
