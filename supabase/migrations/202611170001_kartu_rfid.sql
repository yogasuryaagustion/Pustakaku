-- PustakaKu — kartu RFID untuk kunjungan & peminjaman.
--
-- Alasan: reader RFID USB (mis. Yaomaltech USB Reader) bekerja seperti
-- keyboard dan hanya mengirim UID kartu (contoh 0008289331), sedangkan sistem
-- selama ini mencocokkan nomor anggota AGT-xxxx dari barcode cetak. Kolom
-- terpisah membuat satu anggota bisa memakai kartu RFID tanpa mengubah nomor
-- anggota maupun kartu cetak yang sudah beredar.
--
-- Fungsi catat_kunjungan ikut diperbarui: bila nomor yang ditempel tidak
-- cocok dengan nomor_anggota, fungsi mencoba uid_kartu. Dengan begitu kiosk
-- check-in tidak perlu tahu apakah yang dipindai barcode atau kartu RFID.

alter table public.anggota
  add column if not exists uid_kartu text;

comment on column public.anggota.uid_kartu is
  'UID kartu RFID (dari reader USB) yang dipetakan ke anggota ini.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'anggota_uid_kartu_format'
  ) then
    alter table public.anggota
      add constraint anggota_uid_kartu_format
      check (uid_kartu is null or uid_kartu ~ '^[0-9A-Za-z]{4,64}$');
  end if;
end $$;

-- Satu kartu fisik hanya boleh menunjuk satu anggota (tidak peka huruf besar).
create unique index if not exists anggota_uid_kartu_unik
  on public.anggota (upper(uid_kartu))
  where uid_kartu is not null;

create or replace function public.catat_kunjungan(p_nomor text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_nomor   text := trim(coalesce(p_nomor, ''));
  v_cari    text := upper(regexp_replace(trim(coalesce(p_nomor, '')), '\s', '', 'g'));
  v_anggota public.anggota%rowtype;
  v_tgl     date := (now() at time zone 'asia/jakarta')::date;
  v_kunj    public.kunjungan%rowtype;
begin
  if v_nomor = '' then
    raise exception 'Nomor anggota wajib diisi.';
  end if;
  if char_length(v_nomor) > 30 or v_nomor !~ '^[A-Za-z0-9 ./_-]+$' then
    raise exception 'Format nomor anggota tidak valid.';
  end if;

  -- Pencocokan tidak peka huruf besar/kecil (kartu cetak sering huruf kecil).
  select * into v_anggota from public.anggota
   where upper(nomor_anggota) = upper(v_nomor);
  if not found then
    -- Kartu RFID: reader hanya mengirim UID, bukan nomor anggota.
    select * into v_anggota from public.anggota
     where upper(uid_kartu) = v_cari;
  end if;
  if not found then
    raise exception 'Nomor anggota atau kartu RFID tidak terdaftar. Periksa kartu Anda atau hubungi petugas.';
  end if;
  if not v_anggota.aktif then
    raise exception 'Kartu anggota % berstatus tidak aktif. Silakan hubungi petugas.',
      v_anggota.nomor_anggota;
  end if;

  -- Check-in ganda pada hari yang sama: ditolak oleh unique index, lalu
  -- dikembalikan sebagai status "sudah-tercatat" (bukan galat).
  insert into public.kunjungan (anggota_id, tanggal_kunjungan, waktu_masuk)
  values (v_anggota.id, v_tgl, now())
  on conflict (anggota_id, tanggal_kunjungan) do nothing
  returning * into v_kunj;

  if v_kunj.id is null then
    select * into v_kunj from public.kunjungan
     where anggota_id = v_anggota.id and tanggal_kunjungan = v_tgl;

    return jsonb_build_object(
      'status',        'sudah-tercatat',
      'nama',          v_anggota.nama,
      'nomor_anggota', v_anggota.nomor_anggota,
      'tanggal',       to_char(v_tgl, 'YYYY-MM-DD'),
      'waktu_masuk',   v_kunj.waktu_masuk
    );
  end if;

  return jsonb_build_object(
    'status',        'baru',
    'nama',          v_anggota.nama,
    'nomor_anggota', v_anggota.nomor_anggota,
    'tanggal',       to_char(v_tgl, 'YYYY-MM-DD'),
    'waktu_masuk',   v_kunj.waktu_masuk
  );
end;
$function$;
