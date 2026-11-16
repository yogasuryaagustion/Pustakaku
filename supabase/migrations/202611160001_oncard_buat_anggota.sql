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
