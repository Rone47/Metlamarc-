-- ===========================================================================
-- METLAMARC — FULL DATABASE SETUP FOR A NEW SUPABASE PROJECT
--
-- Builds everything in one run: schema.sql + migration-v2 … v6, in order.
-- Every statement is idempotent, so re-running it is safe.
--
-- How to use:
--   1. Supabase dashboard → SQL Editor → New query.
--   2. Paste this whole file → Run.
--   3. Then follow docs/SUPABASE-SETUP.md (auth settings, first admin).
--
-- Generated from the individual files in supabase/; edit those, not this.
-- ===========================================================================



-- ###########################################################################
-- ### schema.sql
-- ###########################################################################

-- Metlamarc client/admin portal schema
-- Run this once in the Supabase SQL editor (Project > SQL Editor > New query).
-- Safe to re-run: uses "if not exists" / "or replace" where possible.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  contact_name text,
  contact_email text,
  contact_phone text,
  site_url text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  suspension_override text check (suspension_override in ('force_active', 'force_suspended')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  title text not null,
  service_type text,
  description text,
  status text not null default 'planning' check (status in ('planning', 'in_development', 'integrations', 'live', 'on_hold')),
  start_date date,
  delivered_date date,
  live_url text,
  subdomain_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  invoice_number text,
  description text,
  amount numeric(12, 2) not null default 0,
  currency text not null default 'USD',
  billing_type text not null default 'one_time' check (billing_type in ('one_time', 'recurring')),
  issue_date date not null default current_date,
  due_date date not null,
  status text not null default 'unpaid' check (status in ('unpaid', 'paid', 'void')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  category text not null,
  label text,
  amount numeric(12, 2) not null default 0,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  prospect_name text,
  prospect_company text,
  prospect_email text,
  prospect_phone text,
  quote_number text,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined', 'expired')),
  discount_type text check (discount_type in ('percent', 'fixed')),
  discount_value numeric(12, 2) not null default 0,
  currency text not null default 'USD',
  issue_date date not null default current_date,
  valid_until date,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  category text not null,
  label text,
  amount numeric(12, 2) not null default 0,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'client' check (role in ('admin', 'client')),
  client_id uuid references public.clients(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists projects_client_id_idx on public.projects(client_id);
create index if not exists invoices_client_id_idx on public.invoices(client_id);
create index if not exists invoice_items_invoice_id_idx on public.invoice_items(invoice_id);
create index if not exists quotes_client_id_idx on public.quotes(client_id);
create index if not exists quote_items_quote_id_idx on public.quote_items(quote_id);
create index if not exists profiles_client_id_idx on public.profiles(client_id);

-- ---------------------------------------------------------------------------
-- New-signup handling: auto-create a profile row for every auth user, and
-- auto-link them to a client by matching email against clients.contact_email.
-- To promote the first admin account, run this once by hand after they sign up:
--   update public.profiles set role = 'admin' where email = 'you@example.com';
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  matched_client_id uuid;
begin
  select id into matched_client_id
  from public.clients
  where lower(contact_email) = lower(new.email)
  limit 1;

  insert into public.profiles (id, email, full_name, role, client_id)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data ->> 'full_name',
    'client',
    matched_client_id
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

alter table public.clients enable row level security;
alter table public.projects enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;
alter table public.profiles enable row level security;

drop policy if exists "clients_select" on public.clients;
create policy "clients_select" on public.clients for select
  using (public.is_admin() or id = (select client_id from public.profiles where id = auth.uid()));

drop policy if exists "clients_write" on public.clients;
create policy "clients_write" on public.clients for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "projects_select" on public.projects;
create policy "projects_select" on public.projects for select
  using (public.is_admin() or client_id = (select client_id from public.profiles where id = auth.uid()));

drop policy if exists "projects_write" on public.projects;
create policy "projects_write" on public.projects for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "invoices_select" on public.invoices;
create policy "invoices_select" on public.invoices for select
  using (public.is_admin() or client_id = (select client_id from public.profiles where id = auth.uid()));

drop policy if exists "invoices_write" on public.invoices;
create policy "invoices_write" on public.invoices for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "invoice_items_select" on public.invoice_items;
create policy "invoice_items_select" on public.invoice_items for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.invoices i
      where i.id = invoice_items.invoice_id
        and i.client_id = (select client_id from public.profiles where id = auth.uid())
    )
  );

drop policy if exists "invoice_items_write" on public.invoice_items;
create policy "invoice_items_write" on public.invoice_items for all
  using (public.is_admin()) with check (public.is_admin());

-- Clients only ever see quotes once they've actually been sent (never drafts).
drop policy if exists "quotes_select" on public.quotes;
create policy "quotes_select" on public.quotes for select
  using (
    public.is_admin()
    or (
      status <> 'draft'
      and client_id = (select client_id from public.profiles where id = auth.uid())
    )
  );

drop policy if exists "quotes_write" on public.quotes;
create policy "quotes_write" on public.quotes for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "quote_items_select" on public.quote_items;
create policy "quote_items_select" on public.quote_items for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.quotes q
      where q.id = quote_items.quote_id
        and q.status <> 'draft'
        and q.client_id = (select client_id from public.profiles where id = auth.uid())
    )
  );

drop policy if exists "quote_items_write" on public.quote_items;
create policy "quote_items_write" on public.quote_items for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select
  using (public.is_admin() or id = auth.uid());

-- Only admins can change roles / client links (no self-service escalation).
drop policy if exists "profiles_write" on public.profiles;
create policy "profiles_write" on public.profiles for update
  using (public.is_admin()) with check (public.is_admin());


-- ###########################################################################
-- ### migration-v2.sql
-- ###########################################################################

-- Migration v2: itemized invoices (one-time/recurring), richer project
-- lifecycle statuses + subdomain field. Safe to run once on the existing
-- project (already has schema.sql applied). Run this in the Supabase SQL
-- Editor.

-- ---------------------------------------------------------------------------
-- Invoices: billing type + USD default
-- ---------------------------------------------------------------------------

alter table public.invoices
  add column if not exists billing_type text not null default 'one_time';

alter table public.invoices
  drop constraint if exists invoices_billing_type_check;
alter table public.invoices
  add constraint invoices_billing_type_check check (billing_type in ('one_time', 'recurring'));

alter table public.invoices
  alter column currency set default 'USD';

update public.invoices set currency = 'USD' where currency is null or currency = 'KES';

-- ---------------------------------------------------------------------------
-- Invoice line items (Database, Hosting, Third-Party Services, Domain, etc.)
-- ---------------------------------------------------------------------------

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  category text not null,
  label text,
  amount numeric(12, 2) not null default 0,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists invoice_items_invoice_id_idx on public.invoice_items(invoice_id);

alter table public.invoice_items enable row level security;

drop policy if exists "invoice_items_select" on public.invoice_items;
create policy "invoice_items_select" on public.invoice_items for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.invoices i
      where i.id = invoice_items.invoice_id
        and i.client_id = (select client_id from public.profiles where id = auth.uid())
    )
  );

drop policy if exists "invoice_items_write" on public.invoice_items;
create policy "invoice_items_write" on public.invoice_items for all
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Projects: subdomain/preview URL + development-lifecycle statuses
-- ---------------------------------------------------------------------------

alter table public.projects add column if not exists subdomain_url text;

-- Drop the old constraint FIRST — otherwise the status updates below get
-- rejected by the constraint they're migrating away from.
alter table public.projects drop constraint if exists projects_status_check;

update public.projects set status = 'in_development' where status = 'in_progress';
update public.projects set status = 'live' where status = 'completed';

alter table public.projects
  add constraint projects_status_check
  check (status in ('planning', 'in_development', 'integrations', 'live', 'on_hold'));


-- ###########################################################################
-- ### migration-v3.sql
-- ###########################################################################

-- Migration v3: price quotes for prospects/clients, with itemized pricing
-- and discounts. Safe to re-run. Run this in the Supabase SQL Editor after
-- migration-v2.sql.

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  prospect_name text,
  prospect_company text,
  prospect_email text,
  prospect_phone text,
  quote_number text,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined', 'expired')),
  discount_type text check (discount_type in ('percent', 'fixed')),
  discount_value numeric(12, 2) not null default 0,
  currency text not null default 'USD',
  issue_date date not null default current_date,
  valid_until date,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  category text not null,
  label text,
  amount numeric(12, 2) not null default 0,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists quotes_client_id_idx on public.quotes(client_id);
create index if not exists quote_items_quote_id_idx on public.quote_items(quote_id);

alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;

-- Clients only ever see quotes once they've actually been sent (never drafts).
drop policy if exists "quotes_select" on public.quotes;
create policy "quotes_select" on public.quotes for select
  using (
    public.is_admin()
    or (
      status <> 'draft'
      and client_id = (select client_id from public.profiles where id = auth.uid())
    )
  );

drop policy if exists "quotes_write" on public.quotes;
create policy "quotes_write" on public.quotes for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "quote_items_select" on public.quote_items;
create policy "quote_items_select" on public.quote_items for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.quotes q
      where q.id = quote_items.quote_id
        and q.status <> 'draft'
        and q.client_id = (select client_id from public.profiles where id = auth.uid())
    )
  );

drop policy if exists "quote_items_write" on public.quote_items;
create policy "quote_items_write" on public.quote_items for all
  using (public.is_admin()) with check (public.is_admin());


-- ###########################################################################
-- ### migration-v4.sql
-- ###########################################################################

-- Migration v4: lead capture, audit log, atomic invoice/quote saves, and
-- safer automatic client linking.
--
-- ADDITIVE ONLY: no tables, columns or rows are dropped or rewritten.
-- Before running: take a backup (Supabase > Database > Backups, or pg_dump).
-- Run once in the Supabase SQL Editor after migration-v3.sql. Safe to re-run.
-- Rollback: see the bottom of this file.

-- ===========================================================================
-- 1. Leads (website enquiry form)
-- ===========================================================================

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 120),
  company text check (char_length(company) <= 160),
  email text not null check (char_length(email) <= 200 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (char_length(phone) <= 40),
  topic text check (char_length(topic) <= 80),
  message text not null check (char_length(message) between 1 and 5000),
  source_page text check (char_length(source_page) <= 300),
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'won', 'lost', 'spam')),
  notes text
);

create index if not exists leads_created_at_idx on public.leads (created_at desc);
create index if not exists leads_email_idx on public.leads (lower(email));

alter table public.leads enable row level security;

-- Anyone may submit a lead, but only as 'new' with no internal notes.
-- Nobody but admins can read, change or delete leads.
drop policy if exists "leads_insert_public" on public.leads;
create policy "leads_insert_public" on public.leads for insert
  to anon, authenticated
  with check (status = 'new' and notes is null);

drop policy if exists "leads_admin_select" on public.leads;
create policy "leads_admin_select" on public.leads for select using (public.is_admin());

drop policy if exists "leads_admin_update" on public.leads;
create policy "leads_admin_update" on public.leads for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "leads_admin_delete" on public.leads;
create policy "leads_admin_delete" on public.leads for delete using (public.is_admin());

-- Basic abuse protection: at most 3 enquiries per email address per hour,
-- and at most 200 per hour overall.
create or replace function public.leads_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.leads
      where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many enquiries from this address. Please try again later.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.leads where created_at > now() - interval '1 hour') >= 200 then
    raise exception 'Enquiry form is temporarily busy. Please email us instead.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists leads_rate_limit on public.leads;
create trigger leads_rate_limit before insert on public.leads
  for each row execute function public.leads_rate_limit();

-- ===========================================================================
-- 2. Audit log for financial and account changes
-- ===========================================================================

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  table_name text not null,
  record_id uuid,
  action text not null,
  old_data jsonb,
  new_data jsonb
);

create index if not exists audit_log_occurred_at_idx on public.audit_log (occurred_at desc);
create index if not exists audit_log_record_idx on public.audit_log (table_name, record_id);

alter table public.audit_log enable row level security;

-- Read-only for admins. No insert/update/delete policies: rows are written
-- only by the security-definer trigger below, and can't be edited from the app.
drop policy if exists "audit_log_admin_select" on public.audit_log;
create policy "audit_log_admin_select" on public.audit_log for select using (public.is_admin());

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;

  insert into public.audit_log (actor_id, actor_email, table_name, record_id, action, old_data, new_data)
  values (
    auth.uid(),
    (select email from public.profiles where id = auth.uid()),
    tg_table_name,
    coalesce((v_new ->> 'id')::uuid, (v_old ->> 'id')::uuid),
    tg_op,
    v_old,
    v_new
  );
  return null; -- AFTER trigger: return value ignored
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['clients', 'invoices', 'quotes', 'profiles'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on public.%1$I
         for each row execute function public.write_audit_log()', t);
  end loop;
end $$;

-- ===========================================================================
-- 3. Atomic invoice / quote saves
--    Previously the app updated the header, deleted all items, then inserted
--    items in separate requests: a failure in between left an invoice with no
--    line items. These functions do it in a single transaction and compute
--    the invoice total in the database.
--    SECURITY INVOKER: existing RLS policies still apply to the caller.
-- ===========================================================================

create or replace function public.save_invoice(p_invoice_id uuid, p_invoice jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one line item is required';
  end if;

  if p_invoice_id is null then
    insert into public.invoices (client_id, project_id, invoice_number, description, billing_type, currency, amount, issue_date, due_date)
    values (
      (p_invoice ->> 'client_id')::uuid,
      nullif(p_invoice ->> 'project_id', '')::uuid,
      nullif(p_invoice ->> 'invoice_number', ''),
      p_invoice ->> 'description',
      coalesce(p_invoice ->> 'billing_type', 'one_time'),
      coalesce(p_invoice ->> 'currency', 'USD'),
      0,
      coalesce((p_invoice ->> 'issue_date')::date, current_date),
      (p_invoice ->> 'due_date')::date
    )
    returning id into v_id;
  else
    update public.invoices set
      client_id = (p_invoice ->> 'client_id')::uuid,
      project_id = nullif(p_invoice ->> 'project_id', '')::uuid,
      invoice_number = nullif(p_invoice ->> 'invoice_number', ''),
      description = p_invoice ->> 'description',
      billing_type = coalesce(p_invoice ->> 'billing_type', billing_type),
      currency = coalesce(p_invoice ->> 'currency', currency),
      issue_date = coalesce((p_invoice ->> 'issue_date')::date, issue_date),
      due_date = (p_invoice ->> 'due_date')::date
    where id = p_invoice_id
    returning id into v_id;

    if v_id is null then
      raise exception 'Invoice not found';
    end if;
    delete from public.invoice_items where invoice_id = v_id;
  end if;

  insert into public.invoice_items (invoice_id, category, label, amount, position)
  select v_id, i ->> 'category', nullif(i ->> 'label', ''), (i ->> 'amount')::numeric, coalesce((i ->> 'position')::int, ord::int - 1)
  from jsonb_array_elements(p_items) with ordinality as t(i, ord);

  update public.invoices
  set amount = (select coalesce(sum(amount), 0) from public.invoice_items where invoice_id = v_id)
  where id = v_id;

  return v_id;
end;
$$;

create or replace function public.save_quote(p_quote_id uuid, p_quote jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one line item is required';
  end if;

  if p_quote_id is null then
    insert into public.quotes (client_id, prospect_name, prospect_company, prospect_email, prospect_phone, quote_number,
                               status, issue_date, valid_until, notes, discount_type, discount_value, currency)
    values (
      nullif(p_quote ->> 'client_id', '')::uuid,
      p_quote ->> 'prospect_name', p_quote ->> 'prospect_company', p_quote ->> 'prospect_email', p_quote ->> 'prospect_phone',
      nullif(p_quote ->> 'quote_number', ''),
      coalesce(p_quote ->> 'status', 'draft'),
      coalesce((p_quote ->> 'issue_date')::date, current_date),
      nullif(p_quote ->> 'valid_until', '')::date,
      p_quote ->> 'notes',
      nullif(p_quote ->> 'discount_type', ''),
      coalesce((p_quote ->> 'discount_value')::numeric, 0),
      coalesce(p_quote ->> 'currency', 'USD')
    )
    returning id into v_id;
  else
    update public.quotes set
      client_id = nullif(p_quote ->> 'client_id', '')::uuid,
      prospect_name = p_quote ->> 'prospect_name',
      prospect_company = p_quote ->> 'prospect_company',
      prospect_email = p_quote ->> 'prospect_email',
      prospect_phone = p_quote ->> 'prospect_phone',
      quote_number = nullif(p_quote ->> 'quote_number', ''),
      status = coalesce(p_quote ->> 'status', status),
      issue_date = coalesce((p_quote ->> 'issue_date')::date, issue_date),
      valid_until = nullif(p_quote ->> 'valid_until', '')::date,
      notes = p_quote ->> 'notes',
      discount_type = nullif(p_quote ->> 'discount_type', ''),
      discount_value = coalesce((p_quote ->> 'discount_value')::numeric, 0),
      currency = coalesce(p_quote ->> 'currency', currency)
    where id = p_quote_id
    returning id into v_id;

    if v_id is null then
      raise exception 'Quote not found';
    end if;
    delete from public.quote_items where quote_id = v_id;
  end if;

  insert into public.quote_items (quote_id, category, label, amount, position)
  select v_id, i ->> 'category', nullif(i ->> 'label', ''), (i ->> 'amount')::numeric, coalesce((i ->> 'position')::int, ord::int - 1)
  from jsonb_array_elements(p_items) with ordinality as t(i, ord);

  return v_id;
end;
$$;

-- Convert a quote into an itemised invoice in one transaction.
create or replace function public.convert_quote_to_invoice(p_quote_id uuid, p_due_days int default 14)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  q public.quotes%rowtype;
  v_invoice_id uuid;
  v_subtotal numeric;
  v_discount numeric := 0;
  v_count int;
begin
  if not public.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  select * into q from public.quotes where id = p_quote_id;
  if not found then raise exception 'Quote not found'; end if;
  if q.client_id is null then raise exception 'Link this quote to an existing client before converting it'; end if;

  select coalesce(sum(amount), 0), count(*) into v_subtotal, v_count from public.quote_items where quote_id = p_quote_id;

  if q.discount_type = 'percent' then
    v_discount := v_subtotal * least(greatest(q.discount_value, 0), 100) / 100;
  elsif q.discount_type = 'fixed' then
    v_discount := least(greatest(q.discount_value, 0), v_subtotal);
  end if;

  insert into public.invoices (client_id, invoice_number, description, billing_type, currency, amount, issue_date, due_date)
  values (q.client_id, null, 'Converted from quote ' || coalesce(q.quote_number, left(q.id::text, 8)),
          'one_time', q.currency, 0, current_date, current_date + p_due_days)
  returning id into v_invoice_id;

  insert into public.invoice_items (invoice_id, category, label, amount, position)
  select v_invoice_id, category, label, amount, row_number() over (order by position) - 1
  from public.quote_items where quote_id = p_quote_id;

  if v_discount > 0 then
    insert into public.invoice_items (invoice_id, category, label, amount, position)
    values (v_invoice_id, 'Other', 'Discount applied from quote', -v_discount, v_count);
  end if;

  update public.invoices
  set amount = (select coalesce(sum(amount), 0) from public.invoice_items where invoice_id = v_invoice_id)
  where id = v_invoice_id;

  return v_invoice_id;
end;
$$;

grant execute on function public.save_invoice(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.save_quote(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.convert_quote_to_invoice(uuid, int) to authenticated;
revoke execute on function public.save_invoice(uuid, jsonb, jsonb) from anon;
revoke execute on function public.save_quote(uuid, jsonb, jsonb) from anon;
revoke execute on function public.convert_quote_to_invoice(uuid, int) from anon;

-- ===========================================================================
-- 4. Safer automatic client linking
--    Previously a new sign-up was linked to a client by email immediately,
--    even before the address was confirmed. Now the link happens only once
--    the email address is confirmed.
--    NOTE: this protects you only if "Confirm email" is ON in
--    Supabase > Authentication > Providers > Email. Check that setting.
-- ===========================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  matched_client_id uuid;
begin
  if new.email_confirmed_at is not null then
    select id into matched_client_id from public.clients
    where lower(contact_email) = lower(new.email) limit 1;
  end if;

  insert into public.profiles (id, email, full_name, role, client_id)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name', 'client', matched_client_id)
  on conflict (id) do nothing;

  return new;
end;
$$;

create or replace function public.handle_user_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    update public.profiles p
    set client_id = c.id
    from (select id from public.clients where lower(contact_email) = lower(new.email) limit 1) c
    where p.id = new.id and p.client_id is null and p.role = 'client';
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute function public.handle_user_confirmed();

-- ===========================================================================
-- Rollback (run manually only if needed; this removes v4 objects and the
-- leads/audit data they hold, so export those tables first):
--
--   drop trigger if exists on_auth_user_confirmed on auth.users;
--   drop function if exists public.handle_user_confirmed();
--   -- re-run the handle_new_user() definition from schema.sql
--   drop function if exists public.convert_quote_to_invoice(uuid, int);
--   drop function if exists public.save_quote(uuid, jsonb, jsonb);
--   drop function if exists public.save_invoice(uuid, jsonb, jsonb);
--   drop trigger if exists audit_clients on public.clients;
--   drop trigger if exists audit_invoices on public.invoices;
--   drop trigger if exists audit_quotes on public.quotes;
--   drop trigger if exists audit_profiles on public.profiles;
--   drop function if exists public.write_audit_log();
--   drop table if exists public.audit_log;
--   drop trigger if exists leads_rate_limit on public.leads;
--   drop function if exists public.leads_rate_limit();
--   drop table if exists public.leads;
--
-- The app keeps working without v4: it falls back to the previous save
-- logic and the contact form falls back to email.
-- ===========================================================================


-- ###########################################################################
-- ### migration-v5.sql
-- ###########################################################################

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


-- ###########################################################################
-- ### grants.sql
-- ###########################################################################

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


-- ###########################################################################
-- ### migration-v6.sql
-- ###########################################################################

-- Migration v6: admin-managed leadership team and website photos.
--
-- ADDITIVE ONLY: creates new tables, a storage bucket and policies. Nothing
-- existing is modified or deleted. Safe to re-run.
-- Requires migration-v4 (write_audit_log) and is_admin() from v2/v3.
-- Rollback: see the bottom of this file.
-- ===========================================================================

-- 1. Leadership team shown on the About page -------------------------------
create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  title text not null check (char_length(title) between 2 and 120),
  bio text check (bio is null or char_length(bio) <= 1200),
  photo_url text,
  linkedin_url text check (linkedin_url is null or linkedin_url ~* '^https://'),
  email text,
  sort_order integer not null default 100,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.team_members enable row level security;

drop policy if exists "team_public_read" on public.team_members;
create policy "team_public_read" on public.team_members
  for select using (published or public.is_admin());

drop policy if exists "team_admin_write" on public.team_members;
create policy "team_admin_write" on public.team_members
  for all using (public.is_admin()) with check (public.is_admin());

-- 2. Photo slots used across the website ------------------------------------
-- One row per named place on the site (for example "about-story"). An empty
-- slot shows the site's built-in visual instead.
create table if not exists public.site_media (
  slot text primary key check (slot ~ '^[a-z0-9-]{2,60}$'),
  image_url text not null,
  alt text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.site_media enable row level security;

drop policy if exists "site_media_public_read" on public.site_media;
create policy "site_media_public_read" on public.site_media for select using (true);

drop policy if exists "site_media_admin_write" on public.site_media;
create policy "site_media_admin_write" on public.site_media
  for all using (public.is_admin()) with check (public.is_admin());

-- updated_at maintenance
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists team_members_touch on public.team_members;
create trigger team_members_touch before update on public.team_members
  for each row execute function public.touch_updated_at();

drop trigger if exists site_media_touch on public.site_media;
create trigger site_media_touch before update on public.site_media
  for each row execute function public.touch_updated_at();

-- Audit trail (site_media uses slot, not id, so the record id is left null)
drop trigger if exists audit_team_members on public.team_members;
create trigger audit_team_members after insert or update or delete on public.team_members
  for each row execute function public.write_audit_log();

-- 3. Storage bucket for uploaded photos -------------------------------------
-- Public read (images appear on the public site), admin-only write, images
-- only, 5 MB maximum.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "site_media_objects_admin_insert" on storage.objects;
create policy "site_media_objects_admin_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'site-media' and public.is_admin());

drop policy if exists "site_media_objects_admin_update" on storage.objects;
create policy "site_media_objects_admin_update" on storage.objects
  for update to authenticated using (bucket_id = 'site-media' and public.is_admin());

drop policy if exists "site_media_objects_admin_delete" on storage.objects;
create policy "site_media_objects_admin_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'site-media' and public.is_admin());

-- 4. API grants --------------------------------------------------------------
grant select, insert, update, delete on public.team_members, public.site_media to authenticated;
grant select on public.team_members, public.site_media to anon;  -- RLS limits team to published rows

-- 5. Seed: current leadership (published). Bio and photo are added by an
-- admin in the portal (Admin > Team).
insert into public.team_members (name, title, sort_order, published)
select 'Byrone Aketch', 'Chief Executive Officer', 10, true
where not exists (select 1 from public.team_members where name = 'Byrone Aketch');

-- ===========================================================================
-- ROLLBACK (run manually only if needed; deletes team and photo records):
--   drop table if exists public.team_members;
--   drop table if exists public.site_media;
--   drop function if exists public.touch_updated_at();
--   drop policy if exists "site_media_objects_admin_insert" on storage.objects;
--   drop policy if exists "site_media_objects_admin_update" on storage.objects;
--   drop policy if exists "site_media_objects_admin_delete" on storage.objects;
--   -- Empty the bucket in Storage first, then: delete from storage.buckets where id = 'site-media';
-- ===========================================================================
