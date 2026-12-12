// Petugas menolak pengajuan peminjaman mandiri. Salinan yang sempat dikunci
// dikembalikan ke rak oleh RPC; baris pengajuan dihapus dan penolakan tetap
// tercatat di log aktivitas.

import {
  bacaBody,
  dariSupabase,
  jalankan,
  json,
  konteksRoute,
} from "@/lib/supabase/konteks";

interface Params {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: Params) {
  return jalankan(async () => {
    const { id } = await params;
    const k = await konteksRoute({
      wajibMasuk: true,
      wajibIzin: "sirkulasi.kelola",
    });

    const body = (await bacaBody(request)) as Record<string, unknown> | null;
    const alasan = typeof body?.alasan === "string" ? body.alasan : null;

    const { data, error } = await k.supabase.rpc("tolak_pinjam", {
      p_peminjaman_id: id,
      p_alasan: alasan,
    });
    if (error) throw dariSupabase(error);

    return json({ ok: true, hasil: data });
  });
}
