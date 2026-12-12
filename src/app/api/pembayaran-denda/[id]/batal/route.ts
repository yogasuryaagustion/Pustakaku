// Pembatalan penerimaan denda — koreksi kas tanpa menghapus riwayat.
//
// Alasan wajib diisi dan diperiksa lagi di RPC `batalkan_pembayaran`; route
// hanya meneruskan permintaan. Nominal otomatis dikembalikan ke sisa denda
// oleh fungsi database, dan aksinya tercatat di log jenis `keuangan`.

import {
  bacaBody,
  dariSupabase,
  GalatApi,
  jalankan,
  json,
  konteksRoute,
} from "@/lib/supabase/konteks";
import {
  kePembayaranDenda,
  kePeminjaman,
  type BarisPembayaranDenda,
  type BarisPeminjaman,
} from "@/lib/supabase/peta";

interface Params {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: Params) {
  return jalankan(async () => {
    const { id } = await params;
    // Izin `keuangan.kelola` diperiksa di dalam RPC (satu sumber aturan).
    const k = await konteksRoute({ wajibMasuk: true });

    const body = (await bacaBody(request)) as Record<string, unknown> | null;
    const alasan =
      typeof body?.alasan === "string" ? body.alasan.trim().slice(0, 300) : "";
    if (alasan.length < 3) {
      throw new GalatApi("Alasan pembatalan wajib diisi (minimal 3 karakter).");
    }

    const { data, error } = await k.supabase.rpc("batalkan_pembayaran", {
      p_pembayaran_id: id,
      p_alasan: alasan,
    });

    if (error) {
      const pesan = error.message ?? "";
      if (/Could not find the function|function .*batalkan_pembayaran/i.test(pesan)) {
        throw new GalatApi(
          "Migrasi kas denda belum dijalankan. Jalankan 202611290001_kas_denda.sql lebih dulu.",
          503,
        );
      }
      throw dariSupabase(error);
    }

    const hasil = data as unknown as {
      peminjaman: BarisPeminjaman;
      pembayaran: BarisPembayaranDenda;
    };

    return json({
      peminjaman: kePeminjaman(hasil.peminjaman),
      pembayaran: kePembayaranDenda(hasil.pembayaran),
    });
  });
}
