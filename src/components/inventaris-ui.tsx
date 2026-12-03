"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { Badge, type BadgeTone } from "@/components/ui";
import { LABEL_KONDISI, LABEL_STATUS } from "@/lib/supabase/inventaris";

// Kerangka bersama halaman inventaris: navigasi antar sub-halaman, judul, dan
// lencana status/kondisi — supaya warna & istilahnya seragam di semua halaman.

// Label tab memakai bahasa sehari-hari (hitung fisik, salinan) supaya staf
// baru tidak perlu tahu istilah pustakawan seperti opname/rekonsiliasi.
export const TAB_INVENTARIS = [
  // Ringkasan stok per judul kini menyatu di halaman Katalog.
  { href: "/katalog", label: "Katalog & Stok" },
  { href: "/inventaris/eksemplar", label: "Salinan Buku" },
  { href: "/inventaris/opname", label: "Hitung Fisik" },
  { href: "/inventaris/rekonsiliasi", label: "Perbaiki Selisih" },
  { href: "/inventaris/riwayat", label: "Riwayat Hitung" },
];

/**
 * Kepala bersama halaman inventaris — mengikuti kepala halaman Katalog:
 * label kecil, judul besar, satu kalimat penjelas, dan aksi di kanan.
 */
export function KepalaInventaris({ aksi }: { aksi?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-5">
      <div>
        <span className="inline-flex rounded-[6px] bg-[var(--nada-teal-bg)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--brand-ink)]">
          Koleksi perpustakaan
        </span>
        <h1 className="pk-h1 mt-3">Manajemen Buku</h1>
        <p className="pk-lead">
          Kelola judul, stok, dan salinan fisik koleksi perpustakaan dalam satu
          tempat.
        </p>
      </div>

      {aksi && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{aksi}</div>
      )}
    </div>
  );
}

export function NavigasiInventaris() {
  const path = usePathname();

  return (
    <nav
      className="pil-trek tanpa-scrollbar inline-flex max-w-full items-center gap-1 overflow-x-auto"
      aria-label="Navigasi inventaris"
    >
      {TAB_INVENTARIS.map((t) => {
        const aktif = path === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={aktif ? "page" : undefined}
            className={
              aktif
                ? "shrink-0 rounded-full px-[18px] py-[9px] text-[13px] pil-trek-aktif"
                : "shrink-0 rounded-full px-[18px] py-[9px] text-[13px] pil-trek-idle transition hover:text-[var(--brand-ink)]"
            }
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Muat satu endpoint inventaris. Setiap perubahan state terjadi di dalam
 * callback promise (bukan langsung dari body effect), sehingga tidak memicu
 * render berantai saat effect berjalan. Naikkan `segar` untuk memuat ulang.
 */
export function useMuatApi<T>(path: string, segar = 0) {
  const [data, setData] = useState<T | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");

  useEffect(() => {
    let batal = false;
    apiFetch<T>(path)
      .then((res) => {
        if (batal) return;
        setData(res);
        setGalat("");
      })
      .catch((e: unknown) => {
        if (batal) return;
        setData(null);
        setGalat(pesanGalat(e));
      })
      .finally(() => {
        if (!batal) setMemuat(false);
      });
    return () => {
      batal = true;
    };
  }, [path, segar]);

  return { data, memuat, galat };
}

export function toneStatus(status: string): BadgeTone {
  switch (status) {
    case "tersedia":
      return "green";
    case "dipinjam":
      return "sky";
    case "rusak":
      return "amber";
    case "hilang":
      return "rose";
    default:
      return "slate";
  }
}

export function BadgeStatus({ status }: { status: string }) {
  return <Badge tone={toneStatus(status)}>{LABEL_STATUS[status] ?? status}</Badge>;
}

export function toneKondisi(kondisi: string): BadgeTone {
  switch (kondisi) {
    case "layak":
      return "green";
    case "rusak_ringan":
      return "amber";
    case "rusak_beda":
      return "rose";
    case "hilang":
      return "slate";
    default:
      return "slate";
  }
}

export function BadgeKondisi({ kondisi }: { kondisi: string }) {
  return <Badge tone={toneKondisi(kondisi)}>{LABEL_KONDISI[kondisi] ?? kondisi}</Badge>;
}

export function pesanGalat(e: unknown): string {
  if (e && typeof e === "object" && "message" in e && typeof (e as Error).message === "string") {
    return (e as Error).message;
  }
  return "Terjadi kesalahan tak terduga.";
}

export function tanggalSingkat(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

export function waktuSingkat(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${tanggalSingkat(iso)} · ${d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  })}`;
}
