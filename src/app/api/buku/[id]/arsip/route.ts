// Arsipkan satu buku tanpa menghapus riwayat peminjamannya.
//
// Kebalikan dari POST /api/buku/[id]/pulihkan: `dihapus_pada` diisi sehingga
// buku hilang dari katalog, tetapi barisnya (dan seluruh riwayat pinjam/denda)
// tetap utuh. DELETE /api/buku/[id] tetap untuk hapus permanen.

import {
  dariSupabase,
  GalatApi,
  jalankan,
  json,
  kolomBelumAda,
  konteksRoute,
} from "@/lib/supabase/konteks";
import { catatJejakServer } from "@/lib/supabase/jejak";
import type { BarisBuku } from "@/lib/supabase/peta";

interface Params {
  params: Promise<{ id: string }>;
}

export async function POST(_request: Request, { params }: Params) {
  return jalankan(async () => {
    const { id } = await params;
    const k = await konteksRoute({
      wajibMasuk: true,
      wajibIzin: "katalog.kelola",
    });

    const { data: sebelum, error: errSebelum } = await k.supabase
      .from("buku")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (errSebelum) throw dariSupabase(errSebelum);
    if (!sebelum) throw new GalatApi("Buku tidak ditemukan.", 404);

    const buku = sebelum as BarisBuku;
    if (buku.dihapus_pada) {
      throw new GalatApi("Buku ini sudah diarsipkan.", 400);
    }

    const { error } = await k.supabase
      .from("buku")
      .update({ dihapus_pada: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      // Kolom belum ada berarti migrasi 202611120001 belum dijalankan.
      if (kolomBelumAda(error)) {
        throw new GalatApi(
          "Kolom arsip belum ada di database. Jalankan migrasi supabase/migrations/202611120001_arsip_buku.sql.",
          409
        );
      }
      throw dariSupabase(error);
    }

    await catatJejakServer(k, {
      jenis: "buku",
      aksi: "Buku diarsipkan",
      objek: buku.judul,
      detail: `riwayat peminjaman dipertahankan · ${buku.kategori}`,
    });

    return json({ ok: true });
  });
}
