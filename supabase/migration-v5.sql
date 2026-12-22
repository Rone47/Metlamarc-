-- Migration v5: case studies you can publish from the admin, support tickets,
-- and (optional, step 4) database-level MFA enforcement for admins.
--
-- ADDITIVE ONLY. Run after migration-v4.sql, in the Supabase SQL Editor.
-- Take a backup first. Safe to re-run.

-- ===========================================================================
-- 0. Helper: the signed-in user's client company
-- ===========================================================================

create or replace function public.my_client_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select client_id from public.profiles where id = auth.uid();
$$;

-- ===========================================================================
-- 1. Case studies
--    Private by default (published = false). Admins publish or unpublish
--    from the portal's "Case Studies" tab; the public website shows only
--    published rows. RLS enforces this, not the website code.
-- ===========================================================================

create table if not exists public.case_studies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 160),
  client_name text not null check (char_length(client_name) between 1 and 160),
  category text check (char_length(category) <= 60),
  summary text check (char_length(summary) <= 600),
  challenge text check (char_length(challenge) <= 3000),
  solution text check (char_length(solution) <= 3000),
  stack text[] not null default '{}',
  outcomes text[] not null default '{}',
  url text check (url is null or url ~* '^https?://'),
  published boolean not null default false,
  client_approved boolean not null default false,
  published_at timestamptz,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Cannot publish without recording that the client approved being named.
  constraint case_studies_publish_requires_approval check (not published or client_approved)
);

create index if not exists case_studies_published_idx on public.case_studies (published, sort_order);

alter table public.case_studies enable row level security;

drop policy if exists "case_studies_public_select" on public.case_studies;
create policy "case_studies_public_select" on public.case_studies for select
  using (published or public.is_admin());

drop policy if exists "case_studies_admin_write" on public.case_studies;
create policy "case_studies_admin_write" on public.case_studies for all
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.case_studies_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if new.published and (tg_op = 'INSERT' or not old.published) then
    new.published_at := now();
  elsif not new.published then
    new.published_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists case_studies_touch on public.case_studies;
create trigger case_studies_touch before insert or update on public.case_studies
  for each row execute function public.case_studies_touch();

drop trigger if exists audit_case_studies on public.case_studies;
create trigger audit_case_studies after insert or update or delete on public.case_studies
  for each row execute function public.write_audit_log();

-- Seed the client projects as PRIVATE drafts. They stay hidden until an admin
-- ticks "client approved" and publishes them. Existing rows are never overwritten.
insert into public.case_studies (slug, name, client_name, category, summary, sort_order) values
  ('flank-funded', 'Flank Funded', 'Flank Funded', 'Fintech', 'Prop trading platform with supporting infrastructure.', 10),
  ('house-of-scents', 'The House of Scents', 'The House of Scents', 'E-commerce', 'Modern e-commerce platform.', 20),
  ('vapor-connect', 'Vapor Connect', 'Vapor Ministries', 'Ministry', 'Digital ministry platform.', 30)
on conflict (slug) do nothing;

-- ===========================================================================
-- 2. Support tickets
-- ===========================================================================

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  subject text not null check (char_length(subject) between 1 and 200),
  category text not null default 'technical' check (category in ('technical', 'billing', 'hosting', 'security', 'project', 'other')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting_client', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  author_id uuid default auth.uid() references auth.users(id) on delete set null,
  author_role text not null check (author_role in ('client', 'admin')),
  body text not null check (char_length(body) between 1 and 10000),
  internal boolean not null default false,
  created_at timestamptz not null default now(),
  constraint ticket_messages_internal_admin_only check (not internal or author_role = 'admin')
);

create index if not exists tickets_client_idx on public.tickets (client_id, last_message_at desc);
create index if not exists tickets_status_idx on public.tickets (status, last_message_at desc);
create index if not exists ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);

alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;

-- Tickets: clients see and open tickets for their own company only.
drop policy if exists "tickets_select" on public.tickets;
create policy "tickets_select" on public.tickets for select
  using (public.is_admin() or client_id = public.my_client_id());

drop policy if exists "tickets_insert" on public.tickets;
create policy "tickets_insert" on public.tickets for insert
  with check (
    public.is_admin()
    or (client_id = public.my_client_id() and created_by = auth.uid() and status = 'open')
  );

-- Only staff change status / priority, or delete.
drop policy if exists "tickets_admin_update" on public.tickets;
create policy "tickets_admin_update" on public.tickets for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "tickets_admin_delete" on public.tickets;
create policy "tickets_admin_delete" on public.tickets for delete using (public.is_admin());

-- Messages: clients never see internal staff notes.
drop policy if exists "ticket_messages_select" on public.ticket_messages;
create policy "ticket_messages_select" on public.ticket_messages for select
  using (
    public.is_admin()
    or (
      not internal
      and exists (select 1 from public.tickets t where t.id = ticket_id and t.client_id = public.my_client_id())
    )
  );

drop policy if exists "ticket_messages_insert" on public.ticket_messages;
create policy "ticket_messages_insert" on public.ticket_messages for insert
  with check (
    (author_role = 'admin' and public.is_admin() and author_id = auth.uid())
    or (
      author_role = 'client'
      and not internal
      and author_id = auth.uid()
      and exists (
        select 1 from public.tickets t
        where t.id = ticket_id and t.client_id = public.my_client_id() and t.status <> 'closed'
      )
    )
  );

-- Keep ticket status and activity time in step with the conversation.
create or replace function public.ticket_message_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.tickets set
    last_message_at = new.created_at,
    updated_at = now(),
    status = case
      when new.internal then status
      when new.author_role = 'client' and status in ('waiting_client', 'resolved') then 'open'
      when new.author_role = 'admin' and status in ('open', 'in_progress') then 'waiting_client'
      else status
    end
  where id = new.ticket_id;
  return null;
end;
$$;

drop trigger if exists ticket_message_after_insert on public.ticket_messages;
create trigger ticket_message_after_insert after insert on public.ticket_messages
  for each row execute function public.ticket_message_after_insert();

drop trigger if exists audit_tickets on public.tickets;
create trigger audit_tickets after insert or update or delete on public.tickets
  for each row execute function public.write_audit_log();

-- ===========================================================================
-- 3. Audit log readability: let admins see who acted, by email (already
--    captured). Nothing to add here; the portal's Audit Log tab reads
--    public.audit_log (migration-v4.sql).
-- ===========================================================================

-- ===========================================================================
-- 4. OPTIONAL — database-level MFA for admins. Do this LAST, after every
--    admin has enrolled an authenticator in the portal (Security tab) and
--    signed in with it successfully. It makes all admin powers require a
--    session verified with MFA (aal2), even if someone bypasses the app.
--
--    Uncomment and run separately:
--
-- create or replace function public.is_admin()
-- returns boolean
-- language sql
-- security definer
-- stable
-- set search_path = public
-- as $$
--   select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
--      and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
-- $$;
--
--    To undo, re-run the original is_admin() definition from schema.sql.
-- ===========================================================================

-- ===========================================================================
-- Rollback (export the tables first; this deletes their data):
--   drop table if exists public.ticket_messages;
--   drop table if exists public.tickets;
--   drop function if exists public.ticket_message_after_insert();
--   drop table if exists public.case_studies;
--   drop function if exists public.case_studies_touch();
--   drop function if exists public.my_client_id();
-- ===========================================================================
