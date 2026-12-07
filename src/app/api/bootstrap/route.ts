// Bootstrap satu request: sesi, kebijakan akses, pengaturan sistem, dan semua
// daftar data perpustakaan yang dibutuhkan layar pertama — termasuk inventaris
// (eksemplar fisik + ringkasan rekonsiliasi) yang dipakai katalog & inventaris.
//
// Sebelumnya klien memanggil /api/auth/sesi, /api/kebijakan, /api/pengaturan,
// /api/buku, /api/anggota, /api/peminjaman, /api/pengembalian, lalu
// /api/eksemplar dan /api/eksemplar/rekonsiliasi secara terpisah. Tiap endpoint
// membuka koneksinya sendiri ke Supabase, dan permintaan paralelnya melewati
// batas enam koneksi HTTP/1.1 browser sehingga sebagian menunggu. Endpoint ini:
//   * memvalidasi sesi & membaca profil SEKALI (konteksRoute), sambil
//   * menjalankan semua query data secara paralel memakai klien yang sama,
//   * membaca kebijakan & pengaturan dari cache memori proses,
//   * menghitung ringkasan rekonsiliasi dari view yang sudah dibaca untuk
//     eksemplar (tanpa query kedua).
//
// Bagian data yang ditolak RLS tidak menggagalkan seluruh jawaban: bagian itu
// dikembalikan sebagai { galat, kode } dan klien menandainya "di luar izin"
// seperti perilaku endpoint terpisah sebelumnya.

import { GalatApi, jalankan, json, konteksRoute } from "@/lib/supabase/konteks";
import { createSupabaseServer } from "@/lib/supabase/server";
import { bacaSistem } from "@/lib/supabase/sistem";
import { ringkasInventaris } from "@/lib/supabase/inventaris";
import {
  muatAnggota,
  muatBuku,
  muatEksemplar,
  muatPeminjaman,
  muatPengembalian,
} from "@/lib/supabase/muat";
import { tautkanKartuSaya } from "@/lib/supabase/tautan";
import { SISTEM_DEFAULT } from "@/lib/sistem-nilai";

type Bagian<T> = { nilai: T } | { galat: string; kode: number };

async function coba<T>(fn: () => Promise<T>): Promise<Bagian<T>> {
  try {
    return { nilai: await fn() };
  } catch (e) {
    if (e instanceof GalatApi) return { galat: e.message, kode: e.status };
    console.error("[bootstrap]", e);
    return { galat: "Terjadi kesalahan di server. Coba lagi nanti.", kode: 500 };
  }
}

export async function GET() {
  return jalankan(async () => {
    // Satu klien bersesuaian cookie dipakai bersama. Query data dimulai
    // BERSAMAAN dengan validasi sesi: RLS sudah membatasi baris memakai token
    // cookie, jadi baris yang salah tidak mungkin ikut terkirim walau sesi
    // belum selesai divalidasi. Karena itu waktu bootstrap ≈ roundtrip
    // terlama, bukan jumlah berurutan sesi → profil → query.
    const supabase = await createSupabaseServer();

    const [k, buku, anggota, peminjaman, pengembalian, pengaturan, eksemplar] =
      await Promise.all([
        konteksRoute({}, supabase),
        coba(() => muatBuku(supabase)),
        // Bentuk tiap bagian disamakan dengan endpoint asalnya agar klien
        // memakai pembaca yang sama: { anggota: [...] }, { peminjaman: [...] }.
        coba(async () => ({ anggota: await muatAnggota(supabase) })),
        coba(async () => ({ peminjaman: await muatPeminjaman(supabase) })),
        coba(async () => ({ pengembalian: await muatPengembalian(supabase) })),
        bacaSistem(supabase).catch(() => SISTEM_DEFAULT),
        coba(() => muatEksemplar(supabase)),
      ]);

    // Tautan kartu anggota (bila belum terpasang) memutasi `pengguna`, jadi
    // dijalankan setelah konteks selesai.
    if (k.pengguna) await tautkanKartuSaya(k).catch(() => null);

    // Ringkasan rekonsiliasi = view inventaris yang sudah dibaca muatEksemplar,
    // dihitung ulang di sini agar tidak ada query kedua. Gerbangnya sama dengan
    // GET /api/eksemplar/rekonsiliasi: izin `katalog.kelola`.
    let rekonsiliasi: Bagian<unknown>;
    if (!k.izin("katalog.kelola")) {
      rekonsiliasi = {
        galat: "Anda tidak memiliki izin untuk melakukan aksi ini.",
        kode: 403,
      };
    } else if ("galat" in eksemplar) {
      rekonsiliasi = { galat: eksemplar.galat, kode: eksemplar.kode };
    } else {
      const ringkasan = eksemplar.nilai.ringkasan.map(ringkasInventaris);
      const jumlah = (pilih: (r: (typeof ringkasan)[number]) => number) =>
        ringkasan.reduce((acc, r) => acc + pilih(r), 0);

      rekonsiliasi = {
        nilai: {
          ringkasan,
          total_judul: ringkasan.length,
          total_eksemplar: jumlah((r) => Number(r.total_eksemplar) || 0),
          total_tersedia: jumlah((r) => Number(r.tersedia) || 0),
          total_dipinjam: jumlah((r) => Number(r.dipinjam) || 0),
          total_rusak: jumlah((r) => Number(r.rusak) || 0),
          total_hilang: jumlah((r) => Number(r.hilang) || 0),
          perlu_diperbaiki: ringkasan.filter((r) => r.selisih !== 0).length,
        },
      };
    }

    return json({
      pengguna: k.pengguna,
      kebijakan: k.kebijakan,
      pengaturan,
      buku,
      anggota,
      peminjaman,
      pengembalian,
      eksemplar,
      rekonsiliasi,
    });
  });
}
