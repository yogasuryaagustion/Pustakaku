-- =====================================================================
-- PustakaKu — pertanggungjawaban pembayaran tunai (kas denda).
--
-- Sebelum migrasi ini `pembayaran_denda` hanya menyimpan nominal, catatan,
-- dan akun penerima. Tidak ada metode bayar, nomor kwitansi, nama petugas
-- (snapshot), atau cara membatalkan penerimaan yang salah. Akibatnya kas
-- tidak bisa direkonsiliasi per petugas/metode dan koreksi hanya mungkin
-- lewat SQL manual tanpa jejak.
--
-- Migrasi ini:
--   1. menambah kolom metode, nomor_kwitansi (unik), petugas_nama, dan
--      kolom pembatalan;
--   2. memberi nomor kwitansi berurutan untuk penerimaan baru (fungsi
--      nomor_kwitansi_denda) dan nomor pengganti untuk data lama;
--   3. memperluas bayar_denda dengan metode + nama petugas;
--   4. menambah batalkan_pembayaran yang WAJIB alasan dan mengembalikan
--      denda_dibayar;
--   5. menambah jenis log `keuangan` untuk pembayaran & pembatalan;
--   6. menambah izin keuangan.lihat / keuangan.kelola.
--
-- Idempoten: add column if not exists, drop/create function, dan merge izin.
-- =====================================================================

alter table public.pembayaran_denda
  add column if not exists metode         text not null default 'tunai',
  add column if not exists nomor_kwitansi text,
  add column if not exists petugas_nama   text,
  add column if not exists dibatalkan_pada timestamptz,
  add column if not exists alasan_batal    text,
  add column if not exists dibatalkan_oleh uuid references auth.users (id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'pembayaran_denda_metode_check'
  ) then
    alter table public.pembayaran_denda
      add constraint pembayaran_denda_metode_check
      check (metode in ('tunai', 'transfer', 'qris'));
  end if;
end $$;

-- Nomor kwitansi unik; kolom boleh null untuk baris yang belum diberi nomor.
create unique index if not exists pembayaran_denda_kwitansi_unik
  on public.pembayaran_denda (nomor_kwitansi)
  where nomor_kwitansi is not null;

create sequence if not exists public.kwitansi_denda_seq;

create or replace function public.nomor_kwitansi_denda()
returns text
language sql
volatile
as $$
  select 'KD-' || to_char(now(), 'YYYYMMDD') || '-' ||
         lpad(nextval('public.kwitansi_denda_seq')::text, 4, '0')
$$;

revoke all on function public.nomor_kwitansi_denda() from public, anon;
grant execute on function public.nomor_kwitansi_denda() to authenticated, service_role;

-- Data lama: beri nomor pengganti yang stabil (tidak memakai sequence agar
-- tidak menabrak nomor penerimaan baru) dan lengkapi nama petugasnya.
update public.pembayaran_denda
   set nomor_kwitansi = 'KD-LAMA-' || upper(replace(id::text, '-', ''))
 where nomor_kwitansi is null;

update public.pembayaran_denda b
   set petugas_nama = p.nama
  from public.profiles p
 where p.id = b.diterima_oleh
   and b.petugas_nama is null;

-- Petugas keuangan juga perlu melihat riwayat penerimaan.
drop policy if exists pembayaran_denda_lihat on public.pembayaran_denda;
create policy pembayaran_denda_lihat on public.pembayaran_denda
  for select to authenticated
  using (
    public.boleh('sirkulasi.lihat')
    or public.boleh('sirkulasi.kelola')
    or public.boleh('keuangan.lihat')
    or public.boleh('keuangan.kelola')
    or (
      public.boleh('panel.pinjaman')
      and exists (
        select 1 from public.peminjaman p
         where p.id = pembayaran_denda.peminjaman_id
           and p.anggota_id = public.kartu_saya()
      )
    )
  );

-- ---------------------------------------------------------------------
-- 1. bayar_denda — metode + nomor kwitansi + snapshot nama petugas.
--
-- Tanda tangan lama (3 argumen) diganti fungsi 5 argumen dengan nilai
-- bawaan, sehingga pemanggil lama tetap berjalan tanpa perubahan.
-- ---------------------------------------------------------------------
drop function if exists public.bayar_denda(uuid, integer, text);

create or replace function public.bayar_denda(
  p_peminjaman_id uuid,
  p_nominal integer,
  p_catatan text default null,
  p_metode text default 'tunai',
  p_petugas_nama text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_p       public.peminjaman%rowtype;
  v_uid     uuid := auth.uid();
  v_aktor   text;
  v_peran   text;
  v_judul   text;
  v_nama    text;
  v_sisa    integer;
  v_total   integer;
  v_metode  text := lower(btrim(coalesce(p_metode, 'tunai')));
  v_petugas text;
  v_nomor   text;
  v_bayar   public.pembayaran_denda%rowtype;
begin
  if v_uid is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;
  if not public.boleh('sirkulasi.kelola') then
    raise exception 'Anda tidak memiliki izin untuk menerima pembayaran denda.';
  end if;
  if v_metode not in ('tunai', 'transfer', 'qris') then
    raise exception 'Metode pembayaran tidak dikenali.';
  end if;

  select * into v_p from public.peminjaman where id = p_peminjaman_id for update;
  if not found then
    raise exception 'Peminjaman tidak ditemukan.';
  end if;
  if v_p.tanggal_kembali_aktual is null then
    raise exception 'Peminjaman % belum dikembalikan — belum ada denda yang harus dibayar.',
      v_p.kode_pinjam;
  end if;

  -- Saldo adalah turunan ledger, bukan kolom yang dipercaya begitu saja.
  -- Menghitung dari sini membuat data lama yang sempat tidak konsisten ikut
  -- terkoreksi pada pembayaran berikutnya, bukan memblokir pembayaran sah.
  select coalesce(sum(nominal), 0)::integer
    into v_total
    from public.pembayaran_denda
   where peminjaman_id = p_peminjaman_id
     and dibatalkan_pada is null;

  v_sisa := v_p.denda - v_total;
  if v_sisa <= 0 then
    raise exception 'Denda peminjaman % sudah lunas.', v_p.kode_pinjam;
  end if;
  if p_nominal is null or p_nominal < 1 then
    raise exception 'Nominal pembayaran harus lebih dari 0.';
  end if;
  if p_nominal > v_sisa then
    raise exception 'Nominal Rp% melebihi sisa denda Rp%.',
      replace(to_char(p_nominal::numeric, 'FM999G999G999'), ',', '.'),
      replace(to_char(v_sisa::numeric, 'FM999G999G999'), ',', '.');
  end if;

  select coalesce(nullif(btrim(coalesce(p_petugas_nama, '')), ''),
                  nullif(btrim(p.nama), ''),
                  p.email,
                  'Petugas')
    into v_petugas
    from public.profiles p
   where p.id = v_uid;

  v_nomor := public.nomor_kwitansi_denda();

  insert into public.pembayaran_denda
    (peminjaman_id, nominal, catatan, diterima_oleh, metode,
     nomor_kwitansi, petugas_nama)
  values
    (p_peminjaman_id, p_nominal,
     nullif(btrim(coalesce(p_catatan, '')), ''), v_uid, v_metode,
     v_nomor, v_petugas)
  returning * into v_bayar;

  -- Hitung ulang dari seluruh pembayaran yang belum dibatalkan. Satu sumber
  -- kebenaran: tidak ada tambah/kurang manual yang bisa membuat saldo drift.
  select coalesce(sum(nominal), 0)::integer
    into v_total
    from public.pembayaran_denda
   where peminjaman_id = p_peminjaman_id
     and dibatalkan_pada is null;

  update public.peminjaman
     set denda_dibayar = v_total,
         denda_dibayar_pada = case
           when v_total >= denda then now()
           else null
         end,
         updated_at = now()
   where id = p_peminjaman_id
  returning * into v_p;

  select b.judul into v_judul from public.buku b where b.id = v_p.buku_id;
  select a.nama  into v_nama  from public.anggota a where a.id = v_p.anggota_id;
  select p.nama, p.peran into v_aktor, v_peran
    from public.profiles p where p.id = v_uid;

  insert into public.log_aktivitas
    (aktor_id, anggota_id, aktor, peran, jenis, aksi, objek, detail)
  values
    (v_uid, v_p.anggota_id, coalesce(v_aktor, v_petugas), coalesce(v_peran, 'admin'),
     'keuangan', 'Pembayaran denda diterima', coalesce(v_judul, v_p.kode_pinjam),
     format('%s · Rp%s · %s · kwitansi %s · sisa Rp%s · %s',
            coalesce(v_nama, '-'),
            replace(to_char(p_nominal::numeric, 'FM999G999G999'), ',', '.'),
            v_metode, v_nomor,
            replace(to_char((v_p.denda - v_p.denda_dibayar)::numeric, 'FM999G999G999'), ',', '.'),
            v_p.kode_pinjam));

  return jsonb_build_object(
    'peminjaman', to_jsonb(v_p),
    'pembayaran', to_jsonb(v_bayar)
  );
end;
$$;

revoke execute on function public.bayar_denda(uuid, integer, text, text, text)
  from public, anon;
grant execute on function public.bayar_denda(uuid, integer, text, text, text)
  to authenticated, service_role;

-- lunasi_denda tetap memakai jalur yang sama (metode bawaan tunai).
create or replace function public.lunasi_denda(p_peminjaman_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_p     public.peminjaman%rowtype;
  v_sisa  integer;
  v_hasil jsonb;
begin
  select * into v_p from public.peminjaman where id = p_peminjaman_id for update;
  if not found then
    raise exception 'Peminjaman tidak ditemukan.';
  end if;
  -- Sisa dihitung dari ledger yang sama dengan bayar_denda, bukan dari kolom
  -- saldo, agar pelunasan tetap benar bila kolom pernah menyimpang.
  select coalesce(sum(nominal), 0)::integer
    into v_sisa
    from public.pembayaran_denda
   where peminjaman_id = p_peminjaman_id
     and dibatalkan_pada is null;

  v_sisa := v_p.denda - v_sisa;

  v_hasil := public.bayar_denda(p_peminjaman_id, v_sisa, 'Pelunasan sisa denda');
  return (v_hasil -> 'peminjaman');
end;
$$;

revoke execute on function public.lunasi_denda(uuid) from public, anon;
grant execute on function public.lunasi_denda(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. batalkan_pembayaran — koreksi penerimaan yang salah, wajib alasan.
--    Baris tidak dihapus agar audit tetap utuh; denda_dibayar dihitung ulang
--    dari total pembayaran yang belum dibatalkan.
-- ---------------------------------------------------------------------
create or replace function public.batalkan_pembayaran(
  p_pembayaran_id uuid,
  p_alasan text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_bayar  public.pembayaran_denda%rowtype;
  v_p      public.peminjaman%rowtype;
  v_total  integer;
  v_alasan text := nullif(btrim(coalesce(p_alasan, '')), '');
  v_aktor  text;
  v_peran  text;
  v_judul  text;
  v_nama   text;
begin
  if v_uid is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;
  if not public.boleh('keuangan.kelola') then
    raise exception 'Anda tidak memiliki izin untuk membatalkan pembayaran.';
  end if;
  if v_alasan is null or char_length(v_alasan) < 3 then
    raise exception 'Alasan pembatalan wajib diisi (minimal 3 karakter).';
  end if;

  select * into v_bayar
    from public.pembayaran_denda
   where id = p_pembayaran_id
   for update;
  if not found then
    raise exception 'Pembayaran tidak ditemukan.';
  end if;
  if v_bayar.dibatalkan_pada is not null then
    raise exception 'Pembayaran ini sudah dibatalkan.';
  end if;
  -- Pemisahan tugas: penerima kas tidak boleh mengoreksi kwitansinya sendiri,
  -- termasuk Super Admin. Koreksi harus dilakukan petugas lain yang berwenang.
  if v_bayar.diterima_oleh is not null and v_bayar.diterima_oleh = v_uid then
    raise exception 'Kwitansi yang Anda terima sendiri tidak dapat dibatalkan. Minta Super Admin lain meninjaunya.';
  end if;

  select * into v_p
    from public.peminjaman
   where id = v_bayar.peminjaman_id
   for update;
  if not found then
    raise exception 'Peminjaman sumber pembayaran tidak ditemukan.';
  end if;
  update public.pembayaran_denda
     set dibatalkan_pada = now(),
         alasan_batal = v_alasan,
         dibatalkan_oleh = v_uid
   where id = v_bayar.id
  returning * into v_bayar;

  -- Saldo dihitung ulang dari ledger setelah baris ditandai batal. Pembatalan
  -- tidak perlu aritmetika sendiri, sehingga tidak mungkin menyimpang dari
  -- total pembayaran yang sah.
  select coalesce(sum(nominal), 0)::integer
    into v_total
    from public.pembayaran_denda
   where peminjaman_id = v_bayar.peminjaman_id
     and dibatalkan_pada is null;

  update public.peminjaman
     set denda_dibayar = v_total,
         denda_dibayar_pada = case
           when v_total >= denda then coalesce(denda_dibayar_pada, now())
           else null
         end,
         updated_at = now()
   where id = v_p.id
  returning * into v_p;

  select b.judul into v_judul from public.buku b where b.id = v_p.buku_id;
  select a.nama  into v_nama  from public.anggota a where a.id = v_p.anggota_id;
  select p.nama, p.peran into v_aktor, v_peran
    from public.profiles p where p.id = v_uid;

  insert into public.log_aktivitas
    (aktor_id, anggota_id, aktor, peran, jenis, aksi, objek, detail)
  values
    (v_uid, v_p.anggota_id, coalesce(v_aktor, 'Petugas'), coalesce(v_peran, 'admin'),
     'keuangan', 'Pembayaran denda dibatalkan', coalesce(v_judul, v_p.kode_pinjam),
     format('%s · Rp%s · kwitansi %s · alasan: %s · %s',
            coalesce(v_nama, '-'),
            replace(to_char(v_bayar.nominal::numeric, 'FM999G999G999'), ',', '.'),
            coalesce(v_bayar.nomor_kwitansi, '-'), v_alasan, v_p.kode_pinjam));

  return jsonb_build_object(
    'peminjaman', to_jsonb(v_p),
    'pembayaran', to_jsonb(v_bayar)
  );
end;
$$;

revoke execute on function public.batalkan_pembayaran(uuid, text) from public, anon;
grant execute on function public.batalkan_pembayaran(uuid, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Jenis log `keuangan` (tanpa menghapus jenis lama).
-- ---------------------------------------------------------------------
do $$
declare
  v_nama text;
begin
  select c.conname into v_nama
    from pg_constraint c
   where c.conrelid = 'public.log_aktivitas'::regclass
     and c.contype = 'c'
     and pg_get_constraintdef(c.oid) like '%jenis%'
   limit 1;

  if v_nama is not null then
    execute format('alter table public.log_aktivitas drop constraint %I', v_nama);
  end if;

  alter table public.log_aktivitas
    add constraint log_aktivitas_jenis_check
    check (jenis in ('masuk', 'pinjam', 'kembali', 'perpanjang',
                     'buku', 'anggota', 'akun', 'sistem', 'denda',
                     'keuangan'));
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Izin keuangan.lihat / keuangan.kelola di matriks kebijakan.
--    keuangan.kelola hanya Super Admin: Admin yang menerima kas tidak boleh
--    membatalkan kwitansinya sendiri (ditegakkan juga di batalkan_pembayaran).
-- ---------------------------------------------------------------------
do $$
declare
  m jsonb;
  k text;
  baru jsonb := '{
    "tamu":       {"keuangan.lihat": false, "keuangan.kelola": false},
    "user":       {"keuangan.lihat": false, "keuangan.kelola": false},
    "admin":      {"keuangan.lihat": true,  "keuangan.kelola": false},
    "superadmin": {"keuangan.lihat": true,  "keuangan.kelola": true}
  }'::jsonb;
begin
  select coalesce(k2.izin, '{}'::jsonb) into m
    from public.kebijakan_akses k2 where k2.id;

  if m is null or m = '{}'::jsonb then
    raise exception
      'Baris kebijakan_akses masih kosong — jalankan migrasi kebijakan lebih dulu.';
  end if;

  foreach k in array array['tamu', 'user', 'admin', 'superadmin'] loop
    m := m || jsonb_build_object(
      k, coalesce(m -> k, '{}'::jsonb) || coalesce(baru -> k, '{}'::jsonb)
    );
  end loop;

  update public.kebijakan_akses set izin = m where id;
end;
$$;

notify pgrst, 'reload schema';
