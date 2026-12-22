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
