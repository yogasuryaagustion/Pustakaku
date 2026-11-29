// Pemilihan penyedia data akademik.
//
// Penyedia dipilih lewat env AKADEMIK_PENYEDIA (bawaan: oncard). Menambah
// penyedia baru cukup mendaftarkannya di DAFTAR; route sinkronisasi dan
// halaman tidak perlu tahu vendor mana yang aktif.

import { penyediaHttp } from "./http";
import { penyediaOnCard } from "./oncard";
import type { PenyediaAkademik } from "./tipe";

const DAFTAR: Record<string, PenyediaAkademik> = {
  oncard: penyediaOnCard,
  http: penyediaHttp,
};

/** Nama penyedia yang dikenal (untuk pesan galat & dokumentasi). */
export const NAMA_PENYEDIA = Object.keys(DAFTAR);

/** Nama penyedia aktif; nilai tak dikenal jatuh ke OnCard. */
export function namaPenyediaAktif(): string {
  const diminta = (process.env.AKADEMIK_PENYEDIA ?? "").trim().toLowerCase();
  if (!diminta) return "oncard";
  return diminta in DAFTAR ? diminta : "oncard";
}

/**
 * Penyedia aktif. Nama yang tidak dikenal tidak menggagalkan seluruh
 * aplikasi: nilai tak valid jatuh ke OnCard supaya salah ketik env tidak
 * mematikan integrasi yang sudah berjalan.
 */
export function penyediaAkademik(): PenyediaAkademik {
  return DAFTAR[namaPenyediaAktif()];
}

export { penyediaHttp, penyediaOnCard };
export { GalatAkademik } from "./tipe";
export type {
  HasilTarikAkademik,
  KonfigurasiAkademik,
  OpsiTarikAkademik,
  PenyediaAkademik,
  SiswaAkademik,
  StatusSiswaAkademik,
} from "./tipe";
export { statusSiswaDariAktif } from "./tipe";
