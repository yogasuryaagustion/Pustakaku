-- =====================================================================
-- PustakaKu — fixture staging untuk checklist uji end-to-end.
--
-- Membuat:
--   * 2 anggota ber-NIS/kelas (satu punya denda tertunggak, satu bersih)
--   * 1 judul buku + 3 salinan fisik
--   * 1 pinjaman TERLAMBAT yang sudah kembali dan dendanya BELUM DIBAYAR
--   * 1 pinjaman AKTIF yang sudah lewat jatuh tempo
--
-- Aman & idempoten:
--   * hanya menghapus/mengubah baris milik kedua anggota fixture dan
--     peminjaman berkode E2E-*;
--   * tidak menyentuh anggota, buku, atau pinjaman lain;
--   * dapat dijalankan berulang untuk mengembalikan keadaan awal (pembayaran
--     uji sebelumnya pada pinjaman fixture ikut terhapus lewat cascade).
--
-- PENJAGA PRODUKSI
--   Skrip berhenti bila tabel penanda `public.e2e_fixture_guard` tidak ada.
--   Buat penanda itu HANYA di project staging, sekali saja:
--
--     create table if not exists public.e2e_fixture_guard (
--       id boolean primary key default true check (id)
--     );
--     insert into public.e2e_fixture_guard (id) values (true)
--     on conflict (id) do nothing;
--
--   Jangan pernah membuat tabel itu di produksi.
--
-- PRASYARAT
--   Empat migrasi 202611280001–202611290001 sudah dijalankan.
--   Jalankan skrip ini di SQL Editor Supabase staging (bukan produksi).
--
-- HASIL
--   AGT-E2E-01  siswa dengan denda Rp (9 × tarif harian) belum lunas,
--               pinjaman E2E-LATE-001 berstatus Terlambat/Tahap 4.
--   AGT-E2E-02  siswa bersih untuk menguji alur 5 tahap dari awal.
--   Buku "E2E Denda & Keterlambatan" dengan 3 salinan:
--               INV-E2E-0001 tersedia, INV-E2E-0002 dipinjam,
--               INV-E2E-0003 tersedia.
--   Pinjaman E2E-ACTIVE-001 aktif dan lewat jatuh tempo 6 hari.
--
-- PEMBERSIHAN (opsional, jalankan manual di staging):
--   delete from public.peminjaman
--    where kode_pinjam in ('E2E-LATE-001', 'E2E-ACTIVE-001');
--   delete from public.eksemplar_buku
--    where nomor_inventaris like 'INV-E2E-%';
--   delete from public.buku where isbn = 'E2E-ISBN-001';
--   delete from public.anggota where nomor_anggota like 'AGT-E2E-%';
-- =====================================================================

begin;

do $$
begin
  if to_regclass('public.e2e_fixture_guard') is null then
    raise exception
      'Fixture dibatalkan: tabel penanda public.e2e_fixture_guard tidak ada. '
      'Buat penanda itu hanya di staging (lihat petunjuk di kepala berkas).';
  end if;
end $$;

do $$
declare
  v_siswa   uuid;
  v_bersih  uuid;
  v_buku    uuid;
  v_copy1   uuid := '33333333-3333-4333-8333-333333333331';
  v_copy2   uuid := '33333333-3333-4333-8333-333333333332';
  v_copy3   uuid := '33333333-3333-4333-8333-333333333333';
  v_tarif   integer;
  v_denda   integer;
begin
  -- -------------------------------------------------------------------
  -- 1. Anggota
  -- -------------------------------------------------------------------
  select id into v_siswa
    from public.anggota
   where nomor_anggota = 'AGT-E2E-01';

  if v_siswa is null then
    insert into public.anggota
      (nomor_anggota, nama, email, telepon, jenis, aktif,
       nis, kelas, status_siswa, sumber_data, disinkron_pada, uid_kartu)
    values
      ('AGT-E2E-01', 'E2E Siswa Denda', 'e2e.siswa@example.test',
       '080000000001', 'Pelajar', true,
       'E2E-2026-001', 'XI E2E 1', 'aktif', 'oncard', now(), 'E2E0001')
    returning id into v_siswa;
  else
    update public.anggota
       set nama = 'E2E Siswa Denda',
           email = 'e2e.siswa@example.test',
           telepon = '080000000001',
           jenis = 'Pelajar',
           aktif = true,
           nis = 'E2E-2026-001',
           kelas = 'XI E2E 1',
           status_siswa = 'aktif',
           sumber_data = 'oncard',
           disinkron_pada = now(),
           uid_kartu = 'E2E0001'
     where id = v_siswa;
  end if;

  select id into v_bersih
    from public.anggota
   where nomor_anggota = 'AGT-E2E-02';

  if v_bersih is null then
    insert into public.anggota
      (nomor_anggota, nama, email, telepon, jenis, aktif,
       nis, kelas, status_siswa, sumber_data, disinkron_pada, uid_kartu)
    values
      ('AGT-E2E-02', 'E2E Siswa Bersih', 'e2e.bersih@example.test',
       '080000000002', 'Pelajar', true,
       'E2E-2026-002', 'XI E2E 1', 'aktif', 'oncard', now(), 'E2E0002')
    returning id into v_bersih;
  else
    update public.anggota
       set nama = 'E2E Siswa Bersih',
           email = 'e2e.bersih@example.test',
           telepon = '080000000002',
           jenis = 'Pelajar',
           aktif = true,
           nis = 'E2E-2026-002',
           kelas = 'XI E2E 1',
           status_siswa = 'aktif',
           sumber_data = 'oncard',
           disinkron_pada = now(),
           uid_kartu = 'E2E0002'
     where id = v_bersih;
  end if;

  -- -------------------------------------------------------------------
  -- 2. Buku + salinan
  --    `stok` awal 0; trigger sinkronisasi eksemplar akan menghitungnya.
  -- -------------------------------------------------------------------
  select id into v_buku
    from public.buku
   where lower(isbn) = lower('E2E-ISBN-001');

  if v_buku is null then
    insert into public.buku
      (judul, penulis, penerbit, tahun, isbn, kategori, rak, stok,
       deskripsi, ditambahkan_pada)
    values
      ('E2E Denda & Keterlambatan', 'Tim Penguji', 'PustakaKu',
       2026, 'E2E-ISBN-001', 'Non-Fiksi', 'E2E', 0,
       'Judul khusus fixture staging untuk menguji denda, kwitansi, dan pembatalan.',
       current_date)
    returning id into v_buku;
  else
    update public.buku
       set judul = 'E2E Denda & Keterlambatan',
           penulis = 'Tim Penguji',
           penerbit = 'PustakaKu',
           tahun = 2026,
           kategori = 'Non-Fiksi',
           rak = 'E2E',
           dihapus_pada = null
     where id = v_buku;
  end if;

  -- Hapus pinjaman kedua anggota fixture lebih dulu. Pembayaran denda ikut
  -- terhapus lewat ON DELETE CASCADE, sehingga checklist selalu mulai dari
  -- kondisi "belum dibayar".
  delete from public.peminjaman
   where anggota_id in (v_siswa, v_bersih)
      or kode_pinjam in ('E2E-LATE-001', 'E2E-ACTIVE-001');

  insert into public.eksemplar_buku
    (id, buku_id, nomor_inventaris, status, kondisi_fisik, keterangan)
  values
    (v_copy1, v_buku, 'INV-E2E-0001', 'tersedia', 'layak', 'Fixture E2E'),
    (v_copy2, v_buku, 'INV-E2E-0002', 'dipinjam', 'layak', 'Fixture E2E'),
    (v_copy3, v_buku, 'INV-E2E-0003', 'tersedia', 'layak', 'Fixture E2E')
  on conflict (id) do update
    set buku_id = excluded.buku_id,
        nomor_inventaris = excluded.nomor_inventaris,
        status = excluded.status,
        kondisi_fisik = excluded.kondisi_fisik,
        keterangan = excluded.keterangan;

  -- -------------------------------------------------------------------
  -- 3. Tarif denda dari pengaturan (fallback 2.000 bila belum diisi).
  -- -------------------------------------------------------------------
  select denda_per_hari into v_tarif
    from public.pengaturan_sistem
   where id;

  if v_tarif is null or v_tarif <= 0 then
    v_tarif := 2000;
  end if;

  -- Telat 9 hari (jatuh tempo H-16, kembali H-7).
  v_denda := 9 * v_tarif;

  -- -------------------------------------------------------------------
  -- 4. Pinjaman terlambat, sudah kembali, denda belum dibayar.
  -- -------------------------------------------------------------------
  insert into public.peminjaman
    (id, kode_pinjam, buku_id, anggota_id, eksemplar_id,
     tanggal_pinjam, tanggal_kembali, tanggal_kembali_aktual,
     status, denda, denda_dibayar, catatan, created_at, updated_at)
  values
    ('44444444-4444-4444-8444-444444444441', 'E2E-LATE-001',
     v_buku, v_siswa, v_copy1,
     current_date - 30, current_date - 16, current_date - 7,
     'Terlambat', v_denda, 0,
     'Fixture E2E: terlambat 9 hari, denda belum dibayar.',
     now() - interval '30 days', now());

  -- -------------------------------------------------------------------
  -- 5. Pinjaman aktif yang sudah lewat jatuh tempo (6 hari).
  --    Dipakai untuk menguji label Terlambat pada Tahap 2 dan tombol
  --    Perpanjang / Proses Kembali.
  -- -------------------------------------------------------------------
  insert into public.peminjaman
    (id, kode_pinjam, buku_id, anggota_id, eksemplar_id,
     tanggal_pinjam, tanggal_kembali, tanggal_kembali_aktual,
     status, denda, denda_dibayar, catatan, created_at, updated_at)
  values
    ('44444444-4444-4444-8444-444444444442', 'E2E-ACTIVE-001',
     v_buku, v_siswa, v_copy2,
     current_date - 20, current_date - 6, null,
     'Dipinjam', 0, 0,
     'Fixture E2E: pinjaman aktif lewat jatuh tempo 6 hari.',
     now() - interval '20 days', now());

  raise notice
    'Fixture E2E siap: AGT-E2E-01 (denda % belum lunas), AGT-E2E-02 (bersih), buku %, salinan %.',
    v_denda, v_buku, v_copy1;
end $$;

commit;

-- ---------------------------------------------------------------------
-- Ringkasan untuk pemeriksaan cepat setelah skrip dijalankan.
-- ---------------------------------------------------------------------
select 'anggota' as data, nomor_anggota as kode, nama as keterangan
  from public.anggota
 where nomor_anggota in ('AGT-E2E-01', 'AGT-E2E-02')
union all
select 'buku', isbn, judul
  from public.buku
 where isbn = 'E2E-ISBN-001'
union all
select 'salinan', nomor_inventaris, status
  from public.eksemplar_buku
 where nomor_inventaris like 'INV-E2E-%'
union all
select 'pinjaman', kode_pinjam,
       status || ' · denda ' || denda || ' · dibayar ' || denda_dibayar
  from public.peminjaman
 where kode_pinjam in ('E2E-LATE-001', 'E2E-ACTIVE-001')
order by data, kode;
