-- =====================================================================
-- PustakaKu — tahapan status peminjaman.
--
-- Sebelum migrasi ini, `peminjaman.status` hanya mengenal tiga nilai dan
-- pengajuan mandiri anggota langsung menjadi 'Dipinjam' — petugas tidak punya
-- kesempatan memeriksa sebelum buku diserahkan. Pengajuan pengembalian juga
-- hanya tercatat di tabel `pengembalian_ajuan`, sehingga status pinjaman tidak
-- pernah menunjukkan bahwa buku sedang menunggu pemeriksaan.
--
-- Migrasi ini menetapkan lima tahap:
--   Menunggu Konfirmasi              → pengajuan mandiri anggota, menunggu
--                                      persetujuan petugas (tanggal kembali
--                                      aktual masih kosong)
--   Dipinjam                         → pinjaman berjalan (dibuat petugas, atau
--                                      pengajuan yang sudah dikonfirmasi)
--   Menunggu Verifikasi Pengembalian → anggota mengajukan pengembalian,
--                                      menunggu pemeriksaan kondisi
--   Dikembalikan                     → selesai, tidak terlambat
--   Terlambat                        → selesai, melewati jatuh tempo
--
-- Aturan penting:
--   * "Menunggu Konfirmasi" HANYA dibuat untuk pengajuan mandiri (pemanggil
--     tanpa izin sirkulasi.kelola). Petugas yang mencatat pinjaman langsung
--     mendapat 'Dipinjam' seperti sebelumnya.
--   * Salinan fisik tetap ditandai 'dipinjam' saat pengajuan supaya buku itu
--     tidak bisa dipinjam orang lain selama menunggu konfirmasi. Penolakan
--     mengembalikan salinan ke 'tersedia'.
--   * Verifikasi pengembalian mengembalikan status ke 'Dipinjam' sesaat lalu
--     memanggil kembalikan_buku() yang sudah teruji — aturan denda, kondisi
--     salinan, dan trigger penutup pengajuan tidak berubah.
--
-- Idempoten: constraint diganti lewat DO + create or replace function.
-- =====================================================================

do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'peminjaman_status_check'
  ) then
    alter table public.peminjaman drop constraint peminjaman_status_check;
  end if;

  -- Rapikan data lama yang tidak konsisten SEBELUM constraint baru dipasang.
  -- Tanpa ini, satu baris 'Dipinjam' yang sudah punya tanggal kembali aktual
  -- (atau 'Dikembalikan' tanpa tanggal) membuat seluruh migrasi gagal.
  update public.peminjaman
     set status = case
                    when tanggal_kembali_aktual > tanggal_kembali then 'Terlambat'
                    else 'Dikembalikan'
                  end,
         updated_at = now()
   where status in (
           'Dipinjam',
           'Menunggu Konfirmasi',
           'Menunggu Verifikasi Pengembalian'
         )
     and tanggal_kembali_aktual is not null;

  update public.peminjaman
     set tanggal_kembali_aktual = greatest(tanggal_kembali, tanggal_pinjam)
   where status in ('Dikembalikan', 'Terlambat')
     and tanggal_kembali_aktual is null;

  alter table public.peminjaman
    add constraint peminjaman_status_check
    check (status in (
      'Menunggu Konfirmasi',
      'Dipinjam',
      'Menunggu Verifikasi Pengembalian',
      'Dikembalikan',
      'Terlambat'
    ));

  if exists (
    select 1 from pg_constraint where conname = 'peminjaman_status_kembali'
  ) then
    alter table public.peminjaman drop constraint peminjaman_status_kembali;
  end if;

  -- Pinjaman yang belum selesai selalu punya tanggal kembali aktual kosong.
  alter table public.peminjaman
    add constraint peminjaman_status_kembali
    check (
      (status in (
        'Menunggu Konfirmasi',
        'Dipinjam',
        'Menunggu Verifikasi Pengembalian'
      )) = (tanggal_kembali_aktual is null)
    );
end $$;

comment on column public.peminjaman.status is
  'Tahap pinjaman: Menunggu Konfirmasi (pengajuan mandiri), Dipinjam, Menunggu Verifikasi Pengembalian, Dikembalikan, atau Terlambat (selesai melewati jatuh tempo).';

-- ---------------------------------------------------------------------
-- 1. pinjam_buku — pengajuan mandiri masuk sebagai 'Menunggu Konfirmasi'.
--
--    Tanda tangan fungsi tidak berubah, jadi pemanggil lama tetap berjalan.
--    Perubahan dibanding versi sebelumnya hanya:
--      * deteksi petugas (sirkulasi.kelola) vs anggota;
--      * anggota wajib meminjam untuk kartunya sendiri;
--      * status awal sesuai peran;
--      * hitungan batas pinjaman & stok mencakup pinjaman yang belum selesai
--        (termasuk pengajuan yang menunggu konfirmasi);
--      * pesan log membedakan pengajuan dari pencatatan petugas.
-- ---------------------------------------------------------------------
create or replace function public.pinjam_buku(
  p_buku_id uuid,
  p_anggota_id uuid,
  p_tanggal_pinjam date default null,
  p_lama_hari integer default null,
  p_eksemplar_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tgl        date := coalesce(p_tanggal_pinjam, current_date);
  v_lama       integer;
  v_buku       public.buku%rowtype;
  v_anggota    public.anggota%rowtype;
  v_sistem     public.pengaturan_sistem%rowtype;
  v_dipinjam   integer;
  v_aktif      integer;
  v_tertunggak integer;
  v_coba       integer := 0;
  v_kode       text;
  v_baru       public.peminjaman%rowtype;
  v_uid        uuid := auth.uid();
  v_aktor      text;
  v_peran      text;
  v_staf       boolean;
  v_status     text;
  v_eksemplar  public.eksemplar_buku%rowtype;
  v_punya_eks  integer;
  v_nomor      text;
begin
  if v_uid is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;
  if not (public.boleh('katalog.pinjam') or public.boleh('sirkulasi.kelola')) then
    raise exception 'Anda tidak memiliki izin untuk mengajukan peminjaman.';
  end if;

  -- Petugas mencatat langsung; anggota hanya boleh mengajukan untuk dirinya.
  v_staf := public.boleh('sirkulasi.kelola');
  if not v_staf and p_anggota_id is distinct from public.kartu_saya() then
    raise exception 'Anda hanya bisa mengajukan peminjaman untuk kartu Anda sendiri.';
  end if;

  if v_tgl > current_date + 365 or v_tgl < current_date - 365 then
    raise exception 'Tanggal pinjam di luar rentang yang wajar (±1 tahun).';
  end if;
  if p_lama_hari is not null and (p_lama_hari < 1 or p_lama_hari > 90) then
    raise exception 'Lama pinjam harus antara 1 dan 90 hari.';
  end if;

  select * into v_buku from public.buku where id = p_buku_id for update;
  if not found then
    raise exception 'Buku tidak ditemukan.';
  end if;

  -- Buku berarsip hanya boleh tampil di riwayat.
  if v_buku.dihapus_pada is not null then
    raise exception 'Buku "%" sudah diarsipkan dan tidak bisa dipinjam.', v_buku.judul;
  end if;

  select * into v_anggota from public.anggota where id = p_anggota_id for update;
  if not found then
    raise exception 'Anggota tidak ditemukan.';
  end if;
  if not v_anggota.aktif then
    raise exception 'Anggota % tidak aktif.', v_anggota.nama;
  end if;

  select coalesce(sum(p.denda - p.denda_dibayar), 0) into v_tertunggak
    from public.peminjaman p
   where p.anggota_id = p_anggota_id
     and p.denda > p.denda_dibayar;
  if v_tertunggak > 0 then
    raise exception 'Anggota % masih memiliki denda tertunggak Rp%. Lunasi denda terlebih dahulu.',
      v_anggota.nama,
      replace(to_char(v_tertunggak::numeric, 'FM999G999G999'), ',', '.');
  end if;

  select * into v_sistem from public.pengaturan_sistem where id;
  if not found then
    raise exception 'Pengaturan sistem belum diisi — jalankan migrasi 0002.';
  end if;

  v_lama := coalesce(p_lama_hari, v_sistem.lama_pinjam);

  if p_eksemplar_id is not null then
    select e.* into v_eksemplar
      from public.eksemplar_buku e
     where e.id = p_eksemplar_id
     for update;
    if v_eksemplar.id is null then
      raise exception 'Salinan dengan barcode itu tidak ditemukan.';
    end if;
    if v_eksemplar.buku_id <> p_buku_id then
      raise exception 'Barcode % bukan milik judul "%".',
        v_eksemplar.nomor_inventaris, v_buku.judul;
    end if;
    if v_eksemplar.kondisi_fisik = 'hilang' or v_eksemplar.status = 'hilang' then
      raise exception 'Salinan % dinyatakan hilang dan tidak bisa dipinjam.',
        v_eksemplar.nomor_inventaris;
    end if;
    if v_eksemplar.status <> 'tersedia' then
      raise exception 'Salinan % berstatus % dan tidak bisa dipinjam.',
        v_eksemplar.nomor_inventaris, v_eksemplar.status;
    end if;
  else
    select e.* into v_eksemplar
      from public.eksemplar_buku e
     where e.buku_id = p_buku_id
       and e.status = 'tersedia'
       and e.kondisi_fisik <> 'hilang'
     order by e.nomor_inventaris
     for update skip locked
     limit 1;
  end if;

  select count(*) into v_punya_eks
    from public.eksemplar_buku e
   where e.buku_id = p_buku_id;

  if v_punya_eks > 0 then
    if v_eksemplar.id is null then
      raise exception 'Semua eksemplar "%" sedang dipinjam atau tidak tersedia.', v_buku.judul;
    end if;
  else
    select count(*) into v_dipinjam
      from public.peminjaman
     where buku_id = p_buku_id
       and status in (
         'Menunggu Konfirmasi',
         'Dipinjam',
         'Menunggu Verifikasi Pengembalian'
       );
    if v_buku.stok - v_dipinjam <= 0 then
      raise exception 'Stok "%" habis.', v_buku.judul;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('pinjam:' || p_anggota_id::text, 0));
  select count(*) into v_aktif
    from public.peminjaman
   where anggota_id = p_anggota_id
     and status in (
       'Menunggu Konfirmasi',
       'Dipinjam',
       'Menunggu Verifikasi Pengembalian'
     );
  if v_aktif >= v_sistem.maks_pinjaman then
    raise exception 'Batas maksimal % buku sedang dipinjam. Kembalikan salah satu dulu.',
      v_sistem.maks_pinjaman;
  end if;

  v_status := case when v_staf then 'Dipinjam' else 'Menunggu Konfirmasi' end;

  if v_eksemplar.id is not null then
    -- Salinan dikunci untuk pengajuan juga: buku yang sedang menunggu
    -- konfirmasi tidak boleh dipinjam orang lain.
    update public.eksemplar_buku
       set status = 'dipinjam',
           diedit_pada = now()
     where id = v_eksemplar.id;
    v_nomor := v_eksemplar.nomor_inventaris;
  end if;

  while v_coba < 10 loop
    v_coba := v_coba + 1;
    v_kode := 'PIN-' || lpad(nextval('public.kode_pinjam_seq')::text, 4, '0');
    begin
      insert into public.peminjaman
        (kode_pinjam, buku_id, anggota_id, eksemplar_id,
         tanggal_pinjam, tanggal_kembali, status)
      values
        (v_kode, p_buku_id, p_anggota_id, v_eksemplar.id,
         v_tgl, v_tgl + v_lama, v_status)
      returning * into v_baru;
      exit;
    exception when unique_violation then
      null;
    end;
  end loop;

  if v_baru.id is null then
    raise exception 'Gagal membuat kode pinjam baru.';
  end if;

  select p.nama, p.peran into v_aktor, v_peran
    from public.profiles p where p.id = v_uid;

  insert into public.log_aktivitas
    (aktor_id, anggota_id, aktor, peran, jenis, aksi, objek, detail)
  values
    (v_uid, p_anggota_id, coalesce(v_aktor, 'Anggota'), coalesce(v_peran, 'user'),
     'pinjam',
     case when v_staf then 'Peminjaman dicatat' else 'Pengajuan peminjaman dikirim' end,
     v_buku.judul,
     format('%s · jatuh tempo %s%s%s%s', v_anggota.nama, v_baru.tanggal_kembali,
            case when p_lama_hari is null then '' else ' · lama ' || v_lama || ' hari' end,
            case when v_nomor is null then '' else ' · inv ' || v_nomor end,
            case when v_staf then '' else ' · menunggu konfirmasi petugas' end));

  return to_jsonb(v_baru) || jsonb_build_object('nomor_inventaris', v_nomor);
end;
$$;

revoke all on function public.pinjam_buku(uuid, uuid, date, integer, uuid) from public, anon;
grant execute on function public.pinjam_buku(uuid, uuid, date, integer, uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. konfirmasi_pinjam — petugas menyetujui pengajuan mandiri.
-- ---------------------------------------------------------------------
create or replace function public.konfirmasi_pinjam(p_peminjaman_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_p     public.peminjaman%rowtype;
  v_judul text;
  v_nama  text;
  v_aktor text;
  v_peran text;
begin
  if v_uid is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;
  if not public.boleh('sirkulasi.kelola') then
    raise exception 'Anda tidak memiliki izin untuk mengonfirmasi peminjaman.';
  end if;

  update public.peminjaman
     set status = 'Dipinjam',
         updated_at = now()
   where id = p_peminjaman_id
     and status = 'Menunggu Konfirmasi'
   returning * into v_p;

  if not found then
    raise exception 'Tidak ada pengajuan peminjaman yang menunggu konfirmasi untuk transaksi ini.';
  end if;

  select b.judul into v_judul from public.buku b where b.id = v_p.buku_id;
  select a.nama into v_nama from public.anggota a where a.id = v_p.anggota_id;
  select p.nama, p.peran into v_aktor, v_peran
    from public.profiles p where p.id = v_uid;

  insert into public.log_aktivitas
    (aktor_id, anggota_id, aktor, peran, jenis, aksi, objek, detail)
  values
    (v_uid, v_p.anggota_id, coalesce(v_aktor, 'Petugas'), coalesce(v_peran, 'admin'),
     'pinjam', 'Pengajuan peminjaman dikonfirmasi', coalesce(v_judul, v_p.kode_pinjam),
     format('%s · %s', coalesce(v_nama, ''), v_p.kode_pinjam));

  return to_jsonb(v_p);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. tolak_pinjam — pengajuan ditolak; salinan kembali ke rak.
--    Baris pengajuan dihapus (belum pernah menjadi pinjaman sah) dan jejak
--    penolakan disimpan di log_aktivitas.
-- ---------------------------------------------------------------------
create or replace function public.tolak_pinjam(
  p_peminjaman_id uuid,
  p_alasan text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_p      public.peminjaman%rowtype;
  v_judul  text;
  v_nama   text;
  v_aktor  text;
  v_peran  text;
  v_alasan text := nullif(btrim(coalesce(p_alasan, '')), '');
begin
  if v_uid is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;
  if not public.boleh('sirkulasi.kelola') then
    raise exception 'Anda tidak memiliki izin untuk menolak pengajuan peminjaman.';
  end if;

  select * into v_p from public.peminjaman
   where id = p_peminjaman_id and status = 'Menunggu Konfirmasi'
   for update;
  if not found then
    raise exception 'Tidak ada pengajuan peminjaman yang menunggu konfirmasi untuk transaksi ini.';
  end if;

  if v_p.eksemplar_id is not null then
    update public.eksemplar_buku
       set status = 'tersedia',
           diedit_pada = now()
     where id = v_p.eksemplar_id
       and status = 'dipinjam';
  end if;

  select b.judul into v_judul from public.buku b where b.id = v_p.buku_id;
  select a.nama into v_nama from public.anggota a where a.id = v_p.anggota_id;
  select p.nama, p.peran into v_aktor, v_peran
    from public.profiles p where p.id = v_uid;

  delete from public.peminjaman where id = v_p.id;

  insert into public.log_aktivitas
    (aktor_id, anggota_id, aktor, peran, jenis, aksi, objek, detail)
  values
    (v_uid, v_p.anggota_id, coalesce(v_aktor, 'Petugas'), coalesce(v_peran, 'admin'),
     'pinjam', 'Pengajuan peminjaman ditolak', coalesce(v_judul, v_p.kode_pinjam),
     format('%s%s', coalesce(v_nama, ''),
            case when v_alasan is null then '' else ' · alasan: ' || v_alasan end));

  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. ajukan_kembali — status pinjaman ikut menjadi
--    'Menunggu Verifikasi Pengembalian' agar tahap ini terlihat di semua
--    daftar, bukan hanya lewat tabel pengajuan.
-- ---------------------------------------------------------------------
create or replace function public.ajukan_kembali(
  p_peminjaman_id uuid,
  p_catatan text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_p      public.peminjaman%rowtype;
  v_uid    uuid := auth.uid();
  v_kartu  uuid;
  v_id     uuid;
  v_judul  text;
  v_nama   text;
  v_aktor  text;
  v_peran  text;
begin
  if v_uid is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;

  select * into v_p from public.peminjaman where id = p_peminjaman_id for update;
  if not found then
    raise exception 'Peminjaman tidak ditemukan.';
  end if;
  if v_p.tanggal_kembali_aktual is not null or v_p.status <> 'Dipinjam' then
    raise exception 'Pinjaman % tidak sedang aktif.', v_p.kode_pinjam;
  end if;

  -- Anggota hanya boleh mengajukan pinjamannya sendiri; petugas boleh mewakili.
  v_kartu := public.kartu_saya();
  if not public.boleh('sirkulasi.kelola')
     and (v_kartu is null or v_kartu <> v_p.anggota_id) then
    raise exception 'Anda hanya bisa mengajukan pengembalian untuk pinjaman Anda sendiri.';
  end if;

  if exists (
    select 1 from public.pengembalian_ajuan
     where peminjaman_id = p_peminjaman_id and status = 'menunggu'
  ) then
    raise exception 'Pengembalian % sudah diajukan dan menunggu pemeriksaan petugas.',
      v_p.kode_pinjam;
  end if;

  insert into public.pengembalian_ajuan (peminjaman_id, anggota_id, diajukan_oleh, catatan)
  values (
    p_peminjaman_id,
    v_p.anggota_id,
    v_uid,
    nullif(btrim(coalesce(p_catatan, '')), '')
  )
  returning id into v_id;

  update public.peminjaman
     set status = 'Menunggu Verifikasi Pengembalian',
         updated_at = now()
   where id = p_peminjaman_id;

  select b.judul into v_judul from public.buku b where b.id = v_p.buku_id;
  select a.nama into v_nama from public.anggota a where a.id = v_p.anggota_id;
  select p.nama, p.peran into v_aktor, v_peran
    from public.profiles p where p.id = v_uid;

  insert into public.log_aktivitas
    (aktor_id, anggota_id, aktor, peran, jenis, aksi, objek, detail)
  values
    (v_uid, v_p.anggota_id, coalesce(v_aktor, 'Anggota'), coalesce(v_peran, 'user'),
     'kembali', 'Pengembalian diajukan', coalesce(v_judul, v_p.kode_pinjam),
     format('%s · menunggu pemeriksaan kondisi oleh petugas', coalesce(v_nama, '')));

  return jsonb_build_object('id', v_id, 'status', 'menunggu');
end;
$$;

-- ---------------------------------------------------------------------
-- 5. verifikasi_kembali — status dikembalikan ke 'Dipinjam' sesaat supaya
--    kembalikan_buku() (satu pintu aturan denda & kondisi) tetap dipakai.
-- ---------------------------------------------------------------------
create or replace function public.verifikasi_kembali(
  p_peminjaman_id uuid,
  p_kondisi_fisik text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_hasil jsonb;
begin
  if v_uid is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;
  if not public.boleh('sirkulasi.kelola') then
    raise exception 'Anda tidak memiliki izin untuk memvalidasi pengembalian.';
  end if;
  if p_kondisi_fisik is null or p_kondisi_fisik not in ('layak', 'rusak_ringan', 'rusak_beda', 'hilang') then
    raise exception 'Kondisi buku tidak dikenali.';
  end if;
  if not exists (
    select 1 from public.pengembalian_ajuan
     where peminjaman_id = p_peminjaman_id and status = 'menunggu'
  ) then
    raise exception 'Tidak ada pengajuan pengembalian yang menunggu untuk pinjaman ini.';
  end if;

  -- kembalikan_buku hanya menerima pinjaman berstatus 'Dipinjam'.
  update public.peminjaman
     set status = 'Dipinjam'
   where id = p_peminjaman_id
     and status = 'Menunggu Verifikasi Pengembalian';

  v_hasil := public.kembalikan_buku(p_peminjaman_id, p_kondisi_fisik);

  -- Trigger penutup pengajuan sudah menandai 'disetujui'; lengkapi hasil
  -- pemeriksaannya.
  update public.pengembalian_ajuan
     set kondisi_divalidasi = p_kondisi_fisik,
         diproses_oleh = v_uid,
         diproses_pada = now()
   where peminjaman_id = p_peminjaman_id
     and status = 'disetujui'
     and kondisi_divalidasi is null;

  return v_hasil;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. tolak_kembali — pinjaman kembali berjalan setelah pengajuan ditolak.
-- ---------------------------------------------------------------------
create or replace function public.tolak_kembali(
  p_peminjaman_id uuid,
  p_alasan text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;
  if not public.boleh('sirkulasi.kelola') then
    raise exception 'Anda tidak memiliki izin untuk menolak pengembalian.';
  end if;

  update public.pengembalian_ajuan
     set status = 'ditolak',
         catatan = coalesce(nullif(btrim(coalesce(p_alasan, '')), ''), catatan),
         diproses_oleh = v_uid,
         diproses_pada = now()
   where peminjaman_id = p_peminjaman_id
     and status = 'menunggu';

  if not found then
    raise exception 'Tidak ada pengajuan pengembalian yang menunggu untuk pinjaman ini.';
  end if;

  update public.peminjaman
     set status = 'Dipinjam',
         updated_at = now()
   where id = p_peminjaman_id
     and status = 'Menunggu Verifikasi Pengembalian';

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.konfirmasi_pinjam(uuid) from public, anon;
revoke all on function public.tolak_pinjam(uuid, text) from public, anon;
grant execute on function public.konfirmasi_pinjam(uuid) to authenticated, service_role;
grant execute on function public.tolak_pinjam(uuid, text) to authenticated, service_role;

revoke execute on function public.ajukan_kembali(uuid, text) from public;
revoke execute on function public.verifikasi_kembali(uuid, text) from public;
revoke execute on function public.tolak_kembali(uuid, text) from public;
grant execute on function public.ajukan_kembali(uuid, text) to authenticated, service_role;
grant execute on function public.verifikasi_kembali(uuid, text) to authenticated, service_role;
grant execute on function public.tolak_kembali(uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';
