"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useBoleh } from "@/lib/auth";
import { useToast } from "@/components/toast";
import { Badge, Modal, tanggalPanjang } from "@/components/ui";
import { KepalaHalaman } from "@/components/kepala-halaman";
import { Pagination } from "@/components/pagination";
import { AngkaHitung, NaikBertahap } from "@/components/gerak";

// === Monitoring Kunjungan ==================================================
// Halaman presensi/buku tamu di DALAM panel admin (src/components/AppShell.tsx):
// sidebar, header, menu mobile, dan kontrol akun dipakai BERSAMA halaman admin
// lainnya — halaman ini hanya menyediakan isinya, tanpa kerangka sendiri.
//
// Semua baris & angka dibaca dari GET /api/kunjungan (izin laporan.lihat) sesuai
// model data sebenarnya (migrasi 202610270003): satu baris = satu check-in
// anggota per hari (tanggal_kunjungan + waktu_masuk, zona Asia/Jakarta). Tabel
// tidak punya kolom keluar/keperluan/area, jadi yang ditampilkan hanyalah data
// yang benar-benar ada — tanpa placeholder yang menyesatkan.
//
// Check-in baru lewat POST /api/kunjungan (RPC `catat_kunjungan`) — bisa dari
// panel ini atau dari kios perpustakaan; fungsi database menolak nomor yang
// tidak terdaftar/nonaktif dan mencegah check-in ganda dalam sehari.

const PER_HAL = 10;

/** Rentang yang didukung server: maksimal 90 hari (BATAS_HARI di API). */
type RentangId = "hari" | "7" | "14" | "30";

const RENTANG: { id: RentangId; label: string; hari: number }[] = [
  { id: "hari", label: "Hari Ini", hari: 0 },
  { id: "7", label: "7 Hari", hari: 6 },
  { id: "14", label: "14 Hari", hari: 13 },
  { id: "30", label: "30 Hari", hari: 29 },
];

interface BarisKunjungan {
  id: string;
  anggotaId: string;
  nama: string;
  nomorAnggota: string;
  /** Jenis keanggotaan (Pelajar/Mahasiswa/Umum/Staf) dari relasi `anggota`. */
  kategori?: string | null;
  tanggal: string; // YYYY-MM-DD
  waktuMasuk: string; // ISO timestamptz
}

interface ResponRekap {
  dari: string;
  sampai: string;
  q: string;
  hal: number;
  per: number;
  total: number;
  halTerakhir: number;
  pengunjungUnik: number;
  hariIni: number;
  terpotong: boolean;
  ringkasan: { tanggal: string; jumlah: number }[];
  kunjungan: BarisKunjungan[];
}

/** Tanggal YYYY-MM-DD (zona Asia/Jakarta) untuk offset hari dari hari ini. */
function tanggalOffset(hari: number): string {
  return new Date(Date.now() + hari * 86_400_000).toLocaleDateString(
    "sv-SE",
    { timeZone: "Asia/Jakarta" },
  );
}

function jamWIB(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

function pesanApi(e: unknown): string {
  if (
    e &&
    typeof e === "object" &&
    "message" in e &&
    typeof (e as Error).message === "string"
  ) {
    return (e as Error).message;
  }
  return "Permintaan gagal diproses.";
}

function ikon(path: string, size = 16) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={path} />
    </svg>
  );
}

function inisial(nama: string): string {
  return (
    nama
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((v) => v.charAt(0))
      .join("")
      .toUpperCase() || "?"
  );
}

const IKON_CARI =
  "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.35-4.35";

function unduhCSV(baris: BarisKunjungan[]) {
  const kolom = [
    "Tanggal",
    "Waktu Masuk",
    "Nomor Anggota",
    "Nama",
    "Kategori",
  ];
  const escapeCSV = (value: unknown) =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;

  const rows = baris.map((b) => [
    b.tanggal,
    `${jamWIB(b.waktuMasuk)} WIB`,
    b.nomorAnggota,
    b.nama,
    b.kategori || "-",
  ]);

  const csv = [kolom, ...rows]
    .map((row) => row.map(escapeCSV).join(","))
    .join("\r\n");

  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `presensi-kunjungan-${tanggalOffset(0)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Isi halaman Kunjungan & Presensi. Dipakai dua tempat:
 * - `/kunjungan` (halaman penuh, dengan kepala halaman sendiri),
 * - tab "Kunjungan & Presensi" di `/laporan` (`tertanam`), mengikuti pola
 *   penggabungan menu Katalog & Inventaris.
 */
export function MonitoringKunjungan({
  tertanam = false,
}: {
  tertanam?: boolean;
} = {}) {
  const toast = useToast();
  const bolehEkspor = useBoleh("laporan.ekspor");

  const [rentang, setRentang] = useState<RentangId>("hari");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [hal, setHal] = useState(1);
  // Penanda muat ulang (setelah check-in) tanpa mengubah kueri.
  const [segar, setSegar] = useState(0);

  const [modal, setModal] = useState(false);
  const [nomor, setNomor] = useState("");
  const [proses, setProses] = useState(false);
  const [galatModal, setGalatModal] = useState("");
  const [prosesEkspor, setProsesEkspor] = useState(false);

  const hari =
    RENTANG.find((r) => r.id === rentang)?.hari ?? 0;
  const dari = tanggalOffset(-hari);
  const sampai = tanggalOffset(0);

  const kunci = useMemo(() => {
    const p = new URLSearchParams({
      dari,
      sampai,
      hal: String(hal),
      per: String(PER_HAL),
    });
    if (q) p.set("q", q);
    return p.toString();
  }, [dari, sampai, hal, q]);

  const [simpanan, setSimpanan] = useState<{
    kunci: string;
    segar: number;
    respon: ResponRekap;
  } | null>(null);
  const [galat, setGalat] = useState<{
    kunci: string;
    segar: number;
    pesan: string;
  } | null>(null);

  useEffect(() => {
    let batal = false;
    apiFetch<ResponRekap>(`/api/kunjungan?${kunci}`)
      .then((r) => {
        if (!batal) setSimpanan({ kunci, segar, respon: r });
      })
      .catch((e) => {
        if (!batal) setGalat({ kunci, segar, pesan: pesanApi(e) });
      });
    return () => {
      batal = true;
    };
  }, [kunci, segar]);

  // Pencarian diberi jeda supaya tidak memanggil server tiap ketikan.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setQ(qInput.trim());
      setHal(1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [qInput]);

  const cocok =
    simpanan !== null &&
    simpanan.kunci === kunci &&
    simpanan.segar === segar;
  const respon = cocok ? simpanan.respon : null;
  const sedangGalat =
    galat && galat.kunci === kunci && galat.segar === segar
      ? galat.pesan
      : null;
  const memuat = !respon && !sedangGalat;

  const puncak = useMemo(() => {
    const ringkas = respon?.ringkasan ?? [];
    return ringkas.reduce(
      (tertinggi, x) =>
        x.jumlah > tertinggi.jumlah ? x : tertinggi,
      { tanggal: "", jumlah: 0 },
    );
  }, [respon]);

  async function catatKunjungan(
    e: React.FormEvent<HTMLFormElement>,
  ) {
    e.preventDefault();
    const nilai = nomor.trim();
    if (!nilai || proses) return;

    setProses(true);
    setGalatModal("");

    try {
      const r = await apiFetch<{
        kunjungan?: { status?: string; nama?: string };
        pesan?: string;
      }>("/api/kunjungan", {
        method: "POST",
        body: { nomorAnggota: nilai },
      });

      const pesan = r.pesan ?? "Kunjungan tercatat.";
      setNomor("");
      setModal(false);
      setHal(1);
      setSegar((s) => s + 1);

      if (r.kunjungan?.status === "baru") toast.sukses(pesan);
      else toast.info(pesan);
    } catch (err) {
      // Galat form tetap inline (konvensi aplikasi), bukan toast.
      setGalatModal(pesanApi(err));
    } finally {
      setProses(false);
    }
  }

  async function eksporCSV() {
    setProsesEkspor(true);
    try {
      const p = new URLSearchParams({
        dari,
        sampai,
        semua: "true",
      });
      if (q) p.set("q", q);
      const r = await apiFetch<ResponRekap>(
        `/api/kunjungan?${p.toString()}`,
      );
      if (r.kunjungan.length === 0) {
        toast.info("Tidak ada baris pada filter aktif.");
        return;
      }
      unduhCSV(r.kunjungan);
      toast.sukses(
        r.total > r.kunjungan.length
          ? `Ekspor ${r.kunjungan.length} baris pertama dari ${r.total} baris filter aktif.`
          : `Ekspor berhasil — ${r.kunjungan.length} baris sesuai filter aktif.`,
      );
    } catch (err) {
      toast.gagal(pesanApi(err));
    } finally {
      setProsesEkspor(false);
    }
  }

  function resetFilter() {
    setRentang("hari");
    setQInput("");
    setQ("");
    setHal(1);
  }

  const adaFilter = rentang !== "hari" || q !== "";

  const aksi = (
    <>
      <button
        type="button"
        className="pil-utama inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2.5 text-[14.5px] transition hover:-translate-y-0.5"
        onClick={() => {
          setGalatModal("");
          setModal(true);
        }}
      >
        Catat Kunjungan
      </button>

      {bolehEkspor && (
        <button
          type="button"
          className="tombol-pil"
          onClick={() => void eksporCSV()}
          disabled={prosesEkspor || memuat}
        >
          <svg
            aria-hidden
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M3 10h18M9 10v10M15 10v10M3 15h18" />
          </svg>
          {prosesEkspor ? "Menyiapkan…" : "Ekspor CSV"}
        </button>
      )}
    </>
  );

  return (
    <section className="min-w-0 space-y-5 pb-8">
      {tertanam ? (
        // Di dalam tab Laporan, judul halaman sudah ada di atas tab. Cukup
        // tampilkan ringkasan singkat dan aksi yang sama.
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-[640px] text-[13px] leading-6 text-[var(--muted)]">
            Buku kunjungan dan presensi perpustakaan — satu anggota tercatat
            sekali per hari, lengkap dengan waktu check-in (WIB).
          </p>
          <div className="flex flex-wrap gap-2">{aksi}</div>
        </div>
      ) : (
        /* Kepala halaman — judul sudah tampil di header AppShell. */
        <KepalaHalaman
          remah={
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--nada-green-bg)] px-3 py-1 text-xs font-semibold text-[var(--nada-green-ink)]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Check-in langsung
            </span>
          }
          deskripsi="Buku kunjungan dan presensi: log pengunjung perpustakaan — satu anggota tercatat sekali per hari lengkap dengan waktu check-in (WIB)."
          aksi={aksi}
        />
      )}

      {!bolehEkspor && (
        <p className="text-xs text-[var(--muted)]">
          Ekspor dinonaktifkan oleh kebijakan akses (izin laporan.ekspor).
        </p>
      )}

      {sedangGalat && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--nada-rose-bg)] px-4 py-3 text-sm text-[var(--nada-rose-ink)] sm:flex-row sm:items-center"
        >
          <span>{sedangGalat}</span>
          <button
            type="button"
            className="shrink-0 font-semibold underline"
            onClick={() => setSegar((s) => s + 1)}
          >
            Coba muat ulang
          </button>
        </div>
      )}

      {/* STATISTIK — kartu angka seperti referensi, dengan count-up. */}
      <NaikBertahap className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Kunjungan Hari Ini",
            nilai: respon ? respon.hariIni : "—",
            sub: "check-in hari ini (WIB)",
            tone: "green",
            ikon:
              "M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75",
          },
          {
            label: "Total Kunjungan",
            nilai: respon ? respon.total : "—",
            sub: `rentang ${tanggalPanjang(dari)} – ${tanggalPanjang(sampai)}`,
            tone: "sky",
            ikon: "M3 12h4l3 8 4-16 3 8h4",
          },
          {
            label: "Anggota Unik",
            nilai: respon ? respon.pengunjungUnik : "—",
            sub: "kartu berbeda pada rentang ini",
            tone: "amber",
            ikon:
              "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75",
          },
          {
            label: "Hari Terpadat",
            nilai: puncak.jumlah === 0 ? "—" : puncak.jumlah,
            sub: puncak.tanggal
              ? `kunjungan pada ${tanggalPanjang(puncak.tanggal)}`
              : "belum ada kunjungan pada rentang ini",
            tone: "rose",
            ikon: "M3 3v18h18M7 15l4-5 4 3 5-7",
          },
        ].map((k) => (
          <div
            key={k.label}
            className={`kpi-garis kpi-garis-${k.tone} flex min-h-[104px] flex-col justify-between rounded-[16px] border border-[var(--kaca-garis)] bg-[var(--surface)] px-5 py-4 shadow-[0_1px_2px_rgba(14,42,32,0.05)]`}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                {k.label}
              </p>
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-[10px] ${
                  k.tone === "green"
                    ? "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]"
                    : k.tone === "sky"
                      ? "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]"
                      : k.tone === "amber"
                        ? "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]"
                        : "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]"
                }`}
              >
                {ikon(k.ikon, 18)}
              </span>
            </div>

            <div>
              <p className="text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
                {typeof k.nilai === "number" ? (
                  <AngkaHitung nilai={k.nilai} />
                ) : (
                  k.nilai
                )}
              </p>
              <p className="mt-2 truncate text-[11.5px] text-[var(--muted)]">
                {k.sub}
              </p>
            </div>
          </div>
        ))}
      </NaikBertahap>

      {/* FILTER — satu bilah mint: pil rentang di kiri, pencarian di kanan,
          atur ulang paling ujung. */}
      <section className="rounded-[16px] bg-[var(--brand-soft)] p-2.5 sm:p-3">
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:gap-2">
          {/* Pil trek yang sama dengan Sirkulasi: trek berisi pil putih untuk
              tab aktif, pil lain teks tenang tanpa isian. */}
          <div
            role="group"
            aria-label="Rentang kunjungan"
            className="pil-trek pil-trek-melayang tanpa-scrollbar inline-flex w-fit max-w-full shrink-0 items-center gap-1 overflow-x-auto overflow-y-hidden rounded-full"
          >
            {RENTANG.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={rentang === r.id}
                onClick={() => {
                  setRentang(r.id);
                  setHal(1);
                }}
                className={`shrink-0 whitespace-nowrap rounded-full px-4 py-[7px] text-[13px] font-semibold transition ${
                  rentang === r.id
                    ? "pil-trek-aktif"
                    : "pil-trek-idle hover:text-[var(--brand-ink)]"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="pil-terapung cincin-ganda relative min-w-0 flex-1 xl:ml-auto xl:max-w-[480px]">
            <span
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden
            >
              {ikon(IKON_CARI, 15)}
            </span>
            <input
              id="kunjungan-cari"
              aria-label="Cari nomor anggota atau nama"
              className="pil-putih tanpa-kotak-fokus h-10 w-full rounded-full pl-10 pr-4 text-[13px] outline-none transition placeholder:text-[var(--text-muted)]"
              placeholder="Nomor anggota / nama…"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 self-start rounded-full px-3 text-[12px] font-semibold text-[var(--foreground)] transition hover:text-[var(--brand-ink)] disabled:cursor-not-allowed disabled:text-[var(--text-muted)] disabled:opacity-50 xl:self-auto"
            onClick={resetFilter}
            disabled={!adaFilter && hal === 1}
            title={
              !adaFilter && hal === 1
                ? "Tidak ada filter aktif untuk diatur ulang"
                : undefined
            }
          >
            {ikon("M20 12a8 8 0 1 1-2.35-5.66M20 4v4h-4", 14)}
            Atur ulang filter
          </button>
        </div>

        {respon?.terpotong && (
          <p className="mt-3 text-xs text-[var(--nada-amber-ink)]">
            Jumlah unik &amp; rekap harian dihitung dari 5.000 kunjungan
            terakhir pada rentang ini — persempit rentang tanggal untuk angka
            yang lebih teliti.
          </p>
        )}
      </section>

      {/* TABEL */}
      <section className="overflow-hidden rounded-[18px] border border-[var(--kaca-garis)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(14,42,32,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--kaca-garis)] px-5 py-4">
          <div>
            <h3 className="text-[17px] font-extrabold tracking-tight text-[var(--foreground)]">
              Daftar Presensi Kunjungan
            </h3>
            <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
              {memuat
                ? "Memuat…"
                : sedangGalat
                  ? "Gagal memuat data kunjungan."
                  : `${respon?.total ?? 0} baris${
                      q ? ` untuk pencarian “${q}”` : ""
                    }`}
            </p>
          </div>

          <span className="rounded-full bg-[var(--surface-soft)] px-3 py-1 text-[11.5px] font-semibold text-[var(--muted)]">
            {respon?.total ?? 0} baris
          </span>
        </div>

        {sedangGalat ? (
          <div className="p-10 text-center">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-[var(--nada-rose-bg)] text-rose-500">
              {ikon("M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z", 22)}
            </div>
            <h4 className="font-semibold">Data kunjungan gagal dimuat</h4>
            <p className="mt-1 text-sm text-[var(--muted)]">{sedangGalat}</p>
            <button
              type="button"
              className="btn btn-ghost mt-4"
              onClick={() => setSegar((s) => s + 1)}
            >
              Coba muat ulang
            </button>
          </div>
        ) : memuat ? (
          <div className="p-10 text-center text-sm text-[var(--muted)]">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--brand)]" />
            Memuat data presensi…
          </div>
        ) : respon!.kunjungan.length === 0 ? (
          <div className="p-10 text-center">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-[12px] bg-[var(--surface-soft)] text-[var(--text-muted)]">
              {ikon("M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.35-4.35", 22)}
            </div>
            <h4 className="text-[14px] font-bold">Belum ada kunjungan tercatat</h4>
            <p className="mt-1 text-[13px] text-[var(--muted)]">
              Ubah rentang tanggal, periksa kata kunci, atau catat kunjungan
              baru.
            </p>
            <button
              type="button"
              className="mt-4 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-4 py-2 text-[12.5px] font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-soft)]"
              onClick={resetFilter}
            >
              Atur ulang filter
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="pk-tbl">
                <thead>
                  <tr>
                    <th className="w-14">No.</th>
                    <th>Pengunjung</th>
                    <th>Kategori</th>
                    <th>Tanggal Kunjungan</th>
                    <th>Waktu Masuk</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {respon!.kunjungan.map((b, i) => {
                    const hariIni = b.tanggal === tanggalOffset(0);
                    return (
                      <tr key={b.id}>
                        <td className="text-[var(--muted)]">
                          {(respon!.hal - 1) * respon!.per + i + 1}
                        </td>
                        <td>
                          <div className="flex items-center gap-3">
                            <span
                              className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold text-white ${
                                i % 2 === 0
                                  ? "grad-brand"
                                  : "bg-[var(--brand-solid)]"
                              }`}
                              aria-hidden
                            >
                              {inisial(b.nama)}
                            </span>
                            <span className="min-w-0">
                              <span className="block font-medium text-[var(--foreground)]">
                                {b.nama}
                              </span>
                              <span className="block font-mono text-xs text-[var(--muted)]">
                                {b.nomorAnggota}
                              </span>
                            </span>
                          </div>
                        </td>
                        <td>
                          <Badge tone="sky">
                            {b.kategori || "Umum"}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap">
                          {tanggalPanjang(b.tanggal)}
                        </td>
                        <td className="whitespace-nowrap">
                          {jamWIB(b.waktuMasuk)}{" "}
                          <span className="text-xs text-[var(--muted)]">
                            WIB
                          </span>
                        </td>
                        <td>
                          <Badge tone={hariIni ? "green" : "slate"}>
                            {hariIni ? "Hari Ini" : "Riwayat"}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {respon!.halTerakhir > 1 && (
              <div className="border-t border-[var(--kaca-garis)] px-5 py-3">
                <Pagination
                  halaman={respon!.hal}
                  totalHalaman={respon!.halTerakhir}
                  mulai={(respon!.hal - 1) * respon!.per}
                  total={respon!.total}
                  perHalaman={respon!.per}
                  satuan="baris"
                  onPilih={setHal}
                  label="Navigasi halaman kunjungan"
                />
              </div>
            )}
          </>
        )}
      </section>

      {/* MODAL CHECK-IN */}
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="Catat Kunjungan Baru"
      >
        <form onSubmit={catatKunjungan}>
          <label className="label" htmlFor="nomor-anggota">
            Nomor Anggota
          </label>
          <input
            id="nomor-anggota"
            className="input mt-1"
            value={nomor}
            onChange={(e) => setNomor(e.target.value)}
            autoFocus
            required
            autoComplete="off"
            placeholder="Contoh: AGT-0001"
          />

          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
            Nomor harus terdaftar dan masih aktif. Sistem menolak nomor yang
            tidak dikenal, dan satu anggota hanya tercatat sekali per hari.
          </p>

          {galatModal && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--nada-rose-bg)] px-3 py-2 text-sm text-[var(--nada-rose-ink)]"
            >
              {galatModal}
            </p>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setModal(false)}
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={proses}
            >
              {proses ? "Menyimpan…" : "Catat Kunjungan"}
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
