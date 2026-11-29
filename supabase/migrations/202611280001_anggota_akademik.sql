-- =====================================================================
-- PustakaKu — fondasi identitas akademik anggota.
--
-- Selama ini identitas siswa hanya tersimpan di tabel pemetaan
-- `anggota_oncard` (NIS) dan tidak pernah masuk ke tabel `anggota`. Akibatnya
-- halaman anggota tidak bisa menampilkan NIS/kelas/status siswa, dan
-- pencarian berdasarkan NIS harus membaca tabel pemetaan terpisah.
--
-- Migrasi ini menambahkan kolom denormalisasi di `anggota`:
--   * nis            — nomor induk siswa (kosong untuk anggota non-pelajar)
--   * kelas          — rombel/kelas, mis. "XI IPA 2"
--   * status_siswa   — aktif | nonaktif | lulus | keluar | pindah
--   * sumber_data    — manual | oncard (asal data identitas)
--   * disinkron_pada — kapan terakhir disegarkan dari sistem akademik
--
-- Yang TIDAK dilakukan di sini:
--   * Tidak mengubah RPC sinkronisasi OnCard yang sudah ada (panjang dan
--     sudah menangani aturan konflik identitas). Kolom baru diisi lewat RPC
--     kecil `perbarui_akademik_anggota` yang dipanggil route setelah
--     pemetaan selesai ditulis.
--   * Tidak membuat NIS unik di database: data historis bisa memuat NIS
--     ganda (kartu lama), dan penolakan migrasi hanya akan menghalangi
--     pekerjaan. Keunikan NIS dijaga di route sinkronisasi, yang sudah
--     menolak tarikan dengan NIS ganda.
--
-- Idempoten: add column if not exists + cek pg_constraint + create or replace.
-- =====================================================================

alter table public.anggota
  add column if not exists nis            text not null default '',
  add column if not exists kelas          text not null default '',
  add column if not exists status_siswa   text not null default 'aktif',
  add column if not exists sumber_data    text not null default 'manual',
  add column if not exists disinkron_pada timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'anggota_nis_format'
  ) then
    alter table public.anggota
      add constraint anggota_nis_format
      check (nis = '' or nis ~ '^[0-9A-Za-z._/-]{2,40}$');
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'anggota_kelas_panjang'
  ) then
    alter table public.anggota
      add constraint anggota_kelas_panjang
      check (char_length(kelas) <= 40);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'anggota_status_siswa_check'
  ) then
    alter table public.anggota
      add constraint anggota_status_siswa_check
      check (status_siswa in ('aktif', 'nonaktif', 'lulus', 'keluar', 'pindah'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'anggota_sumber_data_check'
  ) then
    alter table public.anggota
      add constraint anggota_sumber_data_check
      check (sumber_data in ('manual', 'oncard'));
  end if;
end $$;

-- Pencarian "NIS lengkap / sebagian" cukup memakai indeks B-tree biasa;
-- indeks parsial menghindari entri kosong untuk anggota non-pelajar.
create index if not exists anggota_nis_idx
  on public.anggota (nis)
  where nis <> '';

comment on column public.anggota.nis is
  'Nomor Induk Siswa dari sistem akademik; kosong untuk anggota non-pelajar/manual.';
comment on column public.anggota.kelas is
  'Kelas/rombel siswa, mis. "XI IPA 2".';
comment on column public.anggota.status_siswa is
  'Status siswa menurut sistem akademik: aktif/nonaktif/lulus/keluar/pindah. anggota.aktif tetap penentu boleh-tidaknya meminjam.';
comment on column public.anggota.sumber_data is
  'Asal identitas: manual (diketik petugas) atau oncard (hasil sinkronisasi akademik).';
comment on column public.anggota.disinkron_pada is
  'Kapan terakhir identitas akademik anggota ini disegarkan.';

-- ---------------------------------------------------------------------
-- Backfill: pemetaan OnCard yang sudah ada langsung mengisi kolom baru,
-- supaya data lama tidak perlu menunggu sinkronisasi berikutnya.
-- ---------------------------------------------------------------------
update public.anggota a
   set nis            = btrim(o.nis),
       sumber_data    = 'oncard',
       disinkron_pada = o.disinkron_pada,
       status_siswa   = case when o.aktif then 'aktif' else 'nonaktif' end
  from public.anggota_oncard o
 where o.anggota_id = a.id
   and a.nis = ''
   and btrim(o.nis) <> '';

-- ---------------------------------------------------------------------
-- RPC perbarui_akademik_anggota — satu pintu tulis kolom akademik.
--
-- Masukan: array JSON satu baris per anggota yang sudah dipetakan:
--   [{
--     "anggota_id": "uuid",
--     "nis": "2024001",
--     "kelas": "XI IPA 2",
--     "status_siswa": "aktif"
--   }, ...]
--
-- Aturan:
--   * Hanya NIS/kelas/status yang tidak kosong yang menimpa nilai lama —
--     vendor yang tidak mengirim kelas tidak menghapus kelas lokal.
--   * NIS/kelas kosong dari vendor TIDAK menghapus data yang sudah ada.
--   * sumber_data selalu menjadi 'oncard' untuk baris yang berhasil.
--   * Satu baris gagal tidak membatalkan baris lain.
-- ---------------------------------------------------------------------
create or replace function public.perbarui_akademik_anggota(p_baris jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_batas  constant integer := 500;
  v_total  integer := 0;
  v_ok     integer := 0;
  v_lewat  integer := 0;
  v_gagal  integer := 0;
  v_hasil  jsonb := '[]'::jsonb;
  v_item   jsonb;
  v_id     uuid;
  v_nis    text;
  v_kelas  text;
  v_status text;
  v_alasan text;
begin
  if not (public.boleh('integrasi.kelola') or public.jwt_peran() in ('superuser', 'service_role')) then
    if auth.uid() is null then
      raise exception 'Silakan masuk terlebih dahulu.';
    end if;
    raise exception 'Anda tidak memiliki izin untuk memperbarui data akademik anggota.';
  end if;

  if p_baris is null or jsonb_typeof(p_baris) <> 'array' then
    raise exception 'Data akademik harus berupa array JSON.';
  end if;
  if jsonb_array_length(p_baris) > v_batas then
    raise exception 'Maksimal % baris per panggilan.', v_batas;
  end if;

  for v_item in select * from jsonb_array_elements(p_baris) loop
    v_total := v_total + 1;
    v_alasan := null;

    begin
      v_id := (v_item ->> 'anggota_id')::uuid;
    exception when others then
      v_id := null;
    end;

    if v_id is null then
      v_gagal := v_gagal + 1;
      v_hasil := v_hasil || jsonb_build_object(
        'anggota_id', null, 'status', 'gagal', 'alasan', 'anggota_id bukan UUID yang valid.'
      );
      continue;
    end if;

    v_nis    := btrim(coalesce(v_item ->> 'nis', ''));
    v_kelas  := regexp_replace(coalesce(v_item ->> 'kelas', ''), '\s+', ' ', 'g');
    v_kelas  := btrim(v_kelas);
    v_status := lower(btrim(coalesce(v_item ->> 'status_siswa', '')));

    if v_nis <> '' and v_nis !~ '^[0-9A-Za-z._/-]{2,40}$' then
      v_alasan := 'Format NIS tidak valid (2–40 huruf/angka).';
    elsif char_length(v_kelas) > 40 then
      v_alasan := 'Kelas lebih dari 40 karakter.';
    elsif v_status <> ''
          and v_status not in ('aktif', 'nonaktif', 'lulus', 'keluar', 'pindah') then
      v_alasan := 'Status siswa tidak dikenali.';
    end if;

    if v_alasan is null and not exists (
      select 1 from public.anggota a where a.id = v_id
    ) then
      v_alasan := 'Anggota tidak ditemukan.';
    end if;

    if v_alasan is not null then
      v_gagal := v_gagal + 1;
      v_hasil := v_hasil || jsonb_build_object(
        'anggota_id', v_id, 'status', 'gagal', 'alasan', v_alasan
      );
      continue;
    end if;

    update public.anggota a
       set nis            = case when v_nis <> '' then v_nis else a.nis end,
           kelas          = case when v_kelas <> '' then v_kelas else a.kelas end,
           status_siswa   = case when v_status <> '' then v_status else a.status_siswa end,
           sumber_data    = 'oncard',
           disinkron_pada = now()
     where a.id = v_id;

    if found then
      v_ok := v_ok + 1;
      v_hasil := v_hasil || jsonb_build_object(
        'anggota_id', v_id, 'status', 'diperbarui'
      );
    else
      -- Baris hilang di antara pemeriksaan dan UPDATE (dihapus bersamaan).
      v_lewat := v_lewat + 1;
      v_hasil := v_hasil || jsonb_build_object(
        'anggota_id', v_id, 'status', 'dilewati',
        'alasan', 'Anggota sudah tidak ada saat diperbarui.'
      );
    end if;
  end loop;

  return jsonb_build_object(
    'total', v_total,
    'diperbarui', v_ok,
    'dilewati', v_lewat,
    'gagal', v_gagal,
    'baris', v_hasil
  );
end;
$$;

comment on function public.perbarui_akademik_anggota(jsonb) is
  'Menyegarkan NIS, kelas, dan status siswa pada tabel anggota setelah pemetaan OnCard ditulis; nilai kosong tidak menghapus data lokal.';

revoke all on function public.perbarui_akademik_anggota(jsonb) from public, anon;
grant execute on function public.perbarui_akademik_anggota(jsonb)
  to authenticated, service_role;

notify pgrst, 'reload schema';
