// Tipe data inti sistem perpustakaan

export type Kategori = "Fiksi" | "Non-Fiksi" | "Sains" | "Sejarah" | "Teknologi" | "Anak" | "Agama" | "Lainnya";

export interface Buku {
  id: string;
  judul: string;
  penulis: string;
  penerbit: string;
  tahun: number;
  isbn: string;
  kategori: Kategori;
  rak: string;
  stok: number;
  deskripsi: string;
  /** Harga buku (rupiah) — dasar denda penggantian bila salinan hilang.
   *  0/undefined berarti pengelola belum mengisi harga. */
  harga?: number;
  /** URL gambar sampul (opsional). Bila kosong/gagal dimuat, UI memakai
   *  sampul otomatis yang mencetak judul buku (lihat SampulBuku di ui.tsx). */
  gambar?: string | null;
  ditambahkanPada: string; // ISO date
}

/** Status siswa menurut sistem akademik (kolom anggota.status_siswa). */
export type StatusSiswa = "aktif" | "nonaktif" | "lulus" | "keluar" | "pindah";

/** Asal identitas anggota: diketik petugas atau hasil sinkronisasi akademik. */
export type SumberDataAnggota = "manual" | "oncard";

export interface Anggota {
  id: string;
  nomorAnggota: string;
  nama: string;
  email: string;
  telepon: string;
  alamat: string;
  jenis: "Pelajar" | "Mahasiswa" | "Umum" | "Staf";
  bergabungPada: string; // ISO date
  aktif: boolean;
  /** Nomor Induk Siswa; kosong/undefined untuk anggota non-pelajar/manual. */
  nis?: string;
  /** Kelas/rombel siswa, mis. "XI IPA 2". */
  kelas?: string;
  /** Nama sekolah/instansi asal anggota, dibaca dari relasi
   *  `anggota.sekolah_id → sekolah.nama` (bukan kolom sendiri di tabel
   *  anggota). Kosong bila anggota belum tertaut ke sekolah. */
  instansi?: string;
  /** Status siswa menurut akademik; `aktif` bukan penentu izin meminjam. */
  statusSiswa?: StatusSiswa;
  /** Asal identitas; bawaan "manual" bila belum pernah disinkronkan. */
  sumberData?: SumberDataAnggota;
  /** Kapan identitas akademik terakhir disegarkan (null = belum pernah). */
  disinkronPada?: string | null;
  /** Foto profil anggota (data URL hasil unggahan, sudah dikecilkan).
   *  Opsional — bila kosong, UI memakai inisial nama. */
  foto?: string | null;
  /** UID kartu RFID dari reader USB (mis. 0008289331).
   *  Opsional — anggota tanpa kartu RFID tetap memakai barcode/nomor anggota. */
  uidKartu?: string | null;
}

/**
 * Tahap pinjaman:
 *   Menunggu Konfirmasi              → pengajuan mandiri anggota
 *   Dipinjam                        → pinjaman berjalan
 *   Menunggu Verifikasi Pengembalian → anggota sudah mengajukan kembali
 *   Dikembalikan / Terlambat        → selesai (tepat waktu / melewati tempo)
 */
export type StatusPinjam =
  | "Menunggu Konfirmasi"
  | "Dipinjam"
  | "Menunggu Verifikasi Pengembalian"
  | "Dikembalikan"
  | "Terlambat";

/**
 * Tahap yang belum selesai: salinan masih dipesan, di luar, atau sudah
 * diajukan kembali tetapi belum diverifikasi. Dipakai untuk batas pinjaman,
 * ketersediaan judul, dan daftar pinjaman aktif agar tidak ada tahap yang
 * terlewat hanya karena dulu statusnya cuma "Dipinjam".
 */
export const STATUS_BELUM_SELESAI: readonly StatusPinjam[] = [
  "Menunggu Konfirmasi",
  "Dipinjam",
  "Menunggu Verifikasi Pengembalian",
];

/** Tahap selesai; "Terlambat" berarti dikembalikan melewati jatuh tempo. */
export const STATUS_SELESAI: readonly StatusPinjam[] = [
  "Dikembalikan",
  "Terlambat",
];

/** Metode penerimaan kas denda. */
export type MetodeBayarDenda = "tunai" | "transfer" | "qris";

/** Satu penerimaan pembayaran denda (bisa sebagian/cicilan). */
export interface PembayaranDenda {
  id: string;
  nominal: number; // rupiah
  catatan: string;
  dibuatPada: string; // ISO datetime
  /** Kolom migrasi 202611290001; opsional agar data lama tetap terbaca. */
  metode?: MetodeBayarDenda;
  nomorKwitansi?: string | null;
  /** Nomor referensi transfer/QRIS; null untuk tunai tanpa referensi. */
  nomorReferensi?: string | null;
  petugasNama?: string | null;
  /** Akun penerima kas; dipakai untuk mencegah pembatalan kwitansi sendiri. */
  diterimaOleh?: string | null;
  dibatalkanPada?: string | null;
  alasanBatal?: string | null;
}

export interface Peminjaman {
  id: string;
  kodePinjam: string;
  bukuId: string;
  anggotaId: string;
  tanggalPinjam: string; // ISO date
  tanggalKembali: string; // ISO date (target)
  tanggalKembaliAktual: string | null; // ISO date
  status: StatusPinjam;
  denda: number; // rupiah per pinjaman
  /** Bagian denda yang sudah dilunasi; 0 berarti belum dibayar. */
  dendaDibayar: number;
  /** Waktu pelunasan denda (ISO datetime), null selama masih ada sisa. */
  dendaDibayarPada: string | null;
  /** Riwayat penerimaan denda, terbaru lebih dulu. */
  pembayaranDenda?: PembayaranDenda[];
  catatan: string;
  /** Eksemplar fisik yang dipinjam (null bila judul belum didata fisiknya). */
  eksemplarId?: string | null;
  nomorInventaris?: string | null;
}

/** Pengajuan pengembalian dari anggota yang menunggu pemeriksaan petugas. */
export type StatusAjuanKembali = "menunggu" | "disetujui" | "ditolak";

export interface AjuanKembali {
  id: string;
  peminjamanId: string;
  anggotaId: string;
  status: StatusAjuanKembali;
  /** Kondisi yang ditetapkan petugas saat memvalidasi. */
  kondisiDivalidasi:
    | "layak"
    | "rusak_ringan"
    | "rusak_beda"
    | "hilang"
    | null;
  catatan: string;
  dibuatPada: string; // ISO timestamp
  diprosesPada: string | null; // ISO timestamp
}

export const KATEGORI_LIST: Kategori[] = [
  "Fiksi",
  "Non-Fiksi",
  "Sains",
  "Sejarah",
  "Teknologi",
  "Anak",
  "Agama",
  "Lainnya",
];

export const DENDA_PER_HARI = 2000; // rupiah per hari keterlambatan
export const LAMA_PINJAM_HARI = 14;
