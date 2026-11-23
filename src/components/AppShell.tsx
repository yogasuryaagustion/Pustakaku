"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LibraryProvider, useLibrary } from "@/lib/library-context";
import { AuthProvider, useAuth, type Peran } from "@/lib/auth";
import {
  bolehRute,
  DAFTAR_IZIN,
  INFO_PERAN,
  cekIzin,
  cariIzinRute,
  cariPeranRute,
  peranEfektif,
  RUTE_TERBUKA,
  tujuanRumah,
  type PeranAkses,
} from "@/lib/akses";
import { useSistem } from "@/lib/sistem";
import { ToastProvider } from "@/components/toast";
import { Avatar } from "@/components/ui";
import { LogoMerek } from "@/components/LogoMerek";
import { PanelLeftClose } from "@/components/animate-ui/icons/panel-left-close";
import { Moon, Sun } from "lucide-react";
import { langgananTema, temaAktif, terapkanTema, type Tema } from "@/lib/tema";
import { useKebijakan } from "@/lib/kebijakan";
import GulirLembut from "@/components/GulirLembut";
// Pemetaan rute → izin, matriks peran, dan tujuan rumah semuanya mengikuti
// kebijakan di src/lib/akses.ts — mengubahnya lewat /admin/akses langsung
// menutup/membuka halaman, tombol, dan mutasi tanpa menyentuh kode.

// Judul sub-halaman yang tidak punya entri menu sendiri (menu menunjuk induk).
// Tanpa peta ini, header & judul tab jatuh ke tagline perpustakaan.
// Judul memakai bahasa sehari-hari, bukan istilah pustakawan (opname,
// eksemplar, rekonsiliasi) supaya staf baru tetap tahu halaman apa ini.
const JUDUL_SUB: Record<string, string> = {
  // Halaman inventaris tidak lagi punya menu sendiri (digabung ke Katalog),
  // tetapi judul header tetap perlu nama yang jelas saat dibuka langsung.
  "/inventaris": "Inventaris Buku",
  "/inventaris/eksemplar": "Daftar Salinan Buku",
  "/inventaris/opname": "Hitung Fisik Buku",
  "/inventaris/rekonsiliasi": "Perbaiki Selisih Stok",
  "/inventaris/riwayat": "Riwayat Hitung Fisik",
  "/inventaris/label": "Cetak Label Buku",
  // Kunjungan kini tab di Laporan; judul header tetap jelas saat URL langsung.
  "/kunjungan": "Kunjungan & Presensi",
};

const NAV: {
  href: string;
  label: string;
  /** Label khusus staf (admin/superadmin); anggota tetap melihat `label`. */
  labelAdmin?: string;
  icon: string;
  izin?: string;
  /** Label grup khusus tampilan anggota (default: grup). */
  grupUser?: string;
  /** Filter menu per peran — di luar matriks izin (mis. item panel anggota). */
  hanyaPeran?: PeranAkses[];
  grup: string;
}[] = [
  // Urutan grup ditentukan URUTAN_GRUP di bawah; grup tanpa izin terpenuhi
  // otomatis disembunyikan.
  {
    grup: "Menu Utama",
    href: "/panel",
    label: "Beranda",
    icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10",
    izin: "panel.lihat",
  },
  {
    grup: "Ringkasan",
    href: "/dashboard",
    label: "Dashboard",
    icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10",
    izin: "dashboard.lihat",
  },
  {
    grup: "Manajemen Buku",
    grupUser: "Menu Utama",
    href: "/katalog",
    label: "Katalog Buku",
    // Staf mengelola katalog sekaligus inventaris lewat tab di halaman ini,
    // jadi menunya digabung menjadi satu. Anggota tetap melihat "Katalog Buku".
    labelAdmin: "Katalog & Inventaris",
    icon: "M4 5a2 2 0 012-2h9l5 5v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5z M14 3v5h5",
    izin: "katalog.lihat",
  },
  {
    grup: "Menu Utama",
    href: "/panel/pinjaman",
    label: "Peminjaman Saya",
    icon: "M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01",
    izin: "panel.pinjaman",
  },
  // Riwayat peminjaman anggota — tab "Riwayat" dari halaman pinjaman yang
  // dijadikan halaman sendiri sesuai menu panel anggota.

  {
    grup: "Menu Utama",
    href: "/anggota/kartu",
    label: "Kartu Anggota",
    icon: "M2 7h20M4 5h16a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V7a2 2 0 012-2z M6 15h4",
    izin: "kartu.lihat",
    hanyaPeran: ["user"],
  },
  {
    grup: "Layanan",
    href: "/sirkulasi",
    label: "Peminjaman & Pengembalian",
    icon: "M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15",
    izin: "sirkulasi.lihat",
  },
  {
    grup: "Layanan",
    href: "/anggota",
    label: "Data Anggota",
    icon: "M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2 M9 11a4 4 0 100-8 4 4 0 000 8 M22 21v-2a4 4 0 00-3-3.87 M16 3.13a4 4 0 010 7.75",
    izin: "anggota.lihat",
  },
  // Analitik: satu menu Laporan. Kunjungan & Presensi kini menjadi tab di
  // dalamnya (halaman /kunjungan tetap bisa dibuka lewat URL), mengikuti pola
  // penggabungan Katalog & Inventaris.
  {
    grup: "Analitik",
    href: "/laporan",
    label: "Laporan",
    icon: "M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6 M16 13H8 M16 17H8 M10 9H8",
    izin: "laporan.lihat",
  },
  // Kontrol Akses: dijaga gerbang peran Super Admin (RUTE_PERAN di lib/akses.ts),
  // bukan izin matriks — karena itu tanpa prop `izin`, cukup hanyaPeran.
  {
    grup: "Sistem",
    href: "/admin/akses",
    label: "Hak Akses Pengguna",
    icon: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z M9 12l2 2 4-4",
    hanyaPeran: ["superadmin"],
  },
  {
    grup: "Sistem",
    href: "/admin/pengaturan",
    label: "Pengaturan",
    icon: "M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h.01a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z",
    izin: "pengaturan.kelola",
  },
  {
    grup: "Sistem",
    href: "/admin/integrasi",
    label: "Integrasi OnCard",
    icon: "M4 4h16v16H4z M4 9h16 M9 9v11 M13 13h4 M13 16h4",
    izin: "integrasi.kelola",
  },
  // CATATAN: "Migrasi Data" (/admin/migrasi) sengaja TIDAK dimasukkan ke NAV —
  // disembunyikan dari sidebar & navigasi mobile, tetapi tetap bisa dibuka lewat URL:
  //   * /admin/migrasi dijaga gerbang peran Super Admin (RUTE_PERAN);
  //
  // Monitoring Kunjungan (/kunjungan) ikut NAV di atas sebagai halaman panel:
  // rutenya dijaga izin laporan.lihat (RUTE_IZIN di src/lib/akses.ts) dan tampil
  // dengan sidebar yang sama seperti halaman admin lainnya.
  {
    grup: "Menu Utama",
    href: "/panel/profil",
    label: "Profil Saya",
    icon: "M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2 M9 11a4 4 0 100-8 4 4 0 000 8z M19 16m-2 0a2 2 0 104 0a2 2 0 10-4 0 M19 12.5v1 M19 18.5v1 M15.5 16h1 M21.5 16h1",
    izin: "panel.profil",
    hanyaPeran: ["user"],
  },
  {
    grup: "Layanan",
    href: "/panel/bantuan",
    label: "Bantuan",
    icon: "M12 22a10 10 0 100-20 10 10 0 000 20z M12 16v-4 M12 8h.01",
    izin: "panel.bantuan",
    hanyaPeran: ["user"],
  },
];

// Urutan grup di sidebar. Grup yang belum terdaftar (mis. menu baru) tetap
// tampil di urutan terakhir agar tidak pernah hilang dari navigasi.
const URUTAN_GRUP = [
  "Menu Utama",
  "Ringkasan",
  "Manajemen Buku",
  "Layanan",
  "Analitik",
  "Sistem",
] as const;

function Logo() {
  // Logo sidebar dipakai bersama halaman masuk/daftar (lihat LogoMerek).
  return <LogoMerek />;
}

function NavItem({
  href,
  label,
  icon,
  active,
  collapsed = false,
}: {
  href: string;
  label: string;
  icon: string;
  active: boolean;
  collapsed?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      className={`
        group relative flex min-h-[44px] items-center rounded-[14px]
        transition-[background-color,box-shadow,transform] duration-200 ease-out
        active:scale-[0.99]
        ${collapsed ? "justify-center px-2" : "gap-3 px-3.5"}
        ${
          active
            ? "text-white shadow-[0_12px_24px_-10px_rgba(31,154,100,0.65)]"
            : "text-[var(--text-secondary)] hover:bg-[var(--surface-soft)] hover:text-[var(--foreground)]"
        }
      `}
      style={
        active
          ? {
              backgroundImage:
                "linear-gradient(180deg, var(--navon1), var(--navon2))",
            }
          : undefined
      }
    >
      {/* Area ikon */}
      <span
        className={`
          grid h-6 w-6 shrink-0 place-items-center
          transition-colors duration-200
          ${active ? "text-white" : "text-current"}
        `}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={icon} />
        </svg>
      </span>

      {/* Label menu */}
      {!collapsed && (
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold leading-tight">
          {label}
        </span>
      )}

      {/* Penanda menu aktif */}
      {!collapsed && active && (
        <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />
      )}
    </Link>
  );
}

function Sidebar({
  peran,
  collapsed,
  onToggle,
}: {
  peran: PeranAkses;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const pathname = usePathname();
  const kebijakan = useKebijakan();
  const { sedangMasuk } = useAuth();
  const { anggota } = useLibrary();

  const kartu = sedangMasuk
    ? (anggota.find((a) => a.id === sedangMasuk.anggotaId) ??
      anggota.find(
        (a) => a.email.toLowerCase() === sedangMasuk.email.toLowerCase(),
      ))
    : undefined;

  const items = NAV.filter(
    (n) =>
      (!n.izin || cekIzin(kebijakan, peran, n.izin)) &&
      (!n.hanyaPeran || n.hanyaPeran.includes(peran)),
  );
  const labelGrup = (n: (typeof NAV)[number]) =>
    peran === "user" && n.grupUser ? n.grupUser : n.grup;
  const labelItem = (n: (typeof NAV)[number]) =>
    peran !== "user" && n.labelAdmin ? n.labelAdmin : n.label;

  // Urutan grup eksplisit: perubahan urutan NAV tidak boleh mengacak sidebar.
  const grupTampil = Array.from(new Set(items.map(labelGrup))).sort((a, b) => {
    const posisi = (nama: string) => {
      const i = URUTAN_GRUP.indexOf(nama as (typeof URUTAN_GRUP)[number]);
      return i === -1 ? URUTAN_GRUP.length : i;
    };
    return posisi(a) - posisi(b);
  });

  // Sidebar mengikuti rancangan: satu permukaan datar penuh tinggi dengan
  // garis pemisah tipis, bukan panel kaca mengambang.
  return (
    <aside
      className={`pk-kaca-sidebar flex h-full shrink-0 flex-col overflow-hidden rounded-[26px] border transition-[width] duration-300 ${
        collapsed ? "w-[88px]" : "w-[240px]"
      }`}
    >
      {/* HEADER LOGO DAN TOGGLE SIDEBAR */}
      <div
        className={`flex h-20 shrink-0 items-center border-b border-[var(--border)] ${
          collapsed ? "justify-center gap-1 px-2" : "justify-between gap-2 px-4"
        }`}
      >
        <div className="min-w-0 flex-1">
          <Logo />
        </div>

        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
          aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.625rem] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-soft)] hover:text-[var(--brand-ink)]"
        >
          <PanelLeftClose
            size={21}
            className={`transition-transform duration-300 ${
              collapsed ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      {/* MENU NAVIGASI */}
      {/* data-lenis-prevent: roda mouse di atas sidebar menggulir sidebar,
          bukan halaman di belakangnya. */}
      <div
        data-lenis-prevent
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {grupTampil.map((g) => (
          <div key={g}>
            {!collapsed && (
              <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)] opacity-80">
                {g}
              </div>
            )}

            <nav aria-label={g} className="space-y-1.5">
              {items
                .filter((n) => labelGrup(n) === g)
                .map((n) => (
                  <div key={n.href} title={collapsed ? labelItem(n) : undefined}>
                    <NavItem
                      href={n.href}
                      label={labelItem(n)}
                      icon={n.icon}
                      collapsed={collapsed}
                      active={
                        pathname === n.href ||
                        (n.href !== "/panel" &&
                          n.href !== "/dashboard" &&
                          pathname.startsWith(n.href + "/")) ||
                        // Inventaris kini bagian dari menu Katalog & Inventaris.
                        (n.href === "/katalog" &&
                          pathname.startsWith("/inventaris")) ||
                        // Kunjungan kini bagian dari menu Laporan.
                        (n.href === "/laporan" &&
                          pathname.startsWith("/kunjungan"))
                      }
                    />
                  </div>
                ))}
            </nav>
          </div>
        ))}

        {items.length === 0 && !collapsed && (
          <p className="px-3 py-2 text-xs text-[var(--text-secondary)]">
            Tidak ada menu yang diizinkan untuk peran Anda.
          </p>
        )}
      </div>

      {/* FOOTER SIDEBAR */}
      {peran === "user" ? (
        <div
          className={`mt-auto flex items-center gap-3 border-t border-[var(--border)] px-3 pb-5 pt-3 ${
            collapsed ? "justify-center" : ""
          }`}
          title={collapsed ? (sedangMasuk?.nama ?? "Anggota") : undefined}
        >
          <Avatar
            nama={sedangMasuk?.nama ?? "Anggota"}
            foto={kartu?.foto}
            className="h-10 w-10 shrink-0 rounded-xl text-sm"
          />

          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <div className="text-[10px] text-[var(--text-secondary)]">
                Selamat datang,
              </div>
              <div className="truncate text-sm font-bold text-[var(--navy)]">
                {sedangMasuk?.nama ?? "Anggota"}
              </div>
              <div className="mt-1 text-[10px] font-medium text-[var(--brand-dark)]">
                Anggota
              </div>
            </div>
          )}
        </div>
      ) : (
        <div
          className={`mt-auto border-t border-[var(--border)] px-4 pb-6 pt-4 ${
            collapsed ? "flex justify-center" : ""
          }`}
          title={collapsed ? "Basis Data" : undefined}
        >
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--navy)]">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>

            {!collapsed && "Basis Data"}
          </div>

          {!collapsed && (
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Katalog dan transaksi dikelola melalui database aplikasi.
            </p>
          )}
        </div>
      )}
    </aside>
  );
}

// Pintasan berikon di header: ubin bergradasi dengan label kecil di bawahnya
// (Upgrade, Panduan). Disembunyikan di layar sempit agar header tetap ringkas.
function PintasanIkon({
  href,
  label,
  ikon,
  gradien,
}: {
  href: string;
  label: string;
  ikon: string;
  gradien: string;
}) {
  return (
    <Link
      href={href}
      title={label}
      className="hidden flex-col items-center gap-1 rounded-2xl px-1.5 py-1 transition-colors hover:bg-[var(--surface-soft)] sm:flex"
    >
      <span
        aria-hidden
        className="grid h-9 w-9 place-items-center rounded-[11px] text-white shadow-[0_10px_18px_-12px_rgba(14,42,32,0.75)]"
        style={{ backgroundImage: gradien }}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={ikon} />
        </svg>
      </span>
      <span className="text-[10px] font-semibold leading-none text-[var(--text-secondary)]">
        {label}
      </span>
    </Link>
  );
}

// "Switch Apps": pil putih berisi ubin empat titik hijau; membuka daftar
// menu utama yang boleh dibuka peran ini.
function SwitchApps({
  daftar,
}: {
  daftar: { href: string; label: string }[];
}) {
  const [buka, setBuka] = useState(false);

  return (
    <div className="relative hidden md:block">
      <button
        type="button"
        onClick={() => setBuka((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={buka}
        className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1.5 pl-1.5 pr-2.5 shadow-[var(--sh-1)] transition-colors hover:bg-[var(--surface-soft)]"
      >
        <span
          aria-hidden
          className="grid h-7 w-7 place-items-center rounded-[8px] bg-[linear-gradient(160deg,#3CCB86,#1F9A64)] text-white"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
            <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
            <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
            <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
            <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
          </svg>
        </span>
        <span className="text-[12.5px] font-bold text-[var(--foreground)]">
          Switch Apps
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className={`text-[var(--muted)] transition-transform ${buka ? "rotate-180" : ""}`}
          aria-hidden
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {buka && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] py-1.5 shadow-[var(--sh-3)]"
        >
          <div className="px-3.5 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Pindah halaman
          </div>
          {daftar.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              role="menuitem"
              onClick={() => setBuka(false)}
              className="block px-3.5 py-2 text-sm text-[var(--foreground)] hover:bg-[var(--fill)]"
            >
              {n.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function AkunMenu({ peran }: { peran: Peran }) {
  const { sedangMasuk, keluar } = useAuth();
  const { anggota } = useLibrary();
  const sistem = useSistem();
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  // Pilihan tema pindah ke menu akun agar deret aksi header tetap ringkas.
  // useSyncExternalStore membaca atribut yang sudah dipasang script pra-paint.
  const tema = useSyncExternalStore<Tema>(
    langgananTema,
    temaAktif,
    () => "light",
  );
  const gelap = tema === "dark";
  if (!sedangMasuk) return null;
  // Kartu anggota sesi ini — foto profil tampil di chip akun.
  const kartu =
    anggota.find((a) => a.id === sedangMasuk.anggotaId) ??
    anggota.find(
      (a) => a.email.toLowerCase() === sedangMasuk.email.toLowerCase(),
    );
  // Halaman profil dijaga `hanyaPeran: ["user"]` (src/lib/akses.ts), jadi
  // tautan Profil hanya untuk anggota — staf tidak dikirim ke layar tolak.
  const bisaProfil = peran === "user";

  const keprofil = () => {
    setBuka(false);
    router.push("/panel/profil");
  };
  const keluarsekarang = () => {
    setBuka(false);
    keluar();
    router.replace("/");
  };

  // Satu bentuk chip akun untuk semua peran (anggota, Admin, Super Admin):
  // avatar + nama + peran, membuka menu tarik-turun berisi Profil (anggota)
  // dan Keluar (semua peran).
  return (
    <div className="relative">
      <button
        className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1 pl-1 pr-2 shadow-[var(--sh-1)] transition-colors hover:bg-[var(--surface-soft)]"
        onClick={() => setBuka((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={buka}
        title={`Akun ${sedangMasuk.nama} — ${INFO_PERAN[peran].label}`}
      >
        <Avatar
          nama={sedangMasuk.nama}
          foto={kartu?.foto}
          className="h-9 w-9 rounded-full text-[13px]"
        />
        <span className="hidden leading-tight text-left sm:block">
          <span className="block max-w-[8.5rem] truncate text-[12.5px] font-bold text-[var(--foreground)]">
            {sedangMasuk.nama}
          </span>
          <span className="block max-w-[8.5rem] truncate text-[10.5px] text-[var(--text-secondary)]">
            {sistem.nama}
          </span>
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className={`text-[var(--muted)] transition-transform ${buka ? "rotate-180" : ""}`}
          aria-hidden
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {buka && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] py-1 shadow-[var(--sh-3)]"
        >
          <button
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm hover:bg-[var(--fill)]"
            onClick={() => terapkanTema(gelap ? "light" : "dark")}
          >
            {gelap ? (
              <Sun size={15} aria-hidden />
            ) : (
              <Moon size={15} aria-hidden />
            )}
            {gelap ? "Tema terang" : "Tema gelap"}
          </button>
          <div className="my-1 h-px bg-[var(--border)]" />
          {bisaProfil && (
            <>
              <button
                role="menuitem"
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm hover:bg-[var(--fill)]"
                onClick={keprofil}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h.01a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" />
                </svg>
                Profil
              </button>
              <div className="my-1 h-px bg-[var(--border)]" />
            </>
          )}
          <button
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-[var(--nada-rose-ink)] hover:bg-[var(--nada-rose-bg)]"
            onClick={keluarsekarang}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            Keluar
          </button>
        </div>
      )}
    </div>
  );
}

// Layar "akses ditolak": peran ini tidak memiliki izin untuk rute tersebut.
// Menolak secara eksplisit (tanpa redirect) membuat kebijakan terlihat jelas.
function TolakAkses({ peran, izin }: { peran: PeranAkses; izin: string }) {
  const kebijakan = useKebijakan();
  const daftar = DAFTAR_IZIN.find((z) => z.id === izin);
  const rumah = tujuanRumah(kebijakan, peran);
  const labelRumah =
    rumah === "/dashboard"
      ? "Dashboard"
      : rumah === "/panel"
        ? "Panel Saya"
        : "Katalog";
  return (
    <div className="min-h-screen grid place-items-center p-6">
      <div className="card max-w-md w-full p-8 text-center">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-[var(--nada-rose-bg)] text-rose-500 grid place-items-center">
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="M12 9v3M12 15h.01" />
          </svg>
        </div>
        <h1 className="mt-4 text-xl font-bold">Akses Ditolak</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Peran <b className="text-[var(--foreground)]">{INFO_PERAN[peran].label}</b>{" "}
          tidak memiliki izin{" "}
          <code className="rounded bg-[var(--fill)] px-1.5 py-0.5 font-mono text-xs">
            {izin}
          </code>
          {daftar ? (
            <>
              {" "}
              — {daftar.label} ({daftar.grup})
            </>
          ) : null}{" "}
          untuk halaman ini.
        </p>
        <p className="mt-2 text-xs text-[var(--muted)]">
          Kebijakan akses diatur di Kelola Akses — perubahan berlaku seketika
          tanpa menyentuh kode.
        </p>
        <div className="mt-6 flex justify-center">
          <Link href={rumah} className="btn btn-primary">
            Ke {labelRumah}
          </Link>
        </div>
      </div>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { sedangMasuk, siap: sesiTerbaca } = useAuth();
  const sistem = useSistem();
  const kebijakan = useKebijakan();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Tablet (768–1023px): sidebar 292px menyisakan konten terlalu sempit.
  // Ringkas otomatis menjadi rail ikon sekali saat halaman dibuka; pengguna
  // tetap bisa membukanya lagi lewat tombol di sidebar. Desktop tidak diubah.
  useEffect(() => {
    if (
      !window.matchMedia("(min-width: 768px) and (max-width: 1023px)").matches
    ) {
      return;
    }

    // Ditunda satu tick: render pertama tetap sama dengan HTML server,
    // lalu penyempitan diterapkan setelah hidrasi selesai.
    const id = window.setTimeout(() => setSidebarCollapsed(true), 0);
    return () => window.clearTimeout(id);
  }, []);
  // Peran efektif — tidak ada sesi berarti tamu; semua pengecekan izin di
  // bawah mengikuti kebijakan, bukan daftar rute statis.
  const peran: PeranAkses = peranEfektif(sedangMasuk?.peran);
  const izinRute = cariIzinRute(pathname);
  // Samakan dengan bolehRute(): rute terbuka mencakup turunannya
  // (mis. /kunjungan/checkin), bukan hanya kecocokan persis.
  const ruteSelaluBuka = RUTE_TERBUKA.some(
    (r) => pathname === r || pathname.startsWith(r + "/"),
  );
  // Pintasan peran di luar matriks izin: /admin/akses khusus Super Admin.
  // (Permintaan: hapus kendali "Kontrol akses" dari matriks — halaman jadi
  // gerbang peran; salah peran dialihkan, tanpa layar "Akses Ditolak".)
  const peranWajib = cariPeranRute(pathname);

  const peranCocok = peranWajib === undefined || peran === peranWajib;
  const diizinkan =
    (izinRute === undefined || cekIzin(kebijakan, peran, izinRute)) &&
    peranCocok;
  useEffect(() => {
    // Tunggu hasil /api/auth/sesi. Snapshot awal selalu kosong walaupun cookie
    // sesi masih berlaku; tanpa penantian ini rute privat terlempar ke /login
    // saat muat ulang penuh, lalu kembali lagi setelah sesi termuat.
    // Ini juga menahan efek sampai hidrasi selesai: pembacaan sesi baru
    // dimulai setelah komponen ter-mount (langganan store), jadi `sesiTerbaca`
    // tidak mungkin true sebelum hidrasi.
    if (!sesiTerbaca) return;
    // Tamu di rute yang butuh izin (katalog dsb.): ke halaman masuk dulu —
    // setelah masuk, izin perannya yang menentukan.
    if (!sedangMasuk && !ruteSelaluBuka && !diizinkan) {
      // Sertakan query (mis. ?status=rusak) agar tautan tersaring kembali ke
      // halaman yang sama setelah masuk, bukan ke versi tanpa filter.
      const tujuan = pathname + window.location.search;
      router.replace("/login?dari=" + encodeURIComponent(tujuan));
      return;
    }
    if (!sedangMasuk) return;
    // Salah peran pada rute khusus peran (mis. anggota membuka /admin/akses):
    // kembali ke rumah peran — tanpa layar tolak, karena ini di luar matriks.
    if (peranWajib !== undefined && peran !== peranWajib) {
      router.replace(tujuanRumah(kebijakan, peran));
      return;
    }
    // Sudah masuk, membuka /login atau /register: langsung ke tujuan.
    // Hormati deep-link ?dari= bila aman (path internal) DAN boleh dibuka
    // peran ini — aturan yang sama dengan form masuk (bolehRute), supaya
    // anggota tidak dilempar ke halaman petugas lalu berakhir di layar tolak.
    if (pathname === "/login" || pathname === "/register") {
      const dari = new URLSearchParams(window.location.search).get("dari");
      const aman =
        !!dari &&
        dari.startsWith("/") &&
        !dari.startsWith("//") &&
        dari !== "/login" &&
        dari !== "/register" &&
        bolehRute(kebijakan, peran, dari);
      // tujuanRumah selalu memilih halaman yang masih diizinkan kebijakan.
      router.replace(aman && dari ? dari : tujuanRumah(kebijakan, peran));
    }
  }, [
    sesiTerbaca,
    sedangMasuk,
    ruteSelaluBuka,
    diizinkan,
    kebijakan,
    peran,
    pathname,
    router,
    peranWajib,
  ]);

  // Judul tab selalu mengikuti nama perpustakaan + halaman yang dibuka.
  // metadata di layout.tsx tetap menjadi default saat render server/pertama;
  // karena React/Next menulis <title> dari metadata ±15ms SETELAH efek ini
  // (terbukti lewat probe observer), nilai dinamis ditegakkan lewat observer
  // — begitu judul sesuai tujuan, observer berhenti menulis (tanpa loop).
  useEffect(() => {
    const hitung = () => {
      const menuIni = NAV.find((n) => n.href === pathname);
      const halaman =
        (menuIni && peran !== "user" && menuIni.labelAdmin
          ? menuIni.labelAdmin
          : menuIni?.label) ??
        JUDUL_SUB[pathname] ??
        (pathname === "/katalog"
          ? "Katalog Buku"
          : pathname.startsWith("/katalog/")
            ? "Detail Buku"
            : pathname === "/login"
              ? "Masuk"
              : pathname === "/register"
                ? "Daftar"
                : null);
      return halaman
        ? `${halaman} — ${sistem.nama}`
        : `${sistem.nama} — ${sistem.tagline}`;
    };
    const terapkan = () => {
      const j = hitung();
      if (document.title !== j) document.title = j;
    };
    terapkan();
    const obs = new MutationObserver(terapkan);
    obs.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => obs.disconnect();
  }, [pathname, peran, sistem.nama, sistem.tagline]);

  // Halaman landing / masuk / daftar tampil polos (tanpa sidebar & menu admin).
  // Daftar yang sama dipakai halaman publik hasil tautan landing (kontak,
  // kebijakan privasi, syarat-ketentuan) — lihat src/app/(publik)/layout.tsx.
  const RUTE_POLOS = [
    "/",
    "/login",
    "/register",
    "/kontak",
    "/kebijakan-privasi",
    "/syarat-ketentuan",

    // Halaman check-in publik, tanpa sidebar dan header admin.
    "/kunjungan/checkin",

    // Lembar label QR inventaris: halaman cetak, tanpa sidebar agar hasil
    // cetaknya bersih. Tetap dijaga izin katalog.kelola lewat efek di atas.
    "/inventaris/label",
  ];
  if (RUTE_POLOS.includes(pathname)) {
    return <>{children}</>;
  }

  // Sesi belum diketahui (muat ulang): jangan tampilkan ajakan masuk atau
  // header tamu, karena cookie sesi mungkin masih berlaku dan pengguna akan
  // tetap di halaman ini. Penjagaan ini harus mendahului cabang tamu.
  if (!sesiTerbaca) {
    return (
      <div className="min-h-screen grid place-items-center text-[var(--muted)] text-sm">
        Memuat sesi…
      </div>
    );
  }

  // Belum masuk tapi membuka rute yang masih diizinkan untuk tamu (katalog):
  // navbar publik, konten read-only.
  if (!sedangMasuk && diizinkan) {
    return (
      // Tamu memakai kaca yang sama dengan cangkang pengguna (app-kaca) supaya
      // pendar latar dan kartu bertransparansi konsisten; header publik memakai
      // .kaca-bar karena bentuknya bilah penuh, bukan panel mengambang.
      <div className="app-kaca min-h-screen flex flex-col">
        <header className="kaca-bar sticky top-0 z-40">
          <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-[var(--brand-solid)] text-white grid place-items-center">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
                </svg>
              </div>
              <div className="leading-tight">
                <div className="font-bold text-[15px]">{sistem.nama}</div>
                <div className="text-[11px] text-[var(--muted)]">
                  {sistem.tagline}
                </div>
              </div>
            </Link>
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--muted)]">
              <Link href="/" className="hover:text-[var(--brand-ink)]">
                Beranda
              </Link>
              <Link href="/katalog" className="hover:text-[var(--brand-ink)]">
                Katalog Buku
              </Link>
            </nav>
            <div className="flex items-center gap-2">
              <Link href="/login" className="btn btn-ghost">
                Masuk
              </Link>
              {cekIzin(kebijakan, "tamu", "akun.daftar") && (
                <Link href="/register" className="btn btn-primary">
                  Daftar
                </Link>
              )}
            </div>
          </div>
        </header>
        {/* key pathname: animasi masuk berjalan ulang tiap rute berganti. */}
        <main
          key={pathname}
          className="anim-halaman flex-1 p-6 max-w-6xl mx-auto w-full"
        >
          {children}
        </main>
      </div>
    );
  }

  // Proteksi: jangan render konten privat sebelum keputusan masuk.
  if (!sedangMasuk) {
    return (
      <div className="min-h-screen grid place-items-center text-[var(--muted)] text-sm">
        Mengalihkan ke halaman masuk…
      </div>
    );
  }
  // Rute khusus peran dengan sesi salah peran: efek di atas sedang
  // mengalihkan — tampilkan penanda singkat, tanpa layar "Akses Ditolak".
  if (!peranCocok) {
    return (
      <div className="min-h-screen grid place-items-center text-[var(--muted)] text-sm">
        Mengalihkan…
      </div>
    );
  }
  // Izin rute dicabut oleh kebijakan: tampilkan layar tolak (bukan redirect
  // silang) agar peran & izin yang hilang jelas bagi pengguna.
  if (!diizinkan) {
    return <TolakAkses peran={peran} izin={izinRute ?? "-"} />;
  }

  const nav = NAV.filter(
    (n) =>
      (!n.izin || cekIzin(kebijakan, peran, n.izin)) &&
      (!n.hanyaPeran || n.hanyaPeran.includes(peran)),
  );

  return (
    <div className="app-kaca flex min-h-screen">
      <div
        className={`sticky top-3 hidden h-[calc(100vh-1.5rem)] shrink-0 pl-3 md:block ${
          sidebarCollapsed ? "w-[112px]" : "w-[264px]"
        }`}
      >
        <Sidebar
          peran={peran}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed((prev) => !prev)}
        />
      </div>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-3 z-30 shrink-0 px-3">
          <div className="pk-kaca-header flex h-[74px] items-center justify-between gap-3 rounded-full pl-3 pr-2.5 sm:pl-4 sm:pr-3">
            {/* Merek + identitas perpustakaan (pengganti judul halaman) */}
            <Link
              href={tujuanRumah(kebijakan, peran)}
              className="flex min-w-0 items-center gap-2.5 rounded-full py-1 pr-2 transition-colors hover:bg-[var(--surface-soft)] sm:gap-3"
            >
              <span
                aria-hidden
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-[linear-gradient(160deg,#5BDBA4,#1F9A64)] text-[17px] font-extrabold text-white shadow-[0_10px_20px_-12px_rgba(31,154,100,0.8)]"
              >
                Q
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[13.5px] font-extrabold uppercase tracking-[0.05em] text-[var(--foreground)]">
                  {sistem.nama}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-[var(--text-secondary)]">
                  {sistem.tagline}
                </span>
              </span>
            </Link>

            {/* Aksi cepat + akun */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
              {cekIzin(kebijakan, peran, "pengaturan.kelola") && (
                <PintasanIkon
                  href="/admin/pengaturan"
                  label="Upgrade"
                  gradien="linear-gradient(160deg,#F8C04A,#E89A22)"
                  ikon="M3 7l4.5 4L12 5l4.5 6L21 7v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"
                />
              )}

              {cekIzin(kebijakan, peran, "panel.bantuan") && (
                <PintasanIkon
                  href="/panel/bantuan"
                  label="Panduan"
                  gradien="linear-gradient(160deg,#9A7BFF,#6D4AE0)"
                  ikon="M4 19.5A2.5 2.5 0 016.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"
                />
              )}

              <SwitchApps
                daftar={nav.slice(0, 5).map((n) => ({
                  href: n.href,
                  label: peran !== "user" && n.labelAdmin ? n.labelAdmin : n.label,
                }))}
              />

              <AkunMenu peran={sedangMasuk.peran} />
            </div>
          </div>
        </header>
        {/* Navigasi versi mobile. top-[88px] = tinggi header sticky (pt-4 +
            min-h-[72px]); dengan top-16 chip menu tertutup sebagian header. */}
        <div className="pk-kaca-bar-mobile md:hidden sticky top-[78px] z-20 mx-3 mt-3 flex gap-1.5 overflow-x-auto rounded-full px-2 py-2 tanpa-scrollbar">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={
                pathname === n.href ||
                (n.href === "/katalog" && pathname.startsWith("/inventaris"))
                  ? "page"
                  : undefined
              }
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                pathname === n.href ||
                (n.href === "/katalog" && pathname.startsWith("/inventaris"))
                  ? "bg-[var(--brand-solid)] text-white shadow-[var(--sh-1)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface-soft)]"
              }`}
            >
              {peran !== "user" && n.labelAdmin ? n.labelAdmin : n.label}
            </Link>
          ))}
        </div>
        <main
          key={pathname}
          className="anim-halaman w-full flex-1 px-4 pb-6 pt-5 sm:px-6 lg:px-7"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <GulirLembut>
      <ToastProvider>
        <AuthProvider>
          <LibraryProvider>
            <Shell>{children}</Shell>
          </LibraryProvider>
        </AuthProvider>
      </ToastProvider>
    </GulirLembut>
  );
}
