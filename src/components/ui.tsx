"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Lenis from "lenis";
import { useLenis } from "lenis/react";
import type { Buku } from "@/lib/types";

// Komponen UI kecil yang dipakai lintas halaman.

// === Animasi reveal-on-scroll =============================================
// Membungkus konten yang mulai samar lalu muncul halus saat masuk viewport
// (sekali jalan). Variasi jeda per kartu lewat prop `delay` (dalam detik).
export function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  /** Jeda animasi setelah terlihat (detik) — untuk efek berjenjang. */
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [tampil, setTampil] = useState(false);

  // Catatan: reduced-motion ditangani murni di CSS (.reveal { transition: none })
  // sehingga tidak perlu setState dari effect.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setTampil(true);
          obs.disconnect();
        }
      },
      // Picu saat ~15% elemen masuk viewport — terasa natural, tidak terlalu awal.
      { threshold: 0.15 },
    );
    obs.observe(el);
    // Jaring pengaman: bila observer tak pernah fire (tab tersembunyi,
    // lingkungan tanpa frame), tampilkan juga — konten tak boleh hilang.
    const jaring = window.setTimeout(() => setTampil(true), 1600);
    return () => {
      obs.disconnect();
      window.clearTimeout(jaring);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal ${tampil ? "tampil" : ""} ${className}`}
      style={delay ? { "--reveal-delay": `${delay}s` } as React.CSSProperties : undefined}
    >
      {children}
    </div>
  );
}

// === Angka menghitung naik ================================================
// Nilai naik dari 0 ke target saat terlihat — sentuhan hidup pada statistik.
const kurangGerak = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Angka({ nilai, durasi = 900 }: { nilai: number; durasi?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [tampil, setTampil] = useState(false);
  // Reduced-motion: state awal sudah nilai akhir (tampilan tetap 0 sampai
  // `tampil` — lihat render — jadi tidak ada mismatch hydration).
  const [angka, setAngka] = useState(() => (kurangGerak() ? nilai : 0));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setTampil(true);
          obs.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    obs.observe(el);
    // Jaring pengaman sama seperti Reveal — konten tidak boleh tersangkut.
    const jaring = window.setTimeout(() => setTampil(true), 1600);
    return () => {
      obs.disconnect();
      window.clearTimeout(jaring);
    };
  }, []);

  useEffect(() => {
    if (!tampil || kurangGerak()) return; // nilai sudah final dari state awal
    let raf = 0;
    const mulai = performance.now();
    const langkah = (t: number) => {
      // Ease-out kuat: cepat di awal, melandai menyentuh target.
      const p = Math.min(1, (t - mulai) / durasi);
      const eased = 1 - Math.pow(1 - p, 3);
      setAngka(Math.round(nilai * eased));
      if (p < 1) raf = requestAnimationFrame(langkah);
    };
    raf = requestAnimationFrame(langkah);
    // Jaring pengaman rAF: pastikan nilai akhir tetap tercapai meski frame
    // tidak dijadwalkan (tab di background, lingkungan tanpa compositor).
    const jaring = window.setTimeout(() => setAngka(nilai), durasi + 300);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(jaring);
    };
  }, [tampil, nilai, durasi]);

  return <span ref={ref}>{tampil ? angka : 0}</span>;
}

export function StatCard({
  label,
  value,
  sub,
  tone = "brand",
  ikon,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  tone?: "brand" | "amber" | "rose" | "sky" | "slate";
  /** Path stroke SVG (viewBox 24) — ikon opsional di sudut kanan atas. */
  ikon?: string;
}) {
  // Nada memakai token status, bukan skala Tailwind, agar versi gelap ikut
  // terbaca tanpa mengubah props atau struktur kartu.
  const tones: Record<string, string> = {
    brand:
      "bg-[var(--nada-teal-bg)] text-[var(--nada-teal-ink)]",
    amber:
      "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]",
    rose: "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]",
    sky: "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]",
    slate:
      "bg-[var(--nada-slate-bg)] text-[var(--nada-slate-ink)]",
  };
  return (
    <div className="card card-raised relative overflow-hidden p-5">
      {/* Aksen warna tipis di kiri kartu — hierarki visual antar metrik. */}
      <div aria-hidden className={`absolute left-0 top-0 h-full w-1 ${tones[tone]}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wide">
          {label}
        </div>
        {ikon && (
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${tones[tone]}`}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={ikon} />
            </svg>
          </span>
        )}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <div className="text-3xl font-bold tracking-tight">{value}</div>
        {sub && <div className="text-xs text-[var(--muted)]">{sub}</div>}
      </div>
    </div>
  );
}

export type BadgeTone = "teal" | "green" | "amber" | "rose" | "sky" | "slate";

export function Badge({ children, tone = "slate" }: { children: React.ReactNode; tone?: BadgeTone }) {
  const tones: Record<BadgeTone, string> = {
    teal: "bg-[var(--nada-teal-bg)] text-[var(--nada-teal-ink)]",
    green: "bg-[var(--nada-green-bg)] text-[var(--nada-green-ink)]",
    amber: "bg-[var(--nada-amber-bg)] text-[var(--nada-amber-ink)]",
    rose: "bg-[var(--nada-rose-bg)] text-[var(--nada-rose-ink)]",
    sky: "bg-[var(--nada-sky-bg)] text-[var(--nada-sky-ink)]",
    slate: "bg-[var(--nada-slate-bg)] text-[var(--nada-slate-ink)]",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

// === Kunci scroll latar ====================================================
// Dialog menutup pandangan ke halaman di belakang, tetapi halaman itu masih
// bisa digulir (roda mouse, sentuhan, tombol panah) sehingga latar bergerak —
// terutama pada dialog yang isinya pendek. Penghitung dipakai agar dialog yang
// bertumpuk (mis. konfirmasi di atas modal lain) tidak saling membuka kunci
// lebih awal ketika salah satunya ditutup.
let jumlahKunciScroll = 0;
let overflowSemula = "";
let paddingKananSemula = "";

export function useKunciScroll(aktif: boolean) {
  // Lenis memegang kendali roda mouse; `body{overflow:hidden}` saja tidak
  // menghentikannya. Hentikan juga inersia gulir selama dialog terbuka.
  const lenis = useLenis();

  useEffect(() => {
    if (!aktif) return;

    const body = document.body;

    if (jumlahKunciScroll === 0) {
      overflowSemula = body.style.overflow;
      paddingKananSemula = body.style.paddingRight;

      // Lebar scrollbar diganti padding agar tata letak tidak melompat saat
      // scrollbar hilang.
      const lebarScrollbar =
        window.innerWidth - document.documentElement.clientWidth;

      body.style.overflow = "hidden";

      if (lebarScrollbar > 0) {
        body.style.paddingRight = `${lebarScrollbar}px`;
      }

      lenis?.stop();
    }

    jumlahKunciScroll += 1;

    return () => {
      jumlahKunciScroll = Math.max(0, jumlahKunciScroll - 1);

      if (jumlahKunciScroll === 0) {
        body.style.overflow = overflowSemula;
        body.style.paddingRight = paddingKananSemula;
        lenis?.start();
      }
    };
  }, [aktif, lenis]);
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = "max-w-lg",
  bentuk = "biasa",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  // Subjudul memakai kepala dialog gaya formulir (judul + keterangan, tanpa
  // garis pemisah): hanya dipakai dialog yang memang didesain begitu.
  subtitle?: string;
  children: React.ReactNode;
  /** Aksi tetap di bawah dialog, di luar area gulir. Cocok untuk tombol
   *  formulir agar selalu terlihat saat isi dialog panjang. */
  footer?: React.ReactNode;
  width?: string;
  /** "pil" memberi panel sudut lebih besar, permukaan kaca tipis, dan bayangan
   *  melayang — untuk dialog yang mengikuti gaya pil mengambang. */
  bentuk?: "biasa" | "pil";
}) {
  // Halaman di belakang dialog tidak boleh ikut bergulir.
  useKunciScroll(open);

  // Isi dialog yang lebih tinggi dari layar digulir dengan Lenis sendiri:
  // gulir jendela sudah dihentikan useKunciScroll, jadi tanpa instance ini
  // roda mouse di dalam dialog terasa kaku. Wrapper = kotak bergulir, content
  // = satu anak di dalamnya (dibungkus agar selalu tepat satu elemen).
  const wadahGulir = useRef<HTMLDivElement>(null);
  const isiGulir = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const wadah = wadahGulir.current;
    const isi = isiGulir.current;
    if (!wadah || !isi) return;

    // Dialog selalu terbuka dari bagian paling atas, bukan posisi gulir
    // terakhir dari dialog sebelumnya.
    wadah.scrollTop = 0;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const lembut = new Lenis({
      wrapper: wadah,
      content: isi,
      lerp: 0.1,
      smoothWheel: true,
      syncTouch: false,
    });

    // Isi dialog bisa bertambah/berkurang (hasil pencarian, pesan validasi,
    // buka/tutup bagian formulir). ResizeObserver menjaga batas gulir Lenis
    // tetap benar agar gulir halus tidak berhenti sebelum ujung isi.
    const pengamat = new ResizeObserver(() => lembut.resize());
    pengamat.observe(isi);

    let raf = 0;
    const putar = (waktu: number) => {
      lembut.raf(waktu);
      raf = requestAnimationFrame(putar);
    };
    raf = requestAnimationFrame(putar);

    return () => {
      cancelAnimationFrame(raf);
      pengamat.disconnect();
      lembut.destroy();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  // Dirender ke <body> lewat portal, jadi isi dialog wajib memakai token
  // (--card, --border, --foreground, dst.) agar tetap benar di mode gelap.
  const dialog = (
    <div className="tirai-kaca fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 pt-8 tirai-masuk">
      {/* Tinggi dialog dikunci ke viewport: header dan tombol aksi tetap di
          tempat, dan pada layar pendek hanya isi dialog yang bergulir — bukan
          seluruh halaman di belakangnya. */}
      <div
        className={`card modal-kaca modal-masuk flex max-h-[calc(100vh_-_3rem)] w-full flex-col overflow-hidden rounded-[var(--radius-panel)] ${bentuk === "pil" ? "modal-pil" : ""} ${width}`}
      >
        {subtitle ? (
          <div className="flex shrink-0 items-start justify-between gap-4 px-5 pt-5">
            <div className="min-w-0">
              <h3 className="text-[17px] font-extrabold leading-[1.2]">
                {title}
              </h3>
              <p className="mt-1 text-[11.5px] leading-[1.45] text-[var(--text-secondary)]">
                {subtitle}
              </p>
            </div>
            <button
              onClick={onClose}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--fill)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--fill-strong)]"
              aria-label="Tutup"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        ) : (
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-3">
            <h3 className="font-bold">{title}</h3>
            <button
              onClick={onClose}
              className="rounded-md p-1 text-[var(--muted)] hover:bg-[var(--fill)]"
              aria-label="Tutup"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}
        <div
          ref={wadahGulir}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5"
        >
          <div ref={isiGulir}>{children}</div>
        </div>
        {footer && (
          <div className="shrink-0 border-t border-[var(--border)] bg-[var(--card)] px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  // Dirender ke <body>: leluhur halaman memakai transform (animasi masuk),
  // sehingga `fixed` akan mengikuti elemen itu dan dialog bisa keluar dari
  // viewport sehingga harus digulir.
  return createPortal(dialog, document.body);
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Hapus",
  secondaryLabel,
  onSecondary,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  // Aksi alternatif yang lebih aman (mis. "Arsipkan"); tampil di antara Batal
  // dan tombol konfirmasi, lalu dialog ditutup seperti tombol konfirmasi.
  secondaryLabel?: string;
  onSecondary?: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-md">
      <p className="text-sm text-[var(--text-secondary)]">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>
          Batal
        </button>
        {secondaryLabel && onSecondary && (
          <button
            className="btn btn-primary"
            onClick={() => {
              onSecondary();
              onClose();
            }}
          >
            {secondaryLabel}
          </button>
        )}
        <button
          className="btn btn-danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/**
 * Pesan kosong. `kartu={false}` dipakai bila wadahnya sudah berupa kartu —
 * tanpa itu, border kartu tampil dua kali (kartu di dalam kartu).
 */
export function EmptyState({
  pesan,
  sub,
  kartu = true,
}: {
  pesan: string;
  sub?: string;
  kartu?: boolean;
}) {
  return (
    <div className={kartu ? "card p-10 text-center" : "p-10 text-center"}>
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-[var(--fill)] text-[var(--muted)]">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
        </svg>
      </div>
      <div className="font-semibold">{pesan}</div>
      {sub && <div className="mt-1 text-sm text-[var(--muted)]">{sub}</div>}
    </div>
  );
}

// === Input berikon (halaman masuk & daftar) ================================
const IKON_MATA =
  "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z M15 12a3 3 0 11-6 0 3 3 0 016 0z";
const IKON_MATA_TUTUP =
  "M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19M1 1l22 22";
const IKON_KUNCI =
  "M7 11V7a5 5 0 0110 0v4 M5 11h14a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2v-7a2 2 0 012-2z";

/** Input `.input` dengan ikon kiri (path SVG) — dipakai form masuk/daftar. */
export function InputIkon({
  ikon,
  className = "",
  ...props
}: { ikon: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <span
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d={ikon} />
        </svg>
      </span>
      <input className={`input pl-10 ${className}`} {...props} />
    </div>
  );
}

/** Varian kata sandi: ikon kunci kiri + tombol lihat/sembunyi di kanan. */
export function InputSandi({
  ikon = IKON_KUNCI,
  className = "",
  ...props
}: { ikon?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [lihat, setLihat] = useState(false);
  return (
    <div className="relative">
      <span
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d={ikon} />
        </svg>
      </span>
      <input
        {...props}
        type={lihat ? "text" : "password"}
        className={`input pl-10 pr-10 ${className}`}
      />
      <button
        type="button"
        onClick={() => setLihat((v) => !v)}
        aria-label={lihat ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d={lihat ? IKON_MATA_TUTUP : IKON_MATA} />
        </svg>
      </button>
    </div>
  );
}

// === Avatar (foto profil / inisial) ========================================
// Satu sumber tampilan avatar lintas panel: foto profil bila tersedia,
// fallback inisial grad-brand. Ukuran/bentuk diatur lewat className.
export function Avatar({
  nama,
  foto,
  className = "",
}: {
  nama: string;
  foto?: string | null;
  /** Kelas ukuran & bentuk, mis. "h-8 w-8 rounded-lg text-sm". */
  className?: string;
}) {
  const inisial = nama.trim().charAt(0).toUpperCase() || "?";
  if (foto) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- data URL kecil hasil resize lokal
      <img src={foto} alt={`Foto ${nama}`} className={`shrink-0 object-cover ${className}`} />
    );
  }
  return (
    <span
      className={`grid shrink-0 place-items-center grad-brand font-bold text-white shadow-[var(--sh-1)] ${className}`}
      aria-hidden
    >
      {inisial}
    </span>
  );
}

export function rupiah(n: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
}

export function tanggalPanjang(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// === Sampul buku ==========================================================
// Gambar sampul per buku, dengan dua lapis:
// 1. `buku.gambar` (URL dari admin) — dipasang apa adanya; bila gagal dimuat
//    (offline / URL mati) otomatis jatuh ke lapis 2.
// 2. Sampul generatif yang MENCETAK JUDUL buku di atas gradien bertema
//    (--g1..--g6, ikut warna pilihan admin di /admin/pengaturan) — jadi
//    setiap buku tetap punya gambar "sesuai judulnya" tanpa file eksternal.
//    Gradien dipilih deterministik dari hash judul, konsisten antar-halaman.

const IKON_BUKU_SAMPUL =
  "M4 19.5A2.5 2.5 0 016.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z";

function hashJudul(judul: string): number {
  let h = 0;
  for (let i = 0; i < judul.length; i++) h = (h * 31 + judul.charCodeAt(i)) % 9973;
  return (h % 6) + 1;
}

export function SampulBuku({
  buku,
  className = "",
  rounded = "rounded-xl",
  tampilkanJudul = true,
}: {
  buku: Pick<Buku, "judul" | "penulis"> & { gambar?: string | null };
  className?: string;
  /** Sudut membulat; pakai "" bila wadah induk sudah mengatur sendiri. */
  rounded?: string;
  /** Cetak judul+penulis pada sampul generatif (nonaktifkan untuk thumbnail kecil). */
  tampilkanJudul?: boolean;
}) {
  const [gagal, setGagal] = useState(false);
  const sumber = buku.gambar?.trim();

  if (sumber && !gagal) {
    return (
      <div className={`relative overflow-hidden ${rounded} bg-[var(--fill)] ${className}`}>
        <Image
          src={sumber}
          alt={`Sampul ${buku.judul}`}
          fill
          unoptimized
          sizes="(max-width: 768px) 50vw, 25vw"
          className="object-cover"
          onError={() => setGagal(true)}
        />
      </div>
    );
  }

  // Sampul generatif: gradien tema + judul tercetak + punggung buku.
  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden text-white ${rounded} ${className}`}
      style={{ backgroundImage: `var(--g${hashJudul(buku.judul)})` }}
      role="img"
      aria-label={`Sampul ${buku.judul}`}
    >
      {/* Punggung buku di tepi kiri. */}
      <span aria-hidden className="absolute inset-y-0 left-0 w-[6px] bg-black/15" />
      {/* Kilau halus diagonal. */}
      <span
        aria-hidden
        className="absolute -right-8 -top-10 h-24 w-24 rotate-12 rounded-2xl bg-white/10"
      />
      {tampilkanJudul ? (
        <div className="relative z-10 flex h-full flex-col justify-between p-3 pl-4">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="opacity-80" aria-hidden>
            <path d={IKON_BUKU_SAMPUL} />
          </svg>
          <div className="min-w-0">
            <div className="line-clamp-3 text-[11px] font-bold leading-tight [text-shadow:0_1px_2px_rgb(0_0_0/0.25)]">
              {buku.judul}
            </div>
            <div className="mt-0.5 truncate text-[9px] font-medium text-white/80">
              {buku.penulis}
            </div>
          </div>
        </div>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="absolute inset-0 m-auto opacity-80" aria-hidden>
          <path d={IKON_BUKU_SAMPUL} />
        </svg>
      )}
    </div>
  );
}
