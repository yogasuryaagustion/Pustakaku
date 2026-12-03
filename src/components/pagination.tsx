"use client";

import { Fragment, type ReactNode } from "react";

/**
 * Navigasi halaman untuk daftar panjang (anggota, katalog, sirkulasi).
 * Tidak merender apa pun bila data hanya satu halaman, sehingga pemanggil
 * tidak perlu menambahkan kondisi sendiri.
 */
export function Pagination({
  halaman,
  totalHalaman,
  mulai,
  total,
  perHalaman,
  satuan,
  onPilih,
  label,
  awalan,
  className = "",
}: {
  /** Halaman aktif yang sudah dijaga valid oleh pemanggil. */
  halaman: number;
  totalHalaman: number;
  /** Indeks (0-based) baris pertama di halaman ini. */
  mulai: number;
  total: number;
  perHalaman: number;
  /** Kata benda untuk teks "Menampilkan … dari … <satuan>". */
  satuan: string;
  onPilih: (halaman: number) => void;
  label: string;
  /** Teks tambahan sebelum "Menampilkan …" (mis. lama pinjam standar). */
  awalan?: ReactNode;
  /** Kelas tambahan untuk wadah, mis. jarak atas dari daftar. */
  className?: string;
}) {
  if (totalHalaman <= 1) return null;

  // Halaman pertama/terakhir + tetangga halaman aktif; sisanya elipsis.
  const nomor = Array.from({ length: totalHalaman }, (_, i) => i + 1).filter(
    (n) => n === 1 || n === totalHalaman || Math.abs(n - halaman) <= 1,
  );

  const akhir = Math.min(mulai + perHalaman, total);

  return (
    <nav
      className={`paginasi flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center ${className}`}
      aria-label={label}
    >
      <p className="text-[12.5px] leading-5 text-[var(--text-secondary)]">
        {awalan ? (
          <>
            {awalan} <span aria-hidden>·</span>{" "}
          </>
        ) : null}
        Menampilkan{" "}
        <strong className="font-bold text-[var(--foreground)]">
          {mulai + 1}–{akhir}
        </strong>{" "}
        dari{" "}
        <strong className="font-bold text-[var(--foreground)]">{total}</strong>{" "}
        {satuan}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={() => onPilih(halaman - 1)}
          disabled={halaman === 1}
          className="paginasi-tombol"
        >
          Sebelumnya
        </button>

        {nomor.map((n, i) => (
          <Fragment key={n}>
            {i > 0 && n - nomor[i - 1] > 1 && (
              <span
                className="px-0.5 text-xs text-[var(--text-secondary)]"
                aria-hidden
              >
                …
              </span>
            )}

            <button
              type="button"
              onClick={() => onPilih(n)}
              aria-current={n === halaman ? "page" : undefined}
              className={
                n === halaman ? "paginasi-angka-aktif" : "paginasi-angka"
              }
            >
              {n}
            </button>
          </Fragment>
        ))}

        <button
          type="button"
          onClick={() => onPilih(halaman + 1)}
          disabled={halaman === totalHalaman}
          className="paginasi-tombol"
        >
          Berikutnya
        </button>
      </div>
    </nav>
  );
}
