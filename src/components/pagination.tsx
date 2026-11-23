"use client";

import { Fragment } from "react";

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
      className={`flex flex-col items-center justify-between gap-3 rounded-[var(--radius-kartu)] border border-[var(--border)] bg-[var(--glass-surface)] px-4 py-3 backdrop-blur-xl sm:flex-row ${className}`}
      aria-label={label}
    >
      <p className="text-xs text-[var(--muted)]">
        Menampilkan {mulai + 1}–{akhir} dari {total} {satuan}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-1">
        <button
          type="button"
          onClick={() => onPilih(halaman - 1)}
          disabled={halaman === 1}
          className="h-9 rounded-full px-3 text-sm font-semibold text-[var(--text-secondary)] transition-colors duration-[var(--durasi-cepat)] hover:bg-[var(--fill)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Sebelumnya
        </button>

        {nomor.map((n, i) => (
          <Fragment key={n}>
            {i > 0 && n - nomor[i - 1] > 1 && (
              <span className="px-1 text-xs text-[var(--text-muted)]" aria-hidden>
                …
              </span>
            )}

            <button
              type="button"
              onClick={() => onPilih(n)}
              aria-current={n === halaman ? "page" : undefined}
              className={`h-9 min-w-9 rounded-full px-2 text-sm font-semibold transition-colors duration-[var(--durasi-cepat)] ${
                n === halaman
                  ? "bg-[var(--brand-solid)] text-white shadow-[var(--sh-1)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--fill)]"
              }`}
            >
              {n}
            </button>
          </Fragment>
        ))}

        <button
          type="button"
          onClick={() => onPilih(halaman + 1)}
          disabled={halaman === totalHalaman}
          className="h-9 rounded-full px-3 text-sm font-semibold text-[var(--text-secondary)] transition-colors duration-[var(--durasi-cepat)] hover:bg-[var(--fill)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Berikutnya
        </button>
      </div>
    </nav>
  );
}
