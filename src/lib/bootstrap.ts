"use client";

import { apiFetch } from "./api";
import type { Pengguna } from "./auth";
import type { AjuanKembali, Anggota, Buku, Peminjaman } from "./types";

// Satu request untuk seluruh keadaan awal aplikasi: sesi, kebijakan akses,
// pengaturan sistem, dan empat daftar data perpustakaan. Store sesi,
// kebijakan, pengaturan, dan data membaca janji yang SAMA, sehingga membuka
// halaman hanya memicu satu permintaan HTTP — bukan tujuh yang saling
// berebut enam koneksi browser.

/** Satu bagian data: berisi nilai, atau pesan galat bila bagian itu gagal. */
export interface BagianBootstrap<T> {
  nilai?: T;
  galat?: string;
  /** Status HTTP dari server; 403 berarti peran ini memang tidak berhak. */
  kode?: number;
}

export interface DataBootstrap {
  pengguna: Pengguna | null;
  kebijakan: unknown;
  pengaturan: unknown;
  buku: BagianBootstrap<{
    buku: Buku[];
    dipinjam?: Record<string, number>;
    tersedia?: Record<string, number>;
  }>;
  anggota: BagianBootstrap<{ anggota: Anggota[] }>;
  peminjaman: BagianBootstrap<{ peminjaman: Peminjaman[] }>;
  pengembalian: BagianBootstrap<{ pengembalian: AjuanKembali[] }>;
  eksemplar: BagianBootstrap<{ eksemplar: unknown[]; ringkasan: unknown[] }>;
  rekonsiliasi: BagianBootstrap<unknown>;
}

let permintaan: Promise<DataBootstrap> | null = null;

/** Hasil bootstrap (satu kali jalan); permintaan serentak memakai janji yang sama. */
export function muatBootstrap(): Promise<DataBootstrap> {
  if (!permintaan) {
    permintaan = apiFetch<DataBootstrap>("/api/bootstrap").catch((e) => {
      // Gagal: izinkan percobaan berikutnya memakai endpoint per-bagian.
      permintaan = null;
      throw e;
    });
  }
  return permintaan;
}

/**
 * Buang hasil bootstrap yang tersimpan. Dipanggil saat identitas sesi berubah
 * (masuk/keluar): hasil lama dibaca sebagai tamu dan tidak boleh dipakai ulang.
 */
export function lupakanBootstrap(): void {
  permintaan = null;
}
