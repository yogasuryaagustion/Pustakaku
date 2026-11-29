-- =====================================================================
-- PustakaKu — check-in kios menerima NIS.
--
-- Kios check-in sebelumnya hanya mengenali nomor anggota (AGT-xxxx) dan UID
-- kartu RFID. Siswa yang memindai NIS (dari barcode kartu pelajar atau
-- mengetiknya) ditolak, padahal NIS sekarang tersimpan di tabel anggota
-- (migrasi 202611280001) dan dipakai di seluruh alur sirkulasi.
--
-- Fungsi catat_kunjungan diganti utuh (create or replace) dengan urutan
-- pencocokan yang mengikat:
--   1. nomor_anggota  — kartu perpustakaan, tidak peka huruf besar
--   2. uid_kartu      — reader RFID hanya mengirim UID
--   3. nis            — kolom akademik, spasi diabaikan
--
-- NIS TIDAK unik di database (data historis bisa memuat NIS ganda), jadi
-- pencarian NIS memilih anggota AKTIF lebih dulu; bila tetap ada beberapa
-- kandidat, yang paling lama terdaftar dipakai agar hasilnya dapat diulang.
--
-- Tambahan pada keluaran: `nis`, `kelas`, dan `dicocokkan` (nomor/kartu/nis)
-- supaya kios bisa memastikan siswa dikenali lewat jalur mana.
--
-- Idempoten: create or replace function. Aman dijalankan ulang.
-- =====================================================================

create or replace function public.catat_kunjungan(p_nomor text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_nomor   text := trim(coalesce(p_nomor, ''));
  -- Kode pindai: spasi dibuang, huruf kapital. Dipakai untuk kartu & NIS.
  v_cari    text := upper(regexp_replace(trim(coalesce(p_nomor, '')), '\s', '', 'g'));
  v_anggota public.anggota%rowtype;
  v_jalur   text;
  v_tgl     date := (now() at time zone 'asia/jakarta')::date;
  v_kunj    public.kunjungan%rowtype;
begin
  if v_nomor = '' then
    raise exception 'Nomor anggota, NIS, atau kartu wajib diisi.';
  end if;
  -- Batas 40 karakter mengikuti constraint anggota.nis (2–40).
  if char_length(v_nomor) > 40 or v_nomor !~ '^[A-Za-z0-9 ./_-]+$' then
    raise exception 'Format nomor anggota/NIS tidak valid.';
  end if;

  -- 1) Nomor anggota (kartu cetak sering diketik huruf kecil).
  select * into v_anggota from public.anggota
   where upper(nomor_anggota) = upper(v_nomor);
  if found then
    v_jalur := 'nomor';
  end if;

  -- 2) UID kartu RFID: reader USB hanya mengirim deretan angka/huruf.
  if not found then
    select * into v_anggota from public.anggota
     where upper(regexp_replace(coalesce(uid_kartu, ''), '\s', '', 'g')) = v_cari
     order by aktif desc, created_at
     limit 1;
    if found then
      v_jalur := 'kartu';
    end if;
  end if;

  -- 3) NIS dari sistem akademik. Anggota aktif didahulukan bila NIS ganda.
  if not found then
    select * into v_anggota from public.anggota
     where v_cari <> ''
       and upper(regexp_replace(coalesce(nis, ''), '\s', '', 'g')) = v_cari
     order by aktif desc, created_at
     limit 1;
    if found then
      v_jalur := 'nis';
    end if;
  end if;

  if not found then
    raise exception 'Nomor anggota, NIS, atau kartu tidak terdaftar. Periksa kartu Anda atau hubungi petugas.';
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
      'nis',           v_anggota.nis,
      'kelas',         v_anggota.kelas,
      'dicocokkan',    v_jalur,
      'tanggal',       to_char(v_tgl, 'YYYY-MM-DD'),
      'waktu_masuk',   v_kunj.waktu_masuk
    );
  end if;

  return jsonb_build_object(
    'status',        'baru',
    'nama',          v_anggota.nama,
    'nomor_anggota', v_anggota.nomor_anggota,
    'nis',           v_anggota.nis,
    'kelas',         v_anggota.kelas,
    'dicocokkan',    v_jalur,
    'tanggal',       to_char(v_tgl, 'YYYY-MM-DD'),
    'waktu_masuk',   v_kunj.waktu_masuk
  );
end;
$function$;

comment on function public.catat_kunjungan(text) is
  'Check-in kunjungan berdasarkan nomor anggota, UID kartu RFID, atau NIS; check-in ganda pada hari yang sama dikembalikan sebagai sudah-tercatat.';

revoke all on function public.catat_kunjungan(text) from public, anon;
grant execute on function public.catat_kunjungan(text)
  to authenticated, anon, service_role;

notify pgrst, 'reload schema';
