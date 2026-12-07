"use client";

import { apiFetch } from "./api";
import { muatBootstrap } from "./bootstrap";

// Katalog membutuhkan dua data lagi di luar entitas perpustakaan: daftar
// eksemplar fisik dan ringkasan rekonsiliasi inventaris. Keduanya sudah ikut
// dikirim /api/bootstrap, jadi muat pertama halaman tidak perlu gelombang
// request kedua (yang dulu menambah ±0,4–0,7 dtk setelah data utama siap).
// Setelah aksi yang mengubah inventaris (`segar` > 0), endpoint biasa dipakai
// lagi supaya angkanya benar-benar baru.

/** Daftar eksemplar: dari bootstrap saat muat pertama, selain itu dari API. */
export async function ambilEksemplarAwal<T>(segar: number): Promise<T> {
  if (segar === 0) {
    try {
      const data = await muatBootstrap();
      const bagian = data.eksemplar?.nilai;
      if (bagian) return bagian as T;
    } catch {
      // Bootstrap gagal — jatuh ke endpoint biasa di bawah.
    }
  }
  return apiFetch<T>("/api/eksemplar");
}

/**
 * Ringkasan rekonsiliasi: dari bootstrap saat muat pertama, selain itu dari
 * API. Nilai bootstrap adalah potret saat halaman dibuka, jadi setelah aksi
 * yang mengubah inventaris (`segar` > 0) angka harus dibaca ulang — kalau tidak
 * kartu ringkasan tetap menampilkan total sebelum perubahan.
 */
export async function ambilRekonsiliasiAwal<T>(segar: number): Promise<T> {
  if (segar === 0) {
    try {
      const data = await muatBootstrap();
      const bagian = data.rekonsiliasi?.nilai;
      if (bagian) return bagian as T;
    } catch {
      // Bootstrap gagal — jatuh ke endpoint biasa di bawah.
    }
  }
  return apiFetch<T>("/api/eksemplar/rekonsiliasi");
}
