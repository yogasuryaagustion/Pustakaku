-- =====================================================================
-- PustakaKu — integrasi OnCard (siap tempel untuk Supabase SQL Editor).
--
-- Berkas ini adalah gabungan apa adanya dari dua migrasi:
--   1. supabase/migrations/202611130001_anggota_oncard.sql
--      Tabel pemetaan anggota ↔ kartu, index unik, RLS SELECT-only,
--      grant minimal, izin `integrasi.kelola`, dan RPC sinkronisasi.
--   2. supabase/migrations/202611160001_oncard_buat_anggota.sql
--      RPC pembuatan anggota + kartu otomatis untuk siswa OnCard yang
--      belum terdaftar.
--
-- Urutannya penting dan sudah aman: fungsi kedua memakai tabel, kolom, izin,
-- dan `nomor_anggota_baru()` yang disiapkan bagian pertama. Tidak ada isi
-- logika yang diubah; hanya judul kedua bagian ditambahkan sebagai penanda.
--
-- Cara pakai: Supabase Dashboard → SQL Editor → New query → tempel SELURUH
-- berkas ini → Run. Aman dijalankan ulang (create table if not exists,
-- create or replace function, drop policy if exists).
-- =====================================================================

-- #####################################################################
-- BAGIAN 1 — migrasi 202611130001_anggota_oncard.sql
-- #####################################################################
-- =====================================================================
-- PustakaKu — Fase 1 integrasi OnCard: pemetaan anggota ↔ kartu.
--
-- Sebelum migrasi ini, route pratinjau /api/integrasi/oncard/sync mencocokkan
-- anggota HANYA lewat email. Itu tidak cukup: pelajar tanpa email tidak akan
-- pernah cocok, dan email yang kebetulan sama dengan akun petugas bisa salah
-- sambung. Tabel pemetaan di bawah memberi kunci yang benar (ID OnCard, NIS,
-- dan UID kartu fisik) tanpa menyentuh tabel anggota yang sudah berisi data.
--
-- Keputusan desain:
--   * Satu anggota = satu baris pemetaan (unique anggota_id). Kartu pengganti
--     mengganti UID pada baris yang sama, bukan menumpuk baris baru, supaya
--     pemindaian kartu di kios tidak pernah ambigu.
--   * uid_kartu unik lintas anggota (unique index parsial). Dua anggota tidak
--     boleh memegang UID yang sama.
--   * RLS dibuka untuk petugas (anggota.lihat / integrasi.kelola) dan untuk
--     anggota yang membaca kartunya sendiri. Tulis HANYA lewat RPC SECURITY
--     DEFINER `sinkron_anggota_oncard`, jadi tidak ada jalur DML langsung
--     yang bisa melewati validasi.
--   * Kolom identitas OnCard disimpan terpisah dari anggota: integrasi tidak
--     menimpa nama/email/jenis yang sudah dirapikan petugas. Penyalinan field
--     yang diminta `ubah` ke tabel anggota dilakukan RPC yang sama (bagian 5),
--     dengan aturan konflik yang tertulis di sana.
--
-- Idempoten: create table/index if not exists + drop policy if exists +
-- create or replace function. Aman dijalankan ulang.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tabel pemetaan
-- ---------------------------------------------------------------------
create table if not exists public.anggota_oncard (
  id                uuid primary key default gen_random_uuid(),
  anggota_id        uuid not null references public.anggota (id) on delete cascade,
  -- ID internal OnCard: kunci lintas sistem, tidak pernah berubah.
  oncard_id         text not null,
  -- Nomor Induk Siswa lokal; disimpan untuk pencocokan & audit.
  nis               text not null default '',
  -- UID kartu fisik (QR/RFID) bila vendor mengirimkannya; null = belum ada.
  uid_kartu         text,
  -- Status keaktifan menurut OnCard (bukan pengganti anggota.aktif).
  aktif             boolean not null default true,
  -- Waktu perubahan terakhir di sisi OnCard, untuk melewati baris basi.
  diperbarui_oncard timestamptz,
  -- Kapan terakhir baris ini diperiksa oleh sinkronisasi.
  disinkron_pada    timestamptz not null default now(),
  dibuat_pada       timestamptz not null default now(),
  diubah_pada       timestamptz not null default now(),

  constraint anggota_oncard_oncard_id_check
    check (char_length(btrim(oncard_id)) between 1 and 120),
  constraint anggota_oncard_nis_check
    check (char_length(nis) <= 40),
  constraint anggota_oncard_uid_check
    check (uid_kartu is null or char_length(uid_kartu) between 4 and 64)
);

-- Kunci utama pencocokan: satu anggota hanya punya satu baris pemetaan.
create unique index if not exists anggota_oncard_anggota_unik
  on public.anggota_oncard (anggota_id);

create unique index if not exists anggota_oncard_oncard_unik
  on public.anggota_oncard (oncard_id);

-- UID kartu boleh kosong (vendor belum mengirim), tetapi bila ada harus unik.
create unique index if not exists anggota_oncard_uid_unik
  on public.anggota_oncard (uid_kartu)
  where uid_kartu is not null;

-- Tidak ada index NIS: pencocokan NIS dilakukan di aplikasi (route membaca
-- semua baris lalu membangun peta), dan RPC tidak pernah mencari lewat NIS.

comment on table public.anggota_oncard is
  'Pemetaan anggota perpustakaan ↔ identitas OnCard (ID, NIS, UID kartu fisik). Satu baris per anggota.';
comment on column public.anggota_oncard.aktif is
  'Status keaktifan kartu menurut OnCard; anggota.aktif tetap penentu boleh-tidaknya meminjam.';

-- ---------------------------------------------------------------------
-- 2. RLS: default-deny, baca terbatas, tulis hanya lewat RPC.
-- ---------------------------------------------------------------------
alter table public.anggota_oncard enable row level security;

-- Petugas melihat semua pemetaan; anggota hanya baris kartunya sendiri.
-- `kartu_saya()` sudah SECURITY DEFINER, jadi tidak perlu subquery ke profiles
-- (dan tidak butuh GRANT SELECT pada profiles untuk kebijakan ini).
drop policy if exists anggota_oncard_lihat on public.anggota_oncard;
create policy anggota_oncard_lihat on public.anggota_oncard
  for select using (
    public.boleh('anggota.lihat')
    or public.boleh('integrasi.kelola')
    or anggota_id = public.kartu_saya()
  );

-- Tanpa kebijakan INSERT/UPDATE/DELETE: DML langsung selalu ditolak, termasuk
-- untuk `authenticated`. Satu-satunya jalur tulis adalah RPC di bagian 5.

-- ---------------------------------------------------------------------
-- 3. GRANT seminimal mungkin (`anon` sengaja tidak mendapat apa pun).
--    service_role disebut eksplisit karena GRANT "all tables" di 0005 hanya
--    menjangkau tabel yang sudah ada saat itu.
--
--    service_role TIDAK diberi INSERT/UPDATE/DELETE: kunci server melewati
--    RLS (BYPASSRLS), jadi grant DML ke sana akan menjadi jalur tulis kedua
--    yang melewati validasi RPC. Satu-satunya jalur tulis tetap RPC di
--    bagian 5 (SECURITY DEFINER milik pemilik tabel).
-- ---------------------------------------------------------------------
grant select on table public.anggota_oncard to authenticated;
grant select on table public.anggota_oncard to service_role;

-- ---------------------------------------------------------------------
-- 4. Izin `integrasi.kelola` masuk matriks kebijakan_akses.
--    Hanya Super Admin; peran lain false agar cekIzin() di aplikasi dan
--    public.boleh() di database membaca nilai yang sama.
-- ---------------------------------------------------------------------
do $$
declare
  m jsonb;
  k text;
  baru jsonb := '{
    "tamu":       {"integrasi.kelola": false},
    "user":       {"integrasi.kelola": false},
    "admin":      {"integrasi.kelola": false},
    "superadmin": {"integrasi.kelola": true}
  }'::jsonb;
begin
  select coalesce(k2.izin, '{}'::jsonb) into m from public.kebijakan_akses k2 where k2.id;

  if m is null or m = '{}'::jsonb then
    raise exception
      'Baris kebijakan_akses masih kosong — jalankan migrasi kebijakan lebih dulu.';
  end if;

  foreach k in array array['tamu', 'user', 'admin', 'superadmin'] loop
    m := m || jsonb_build_object(
      k, coalesce(m -> k, '{}'::jsonb) || coalesce(baru -> k, '{}'::jsonb)
    );
  end loop;

  update public.kebijakan_akses
     set izin = m,
         diubah_pada = now(),
         diubah_oleh = 'migrasi integrasi OnCard'
   where id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. RPC sinkron_anggota_oncard — satu pintu tulis untuk pemetaan.
--
--    Masukan: array JSON satu baris per anggota OnCard:
--      [{
--        "oncard_id": "...",          -- wajib, kunci pemetaan
--        "anggota_id": "uuid",        -- opsional, hasil pilihan petugas
--        "email": "..." ,             -- opsional, cadangan pencocokan
--        "nis": "...",
--        "uid_kartu": "...",
--        "aktif": true,
--        "diperbarui_pada": "2026-11-13T08:00:00Z",
--        "ubah": ["nama", "telepon"],  -- field identitas yang boleh disalin
--        "nama": "...", "telepon": "...", "alamat": "...", "jenis": "...",
--        "lokal": {"updated_at": "..."}  -- versi baris anggota saat snapshot
--      }, ...]
--
--    Keluaran: { total, baru, diperbarui, sama, gagal, baris[] }.
--    Satu baris gagal TIDAK membatalkan baris lain (blok EXCEPTION per baris),
--    tetapi seluruh panggilan tetap satu transaksi.
-- ---------------------------------------------------------------------
create or replace function public.sinkron_anggota_oncard(p_baris jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_batas       constant integer := 500;
  v_baru        integer := 0;
  v_diperbarui  integer := 0;
  v_sama        integer := 0;
  v_gagal       integer := 0;
  v_hasil       jsonb := '[]'::jsonb;
  v_item        jsonb;
  v_oncard      text;
  v_nis         text;
  v_uid         text;
  v_anggota_id  uuid;
  v_email       text;
  v_aktif       boolean;
  v_diubah      timestamptz;
  v_lama        public.anggota_oncard%rowtype;
  v_status      text;
  v_alasan      text;
  -- Fase 3: penyalinan identitas ke tabel anggota.
  v_anggota     public.anggota%rowtype;
  v_ubah        jsonb;
  v_nama        text;
  v_telepon     text;
  v_alamat      text;
  v_jenis       text;
  v_aktif_on    boolean;
  -- `updated_at` anggota saat route membaca snapshot (penjagaan optimistis).
  v_lokal_diubah timestamptz;
  v_nama_baru   text;
  v_telepon_baru text;
  v_alamat_baru text;
  v_jenis_baru  text;
  v_aktif_baru  boolean;
  v_basi        boolean := false;
  v_terap       jsonb := '[]'::jsonb;
  v_lewat       jsonb := '[]'::jsonb;
  v_idt_terap   integer := 0;
  v_idt_lewat   integer := 0;
begin
  -- `boleh()` hanya membaca matriks peran aplikasi; kunci service role dan
  -- SQL Editor tidak punya baris profil, jadi keduanya diperiksa terpisah.
  if not (public.boleh('integrasi.kelola') or public.jwt_peran() in ('superuser', 'service_role')) then
    if auth.uid() is null then
      raise exception 'Silakan masuk terlebih dahulu.';
    end if;
    raise exception 'Anda tidak memiliki izin untuk menyinkronkan data OnCard.';
  end if;

  if p_baris is null or jsonb_typeof(p_baris) <> 'array' then
    raise exception 'Data sinkronisasi harus berupa array JSON.';
  end if;
  if jsonb_array_length(p_baris) > v_batas then
    raise exception 'Maksimal % baris per panggilan sinkronisasi.', v_batas;
  end if;

  for v_item in select * from jsonb_array_elements(p_baris) loop
    -- Kunci pemetaan: tanpa oncard_id baris ini tidak bisa disimpan.
    -- Panjang TIDAK dipotong di sini: pemotongan diam-diam bisa menyatukan dua
    -- ID berbeda. Batas panjang cukup dijaga check constraint tabel.
    v_oncard := btrim(coalesce(v_item ->> 'oncard_id', ''));
    if v_oncard = '' then
      v_gagal := v_gagal + 1;
      v_hasil := v_hasil || jsonb_build_object(
        'oncard_id', '', 'status', 'gagal', 'alasan', 'ID OnCard kosong.'
      );
      continue;
    end if;

    v_nis   := btrim(coalesce(v_item ->> 'nis', ''));
    v_email := lower(btrim(coalesce(v_item ->> 'email', '')));
    -- Dibaca sebagai teks, bukan cast boolean: nilai tak dikenal dari vendor
    -- ("ya", "1", null) tidak boleh menggagalkan seluruh panggilan.
    v_aktif := lower(btrim(coalesce(v_item ->> 'aktif', ''))) not in ('false', '0', 'tidak', 'nonaktif');

    -- UID kartu: spasi dibuang, huruf diseragamkan kapital agar "ab 12" dan
    -- "AB12" tidak menjadi dua kartu berbeda.
    v_uid := nullif(upper(regexp_replace(coalesce(v_item ->> 'uid_kartu', ''), '\s', '', 'g')), '');
    if v_uid is not null and v_uid !~ '^[A-Z0-9:_-]{4,64}$' then
      v_gagal := v_gagal + 1;
      v_hasil := v_hasil || jsonb_build_object(
        'oncard_id', v_oncard, 'status', 'gagal',
        'alasan', 'Format UID kartu tidak valid (4–64 huruf/angka).'
      );
      continue;
    end if;

    -- Waktu perubahan dari OnCard; nilai tak terbaca diabaikan, bukan gagal.
    begin
      v_diubah := nullif(btrim(coalesce(v_item ->> 'diperbarui_pada', '')), '')::timestamptz;
    exception when others then
      v_diubah := null;
    end;

    -- 1) Anggota ditentukan eksplisit oleh pemanggil (pilihan petugas).
    v_anggota_id := null;
    if nullif(btrim(coalesce(v_item ->> 'anggota_id', '')), '') is not null then
      begin
        v_anggota_id := (v_item ->> 'anggota_id')::uuid;
      exception when others then
        v_gagal := v_gagal + 1;
        v_hasil := v_hasil || jsonb_build_object(
          'oncard_id', v_oncard, 'status', 'gagal',
          'alasan', 'anggota_id bukan UUID yang valid.'
        );
        continue;
      end;

      if not exists (select 1 from public.anggota a where a.id = v_anggota_id) then
        v_gagal := v_gagal + 1;
        v_hasil := v_hasil || jsonb_build_object(
          'oncard_id', v_oncard, 'status', 'gagal',
          'alasan', 'Anggota tujuan tidak ditemukan.'
        );
        continue;
      end if;
    elsif v_email <> '' then
      -- 2) Cadangan: cocokkan lewat email yang dinormalisasi (indeks unik DB).
      select a.id into v_anggota_id
        from public.anggota a
       where lower(btrim(a.email)) = v_email
       order by a.created_at
       limit 1;

      if v_anggota_id is null then
        v_gagal := v_gagal + 1;
        v_hasil := v_hasil || jsonb_build_object(
          'oncard_id', v_oncard, 'status', 'gagal',
          'alasan', 'Tidak ada anggota dengan email tersebut; pilih anggota secara manual.'
        );
        continue;
      end if;
    else
      v_gagal := v_gagal + 1;
      v_hasil := v_hasil || jsonb_build_object(
        'oncard_id', v_oncard, 'status', 'gagal',
        'alasan', 'anggota_id atau email wajib diisi untuk mencocokkan anggota.'
      );
      continue;
    end if;

    -- 3) Bentrok yang bisa diprediksi diperiksa lebih dulu supaya pesannya
    --    spesifik dan tidak bergantung pada penanganan galat unique. Kedua
    --    index unik (anggota_id dan uid_kartu) adalah parsial/penuh biasa,
    --    jadi pengecekan ini memakai kolom yang sama dengan indexnya.
    if exists (
      select 1 from public.anggota_oncard o
       where o.anggota_id = v_anggota_id
         and o.oncard_id <> v_oncard
    ) then
      v_gagal := v_gagal + 1;
      v_hasil := v_hasil || jsonb_build_object(
        'oncard_id', v_oncard, 'status', 'gagal',
        'alasan', 'Anggota ini sudah terhubung ke ID OnCard lain; putuskan pemetaan lama lebih dulu.'
      );
      continue;
    end if;

    if v_uid is not null and exists (
      select 1 from public.anggota_oncard o
       where o.uid_kartu = v_uid
         and o.oncard_id <> v_oncard
    ) then
      v_gagal := v_gagal + 1;
      v_hasil := v_hasil || jsonb_build_object(
        'oncard_id', v_oncard, 'status', 'gagal',
        'alasan', 'UID kartu sudah dipakai anggota lain.'
      );
      continue;
    end if;

    select * into v_lama
      from public.anggota_oncard o
     where o.oncard_id = v_oncard
     for update;

    v_status := null;
    v_alasan := null;
    v_basi   := false;
    v_terap  := '[]'::jsonb;
    v_lewat  := '[]'::jsonb;

    -- Tidak perlu menulis pemetaan bila data identik, atau bila baris yang
    -- datang lebih lama daripada yang tersimpan (vendor kadang mengirim ulang
    -- halaman lama). Yang kedua juga tidak boleh menyalin identitas lama.
    if found and (
      (
        v_lama.anggota_id = v_anggota_id
        and v_lama.nis = v_nis
        and coalesce(v_lama.uid_kartu, '') = coalesce(v_uid, '')
        and v_lama.aktif = v_aktif
      )
      or (
        v_diubah is not null
        and v_lama.diperbarui_oncard is not null
        and v_diubah < v_lama.diperbarui_oncard
      )
    ) then
      v_basi := v_diubah is not null
                and v_lama.diperbarui_oncard is not null
                and v_diubah < v_lama.diperbarui_oncard;

      update public.anggota_oncard
         set disinkron_pada = now()
       where id = v_lama.id;

      v_status := 'sama';
    end if;

    -- 4) Tulis pemetaan bila belum ditandai "sama". Status ditentukan
    --    eksplisit dari FOUND, bukan dari trik `xmax = 0` yang rapuh;
    --    CONTINUE tidak dipakai di dalam blok EXCEPTION.
    if v_status is null then
      begin
      if found then
        update public.anggota_oncard
           set anggota_id        = v_anggota_id,
               nis               = v_nis,
               uid_kartu         = v_uid,
               aktif             = v_aktif,
               diperbarui_oncard = coalesce(v_diubah, diperbarui_oncard),
               disinkron_pada    = now(),
               diubah_pada       = now()
         where oncard_id = v_oncard;
        v_status := 'diperbarui';
      else
        insert into public.anggota_oncard
          (anggota_id, oncard_id, nis, uid_kartu, aktif, diperbarui_oncard)
        values
          (v_anggota_id, v_oncard, v_nis, v_uid, v_aktif, v_diubah)
        on conflict (oncard_id) do nothing;

        if found then
          v_status := 'baru';
        else
          -- Baris muncul bersamaan dari panggilan lain: perlakukan sebagai
          -- pembaruan agar hasilnya tetap satu baris per anggota.
          update public.anggota_oncard
             set anggota_id        = v_anggota_id,
                 nis               = v_nis,
                 uid_kartu         = v_uid,
                 aktif             = v_aktif,
                 diperbarui_oncard = coalesce(v_diubah, diperbarui_oncard),
                 disinkron_pada    = now(),
                 diubah_pada       = now()
           where oncard_id = v_oncard;
          v_status := 'diperbarui';
        end if;
      end if;
    exception
      when unique_violation then
        -- Jaring pengaman bila balapan lolos dari pengecekan di atas.
        v_status := 'gagal';
        v_alasan := 'Bentrok unik: UID kartu dipakai anggota lain atau anggota sudah punya ID OnCard lain.';
      when foreign_key_violation or check_violation then
        -- Anggota dihapus di tengah proses atau nilai melewati batas kolom:
        -- tetap satu baris gagal, jangan batalkan seluruh batch.
        v_status := 'gagal';
        v_alasan := 'Data ditolak database: anggota tujuan sudah tidak ada atau nilai melewati batas kolom.';
      end;
    end if;

    -- 5) Salin identitas ke tabel anggota. Hanya field yang diminta `ubah`,
    --    hanya bila pemetaan baris ini berhasil, dan tidak untuk data basi.
    --
    --    Aturan konflik:
    --      * nama/telepon/alamat → OnCard menang bila nilainya tidak kosong;
    --        nilai kosong TIDAK menghapus data lokal.
    --      * jenis → hanya bila OnCard menyebut jenis yang dikenali; aplikasi
    --        sudah memetakan Guru/Staf → Staf dan kelas → Pelajar.
    --      * aktif → hanya boleh MENGaktifkan. Status nonaktif dari vendor tetap
    --        tersimpan di pemetaan, tetapi tidak dicabut ke anggota supaya
    --        peminjaman tidak bisa diblokir oleh data vendor.
    --      * email & nomor_anggota → tidak pernah diubah (kunci login dan
    --        identitas lokal; email punya indeks unik).
    --
    --    Penjagaan snapshot: `ubah` dihitung route dari anggota yang dibaca di
    --    AWAL permintaan. Kalau petugas mengubah anggota saat sinkronisasi
    --    berjalan, seluruh `ubah` sudah basi — karena itu payload membawa
    --    `lokal.updated_at` dan identitas hanya diterapkan bila timestamps itu
    --    masih sama. Satu penjagaan per baris, bukan per field: lebih mudah
    --    dijelaskan dan tidak pernah mencampur data lama dengan data baru.
    --    Tanpa `lokal` (pemanggil lama), penjagaan dilewati.
    if v_status <> 'gagal' and not v_basi then
      v_ubah := case
                  when jsonb_typeof(v_item -> 'ubah') = 'array'
                    then v_item -> 'ubah'
                  else '[]'::jsonb
                end;

      if jsonb_array_length(v_ubah) > 0 then
        -- null = pemanggil tidak mengirim lokal.updated_at (tanpa penjagaan).
        v_lokal_diubah := nullif(v_item -> 'lokal' ->> 'updated_at', '')::timestamptz;

        select * into v_anggota
          from public.anggota a
         where a.id = v_anggota_id
         for update;

        if not found then
          v_lewat := v_lewat || jsonb_build_array(
            jsonb_build_object('field', '*', 'alasan', 'Anggota sudah dihapus.')
          );
        elsif v_lokal_diubah is not null
              and v_anggota.updated_at is distinct from v_lokal_diubah then
          v_lewat := v_lewat || jsonb_build_array(
            jsonb_build_object(
              'field', '*',
              'alasan', 'Anggota diubah petugas selama sinkronisasi; identitas tidak diterapkan.'
            )
          );
        else
          v_nama     := nullif(btrim(coalesce(v_item ->> 'nama', '')), '');
          v_telepon  := nullif(btrim(coalesce(v_item ->> 'telepon', '')), '');
          v_alamat   := nullif(btrim(coalesce(v_item ->> 'alamat', '')), '');
          v_jenis    := nullif(btrim(coalesce(v_item ->> 'jenis', '')), '');
          v_aktif_on := case
                          when jsonb_typeof(v_item -> 'aktif') = 'boolean'
                            then (v_item ->> 'aktif')::boolean
                        end;

          v_nama_baru    := v_anggota.nama;
          v_telepon_baru := v_anggota.telepon;
          v_alamat_baru  := v_anggota.alamat;
          v_jenis_baru   := v_anggota.jenis;
          v_aktif_baru   := v_anggota.aktif;

          if v_ubah ? 'nama' then
            if v_nama is null then
              v_lewat := v_lewat || jsonb_build_array(
                jsonb_build_object('field', 'nama', 'alasan', 'OnCard tidak mengirim nama.')
              );
            elsif v_nama is distinct from v_anggota.nama then
              v_nama_baru := v_nama;
              v_terap := v_terap || '"nama"'::jsonb;
            end if;
          end if;

          if v_ubah ? 'telepon' then
            if v_telepon is null then
              v_lewat := v_lewat || jsonb_build_array(
                jsonb_build_object('field', 'telepon', 'alasan', 'OnCard tidak mengirim telepon.')
              );
            elsif v_telepon is distinct from v_anggota.telepon then
              v_telepon_baru := v_telepon;
              v_terap := v_terap || '"telepon"'::jsonb;
            end if;
          end if;

          if v_ubah ? 'alamat' then
            if v_alamat is null then
              v_lewat := v_lewat || jsonb_build_array(
                jsonb_build_object('field', 'alamat', 'alasan', 'OnCard tidak mengirim alamat.')
              );
            elsif v_alamat is distinct from v_anggota.alamat then
              v_alamat_baru := v_alamat;
              v_terap := v_terap || '"alamat"'::jsonb;
            end if;
          end if;

          if v_ubah ? 'jenis' then
            if v_jenis is null or v_jenis not in ('Pelajar', 'Mahasiswa', 'Umum', 'Staf') then
              v_lewat := v_lewat || jsonb_build_array(
                jsonb_build_object('field', 'jenis', 'alasan', 'Jenis dari OnCard tidak ada atau tidak dikenali.')
              );
            elsif v_jenis is distinct from v_anggota.jenis then
              v_jenis_baru := v_jenis;
              v_terap := v_terap || '"jenis"'::jsonb;
            end if;
          end if;

          if v_ubah ? 'aktif' then
            if v_aktif_on is not true then
              -- Penonaktifan adalah keputusan perpustakaan (sanksi/alumni),
              -- bukan efek samping data kartu. Statusnya tetap ada di pemetaan.
              v_lewat := v_lewat || jsonb_build_array(
                jsonb_build_object(
                  'field', 'aktif',
                  'alasan', case
                             when v_aktif_on is null then 'Status aktif tidak terbaca.'
                             else 'Penonaktifan hanya lewat petugas; status nonaktif OnCard disimpan di pemetaan.'
                           end
                )
              );
            elsif not v_anggota.aktif then
              v_aktif_baru := true;
              v_terap := v_terap || '"aktif"'::jsonb;
            end if;
          end if;

          if (v_nama_baru, v_telepon_baru, v_alamat_baru, v_jenis_baru, v_aktif_baru)
             is distinct from
             (v_anggota.nama, v_anggota.telepon, v_anggota.alamat, v_anggota.jenis, v_anggota.aktif)
          then
            begin
              update public.anggota
                 set nama    = v_nama_baru,
                     telepon = v_telepon_baru,
                     alamat  = v_alamat_baru,
                     jenis   = v_jenis_baru,
                     aktif   = v_aktif_baru
               where id = v_anggota_id;
            exception when check_violation then
              -- Pemetaan tetap tersimpan; identitas dibatalkan seluruhnya agar
              -- tidak ada baris yang setengah diperbarui.
              v_terap := '[]'::jsonb;
              v_lewat := v_lewat || jsonb_build_array(
                jsonb_build_object('field', '*', 'alasan', 'Identitas ditolak skema anggota; pemetaan tetap tersimpan.')
              );
            end;
          end if;
        end if;

        v_idt_terap := v_idt_terap + jsonb_array_length(v_terap);
        v_idt_lewat := v_idt_lewat + jsonb_array_length(v_lewat);
      end if;
    end if;

    if v_status = 'baru' then
      v_baru := v_baru + 1;
    elsif v_status = 'diperbarui' then
      v_diperbarui := v_diperbarui + 1;
    elsif v_status = 'sama' then
      v_sama := v_sama + 1;
    else
      v_gagal := v_gagal + 1;
    end if;

    v_hasil := v_hasil || (
      jsonb_build_object(
        'oncard_id', v_oncard, 'anggota_id', v_anggota_id, 'status', v_status
      )
      || case when v_alasan is null then '{}'::jsonb else jsonb_build_object('alasan', v_alasan) end
      || case
           when jsonb_array_length(v_terap) + jsonb_array_length(v_lewat) > 0
             then jsonb_build_object(
               'identitas', jsonb_build_object('diterapkan', v_terap, 'dilewati', v_lewat)
             )
           else '{}'::jsonb
         end
    );
  end loop;

  -- Setiap baris masukan selalu menghasilkan tepat satu entri di v_hasil, jadi
  -- total tidak perlu dihitung terpisah.
  return jsonb_build_object(
    'total', jsonb_array_length(v_hasil),
    'baru', v_baru,
    'diperbarui', v_diperbarui,
    'sama', v_sama,
    'gagal', v_gagal,
    'identitas', jsonb_build_object('diterapkan', v_idt_terap, 'dilewati', v_idt_lewat),
    'baris', v_hasil
  );
end;
$$;

comment on function public.sinkron_anggota_oncard(jsonb) is
  'Sinkronisasi pemetaan anggota ↔ OnCard dan penyalinan identitas yang diminta `ubah`, atomik per panggilan; satu baris gagal tidak membatalkan baris lain.';

revoke all on function public.sinkron_anggota_oncard(jsonb) from public, anon;
grant execute on function public.sinkron_anggota_oncard(jsonb)
  to authenticated, service_role;

notify pgrst, 'reload schema';

-- #####################################################################
-- BAGIAN 2 — migrasi 202611160001_oncard_buat_anggota.sql
-- #####################################################################
-- =====================================================================
-- PustakaKu — integrasi OnCard: pembuatan anggota otomatis.
--
-- Sebelum migrasi ini, siswa yang ada di OnCard tetapi belum terdaftar di
-- perpustakaan berakhir sebagai `bentrok` dan harus dihubungkan manual. Itu
-- membuat tujuan "admin tidak perlu input ulang identitas siswa" belum
-- tercapai. RPC di bawah membuat anggota + pemetaannya dalam SATU transaksi,
-- lengkap dengan nomor kartu otomatis (nomor_anggota_baru → AGT-xxxx).
--
-- Kenapa RPC terpisah, bukan menambah cabang di sinkron_anggota_oncard?
--   * Fungsi lama sudah panjang dan menangani aturan konflik identitas;
--     menambah jalur INSERT anggota di dalamnya memperbesar risiko regresi.
--   * Pembuatan anggota hanya terjadi untuk baris yang TIDAK cocok, sehingga
--     bisa dipanggil per baris tanpa kehilangan atomisitas: bila INSERT
--     anggota atau pemetaan gagal, keduanya dibatalkan bersama.
--
-- Aturan aman:
--   * Nomor anggota selalu dibuat database (sequence), tidak pernah dari
--     kiriman vendor.
--   * Email dinormalisasi; bila sudah dipakai anggota lain, baris gagal —
--     tidak pernah menautkan dua orang ke satu email.
--   * UID kartu tetap unik lintas anggota (index parsial di migrasi Fase 1).
--   * Nama wajib 3–120 karakter (check constraint tabel anggota).
--   * Anggota baru dibuat AKTIF: kartu yang baru diterbitkan harus bisa
--     dipakai meminjam. Status nonaktif dari vendor tetap tersimpan di
--     pemetaan lewat sinkronisasi berikutnya (dan tidak mencabut akses).
--
-- Idempoten: create or replace function + drop policy tidak diperlukan di
-- sini. Aman dijalankan ulang.
-- =====================================================================

create or replace function public.buat_anggota_oncard(p_baris jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_oncard     text;
  v_nis        text;
  v_uid        text;
  v_nama       text;
  v_email      text;
  v_telepon    text;
  v_alamat     text;
  v_jenis      text;
  v_diubah     timestamptz;
  v_anggota_id uuid;
  v_nomor      text;
begin
  -- Gerbang izin sama dengan sinkronisasi pemetaan: matriks kebijakan untuk
  -- akun aplikasi, ditambah kunci server/SQL Editor yang tidak punya profil.
  if not (public.boleh('integrasi.kelola') or public.jwt_peran() in ('superuser', 'service_role')) then
    if auth.uid() is null then
      raise exception 'Silakan masuk terlebih dahulu.';
    end if;
    raise exception 'Anda tidak memiliki izin untuk membuat anggota dari OnCard.';
  end if;

  if p_baris is null or jsonb_typeof(p_baris) <> 'object' then
    raise exception 'Data pembuatan anggota harus berupa objek JSON.';
  end if;

  v_oncard := btrim(coalesce(p_baris ->> 'oncard_id', ''));
  if v_oncard = '' then
    return jsonb_build_object('status', 'gagal', 'alasan', 'ID OnCard kosong.');
  end if;

  v_nama := btrim(coalesce(p_baris ->> 'nama', ''));
  if char_length(v_nama) < 3 then
    return jsonb_build_object(
      'oncard_id', v_oncard, 'status', 'gagal',
      'alasan', 'Nama kurang dari 3 karakter — ditolak skema anggota.'
    );
  end if;

  v_nis := btrim(coalesce(p_baris ->> 'nis', ''));
  if v_nis = '' then
    return jsonb_build_object(
      'oncard_id', v_oncard, 'status', 'gagal',
      'alasan', 'NIS kosong; NIS dipakai sebagai kunci pencocokan.'
    );
  end if;

  v_email := lower(btrim(coalesce(p_baris ->> 'email', '')));
  v_telepon := btrim(coalesce(p_baris ->> 'telepon', ''));
  v_alamat := btrim(coalesce(p_baris ->> 'alamat', ''));

  v_uid := nullif(upper(regexp_replace(coalesce(p_baris ->> 'uid_kartu', ''), '\s', '', 'g')), '');
  if v_uid is not null and v_uid !~ '^[A-Z0-9:_-]{4,64}$' then
    return jsonb_build_object(
      'oncard_id', v_oncard, 'status', 'gagal',
      'alasan', 'Format UID kartu tidak valid (4–64 huruf/angka).'
    );
  end if;

  -- Jenis mengikuti nilai yang sudah dipetakan route; nilai tak dikenal
  -- jatuh ke Pelajar karena mayoritas pengguna OnCard adalah siswa.
  v_jenis := case
               when btrim(coalesce(p_baris ->> 'jenis', '')) in ('Pelajar', 'Mahasiswa', 'Umum', 'Staf')
                 then btrim(p_baris ->> 'jenis')
               else 'Pelajar'
             end;

  begin
    v_diubah := nullif(btrim(coalesce(p_baris ->> 'diperbarui_pada', '')), '')::timestamptz;
  exception when others then
    v_diubah := null;
  end;

  -- Pemeriksaan yang bisa diprediksi, supaya pesannya spesifik.
  if exists (select 1 from public.anggota_oncard o where o.oncard_id = v_oncard) then
    return jsonb_build_object(
      'oncard_id', v_oncard, 'status', 'gagal',
      'alasan', 'ID OnCard ini sudah terpetakan ke anggota lain.'
    );
  end if;

  if v_email <> '' and exists (
    select 1 from public.anggota a where lower(btrim(a.email)) = v_email
  ) then
    return jsonb_build_object(
      'oncard_id', v_oncard, 'status', 'gagal',
      'alasan', 'Email sudah dipakai anggota lain; hubungkan lewat pencocokan email.'
    );
  end if;

  if v_uid is not null and exists (
    select 1 from public.anggota_oncard o where o.uid_kartu = v_uid
  ) then
    return jsonb_build_object(
      'oncard_id', v_oncard, 'status', 'gagal',
      'alasan', 'UID kartu sudah dipakai anggota lain.'
    );
  end if;

  begin
    -- Anggota baru selalu aktif agar kartunya langsung bisa dipakai meminjam.
    insert into public.anggota
      (nomor_anggota, nama, email, telepon, alamat, jenis, aktif)
    values
      (public.nomor_anggota_baru(), v_nama, v_email, v_telepon, v_alamat, v_jenis, true)
    returning id, nomor_anggota into v_anggota_id, v_nomor;

    insert into public.anggota_oncard
      (anggota_id, oncard_id, nis, uid_kartu, aktif, diperbarui_oncard)
    values
      (v_anggota_id, v_oncard, v_nis, v_uid, true, v_diubah);
  exception
    when unique_violation then
      -- Balapan dengan proses lain (nomor/email/UID): transaksi ini dibatalkan
      -- seluruhnya oleh blok penangan, jadi tidak ada anggota yatim.
      return jsonb_build_object(
        'oncard_id', v_oncard, 'status', 'gagal',
        'alasan', 'Bentrok unik saat membuat anggota (nomor, email, atau kartu sudah dipakai).'
      );
    when check_violation or foreign_key_violation then
      return jsonb_build_object(
        'oncard_id', v_oncard, 'status', 'gagal',
        'alasan', 'Data ditolak skema anggota (nama/email/jenis tidak valid).'
      );
  end;

  return jsonb_build_object(
    'oncard_id', v_oncard,
    'status', 'baru',
    'dibuat', true,
    'anggota_id', v_anggota_id,
    'nomor_anggota', v_nomor
  );
end;
$$;

comment on function public.buat_anggota_oncard(jsonb) is
  'Membuat anggota perpustakaan + pemetaan OnCard secara atomik untuk siswa yang belum terdaftar; nomor kartu dibuat database.';

revoke all on function public.buat_anggota_oncard(jsonb) from public, anon;
grant execute on function public.buat_anggota_oncard(jsonb)
  to authenticated, service_role;

notify pgrst, 'reload schema';
