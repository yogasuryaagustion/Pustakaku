"use client";

import Link from "next/link";
import { INFO_PERAN, peranEfektif } from "@/lib/akses";
import { useAuth, useBoleh } from "@/lib/auth";
import { useSistem } from "@/lib/sistem";

// Panduan Petugas — pengganti /panel/bantuan (halaman bantuan anggota yang
// dihapus saat mode admin-only). Isinya murni statis. Rute ini dijaga izin
// `panel.bantuan` (RUTE_IZIN di src/lib/akses.ts), dan izin itu juga aktif
// untuk anggota — jadi halaman ini harus tetap ramah anggota: setiap tautan
// dan kartu operasional diperiksa izinnya sendiri, lalu disembunyikan bila
// izinnya tidak aktif. Tidak ada tautan yang berujung layar "Akses Ditolak".

type Langkah = {
  no: string;
  judul: string;
  isi: string;
  href?: string;
  label?: string;
  /** Izin yang harus aktif agar tautannya ditampilkan. */
  izin?: string;
};

const PERSIAPAN: Langkah[] = [
  {
    no: "01",
    judul: "Isi katalog",
    isi: "Masukkan judul buku beserta jumlah salinan fisik yang dimiliki. Satu judul dengan 3 salinan berarti 3 buku bisa dipinjam bersamaan.",
    href: "/katalog",
    label: "Buka Manajemen Buku",
  },
  {
    no: "02",
    judul: "Cetak label buku",
    isi: "Setiap salinan punya nomor inventaris. Cetak label QR atau Barcode 1D, tempel di buku fisik, lalu pindai label itu saat melayani peminjaman.",
    href: "/inventaris/label",
    label: "Cetak Label Buku",
    izin: "katalog.kelola",
  },
  {
    no: "03",
    judul: "Siapkan data anggota",
    isi: "Tambah anggota satu per satu atau biarkan mereka mendaftar sendiri. Setiap anggota mendapat nomor seperti AGT-0001 untuk dicetak di kartu.",
    href: "/anggota",
    label: "Buka Data Anggota",
    izin: "anggota.lihat",
  },
  {
    no: "04",
    judul: "Atur aturan pinjam",
    isi: "Tentukan lama pinjam (hari), batas judul per anggota, denda per hari, dan bentuk label bawaan. Cukup sekali, lalu tinjau tiap awal semester.",
    href: "/admin/pengaturan",
    label: "Buka Pengaturan",
    izin: "pengaturan.kelola",
  },
];

const HARIAN: {
  judul: string;
  isi: string;
  href: string;
  label: string;
  ikon: string;
  nada: "green" | "sky" | "amber" | "rose";
  /** Izin yang harus aktif agar kartunya dirender. */
  izin: string;
}[] = [
  {
    judul: "Catat kunjungan",
    isi: "Tempelkan kartu RFID, pindai barcode kartu, atau ketik nomor anggota di halaman Check-in. Nama anggota muncul sebagai konfirmasi.",
    href: "/kunjungan/checkin",
    label: "Ke Check-in",
    ikon: "M12 21s-7-4.5-7-10a7 7 0 0114 0c0 5.5-7 10-7 10z M12 11a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
    nada: "sky",
    // /kunjungan tidak punya izin rute sendiri (RUTE_TERBUKA), jadi dipakai
    // izin operasional terdekat: petugas yang boleh mencatat sirkulasi.
    izin: "sirkulasi.kelola",
  },
  {
    judul: "Layani peminjaman",
    isi: "Tekan Pinjam Buku, pindai kartu anggota lalu label buku, periksa Ringkasan, dan serahkan Bukti. Satu transaksi boleh berisi beberapa buku.",
    href: "/sirkulasi",
    label: "Ke Peminjaman",
    ikon: "M4 19.5A2.5 2.5 0 016.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z",
    nada: "green",
    izin: "sirkulasi.lihat",
  },
  {
    judul: "Terima pengembalian",
    isi: "Pindai nomor inventaris buku yang kembali, pilih kondisinya (layak, rusak, atau hilang), lalu simpan. Denda keterlambatan dihitung otomatis.",
    href: "/sirkulasi",
    label: "Ke Pengembalian",
    ikon: "M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15",
    nada: "amber",
    izin: "sirkulasi.lihat",
  },
  {
    judul: "Hitung fisik berkala",
    isi: "Pindai seluruh buku di rak per judul, simpan hasilnya, lalu Perbaiki Selisih hanya untuk salinan yang benar-benar hilang.",
    href: "/inventaris/opname",
    label: "Ke Hitung Fisik",
    ikon: "M9 11l3 3 8-8 M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h9",
    nada: "rose",
    izin: "katalog.kelola",
  },
];

const CATATAN = [
  "Jangan mengubah format nomor inventaris di tengah tahun ajaran — label yang sudah tercetak tidak akan cocok lagi.",
  "Jalankan Perbaiki Selisih hanya setelah rak benar-benar dihitung ulang; salinan rusak sengaja dibiarkan tercatat.",
  "Denda tercatat per pinjaman saat buku dikembalikan, dan anggota yang masih berutang tidak bisa meminjam lagi sampai lunas.",
  "Akun petugas tidak dibuat sendiri. Minta Super Admin membuatkannya di Kelola Akun, lalu ganti sandi saat masuk pertama.",
  "Pakai satu akun untuk satu petugas — jejak aktivitas jadi tidak berguna bila akun dipakai bersama.",
];

function IkonKartu({ path }: { path: string }) {
  return (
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
      <path d={path} />
    </svg>
  );
}

export default function PanduanPetugasPage() {
  const sistem = useSistem();
  const { sedangMasuk } = useAuth();
  // Label peran diambil dari katalog izin supaya anggota tidak pernah
  // tertulis "Admin".
  const peran = peranEfektif(sedangMasuk?.peran);

  // useBoleh adalah hook, jadi semuanya dipanggil di tingkat atas komponen;
  // filter/map di bawah hanya membaca peta hasilnya.
  const bolehPengaturan = useBoleh("pengaturan.kelola");
  const bolehAkun = useBoleh("akun.kelola");
  const bolehKelolaBuku = useBoleh("katalog.kelola");
  const bolehAnggota = useBoleh("anggota.lihat");
  const bolehSirkulasi = useBoleh("sirkulasi.lihat");
  const bolehSirkulasiKelola = useBoleh("sirkulasi.kelola");
  const bolehLaporan = useBoleh("laporan.lihat");

  const izinAktif: Record<string, boolean> = {
    "pengaturan.kelola": bolehPengaturan,
    "katalog.kelola": bolehKelolaBuku,
    "anggota.lihat": bolehAnggota,
    "sirkulasi.lihat": bolehSirkulasi,
    "sirkulasi.kelola": bolehSirkulasiKelola,
    "laporan.lihat": bolehLaporan,
  };
  const izinOn = (id?: string) => (id ? izinAktif[id] === true : true);

  // Langkah persiapan tetap tampil sebagai catatan, tetapi tautannya dilepas
  // bila izinnya belum aktif agar tidak menuju layar "Akses Ditolak".
  const persiapan = PERSIAPAN.map((l) =>
    izinOn(l.izin) ? l : { ...l, href: undefined, label: undefined },
  );
  // Kartu rutinitas harian yang izinnya tidak aktif tidak dirender sama sekali,
  // bukan sekadar tanpa tautan.
  const harian = HARIAN.filter((h) => izinOn(h.izin));

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-5">
      {/* Kepala halaman */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--sh-1)]">
        <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--brand-solid)]">
          Panduan Petugas
        </p>
        <h1 className="mt-1.5 text-[22px] font-extrabold leading-tight text-[var(--foreground)]">
          Cara memakai {sistem.nama} sehari-hari
        </h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-[var(--text-secondary)]">
          Ringkasan langkah kerja petugas perpustakaan: dari menyiapkan katalog
          sampai melayani peminjaman, menghitung fisik, dan membuat laporan.
          Tidak perlu pengetahuan teknis — setiap langkah menaut ke halaman
          yang dipakai.
        </p>
        {sedangMasuk && (
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-[var(--fill)] px-3 py-1 text-[11.5px] font-semibold text-[var(--text-secondary)]">
            <i className="h-1.5 w-1.5 rounded-full bg-[var(--brand-solid)]" />
            Anda masuk sebagai {INFO_PERAN[peran].label} ·{" "}
            {sedangMasuk.nama}
          </p>
        )}
      </section>

      {/* Persiapan sekali saja */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--sh-1)]">
        <h2 className="text-[15px] font-bold text-[var(--foreground)]">
          Persiapan sekali saja
        </h2>
        <p className="mt-1 text-[12px] text-[var(--muted)]">
          Lakukan berurutan saat perpustakaan baru mulai memakai aplikasi.
        </p>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2">
          {persiapan.map((l) => (
            <li
              key={l.no}
              className="flex gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] p-4"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[var(--brand-solid)] text-[12px] font-bold text-white">
                {l.no}
              </span>
              <div className="min-w-0">
                <h3 className="text-[13px] font-bold text-[var(--foreground)]">
                  {l.judul}
                </h3>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                  {l.isi}
                </p>
                {l.href && l.label && (
                  <Link
                    href={l.href}
                    className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-bold text-[var(--brand-solid)] hover:underline"
                  >
                    {l.label}
                    <span aria-hidden>→</span>
                  </Link>
                )}
                {l.izin && !izinOn(l.izin) && (
                  <p className="mt-2 text-[11px] font-semibold text-[var(--muted)]">
                    Butuh izin yang belum aktif untuk peran Anda.
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Rutinitas harian — hanya kartu yang izinnya aktif */}
      {harian.length > 0 && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--sh-1)]">
          <h2 className="text-[15px] font-bold text-[var(--foreground)]">
            Rutinitas harian
          </h2>
          <p className="mt-1 text-[12px] text-[var(--muted)]">
            Pekerjaan yang paling sering dibuka petugas.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {harian.map((h) => (
              <Link
                key={h.judul}
                href={h.href}
                className="group flex gap-3 rounded-xl border border-[var(--border)] p-4 transition-colors hover:border-[var(--brand-solid)] hover:bg-[var(--surface-soft)]"
              >
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]"
                  style={{
                    background: `var(--nada-${h.nada}-bg)`,
                    color: `var(--nada-${h.nada}-ink)`,
                  }}
                >
                  <IkonKartu path={h.ikon} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-[13px] font-bold text-[var(--foreground)] group-hover:text-[var(--brand-ink)]">
                    {h.judul}
                  </h3>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                    {h.isi}
                  </p>
                  <span className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-bold text-[var(--brand-solid)]">
                    {h.label}
                    <span aria-hidden>→</span>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* Catatan penting */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--sh-1)]">
          <h2 className="text-[15px] font-bold text-[var(--foreground)]">
            Yang sebaiknya tidak dilakukan
          </h2>
          <ul className="mt-3 space-y-2.5">
            {CATATAN.map((c) => (
              <li
                key={c}
                className="flex gap-2.5 text-[12px] leading-relaxed text-[var(--text-secondary)]"
              >
                <span
                  aria-hidden
                  className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--brand-solid)]"
                />
                {c}
              </li>
            ))}
          </ul>
        </section>

        {/* Tautan lanjutan — hanya yang izinnya aktif */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--sh-1)]">
          <h2 className="text-[15px] font-bold text-[var(--foreground)]">
            Halaman lanjutan
          </h2>
          <p className="mt-1 text-[12px] text-[var(--muted)]">
            Muncul sesuai izin peran Anda.
          </p>
          <div className="mt-3 space-y-2">
            {bolehLaporan && (
              <Link
                href="/laporan"
                className="flex items-center justify-between rounded-xl bg-[var(--fill)] px-3.5 py-2.5 text-[12.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-soft)]"
              >
                Laporan & cetak PDF <span aria-hidden>→</span>
              </Link>
            )}
            <Link
              href="/panel/profil"
              className="flex items-center justify-between rounded-xl bg-[var(--fill)] px-3.5 py-2.5 text-[12.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-soft)]"
            >
              Profil & ganti sandi <span aria-hidden>→</span>
            </Link>
            {bolehPengaturan && (
              <Link
                href="/admin/pengaturan"
                className="flex items-center justify-between rounded-xl bg-[var(--fill)] px-3.5 py-2.5 text-[12.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-soft)]"
              >
                Pengaturan sistem <span aria-hidden>→</span>
              </Link>
            )}
            {bolehAkun && (
              <Link
                href="/admin/akun"
                className="flex items-center justify-between rounded-xl bg-[var(--fill)] px-3.5 py-2.5 text-[12.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-soft)]"
              >
                Kelola akun petugas <span aria-hidden>→</span>
              </Link>
            )}
            {peran === "superadmin" && (
              <Link
                href="/admin/akses"
                className="flex items-center justify-between rounded-xl bg-[var(--fill)] px-3.5 py-2.5 text-[12.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-soft)]"
              >
                Hak akses pengguna <span aria-hidden>→</span>
              </Link>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
