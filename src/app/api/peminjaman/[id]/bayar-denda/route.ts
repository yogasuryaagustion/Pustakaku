// Penerimaan pembayaran denda — boleh sebagian (cicilan).
//
// Nominal dikirim petugas, tetapi sisa denda dan status pinjaman diperiksa
// ulang di fungsi `bayar_denda` supaya tidak ada pembayaran melebihi sisa
// atau untuk pinjaman yang belum dikembalikan.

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
    const k = await konteksRoute({ wajibMasuk: true });

    const body = (await bacaBody(request)) as Record<string, unknown> | null;
    const nominal = Number(body?.nominal);
    if (!Number.isInteger(nominal) || nominal < 1) {
      throw new GalatApi("Nominal pembayaran harus bilangan bulat lebih dari 0.");
    }
    const catatan =
      typeof body?.catatan === "string" && body.catatan.trim()
        ? body.catatan.trim().slice(0, 200)
        : null;

    // Metode hanya tiga nilai yang dikenal; nilai lain jatuh ke tunai agar
    // laporan kas tidak pernah memuat kategori tak terduga.
    const metode =
      body?.metode === "transfer" || body?.metode === "qris"
        ? body.metode
        : "tunai";

    const nomorReferensi =
      typeof body?.nomorReferensi === "string" && body.nomorReferensi.trim()
        ? body.nomorReferensi.trim().slice(0, 120)
        : null;
    if (metode !== "tunai" && !nomorReferensi) {
      throw new GalatApi(
        "Nomor referensi/bukti wajib diisi untuk pembayaran transfer atau QRIS.",
      );
    }

    const { data, error } = await k.supabase.rpc("bayar_denda", {
      p_peminjaman_id: id,
      p_nominal: nominal,
      p_catatan: catatan,
      p_metode: metode,
      p_nomor_referensi: nomorReferensi,
    });
    if (error) {
      const pesan = error.message ?? "";
      if (/function .*bayar_denda|Could not find the function/i.test(pesan)) {
        throw new GalatApi(
          "Migrasi kas denda belum lengkap. Jalankan 202611290001_kas_denda.sql dan 202611290002_referensi_denda.sql lebih dulu.",
          503,
        );
      }
      throw dariSupabase(error);
    }

    // Fungsi mengembalikan { peminjaman, pembayaran }; UI memakai pinjaman
    // terbaru dan data kwitansi untuk dicetak.
    const hasil = data as unknown as {
      peminjaman: BarisPeminjaman;
      pembayaran: BarisPembayaranDenda;
    };
    return json(
      {
        peminjaman: kePeminjaman(hasil.peminjaman),
        pembayaran: kePembayaranDenda(hasil.pembayaran),
      },
      201,
    );
  });
}
