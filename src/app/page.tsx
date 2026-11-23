"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Reveal, Angka, SampulBuku } from "@/components/ui";
import { Naik, NaikBertahap } from "@/components/gerak";
import { useBoleh } from "@/lib/auth";
import { useLibrary } from "@/lib/library-context";
import type { Buku } from "@/lib/types";
import { useSistem, type SistemPengaturan } from "@/lib/sistem";
import KoleksiPopuler from "@/components/landing/KoleksiPopuler";
import PillNav from "@/components/PillNav";

// Halaman publik — tampil tanpa sidebar (lihat PUBLIK di AppShell).
// Konten diambil dari data seed: buku, anggota, peminjaman.

const NAVLINK = [
  { href: "/#beranda", label: "Beranda" },
  { href: "/#fitur", label: "Fitur" },
  { href: "/#koleksi", label: "Koleksi" },
  { href: "/#tentang", label: "Cara Kerja" },
  { href: "/#layanan", label: "Jam Layanan" },
  { href: "/#testimoni", label: "Testimoni" },
  { href: "/#faq", label: "FAQ" },
];

const SOSIAL: { label: string; d: string; href: string | null }[] = [
  {
    label: "WhatsApp",
    href: "https://wa.me/62221234567",
    d: "M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z",
  },
  {
    label: "Email",
    href: "mailto:info@pustakaku.id",
    d: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3.5 6.5 12 13l8.5-6.5",
  },
  {
    label: "Facebook",
    href: null,
    d: "M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z",
  },
  {
    label: "Instagram",
    href: null,
    d: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z M17.5 6.5h.01",
  },
  { label: "X (Twitter)", href: null, d: "M4 4l16 16M20 4L4 20" },
];

const rupiahRb = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(n);

type BukuPilihan = Buku & { pinjam: number };

const fiturRincian = (s: SistemPengaturan) => [
  {
    judul: "Katalog Digital",
    teks: "Jelajahi seluruh koleksi dengan pencarian cerdas, filter kategori, dan cek ketersediaan eksemplar secara langsung.",
    ikon: "M4 5a2 2 0 012-2h9l5 5v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5z M14 3v5h5",
  },
  {
    judul: "Peminjaman Online",
    teks: `Ajukan peminjaman kapan saja dengan memilih tanggal pinjam. Jatuh tempo dihitung otomatis ${s.lamaPinjam} hari.`,
    ikon: "M13 10V3L4 14h7v7l9-11h-7z",
  },
  {
    judul: "Perpanjangan & Denda",
    teks: `Perpanjang pinjaman dari panel Anda. Denda keterlambatan ${rupiahRb(s.dendaPerHari)}/hari dihitung otomatis bila terlambat.`,
    ikon: "M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01",
  },
  {
    judul: "Panel Anggota Pribadi",
    teks: "Pantau pinjaman aktif, riwayat, denda, dan kelola profil serta kata sandi Anda dalam satu portal.",
    ikon: "M16 20v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2 M9 10a4 4 0 100-8 4 4 0 000 8",
  },
  {
    judul: "Panel Pustakawan",
    teks: "Kelola buku, anggota, sirkulasi, akun admin, dan reset sandi — terpisah rapi dari portal anggota.",
    ikon: "M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z",
  },
  {
    judul: "Laporan Fleksibel",
    teks: "Statistik pengunjung dan export CSV harian, mingguan, bulanan, maupun tahunan — siap dibuka di Excel.",
    ikon: "M4 20h16M7 16V9M12 16V5M17 16v-4",
  },
];

const TESTIMONI = [
  {
    nama: "Budi Santoso",
    peran: "Anggota · Pelajar",
    isi: "Portal anggota memudahkan saya memantau pinjaman tanpa harus datang ke perpustakaan. Jatuh tempo selalu jelas.",
  },
  {
    nama: "Siti Aminah",
    peran: "Anggota · Umum",
    isi: "Fitur perpanjangan sangat praktis. Denda dihitung otomatis jadi tidak ada lagi perhitungan manual yang bikin bingung.",
  },
  {
    nama: "Agus Wijaya",
    peran: "Pustakawan",
    isi: "Panel admin membuat sirkulasi buku tercatat rapi. Laporan bulanan tinggal unduh, hemat waktu sekali.",
  },
  {
    nama: "Rina Kartika",
    peran: "Anggota · Mahasiswa",
    isi: "Cari judul di katalog cepat dan langsung kelihatan stoknya. Tidak perlu antre bertanya di meja pustaka lagi.",
  },
  {
    nama: "Dedi Prasetyo",
    peran: "Guru",
    isi: "Denda otomatis membuat siswa lebih disiplin mengembalikan buku. Rekap peminjaman kelas juga rapi.",
  },
  {
    nama: "Nurhayati",
    peran: "Anggota · Umum",
    isi: "Bisa memperpanjang pinjaman dari HP tanpa harus ke perpustakaan. Praktis sekali untuk ibu bekerja.",
  },
  {
    nama: "Dr. Ratna Sari",
    peran: "Dosen",
    isi: "Koleksi lengkap dan pencarian berdasarkan kategori sangat membantu riset serta kebutuhan pengajaran saya.",
  },
  {
    nama: "Fajar Nugroho",
    peran: "Anggota · Karyawan",
    isi: "Panel anggota sederhana tapi lengkap: riwayat, jatuh tempo, dan denda jelas dalam satu layar.",
  },
  {
    nama: "Maya Puspita",
    peran: "Pustakawan",
    isi: "Migrasi dari catatan manual ke sistem ini mulus. Statistik kunjungan bulanan kini tinggal sekali klik.",
  },
];

const JUMLAH_HAL_TESTIMONI = TESTIMONI.length;

const faqRincian = (s: SistemPengaturan) => [
  {
    q: "Bagaimana cara mendaftar sebagai anggota?",
    a: "Klik tombol Daftar, isi nama, email, dan sandi. Kartu anggota digital dibuat otomatis dan Anda langsung bisa meminjam buku.",
  },
  {
    q: "Berapa lama durasi peminjaman buku?",
    a: `Setiap peminjaman berlaku ${s.lamaPinjam} hari sejak tanggal pinjam. Anda dapat memilih tanggal peminjaman saat mengajukan.`,
  },
  {
    q: "Bagaimana jika terlambat mengembalikan?",
    a: `Denda keterlambatan dihitung otomatis ${rupiahRb(s.dendaPerHari)} per hari dan tampil di panel Anda. Kembalikan buku ke pustakawan untuk menyelesaikan.`,
  },
  {
    q: "Apakah data saya aman?",
    a: "Seluruh data perpustakaan tersimpan di database milik perpustakaan — bukan di browser ini. Kata sandi dienkripsi dan tidak pernah disimpan dalam bentuk teks biasa.",
  },
];

function keSection(e: React.MouseEvent<HTMLAnchorElement>, id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  e.preventDefault();
  el.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
    block: "center",
  });
  window.history.replaceState(null, "", `/#${id}`);
}

export default function LandingPage() {
  const sistem = useSistem();
  const { buku: bukuKatalog, dipinjam: dipinjamBuku, muatKatalogPublik } =
    useLibrary();
  useEffect(() => {
    void muatKatalogPublik();
  }, [muatKatalogPublik]);
  const bolehDaftar = useBoleh("akun.daftar");

  const [turun, setTurun] = useState(false);
  const [aktifSection, setAktifSection] = useState<string | null>(null);
  const [menuTerbuka, setMenuTerbuka] = useState(false);
  const [emailLangganan, setEmailLangganan] = useState("");
  const [langgananTerkirim, setLanggananTerkirim] = useState(false);
  const [tampilKeAtas, setTampilKeAtas] = useState(false);
  const [halTestimoni, setHalTestimoni] = useState(0);
  const testimoniDijeda = useRef(false);

  const totalJudul = bukuKatalog.length;
  const totalEksemplar = bukuKatalog.reduce((s, b) => s + b.stok, 0);
  const jumlahKategori = new Set(
    bukuKatalog.map((b) => b.kategori).filter(Boolean),
  ).size;

  const bukuPilihan = useMemo<BukuPilihan[]>(() => {
    return bukuKatalog
      .slice()
      .map((b) => ({ ...b, pinjam: dipinjamBuku[b.id] ?? 0 }))
      .sort((a, b) => b.pinjam - a.pinjam || a.judul.localeCompare(b.judul))
      .slice(0, 6);
  }, [bukuKatalog, dipinjamBuku]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (!testimoniDijeda.current) {
        setHalTestimoni((h) => (h + 1) % JUMLAH_HAL_TESTIMONI);
      }
    }, 6000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const SECTIONS = [
      "beranda",
      "fitur",
      "koleksi",
      "tentang",
      "layanan",
      "testimoni",
      "faq",
    ];
    const onScroll = () => {
      setTurun(window.scrollY > 8);
      setTampilKeAtas(window.scrollY > 480);
      const garis = window.innerHeight * 0.4;
      let kini: string | null = null;
      for (const id of SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= garis) kini = id;
      }
      setAktifSection(kini);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="landing-page cupertino min-h-screen bg-[var(--background)]">
      {/* Navbar */}
      <header
        className={`fixed top-3 inset-x-0 z-50 px-3 sm:px-5 transition-all duration-300 ${
          turun ? "translate-y-0" : "translate-y-1"
        }`}
      >
        <div
          data-turun={turun ? "" : undefined}
          className="kaca-nav relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 rounded-full px-4 transition-all duration-300 sm:px-6"
        >
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <span aria-hidden="true" className="lambang-merek">
              <span className="lambang-merek-q">Q</span>
            </span>
            <span className="text-[15px] font-bold tracking-tight">
              {sistem.nama}
            </span>
          </Link>

          <div className="nav-pil hidden lg:flex">
            <PillNav
              items={NAVLINK.map((n) => ({ label: n.label, href: n.href }))}
              activeHref={aktifSection ? `/#${aktifSection}` : undefined}
              defaultActiveIndex={0}
              theme="light"
              size="md"
              collapse="never"
              surface="glass"
              layout="joined"
              itemStyle="plain"
              hoverEffect="fill"
              indicator="dot"
              highlightColor="var(--brand-solid)"
              highlightTextColor="#ffffff"
              textColor="var(--brand-ink)"
              linkComponent={Link}
              onItemClick={(item) => {
                const id = item.href?.split("#")[1];
                if (!id) return;
                const el = document.getElementById(id);
                if (!el) return;
                el.scrollIntoView({
                  behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                    .matches
                    ? "auto"
                    : "smooth",
                  block: "center",
                });
                window.history.replaceState(null, "", `/#${id}`);
              }}
              ariaLabel="Navigasi utama"
            />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/katalog"
              aria-label="Cari di katalog"
              className="hidden h-9 w-9 place-items-center rounded-full border border-[var(--border)] bg-[var(--glass-surface)] text-[var(--muted)] transition-all duration-200 hover:border-[var(--brand)]/40 hover:bg-[var(--fill)] hover:text-[var(--brand-ink)] sm:grid"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path d="M21 21l-4.3-4.3" />
              </svg>
            </Link>

            <Link href="/login" className="btn btn-primary !rounded-full !px-4 sm:!px-5">
              <span className="hidden sm:inline">
                {bolehDaftar ? "Masuk / Daftar" : "Masuk"}
              </span>
              <span className="sm:hidden">Masuk</span>
            </Link>

            <button
              type="button"
              onClick={() => setMenuTerbuka((t) => !t)}
              aria-label={menuTerbuka ? "Tutup menu navigasi" : "Buka menu navigasi"}
              aria-expanded={menuTerbuka}
              aria-controls="menu-mobile-pustakaku"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--border)] bg-[var(--brand-soft)] text-[var(--brand-ink)] transition hover:bg-[var(--fill)] lg:hidden"
            >
              {menuTerbuka ? (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              ) : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        <div
          id="menu-mobile-pustakaku"
          className={`kaca absolute left-3 right-3 top-[calc(100%+0.65rem)] mx-auto max-w-6xl origin-top overflow-hidden rounded-3xl border p-4 transition-all duration-200 lg:hidden ${
            menuTerbuka
              ? "visible translate-y-0 scale-100 opacity-100"
              : "invisible -translate-y-2 scale-[0.98] opacity-0 pointer-events-none"
          }`}
          aria-hidden={!menuTerbuka}
        >
          <form action="/katalog" method="get" className="mb-3 flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--fill)] px-4">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--brand-ink)]" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <label htmlFor="mobile-search" className="sr-only">Cari buku</label>
            <input id="mobile-search" type="search" name="q" placeholder="Cari judul atau pengarang..." className="min-w-0 flex-1 border-0 bg-transparent py-3 text-sm text-[var(--foreground)] outline-none placeholder:text-slate-400" />
            <button type="submit" className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--muted)] transition hover:bg-[var(--fill)] hover:text-[var(--brand-ink)]">
              Cari
            </button>
          </form>

          <nav aria-label="Navigasi mobile" className="space-y-1">
            {NAVLINK.map((n) => {
              const id = n.href.split("#")[1] ?? null;
              const aktif = id !== null && id === aktifSection;
              return (
                <Link
                  key={n.label}
                  href={n.href}
                  aria-current={aktif ? "location" : undefined}
                  onClick={(e) => {
                    setMenuTerbuka(false);
                    if (id) keSection(e, id);
                  }}
                  className={`flex min-h-11 items-center rounded-xl px-3.5 py-3 text-sm font-medium transition-colors ${
                    aktif
                      ? "bg-[var(--brand-soft)] text-[var(--brand-ink)]"
                      : "text-[var(--foreground)] hover:bg-[var(--fill)] hover:text-[var(--brand-ink)]"
                  }`}
                >
                  {n.label === "Fitur" ? "Fitur Unggulan" : n.label === "Koleksi" ? "Koleksi Buku" : n.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
            <Link href="/katalog" onClick={() => setMenuTerbuka(false)} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm font-semibold transition hover:bg-[var(--fill)] hover:text-[var(--brand-ink)]">
              Koleksi Buku
            </Link>
            <Link href="/login" onClick={() => setMenuTerbuka(false)} className="flex min-h-11 items-center justify-center rounded-xl bg-[var(--brand-solid)] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-110">
              {bolehDaftar ? "Masuk / Daftar" : "Masuk"}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section id="beranda" className="landing-hero relative isolate overflow-hidden">
        <div aria-hidden="true" className="landing-hero-glow" />
        <div aria-hidden="true" className="landing-hero-grid" />

        <div className="landing-hero-inner relative z-10 mx-auto grid w-full max-w-[1180px] items-center gap-10 px-5 pb-16 pt-24 sm:px-8 lg:min-h-[700px] lg:grid-cols-[1.05fr_.95fr] lg:gap-6 lg:px-10 lg:pt-28">
          <NaikBertahap className="landing-hero-copy min-w-0" jeda={0.08}>
            <span className="inline-flex items-center rounded-full bg-[#0b3a2d] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-white">
              {sistem.nama} · Digital
            </span>

            <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-[var(--brand-soft)] py-1.5 pl-2 pr-4 text-[13px] font-semibold text-[#0b3a2d]">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-white text-[#0b3a2d]">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 22c4.5-2 7-5.2 7-9a7 7 0 0 0-7-7c.5 3-1 4.5-3 6-1.5 1.2-2 2.7-2 4a5 5 0 0 0 5 6Z" />
                  <path d="M10 17c0-2 1.2-3.2 3-4" />
                </svg>
              </span>
              <span>Perpustakaan Digital Modern</span>
            </div>

            <h1 className="mt-5 max-w-2xl text-balance text-[2.9rem] font-extrabold leading-[0.98] tracking-[-0.05em] text-[var(--foreground)] sm:text-[3.7rem] lg:text-[4.15rem]">
              Akses pengetahuan{" "}
              <span className="bg-[linear-gradient(180deg,transparent_55%,#b7e7d1_55%,#b7e7d1_92%,transparent_92%)] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]">
                tanpa batas
              </span>{" "}
              di era digital.
            </h1>

            <p className="mt-5 max-w-lg text-pretty text-[15px] leading-7 text-[var(--muted)] sm:text-base">
              Jelajahi koleksi buku {sistem.nama}, temukan bacaan yang sesuai
              minatmu, dan kelola peminjaman dari mana saja.
            </p>

            <form action="/katalog" method="get" className="mt-7 flex w-full max-w-xl items-center gap-2 rounded-full border border-[var(--border)] bg-white p-1.5 pl-4 shadow-[0_18px_40px_-30px_rgba(15,23,42,.4)] transition-all focus-within:border-[var(--brand)]/40">
              <svg className="shrink-0 text-[var(--muted)]" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <label htmlFor="hero-search" className="sr-only">Cari buku</label>
              <input id="hero-search" type="search" name="q" placeholder="Cari judul buku atau nama pengarang…" className="min-w-0 flex-1 border-0 bg-transparent px-1 py-3 text-[15px] text-[var(--foreground)] outline-none ring-0 placeholder:text-slate-400 focus:outline-none" />
              <button type="submit" className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#bdebd6] px-4 py-3 text-[15px] font-semibold text-[#0b3a2d] transition-colors hover:bg-[#abe4cb] sm:px-5">
                <span>Eksplorasi</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </button>
            </form>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[13px] font-medium text-[var(--muted)]">Jelajahi:</span>
              {Array.from(new Set(bukuPilihan.map((b) => b.kategori).filter(Boolean)))
                .slice(0, 4)
                .map((kategori, i) => (
                  <Link
                    key={kategori}
                    href={"/katalog?kategori=" + encodeURIComponent(kategori)}
                    className={
                      i === 0
                        ? "rounded-full bg-[#0b3a2d] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#155743]"
                        : "rounded-full border border-[var(--border)] bg-white px-4 py-2 text-[13px] font-medium text-[var(--muted)] transition-colors hover:border-[var(--brand)]/35 hover:text-[var(--brand-ink)]"
                    }
                  >
                    {kategori}
                  </Link>
                ))}
            </div>
          </NaikBertahap>

          <Naik className="relative mx-auto mt-4 w-full max-w-[540px] lg:mt-0" delay={0.18}>
            <div aria-hidden="true" className="landing-art-ring" />
            <div aria-hidden="true" className="landing-art-halo" />

            <div className="relative h-[450px] w-full sm:h-[520px]">
              <div className="landing-cover absolute left-0 top-16 w-[44%] rotate-[-15deg] overflow-hidden rounded-2xl shadow-[0_28px_55px_-30px_rgba(15,23,42,.55)]">
                {bukuPilihan[1] ? (
                  <SampulBuku buku={bukuPilihan[1]} className="h-60 w-full sm:h-64" rounded="" />
                ) : (
                  <div className="landing-book-fallback h-60 sm:h-64">
                    <span>SAINS</span>
                    <strong>Jelajahi Pengetahuan</strong>
                  </div>
                )}
              </div>

              <div className="landing-cover absolute right-0 top-2 w-[44%] rotate-[11deg] overflow-hidden rounded-2xl shadow-[0_28px_55px_-30px_rgba(15,23,42,.55)]">
                {bukuPilihan[2] ? (
                  <SampulBuku buku={bukuPilihan[2]} className="h-60 w-full sm:h-64" rounded="" />
                ) : (
                  <div className="landing-book-fallback landing-book-fallback-dark h-60 sm:h-64">
                    <span>AGAMA</span>
                    <strong>Ruang untuk Bertumbuh</strong>
                  </div>
                )}
              </div>

              <div className="landing-cover absolute bottom-12 right-0 w-[40%] rotate-[18deg] overflow-hidden rounded-2xl shadow-[0_28px_55px_-30px_rgba(15,23,42,.55)]">
                {bukuPilihan[3] ? (
                  <SampulBuku buku={bukuPilihan[3]} className="h-56 w-full sm:h-60" rounded="" />
                ) : (
                  <div className="landing-book-fallback h-56 sm:h-60">
                    <span>FIKSI</span>
                    <strong>Cerita Pilihan</strong>
                  </div>
                )}
              </div>

              <div className="landing-cover landing-cover-utama absolute left-1/2 top-[46%] z-10 w-[56%] -translate-x-1/2 -translate-y-1/2 rotate-[-3deg] overflow-hidden rounded-2xl border border-white/50 shadow-[0_40px_80px_-35px_rgba(15,23,42,.6)]">
                <div className="relative">
                  {bukuPilihan[0] ? (
                    <SampulBuku buku={bukuPilihan[0]} className="h-72 w-full sm:h-80" rounded="" />
                  ) : (
                    <div className="landing-book-fallback landing-book-featured h-72 sm:h-80">
                      <span>PUSTAKAKU</span>
                      <strong>Pengetahuan Dimulai dari Membaca</strong>
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center p-3">
                    <span className="max-w-full truncate rounded-full bg-white/90 px-3 py-1 text-[9px] font-bold uppercase tracking-wide text-[#0b3a2d]">
                      {bukuPilihan[0]?.kategori || "Koleksi"}
                    </span>
                  </div>

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#08251f]/85 via-[#08251f]/25 to-transparent px-4 pb-4 pt-12">
                    <p className="line-clamp-2 text-base font-extrabold leading-tight tracking-tight text-white">
                      {bukuPilihan[0]?.judul ?? "Koleksi PustakaKu"}
                    </p>
                    <p className="mt-1 truncate text-[10px] text-white/80">
                      {bukuPilihan[0]?.penulis ?? sistem.nama}
                    </p>
                  </div>
                </div>
              </div>

              <div className="absolute bottom-1 left-0 z-20 flex items-center divide-x divide-slate-900/10 rounded-2xl border border-white/70 bg-white px-1.5 py-3 shadow-[0_24px_50px_-28px_rgba(15,23,42,.55)]">
                {[
                  { v: totalJudul, l: "Judul" },
                  { v: totalEksemplar, l: "Eksemplar" },
                  { v: jumlahKategori, l: "Kategori" },
                ].map((stat) => (
                  <div key={stat.l} className="px-3 text-center">
                    <div className="text-xl font-extrabold tracking-tight text-[#0b3a2d]">
                      {stat.v > 0 ? <Angka nilai={stat.v} /> : <span className="text-slate-300">—</span>}
                    </div>
                    <div className="mt-0.5 text-[8px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                      {stat.l}
                    </div>
                  </div>
                ))}
              </div>

              <div className="absolute bottom-24 right-1 z-20 inline-flex items-center gap-1.5 rounded-full bg-[#0b3a2d] px-4 py-2 text-[11px] font-semibold text-white shadow-[0_14px_28px_-14px_rgba(8,37,31,.8)]">
                <span className="grid h-3.5 w-3.5 place-items-center rounded-full bg-[#32b07f] text-[8px] font-bold text-[#08251f]">
                  ✓
                </span>
                {bukuPilihan[0]
                  ? bukuPilihan[0].stok + " eksemplar tersedia"
                  : "Koleksi siap dipinjam"}
              </div>
            </div>
          </Naik>
        </div>
      </section>

      {/* Fitur */}
      <section id="fitur" className="relative mx-auto max-w-6xl px-5 py-20 sm:py-24">
        <Reveal className="relative z-10 text-center">
          <span className="label-bagian">Fitur Unggulan</span>
          <h2 className="mx-auto mt-3 max-w-2xl text-balance text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl lg:text-[42px] lg:leading-[1.1]">
            Satu pusat,{" "}
            <span className="bg-[linear-gradient(180deg,transparent_58%,#b7e7d1_58%,#b7e7d1_92%,transparent_92%)] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]">
              semua terhubung.
            </span>
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-pretty text-sm leading-7 text-[var(--muted)] sm:text-base">
            Enam modul yang saling terhubung — dari katalog sampai laporan —
            dalam satu sistem yang rapi.
          </p>
        </Reveal>

        <div className="fitur-orbit relative mt-12 lg:mt-16">
          <svg
            aria-hidden="true"
            className="fitur-orbit-garis pointer-events-none absolute inset-0 z-0 hidden h-full w-full lg:block"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {[
              { x: 38, y: 16 },
              { x: 38, y: 50 },
              { x: 38, y: 84 },
              { x: 62, y: 16 },
              { x: 62, y: 50 },
              { x: 62, y: 84 },
            ].map((titik) => (
              <g key={titik.y + "-" + titik.x}>
                <line
                  x1="50"
                  y1="50"
                  x2={titik.x}
                  y2={titik.y}
                  strokeLinecap="round"
                />
                <circle cx={titik.x} cy={titik.y} r="0.9" />
              </g>
            ))}
          </svg>

          <div className="relative z-10 mx-auto grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr] lg:gap-x-8 lg:gap-y-5">
            <Reveal className="order-first flex justify-center py-4 sm:col-span-2 lg:order-none lg:col-span-1 lg:col-start-2 lg:row-start-2 lg:py-0">
              <div className="fitur-orbit-inti relative">
                <span
                  aria-hidden="true"
                  className="fitur-orbit-denyut absolute -inset-3 rounded-full border border-[#8bd4b7]/70"
                />
                <span
                  aria-hidden="true"
                  className="fitur-orbit-cincin absolute -inset-6 rounded-full border border-dashed border-[#8bd4b7]/70"
                />
                <div className="relative grid h-32 w-32 place-items-center rounded-full bg-[radial-gradient(circle_at_32%_26%,#61d0a5_0%,#2a9b6f_46%,#175c44_100%)] text-white shadow-[0_28px_55px_-28px_rgba(15,107,75,.65)] lg:h-36 lg:w-36">
                  <div className="text-center">
                    <span className="mx-auto grid h-9 w-9 place-items-center rounded-full bg-white text-base font-black text-[#175c44] shadow-sm">
                      Q
                    </span>
                    <span className="mt-1 block text-[10px] font-bold tracking-wide">
                      {sistem.nama}
                    </span>
                  </div>
                </div>
              </div>
            </Reveal>

            {fiturRincian(sistem).map((f, i) => (
              <Reveal
                key={f.judul}
                delay={(i % 3) * 0.08}
                className={
                  "h-full " +
                  ([
                    "lg:col-start-1 lg:row-start-1",
                    "lg:col-start-1 lg:row-start-2",
                    "lg:col-start-1 lg:row-start-3",
                    "lg:col-start-3 lg:row-start-1",
                    "lg:col-start-3 lg:row-start-2",
                    "lg:col-start-3 lg:row-start-3",
                  ][i] ?? "")
                }
              >
                <div className="fitur-orbit-kartu group flex h-full flex-col rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[0_14px_30px_-26px_rgba(15,23,42,.4)]">
                <div className="flex items-center gap-3">
                  <span className="fitur-orbit-ikon grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[linear-gradient(135deg,#32b07f,#23825e)] text-white shadow-[0_8px_16px_-10px_rgba(21,125,92,.8)]">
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
                        <path d={f.ikon} />
                      </svg>
                    </span>
                    <h3 className="text-sm font-bold leading-5">{f.judul}</h3>
                  </div>
                  <p className="mt-2.5 line-clamp-3 text-pretty text-[13px] leading-5 text-[var(--muted)]">
                    {f.teks}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Koleksi populer */}
      <KoleksiPopuler />

      {/* Cara kerja */}
      <section id="tentang" className="relative overflow-hidden bg-[var(--card)] px-5 py-20 sm:px-8 lg:px-10 lg:py-24">
        <div className="mx-auto max-w-6xl">
          <Reveal className="text-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-[var(--nada-green-bg)] px-4 py-2 text-xs font-bold uppercase tracking-wide text-[var(--brand-ink)]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v6" />
                <path d="m8 5 4 4 4-4" />
                <path d="M12 9 6 15" />
                <path d="m4 13 2 2-2 2" />
                <path d="M12 9l6 6" />
                <path d="m20 13-2 2 2 2" />
                <path d="M12 15v6" />
              </svg>
              Alur Praktis 3 Menit
            </span>

            <h2 className="teks-kedalaman judul-editorial mt-4 text-balance text-3xl leading-tight tracking-tight sm:text-4xl lg:text-[44px]">
              3 Langkah Mudah{" "}
              <span className="landing-gradient-text italic">Memulai Baca</span>
            </h2>

            <p className="mx-auto mt-3 max-w-3xl text-sm leading-7 text-[var(--muted)] sm:text-base">
              Seluruh proses registrasi dan peminjaman dilakukan secara digital
              tanpa berkas fisik.
            </p>
          </Reveal>

          <div className="relative mt-12 grid grid-cols-1 gap-5 md:mt-16 md:grid-cols-3 md:gap-6">
            {[
              {
                no: "01",
                judul: "Registrasi Akun Instan",
                teks: "Cukup daftar dengan alamat email aktif atau hubungkan identitas pelajar/civitas untuk aktivasi akun.",
                tombol: "Daftar Sekarang",
                href: "/register",
              },
              {
                no: "02",
                judul: "Temukan Judul Impian",
                teks: "Manfaatkan kurasi AI atau filter kategori. Baca sinopsis serta cuplikan bab sebelum menekan tombol Pinjam Cepat.",
                tombol: "Jelajahi Katalog",
                href: "/katalog",
              },
              {
                no: "03",
                judul: "Pinjam dan Kembalikan",
                teks: "Pantau peminjaman melalui akun anggota dan kembalikan buku sesuai tanggal yang telah ditentukan.",
                tombol: "Lihat Peminjaman",
                href: "/anggota/peminjaman",
              },
            ].map((langkah, i) => (
              <Reveal key={langkah.no} delay={i * 0.12} className="h-full">
                <article className="landing-langkah group relative flex h-full min-h-[280px] flex-col items-center rounded-2xl border border-[var(--border)] bg-[var(--card)] px-6 py-8 text-center transition-all duration-300 hover:-translate-y-1 hover:border-[var(--brand)]/35 hover:shadow-[0_22px_44px_-28px_rgba(7,20,18,0.4)] sm:px-7 sm:py-9">
                  <div className="landing-nomor relative z-10 grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--brand-solid)] text-base font-extrabold text-white transition-transform duration-300 group-hover:-translate-y-1">
                    {langkah.no}
                  </div>
                  <h3 className="mt-7 text-lg font-bold leading-snug tracking-tight text-[var(--foreground)] sm:text-xl">
                    {langkah.judul}
                  </h3>
                  <p className="mt-3 max-w-sm text-sm leading-6 text-[var(--muted)] sm:text-base sm:leading-7">
                    {langkah.teks}
                  </p>
                  <Link href={langkah.href} className="mt-auto inline-flex items-center gap-2 pt-5 text-sm font-bold text-[var(--brand-ink)] transition-colors hover:text-emerald-500">
                    {langkah.tombol}
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-1">
                      <path d="M5 12h14" />
                      <path d="m12 5 7 7-7 7" />
                    </svg>
                  </Link>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Jam layanan & aturan */}
      <section id="layanan" className="relative px-5 py-20 sm:px-8 lg:py-24">
        <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-2">
          <Reveal className="h-full">
            <article className="flex h-full flex-col rounded-[28px] bg-[#dbf1e6] p-7 sm:p-9">
              <span className="label-bagian">Jam Layanan</span>
              <h2 className="mt-2 text-balance text-3xl font-extrabold tracking-[-0.035em] text-[var(--foreground)] sm:text-[34px]">
                Kapan kami buka
              </h2>

              <div className="mt-7 space-y-3">
                {[
                  { hari: "Senin – Jumat", waktu: "08.00 – 16.00 WIB" },
                  { hari: "Sabtu", waktu: "08.00 – 12.00 WIB" },
                  { hari: "Minggu", waktu: "Tutup" },
                ].map((jadwal) => (
                  <div
                    key={jadwal.hari}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-5 py-4 shadow-[0_10px_24px_-22px_rgba(7,20,18,.35)]"
                  >
                    <span className="text-sm font-bold text-[var(--foreground)]">
                      {jadwal.hari}
                    </span>
                    <span
                      className={
                        "rounded-full px-3 py-1.5 text-[11px] font-bold " +
                        (jadwal.waktu === "Tutup"
                          ? "bg-[var(--fill)] text-[var(--muted)]"
                          : "bg-[#d5efe2] text-[#136b4e]")
                      }
                    >
                      {jadwal.waktu}
                    </span>
                  </div>
                ))}
              </div>

              <p className="mt-auto pt-6 text-xs leading-6 text-[#4c6b60]">
                Jadwal dapat berubah mengikuti kebijakan dan kegiatan operasional
                perpustakaan.
              </p>
            </article>
          </Reveal>

          <Reveal delay={0.1} className="h-full">
            <article className="flex h-full flex-col rounded-[28px] border border-[#e3efe9] bg-white p-7 shadow-[0_22px_48px_-38px_rgba(7,20,18,.4)] sm:p-9">
              <span className="label-bagian">Aturan Peminjaman</span>
              <h2 className="mt-2 text-balance text-3xl font-extrabold tracking-[-0.035em] text-[var(--foreground)] sm:text-[34px]">
                Singkat dan jelas
              </h2>

              <div className="mt-6">
                {[
                  {
                    nomor: "01",
                    judul: "Terdaftar sebagai anggota",
                    deskripsi:
                      "Wajib punya akun anggota aktif untuk mengajukan peminjaman.",
                  },
                  {
                    nomor: "02",
                    judul: "Durasi peminjaman",
                    deskripsi: `Masa peminjaman berlaku ${sistem.lamaPinjam} hari.`,
                  },
                  {
                    nomor: "03",
                    judul: "Pengembalian buku",
                    deskripsi:
                      "Kembalikan sesuai tanggal jatuh tempo pada akun anggota.",
                  },
                  {
                    nomor: "04",
                    judul: "Denda keterlambatan",
                    deskripsi: `${rupiahRb(sistem.dendaPerHari)} per hari untuk setiap keterlambatan.`,
                  },
                ].map((aturan) => (
                  <div
                    key={aturan.nomor}
                    className="flex items-start gap-3.5 border-b border-[#eef4f0] py-3.5 last:border-b-0"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#32b07f] text-[10px] font-extrabold text-white">
                      {aturan.nomor}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-bold text-[var(--foreground)]">
                        {aturan.judul}
                      </h3>
                      <p className="mt-0.5 text-xs leading-5 text-[var(--muted)]">
                        {aturan.deskripsi}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </Reveal>
        </div>
      </section>

      {/* Testimoni */}
      <section id="testimoni" className="relative">
        <div className="mx-auto w-full max-w-6xl px-5 pb-14 pt-4 sm:px-8 sm:pb-16 sm:pt-8">
          <div
            onMouseEnter={() => (testimoniDijeda.current = true)}
            onMouseLeave={() => (testimoniDijeda.current = false)}
          >
            {TESTIMONI[halTestimoni] && (
              <Reveal key={halTestimoni} className="relative z-10">
                <figure className="landing-testimoni relative overflow-hidden rounded-[28px] border border-[#e6f0ea] bg-white p-7 shadow-[0_24px_55px_-45px_rgba(7,20,18,.4)] sm:p-10">
                  <svg
                    className="text-[#b8e9d4]"
                    width="52"
                    height="38"
                    viewBox="0 0 52 38"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M0 38V21C0 9.4 6.2 2 18.6 0l2.4 6.2C13.7 8.5 10.2 12.4 10.4 17H20v21H0Zm29 0V21C29 9.4 35.2 2 47.6 0l2.4 6.2C42.7 8.5 39.2 12.4 39.4 17H49v21H29Z" />
                  </svg>

                  <div className="mt-3 flex gap-1 text-[#f2b544]">
                    {[0, 1, 2, 3, 4].map((bintang) => (
                      <svg key={bintang} width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M12 2l3 6.5 7 .9-5 4.8 1.3 7L12 17.8 5.4 21.2 6.7 14.2 1.7 9.4l7-.9L12 2z" />
                      </svg>
                    ))}
                  </div>

                  <blockquote className="mt-4 max-w-3xl text-pretty text-xl font-bold leading-[1.4] tracking-[-0.015em] text-[var(--foreground)] sm:text-2xl lg:text-[26px]">
                    {TESTIMONI[halTestimoni].isi}
                  </blockquote>

                  <figcaption className="mt-7 flex items-center gap-3">
                    <div className="grid h-11 w-11 place-items-center rounded-full bg-[#32b07f] text-sm font-bold text-white">
                      {TESTIMONI[halTestimoni].nama.charAt(0)}
                    </div>
                    <div>
                      <div className="text-[13px] font-bold leading-5 text-[var(--foreground)]">
                        {TESTIMONI[halTestimoni].nama}
                      </div>
                      <div className="text-[11px] leading-5 text-[var(--muted)]">
                        {TESTIMONI[halTestimoni].peran}
                      </div>
                    </div>
                  </figcaption>

                  <div className="mt-7 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Testimoni sebelumnya"
                      onClick={() =>
                        setHalTestimoni(
                          (h) => (h - 1 + JUMLAH_HAL_TESTIMONI) % JUMLAH_HAL_TESTIMONI,
                        )
                      }
                      className="grid h-9 w-9 place-items-center rounded-full bg-[#dbf1e6] text-[#0b3a2d] transition-colors hover:bg-[#c9ead9]"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M19 12H5M11 6l-6 6 6 6" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      aria-label="Testimoni berikutnya"
                      onClick={() =>
                        setHalTestimoni((h) => (h + 1) % JUMLAH_HAL_TESTIMONI)
                      }
                      className="grid h-9 w-9 place-items-center rounded-full bg-[#0b3a2d] text-white transition-colors hover:bg-[#155743]"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </button>
                    <span className="ml-1 text-[11px] font-medium text-[var(--muted)]">
                      {halTestimoni + 1} / {JUMLAH_HAL_TESTIMONI}
                    </span>
                  </div>
                </figure>
              </Reveal>
            )}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="relative px-5 pb-16 pt-4 sm:px-8 sm:pb-20 lg:px-10 lg:pt-8">
        <div className="mx-auto grid max-w-6xl items-start gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.15fr)] lg:gap-16">
          <Reveal>
            <span className="label-bagian">Tanya Jawab</span>

            <h2 className="mt-3 max-w-sm text-balance text-4xl font-extrabold leading-[1.05] tracking-[-0.045em] sm:text-[44px]">
              Masih{" "}
              <span className="bg-[linear-gradient(180deg,transparent_60%,#b7e7d1_60%,#b7e7d1_94%,transparent_94%)] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]">
                bingung?
              </span>
            </h2>

            <p className="mt-4 max-w-sm text-sm leading-7 text-[var(--muted)]">
              Jawaban cepat seputar durasi pinjam, hak akses anggota, dan
              keamanan data.
            </p>

            <Link
              href="/kontak"
              className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#32b07f] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#2a9b6f]"
            >
              Hubungi tim layanan
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
          </Reveal>

          <Reveal delay={0.1} className="w-full space-y-3">
            {faqRincian(sistem).map((f, i) => (
              <details
                key={f.q}
                open={i === 0}
                className="landing-faq-item group overflow-hidden rounded-[20px] border border-[#e6f0ea] bg-white shadow-[0_14px_30px_-30px_rgba(7,20,18,.35)] transition-colors [&[open]]:border-transparent [&[open]]:bg-[#dbf1e6] [&[open]]:shadow-none"
              >
                <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
                  <span className="flex-1 text-[13px] font-bold leading-5 text-[var(--foreground)] sm:text-sm">
                    {f.q}
                  </span>
                  <span className="grid h-6 w-6 shrink-0 place-items-center text-[var(--foreground)]">
                    <svg className="group-open:hidden" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    <svg className="hidden group-open:block" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </span>
                </summary>
                <div className="px-5 pb-4">
                  <p className="text-xs leading-6 text-[#3d6357] sm:text-[13px]">
                    {f.a}
                  </p>
                </div>
              </details>
            ))}
          </Reveal>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative px-3 pb-8 pt-8 sm:px-6 lg:px-8">
        <div className="landing-footer-kartu relative mx-auto max-w-[1240px] overflow-hidden rounded-[1.75rem] bg-[linear-gradient(135deg,#58cd9d_0%,#4bc591_45%,#3fbe8a_100%)] text-[#0d4634] shadow-[0_32px_70px_-42px_rgba(9,70,51,0.6)] ring-1 ring-white/40 sm:rounded-[2.25rem]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 select-none text-center">
            <span className="block translate-y-[0.24em] whitespace-nowrap text-[clamp(5rem,15vw,11.5rem)] font-black leading-[0.78] tracking-[-0.055em] text-white/25">
              {sistem.nama}
            </span>
          </div>

          <div className="relative z-10 mx-auto max-w-6xl px-6 pt-10 sm:px-8 lg:px-10 lg:pt-12">
            <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-[1.3fr_0.75fr_1.05fr_1.1fr] lg:gap-8">
              <div>
                <Link href="/" className="inline-flex items-center gap-3" aria-label="PustakaKu - Beranda">
                  <span aria-hidden="true" className="lambang-merek lambang-merek--besar lambang-merek--gelap">
                    <span className="lambang-merek-q">Q</span>
                  </span>
                  <div>
                    <div className="text-xl font-bold tracking-tight text-[#0b3a2d]">{sistem.nama}</div>
                    <div className="mt-0.5 text-xs font-medium text-[#0d4634]/70">{sistem.tagline}</div>
                  </div>
                </Link>

                <p className="mt-5 max-w-xs text-sm leading-7 text-[#0d4634]/80">
                  Temukan, jelajahi, dan nikmati berbagai koleksi bacaan dalam
                  satu tempat. Mulai perjalanan literasi kamu bersama PustakaKu.
                </p>

                <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/45 bg-white/35 px-3 py-2 text-xs font-medium text-[#0b3a2d]">
                  <span className="h-2 w-2 rounded-full bg-[#0b3a2d]" />
                  Teman membaca setiap hari
                </div>
              </div>

              <div>
                <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#0b3a2d]/75">Navigasi</h3>
                <ul className="mt-5 space-y-3">
                  {NAVLINK.map((n) => {
                    const id = n.href.split("#")[1] ?? null;
                    return (
                      <li key={n.label}>
                        <Link href={n.href} onClick={id ? (e) => keSection(e, id) : undefined} className="text-sm font-medium text-[#0d4634]/85 transition-colors hover:text-[#0b3a2d]">
                          {n.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div>
                <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#0b3a2d]/75">Hubungi Kami</h3>
                <ul className="mt-5 space-y-4 text-sm">
                  <li className="flex items-start gap-3">
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/85 text-[#16724f] shadow-sm">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                        <circle cx="12" cy="10" r="2.5" />
                      </svg>
                    </span>
                    <div>
                      <p className="font-semibold text-[#0b3a2d]">Alamat</p>
                      <p className="mt-0.5 leading-6 text-[#0d4634]/80">Jl. Cihampelas No. 15, Bandung</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/85 text-[#16724f] shadow-sm">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 8.9a16 16 0 0 0 6 6l1.2-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.8 2.1Z" />
                      </svg>
                    </span>
                    <div>
                      <p className="font-semibold text-[#0b3a2d]">Telepon</p>
                      <a href="tel:+62221234567" className="mt-0.5 block text-[#0d4634]/85 transition-colors hover:text-[#0b3a2d]">(022) 123-4567</a>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/85 text-[#16724f] shadow-sm">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="3" y="5" width="18" height="14" rx="2" />
                        <path d="m3 7 9 6 9-6" />
                      </svg>
                    </span>
                    <div>
                      <p className="font-semibold text-[#0b3a2d]">Email</p>
                      <a href="mailto:info@pustakaku.id" className="mt-0.5 block break-all text-[#0d4634]/85 transition-colors hover:text-[#0b3a2d]">info@pustakaku.id</a>
                    </div>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#0b3a2d]/75">Newsletter</h3>
                <p className="mt-5 text-sm leading-6 text-[#0d4634]/80">
                  Dapatkan informasi terbaru seputar koleksi buku dan aktivitas
                  literasi PustakaKu.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!emailLangganan.includes("@")) return;
                    setLanggananTerkirim(true);
                    setEmailLangganan("");
                  }}
                  className="landing-newsletter mt-4 flex items-center gap-2 rounded-full bg-white p-1.5"
                >
                  <label htmlFor="email-langganan" className="sr-only">Alamat email</label>
                  <input
                    id="email-langganan"
                    type="email"
                    required
                    placeholder="Alamat email Anda"
                    value={emailLangganan}
                    onChange={(e) => {
                      setEmailLangganan(e.target.value);
                      setLanggananTerkirim(false);
                    }}
                    className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-sm text-[#0b3a2d] outline-none placeholder:text-[#0d4634]/45"
                  />
                  <button type="submit" aria-label="Daftar newsletter" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#0b3a2d] text-white transition-colors hover:bg-[#123f31]">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m22 2-7 20-4-9-9-4Z" />
                      <path d="M22 2 11 13" />
                    </svg>
                  </button>
                </form>

                {langgananTerkirim && (
                  <p role="status" className="mt-3 text-xs leading-5 text-[#0b3a2d]">
                    Terima kasih! Formulir newsletter berhasil dikirim.
                  </p>
                )}

                <h4 className="mt-6 text-[11px] font-bold uppercase tracking-[0.18em] text-[#0b3a2d]/75">Ikuti Kami</h4>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {SOSIAL.filter((s) => s.href).map((s) => {
                    const eksternal = s.href!.startsWith("http");
                    return (
                      <a
                        key={s.label}
                        href={s.href!}
                        {...(eksternal ? { target: "_blank", rel: "noreferrer noopener" } : {})}
                        aria-label={s.label}
                        title={s.label}
                        className="grid h-10 w-10 place-items-center rounded-full bg-white/55 text-[#12604a] ring-1 ring-white/60 transition-all hover:-translate-y-0.5 hover:bg-white hover:text-[#0b3a2d]"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d={s.d} />
                        </svg>
                      </a>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-[#0b3a2d]/15 pb-32 pt-5 text-center sm:flex-row sm:text-left lg:pb-36">
              <p className="text-xs leading-5 text-[#0d4634]/75">
                © {new Date().getFullYear()} {sistem.nama}. Seluruh hak cipta dilindungi.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#0d4634]/75">
                <Link href="/kebijakan-privasi" className="transition-colors hover:text-[#0b3a2d]">Kebijakan Privasi</Link>
                <span aria-hidden="true" className="text-[#0b3a2d]/30">•</span>
                <Link href="/syarat-ketentuan" className="transition-colors hover:text-[#0b3a2d]">Syarat &amp; Ketentuan</Link>
              </div>
            </div>
          </div>
        </div>
      </footer>

      {tampilKeAtas && (
        <button
          type="button"
          onClick={() => {
            const total = document.documentElement.scrollTop;
            if (total <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
              document.documentElement.scrollTo({ top: 0, behavior: "instant" });
              return;
            }
            const mulai = performance.now();
            const durasi = 600;
            const gerak = (kini: number) => {
              const t = Math.min(1, (kini - mulai) / durasi);
              const easing = 1 - Math.pow(1 - t, 3);
              document.documentElement.scrollTo({ top: Math.round(total * (1 - easing)), behavior: "instant" });
              if (t < 1) requestAnimationFrame(gerak);
            };
            requestAnimationFrame(gerak);
          }}
          aria-label="Kembali ke atas"
          className="fixed bottom-6 right-6 z-40 grid h-12 w-12 place-items-center rounded-full bg-[var(--brand-solid)] text-white shadow-[0_10px_30px_rgba(2,6,23,0.35)] ring-4 ring-[var(--glass-border)] transition-transform hover:scale-105"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 15l-6-6-6 6" />
          </svg>
        </button>
      )}
    </div>
  );
}
