// Katalog buku: daftar (publik sesuai izin) & penambahan (admin).

import {
  bacaBody,
  dariSupabase,
  jalankan,
  json,
  kolomBelumAda,
  konteksPublik,
  konteksRoute,
} from "@/lib/supabase/konteks";
import { catatJejakServer } from "@/lib/supabase/jejak";
import { muatBuku } from "@/lib/supabase/muat";
import { dariBuku, keBuku, type BarisBuku } from "@/lib/supabase/peta";
import { sahkanBukuBody } from "@/lib/supabase/validasi";

export async function GET() {
  return jalankan(async () => {
    // Baris yang boleh dilihat sudah ditentukan RLS (matriks izin `katalog.lihat`),
    // sehingga tamu, anggota, dan admin masing-masing menerima set yang benar —
    // GET ini tidak membaca k.pengguna, jadi konteksPublik (tanpa validasi sesi)
    // sudah cukup dan menghemat dua roundtrip per muat halaman.
    const k = await konteksPublik();
    return json(await muatBuku(k.supabase));
  });
}

export async function POST(request: Request) {
  return jalankan(async () => {
    const k = await konteksRoute({ wajibMasuk: true, wajibIzin: "katalog.kelola" });
    const isi = sahkanBukuBody(await bacaBody(request), { wajibSemua: true });

    const baris = dariBuku(isi);

    let { data, error } = await k.supabase
      .from("buku")
      .insert(baris)
      .select("*")
      .single();

    // Database yang belum menjalankan migrasi denda buku hilang belum punya
    // kolom harga; simpan buku tanpa harga agar input tetap berhasil.
    if (kolomBelumAda(error) && "harga" in baris) {
      const tanpaHarga = { ...baris };
      delete tanpaHarga.harga;
      ({ data, error } = await k.supabase
        .from("buku")
        .insert(tanpaHarga)
        .select("*")
        .single());
    }

    if (error) throw dariSupabase(error);

    const buku = keBuku(data as BarisBuku);
    await catatJejakServer(k, {
      jenis: "buku",
      aksi: "Buku ditambahkan",
      objek: buku.judul,
      detail: `stok ${buku.stok} · ${buku.kategori}`,
    });
    return json({ buku }, 201);
  });
}
