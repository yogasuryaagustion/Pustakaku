// Pemuat daftar data perpustakaan dari Supabase.
//
// Dipakai bersama oleh endpoint per-entitas (GET /api/buku, /api/anggota, ...)
// dan endpoint gabungan /api/bootstrap, supaya bentuk data & aturan
// kompatibilitas migrasinya hanya ditulis satu kali.

import type { SupabaseClient } from "@supabase/supabase-js";
import { dariSupabase, kolomBelumAda } from "./konteks";
import {
  keAjuanKembali,
  keAnggota,
  keBuku,
  keEksemplar,
  keInventarisPerBuku,
  kePeminjaman,
  type BarisAjuanKembali,
  type BarisAnggota,
  type BarisBuku,
  type BarisEksemplar,
  type BarisInventarisPerBuku,
  type BarisPeminjaman,
} from "./peta";
import type { AjuanKembali, Anggota, Buku, Peminjaman } from "../types";

export interface DataBuku {
  buku: Buku[];
  dipinjam: Record<string, number>;
  tersedia: Record<string, number>;
}

/** Katalog buku + agregat ketersediaan (RLS menentukan baris yang terlihat). */
export async function muatBuku(supabase: SupabaseClient): Promise<DataBuku> {
  // Katalog hanya memuat buku yang belum diarsipkan. Buku beriwayat
  // peminjaman tidak bisa dibuang permanen (FK buku_id on delete restrict),
  // jadi penghapusannya berupa tanda dihapus_pada — riwayat tetap utuh.
  const ambilBuku = () =>
    supabase
      .from("buku")
      .select("*")
      .is("dihapus_pada", null)
      .order("created_at", { ascending: false })
      .order("ditambahkan_pada", { ascending: true });

  // Daftar buku & agregat ketersediaan diambil PARALEL — roundtrip Supabase
  // yang dulu berurutan kini tumpang tindih.
  const [hasilBuku, hasilRpc, hasilTersedia] = await Promise.all([
    ambilBuku(),
    supabase.rpc("jumlah_dipinjam"),
    supabase.rpc("jumlah_tersedia"),
  ]);

  let dataBuku = hasilBuku.data;
  if (hasilBuku.error && kolomBelumAda(hasilBuku.error)) {
    // Migrasi arsip buku belum dijalankan: tampilkan katalog apa adanya agar
    // halaman tetap terbuka (tanpa penyaringan arsip).
    const ulang = await supabase
      .from("buku")
      .select("*")
      .order("created_at", { ascending: false })
      .order("ditambahkan_pada", { ascending: true });
    if (ulang.error) throw dariSupabase(ulang.error);
    dataBuku = ulang.data;
  } else if (hasilBuku.error) {
    throw dariSupabase(hasilBuku.error);
  }

  // Jumlah peminjaman aktif per buku (agregat, tanpa identitas peminjam)
  // agar ketersediaan stok benar untuk semua peran — bukan hanya admin.
  const { data: hitung, error: errHitung } = hasilRpc;
  const dipinjam: Record<string, number> = {};
  if (!errHitung && Array.isArray(hitung)) {
    for (const baris of hitung as { buku_id: string; jumlah: number }[]) {
      dipinjam[baris.buku_id] = Number(baris.jumlah) || 0;
    }
  } else if (errHitung) {
    console.warn("[buku] agregat ketersediaan gagal:", errHitung.message);
  }

  // Salinan yang benar-benar bisa dipinjam (rusak/hilang tidak dihitung).
  // Bila fungsi belum ada (migrasi terlewat), biarkan kosong agar klien
  // memakai perhitungan lama `stok - dipinjam`.
  const { data: hitungTersedia, error: errTersedia } = hasilTersedia;
  const tersedia: Record<string, number> = {};
  if (!errTersedia && Array.isArray(hitungTersedia)) {
    for (const baris of hitungTersedia as { buku_id: string; jumlah: number }[]) {
      tersedia[baris.buku_id] = Number(baris.jumlah) || 0;
    }
  } else if (errTersedia) {
    console.warn("[buku] agregat salinan tersedia gagal:", errTersedia.message);
  }

  return {
    buku: ((dataBuku ?? []) as BarisBuku[]).map(keBuku),
    dipinjam,
    tersedia,
  };
}

/**
 * Data anggota sesuai RLS: admin melihat semua kartu; anggota biasa hanya
 * kartu miliknya (dibutuhkan panel & halaman profil); tamu tidak melihat apa
 * pun.
 */
export async function muatAnggota(
  supabase: SupabaseClient,
): Promise<Anggota[]> {
  // sekolah(nama) di-embed lewat anggota.sekolah_id supaya baris "Instansi"
  // di UI punya isi tanpa menambah kolom baru di tabel anggota. Kebijakan RLS
  // tabel sekolah membuka SELECT untuk semua, jadi embed ini aman untuk
  // admin maupun anggota biasa.
  const { data, error } = await supabase
    .from("anggota")
    .select("*,sekolah(nama)")
    .order("created_at", { ascending: false })
    .order("bergabung_pada", { ascending: true })
    .order("nomor_anggota", { ascending: true });
  if (error) throw dariSupabase(error);
  return ((data ?? []) as BarisAnggota[]).map(keAnggota);
}

/**
 * Daftar peminjaman sesuai RLS: admin/petugas melihat semua
 * (sirkulasi.lihat), anggota hanya miliknya sendiri (panel.pinjaman), tamu
 * tidak melihat apa pun.
 */
export async function muatPeminjaman(
  supabase: SupabaseClient,
): Promise<Peminjaman[]> {
  // Kolom baru menyusul per migrasi: kas (202611290001) lalu referensi
  // non-tunai (202611290002). Daftar pinjaman harus tetap terbuka pada
  // database yang baru menjalankan sebagian migrasi.
  const KOLOM_DASAR =
    "*,eksemplar_buku(nomor_inventaris),pembayaran_denda(id,nominal,catatan,dibuat_pada,diterima_oleh)";
  const KOLOM_KAS =
    "*,eksemplar_buku(nomor_inventaris),pembayaran_denda(id,nominal,catatan,dibuat_pada,diterima_oleh,metode,nomor_kwitansi,petugas_nama,dibatalkan_pada,alasan_batal)";
  const KOLOM_REFERENSI =
    "*,eksemplar_buku(nomor_inventaris),pembayaran_denda(id,nominal,catatan,dibuat_pada,diterima_oleh,metode,nomor_kwitansi,nomor_referensi,petugas_nama,dibatalkan_pada,alasan_batal)";

  const ambil = (kolom: string) =>
    supabase
      .from("peminjaman")
      .select(kolom)
      .order("created_at", { ascending: false })
      .order("kode_pinjam", { ascending: true });

  let { data, error } = await ambil(KOLOM_REFERENSI);

  if (kolomBelumAda(error)) {
    ({ data, error } = await ambil(KOLOM_KAS));
  }
  if (kolomBelumAda(error)) {
    ({ data, error } = await ambil(KOLOM_DASAR));
  }
  if (error) throw dariSupabase(error);
  return ((data ?? []) as unknown as BarisPeminjaman[]).map(kePeminjaman);
}

const KOLOM_EKSEMPLAR =
  "id,buku_id,nomor_inventaris,status,kondisi_fisik,tanggal_pengadaan,keterangan,dibuat_pada,diedit_pada";

const KOLOM_RINGKASAN_INVENTARIS =
  "buku_id,judul,penulis,penerbit,tahun,isbn,kategori,rak,stok,total_eksemplar,tersedia,dipinjam,rusak,hilang";

export interface DataEksemplar {
  eksemplar: BarisEksemplar[];
  /** Ringkasan per judul dari view v_inventaris_per_buku. */
  ringkasan: BarisInventarisPerBuku[];
}

/** Salinan fisik + ringkasan inventaris per judul. */
export async function muatEksemplar(
  supabase: SupabaseClient,
): Promise<DataEksemplar> {
  const { data, error } = await supabase
    .from("eksemplar_buku")
    .select(KOLOM_EKSEMPLAR)
    .order("nomor_inventaris", { ascending: true });
  if (error) throw dariSupabase(error);

  const { data: ringkasan, error: errRingkasan } = await supabase
    .from("v_inventaris_per_buku")
    .select(KOLOM_RINGKASAN_INVENTARIS)
    .order("judul", { ascending: true });
  if (errRingkasan) {
    console.warn("[eksemplar] ringkasan inventaris gagal:", errRingkasan.message);
  }

  return {
    eksemplar: ((data ?? []) as BarisEksemplar[]).map(keEksemplar),
    ringkasan: ((ringkasan ?? []) as BarisInventarisPerBuku[]).map(
      keInventarisPerBuku,
    ),
  };
}

/** Pengajuan pengembalian (panel anggota & antrean validasi petugas). */
export async function muatPengembalian(
  supabase: SupabaseClient,
): Promise<AjuanKembali[]> {
  const { data, error } = await supabase
    .from("pengembalian_ajuan")
    .select(
      "id,peminjaman_id,anggota_id,status,kondisi_divalidasi,catatan,dibuat_pada,diproses_pada",
    )
    .order("dibuat_pada", { ascending: false });
  if (error) throw dariSupabase(error);
  return ((data ?? []) as BarisAjuanKembali[]).map(keAjuanKembali);
}
