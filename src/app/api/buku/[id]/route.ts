// Ubah / hapus satu buku.

import {
  bacaBody,
  dariSupabase,
  GalatApi,
  jalankan,
  json,
  kolomBelumAda,
  konteksRoute,
} from "@/lib/supabase/konteks";
import { catatJejakServer } from "@/lib/supabase/jejak";
import { dariBuku, keBuku, type BarisBuku } from "@/lib/supabase/peta";
import { sahkanBukuBody } from "@/lib/supabase/validasi";

interface Params {
  params: Promise<{ id: string }>;
}

export async function PUT(request: Request, { params }: Params) {
  return jalankan(async () => {
    const { id } = await params;
    const k = await konteksRoute({ wajibMasuk: true, wajibIzin: "katalog.kelola" });
    const patch = sahkanBukuBody(await bacaBody(request));
    if (Object.keys(patch).length === 0) throw new GalatApi("Tidak ada perubahan yang dikirim.");

    const { data: sebelum, error: errSebelum } = await k.supabase
      .from("buku")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (errSebelum) throw dariSupabase(errSebelum);
    if (!sebelum) throw new GalatApi("Buku tidak ditemukan.", 404);

    const baris = dariBuku(patch);

    let { data, error } = await k.supabase
      .from("buku")
      .update(baris)
      .eq("id", id)
      .select("*")
      .single();

    // Kolom harga baru ada setelah migrasi denda buku hilang; tanpa migrasi
    // perubahan lain tetap disimpan.
    if (kolomBelumAda(error) && "harga" in baris) {
      const tanpaHarga = { ...baris };
      delete tanpaHarga.harga;
      ({ data, error } = await k.supabase
        .from("buku")
        .update(tanpaHarga)
        .eq("id", id)
        .select("*")
        .single());
    }

    if (error) throw dariSupabase(error);

    const buku = keBuku(data as BarisBuku);
    await catatJejakServer(k, {
      jenis: "buku",
      aksi: "Buku diubah",
      objek: patch.judul ?? (sebelum as BarisBuku).judul,
      detail: patch.stok !== undefined ? `stok → ${buku.stok}` : "data diperbarui",
    });
    return json({ buku });
  });
}

export async function DELETE(_request: Request, { params }: Params) {
  return jalankan(async () => {
    const { id } = await params;
    const k = await konteksRoute({ wajibMasuk: true, wajibIzin: "katalog.kelola" });

    const { data: sebelum, error: errSebelum } = await k.supabase
      .from("buku")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (errSebelum) throw dariSupabase(errSebelum);
    if (!sebelum) throw new GalatApi("Buku tidak ditemukan.", 404);

    const buku = sebelum as BarisBuku;

    // Salinan fisik (eksemplar_buku.buku_id) memakai ON DELETE CASCADE, jadi
    // baris eksemplar TIDAK menghalangi hapus permanen — ia ikut terhapus.
    // Yang menghalangi hanyalah riwayat peminjaman
    // (`peminjaman.buku_id on delete restrict`). Periksa lebih dulu agar
    // pesannya menyebut sebab yang sebenarnya, bukan FK generik.
    const { count: jumlahPinjam, error: errPinjam } = await k.supabase
      .from("peminjaman")
      .select("id", { count: "exact", head: true })
      .eq("buku_id", id);
    if (errPinjam) throw dariSupabase(errPinjam);

    if ((jumlahPinjam ?? 0) > 0) {
      throw new GalatApi(
        `Buku "${buku.judul}" punya ${jumlahPinjam} riwayat peminjaman sehingga tidak bisa dihapus permanen. Pilih Arsipkan agar buku hilang dari katalog dengan riwayat tetap tersimpan.`,
        409
      );
    }

    // Hanya untuk keterangan jejak; jumlahnya tidak menghalangi apa pun.
    const { count: jumlahEksemplar } = await k.supabase
      .from("eksemplar_buku")
      .select("id", { count: "exact", head: true })
      .eq("buku_id", id);

    const { error } = await k.supabase.from("buku").delete().eq("id", id);
    if (error) {
      if (error.code === "23503") {
        throw new GalatApi(
          `Buku "${buku.judul}" masih tertaut data lain sehingga tidak bisa dihapus permanen. Pilih Arsipkan agar buku hilang dari katalog dengan riwayat tetap tersimpan.`,
          409
        );
      }
      throw dariSupabase(error);
    }

    await catatJejakServer(k, {
      jenis: "buku",
      aksi: "Buku dihapus",
      objek: buku.judul,
      detail: `${buku.kategori} · ${jumlahEksemplar ?? 0} salinan ikut dihapus`,
    });
    return json({ ok: true, eksemplarDihapus: jumlahEksemplar ?? 0 });
  });
}
