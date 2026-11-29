// Kontrak adapter data akademik.
//
// Perpustakaan hanya butuh identitas minimum siswa (NIS, nama, kelas, status
// aktif) untuk mencetak kartu, mencocokkan peminjaman, dan menampilkan data
// anggota. Kontrak ini sengaja sempit supaya penyedia lain (Dapodik, API
// sekolah sendiri, impor CSV) bisa ditambahkan tanpa mengubah route dan
// halaman — cukup satu modul baru yang memenuhi `PenyediaAkademik`.
//
// Dua penyedia tersedia: OnCard (src/lib/akademik/oncard.ts) dan API
// akademik generik lewat HTTP (src/lib/akademik/http.ts).

import type { AnggotaOnCard } from "../oncard/tipe";

/**
 * Satu siswa menurut penyedia akademik. Bentuknya identik dengan data OnCard
 * yang sudah dipakai integrasi, sehingga adapter OnCard tidak perlu
 * menerjemahkan ulang dan aturan pencocokan tetap satu sumber.
 */
export type SiswaAkademik = AnggotaOnCard;

/** Status siswa yang dikenali kolom anggota.status_siswa. */
/** Galat penyedia akademik dengan status HTTP yang jelas. */
export class GalatAkademik extends Error {
  status: number;

  constructor(pesan: string, status = 502) {
    super(pesan);
    this.name = "GalatAkademik";
    this.status = status;
  }
}

export type StatusSiswaAkademik =
  | "aktif"
  | "nonaktif"
  | "lulus"
  | "keluar"
  | "pindah";

/** Terjemahan flag `aktif` dari penyedia ke status_siswa database. */
export function statusSiswaDariAktif(aktif: boolean): StatusSiswaAkademik {
  return aktif ? "aktif" : "nonaktif";
}

export interface KonfigurasiAkademik {
  /** Nama penyedia yang aktif, mis. "oncard". */
  penyedia: string;
  /** true bila memakai data contoh di memori (tidak menulis ke database). */
  mock: boolean;
  baseUrl: string | null;
  punyaKunci: boolean;
  batasHalaman: number;
  maksHalaman: number;
  /** true bila penyedia siap dipanggil (mock atau kredensial lengkap). */
  siap: boolean;
}

export interface HasilTarikAkademik {
  siswa: SiswaAkademik[];
  sumber: "oncard" | "mock" | "http";
  halaman: number;
  catatan: string[];
}

export interface OpsiTarikAkademik {
  /** Hanya ambil data yang berubah sejak waktu ini (ISO 8601). */
  updatedSince?: string;
  maksHalaman?: number;
}

/** Satu penyedia data akademik. */
export interface PenyediaAkademik {
  /** Nama pendek yang dipakai di konfigurasi & respons API. */
  readonly nama: string;
  konfigurasi(): KonfigurasiAkademik;
  tarik(opsi?: OpsiTarikAkademik): Promise<HasilTarikAkademik>;
}
