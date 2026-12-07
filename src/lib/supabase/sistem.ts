// Pembacaan & cache pengaturan sistem (tabel `pengaturan_sistem`).
//
// Baris ini dibaca publik oleh SELURUH halaman (nama, denda, lama pinjam) dan
// hanya berubah saat admin menyimpan. Di-cache sebentar di memori proses agar
// membuka halaman — termasuk bootstrap — tidak menunggu roundtrip Supabase.

import type { SupabaseClient } from "@supabase/supabase-js";
import { dariSupabase } from "./konteks";
import {
  sahkanSistem,
  SISTEM_DEFAULT,
  type SistemPengaturan,
} from "../sistem-nilai";

interface BarisSistem {
  nama: string;
  tagline: string;
  lama_pinjam: number;
  denda_per_hari: number;
  denda_hilang: number | null;
  maks_pinjaman: number;
  format_inventaris: string | null;
  format_label: string | null;
  diubah_pada: string | null;
  diubah_oleh: string | null;
}

const TTL_SISTEM_MS = 30_000;
let cacheSistem: { nilai: SistemPengaturan; kedaluwarsa: number } | null = null;

function keSistem(r: BarisSistem | null): SistemPengaturan {
  if (!r) return SISTEM_DEFAULT;
  return sahkanSistem({
    nama: r.nama,
    tagline: r.tagline,
    lamaPinjam: r.lama_pinjam,
    dendaPerHari: r.denda_per_hari,
    dendaHilang: r.denda_hilang ?? SISTEM_DEFAULT.dendaHilang,
    maksPinjaman: r.maks_pinjaman,
    formatInventaris: r.format_inventaris ?? SISTEM_DEFAULT.formatInventaris,
    // Database yang belum menjalankan migrasi format label jatuh ke QR.
    formatLabel: r.format_label ?? SISTEM_DEFAULT.formatLabel,
  });
}

/**
 * Nilai pengaturan terbaru. `nilaiBaru` diisi setelah admin menyimpan agar
 * request berikutnya langsung memakai nilai yang baru ditulis.
 */
export function hapusCacheSistem(nilaiBaru?: SistemPengaturan): void {
  cacheSistem = nilaiBaru
    ? { nilai: nilaiBaru, kedaluwarsa: Date.now() + TTL_SISTEM_MS }
    : null;
}

export async function bacaSistem(
  supabase: SupabaseClient,
): Promise<SistemPengaturan> {
  const kini = Date.now();
  if (cacheSistem && cacheSistem.kedaluwarsa > kini) return cacheSistem.nilai;

  const { data, error } = await supabase
    .from("pengaturan_sistem")
    // `*` dipakai agar database yang belum menjalankan migrasi denda buku
    // hilang (kolom denda_hilang) tetap bisa dibaca.
    .select("*")
    .eq("id", true)
    .maybeSingle();
  if (error) throw dariSupabase(error);

  const nilai = keSistem((data as BarisSistem | null) ?? null);
  cacheSistem = { nilai, kedaluwarsa: kini + TTL_SISTEM_MS };
  return nilai;
}
