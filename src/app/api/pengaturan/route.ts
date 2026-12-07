// Pengaturan sistem perpustakaan: dibaca publik, diubah hanya admin.

import {
  bacaBody,
  dariSupabase,
  jalankan,
  json,
  kolomBelumAda,
  konteksPublik,
  konteksRoute,
} from "@/lib/supabase/konteks";
import { bacaSistem, hapusCacheSistem } from "@/lib/supabase/sistem";
import { sahkanSistem } from "@/lib/sistem-nilai";
import { catatJejakServer } from "@/lib/supabase/jejak";

export async function GET() {
  return jalankan(async () => {
    // Pengaturan dibaca publik oleh seluruh halaman (nama, denda, lama pinjam)
    // dan hanya berubah saat admin menyimpan; bacaSistem() menyimpannya di
    // cache memori proses agar membuka halaman tidak menunggu roundtrip
    // Supabase. Cache dibuang di PUT bawah.
    const k = await konteksPublik();
    return json({ pengaturan: await bacaSistem(k.supabase) });
  });
}

export async function PUT(request: Request) {
  return jalankan(async () => {
    // Gerbang: izin `pengaturan.kelola` — bawaan hanya SUPER ADMIN.
    const k = await konteksRoute({ wajibMasuk: true, wajibIzin: "pengaturan.kelola" });
    const body = (await bacaBody(request)) as Record<string, unknown> | null;
    // Validasi identik dengan yang tampil di layar (modul murni sistem-nilai).
    const s = sahkanSistem(body?.pengaturan);

    const dasar = {
      id: true,
      nama: s.nama,
      tagline: s.tagline,
      lama_pinjam: s.lamaPinjam,
      denda_per_hari: s.dendaPerHari,
      maks_pinjaman: s.maksPinjaman,
      format_inventaris: s.formatInventaris,
      diubah_pada: new Date().toISOString(),
      diubah_oleh: k.pengguna?.nama ?? null,
    };

    let { error } = await k.supabase
      .from("pengaturan_sistem")
      .upsert(
        { ...dasar, denda_hilang: s.dendaHilang, format_label: s.formatLabel },
        { onConflict: "id" },
      );

    // Database yang belum menjalankan migrasi 202611100004/202611100006 belum
    // punya kolom denda_hilang/format_label; simpan sisanya agar halaman
    // Pengaturan tidak gagal total.
    if (kolomBelumAda(error)) {
      ({ error } = await k.supabase
        .from("pengaturan_sistem")
        .upsert(dasar, { onConflict: "id" }));
    }

    if (error) throw dariSupabase(error);
    // Nilai tersimpan sudah berhasil ditulis — jadikan nilai segar untuk GET.
    hapusCacheSistem(s);

    await catatJejakServer(k, {
      jenis: "sistem",
      aksi: "Pengaturan disimpan",
      objek: s.nama,
      detail:
        `lama ${s.lamaPinjam} hr · denda Rp${s.dendaPerHari.toLocaleString("id-ID")}/hari · ` +
        `hilang Rp${s.dendaHilang.toLocaleString("id-ID")} · nomor ${s.formatInventaris} · ` +
        `label ${s.formatLabel === "qr" ? "QR" : "Code 128"}`,
    });
    return json({ pengaturan: s });
  });
}
