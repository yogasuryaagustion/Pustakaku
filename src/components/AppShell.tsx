"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LibraryProvider, useLibrary } from "@/lib/library-context";
import {
  ambilKeluarDisengaja,
  AuthProvider,
  useAuth,
  type Peran,
} from "@/lib/auth";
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
import { LogoBerganti } from "@/components/LogoBerganti";
import { LambangQ } from "@/components/LambangQ";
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
  // Panduan petugas: bukan menu sidebar, hanya dibuka dari ubin di header.
  "/panel/panduan": "Panduan Petugas",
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
  /**
   * Menu khusus peminjam (anggota). Mode admin-only: entri bertanda ini tidak
   * pernah ditampilkan untuk staf, walau izinnya diberikan lewat Hak Akses.
   */
  peminjam?: true;
  grup: string;
}[] = [
  // Urutan grup ditentukan URUTAN_GRUP di bawah; grup tanpa izin terpenuhi
  // otomatis disembunyikan.
  {
    grup: "Ringkasan",
    href: "/dashboard",
    label: "Dashboard",
    icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10",
    izin: "dashboard.lihat",
  },
  {
    grup: "Koleksi",
    grupUser: "Menu Utama",
    href: "/katalog",
    label: "Katalog Buku",
    // Staf mengelola judul sekaligus inventaris lewat tab di halaman ini,
    // jadi menunya digabung menjadi "Manajemen Buku". Anggota tetap melihat
    // "Katalog Buku" karena tidak mengelola koleksi.
    labelAdmin: "Manajemen Buku",
    icon: "M4 5a2 2 0 012-2h9l5 5v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5z M14 3v5h5",
    izin: "katalog.lihat",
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
  // Profil staf: akun admin/superadmin tidak selalu punya kartu anggota, jadi
  // menunya diletakkan di grup Akun dan halaman profil menampilkan data akun.
];

// Urutan grup di sidebar. Grup yang belum terdaftar (mis. menu baru) tetap
// tampil di urutan terakhir agar tidak pernah hilang dari navigasi.
const URUTAN_GRUP = [
  "Menu Utama",
  "Ringkasan",
  "Koleksi",
  "Layanan",
  "Analitik",
  "Sistem",
] as const;

function Logo() {
  // Sidebar menampilkan logotipe bergiliran Qrion ⇄ PustakaKu (LogoBerganti).
  return <LogoBerganti />;
}

function NavItem({
  href,
  label,
  icon,
  active,
  collapsed = false,
  lencana,
}: {
  href: string;
  label: string;
  icon: string;
  active: boolean;
  collapsed?: boolean;
  /** Angka kecil di kanan label (mis. jumlah judul katalog). */
  lencana?: number;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      className={`
        group relative flex min-h-[44px] items-center rounded-2xl
        transition-[background-color,box-shadow,transform] duration-200 ease-out
        active:scale-[0.99]
        ${collapsed ? "justify-center px-2" : "gap-3 px-3.5"}
        ${
          active
            ? "text-white shadow-[0_12px_24px_-10px_rgba(31,154,100,0.65)]"
            : "text-[var(--navy)] hover:bg-[var(--surface-soft)]"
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

      {/* Lencana jumlah, mis. jumlah judul pada menu Katalog. */}
      {!collapsed && !active && typeof lencana === "number" && lencana > 0 && (
        <span className="ml-auto rounded-full bg-[var(--surface-soft)] px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--text-secondary)]">
          {lencana}
        </span>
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
  const router = useRouter();
  const kebijakan = useKebijakan();
  const { sedangMasuk, keluar } = useAuth();
  const { anggota, buku } = useLibrary();

  // Tombol keluar ditaruh di dasar sidebar (bukan hanya di menu chip akun)
  // supaya selalu terjangkau dari halaman mana pun.
  const keluarSesi = () => {
    keluar();
    router.replace("/login");
  };

  const kartu = sedangMasuk
    ? (anggota.find((a) => a.id === sedangMasuk.anggotaId) ??
      anggota.find(
        (a) => a.email.toLowerCase() === sedangMasuk.email.toLowerCase(),
      ))
    : undefined;

  // Mode admin-only: staf tidak pernah melihat menu peminjam.
  const staf = peran === "admin" || peran === "superadmin";

  const items = NAV.filter(
    (n) =>
      !(staf && n.peminjam) &&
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
      className={`pk-kaca-sidebar flex h-full shrink-0 flex-col overflow-hidden transition-[width] duration-300 ${
        collapsed ? "w-[80px]" : "w-[216px]"
      }`}
    >
      {/* HEADER LOGO DAN TOGGLE SIDEBAR */}
      <div
        className={`flex h-[74px] shrink-0 items-center ${
          collapsed ? "justify-center gap-1 px-2" : "justify-between gap-2 px-4"
        }`}
      >
        {/* Saat ciut (80 px) hanya tombol ciut yang tersisa: lambang Q sudah
            dihilangkan dari sidebar dan nama merek tidak muat, jadi blok logo
            ikut disembunyikan agar tombolnya tetap di tengah. */}
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <Logo />
          </div>
        )}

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
                      lencana={n.href === "/katalog" ? buku.length : undefined}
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

      {/* FOOTER SIDEBAR — satu strip di dasar: kartu anggota (khusus anggota)
          lalu tombol Keluar. Digabung dalam satu wadah agar hanya ada satu
          garis pemisah dan jarak antarelemen tetap sama saat diciutkan. */}
      <div
        className={`mt-auto flex shrink-0 flex-col border-t border-[var(--border)] px-3 pb-5 pt-3 ${
          collapsed ? "items-center gap-2" : "gap-3"
        }`}
      >
        {peran === "user" && (
          <div
            className={`flex w-full items-center gap-3 ${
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
        )}

        <button
          type="button"
          onClick={keluarSesi}
          title="Keluar dari akun"
          aria-label="Keluar dari akun"
          className={`tombol-keluar tombol-keluar-besar ${collapsed ? "h-10 w-10" : "w-full"}`}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
          </svg>
          {!collapsed && "Keluar"}
        </button>
      </div>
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
      className="group hidden flex-col items-center gap-1 rounded-xl px-1 py-0.5 transition-transform hover:-translate-y-0.5 sm:flex"
    >
      <span
        aria-hidden
        className="grid h-[36px] w-[36px] place-items-center rounded-[11px] text-white shadow-[0_8px_16px_-10px_rgba(14,42,32,0.55)]"
        style={{ backgroundImage: gradien }}
      >
        <svg
          width="19"
          height="19"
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
      <span className="text-[11px] font-bold leading-none text-[var(--foreground)] group-hover:text-[var(--brand-ink)]">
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
    <div className="relative hidden lg:block">
      <button
        type="button"
        onClick={() => setBuka((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={buka}
        className="flex items-center gap-2.5 rounded-full bg-[var(--surface)] p-1 pl-1 pr-3.5 shadow-[0_2px_10px_-4px_rgba(14,42,32,0.18)] transition-colors hover:bg-[var(--surface-soft)]"
      >
        <span
          aria-hidden
          className="grid h-[32px] w-[32px] place-items-center rounded-[9px] bg-[#2FBF71] text-white"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
            <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
            <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
            <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
          </svg>
        </span>
        <span className="text-[14px] font-bold text-[var(--foreground)]">
          Switch Apps
        </span>
        <svg
          width="15"
          height="15"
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
  // Mode admin-only: halaman profil kini hanya berisi profil staf, jadi
  // tautannya hanya ditampilkan untuk admin/superadmin.
  const bisaProfil = peran === "admin" || peran === "superadmin";

  const keprofil = () => {
    setBuka(false);
    router.push("/panel/profil");
  };
  const keluarsekarang = () => {
    setBuka(false);
    keluar();
    router.replace("/login");
  };

  // Satu bentuk chip akun untuk semua peran (anggota, Admin, Super Admin):
  // pil putih bergaris dengan avatar hijau, nama tebal, dan peran di
  // bawahnya; membuka menu tarik-turun berisi tema, Profil, dan Keluar.
  return (
    <div className="relative">
      <button
        className="flex items-center gap-2.5 rounded-full border border-[var(--kaca-garis)] bg-[var(--surface)] py-1 pl-1 pr-3.5 shadow-[0_2px_6px_-3px_rgba(14,42,32,0.25)] transition-colors hover:bg-[var(--surface-soft)]"
        onClick={() => setBuka((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={buka}
        title={`Akun ${sedangMasuk.nama} — ${INFO_PERAN[peran].label}`}
      >
        <Avatar
          nama={sedangMasuk.nama}
          foto={kartu?.foto}
          className="h-9 w-9 rounded-full bg-[#3DBD84] bg-none! text-[14px]"
        />
        <span className="hidden leading-tight text-left sm:block">
          <span className="block max-w-[9rem] truncate text-[13px] font-extrabold leading-[1.25] text-[var(--foreground)]">
            {sedangMasuk.nama}
          </span>
          <span className="mt-[3px] block max-w-[9rem] truncate text-[11px] leading-[1.25] text-[var(--text-secondary)]">
            {INFO_PERAN[peran].label}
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
          className="absolute right-0 top-full z-50 mt-2 w-[17rem] rounded-[20px] border border-[var(--border)] bg-[var(--card)] p-3 shadow-[0_24px_50px_-24px_rgba(14,42,32,0.34),0_2px_8px_-4px_rgba(14,42,32,0.14)]"
        >
          {/* Kepala menu: avatar kotak hijau, nama, dan email akun. */}
          <div className="flex items-center gap-3 px-1 pb-3.5">
            <Avatar
              nama={sedangMasuk.nama}
              foto={kartu?.foto}
              className="h-11 w-11 shrink-0 rounded-[13px] bg-[#3DBD84] bg-none! text-[17px]"
            />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[14px] font-extrabold leading-[1.3] text-[var(--foreground)]">
                {sedangMasuk.nama}
              </span>
              <span className="mt-[3px] block truncate text-[11.5px] leading-[1.3] text-[var(--text-secondary)]">
                {sedangMasuk.email}
              </span>
            </span>
          </div>
          <div className="h-px bg-[var(--border)]" />
          {/* Baris tema: label tetap "Tema gelap", sakelar menunjukkan
              keadaannya. Seluruh baris dapat diklik (satu tombol switch). */}
          <button
            type="button"
            role="switch"
            aria-checked={gelap}
            onClick={() => terapkanTema(gelap ? "light" : "dark")}
            className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-1 py-3 text-left text-[13.5px] font-bold text-[var(--foreground)] transition-colors hover:bg-[var(--fill)]"
          >
            {gelap ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
            <span className="flex-1">Tema gelap</span>
            <span
              className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full ring-1 ring-inset transition-colors ${
                gelap
                  ? "bg-[var(--brand-solid)] ring-transparent"
                  : "bg-[var(--fill-strong)] ring-[var(--kaca-garis)]"
              }`}
              aria-hidden
            >
              <span
                className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgba(15,23,42,0.28)] transition-transform duration-200 ${
                  gelap ? "translate-x-[18px]" : "translate-x-0.5"
                }`}
              />
            </span>
          </button>
          <div className="mt-1 mb-3 h-px bg-[var(--border)]" />
          <div className="flex flex-col gap-2.5">
            {bisaProfil && (
              <button
                role="menuitem"
                className="tombol-profil-menu w-full"
                onClick={keprofil}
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
                  aria-hidden
                >
                  <circle cx="12" cy="8" r="3.5" />
                  <path d="M5 20c0-3.3 3.1-6 7-6s7 2.7 7 6" />
                </svg>
                Profil Saya
              </button>
            )}
            <button
              role="menuitem"
              className="tombol-keluar w-full"
              onClick={keluarsekarang}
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
                aria-hidden
              >
                <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
              </svg>
              Keluar
            </button>
          </div>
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
    rumah === "/dashboard" ? "Dashboard" : "Katalog";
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

  // Tablet (768–1023px): sidebar selebar penuh menyisakan konten terlalu
  // sempit. Ringkas otomatis menjadi rail ikon saat masuk rentang tablet —
  // termasuk saat jendela diperkecil atau perangkat diputar — supaya tata
  // letak tidak bergantung pada lebar saat halaman pertama dibuka. Pengguna
  // tetap bisa membukanya lagi lewat tombol di sidebar. Desktop tidak diubah.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px) and (max-width: 1023px)");
    const terapkan = () => {
      if (mq.matches) setSidebarCollapsed(true);
    };

    // Ditunda satu tick: render pertama tetap sama dengan HTML server,
    // lalu penyempitan diterapkan setelah hidrasi selesai.
    const id = window.setTimeout(terapkan, 0);
    mq.addEventListener("change", terapkan);
    return () => {
      window.clearTimeout(id);
      mq.removeEventListener("change", terapkan);
    };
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
    // Sudah sampai di /login: penanda keluar tidak diperlukan lagi.
    if (pathname === "/login") ambilKeluarDisengaja();
    // Mode admin-only: tamu selalu diarahkan ke halaman masuk, kecuali pada
    // rute yang memang dibuka tanpa sesi (masuk & kios check-in).
    if (!sedangMasuk && !ruteSelaluBuka) {
      // Keluar yang disengaja: buka /login polos supaya masuk berikutnya
      // menuju beranda peran, bukan halaman yang barusan ditinggalkan.
      if (ambilKeluarDisengaja()) {
        router.replace("/login");
        return;
      }
      // Sesi habis / akses langsung tanpa masuk: sertakan query (mis.
      // ?status=rusak) agar tautan tersaring kembali ke halaman yang sama
      // setelah masuk, bukan ke versi tanpa filter.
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
    // Sudah masuk lalu membuka /login: langsung ke tujuan.
    // Hormati deep-link ?dari= bila aman (path internal) DAN boleh dibuka
    // peran ini — aturan yang sama dengan form masuk (bolehRute), supaya
    // anggota tidak dilempar ke halaman petugas lalu berakhir di layar tolak.
    if (pathname === "/login") {
      const dari = new URLSearchParams(window.location.search).get("dari");
      const aman =
        !!dari &&
        dari.startsWith("/") &&
        !dari.startsWith("//") &&
        dari !== "/login" &&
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

  // Halaman tanpa cangkang (sidebar & header): masuk, kios check-in, dan
  // lembar cetak label.
  const RUTE_POLOS = [
    "/login",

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

  // Mode admin-only: menu peminjam juga disembunyikan dari navigasi mobile.
  const stafShell = peran === "admin" || peran === "superadmin";

  const nav = NAV.filter(
    (n) =>
      !(stafShell && n.peminjam) &&
      (!n.izin || cekIzin(kebijakan, peran, n.izin)) &&
      (!n.hanyaPeran || n.hanyaPeran.includes(peran)),
  );

  return (
    <div className="app-kaca flex min-h-screen">
      <div
        className={`sticky top-0 hidden h-screen shrink-0 md:block ${
          sidebarCollapsed ? "w-[80px]" : "w-[216px]"
        }`}
      >
        <Sidebar
          peran={peran}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed((prev) => !prev)}
        />
      </div>

      <div className="pk-latar-kerja flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 shrink-0">
          <div className="pk-kaca-header flex h-[74px] items-center justify-between gap-3 px-4 sm:px-6">
            {/* Merek + identitas perpustakaan (pengganti judul halaman).
                Susunan mengikuti headbar QMS: lambang, nama instansi tebal,
                lalu lokasi/tagline abu-abu di bawahnya. */}
            <Link
              href={tujuanRumah(kebijakan, peran)}
              className="flex min-w-0 items-center gap-3 py-1 pr-2"
            >
              {/* Lambang merek: huruf Q laut dalam dengan ekor hijau. */}
              <LambangQ
                ukuran={38}
                radius={11}
                prioritas
                className="shadow-[0_6px_14px_-8px_rgba(20,30,60,0.55)]"
              />
              <span className="min-w-0 leading-tight">
                {/* Identitas sekolah: nama di atas, alamat di bawahnya.
                    Keduanya diisi di Pengaturan → Identitas Sekolah. */}
                <span className="block truncate text-[13.5px] font-extrabold tracking-[0.01em] text-[var(--foreground)]">
                  {sistem.nama}
                </span>
                <span className="mt-[3px] block truncate text-[11px] text-[var(--text-secondary)]">
                  {sistem.tagline}
                </span>
              </span>
            </Link>

            {/* Aksi cepat + akun */}
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              {/* Ubin Upgrade tampil untuk semua staf, berdampingan dengan
                  Panduan. Superadmin membukanya langsung ke Pengaturan Sistem;
                  Admin belum punya izin halaman itu (KUNCI_IZIN), jadi tautannya
                  diarahkan ke halaman profil agar tidak menemui layar tolak. */}
              
              {peran !== "user" && (
                <PintasanIkon
                  href={
                    cekIzin(kebijakan, peran, "pengaturan.kelola")
                      ? "/admin/pengaturan"
                      : "/panel/profil"
                  }
                  label="Upgrade"
                  gradien="linear-gradient(160deg,#FFC857,#F59E0B)"
                  ikon="M4 17h16 M4 8l4 3 4-6 4 6 4-3-1.7 7H5.7L4 8z"
                />
              )}


              {/* Panduan petugas: pengganti /panel/bantuan milik anggota yang
                  ikut terhapus saat mode admin-only. Isinya panduan staf dan
                  hanya muncul bila izin panel.bantuan masih aktif. */}
              {peran !== "user" &&
                cekIzin(kebijakan, peran, "panel.bantuan") && (
                  <PintasanIkon
                    href="/panel/panduan"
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
        <div className="pk-kaca-bar-mobile md:hidden sticky top-[74px] z-20 mx-3 mt-3 flex gap-1.5 overflow-x-auto rounded-full px-2 py-2 tanpa-scrollbar">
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
