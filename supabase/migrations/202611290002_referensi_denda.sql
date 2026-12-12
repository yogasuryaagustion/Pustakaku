-- =====================================================================
-- PustakaKu — nomor referensi/bukti untuk pembayaran non-tunai.
--
-- Pembayaran transfer atau QRIS tidak meninggalkan uang fisik di kas, sehingga
-- tanpa nomor referensi penerimaannya tidak bisa ditelusuri ke mutasi bank/
-- aplikasi pembayaran. Migrasi ini:
--   1. menambah `pembayaran_denda.nomor_referensi`;
--   2. mewajibkannya untuk metode transfer/QRIS lewat RPC bayar_denda;
--   3. menyimpannya di log keuangan dan mengembalikannya ke UI untuk kwitansi.
--
-- Pembayaran tunai boleh tetap tanpa referensi. Data lama tidak diubah.
-- Idempoten: add column if not exists + drop/create function.
-- =====================================================================

alter table public.pembayaran_denda
  add column if not exists nomor_referensi text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'pembayaran_denda_referensi_panjang'
  ) then
    alter table public.pembayaran_denda
      add constraint pembayaran_denda_referensi_panjang
      check (
        nomor_referensi is null
        or char_length(btrim(nomor_referensi)) between 4 and 120
      );
  end if;
end $$;

-- Tanda tangan 5 argumen diganti 6 argumen dengan nilai bawaan, sehingga
-- pemanggil lama (termasuk lunasi_denda) tetap berjalan.
drop function if exists public.bayar_denda(uuid, integer, text, text, text);

create or replace function public.bayar_denda(
  p_peminjaman_id uuid,
  p_nominal integer,
  p_catatan text default null,
  p_metode text default 'tunai',
  p_petugas_nama text default null,
  p_nomor_referensi text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_p         public.peminjaman%rowtype;
  v_uid       uuid := auth.uid();
  v_aktor     text;
  v_peran     text;
  v_judul     text;
  v_nama      text;
  v_sisa      integer;
  v_total     integer;
  v_metode    text := lower(btrim(coalesce(p_metode, 'tunai')));
  v_referensi text := nullif(btrim(coalesce(p_nomor_referensi, '')), '');
  v_petugas   text;
  v_nomor     text;
  v_bayar     public.pembayaran_denda%rowtype;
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
  if v_metode <> 'tunai' and v_referensi is null then
    raise exception 'Nomor referensi/bukti wajib diisi untuk pembayaran %.',
      v_metode;
  end if;
  if v_referensi is not null and char_length(v_referensi) < 4 then
    raise exception 'Nomor referensi minimal 4 karakter.';
  end if;
  if v_referensi is not null and char_length(v_referensi) > 120 then
    raise exception 'Nomor referensi maksimal 120 karakter.';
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
     nomor_kwitansi, petugas_nama, nomor_referensi)
  values
    (p_peminjaman_id, p_nominal,
     nullif(btrim(coalesce(p_catatan, '')), ''), v_uid, v_metode,
     v_nomor, v_petugas, v_referensi)
  returning * into v_bayar;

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
     format('%s · Rp%s · %s · kwitansi %s · ref %s · sisa Rp%s · %s',
            coalesce(v_nama, '-'),
            replace(to_char(p_nominal::numeric, 'FM999G999G999'), ',', '.'),
            v_metode, v_nomor, coalesce(v_referensi, '-'),
            replace(to_char((v_p.denda - v_p.denda_dibayar)::numeric, 'FM999G999G999'), ',', '.'),
            v_p.kode_pinjam));

  return jsonb_build_object(
    'peminjaman', to_jsonb(v_p),
    'pembayaran', to_jsonb(v_bayar)
  );
end;
$$;

revoke execute on function public.bayar_denda(uuid, integer, text, text, text, text)
  from public, anon;
grant execute on function public.bayar_denda(uuid, integer, text, text, text, text)
  to authenticated, service_role;

notify pgrst, 'reload schema';
