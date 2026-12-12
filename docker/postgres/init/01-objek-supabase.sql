-- Tiruan MINIMAL objek Supabase yang dirujuk oleh supabase/migrations/.
--
-- Kenapa perlu: 27 dari 42 migrasi memanggil auth.uid() dan/atau membaca
-- auth.users, dan beberapa memberi GRANT ke role anon / authenticated /
-- service_role. Postgres polos tidak punya semua itu, sehingga migrasi
-- pertama akan langsung gagal.
--
-- Ini BUKAN Supabase. Tidak ada GoTrue, PostgREST, RLS yang ditegakkan lewat
-- JWT, storage, maupun realtime. Hanya cukup untuk memeriksa apakah SQL
-- migrasi valid dan urutannya benar.
--
-- Berkas ini hanya dijalankan saat volume pgdata masih kosong. Setelah
-- mengubahnya, jalankan: docker compose down -v && docker compose up -d

-- 1. Role bawaan Supabase yang dituju oleh GRANT di migrasi.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    create role supabase_admin nologin noinherit;
  end if;
end
$$;

-- 2. Skema auth dan isi minimalnya.
create schema if not exists auth;

create table if not exists auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create unique index if not exists users_email_key
  on auth.users (lower(email))
  where email is not null;

-- 3. Fungsi JWT. Di Supabase, auth.uid() membaca klaim dari request.
-- Di sini nilainya diambil dari setelan sesi, jadi bisa "disuntik" manual:
--   select set_config('request.jwt.claim.sub', '<uuid>', false);
--   select auth.uid();
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.role', true), '');
$$;

create or replace function auth.email()
returns text
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.email', true), '');
$$;

-- 4. Izin dasar, meniru perilaku Supabase.
grant usage on schema auth to anon, authenticated, service_role;
grant select on auth.users to service_role;
