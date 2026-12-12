// Pencarian siswa untuk meja sirkulasi & halaman anggota.
//
// Versi lama mencocokkan daftar anggota yang sudah dimuat di browser; route ini
// memindahkan pencarian ke server agar tetap benar saat data besar atau saat
// daftar di layar belum lengkap. Pencocokan memakai "mengandung" pada nama,
// NIS, nomor anggota, dan kelas — sama dengan aturan di lib/akademik/cari.ts.
//
// Gerbang: izin `anggota.lihat` (Admin/Super Admin secara bawaan).

import {
  dariSupabase,
  jalankan,
  json,
  kolomBelumAda,
  konteksRoute,
} from "@/lib/supabase/konteks";

const KOLOM_AKADEMIK =
  "id, nomor_anggota, nama, nis, kelas, status_siswa, aktif, uid_kartu, foto";
const KOLOM_DASAR = "id, nomor_anggota, nama, aktif, uid_kartu, foto";

interface BarisSiswa {
  id: string;
  nomor_anggota: string;
  nama: string;
  nis?: string | null;
  kelas?: string | null;
  status_siswa?: string | null;
  aktif: boolean;
  uid_kartu?: string | null;
  foto?: string | null;
}

/**
 * Pola pencarian aman untuk PostgREST: buang karakter yang mengubah sintaks
 * `or` (koma, kurung, persen) lalu rapikan spasi.
 */
function polaCari(q: string): { longgar: string; rapat: string } {
  const longgar = q.replace(/[(),%]/g, " ").replace(/\s+/g, " ").trim();
  return { longgar, rapat: longgar.replace(/\s/g, "") };
}

export async function GET(request: Request) {
  return jalankan(async () => {
    const k = await konteksRoute({
      wajibMasuk: true,
      wajibIzin: "anggota.lihat",
    });

    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim();
    const diminta = Number(url.searchParams.get("limit"));
    const batas = Number.isFinite(diminta)
      ? Math.min(Math.max(Math.trunc(diminta), 1), 50)
      : 20;

    const { longgar, rapat } = polaCari(q);

    /** Filter mengikuti kolom yang benar-benar ada di database. */
    const filterUntuk = (denganAkademik: boolean): string | null => {
      if (!longgar) return null;
      const suku = [
        `nama.ilike.%${longgar}%`,
        `nomor_anggota.ilike.%${rapat}%`,
      ];
      if (denganAkademik) {
        suku.push(`nis.ilike.%${rapat}%`, `kelas.ilike.%${longgar}%`);
      }
      return suku.join(",");
    };

    const ambil = async (kolom: string, denganAkademik: boolean) => {
      let query = k.supabase
        .from("anggota")
        .select(kolom)
        .order("nama", { ascending: true })
        .limit(batas);
      const filter = filterUntuk(denganAkademik);
      if (filter) query = query.or(filter);
      return query;
    };

    let { data, error } = await ambil(KOLOM_AKADEMIK, true);

    // Migrasi akademik belum dijalankan: tetap layani pencarian dasar agar
    // halaman sirkulasi tidak mati hanya karena kolom NIS/kelas belum ada.
    if (kolomBelumAda(error)) {
      ({ data, error } = await ambil(KOLOM_DASAR, false));
    }
    if (error) throw dariSupabase(error);

    const siswa = ((data ?? []) as unknown as BarisSiswa[]).map((b) => ({
      id: b.id,
      nomorAnggota: b.nomor_anggota,
      nama: b.nama,
      nis: b.nis ?? "",
      kelas: b.kelas ?? "",
      statusSiswa: b.status_siswa ?? (b.aktif ? "aktif" : "nonaktif"),
      aktif: b.aktif,
      uidKartu: b.uid_kartu ?? null,
      foto: b.foto ?? null,
    }));

    return json({ siswa, q, batas });
  });
}
