-- API role privileges (run after all migrations; included in setup-new-project.sql).
--
-- Row-Level Security decides WHICH rows a user can touch. These grants decide
-- WHICH tables each API role can reach at all. They are explicit because newer
-- Supabase projects may not expose new tables to the API automatically, and as
-- defence in depth: logged-out visitors (anon) get only what the public website needs.

grant usage on schema public to anon, authenticated;

-- Signed-in users: table access, still filtered row-by-row by RLS.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Logged-out visitors: nothing except the two public website features.
revoke all on all tables in schema public from anon;
grant select on public.case_studies to anon;  -- RLS: published rows only
grant insert on public.leads to anon;         -- RLS: status 'new', no notes; rate-limited

-- The audit log is written only by triggers; nobody writes to it through the API.
revoke insert, update, delete on public.audit_log from authenticated;

-- Website team and photos (migration-v6), when present: public read, RLS limits team to published rows.
do $$
begin
  if to_regclass('public.team_members') is not null then
    grant select on public.team_members to anon;
  end if;
  if to_regclass('public.site_media') is not null then
    grant select on public.site_media to anon;
  end if;
end $$;
