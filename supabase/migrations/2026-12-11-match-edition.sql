-- Match and Cards edition (2026-12-11): a license key can now be made for the 'match' build too.
-- Paste this into the Supabase SQL editor once, then redeploy the license-admin function
-- (supabase functions deploy license-admin --no-verify-jwt).
-- The check constraint on licenses.edition has Postgres' default name licenses_edition_check.
alter table public.licenses drop constraint if exists licenses_edition_check;
alter table public.licenses add constraint licenses_edition_check check (edition in ('pro','basic','cards','match'));
