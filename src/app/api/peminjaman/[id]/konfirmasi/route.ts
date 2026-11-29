// Petugas mengonfirmasi pengajuan peminjaman mandiri anggota. Status berubah
// dari "Menunggu Konfirmasi" menjadi "Dipinjam"; salinan fisik sudah dikunci
// sejak pengajuan sehingga tidak ada langkah stok tambahan di sini.

import {
  dariSupabase,
  jalankan,
  json,
  konteksRoute,
} from "@/lib/supabase/konteks";
import { kePeminjaman, type BarisPeminjaman } from "@/lib/supabase/peta";

interface Params {
  params: Promise<{ id: string }>;
}

export async function POST(_request: Request, { params }: Params) {
  return jalankan(async () => {
    const { id } = await params;
    const k = await konteksRoute({
      wajibMasuk: true,
      wajibIzin: "sirkulasi.kelola",
    });

    const { data, error } = await k.supabase.rpc("konfirmasi_pinjam", {
      p_peminjaman_id: id,
    });
    if (error) throw dariSupabase(error);

    return json({
      peminjaman: kePeminjaman(data as unknown as BarisPeminjaman),
    });
  });
}
