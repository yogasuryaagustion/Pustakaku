
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useLibrary,
  useHelper,
  hariTerlambat,
  PESAN_KONDISI_KEMBALI,
  type KondisiKembali,
} from "@/lib/library-context";
import { useBoleh } from "@/lib/auth";
import type { Peminjaman } from "@/lib/types";
import type { BarisEksemplar } from "@/lib/supabase/peta";
import { useSistem } from "@/lib/sistem";
import {
  pesanNominalDenda,
  sisaDenda,
} from "@/lib/denda";
import { Pagination } from "@/components/pagination";
import {
  Modal,
  EmptyState,
  rupiah,
  tanggalPanjang,
  type BadgeTone,
} from "@/components/ui";
import { AngkaHitung, NaikBertahap } from "@/components/gerak";
import { useToast } from "@/components/toast";
import { PeminjamanBarcode } from "@/components/peminjaman-barcode";
import { apiFetch } from "@/lib/api";

type Tab = "Semua" | "Aktif" | "Selesai";

// Ikon statistik (path stroke viewBox 24).
const IKON_STAT = {
  dokumen:
    "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z M4 5.5V21 M8 7h8 M8 11h8",
  ulang: "M4 8h13l-3-3M20 16H7l3 3",
  cek: "m5 12 4 4L19 6",
};

const NADA_STAT: Record<string, string> = {
  teal: "bg-[var(--nada-teal-bg)] text-[var(--brand-ink)]",
  amber: "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]",
  sky: "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]",
};

// Pil status bergaya referensi: latar lembut + titik warna.
const PIL_TONE: Record<string, string> = {
  teal: "bg-[var(--nada-teal-bg)] text-[var(--nada-teal-ink)]",
  green: "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]",
  amber: "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]",
  rose: "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]",
  sky: "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]",
  slate: "bg-[var(--nada-slate-bg)] text-[var(--nada-slate-ink)]",
};

function StatusPil({ label, tone }: { label: string; tone: BadgeTone }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${PIL_TONE[tone]}`}
    >
      <i className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

function statusBadge(
  p: Peminjaman
): { label: string; tone: BadgeTone } {
  const telat = hariTerlambat(p.tanggalKembali);

  // Denda lunas → pinjaman dianggap selesai walau status lama "Terlambat".
  if (
    p.status === "Dikembalikan" ||
    (p.status === "Terlambat" && sisaDenda(p.denda, p.dendaDibayar) === 0)
  ) {
    return { label: "Selesai", tone: "slate" };
  }

  if (p.status === "Terlambat" || telat > 0) {
    return {
      label: telat > 0 ? `Terlambat ${telat} hari` : "Terlambat",
      tone: "rose",
    };
  }

  return { label: "Sedang Dipinjam", tone: "green" };
}

/**
 * Pilihan kondisi saat pengembalian. Status salinan mengikuti aturan:
 * layak → tersedia, rusak_ringan/rusak_beda → rusak, hilang → hilang.
 */
const PILIHAN_KONDISI: Array<{
  nilai: KondisiKembali;
  judul: string;
  ket: string;
}> = [
  {
    nilai: "layak",
    judul: "Layak",
    ket: "Status tersedia — kembali ke rak dan bisa dipinjam lagi.",
  },
  {
    nilai: "rusak_ringan",
    judul: "Rusak ringan",
    ket: "Status rusak — tidak ditawarkan untuk dipinjam.",
  },
  {
    nilai: "rusak_beda",
    judul: "Rusak berbeda",
    ket: "Status rusak — buku yang kembali tidak sesuai catatan (edisi/judul lain).",
  },
  {
    nilai: "hilang",
    judul: "Hilang",
    ket: "Status hilang — buku tidak kembali; anggota dikenai denda penggantian dan stok menyusut saat Perbaiki Selisih dijalankan.",
  },
];

export default function SirkulasiPage() {
  const {
    peminjaman,
    siap,
    kembalikanBuku,
    perpanjangPinjam,
    lunasiDenda,
    bayarDenda,
  } = useLibrary();

  const { cariBuku, cariAnggota, ajuanMenunggu } = useHelper();
  const sistem = useSistem();
  const toast = useToast();
  const bolehKelola = useBoleh("sirkulasi.kelola");

  const [tab, setTab] = useState<Tab>("Semua");
  const [q, setQ] = useState("");
  // Halaman daftar peminjaman; reset ke 1 saat tab/pencarian berubah.
  const [halaman, setHalaman] = useState(1);
  const [openPinjam, setOpenPinjam] = useState(false);
  const [konfirmasiKembali, setKonfirmasiKembali] =
    useState<Peminjaman | null>(null);
  // Sengaja tanpa default: petugas wajib memilih kondisi setelah memeriksa
  // buku, agar pengembalian tidak tercatat "layak" hanya karena tombol ditekan.
  const [kondisiKembali, setKondisiKembali] =
    useState<KondisiKembali | "">("");
  // Pinjaman lama bisa belum tertaut ke salinan; petugas memilih salinan yang
  // benar-benar diterima agar kondisi fisiknya tercatat di inventaris.
  const [salinanKembali, setSalinanKembali] = useState("");
  const [salinanBuku, setSalinanBuku] = useState<BarisEksemplar[]>([]);

  // Pengembalian cepat: pindai nomor inventaris, bukan cari baris manual.
  const [kodeKembali, setKodeKembali] = useState("");
  const [mencariKembali, setMencariKembali] = useState(false);
  const [pesanKembali, setPesanKembali] = useState<{
    nada: "ok" | "galat";
    teks: string;
  } | null>(null);
  // Fokus dikembalikan ke kolom ini setiap modal pengembalian ditutup, supaya
  // pindai buku berikutnya langsung masuk tanpa klik (scanner = keyboard).
  const scanRef = useRef<HTMLInputElement>(null);

  // Denda & cicilan: modal dibuka per pinjaman. Yang disimpan hanya id, agar
  // riwayat selalu memakai data terbaru dari konteks setelah pembayaran.
  const [dendaId, setDendaId] = useState<string | null>(null);
  const [nominalBayar, setNominalBayar] = useState("");
  const [catatanBayar, setCatatanBayar] = useState("");
  const [sedangBayar, setSedangBayar] = useState(false);

  useEffect(() => {
    if (!konfirmasiKembali || konfirmasiKembali.nomorInventaris) return;

    const bukuId = konfirmasiKembali.bukuId;
    let batal = false;

    fetch("/api/eksemplar")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { eksemplar?: BarisEksemplar[] } | null) => {
        if (batal || !data) return;
        const daftar = (data.eksemplar ?? []).filter(
          (e) => e.buku_id === bukuId && e.status !== "hilang",
        );
        setSalinanBuku(daftar);

        const sedangDipinjam = daftar.find((e) => e.status === "dipinjam");
        if (sedangDipinjam) setSalinanKembali(sedangDipinjam.id);
        else if (daftar.length === 1) setSalinanKembali(daftar[0].id);
      })
      .catch(() => {});

    return () => {
      batal = true;
    };
  }, [konfirmasiKembali]);


  const PER_HALAMAN = 10;

  const dendaAktif = useMemo(
    () => peminjaman.find((p) => p.id === dendaId) ?? null,
    [peminjaman, dendaId],
  );
  const sisaDendaAktif = dendaAktif
    ? sisaDenda(dendaAktif.denda, dendaAktif.dendaDibayar)
    : 0;

  const daftar = useMemo(() => {
    let list = peminjaman.slice();

    if (tab === "Aktif") {
      list = list.filter((p) => p.status === "Dipinjam");
    }

    if (tab === "Selesai") {
      list = list.filter(
        (p) =>
          p.status === "Dikembalikan" ||
          p.status === "Terlambat"
      );
    }

    const kata = q.trim().toLowerCase();

    if (kata) {
      list = list.filter((p) => {
        const b = cariBuku(p.bukuId);
        const a = cariAnggota(p.anggotaId);

        return (
          p.kodePinjam.toLowerCase().includes(kata) ||
          (b?.judul.toLowerCase().includes(kata) ?? false) ||
          (a?.nama.toLowerCase().includes(kata) ?? false)
        );
      });
    }

    return list.sort((a, b) => {
      // "Terlambat" berarti sudah dikembalikan (tanggal kembali aktual terisi),
      // jadi hanya "Dipinjam" yang dianggap masih aktif — sama dengan tab Aktif.
      const aktifA = a.status === "Dipinjam";
      const aktifB = b.status === "Dipinjam";

      if (aktifA !== aktifB) return aktifA ? -1 : 1;

      if (a.tanggalKembali === b.tanggalKembali) return 0;
      return a.tanggalKembali < b.tanggalKembali ? -1 : 1;
    });
  }, [peminjaman, tab, q, cariBuku, cariAnggota]);

  const totalHalaman = Math.max(1, Math.ceil(daftar.length / PER_HALAMAN));
  const halamanAman = Math.min(halaman, totalHalaman);
  const mulai = (halamanAman - 1) * PER_HALAMAN;
  const daftarHalaman = daftar.slice(mulai, mulai + PER_HALAMAN);

  /** Buka modal denda untuk satu pinjaman; nominal awal = sisa denda. */
  function bukaDenda(p: Peminjaman) {
    setDendaId(p.id);
    setNominalBayar(String(sisaDenda(p.denda, p.dendaDibayar)));
    setCatatanBayar("");
  }

  /** Tutup modal pengembalian dan siapkan kolom scan untuk buku berikutnya. */
  function tutupKembali() {
    setKonfirmasiKembali(null);
    window.requestAnimationFrame(() => scanRef.current?.focus());
  }

  /**
   * Pindai label salinan yang dikembalikan: cari salinan lewat API eksemplar
   * yang sudah ada, temukan pinjaman aktifnya, lalu buka modal kondisi.
   */
  async function pindaiKembali(kodeRaw?: string) {
    if (!bolehKelola) return;
    const kode = (kodeRaw ?? kodeKembali).trim().toUpperCase();
    if (!kode || mencariKembali) return;

    setMencariKembali(true);
    setPesanKembali(null);
    try {
      const hasil = await apiFetch<{
        eksemplar: { id: string; nomorInventaris: string; status: string };
      }>(`/api/eksemplar/cari?kode=${encodeURIComponent(kode)}`);

      // Pinjaman lama bisa belum tertaut ke salinan fisik; nomor inventaris
      // dipakai sebagai cadangan agar buku itu tetap bisa diproses.
      const pinjaman = peminjaman.find(
        (p) =>
          p.status === "Dipinjam" &&
          (p.eksemplarId === hasil.eksemplar.id ||
            (!p.eksemplarId &&
              p.nomorInventaris === hasil.eksemplar.nomorInventaris)),
      );

      if (!pinjaman) {
        setPesanKembali({
          nada: "galat",
          teks: `Salinan ${hasil.eksemplar.nomorInventaris} tidak sedang dipinjam. Periksa daftar di bawah atau cari manual.`,
        });
        setKodeKembali("");
        return;
      }

      setKondisiKembali("");
      setSalinanBuku([]);
      setSalinanKembali(hasil.eksemplar.id);
      setKonfirmasiKembali(pinjaman);
      setPesanKembali({
        nada: "ok",
        teks: `Peminjaman ${pinjaman.kodePinjam} · ${hasil.eksemplar.nomorInventaris} — periksa kondisi buku.`,
      });
      setKodeKembali("");
    } catch (e) {
      setPesanKembali({
        nada: "galat",
        teks: e instanceof Error ? e.message : "Barcode gagal dibaca.",
      });
      // Kosongkan kolom agar kode yang gagal tidak tertinggal.
      setKodeKembali("");
    } finally {
      setMencariKembali(false);
    }
  }

  async function kirimPembayaranDenda(nominal: number) {
    if (!dendaAktif) return;
    const galat = pesanNominalDenda(nominal, sisaDendaAktif);
    if (galat) {
      toast.gagal(galat);
      return;
    }

    setSedangBayar(true);
    const hasil = await bayarDenda(
      dendaAktif.id,
      nominal,
      catatanBayar.trim() || undefined,
    );
    setSedangBayar(false);

    if (hasil.ok) {
      toast.sukses(`Pembayaran ${rupiah(nominal)} dicatat.`);
      setDendaId(null);
      setNominalBayar("");
      setCatatanBayar("");
    } else {
      toast.gagal(hasil.pesan);
    }
  }

  if (!siap) {
    return (
      <div className="p-6 text-sm text-[var(--muted)]">
        Memuat data sirkulasi...
      </div>
    );
  }

  const totalDendaBelum = peminjaman
    .filter((p) => p.status === "Dipinjam")
    .reduce(
      (total, p) =>
        total +
        hariTerlambat(p.tanggalKembali) *
          sistem.dendaPerHari,
      0
    );

  const jumlahAktif = peminjaman.filter(
    (p) => p.status === "Dipinjam"
  ).length;

  const jumlahSelesai = peminjaman.filter(
    (p) =>
      p.status === "Dikembalikan" || p.status === "Terlambat"
  ).length;

  return (
    <div className="min-h-full space-y-5 pb-8">
      {/* Kepala halaman — label, judul, dan aksi pil seperti referensi. */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <span className="inline-flex rounded-[6px] bg-[var(--nada-teal-bg)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--brand-ink)]">
            Operasional perpustakaan
          </span>
          <h1 className="pk-h1 mt-3">Peminjaman &amp; Pengembalian</h1>
          <p className="pk-lead">
            Catat peminjaman baru, perpanjang masa pinjam, dan proses
            pengembalian buku. Riwayat peminjaman pembaca tampil di tabel yang
            sama.
          </p>
        </div>

        {bolehKelola && (
          <button
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--brand-solid)] px-5 py-3 text-[13px] font-bold text-white shadow-[0_12px_22px_-14px_rgba(31,154,100,0.75)] transition hover:-translate-y-0.5 hover:bg-[var(--brand-solid-hover)] focus:outline-none focus:ring-4 focus:ring-[var(--brand-soft)]"
            onClick={() => {
              setOpenPinjam(true);
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Pinjam Buku
          </button>
        )}
      </div>

      {/* Ringkasan — kartu angka seperti referensi, dengan count-up. */}
      <NaikBertahap className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          {
            label: "Total Peminjaman",
            nilai: peminjaman.length,
            nada: "teal",
            ikon: IKON_STAT.dokumen,
          },
          {
            label: "Sedang Dipinjam",
            nilai: jumlahAktif,
            nada: "amber",
            ikon: IKON_STAT.ulang,
          },
          {
            label: "Sudah Dikembalikan",
            nilai: jumlahSelesai,
            nada: "sky",
            ikon: IKON_STAT.cek,
          },
        ].map((k) => (
          <div
            key={k.label}
            className="flex min-h-[92px] flex-col justify-between rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-[12.5px] font-semibold text-[var(--muted)]">
                {k.label}
              </p>
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-[10px] ${NADA_STAT[k.nada]}`}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d={k.ikon} />
                </svg>
              </span>
            </div>

            <p className="mt-3 text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
              <AngkaHitung nilai={k.nilai} />
            </p>
          </div>
        ))}
      </NaikBertahap>

      {/* Pengembalian cepat: pindai label salinan lalu modal kondisi langsung
          terbuka. Hanya untuk petugas yang boleh mengelola sirkulasi. */}
      {bolehKelola && (
        <section className="rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <label
                htmlFor="scan-kembali"
                className="text-[12.5px] font-semibold text-[var(--foreground)]"
              >
                Scan buku yang dikembalikan
              </label>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Pindai label nomor inventaris pada buku. Pinjaman aktifnya
                langsung dibuka untuk diproses.
              </p>
            </div>

            <div className="flex gap-2 sm:w-[360px]">
              <input
                id="scan-kembali"
                ref={scanRef}
                className="input w-full font-mono uppercase"
                value={kodeKembali}
                onChange={(e) => setKodeKembali(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void pindaiKembali(e.currentTarget.value);
                  }
                }}
                placeholder="INV-2026-0001"
                autoComplete="off"
                disabled={mencariKembali}
              />
              <button
                type="button"
                className="btn btn-primary shrink-0"
                onClick={() => void pindaiKembali()}
                disabled={mencariKembali}
              >
                {mencariKembali ? "..." : "Scan"}
              </button>
            </div>
          </div>

          {pesanKembali && (
            <p
              role="status"
              className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${
                pesanKembali.nada === "ok"
                  ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                  : "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]"
              }`}
            >
              {pesanKembali.teks}
            </p>
          )}
        </section>
      )}

      {/* Tab, pencarian, dan denda */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="inline-flex w-fit items-center gap-1 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface-soft)] p-1">
            {(["Semua", "Aktif", "Selesai"] as Tab[]).map(
              (t) => {
                const aktif = tab === t;

                return (
                  <button
                    key={t}
                    onClick={() => {
                      setTab(t);
                      setHalaman(1);
                    }}
                    className={`rounded-full px-4 py-[7px] text-[13px] font-semibold transition ${
                      aktif
                        ? "bg-[var(--surface)] text-[var(--foreground)] shadow-[0_2px_8px_rgba(14,42,32,0.12)] ring-1 ring-[var(--kaca-garis)]"
                        : "text-[var(--muted)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    {t}
                    {t === "Aktif" && (
                      <span
                        className={`ml-1.5 text-[11.5px] font-bold ${
                          aktif ? "text-[var(--brand-ink)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {jumlahAktif}
                      </span>
                    )}
                  </button>
                );
              }
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative min-w-0 sm:w-80">
              <svg
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m16 16 4 4" />
              </svg>

              <input
                className="w-full rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] py-2.5 pl-10 pr-4 text-[13px] text-[var(--foreground)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-solid)] focus:ring-4 focus:ring-[var(--brand-soft)]"
                placeholder="Cari peminjaman..."
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setHalaman(1);
                }}
              />
            </div>

            {totalDendaBelum > 0 && (
              <div className="flex items-center gap-2 rounded-full bg-[var(--nada-rose-bg)] px-4 py-2.5 text-[12.5px]">
                <span className="font-medium text-[var(--nada-rose-ink)] opacity-80">
                  Potensi denda
                </span>
                <span className="font-bold text-[var(--nada-rose-ink)]">
                  {rupiah(totalDendaBelum)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Tabel peminjaman */}
        {daftar.length === 0 ? (
          <div className="rounded-[18px] border border-[var(--kaca-garis)] bg-[var(--surface)] p-6 shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <EmptyState
              pesan="Tidak ada data peminjaman"
              sub="Coba ubah filter atau kata pencarian. Anda juga dapat mencatat peminjaman baru."
            />
          </div>
        ) : (
          <div className="overflow-hidden rounded-[18px] border border-[var(--kaca-garis)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
            <div className="flex flex-col gap-1 border-b border-[var(--kaca-garis)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <h2 className="text-[17px] font-extrabold tracking-tight text-[var(--foreground)]">
                  Daftar Peminjaman
                </h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Data transaksi sirkulasi perpustakaan
                </p>
              </div>

              <span className="mt-2 w-fit rounded-full bg-[var(--surface-soft)] px-3 py-1 text-[11.5px] font-semibold text-[var(--muted)] sm:mt-0">
                {daftar.length} transaksi
              </span>
            </div>

            {/* Tabel 1000px hanya muat di layar lebar; di ponsel diganti kartu. */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1000px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--kaca-garis)]">
                    <th className="px-5 py-3.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)] sm:px-6">
                      Kode
                    </th>
                    <th className="px-5 py-3.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                      Judul Buku
                    </th>
                    <th className="px-5 py-3.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                      Anggota
                    </th>
                    <th className="px-5 py-3.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                      Tgl Pinjam
                    </th>
                    <th className="px-5 py-3.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                      Batas Kembali
                    </th>
                    <th className="px-5 py-3.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                      Status
                    </th>
                    <th className="px-5 py-3.5 text-right text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)] sm:px-6">
                      Tindakan
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[var(--kaca-garis)]">
                  {daftarHalaman.map((p) => {
                    const b = cariBuku(p.bukuId);
                    const a = cariAnggota(p.anggotaId);
                    const telat = hariTerlambat(p.tanggalKembali);
                    const sb = statusBadge(p);
                    const masihAktif = p.status === "Dipinjam";

                    return (
                      <tr
                        key={p.id}
                        className="transition-colors hover:bg-[var(--surface-soft)]"
                      >
                        <td className="whitespace-nowrap px-5 py-4 sm:px-6">
                          <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                            {p.kodePinjam}
                          </span>
                        </td>

                        <td className="max-w-[260px] px-5 py-4">
                          <p
                            className="truncate text-sm font-semibold text-[var(--foreground)]"
                            title={b?.judul ?? "-"}
                          >
                            {b?.judul ?? "-"}
                          </p>
                          {p.nomorInventaris && (
                            <p className="mt-1 font-mono text-xs text-[var(--muted)]">
                              Inv. {p.nomorInventaris}
                            </p>
                          )}
                          {b?.rak && (
                            <p className="mt-1 text-xs font-semibold text-[var(--brand-ink)]">
                              Rak {b.rak}
                            </p>
                          )}
                          {p.denda > 0 && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              Denda {rupiah(p.denda)}
                            </p>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <p className="whitespace-nowrap text-sm font-semibold text-[var(--foreground)]">
                            {a?.nama ?? "-"}
                          </p>
                          {a?.nomorAnggota && (
                            <p className="mt-1 text-xs text-[var(--text-muted)]">
                              {a.nomorAnggota}
                            </p>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-5 py-4 text-sm text-[var(--muted)]">
                          {tanggalPanjang(p.tanggalPinjam)}
                        </td>

                        <td className="whitespace-nowrap px-5 py-4">
                          <p
                            className={`text-sm font-semibold ${
                              masihAktif && telat > 0
                                ? "text-[var(--nada-rose-ink)]"
                                : "text-[var(--foreground)]"
                            }`}
                          >
                            {tanggalPanjang(p.tanggalKembali)}
                          </p>

                          {masihAktif && telat > 0 && (
                            <p className="mt-1 text-xs font-medium text-[var(--nada-rose-ink)]">
                              Terlambat {telat} hari
                            </p>
                          )}

                          {p.tanggalKembaliAktual && (
                            <p className="mt-1 text-xs text-[var(--text-muted)]">
                              Kembali:{" "}
                              {tanggalPanjang(
                                p.tanggalKembaliAktual
                              )}
                            </p>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <StatusPil tone={sb.tone} label={sb.label} />
                          {ajuanMenunggu(p.id) && (
                            <p className="mt-1 whitespace-nowrap text-[11px] font-semibold text-[var(--nada-amber-ink)]">
                              Diajukan kembali
                            </p>
                          )}
                        </td>

                        <td className="px-5 py-4 sm:px-6">
                          <div className="flex items-center justify-end gap-2">
                            {masihAktif && bolehKelola && (
                              <>
                                <button
                                  className="whitespace-nowrap rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-4 py-1.5 text-[12px] font-semibold text-[var(--foreground)] transition hover:border-[var(--brand-light)] hover:bg-[var(--surface-soft)] hover:text-[var(--brand-ink)]"
                                  onClick={async () => {
                                    const hasil =
                                      await perpanjangPinjam(p.id);

                                    if (hasil.ok) {
                                      toast.sukses(
                                        `Pinjaman "${b?.judul ?? p.kodePinjam}" diperpanjang ${sistem.lamaPinjam} hari.`
                                      );
                                    } else {
                                      toast.gagal(hasil.pesan);
                                    }
                                  }}
                                >
                                  Perpanjang
                                </button>

                                <button
                                  className="whitespace-nowrap rounded-full bg-[var(--brand-solid)] px-4 py-1.5 text-[12px] font-semibold text-white shadow-[0_10px_18px_-14px_rgba(31,154,100,0.8)] transition hover:bg-[var(--brand-solid-hover)] focus:outline-none focus:ring-4 focus:ring-[var(--brand-soft)]"
                                  onClick={() => {
                                    setKondisiKembali("");
                                    setSalinanKembali("");
                                    setSalinanBuku([]);
                                    setKonfirmasiKembali(p);
                                  }}
                                >
                                  Proses Kembali
                                </button>
                              </>
                            )}

                            {masihAktif && !bolehKelola && (
                              <span className="text-xs text-[var(--text-muted)]">
                                Tidak ada izin
                              </span>
                            )}

                            {!masihAktif &&
                              (p.denda > 0 && sisaDenda(p.denda, p.dendaDibayar) > 0 ? (
                                bolehKelola ? (
                                  <button
                                    className="whitespace-nowrap rounded-full bg-[var(--nada-rose-bg)] px-4 py-1.5 text-[12px] font-semibold text-[var(--nada-rose-ink)] transition hover:brightness-95 focus:outline-none focus:ring-4 focus:ring-[var(--nada-rose-bg)]"
                                    title="Catat pembayaran denda (boleh dicicil)"
                                    onClick={() => bukaDenda(p)}
                                  >
                                    Bayar {rupiah(sisaDenda(p.denda, p.dendaDibayar))}
                                  </button>
                                ) : (
                                  <span className="text-xs font-semibold text-rose-600">
                                    Denda {rupiah(sisaDenda(p.denda, p.dendaDibayar))} belum lunas
                                  </span>
                                )
                              ) : (
                                <span
                                  className={`inline-flex items-center gap-1.5 ${
                                    p.denda > 0
                                      ? "rounded-full bg-[var(--nada-green-bg)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--nada-green-ink)]"
                                      : "text-xs font-medium text-[var(--text-muted)]"
                                  }`}
                                >
                                  <svg
                                    width="14"
                                    height="14"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                  >
                                    <path d="m5 12 4 4L19 6" />
                                  </svg>
                                  {p.denda > 0 ? "Denda lunas" : "Buku sudah kembali"}
                                </span>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Versi ponsel: satu kartu per peminjaman supaya petugas tidak
                perlu menggeser tabel ke samping untuk melihat status & aksi. */}
            <ul className="divide-y divide-[var(--border)] md:hidden">
              {daftarHalaman.map((p) => {
                const b = cariBuku(p.bukuId);
                const a = cariAnggota(p.anggotaId);
                const telat = hariTerlambat(p.tanggalKembali);
                const sb = statusBadge(p);
                const masihAktif = p.status === "Dipinjam";

                return (
                  <li key={p.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p
                          className="truncate text-sm font-semibold text-[var(--foreground)]"
                          title={b?.judul ?? "-"}
                        >
                          {b?.judul ?? "-"}
                        </p>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {a?.nama ?? "-"}
                          {a?.nomorAnggota ? ` · ${a.nomorAnggota}` : ""}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                          {p.kodePinjam}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <StatusPil tone={sb.tone} label={sb.label} />
                        {ajuanMenunggu(p.id) && (
                          <p className="mt-1 text-[11px] font-semibold text-[var(--nada-amber-ink)]">
                            Diajukan kembali
                          </p>
                        )}
                      </div>
                    </div>

                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                      {b?.rak && (
                        <>
                          <dt className="text-[var(--text-muted)]">Rak</dt>
                          <dd className="text-right font-semibold text-[var(--brand-ink)]">
                            {b.rak}
                          </dd>
                        </>
                      )}

                      <dt className="text-[var(--text-muted)]">Dipinjam</dt>
                      <dd className="text-right text-[var(--muted)]">
                        {tanggalPanjang(p.tanggalPinjam)}
                      </dd>

                      <dt className="text-[var(--text-muted)]">Batas kembali</dt>
                      <dd
                        className={`text-right font-semibold ${
                          masihAktif && telat > 0
                            ? "text-[var(--nada-rose-ink)]"
                            : "text-[var(--foreground)]"
                        }`}
                      >
                        {tanggalPanjang(p.tanggalKembali)}
                      </dd>

                      {masihAktif && telat > 0 && (
                        <>
                          <dt className="text-[var(--text-muted)]">Terlambat</dt>
                          <dd className="text-right font-medium text-[var(--nada-rose-ink)]">
                            {telat} hari
                          </dd>
                        </>
                      )}

                      {p.tanggalKembaliAktual && (
                        <>
                          <dt className="text-[var(--text-muted)]">Dikembalikan</dt>
                          <dd className="text-right text-[var(--muted)]">
                            {tanggalPanjang(p.tanggalKembaliAktual)}
                          </dd>
                        </>
                      )}

                      {p.denda > 0 && (
                        <>
                          <dt className="text-[var(--text-muted)]">Denda</dt>
                          <dd className="text-right font-medium text-rose-600">
                            {rupiah(p.denda)}
                            {sisaDenda(p.denda, p.dendaDibayar) === 0
                              ? " · lunas"
                              : ` · sisa ${rupiah(sisaDenda(p.denda, p.dendaDibayar))}`}
                          </dd>
                        </>
                      )}
                    </dl>

                    {!masihAktif &&
                      p.denda > 0 &&
                      sisaDenda(p.denda, p.dendaDibayar) > 0 &&
                      bolehKelola && (
                        <button
                          className="btn mt-3 w-full !py-2 text-xs !bg-[var(--nada-rose-bg)] !text-[var(--nada-rose-ink)]"
                          onClick={() => bukaDenda(p)}
                        >
                          Bayar denda {rupiah(sisaDenda(p.denda, p.dendaDibayar))}
                        </button>
                      )}

                    {masihAktif && bolehKelola && (
                      <div className="mt-3 flex gap-2">
                        <button
                          className="btn btn-ghost flex-1 !py-2 text-xs"
                          onClick={async () => {
                            const hasil = await perpanjangPinjam(p.id);

                            if (hasil.ok) {
                              toast.sukses(
                                `Pinjaman "${b?.judul ?? p.kodePinjam}" diperpanjang ${sistem.lamaPinjam} hari.`
                              );
                            } else {
                              toast.gagal(hasil.pesan);
                            }
                          }}
                        >
                          Perpanjang
                        </button>

                        <button
                          className="btn btn-primary flex-1 !py-2 text-xs"
                          onClick={() => {
                            setKondisiKembali("");
                            setSalinanKembali("");
                            setSalinanBuku([]);
                            setKonfirmasiKembali(p);
                          }}
                        >
                          Proses Kembali
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-col gap-2 border-t border-[var(--kaca-garis)] px-5 py-3.5 text-[11.5px] text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <span>
                Menampilkan{" "}
                <strong className="text-[var(--foreground)]">
                  {daftar.length}
                </strong>{" "}
                transaksi peminjaman total
              </span>
              <span>
                Lama pinjam standar:{" "}
                <strong className="text-[var(--foreground)]">
                  {sistem.lamaPinjam} hari
                </strong>
              </span>
            </div>
          </div>
        )}

        <Pagination
          halaman={halamanAman}
          totalHalaman={totalHalaman}
          mulai={mulai}
          total={daftar.length}
          perHalaman={PER_HALAMAN}
          satuan="transaksi"
          onPilih={setHalaman}
          label="Navigasi halaman peminjaman"
        />
      </section>

      {/* Transaksi peminjaman multi-buku via barcode */}
      {openPinjam && (
        <PeminjamanBarcode
          open={openPinjam}
          onClose={() => setOpenPinjam(false)}
        />
      )}

      {/* Konfirmasi pengembalian */}
      <Modal
        open={!!konfirmasiKembali}
        onClose={tutupKembali}
        title="Konfirmasi Pengembalian"
        width="max-w-md"
      >
        {konfirmasiKembali && (
          <div className="space-y-4 text-sm">
            <p className="leading-6 text-[var(--muted)]">
              Apakah Anda yakin ingin mengembalikan buku{" "}
              <strong className="text-[var(--foreground)]">
                {cariBuku(konfirmasiKembali.bukuId)?.judul}
              </strong>{" "}
              milik{" "}
              <strong className="text-[var(--foreground)]">
                {cariAnggota(konfirmasiKembali.anggotaId)?.nama}
              </strong>
              ?
            </p>

            {(() => {
              const telat = hariTerlambat(
                konfirmasiKembali.tanggalKembali
              );

              return telat > 0 ? (
                <div className="rounded-xl border border-[var(--nada-rose-bg)] bg-[var(--nada-rose-bg)] px-4 py-3 text-[var(--nada-rose-ink)]">
                  <p className="font-semibold">
                    Pengembalian terlambat {telat} hari
                  </p>
                  <p className="mt-1">
                    Denda:{" "}
                    <strong>
                      {rupiah(telat * sistem.dendaPerHari)}
                    </strong>
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--nada-green-bg)] bg-[var(--nada-green-bg)] px-4 py-3 text-[var(--nada-green-ink)]">
                  Pengembalian tepat waktu, tanpa denda.
                </div>
              );
            })()}

            <div className="rounded-xl border border-[var(--border)] bg-[var(--fill)] px-4 py-3">
              <p className="font-semibold text-[var(--foreground)]">
                Kondisi salinan yang diterima
              </p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Kondisi selain layak membuat salinan tidak ditawarkan untuk
                dipinjam lagi; hilang juga menyusutkan stok saat Perbaiki
                Selisih dijalankan.
              </p>

              {!konfirmasiKembali.nomorInventaris && salinanBuku.length > 0 && (
                <div className="mt-3">
                  <label className="mb-1 block text-xs font-semibold text-[var(--muted)]">
                    Salinan yang Anda terima
                  </label>
                  <select
                    className="input input-bordered w-full"
                    value={salinanKembali}
                    onChange={(e) => setSalinanKembali(e.target.value)}
                  >
                    <option value="">— Pilih nomor inventaris —</option>
                    {salinanBuku.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nomor_inventaris} · {e.status}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Pinjaman ini belum tertaut ke salinan fisik. Pilih nomor
                    inventaris yang tertulis pada buku agar kondisi yang dipilih
                    tercatat di inventaris.
                  </p>
                </div>
              )}

              {!konfirmasiKembali.nomorInventaris && salinanBuku.length === 0 && (
                <p className="mt-2 text-xs text-[var(--muted)]">
                  Judul ini belum punya data eksemplar fisik, jadi kondisi tidak
                  ikut dicatat.
                </p>
              )}

              {kondisiKembali === "hilang" &&
                (() => {
                  // Denda penggantian mengikuti harga buku; bila harga belum
                  // diisi, dipakai nominal cadangan dari Pengaturan.
                  const hargaBuku =
                    cariBuku(konfirmasiKembali.bukuId)?.harga ?? 0;
                  const penggantian =
                    hargaBuku > 0 ? hargaBuku : sistem.dendaHilang;
                  const telat = hariTerlambat(
                    konfirmasiKembali.tanggalKembali,
                  );

                  return (
                    <div className="mt-3 rounded-lg border border-[var(--nada-amber-bg)] bg-[var(--nada-amber-bg)] px-3 py-2.5 text-[var(--nada-amber-ink)]">
                      <p className="text-sm font-semibold">
                        Buku dinyatakan hilang
                      </p>
                      <p className="mt-1 text-xs leading-5">
                        Denda penggantian{" "}
                        <strong>{rupiah(penggantian)}</strong>{" "}
                        {hargaBuku > 0
                          ? "sesuai harga buku"
                          : "(nominal cadangan — harga buku belum diisi)"}{" "}
                        ditagihkan ke anggota dan tampil di panel pinjamannya
                        {telat > 0 && (
                          <>
                            , di luar denda keterlambatan{" "}
                            <strong>
                              {rupiah(telat * sistem.dendaPerHari)}
                            </strong>
                          </>
                        )}
                        .
                      </p>
                      <p className="mt-1 text-xs font-semibold">
                        Total tagihan:{" "}
                        {rupiah(penggantian + telat * sistem.dendaPerHari)}
                      </p>
                    </div>
                  );
                })()}

              <div className="mt-3 space-y-2">
                {PILIHAN_KONDISI.map((pilihan) => (
                  <label
                    key={pilihan.nilai}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2"
                  >
                    <input
                      type="radio"
                      name="kondisi-kembali"
                      className="mt-1 h-4 w-4 accent-[var(--brand)]"
                      value={pilihan.nilai}
                      checked={kondisiKembali === pilihan.nilai}
                      onChange={() => setKondisiKembali(pilihan.nilai)}
                    />
                    <span>
                      <span className="block text-sm font-semibold text-[var(--foreground)]">
                        {pilihan.judul}
                      </span>
                      <span className="block text-xs text-[var(--muted)]">
                        {pilihan.ket}
                      </span>
                    </span>
                  </label>
                ))}
              </div>

              {!kondisiKembali && (
                <p className="mt-2 text-xs font-semibold text-[var(--nada-amber-ink)]">
                  Pilih kondisi buku untuk mengaktifkan tombol Ya, Kembalikan.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                className="btn btn-ghost"
                onClick={tutupKembali}
              >
                Batal
              </button>

              <button
                className="btn btn-primary"
                disabled={!kondisiKembali}
                onClick={async () => {
                  if (!kondisiKembali) {
                    toast.gagal("Pilih kondisi buku terlebih dahulu.");
                    return;
                  }

                  const kondisi = kondisiKembali;
                  const judul =
                    cariBuku(konfirmasiKembali.bukuId)?.judul ??
                    konfirmasiKembali.kodePinjam;

                  if (
                    !konfirmasiKembali.nomorInventaris &&
                    salinanBuku.length > 0 &&
                    !salinanKembali
                  ) {
                    toast.gagal(
                      "Pilih salinan yang Anda terima agar kondisinya tercatat.",
                    );
                    return;
                  }

                  // Kondisi hanya bisa tercatat bila ada salinan yang terhubung.
                  const punyaSalinan =
                    Boolean(konfirmasiKembali.nomorInventaris) ||
                    Boolean(salinanKembali);

                  const hasil = await kembalikanBuku(
                    konfirmasiKembali.id,
                    kondisi,
                    salinanKembali || undefined,
                  );

                  tutupKembali();

                  if (hasil.ok) {
                    toast.sukses(
                      !punyaSalinan
                        ? `Pengembalian "${judul}" dicatat — judul ini belum punya salinan fisik, kondisi belum tercatat.`
                        : `Pengembalian "${judul}" dicatat — ${PESAN_KONDISI_KEMBALI[kondisi]}.`,
                    );
                  } else {
                    toast.gagal(hasil.pesan);
                  }
                }}
              >
                Ya, Kembalikan
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Denda & riwayat pembayaran (boleh dicicil) */}
      <Modal
        open={!!dendaAktif}
        onClose={() => setDendaId(null)}
        title="Denda Pinjaman"
        width="max-w-lg"
      >
        {dendaAktif && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--fill)] p-3.5">
              <p className="text-xs text-[var(--muted)]">
                {dendaAktif.kodePinjam} ·{" "}
                {cariBuku(dendaAktif.bukuId)?.judul ?? "-"} ·{" "}
                {cariAnggota(dendaAktif.anggotaId)?.nama ?? "-"}
              </p>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                    Denda
                  </dt>
                  <dd className="font-semibold text-[var(--foreground)]">
                    {rupiah(dendaAktif.denda)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                    Dibayar
                  </dt>
                  <dd className="font-semibold text-[var(--nada-green-ink)]">
                    {rupiah(dendaAktif.dendaDibayar)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                    Sisa
                  </dt>
                  <dd className="font-semibold text-rose-600">
                    {rupiah(sisaDendaAktif)}
                  </dd>
                </div>
              </dl>
            </div>

            <div>
              <p className="label">Riwayat pembayaran</p>
              {(dendaAktif.pembayaranDenda ?? []).length === 0 ? (
                <p className="rounded-lg bg-[var(--fill)] px-3 py-2 text-xs text-[var(--muted)]">
                  Belum ada pembayaran untuk pinjaman ini.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                  {(dendaAktif.pembayaranDenda ?? []).map((b) => (
                    <li
                      key={b.id}
                      className="flex items-start justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-[var(--muted)]">
                          {new Date(b.dibuatPada).toLocaleString("id-ID", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                        {b.catatan && (
                          <p className="truncate text-xs text-[var(--muted)]" title={b.catatan}>
                            {b.catatan}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-[var(--nada-green-ink)]">
                        {rupiah(b.nominal)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {sisaDendaAktif > 0 ? (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void kirimPembayaranDenda(Number(nominalBayar));
                }}
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="nominal-denda">
                      Nominal diterima (Rp)
                    </label>
                    <input
                      id="nominal-denda"
                      type="number"
                      className="input"
                      min={1}
                      max={sisaDendaAktif}
                      step={1}
                      required
                      value={nominalBayar}
                      onChange={(e) => setNominalBayar(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="catatan-denda">
                      Catatan (opsional)
                    </label>
                    <input
                      id="catatan-denda"
                      type="text"
                      className="input"
                      maxLength={200}
                      placeholder="mis. cicilan pertama"
                      value={catatanBayar}
                      onChange={(e) => setCatatanBayar(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setDendaId(null)}
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={sedangBayar}
                    onClick={async () => {
                      const hasil = await lunasiDenda(dendaAktif.id);
                      if (hasil.ok) {
                        toast.sukses(
                          `Sisa denda ${rupiah(sisaDendaAktif)} dilunasi.`,
                        );
                        setDendaId(null);
                      } else {
                        toast.gagal(hasil.pesan);
                      }
                    }}
                  >
                    Lunasi sisa
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={sedangBayar}
                  >
                    {sedangBayar ? "Menyimpan..." : "Catat pembayaran"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--nada-green-bg)] bg-[var(--nada-green-bg)] p-3">
                <p className="text-sm font-medium text-[var(--nada-green-ink)]">
                  Denda pinjaman ini sudah lunas.
                </p>
                <button
                  className="btn btn-ghost"
                  onClick={() => setDendaId(null)}
                >
                  Tutup
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
