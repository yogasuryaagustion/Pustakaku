// Pencarian & pencocokan siswa untuk meja sirkulasi.
//
// Satu kolom masukan dipakai untuk tiga hal: menempelkan kartu (nomor anggota
// atau UID RFID), memindai NIS lengkap, dan mengetik nama/NIS sebagian.
// Aturan di sini murni (tanpa React/Supabase) supaya halaman anggota dan modal
// peminjaman selalu cocok dengan siswa yang sama.

export interface SiswaDicari {
  nama: string;
  /** Nomor Induk Siswa dari kolom akademik anggota. */
  nis?: string | null;
  /** Kelas/rombel; ikut dicari agar "XI IPA" menyaring satu rombel. */
  kelas?: string | null;
  nomorAnggota?: string | null;
  uidKartu?: string | null;
}

/** Huruf kecil, spasi dirapatkan — dasar semua perbandingan teks. */
export function normalisasiCari(nilai?: string | null): string {
  return (nilai ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Kode kartu/NIS: tanpa spasi dan huruf besar.
 * Scanner USB mengirim kode persis, jadi spasi dari salah tempel diabaikan.
 */
export function normalisasiKode(nilai?: string | null): string {
  return (nilai ?? "").replace(/\s+/g, "").toUpperCase();
}

/**
 * true bila kata kunci cocok dengan nama, NIS, nomor anggota, atau kelas.
 * Semua pencocokan bersifat "mengandung", sehingga NIS sebagian
 * ("2024") menemukan 2024001 dan nama sebagian menemukan nama lengkap.
 */
export function cocokCariSiswa(s: SiswaDicari, kata: string): boolean {
  const k = normalisasiCari(kata);
  if (!k) return true;
  return [s.nama, s.nomorAnggota, s.nis, s.kelas].some((nilai) =>
    normalisasiCari(nilai).includes(k),
  );
}

/** Saran siswa untuk satu kata kunci, dibatasi agar daftar tetap ringkas. */
export function cariSiswa<T extends SiswaDicari>(
  daftar: readonly T[],
  kata: string,
  batas = 8,
): T[] {
  const k = normalisasiCari(kata);
  if (!k) return [];
  return daftar.filter((s) => cocokCariSiswa(s, k)).slice(0, batas);
}

/**
 * Pencocokan hasil pindai: nomor anggota, UID kartu, atau NIS — harus persis
 * (bukan sebagian) supaya kartu orang lain tidak pernah terpilih otomatis.
 */
export function cocokPindaiSiswa(s: SiswaDicari, kode: string): boolean {
  const k = normalisasiKode(kode);
  if (!k) return false;
  return [s.nomorAnggota, s.uidKartu, s.nis].some(
    (nilai) => normalisasiKode(nilai) === k,
  );
}
