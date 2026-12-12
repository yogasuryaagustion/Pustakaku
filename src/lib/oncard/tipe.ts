// Bentuk data anggota dari sistem OnCard (kartu elektronik pelajar).
//
// Sengaja HANYA memuat identitas. Saldo dompet, transaksi kantin, dan tagihan
// tidak ikut ditarik: bukan kebutuhan perpustakaan, dan setiap field tambahan
// berarti data pribadi yang harus dijaga tanpa manfaat langsung.

/** Satu pelajar/pengguna kartu seperti yang dikirim API OnCard. */
export interface AnggotaOnCard {
  /** ID internal OnCard — kunci pemetaan lintas sistem. */
  id: string;
  /** Nomor Induk Siswa (NIS) lokal sekolah. */
  nis: string;
  nama: string;
  email?: string | null;
  telepon?: string | null;
  alamat?: string | null;
  /** Kelas/rombel, mis. "XI IPA 2". Disalin ke anggota.kelas saat sinkron. */
  kelas?: string | null;
  /** Peran di OnCard: "Pelajar", "Guru", "Staf", dsb. */
  jenis?: string | null;
  /** URL foto dari OnCard — BUKAN data URL seperti kolom anggota.foto. */
  foto?: string | null;
  /** UID kartu fisik (QR/RFID) bila vendor mengirimkannya. */
  uidKartu?: string | null;
  aktif: boolean;
  /** Waktu perubahan terakhir di OnCard (ISO 8601). */
  diperbaruiPada?: string | null;
}

/** Satu halaman hasil tarikan dari API OnCard. */
export interface HalamanOnCard {
  anggota: AnggotaOnCard[];
  /** true bila masih ada halaman berikutnya. */
  adaLagi: boolean;
  total?: number;
}

/** Nasib satu baris OnCard. Dipakai mode pratinjau maupun hasil sinkron nanti. */
export type StatusSinkron = "baru" | "diperbarui" | "sama" | "bentrok" | "gagal";

/** Identitas yang benar-benar disalin ke tabel anggota oleh RPC. */
export interface HasilIdentitas {
  /** Field yang nilainya diubah, mis. ["nama", "telepon"]. */
  diterapkan: string[];
  /** Field yang diminta tetapi tidak diubah, beserta alasannya. */
  dilewati: { field: string; alasan: string }[];
}

export interface BarisPratinjau {
  oncardId: string;
  nis: string;
  nama: string;
  status: StatusSinkron;
  /** Anggota lokal yang cocok (null bila belum ada). */
  anggotaId?: string | null;
  nomorAnggota?: string | null;
  /** Nama field identitas yang akan berubah, mis. ["nama", "jenis"]. */
  ubah?: string[];
  /**
   * true bila anggota perpustakaan dibuat dari data OnCard (bukan hanya
   * pemetaan ke anggota yang sudah ada). Saat pratinjau artinya "akan
   * dibuat"; setelah penulisan artinya "sudah dibuat".
   */
  dibuat?: boolean;
  /** Hasil nyata penyalinan identitas (null saat pratinjau). */
  identitas?: HasilIdentitas | null;
  /** Penjelasan singkat untuk status bentrok/gagal. */
  alasan?: string;
}

/** Hasil nyata penulisan pemetaan lewat RPC sinkron_anggota_oncard. */
export interface RingkasanTulis {
  baru: number;
  diperbarui: number;
  sama: number;
  gagal: number;
  /** Berapa di antara `baru` yang sekaligus membuat anggota perpustakaan. */
  dibuat: number;
  /** Jumlah field identitas yang disalin / dilewati, dijumlah seluruh baris. */
  identitas: { diterapkan: number; dilewati: number };
}

/** Hasil penyegaran kolom akademik anggota (NIS, kelas, status siswa). */
export interface RingkasanAkademik {
  diperbarui: number;
  dilewati: number;
  gagal: number;
}

export interface RingkasanSinkron {
  /** true = tidak ada perubahan yang ditulis (mode pratinjau atau data contoh). */
  pratinjau: boolean;
  sumber: "oncard" | "mock" | "http";
  diambilPada: string;
  total: number;
  /** true bila daftar baris dipotong agar respons tetap ringan. */
  terpotong: boolean;
  ringkasan: Record<StatusSinkron, number>;
  /** Angka dari RPC pemetaan; null bila tidak ada penulisan. */
  ditulis: RingkasanTulis | null;
  /** Hasil penyegaran NIS/kelas/status siswa; null bila tidak ada penulisan. */
  akademik: RingkasanAkademik | null;
  baris: BarisPratinjau[];
  catatan: string[];
}
