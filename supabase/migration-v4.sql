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
