// Akses terjadwal untuk sinkronisasi akademik.
//
// Penjadwal (cron Vercel, GitHub Actions, cron sekolah) tidak punya cookie
// sesi, jadi route sinkronisasi menerima token Bearer khusus server. Token
// hanya berlaku bila AKADEMIK_SYNC_TOKEN diisi minimal 16 karakter; tanpa itu
// jalur ini mati dan endpoint tetap memakai sesi pengguna seperti biasa.
//
// Klien yang dipakai adalah service role karena penjadwal bukan pengguna.
// RPC sinkronisasi memang mengizinkan peran `service_role` (lihat migrasi
// 202611130001_anggota_oncard.sql), sehingga aturan konflik data tetap sama.

import { timingSafeEqual } from "node:crypto";
import { cekIzin, KEBIJAKAN_BAWAAN, normalisasiKebijakan } from "../izin";
import type { Konteks } from "../supabase/konteks";
import { createSupabaseAdmin } from "../supabase/server";

/** Token minimal 16 karakter agar rahasia lemah tidak diterima. */
const PANJANG_TOKEN_MINIMAL = 16;

/** true bila request membawa Bearer token yang sama dengan AKADEMIK_SYNC_TOKEN. */
export function tokenTerjadwalSah(request: Request): boolean {
  const rahasia = (process.env.AKADEMIK_SYNC_TOKEN ?? "").trim();
  if (rahasia.length < PANJANG_TOKEN_MINIMAL) return false;

  const header = (request.headers.get("authorization") ?? "").trim();
  const cocok = /^Bearer\s+(.+)$/i.exec(header);
  if (!cocok) return false;

  const kirim = Buffer.from(cocok[1]);
  const asli = Buffer.from(rahasia);
  if (kirim.length !== asli.length) return false;
  return timingSafeEqual(kirim, asli);
}

/**
 * Konteks tanpa sesi untuk penjadwal. Peran superadmin dipakai agar pemeriksaan
 * izin di kode route konsisten; service role sudah melewati RLS.
 */
export function konteksLayanan(): Konteks {
  const kebijakan = normalisasiKebijakan(KEBIJAKAN_BAWAAN);
  return {
    supabase: createSupabaseAdmin(),
    pengguna: null,
    peran: "superadmin",
    kebijakan,
    izin: (idIzin: string) => cekIzin(kebijakan, "superadmin", idIzin),
  };
}
