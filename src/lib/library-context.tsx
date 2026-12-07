"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { usePathname } from "next/navigation";
import type {
  AjuanKembali,
  Anggota,
  Buku,
  MetodeBayarDenda,
  PembayaranDenda,
  Peminjaman,
} from "./types";
import { DENDA_PER_HARI, STATUS_BELUM_SELESAI } from "./types";
import { ApiError, apiFetch } from "./api";
import {
  muatBootstrap,
  type BagianBootstrap,
  type DataBootstrap,
} from "./bootstrap";
import { useToast } from "@/components/toast";

export type Hasil = { ok: boolean; pesan: string };

/** Hasil pembayaran denda: UI memakai kwitansi yang baru dibuat. */
export type HasilBayarDenda = Hasil & {
  data?: { peminjaman: Peminjaman; pembayaran: PembayaranDenda };
};

export type KunciData = "buku" | "anggota" | "peminjaman";

/** Detail opsional untuk salinan yang dibuat bersama judul baru. */
export interface DetailSalinan {
  kondisi?: "layak" | "rusak_ringan" | "rusak_beda" | "hilang";
  tanggal?: string;
  keterangan?: string;
  /** Nomor manual hanya berlaku bila salinan yang dibuat tepat satu. */
  nomor?: string;
}

/** Kondisi fisik yang boleh dicatat petugas saat menerima pengembalian. */
export type KondisiKembali = "layak" | "rusak_ringan" | "rusak_beda" | "hilang";

/** Ringkasan efek tiap kondisi pengembalian, dipakai untuk pesan ke petugas. */
export const PESAN_KONDISI_KEMBALI: Record<KondisiKembali, string> = {
  layak: "buku kembali ke rak dan bisa dipinjam lagi",
  rusak_ringan: "salinan ditandai rusak ringan dan tidak ditawarkan lagi",
  rusak_beda: "salinan ditandai rusak berbeda dan tidak ditawarkan lagi",
  hilang:
    "salinan ditandai hilang; denda penggantian ditagihkan dan stok menyusut saat Perbaiki Selisih dijalankan",
};

const SEMUA_KUNCI: KunciData[] = ["buku", "anggota", "peminjaman"];

// Halaman yang tidak perlu memuat semua data perpustakaan secara otomatis.
const RUTE_TANPA_DATA = ["/login"];

interface Snapshot {
  buku: Buku[];
  anggota: Anggota[];
  peminjaman: Peminjaman[];
  pengembalian: AjuanKembali[];
  dipinjam: Record<string, number>;
  tersedia: Record<string, number>;
  siap: boolean;
  galat: string | null;
}

const SNAPSHOT_SERVER: Snapshot = {
  buku: [],
  anggota: [],
  peminjaman: [],
  pengembalian: [],
  dipinjam: {},
  tersedia: {},
  siap: false,
  galat: null,
};

let snapshot: Snapshot = SNAPSHOT_SERVER;

const pendengar = new Set<() => void>();
const dataTersedia = new Set<KunciData>();
// Kunci yang tidak boleh dibaca peran aktif (server menjawab 403). Data ini
// tetap "selesai dimuat" — kosong — supaya layar tidak berputar selamanya;
// contoh: tamu membuka katalog, peminjaman memang tertutup untuk mereka.
const dataDiLuarIzin = new Set<KunciData>();
const dataSedangDimuat = new Map<KunciData, Promise<void>>();

function beritahu() {
  pendengar.forEach((fn) => fn());
}

// Pesan dari fungsi database kadang berulang atau terlalu teknis, mis.
// "Anggota Anggota Demo tidak aktif." karena nama anggota sudah mengandung
// kata "Anggota". Di sini pesan dikenal itu ditulis ulang menjadi kalimat
// yang wajar; pesan lain dibiarkan apa adanya.
function pesanRamah(pesan: string): string {
  const tidakAktif = pesan.match(/^Anggota (.+) tidak aktif\.$/i);
  if (tidakAktif) {
    return `Kartu ${tidakAktif[1]} sedang tidak aktif, jadi peminjaman belum bisa diproses. Hubungi petugas untuk mengaktifkannya kembali.`;
  }

  const kartuTidakAktif = pesan.match(
    /^Kartu anggota (.+) berstatus tidak aktif\./i,
  );
  if (kartuTidakAktif) {
    return `Kartu ${kartuTidakAktif[1]} berstatus tidak aktif. Hubungi petugas untuk mengaktifkannya kembali.`;
  }

  return pesan;
}

function pesanApi(e: unknown): string {
  if (
    e &&
    typeof e === "object" &&
    "message" in e &&
    typeof (e as Error).message === "string"
  ) {
    return pesanRamah((e as Error).message);
  }

  return "Tidak bisa terhubung ke server. Periksa koneksi Anda.";
}

function perbaruiStatusSiap() {
  snapshot = {
    ...snapshot,
    siap: SEMUA_KUNCI.every(
      (key) => dataTersedia.has(key) || dataDiLuarIzin.has(key),
    ),
  };
}

/**
 * Memuat satu entitas dari API.
 * Request yang sedang berjalan digunakan kembali untuk mencegah fetch ganda.
 */
async function muatSatuData(
  kunci: KunciData,
  /** Abaikan cache — dipakai penyegaran latar tanpa memunculkan status memuat. */
  paksa = false,
): Promise<void> {
  if (!paksa && dataTersedia.has(kunci)) return;

  const requestBerjalan = dataSedangDimuat.get(kunci);
  if (requestBerjalan) return requestBerjalan;

  const request = (async () => {
    try {
      if (kunci === "buku") {
        const res = await apiFetch<{
          buku: Buku[];
          dipinjam?: Record<string, number>;
          tersedia?: Record<string, number>;
        }>("/api/buku");

        if (!Array.isArray(res.buku)) {
          throw new Error("Format data buku dari server tidak valid.");
        }

        snapshot = {
          ...snapshot,
          buku: res.buku,
          dipinjam: res.dipinjam ?? snapshot.dipinjam,
          tersedia: res.tersedia ?? snapshot.tersedia,
          galat: null,
        };
      } else if (kunci === "anggota") {
        const res = await apiFetch<{ anggota: Anggota[] }>("/api/anggota");

        if (!Array.isArray(res.anggota)) {
          throw new Error("Format data anggota dari server tidak valid.");
        }

        snapshot = {
          ...snapshot,
          anggota: res.anggota,
          galat: null,
        };
      } else if (kunci === "peminjaman") {
        // Pengajuan pengembalian dimuat bersama pinjaman: satu kali muat untuk
        // panel anggota (mengajukan) dan /sirkulasi (memvalidasi).
        const [res, resAjuan] = await Promise.all([
          apiFetch<{ peminjaman: Peminjaman[] }>("/api/peminjaman"),
          apiFetch<{ pengembalian: AjuanKembali[] }>("/api/pengembalian"),
        ]);

        if (!Array.isArray(res.peminjaman)) {
          throw new Error("Format data peminjaman dari server tidak valid.");
        }

        snapshot = {
          ...snapshot,
          peminjaman: res.peminjaman,
          pengembalian: Array.isArray(resAjuan.pengembalian)
            ? resAjuan.pengembalian
            : snapshot.pengembalian,
          galat: null,
        };
      }

      dataTersedia.add(kunci);
      dataDiLuarIzin.delete(kunci);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        // Ditolak RLS: peran ini memang tidak berhak membaca entitas tersebut.
        // Tandai selesai-tanpa-data (bukan galat) agar halaman publik tetap
        // tampil dan toast izin tidak muncul berulang saat tamu membuka katalog.
        dataDiLuarIzin.add(kunci);
      } else {
        snapshot = {
          ...snapshot,
          galat: pesanApi(e),
        };
      }
    } finally {
      dataSedangDimuat.delete(kunci);
      perbaruiStatusSiap();
      beritahu();
    }
  })();

  dataSedangDimuat.set(kunci, request);
  return request;
}

async function muatData(kunci: KunciData[] = SEMUA_KUNCI): Promise<void> {
  await Promise.all(kunci.map((key) => muatSatuData(key)));
}

/** Tandai satu entitas dari hasil bootstrap: tersedia, di luar izin, atau galat. */
function tandaiBagian(
  kunci: KunciData,
  bagian: BagianBootstrap<unknown> | undefined,
): void {
  if (bagian && bagian.nilai !== undefined) {
    dataTersedia.add(kunci);
    dataDiLuarIzin.delete(kunci);
    return;
  }
  if (bagian?.kode === 403) {
    // Ditolak RLS: peran ini memang tidak berhak membaca entitas tersebut.
    dataDiLuarIzin.add(kunci);
    return;
  }
}

/** Pesan galat satu bagian bootstrap (null bila berhasil atau ditolak izin). */
function pesanBagian(
  bagian: BagianBootstrap<unknown> | undefined,
): string | null {
  if (!bagian || bagian.nilai !== undefined || bagian.kode === 403) return null;
  return pesanRamah(
    bagian.galat ?? "Tidak bisa terhubung ke server. Periksa koneksi Anda.",
  );
}

/**
 * Isi seluruh entitas dari satu request /api/bootstrap. Mengembalikan false
 * bila request gagal total, sehingga pemanggil bisa kembali ke jalur lama
 * (satu request per entitas) tanpa kehilangan pesan galatnya.
 */
async function muatDariBootstrap(): Promise<boolean> {
  let data: DataBootstrap;

  try {
    data = await muatBootstrap();
  } catch (e) {
    console.warn(
      "[data] bootstrap gagal, memakai endpoint per entitas:",
      pesanApi(e),
    );
    return false;
  }

  const daftarBuku = data.buku?.nilai;
  if (daftarBuku && Array.isArray(daftarBuku.buku)) {
    snapshot = {
      ...snapshot,
      buku: daftarBuku.buku,
      dipinjam: daftarBuku.dipinjam ?? snapshot.dipinjam,
      tersedia: daftarBuku.tersedia ?? snapshot.tersedia,
    };
  }
  tandaiBagian("buku", data.buku);

  const daftarAnggota = data.anggota?.nilai?.anggota;
  if (Array.isArray(daftarAnggota)) {
    snapshot = { ...snapshot, anggota: daftarAnggota };
  }
  tandaiBagian("anggota", data.anggota);

  // Pengajuan pengembalian dimuat bersama pinjaman, sama seperti jalur
  // per-entitas: satu bagian untuk dua daftar.
  const daftarPeminjaman = data.peminjaman?.nilai?.peminjaman;
  if (Array.isArray(daftarPeminjaman)) {
    const daftarPengembalian = data.pengembalian?.nilai?.pengembalian;
    snapshot = {
      ...snapshot,
      peminjaman: daftarPeminjaman,
      pengembalian: Array.isArray(daftarPengembalian)
        ? daftarPengembalian
        : snapshot.pengembalian,
    };
  }
  tandaiBagian("peminjaman", data.peminjaman);

  snapshot = {
    ...snapshot,
    galat:
      pesanBagian(data.buku) ??
      pesanBagian(data.anggota) ??
      pesanBagian(data.peminjaman),
  };

  perbaruiStatusSiap();
  beritahu();
  return true;
}

function langganan(kembali: () => void): () => void {
  pendengar.add(kembali);
  // Satu request mengisi semua entitas; bila gagal total, jalur per entitas
  // lama dipakai supaya perilaku & pesan galatnya tidak berubah.
  void (async () => {
    if (!(await muatDariBootstrap())) await muatData();
  })();

  return () => {
    pendengar.delete(kembali);
  };
}

function langgananDiam(kembali: () => void): () => void {
  pendengar.add(kembali);

  return () => {
    pendengar.delete(kembali);
  };
}

function ambilSnapshot(): Snapshot {
  return snapshot;
}

/**
 * Memuat ulang satu atau beberapa entitas.
 * Status siap dipertahankan jika sebelumnya semua data sudah tersedia.
 */
function muatUlang(kunci?: KunciData[]) {
  const target = kunci ?? SEMUA_KUNCI;

  target.forEach((key) => {
    dataTersedia.delete(key);
    dataDiLuarIzin.delete(key);
  });

  perbaruiStatusSiap();
  beritahu();

  void muatData(target);
}

/**
 * Segarkan data di latar belakang tanpa mengosongkan cache lebih dulu.
 * Status `siap` tetap true, jadi daftar tidak berkedip ke layar memuat saat
 * pengguna berpindah halaman.
 */
function segarkanData(kunci: KunciData[]) {
  void Promise.all(kunci.map((key) => muatSatuData(key, true)));
}

async function jalankan<T>(
  fn: () => Promise<T>,
  pesanSukses: string,
  kunci?: KunciData[],
): Promise<Hasil & { data?: T }> {
  try {
    const data = await fn();
    muatUlang(kunci);

    return {
      ok: true,
      pesan: pesanSukses,
      data,
    };
  } catch (e) {
    return {
      ok: false,
      pesan: pesanApi(e),
    };
  }
}

// ---- Perhitungan -----------------------------------------------------------

export function hitungDenda(
  tanggalKembaliTarget: string,
  aktual: string,
  perHari: number = DENDA_PER_HARI,
): number {
  const target = new Date(tanggalKembaliTarget).getTime();
  const real = new Date(aktual).getTime();

  const telatHari = Math.floor((real - target) / (1000 * 60 * 60 * 24));

  if (telatHari <= 0) return 0;

  return telatHari * perHari;
}

export function hariTerlambat(tanggalKembaliTarget: string): number {
  const target = new Date(tanggalKembaliTarget).getTime();

  const telatHari = Math.floor((Date.now() - target) / (1000 * 60 * 60 * 24));

  return telatHari > 0 ? telatHari : 0;
}

// ---- Konteks React ---------------------------------------------------------

interface LibraryState {
  buku: Buku[];
  anggota: Anggota[];
  peminjaman: Peminjaman[];
  pengembalian: AjuanKembali[];
  dipinjam: Record<string, number>;
  tersedia: Record<string, number>;
  siap: boolean;
  galat: string | null;

  muatUlang: (kunci?: KunciData[]) => void;
  // Segarkan data tanpa mengosongkan cache: `siap` tetap true sehingga halaman
  // tidak berkedip ke layar memuat (dan modal yang terbuka tidak ikut tertutup).
  segarkanData: (kunci: KunciData[]) => void;
  muatKatalogPublik: () => Promise<void>;

  // `salinan` opsional: setelah judul tersimpan, sekian eksemplar fisik
  // langsung dibuat dengan nomor inventaris berurutan. Stok katalog mengikuti
  // jumlah salinan (trigger database), jadi stok tidak perlu diisi dua kali.
  tambahBuku: (
    b: Omit<Buku, "id" | "ditambahkanPada">,
    salinan?: number,
    detail?: DetailSalinan,
  ) => Promise<Hasil & { bukuId?: string; salinanGagal?: string }>;

  ubahBuku: (id: string, patch: Partial<Buku>) => Promise<Hasil>;

  // Hapus permanen; server menolak bila buku masih tertaut riwayat/salinan.
  hapusBuku: (id: string) => Promise<Hasil>;

  // Sembunyikan buku dari katalog tanpa menghapus riwayat peminjamannya.
  arsipkanBuku: (id: string) => Promise<Hasil>;

  // Penambahan anggota manual sudah dihapus; anggota baru hanya lahir dari
  // sinkronisasi akademik (OnCard) di /api/integrasi/oncard/sync.
  ubahAnggota: (id: string, patch: Partial<Anggota>) => Promise<Hasil>;

  hapusAnggota: (id: string) => Promise<Hasil>;

  pinjamBuku: (
    bukuId: string,
    anggotaId: string,
    tanggalPinjam?: string,
    /** Lama pinjam khusus transaksi ini; kosong = standar dari Pengaturan. */
    lamaHari?: number,
    /** Salinan fisik hasil pindai barcode; kosong = dipilih sistem. */
    eksemplarId?: string,
  ) => Promise<Hasil>;

  /** Petugas menyetujui pengajuan peminjaman mandiri anggota. */
  konfirmasiPinjam: (peminjamanId: string) => Promise<Hasil>;

  /** Petugas menolak pengajuan; salinan kembali ke rak. */
  tolakPinjam: (peminjamanId: string, alasan?: string) => Promise<Hasil>;

  kembalikanBuku: (
    peminjamanId: string,
    /** Kondisi salinan saat diterima; kosong = kondisi lama dipertahankan. */
    kondisi?: KondisiKembali,
    /** Salinan yang diterima; menautkan pinjaman lama yang belum punya eksemplar. */
    eksemplarId?: string,
  ) => Promise<Hasil>;

  /** Anggota mengajukan pengembalian; menunggu validasi petugas. */
  ajukanKembali: (peminjamanId: string, catatan?: string) => Promise<Hasil>;

  /** Petugas memvalidasi kondisi buku lalu menutup pinjaman. */
  verifikasiKembali: (
    peminjamanId: string,
    kondisi: KondisiKembali,
  ) => Promise<Hasil>;

  /** Petugas menolak pengajuan; pinjaman tetap aktif. */
  tolakKembali: (peminjamanId: string, alasan?: string) => Promise<Hasil>;

  perpanjangPinjam: (
    peminjamanId: string,
    tambahHari?: number,
  ) => Promise<Hasil>;

  /** Petugas menerima pembayaran denda penuh (pelunasan sisa sekaligus). */
  lunasiDenda: (peminjamanId: string) => Promise<Hasil>;

  /** Petugas menerima pembayaran denda sebagian (cicilan). */
  bayarDenda: (
    peminjamanId: string,
    nominal: number,
    catatan?: string,
    metode?: MetodeBayarDenda,
    nomorReferensi?: string,
  ) => Promise<HasilBayarDenda>;

  /** Petugas membatalkan penerimaan yang salah; alasan wajib. */
  batalkanPembayaran: (
    pembayaranId: string,
    alasan: string,
  ) => Promise<Hasil & { data?: { peminjaman: Peminjaman } }>;
}

const LibraryContext = createContext<LibraryState | null>(null);

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  const langgananRute = RUTE_TANPA_DATA.includes(pathname)
    ? langgananDiam
    : langganan;

  const s = useSyncExternalStore(
    langgananRute,
    ambilSnapshot,
    () => SNAPSHOT_SERVER,
  );

  const toast = useToast();
  const terlihat = useRef<string | null>(null);

  // Data pinjaman bisa berubah dari luar panel (petugas, anggota lain). Karena
  // provider hidup di seluruh aplikasi, cache sempat basi; segarkan tiap kali
  // pengguna berpindah halaman di dalam panel.
  const rutePanelSebelumnya = useRef(pathname);
  useEffect(() => {
    if (rutePanelSebelumnya.current === pathname) return;
    rutePanelSebelumnya.current = pathname;

    if (pathname.startsWith("/panel")) segarkanData(["peminjaman"]);
  }, [pathname]);

  useEffect(() => {
    if (s.galat && terlihat.current !== s.galat) {
      terlihat.current = s.galat;
      toast.gagal(s.galat);
    }

    if (!s.galat) {
      terlihat.current = null;
    }
  }, [s.galat, toast]);

  const tambahBuku = useCallback(
    async (
      b: Omit<Buku, "id" | "ditambahkanPada">,
      salinan = 0,
      detail?: DetailSalinan,
    ): Promise<Hasil & { bukuId?: string; salinanGagal?: string }> => {
      const hasil = await jalankan(
        () =>
          apiFetch<{ buku: Buku }>("/api/buku", {
            method: "POST",
            body: b,
          }),
        `Buku "${b.judul}" ditambahkan.`,
        ["buku"],
      );

      if (!hasil.ok) return hasil;

      const buku = hasil.data?.buku;
      const jumlah = Math.max(0, Math.floor(salinan));

      if (!buku || jumlah === 0) {
        return { ok: true, pesan: hasil.pesan, bukuId: buku?.id };
      }

      // Judul sudah tersimpan; kegagalan membuat salinan tidak boleh membuat
      // seluruh penyimpanan tampak gagal — petugas bisa menambahkannya lagi
      // dari tab Inventaris.
      try {
        await apiFetch("/api/eksemplar", {
          method: "POST",
          body: {
            buku_id: buku.id,
            jumlah,
            ...(detail?.kondisi ? { kondisi_fisik: detail.kondisi } : {}),
            ...(detail?.tanggal ? { tanggal_pengadaan: detail.tanggal } : {}),
            ...(detail?.keterangan ? { keterangan: detail.keterangan } : {}),
            ...(detail?.nomor && jumlah === 1
              ? { nomor_inventaris: detail.nomor }
              : {}),
          },
        });
        muatUlang(["buku"]);
        return {
          ok: true,
          pesan: `Buku "${b.judul}" ditambahkan dengan ${jumlah} salinan.`,
          bukuId: buku.id,
        };
      } catch (e) {
        const alasan = pesanApi(e);
        muatUlang(["buku"]);
        return {
          ok: true,
          pesan: `Buku "${b.judul}" tersimpan, tetapi ${jumlah} salinan gagal dibuat (${alasan}). Tambahkan salinannya lewat tombol + Salinan di daftar buku.`,
          bukuId: buku.id,
          salinanGagal: alasan,
        };
      }
    },
    [],
  );

  const ubahBuku = useCallback(
    (id: string, patch: Partial<Buku>) =>
      jalankan(
        () =>
          apiFetch<{ buku: Buku }>(`/api/buku/${id}`, {
            method: "PUT",
            body: patch,
          }),
        "Buku diperbarui.",
        ["buku"],
      ),
    [],
  );

  const hapusBuku = useCallback(
    (id: string) =>
      jalankan(
        () => apiFetch(`/api/buku/${id}`, { method: "DELETE" }),
        "Buku dihapus.",
        ["buku"],
      ),
    [],
  );

  const arsipkanBuku = useCallback(
    (id: string) =>
      jalankan(
        () => apiFetch(`/api/buku/${id}/arsip`, { method: "POST" }),
        "Buku diarsipkan.",
        ["buku"],
      ),
    [],
  );

  const ubahAnggota = useCallback(
    (id: string, patch: Partial<Anggota>) =>
      jalankan(
        () =>
          apiFetch<{ anggota: Anggota }>(`/api/anggota/${id}`, {
            method: "PUT",
            body: patch,
          }),
        "Data anggota diperbarui.",
        ["anggota"],
      ),
    [],
  );

  const hapusAnggota = useCallback(
    (id: string) =>
      jalankan(
        () =>
          apiFetch(`/api/anggota/${id}`, {
            method: "DELETE",
          }),
        "Anggota dihapus.",
        ["anggota"],
      ),
    [],
  );

  // Pengajuan mandiri anggota berstatus "Menunggu Konfirmasi"; hanya
  // pencatatan oleh petugas yang langsung menjadi "Dipinjam". Pesan sukses
  // mengikuti status baris yang dikembalikan database.
  const pinjamBuku = useCallback(
    async (
      bukuId: string,
      anggotaId: string,
      tanggalPinjam?: string,
      lamaHari?: number,
      eksemplarId?: string,
    ): Promise<Hasil> => {
      try {
        const r = await apiFetch<{ peminjaman: Peminjaman }>("/api/peminjaman", {
          method: "POST",
          body: {
            bukuId,
            anggotaId,
            tanggalPinjam,
            lamaHari,
            eksemplarId,
          },
        });

        muatUlang(["buku", "peminjaman"]);

        const menunggu = r.peminjaman.status === "Menunggu Konfirmasi";
        return {
          ok: true,
          pesan: menunggu
            ? "Pengajuan peminjaman dikirim. Buku dipesan sampai petugas mengonfirmasi."
            : "Peminjaman dicatat.",
        };
      } catch (e) {
        return { ok: false, pesan: pesanApi(e) };
      }
    },
    [],
  );

  const konfirmasiPinjam = useCallback(
    (peminjamanId: string) =>
      jalankan(
        () =>
          apiFetch<{ peminjaman: Peminjaman }>(
            `/api/peminjaman/${peminjamanId}/konfirmasi`,
            { method: "POST" },
          ),
        "Pengajuan peminjaman dikonfirmasi.",
        ["peminjaman"],
      ),
    [],
  );

  const tolakPinjam = useCallback(
    (peminjamanId: string, alasan?: string) =>
      jalankan(
        () =>
          apiFetch<{ ok: boolean }>(
            `/api/peminjaman/${peminjamanId}/tolak-pinjam`,
            { method: "POST", body: alasan ? { alasan } : undefined },
          ),
        "Pengajuan peminjaman ditolak.",
        ["buku", "peminjaman"],
      ),
    [],
  );

  const kembalikanBuku = useCallback(
    (peminjamanId: string, kondisi?: KondisiKembali, eksemplarId?: string) => {
      const body: Record<string, string> = {};
      if (kondisi) body.kondisi_fisik = kondisi;
      if (eksemplarId) body.eksemplar_id = eksemplarId;

      return jalankan(
        () =>
          apiFetch<{ peminjaman: Peminjaman }>(
            `/api/peminjaman/${peminjamanId}/kembali`,
            {
              method: "POST",
              body: Object.keys(body).length > 0 ? body : undefined,
            },
          ),
        "Pengembalian dicatat.",
        ["buku", "peminjaman"],
      );
    },
    [],
  );

  const ajukanKembali = useCallback(
    (peminjamanId: string, catatan?: string) =>
      jalankan(
        () =>
          apiFetch<{ pengajuan: unknown }>(
            `/api/peminjaman/${peminjamanId}/ajukan-kembali`,
            {
              method: "POST",
              body: catatan ? { catatan } : undefined,
            },
          ),
        "Pengembalian diajukan. Serahkan buku ke petugas untuk diperiksa.",
        ["peminjaman"],
      ),
    [],
  );

  const verifikasiKembali = useCallback(
    (peminjamanId: string, kondisi: KondisiKembali) =>
      jalankan(
        () =>
          apiFetch<{ peminjaman: Peminjaman }>(
            `/api/peminjaman/${peminjamanId}/verifikasi-kembali`,
            {
              method: "POST",
              body: { kondisi_fisik: kondisi },
            },
          ),
        `Pengembalian divalidasi: ${PESAN_KONDISI_KEMBALI[kondisi]}.`,
        ["buku", "peminjaman"],
      ),
    [],
  );

  const tolakKembali = useCallback(
    (peminjamanId: string, alasan?: string) =>
      jalankan(
        () =>
          apiFetch<{ ok: boolean }>(
            `/api/peminjaman/${peminjamanId}/tolak-kembali`,
            {
              method: "POST",
              body: alasan ? { alasan } : undefined,
            },
          ),
        "Pengajuan pengembalian ditolak. Pinjaman tetap aktif.",
        ["peminjaman"],
      ),
    [],
  );

  const lunasiDenda = useCallback(
    (peminjamanId: string) =>
      jalankan(
        () =>
          apiFetch<{ peminjaman: Peminjaman }>(
            `/api/peminjaman/${peminjamanId}/lunasi-denda`,
            { method: "POST" },
          ),
        "Denda dilunasi.",
        ["peminjaman"],
      ),
    [],
  );

  const bayarDenda = useCallback(
    (
      peminjamanId: string,
      nominal: number,
      catatan?: string,
      metode: MetodeBayarDenda = "tunai",
      nomorReferensi?: string,
    ) =>
      jalankan(
        () =>
          apiFetch<{ peminjaman: Peminjaman; pembayaran: PembayaranDenda }>(
            `/api/peminjaman/${peminjamanId}/bayar-denda`,
            {
              method: "POST",
              body: {
                nominal,
                catatan: catatan ?? null,
                metode,
                nomorReferensi: nomorReferensi ?? null,
              },
            },
          ),
        "Pembayaran denda dicatat.",
        ["peminjaman"],
      ),
    [],
  );

  const batalkanPembayaran = useCallback(
    (pembayaranId: string, alasan: string) =>
      jalankan(
        () =>
          apiFetch<{ peminjaman: Peminjaman }>(
            `/api/pembayaran-denda/${pembayaranId}/batal`,
            { method: "POST", body: { alasan } },
          ),
        "Pembayaran denda dibatalkan.",
        ["peminjaman"],
      ),
    [],
  );

  const perpanjangPinjam = useCallback(
    (peminjamanId: string, tambahHari?: number) =>
      jalankan(
        () =>
          apiFetch<{ peminjaman: Peminjaman }>(
            `/api/peminjaman/${peminjamanId}/perpanjang`,
            {
              method: "POST",
              body: {
                hari: tambahHari ?? null,
              },
            },
          ),
        "Pinjaman diperpanjang.",
        ["peminjaman"],
      ),
    [],
  );

  const muatKatalogPublik = useCallback(() => muatSatuData("buku"), []);

  const value = useMemo<LibraryState>(
    () => ({
      buku: s.buku,
      anggota: s.anggota,
      peminjaman: s.peminjaman,
      pengembalian: s.pengembalian,
      dipinjam: s.dipinjam,
      tersedia: s.tersedia,
      siap: s.siap,
      galat: s.galat,

      muatUlang,
      segarkanData,
      muatKatalogPublik,

      tambahBuku,
      ubahBuku,
      hapusBuku,
      arsipkanBuku,

      ubahAnggota,
      hapusAnggota,

      pinjamBuku,
      konfirmasiPinjam,
      tolakPinjam,
      kembalikanBuku,
      ajukanKembali,
      verifikasiKembali,
      tolakKembali,
      perpanjangPinjam,
      lunasiDenda,
      bayarDenda,
      batalkanPembayaran,
    }),
    [
      s,
      muatKatalogPublik,
      tambahBuku,
      ubahBuku,
      hapusBuku,
      arsipkanBuku,
      ubahAnggota,
      hapusAnggota,
      pinjamBuku,
      konfirmasiPinjam,
      tolakPinjam,
      kembalikanBuku,
      ajukanKembali,
      verifikasiKembali,
      tolakKembali,
      perpanjangPinjam,
      lunasiDenda,
      bayarDenda,
      batalkanPembayaran,
    ],
  );

  return (
    <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
  );
}

export function useLibrary(): LibraryState {
  const ctx = useContext(LibraryContext);

  if (!ctx) {
    throw new Error("useLibrary harus dipakai di dalam LibraryProvider");
  }

  return ctx;
}

// ---- Helper ----------------------------------------------------------------

export function useHelper() {
  const { buku, anggota, peminjaman, pengembalian, dipinjam, tersedia } =
    useLibrary();

  const cariBuku = useCallback(
    (id: string) => buku.find((b) => b.id === id),
    [buku],
  );

  const cariAnggota = useCallback(
    (id: string) => anggota.find((a) => a.id === id),
    [anggota],
  );

  const jumlahDipinjam = useCallback(
    (bukuId: string) =>
      dipinjam[bukuId] ??
      peminjaman.filter(
        (p) =>
          p.bukuId === bukuId && STATUS_BELUM_SELESAI.includes(p.status),
      ).length,
    [dipinjam, peminjaman],
  );

  // Ketersediaan mengikuti aturan server (pinjam_buku): hitung salinan yang
  // berstatus tersedia dan bukan hilang. Salinan rusak/hilang tidak boleh
  // ditawarkan. Untuk judul lama tanpa data salinan, pakai `stok - dipinjam`.
  const stokTersedia = useCallback(
    (bukuId: string) => {
      const item = buku.find((b) => b.id === bukuId);

      if (!item) return 0;

      const dariSalinan = tersedia[bukuId];

      if (typeof dariSalinan === "number") {
        return Math.max(0, dariSalinan);
      }

      return Math.max(0, item.stok - jumlahDipinjam(bukuId));
    },
    [buku, tersedia, jumlahDipinjam],
  );

  const pinjamanAnggota = useCallback(
    (anggotaId: string) => peminjaman.filter((p) => p.anggotaId === anggotaId),
    [peminjaman],
  );

  /** Pengajuan pengembalian yang masih menunggu validasi petugas. */
  const ajuanMenunggu = useCallback(
    (peminjamanId: string) =>
      pengembalian.find(
        (a) => a.peminjamanId === peminjamanId && a.status === "menunggu",
      ) ?? null,
    [pengembalian],
  );

  return {
    cariBuku,
    cariAnggota,
    jumlahDipinjam,
    stokTersedia,
    pinjamanAnggota,
    ajuanMenunggu,
  };
}
