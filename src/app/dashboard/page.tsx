"use client";

import { useState } from "react";
import Link from "next/link";
import { useLibrary, useHelper, hariTerlambat } from "@/lib/library-context";
import { useSistem } from "@/lib/sistem";
import { useAuth } from "@/lib/auth";
import { EmptyState, rupiah, tanggalPanjang } from "@/components/ui";
import { GrafikTren } from "@/components/grafik-tren";
import { useJejak, type JenisJejak } from "@/lib/audit";
import { AngkaHitung, NaikBertahap } from "@/components/gerak";

// Nada kartu KPI: sapuan warna lembut di sudut kanan atas (lihat .pk-kpi-*
// di globals.css) plus ubin ikon bernada sama.
const NADA_KPI: Record<"green" | "blue" | "amber" | "red", string> = {
  green: "pk-kpi-green",
  blue: "pk-kpi-blue",
  amber: "pk-kpi-amber",
  red: "pk-kpi-rose",
};

// Warna pil status (titik + latar lembut), senada artefak.
const PIL: Record<string, string> = {
  green: "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]",
  sky: "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]",
  rose: "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]",
  amber: "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]",
  slate: "bg-[var(--nada-slate-bg)] text-[var(--nada-slate-ink)]",
};

function statusBadge(
  status: string,
  telat: number,
): { label: string; tone: keyof typeof PIL } {
  if (status === "Menunggu Konfirmasi")
    return { label: "Menunggu Konfirmasi", tone: "amber" };
  if (status === "Menunggu Verifikasi Pengembalian")
    return { label: "Menunggu Verifikasi", tone: "sky" };
  if (status === "Dikembalikan") return { label: "Dikembalikan", tone: "slate" };
  if (status === "Terlambat" || telat > 0)
    return { label: telat > 0 ? `Terlambat ${telat} hr` : "Terlambat", tone: "rose" };
  return { label: "Dipinjam", tone: "sky" };
}

function Pil({ tone, children }: { tone: keyof typeof PIL; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ${PIL[tone]}`}
    >
      <i className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

function KpiCard({
  label,
  value,
  sub,
  nada,
  ikon,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  nada: "green" | "blue" | "amber" | "red";
  ikon: string;
}) {
  return (
    <div
      className={`pk-kpi ${NADA_KPI[nada]} flex min-h-[112px] flex-col justify-between px-5 py-[18px]`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="pt-[3px] text-[10.5px] font-bold uppercase leading-4 tracking-[0.12em] text-[var(--text-muted)]">
          {label}
        </div>

        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px]"
          style={{
            background: "var(--kpi-ubin)",
            boxShadow: "inset 0 0 0 1px var(--kpi-garis)",
            color: "var(--kpi-ikon)",
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d={ikon} />
          </svg>
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-[40px] font-extrabold leading-[0.92] tracking-[-0.035em] tabular-nums">
          {typeof value === "number" ? <AngkaHitung nilai={value} /> : value}
        </span>
        {sub && (
          <span
            className={`text-[12.5px] font-semibold ${
              nada === "red" ? "text-[var(--nada-rose-ink)]" : "text-[var(--muted)]"
            }`}
          >
            {sub}
          </span>
        )}
      </div>
    </div>
  );
}

// Ikon jejak aktivitas (path stroke viewBox 24) untuk feed "Aktivitas Terkini".
const IKON_JEJAK: Record<JenisJejak, string> = {
  masuk: "M12 11a4 4 0 100-8 4 4 0 000 8z M5 20v-1a5 5 0 015-5h4a5 5 0 015 5v1",
  pinjam: "M4 19.5A2.5 2.5 0 016.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z",
  kembali: "M9 14l-4-4 4-4 M5 10h9a5 5 0 010 10h-3",
  perpanjang: "M12 6v6l4 2 M3 12a9 9 0 109-9 8.9 8.9 0 00-6.4 2.6L3 8",
  buku: "M4 6h16M4 12h16M4 18h10",
  anggota:
    "M16 20v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2 M9 10a4 4 0 100-8 4 4 0 000 8 M22 20v-2a4 4 0 00-3-3.87",
  akun: "M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z",
  sistem: "M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h.01a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z",
  denda:
    "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6",
  keuangan:
    "M3.5 8.5A2.5 2.5 0 016 6h12a2.5 2.5 0 012.5 2.5v9A2.5 2.5 0 0118 20H6a2.5 2.5 0 01-2.5-2.5z M3.5 10h17 M16 14h1.6",
};

// Label bahasa Indonesia untuk setiap jenis jejak — dipakai di filter dan
// baris aktivitas agar tipe baru (denda/keuangan) tidak tampil sebagai kode.
const LABEL_JEJAK: Record<JenisJejak, string> = {
  masuk: "Masuk",
  pinjam: "Peminjaman",
  kembali: "Pengembalian",
  perpanjang: "Perpanjangan",
  buku: "Katalog",
  anggota: "Anggota",
  akun: "Akun",
  sistem: "Sistem",
  denda: "Denda",
  keuangan: "Keuangan",
};

// Enam warna kategori: hijau, biru, teal, ungu, merah, oranye (artefak).
const WARNA_KATEGORI = [
  "#1F9A64",
  "#2F6FE4",
  "#14A3B8",
  "#7A5AF8",
  "#D6455D",
  "#E08A3C",
];

// Waktu relatif singkat untuk feed aktivitas ("baru saja", "3 jam lalu", …).
function relatif(iso: string): string {
  const dtk = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (dtk < 60) return "baru saja";
  if (dtk < 3600) return `${Math.floor(dtk / 60)} mnt lalu`;
  if (dtk < 86400) return `${Math.floor(dtk / 3600)} jam lalu`;
  if (dtk < 604800) return `${Math.floor(dtk / 86400)} hari lalu`;
  return tanggalPanjang(iso.slice(0, 10));
}

function sapaan(): string {
  const jam = new Date().getHours();
  if (jam < 11) return "Selamat pagi";
  if (jam < 15) return "Selamat siang";
  if (jam < 18) return "Selamat sore";
  return "Selamat malam";
}

export default function DashboardAdminPage() {
  const { buku, anggota, peminjaman, siap } = useLibrary();
  const { cariBuku, cariAnggota } = useHelper();
  const sistem = useSistem();
  const { sedangMasuk } = useAuth();
  // useSyncExternalStore: aman dipanggil sebelum early return (server selalu []).
  const jejak = useJejak();
  // Rentang grafik tren: 6 bulan terakhir (default) atau 12 bulan.
  const [rentangTren, setRentangTren] = useState<6 | 12>(6);
  const [filterJejak, setFilterJejak] = useState<"Semua" | JenisJejak>(
    "Semua",
  );

  if (!siap) {
    return <div className="p-6 text-[var(--muted)]">Memuat data…</div>;
  }

  const dipinjam = peminjaman.filter((p) => p.status === "Dipinjam");
  // Pengajuan mandiri & pengembalian yang belum diverifikasi tetap terlihat
  // di dashboard lewat keterangan kartu, walau belum berstatus "Dipinjam".
  const menunggu = peminjaman.filter(
    (p) =>
      p.status === "Menunggu Konfirmasi" ||
      p.status === "Menunggu Verifikasi Pengembalian",
  ).length;
  const terlambat = dipinjam.filter((p) => hariTerlambat(p.tanggalKembali) > 0);
  const totalStok = buku.reduce((s, b) => s + b.stok, 0);
  const totalDendaBelum = terlambat.reduce(
    (s, p) => s + hariTerlambat(p.tanggalKembali) * sistem.dendaPerHari,
    0,
  );

  // Buku paling sering dipinjam.
  const hitung: Record<string, number> = {};
  peminjaman.forEach((p) => {
    hitung[p.bukuId] = (hitung[p.bukuId] || 0) + 1;
  });
  const populer = Object.entries(hitung)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, n]) => ({ buku: cariBuku(id), n }))
    .filter((x) => x.buku);

  const pinjamanTerbaru = peminjaman
    .slice()
    .sort((a, b) => (a.tanggalPinjam < b.tanggalPinjam ? 1 : -1))
    .slice(0, 6);

  // Tren peminjaman 6 bulan terakhir (dihitung dari tanggal pinjam).
  const tren: { label: string; jumlah: number; kini: boolean }[] = [];
  for (let i = rentangTren - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    const kunci = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    tren.push({
      label: d.toLocaleDateString("id-ID", { month: "short" }),
      jumlah: peminjaman.filter((p) => p.tanggalPinjam.slice(0, 7) === kunci).length,
      kini: i === 0,
    });
  }

  // Distribusi judul per kategori (batang horizontal, seperti artefak).
  const perKategori = Object.entries(
    buku.reduce<Record<string, number>>((acc, b) => {
      acc[b.kategori] = (acc[b.kategori] ?? 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const totalJudul = buku.length || 1;

  // Filter diterapkan ke seluruh jejak yang dimuat, bukan hanya enam yang
  // tampil, supaya entri keuangan lama tetap bisa ditemukan lewat filter.
  const jejakTersaring =
    filterJejak === "Semua"
      ? jejak
      : jejak.filter((j) => j.jenis === filterJejak);
  const jejakTerkini = jejakTersaring.slice(0, 6);
  const namaDepan = (sedangMasuk?.nama ?? "Pengguna").split(" ")[0];

  return (
    <div className="space-y-4">
      {/* Sapaan + judul + tanggal, mengikuti kepala halaman artefak. */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <span className="pk-greet">
            <i aria-hidden />
            {sapaan()}, {namaDepan}
          </span>
          <h1 className="pk-h1">Ringkasan Operasional</h1>
          <p className="pk-lead">
            Pantau peminjaman, tunggakan, dan aktivitas {sistem.nama} hari ini.
          </p>
        </div>
        <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-[13px] font-semibold text-[var(--muted)]">
          {new Date().toLocaleDateString("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </span>
      </div>

      {/* Peringatan jatuh tempo — muncul hanya bila ada tunggakan. */}
      {terlambat.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 rounded-[22px] bg-[linear-gradient(100deg,var(--nada-rose-bg),var(--surface)_140%)] px-5 py-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-[var(--surface)] text-[var(--nada-rose-ink)]">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
            </svg>
          </span>
          <div className="min-w-[14rem] flex-1">
            <div className="text-[15px] font-bold text-[var(--nada-rose-ink)]">
              {terlambat.length} peminjaman melewati jatuh tempo
            </div>
            <div className="text-[13px] text-[var(--nada-rose-ink)] opacity-90">
              Potensi denda {rupiah(totalDendaBelum)} — tagih saat pengembalian
              lewat menu Peminjaman.
            </div>
          </div>
          <Link href="/sirkulasi" className="tombol-pinjam shrink-0">
            Buka Peminjaman
            <span className="tombol-pinjam-lencana" aria-hidden>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 12h15M13 6l6 6-6 6" />
              </svg>
            </span>
          </Link>
        </div>
      )}

      {/* Kartu statistik */}
      <NaikBertahap className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Judul Buku"
          value={buku.length}
          sub={`${totalStok} eksemplar`}
          nada="green"
          ikon="M4 19.5A2.5 2.5 0 016.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"
        />
        <KpiCard
          label="Anggota Terdaftar"
          value={anggota.length}
          sub={`${anggota.filter((a) => a.aktif).length} aktif`}
          nada="blue"
          ikon="M16 20v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2 M9 10a4 4 0 100-8 4 4 0 000 8 M22 20v-2a4 4 0 00-3-3.87"
        />
        <KpiCard
          label="Sedang Dipinjam"
          value={dipinjam.length}
          sub={
            menunggu > 0 ? `${menunggu} menunggu tindakan` : "belum kembali"
          }
          nada="amber"
          ikon="M4 8h13l-3-3M20 16H7l3 3"
        />
        <KpiCard
          label="Terlambat"
          value={terlambat.length}
          sub={rupiah(totalDendaBelum)}
          nada="red"
          ikon="M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"
        />
      </NaikBertahap>

      {/* Tren peminjaman + aktivitas terkini */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <div className="kartu-putih px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--brand-soft)] text-[var(--brand-ink)]">
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M3 17l6-6 4 4 8-8" />
                  <path d="M15 7h6v6" />
                </svg>
              </span>
              <h2 className="text-[17px] font-extrabold">Tren Peminjaman</h2>
            </div>

            <div className="pil-trek inline-flex rounded-full">
              {([6, 12] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRentangTren(n)}
                  aria-pressed={rentangTren === n}
                  className={`rounded-full px-4 py-2 text-[12px] font-bold transition-colors ${
                    rentangTren === n
                      ? "pil-trek-aktif"
                      : "pil-trek-idle hover:text-[var(--brand-ink)]"
                  }`}
                >
                  {n === 6 ? "6 bulan terakhir" : "Tahun ini"}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            {tren.every((t) => t.jumlah === 0) ? (
              <p className="py-8 text-center text-[13px] text-[var(--muted)]">
                Belum ada peminjaman pada periode ini.
              </p>
            ) : (
              <GrafikTren
                data={tren.map((t) => ({ label: t.label, pinjam: t.jumlah }))}
              />
            )}
          </div>
        </div>

        <div className="kartu-putih px-5 py-5">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-extrabold">Aktivitas Terkini</h2>
            <div className="flex items-center gap-2">
              <select
                value={filterJejak}
                onChange={(e) =>
                  setFilterJejak(e.target.value as "Semua" | JenisJejak)
                }
                aria-label="Filter jenis aktivitas"
                className="min-h-8 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] px-3 text-[11.5px] font-semibold text-[var(--foreground)] outline-none focus:border-[var(--brand-solid)]"
              >
                <option value="Semua">Semua jenis</option>
                {(Object.keys(LABEL_JEJAK) as JenisJejak[]).map((jenis) => (
                  <option key={jenis} value={jenis}>
                    {LABEL_JEJAK[jenis]}
                  </option>
                ))}
              </select>
              <span className="rounded-full bg-[var(--surface-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--muted)]">
                {jejakTersaring.length} jejak
              </span>
            </div>
          </div>

          {jejakTerkini.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-[14px] bg-[var(--brand-soft)] text-[var(--brand-ink)]">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <circle cx="12" cy="12" r="8.5" />
                  <path d="M12 7.5V12l3 1.8" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-bold">
                  {filterJejak === "Semua"
                    ? "Belum ada aktivitas"
                    : `Belum ada aktivitas ${LABEL_JEJAK[filterJejak]}`}
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--muted)]">
                  {filterJejak === "Semua"
                    ? "Aksi seperti pinjam, kembali, atau simpan pengaturan akan tercatat di sini."
                    : "Coba pilih jenis lain atau tampilkan semua jenis."}
                </p>
              </div>
            </div>
          ) : (
            <div>
              {jejakTerkini.map((j) => (
                <div
                  key={j.id}
                  className="flex items-center gap-3 border-b border-[var(--border)] py-3 last:border-b-0"
                >
                  <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-ink)]">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d={IKON_JEJAK[j.jenis] ?? IKON_JEJAK.sistem} />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold">
                      {j.aksi}
                      <span className="font-normal text-[var(--muted)]">
                        {" "}
                        — {j.objek}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[12px] text-[var(--muted)]">
                      {j.aktor} ({j.peran}) · {LABEL_JEJAK[j.jenis] ?? j.jenis}{" "}
                      · {relatif(j.waktu)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        {/* Peminjaman terbaru */}
        <div className="kartu-putih overflow-hidden pt-5">
          <div className="flex items-center justify-between gap-3 px-5 pb-3 sm:px-6">
            <h2 className="text-[17px] font-extrabold">Peminjaman Terbaru</h2>
            <Link
              href="/sirkulasi"
              className="text-[13px] font-bold text-[var(--brand-ink)] hover:underline"
            >
              Lihat semua →
            </Link>
          </div>

          {pinjamanTerbaru.length === 0 ? (
            <div className="px-5 pb-5">
              <EmptyState
                pesan="Belum ada peminjaman"
                sub="Mulai dari halaman Peminjaman & Pengembalian."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="pk-tbl">
                <thead>
                  <tr>
                    <th className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">Buku</th>
                    <th className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">Anggota</th>
                    <th className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">Jatuh Tempo</th>
                    <th className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pinjamanTerbaru.map((p) => {
                    const b = cariBuku(p.bukuId);
                    const a = cariAnggota(p.anggotaId);
                    const telat = hariTerlambat(p.tanggalKembali);
                    const sb = statusBadge(p.status, telat);
                    return (
                      <tr key={p.id}>
                        <td className="max-w-[240px] truncate font-semibold">
                          {b?.judul ?? "-"}
                        </td>
                        <td className="text-[var(--muted)]">{a?.nama ?? "—"}</td>
                        <td className="text-[var(--muted)]">
                          {tanggalPanjang(p.tanggalKembali)}
                        </td>
                        <td>
                          <Pil tone={sb.tone}>{sb.label}</Pil>
                        </td>
                        <td className="text-right">
                          {p.status === "Dipinjam" && (
                            <Link
                              href="/sirkulasi"
                              className="inline-flex rounded-full bg-[var(--nada-green-bg)] px-3.5 py-1.5 text-[12px] font-bold text-[var(--nada-green-ink)] transition hover:brightness-95"
                            >
                              Kembalikan
                            </Link>
                          )}
                          {(p.status === "Menunggu Konfirmasi" ||
                            p.status ===
                              "Menunggu Verifikasi Pengembalian") && (
                            <Link
                              href="/sirkulasi"
                              className="inline-flex rounded-full bg-[var(--nada-sky-bg)] px-3.5 py-1.5 text-[12px] font-bold text-[var(--nada-sky-ink)] transition hover:brightness-95"
                            >
                              {p.status === "Menunggu Konfirmasi"
                                ? "Konfirmasi"
                                : "Verifikasi"}
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="h-2" />
        </div>

        {/* Kolom kanan: buku populer + distribusi kategori */}
        <div className="flex flex-col gap-4">
          <div className="kartu-putih px-5 py-5">
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <h2 className="text-[17px] font-extrabold">Buku Populer</h2>
              <Link
                href="/katalog"
                className="text-[13px] font-bold text-[var(--brand-ink)] hover:underline"
              >
                Katalog →
              </Link>
            </div>

            {populer.length === 0 ? (
              <p className="py-4 text-[13px] text-[var(--muted)]">
                Belum ada data peminjaman.
              </p>
            ) : (
              populer.map(({ buku: b, n }, i) => (
                <div
                  key={b!.id}
                  className="flex items-center gap-3 border-b border-[var(--border)] py-3 last:border-b-0"
                >
                  <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-[var(--brand-soft)] text-[13px] font-extrabold text-[var(--brand-ink)]">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">
                    {b!.judul}
                  </span>
                  <span className="inline-flex shrink-0 rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--brand-ink)]">
                    {n}x
                  </span>
                </div>
              ))
            )}
          </div>

          {/* Distribusi kategori (batang) */}
          <div className="kartu-putih px-5 py-5">
            <div className="mb-2.5 flex items-center justify-between gap-3">
              <h2 className="text-[17px] font-extrabold">Distribusi Kategori</h2>
              <span className="rounded-full bg-[var(--surface-soft)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                {buku.length} judul
              </span>
            </div>

            {perKategori.length === 0 ? (
              <p className="py-4 text-[13px] text-[var(--muted)]">
                Belum ada buku di katalog.
              </p>
            ) : (
              perKategori.map(([nama, n], i) => {
                const warna = WARNA_KATEGORI[i % WARNA_KATEGORI.length];
                const persen = Math.round((n / totalJudul) * 100);
                return (
                  <div key={nama} className="flex items-center gap-3 py-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: warna }}
                    />
                    <span className="w-[84px] shrink-0 truncate text-[13px] font-semibold">
                      {nama}
                    </span>
                    <span className="h-1.5 flex-1 rounded-full bg-[var(--surface-soft)]">
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${Math.max(6, persen)}%`,
                          background: warna,
                        }}
                      />
                    </span>
                    <span className="w-[62px] shrink-0 text-right text-[13px] text-[var(--muted)]">
                      {n} · {persen}%
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
