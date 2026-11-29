
"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useLibrary,
  useHelper,
  hariTerlambat,
  PESAN_KONDISI_KEMBALI,
  type KondisiKembali,
} from "@/lib/library-context";
import { useAuth, useBoleh } from "@/lib/auth";
import type {
  MetodeBayarDenda,
  PembayaranDenda,
  Peminjaman,
} from "@/lib/types";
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
import { cetakHTML, eskapHTML } from "@/lib/cetak";

type Tab = "Semua" | "Menunggu" | "Aktif" | "Selesai";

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

// Empat tahap pinjaman. Urutannya sama untuk badge, segmen progres, dan
// tindakan petugas sehingga satu status tidak pernah ditafsirkan berbeda.
const TAHAP_PINJAM = ["Pengajuan", "Dipinjam", "Verifikasi", "Selesai"] as const;

function indeksTahap(status: Peminjaman["status"]): number {
  if (status === "Menunggu Konfirmasi") return 0;
  if (status === "Dipinjam") return 1;
  if (status === "Menunggu Verifikasi Pengembalian") return 2;
  return 3;
}

/** Progres kecil di bawah pil status — terlihat di tabel maupun kartu HP. */
function TahapPinjam({ status }: { status: Peminjaman["status"] }) {
  const aktif = indeksTahap(status);

  return (
    <div
      aria-label={`Tahap ${aktif + 1} dari 4: ${TAHAP_PINJAM[aktif]}`}
      className="mt-1 flex items-center gap-1"
    >
      {TAHAP_PINJAM.map((tahap, i) => (
        <span
          key={tahap}
          title={tahap}
          className={`h-1 w-5 rounded-full ${
            i <= aktif ? "bg-[var(--brand-solid)]" : "bg-[var(--fill-strong)]"
          }`}
        />
      ))}
    </div>
  );
}

// Pil status bergaya referensi: latar lembut + titik warna.
const PIL_TONE: Record<string, string> = {
  teal: "bg-[var(--nada-teal-bg)] text-[var(--nada-teal-ink)]",
  green: "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]",
  amber: "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]",
  rose: "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]",
  sky: "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]",
  slate: "bg-[var(--nada-slate-bg)] text-[var(--nada-slate-ink)]",
};

// Ikon di dalam tombol aksi mengikuti acuan tombol pil: 16px, garis 2.
// Kalender untuk Perpanjang, panah kembali untuk Proses Kembali.
function IkonTombol({
  bentuk,
}: {
  bentuk: "kalender" | "kembali" | "dompet" | "silang" | "dokumen";
}) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {bentuk === "kalender" && (
        <>
          <rect x="3.5" y="5" width="17" height="16" rx="3" />
          <path d="M8 3v4M16 3v4M3.5 10h17" />
          <path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" />
        </>
      )}
      {bentuk === "kembali" && (
        <>
          <path d="M4 10a8 8 0 0 1 13.7-4.3L20 8" />
          <path d="M20 4v4h-4" />
          <path d="M20 14a8 8 0 0 1-13.7 4.3L4 16" />
          <path d="M4 20v-4h4" />
        </>
      )}
      {bentuk === "dompet" && (
        <>
          <path d="M3.5 8.5A2.5 2.5 0 0 1 6 6h12a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 18 20H6a2.5 2.5 0 0 1-2.5-2.5z" />
          <path d="M3.5 10h17" />
          <path d="M16 14h1.6" />
        </>
      )}
      {bentuk === "dokumen" && (
        <>
          <path d="M6 3h8l4 4v14H6z" />
          <path d="M14 3v4h4M9 12h6M9 16h6" />
        </>
      )}
      {bentuk === "silang" && <path d="M6 6l12 12M18 6L6 18" />}
    </svg>
  );
}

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
  // Dua tahap menunggu tidak pernah "terlambat": bukunya belum berjalan
  // atau sudah diserahkan dan tinggal diperiksa.
  if (p.status === "Menunggu Konfirmasi") {
    return { label: "Menunggu Konfirmasi", tone: "amber" };
  }
  if (p.status === "Menunggu Verifikasi Pengembalian") {
    return { label: "Menunggu Verifikasi", tone: "sky" };
  }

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
    konfirmasiPinjam,
    tolakPinjam,
    kembalikanBuku,
    perpanjangPinjam,
    bayarDenda,
    batalkanPembayaran,
    ajukanKembali,
    verifikasiKembali,
    tolakKembali,
  } = useLibrary();

  const { cariBuku, cariAnggota, ajuanMenunggu } = useHelper();
  const sistem = useSistem();
  const toast = useToast();
  const bolehKelola = useBoleh("sirkulasi.kelola");
  const bolehKelolaKas = useBoleh("keuangan.kelola");
  const { sedangMasuk } = useAuth();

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

  // Denda & cicilan: modal dibuka per pinjaman. Yang disimpan hanya id, agar
  // riwayat selalu memakai data terbaru dari konteks setelah pembayaran.
  const [dendaId, setDendaId] = useState<string | null>(null);
  const [nominalBayar, setNominalBayar] = useState("");
  const [catatanBayar, setCatatanBayar] = useState("");
  const [metodeBayar, setMetodeBayar] = useState<MetodeBayarDenda>("tunai");
  const [referensiBayar, setReferensiBayar] = useState("");
  const [sedangBayar, setSedangBayar] = useState(false);
  // Kwitansi hasil pembayaran terakhir; ditampilkan sebelum modal ditutup.
  const [kwitansi, setKwitansi] = useState<PembayaranDenda | null>(null);
  // Pembatalan penerimaan: satu form alasan untuk baris yang dipilih.
  const [batalId, setBatalId] = useState<string | null>(null);
  const [alasanBatal, setAlasanBatal] = useState("");
  const [sedangBatal, setSedangBatal] = useState(false);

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

    if (tab === "Menunggu") {
      list = list.filter(
        (p) =>
          p.status === "Menunggu Konfirmasi" ||
          p.status === "Menunggu Verifikasi Pengembalian",
      );
    }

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
          (p.nomorInventaris ?? "").toLowerCase().includes(kata) ||
          (b?.judul.toLowerCase().includes(kata) ?? false) ||
          (a?.nama.toLowerCase().includes(kata) ?? false)
        );
      });
    }

    return list.sort((a, b) => {
      // Urutan kerja petugas: pengajuan yang perlu dikonfirmasi lebih dulu,
      // lalu yang menunggu verifikasi, lalu pinjaman berjalan.
      const bobot = (s: string) =>
        s === "Menunggu Konfirmasi"
          ? 0
          : s === "Menunggu Verifikasi Pengembalian"
            ? 1
            : s === "Dipinjam"
              ? 2
              : 3;
      const aktifA = bobot(a.status);
      const aktifB = bobot(b.status);

      if (aktifA !== aktifB) return aktifA - aktifB;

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
    setMetodeBayar("tunai");
    setReferensiBayar("");
    setKwitansi(null);
    setBatalId(null);
    setAlasanBatal("");
  }

  /** Tutup modal pengembalian. */
  function tutupKembali() {
    setKonfirmasiKembali(null);
  }

  async function kirimPembayaranDenda(nominal: number) {
    if (!dendaAktif) return;
    const galat = pesanNominalDenda(nominal, sisaDendaAktif);
    if (galat) {
      toast.gagal(galat);
      return;
    }
    if (metodeBayar !== "tunai" && referensiBayar.trim().length < 4) {
      toast.gagal(
        "Nomor referensi/bukti wajib diisi (minimal 4 karakter) untuk transfer atau QRIS.",
      );
      return;
    }

    setSedangBayar(true);
    const hasil = await bayarDenda(
      dendaAktif.id,
      nominal,
      catatanBayar.trim() || undefined,
      metodeBayar,
      referensiBayar.trim() || undefined,
    );
    setSedangBayar(false);

    if (hasil.ok) {
      toast.sukses(`Pembayaran ${rupiah(nominal)} dicatat.`);
      setKwitansi(hasil.data?.pembayaran ?? null);
      setNominalBayar("");
      setCatatanBayar("");
      setReferensiBayar("");
    } else {
      toast.gagal(hasil.pesan);
    }
  }

  async function batalkanPenerimaan() {
    if (!batalId) return;
    if (alasanBatal.trim().length < 3) {
      toast.gagal("Alasan pembatalan wajib diisi (minimal 3 karakter).");
      return;
    }

    setSedangBatal(true);
    const hasil = await batalkanPembayaran(batalId, alasanBatal.trim());
    setSedangBatal(false);

    if (hasil.ok) {
      toast.sukses("Pembayaran dibatalkan dan sisa denda diperbarui.");
      setBatalId(null);
      setAlasanBatal("");
      setKwitansi(null);
    } else {
      toast.gagal(hasil.pesan);
    }
  }

  function cetakKwitansi(bayar: PembayaranDenda) {
    if (!dendaAktif) return;
    const buku = cariBuku(dendaAktif.bukuId);
    const anggota = cariAnggota(dendaAktif.anggotaId);
    const sisa = sisaDenda(dendaAktif.denda, dendaAktif.dendaDibayar);
    const waktu = new Date(bayar.dibuatPada).toLocaleString("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
    });

    cetakHTML(
      `<h2 style="margin:0 0 4px">Kwitansi Pembayaran Denda</h2>
       <p style="margin:0 0 16px;color:#555">${eskapHTML(sistem.nama)}</p>
       <table style="width:100%;border-collapse:collapse;font-size:12px">
         <tr><td style="padding:4px 0;color:#555">No. Kwitansi</td><td style="text-align:right;font-weight:600">${eskapHTML(bayar.nomorKwitansi ?? "-")}</td></tr>
         <tr><td style="padding:4px 0;color:#555">Tanggal</td><td style="text-align:right">${eskapHTML(waktu)}</td></tr>
         <tr><td style="padding:4px 0;color:#555">Anggota</td><td style="text-align:right">${eskapHTML(anggota?.nomorAnggota ?? "-")} · ${eskapHTML(anggota?.nama ?? "-")}</td></tr>
         <tr><td style="padding:4px 0;color:#555">Buku</td><td style="text-align:right">${eskapHTML(buku?.judul ?? "-")}</td></tr>
         <tr><td style="padding:4px 0;color:#555">Kode pinjam</td><td style="text-align:right">${eskapHTML(dendaAktif.kodePinjam)}</td></tr>
         <tr><td style="padding:4px 0;color:#555">Metode</td><td style="text-align:right;text-transform:capitalize">${eskapHTML(bayar.metode ?? "tunai")}</td></tr>
         ${bayar.nomorReferensi ? `<tr><td style="padding:4px 0;color:#555">No. referensi</td><td style="text-align:right">${eskapHTML(bayar.nomorReferensi)}</td></tr>` : ""}
         <tr><td style="padding:4px 0;color:#555">Petugas</td><td style="text-align:right">${eskapHTML(bayar.petugasNama ?? "-")}</td></tr>
       </table>
       <hr style="margin:16px 0;border:0;border-top:1px solid #ddd" />
       <table style="width:100%;border-collapse:collapse;font-size:13px">
         <tr><td style="padding:4px 0">Jumlah dibayar</td><td style="text-align:right;font-weight:700">${rupiah(bayar.nominal)}</td></tr>
         <tr><td style="padding:4px 0;color:#555">Sisa denda</td><td style="text-align:right">${rupiah(sisa)}</td></tr>
       </table>
       ${bayar.catatan ? `<p style="margin-top:12px;font-size:11px;color:#555">Catatan: ${eskapHTML(bayar.catatan)}</p>` : ""}
       <p style="margin-top:24px;font-size:10px;color:#777">Kwitansi ini dicetak dari ${eskapHTML(sistem.nama)}. Simpan sebagai bukti penerimaan kas.</p>`,
      `Kwitansi ${bayar.nomorKwitansi ?? dendaAktif.kodePinjam}`,
    );
  }

  if (!siap) {
    return (
      <div className="p-6 text-sm text-[var(--muted)]">
        Memuat data sirkulasi...
      </div>
    );
  }

  const totalDendaBelum = peminjaman
    .filter(
      (p) =>
        p.status === "Dipinjam" ||
        p.status === "Menunggu Verifikasi Pengembalian",
    )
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

  const jumlahMenunggu = peminjaman.filter(
    (p) =>
      p.status === "Menunggu Konfirmasi" ||
      p.status === "Menunggu Verifikasi Pengembalian",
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
            className="pil-utama inline-flex h-12 shrink-0 items-center justify-center gap-2.5 rounded-full px-6 text-[14.5px] transition hover:-translate-y-0.5 focus:outline-none focus:ring-4 focus:ring-[var(--brand-soft)]"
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

      {/* Tab, pencarian, dan denda */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="pil-trek pil-trek-melayang inline-flex w-fit items-center gap-1 rounded-full">
            {(["Semua", "Menunggu", "Aktif", "Selesai"] as Tab[]).map(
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
                        ? "pil-trek-aktif"
                        : "pil-trek-idle hover:text-[var(--brand-ink)]"
                    }`}
                  >
                    {t}
                    {(t === "Aktif" || t === "Menunggu") && (
                      <span
                        className={`ml-1.5 text-[11.5px] font-bold ${
                          aktif ? "text-[var(--brand-ink)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {t === "Aktif" ? jumlahAktif : jumlahMenunggu}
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
                className="pil-putih w-full rounded-full py-2.5 pl-10 pr-4 text-[13px] outline-none transition placeholder:text-[var(--text-muted)] focus:ring-4 focus:ring-[var(--brand-soft)]"
                placeholder="Cari peminjaman, nomor inventaris..."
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
                    const menungguKonfirmasi =
                      p.status === "Menunggu Konfirmasi";
                    const menungguVerifikasi =
                      p.status === "Menunggu Verifikasi Pengembalian";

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
                          <TahapPinjam status={p.status} />
                          {ajuanMenunggu(p.id) && (
                            <p className="mt-1 whitespace-nowrap text-[11px] font-semibold text-[var(--nada-amber-ink)]">
                              Diajukan kembali
                            </p>
                          )}
                        </td>

                        <td className="px-5 py-4 sm:px-6">
                          <div className="flex items-center justify-end gap-2">
                            {menungguKonfirmasi && bolehKelola && (
                              <>
                                <button
                                  type="button"
                                  className="tombol-pil tombol-pil-utama whitespace-nowrap"
                                  onClick={async () => {
                                    const hasil = await konfirmasiPinjam(p.id);
                                    if (hasil.ok) toast.sukses(hasil.pesan);
                                    else toast.gagal(hasil.pesan);
                                  }}
                                >
                                  Konfirmasi Pinjam
                                </button>

                                <button
                                  type="button"
                                  className="tombol-pil whitespace-nowrap"
                                  onClick={async () => {
                                    const hasil = await tolakPinjam(p.id);
                                    if (hasil.ok) toast.sukses(hasil.pesan);
                                    else toast.gagal(hasil.pesan);
                                  }}
                                >
                                  Tolak
                                </button>
                              </>
                            )}

                            {menungguVerifikasi && bolehKelola && (
                              <>
                                <button
                                  type="button"
                                  className="tombol-pil tombol-pil-utama whitespace-nowrap"
                                  onClick={() => {
                                    setKondisiKembali("");
                                    setSalinanKembali("");
                                    setSalinanBuku([]);
                                    setKonfirmasiKembali(p);
                                  }}
                                >
                                  <IkonTombol bentuk="kembali" />
                                  Verifikasi
                                </button>

                                <button
                                  type="button"
                                  className="tombol-pil whitespace-nowrap"
                                  onClick={async () => {
                                    const hasil = await tolakKembali(p.id);
                                    if (hasil.ok) toast.sukses(hasil.pesan);
                                    else toast.gagal(hasil.pesan);
                                  }}
                                >
                                  Tolak
                                </button>
                              </>
                            )}

                            {masihAktif && bolehKelola && (
                              <>
                                <button
                                  type="button"
                                  className="tombol-pil whitespace-nowrap"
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
                                  <IkonTombol bentuk="kalender" />
                                  Perpanjang
                                </button>

                                <button
                                  type="button"
                                  className="tombol-pil tombol-pil-utama whitespace-nowrap"
                                  onClick={() => {
                                    setKondisiKembali("");
                                    setSalinanKembali("");
                                    setSalinanBuku([]);
                                    setKonfirmasiKembali(p);
                                  }}
                                >
                                  <IkonTombol bentuk="kembali" />
                                  Proses Kembali
                                </button>
                              </>
                            )}

                            {masihAktif && !bolehKelola && (
                              <button
                                type="button"
                                className="tombol-pil whitespace-nowrap"
                                onClick={async () => {
                                  const hasil = await ajukanKembali(p.id);
                                  if (hasil.ok) toast.sukses(hasil.pesan);
                                  else toast.gagal(hasil.pesan);
                                }}
                              >
                                <IkonTombol bentuk="kembali" />
                                Ajukan Kembali
                              </button>
                            )}

                            {!masihAktif &&
                              (p.denda > 0 && sisaDenda(p.denda, p.dendaDibayar) > 0 ? (
                                bolehKelola ? (
                                  <button
                                    type="button"
                                    className="tombol-pil tombol-pil-utama whitespace-nowrap"
                                    title="Catat pembayaran denda (boleh dicicil)"
                                    onClick={() => bukaDenda(p)}
                                  >
                                    <IkonTombol bentuk="dompet" />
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
                const menungguKonfirmasi =
                  p.status === "Menunggu Konfirmasi";
                const menungguVerifikasi =
                  p.status === "Menunggu Verifikasi Pengembalian";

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
                        <div className="flex justify-end">
                          <TahapPinjam status={p.status} />
                        </div>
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
                          type="button"
                          className="tombol-pil tombol-pil-utama mt-3 w-full"
                          onClick={() => bukaDenda(p)}
                        >
                          <IkonTombol bentuk="dompet" />
                          Bayar denda {rupiah(sisaDenda(p.denda, p.dendaDibayar))}
                        </button>
                      )}

                    {menungguKonfirmasi && bolehKelola && (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          className="tombol-pil tombol-pil-utama flex-1"
                          onClick={async () => {
                            const hasil = await konfirmasiPinjam(p.id);
                            if (hasil.ok) toast.sukses(hasil.pesan);
                            else toast.gagal(hasil.pesan);
                          }}
                        >
                          Konfirmasi
                        </button>
                        <button
                          type="button"
                          className="tombol-pil flex-1"
                          onClick={async () => {
                            const hasil = await tolakPinjam(p.id);
                            if (hasil.ok) toast.sukses(hasil.pesan);
                            else toast.gagal(hasil.pesan);
                          }}
                        >
                          Tolak
                        </button>
                      </div>
                    )}

                    {menungguVerifikasi && bolehKelola && (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          className="tombol-pil tombol-pil-utama flex-1"
                          onClick={() => {
                            setKondisiKembali("");
                            setSalinanKembali("");
                            setSalinanBuku([]);
                            setKonfirmasiKembali(p);
                          }}
                        >
                          Verifikasi
                        </button>
                        <button
                          type="button"
                          className="tombol-pil flex-1"
                          onClick={async () => {
                            const hasil = await tolakKembali(p.id);
                            if (hasil.ok) toast.sukses(hasil.pesan);
                            else toast.gagal(hasil.pesan);
                          }}
                        >
                          Tolak
                        </button>
                      </div>
                    )}

                    {masihAktif && !bolehKelola && (
                      <button
                        type="button"
                        className="tombol-pil mt-3 w-full"
                        onClick={async () => {
                          const hasil = await ajukanKembali(p.id);
                          if (hasil.ok) toast.sukses(hasil.pesan);
                          else toast.gagal(hasil.pesan);
                        }}
                      >
                        <IkonTombol bentuk="kembali" />
                        Ajukan Kembali
                      </button>
                    )}

                    {masihAktif && bolehKelola && (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          className="tombol-pil flex-1"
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
                          <IkonTombol bentuk="kalender" />
                          Perpanjang
                        </button>

                        <button
                          type="button"
                          className="tombol-pil tombol-pil-utama flex-1"
                          onClick={() => {
                            setKondisiKembali("");
                            setSalinanKembali("");
                            setSalinanBuku([]);
                            setKonfirmasiKembali(p);
                          }}
                        >
                          <IkonTombol bentuk="kembali" />
                          Proses Kembali
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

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
          awalan={
            <>
              Lama pinjam standar:{" "}
              <strong className="font-semibold text-[var(--foreground)]">
                {sistem.lamaPinjam} hari
              </strong>
            </>
          }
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
        title={
          konfirmasiKembali?.status === "Menunggu Verifikasi Pengembalian"
            ? "Verifikasi Pengembalian"
            : "Konfirmasi Pengembalian"
        }
        width="max-w-md"
      >
        {konfirmasiKembali && (
          <div className="space-y-4 text-sm">
            <p className="leading-6 text-[var(--muted)]">
              {konfirmasiKembali.status ===
              "Menunggu Verifikasi Pengembalian" ? (
                <>
                  Anggota{" "}
                  <strong className="text-[var(--foreground)]">
                    {cariAnggota(konfirmasiKembali.anggotaId)?.nama}
                  </strong>{" "}
                  sudah mengajukan pengembalian buku{" "}
                  <strong className="text-[var(--foreground)]">
                    {cariBuku(konfirmasiKembali.bukuId)?.judul}
                  </strong>
                  . Periksa fisik buku lalu pilih kondisinya.
                </>
              ) : (
                <>
                  Apakah Anda yakin ingin mengembalikan buku{" "}
                  <strong className="text-[var(--foreground)]">
                    {cariBuku(konfirmasiKembali.bukuId)?.judul}
                  </strong>{" "}
                  milik{" "}
                  <strong className="text-[var(--foreground)]">
                    {cariAnggota(konfirmasiKembali.anggotaId)?.nama}
                  </strong>
                  ?
                </>
              )}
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
                type="button"
                className="tombol-pil"
                onClick={tutupKembali}
              >
                <IkonTombol bentuk="silang" />
                Batal
              </button>

              <button
                type="button"
                className="tombol-pil tombol-pil-utama"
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

                  // Verifikasi memakai salinan yang sudah tertaut pada
                  // pinjaman, jadi petugas tidak perlu memilih ulang.
                  const lewatVerifikasi =
                    konfirmasiKembali.status ===
                    "Menunggu Verifikasi Pengembalian";

                  if (
                    !lewatVerifikasi &&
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

                  const hasil = lewatVerifikasi
                    ? await verifikasiKembali(konfirmasiKembali.id, kondisi)
                    : await kembalikanBuku(
                        konfirmasiKembali.id,
                        kondisi,
                        salinanKembali || undefined,
                      );

                  tutupKembali();

                  if (hasil.ok) {
                    toast.sukses(
                      lewatVerifikasi || punyaSalinan
                        ? hasil.pesan
                        : `Pengembalian "${judul}" dicatat — judul ini belum punya salinan fisik, kondisi belum tercatat.`,
                    );
                  } else {
                    toast.gagal(hasil.pesan);
                  }
                }}
              >
                <IkonTombol bentuk="kembali" />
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

            {kwitansi && (
              <div className="rounded-xl border border-[var(--nada-green-bg)] bg-[var(--nada-green-bg)] p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--nada-green-ink)]">
                      Pembayaran diterima
                    </p>
                    <p className="mt-1 font-mono text-sm font-semibold text-[var(--foreground)]">
                      {kwitansi.nomorKwitansi ?? "Kwitansi"}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      {rupiah(kwitansi.nominal)} · {kwitansi.metode ?? "tunai"} ·{" "}
                      {kwitansi.petugasNama ?? "-"}
                    </p>
                    {kwitansi.nomorReferensi && (
                      <p className="text-xs text-[var(--muted)]">
                        Ref. {kwitansi.nomorReferensi}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="tombol-pil"
                      onClick={() => cetakKwitansi(kwitansi)}
                    >
                      <IkonTombol bentuk="dokumen" />
                      Cetak kwitansi
                    </button>
                    <button
                      type="button"
                      className="tombol-pil tombol-pil-utama"
                      onClick={() => {
                        setDendaId(null);
                        setKwitansi(null);
                      }}
                    >
                      Selesai
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div>
              <p className="label">Riwayat pembayaran</p>
              {(dendaAktif.pembayaranDenda ?? []).length === 0 ? (
                <p className="rounded-lg bg-[var(--fill)] px-3 py-2 text-xs text-[var(--muted)]">
                  Belum ada pembayaran untuk pinjaman ini.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                  {(dendaAktif.pembayaranDenda ?? []).map((b) => (
                    <li key={b.id} className="px-3 py-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[var(--foreground)]">
                            {b.nomorKwitansi ?? "Kwitansi lama"}
                            <span className="ml-1.5 font-normal text-[var(--muted)]">
                              · {b.metode ?? "tunai"}
                              {b.petugasNama ? ` · ${b.petugasNama}` : ""}
                              {b.nomorReferensi ? ` · ref ${b.nomorReferensi}` : ""}
                            </span>
                          </p>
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
                          {b.dibatalkanPada && (
                            <p className="mt-1 text-xs text-rose-600">
                              Dibatalkan{" "}
                              {new Date(b.dibatalkanPada).toLocaleDateString("id-ID", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })}
                              {b.alasanBatal ? ` — ${b.alasanBatal}` : ""}
                            </p>
                          )}
                        </div>
                        <div className="shrink-0 text-right">
                          <span
                            className={`text-sm font-semibold ${
                              b.dibatalkanPada
                                ? "text-[var(--muted)] line-through"
                                : "text-[var(--nada-green-ink)]"
                            }`}
                          >
                            {rupiah(b.nominal)}
                          </span>
                          {!b.dibatalkanPada &&
                            bolehKelolaKas &&
                            b.diterimaOleh !== sedangMasuk?.id && (
                            <button
                              type="button"
                              className="mt-1 block w-full text-[11px] font-medium text-rose-600 underline-offset-2 hover:underline"
                              onClick={() => {
                                setBatalId(batalId === b.id ? null : b.id);
                                setAlasanBatal("");
                              }}
                            >
                              Batalkan
                            </button>
                          )}
                          {!b.dibatalkanPada &&
                            b.diterimaOleh === sedangMasuk?.id && (
                              <p className="mt-1 text-[10px] text-[var(--muted)]">
                                Diterima oleh Anda
                              </p>
                            )}
                        </div>
                      </div>

                      {batalId === b.id && (
                        <div className="mt-2 rounded-lg bg-rose-50 p-2.5">
                          <label
                            className="text-[11px] font-medium text-rose-700"
                            htmlFor={`alasan-batal-${b.id}`}
                          >
                            Alasan pembatalan (wajib)
                          </label>
                          <input
                            id={`alasan-batal-${b.id}`}
                            type="text"
                            className="input mt-1"
                            maxLength={300}
                            placeholder="mis. nominal tertukar dengan anggota lain"
                            value={alasanBatal}
                            onChange={(e) => setAlasanBatal(e.target.value)}
                          />
                          <div className="mt-2 flex justify-end gap-2">
                            <button
                              type="button"
                              className="tombol-pil"
                              onClick={() => {
                                setBatalId(null);
                                setAlasanBatal("");
                              }}
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              className="tombol-pil bg-rose-600 text-white"
                              disabled={sedangBatal}
                              onClick={() => void batalkanPenerimaan()}
                            >
                              <IkonTombol bentuk="silang" />
                              {sedangBatal ? "Memproses…" : "Batalkan penerimaan"}
                            </button>
                          </div>
                        </div>
                      )}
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
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="label" htmlFor="metode-denda">
                      Metode
                    </label>
                    <select
                      id="metode-denda"
                      className="input"
                      value={metodeBayar}
                      onChange={(e) => {
                        const metode = e.target.value as MetodeBayarDenda;
                        setMetodeBayar(metode);
                        // Referensi non-tunai tidak boleh terbawa ke tunai.
                        if (metode === "tunai") setReferensiBayar("");
                      }}
                    >
                      <option value="tunai">Tunai</option>
                      <option value="transfer">Transfer</option>
                      <option value="qris">QRIS</option>
                    </select>
                  </div>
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
                  {metodeBayar !== "tunai" && (
                    <div className="sm:col-span-3">
                      <label className="label" htmlFor="referensi-denda">
                        Nomor referensi / bukti
                      </label>
                      <input
                        id="referensi-denda"
                        type="text"
                        className="input"
                        minLength={4}
                        maxLength={120}
                        required
                        placeholder="mis. nomor transfer, ID transaksi QRIS, atau nomor bukti"
                        value={referensiBayar}
                        onChange={(e) => setReferensiBayar(e.target.value)}
                      />
                      <p className="mt-1 text-[11px] text-[var(--muted)]">
                        Wajib untuk transfer/QRIS agar penerimaan bisa ditelusuri
                        ke mutasi.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    className="tombol-pil"
                    onClick={() => setDendaId(null)}
                  >
                    <IkonTombol bentuk="silang" />
                    Tutup
                  </button>
                  <button
                    type="button"
                    className="tombol-pil"
                    disabled={sedangBayar}
                    onClick={() =>
                      void kirimPembayaranDenda(sisaDendaAktif)
                    }
                  >
                    <IkonTombol bentuk="dompet" />
                    Lunasi sisa
                  </button>
                  <button
                    type="submit"
                    className={`tombol-pil tombol-pil-utama ${
                      sedangBayar ? "tombol-pil-proses" : ""
                    }`}
                    disabled={sedangBayar}
                    aria-busy={sedangBayar || undefined}
                  >
                    {sedangBayar ? (
                      <>
                        <span
                          aria-hidden
                          className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                        />
                        Memproses…
                      </>
                    ) : (
                      <>
                        <IkonTombol bentuk="dompet" />
                        Catat pembayaran
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--nada-green-bg)] bg-[var(--nada-green-bg)] p-3">
                <p className="text-sm font-medium text-[var(--nada-green-ink)]">
                  Denda pinjaman ini sudah lunas.
                </p>
                <button
                  type="button"
                  className="tombol-pil"
                  onClick={() => setDendaId(null)}
                >
                  <IkonTombol bentuk="silang" />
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
